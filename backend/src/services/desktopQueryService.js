const { Op } = require('sequelize');
const {
    Auction,
    AuctionItem,
    AfterSaleRequest,
    BidRecord,
    AuctionFavorite,
    AuctionReminder,
    LiveRoom,
    LiveStreamSession,
    Order,
    PaymentOrder,
    Shipment,
    User
} = require('../models');
const {
    AUCTION_STATUS,
    PAYMENT_STATUS,
    SHIPPING_STATUS,
    USER_ROLES
} = require('../constants');
const { HttpError } = require('../utils/httpError');
const { getMerchantScopedUserMeta, parseUserMetadata } = require('../utils/userMetadata');

function mapAuctionStatus(status) {
    switch (status) {
    case AUCTION_STATUS.ACTIVE:
    case AUCTION_STATUS.EXTENDED:
        return 'bidding';
    case AUCTION_STATUS.SCHEDULED:
    case AUCTION_STATUS.DRAFT:
        return 'upcoming';
    case AUCTION_STATUS.SOLD:
        return 'sold';
    case AUCTION_STATUS.CANCELLED:
        return 'ended';
    case AUCTION_STATUS.FAILED:
        return 'passed';
    default:
        return 'ended';
    }
}

function mapOrderStatus(order) {
    if (order.paymentStatus === PAYMENT_STATUS.PENDING) {
        return 'pending_payment';
    }
    if (
        order.paymentStatus === PAYMENT_STATUS.PAID
        && [SHIPPING_STATUS.PENDING, SHIPPING_STATUS.PREPARING].includes(order.shippingStatus)
    ) {
        return 'pending_delivery';
    }
    return 'sold';
}

function formatMoney(value) {
    return Number(value || 0).toFixed(2);
}

function normalizeLot(auction) {
    const item = auction.item || {};
    const seller = auction.seller || {};

    return {
        id: String(auction.id),
        lotNo: `LOT-${String(auction.id).padStart(6, '0')}`,
        title: auction.title,
        category: item.category || 'uncategorized',
        image: item.imageUrl || item.imageUrls?.[0] || '',
        currentPrice: formatMoney(auction.currentPrice || auction.startingPrice),
        startPrice: formatMoney(auction.startingPrice),
        status: mapAuctionStatus(auction.status),
        bidCount: String(auction.bidCount || 0),
        watchCount: String(auction.watchCount || 0),
        startTime: auction.startTime,
        sellerName: seller.displayName || seller.username || '',
        liveRoomId: auction.liveRoomId,
        incrementAmount: formatMoney(auction.incrementAmount || 0),
        ceilingPrice: formatMoney(auction.ceilingPrice || 0),
        endTime: auction.endTime
    };
}

function normalizeRoom(room, auctions, metrics = {}, streamSession = null) {
    const currentAuction = auctions.find((auction) => [AUCTION_STATUS.ACTIVE, AUCTION_STATUS.EXTENDED].includes(auction.status));
    const fallbackAuction = currentAuction || auctions.find((auction) => [AUCTION_STATUS.SCHEDULED, AUCTION_STATUS.DRAFT, AUCTION_STATUS.PAUSED].includes(auction.status)) || auctions[0];
    const isStreamLive = streamSession?.status === 'LIVE';
    const isRoomLive = String(room.status || '').toUpperCase() === 'LIVE' || String(metrics.status || '').toUpperCase() === 'LIVE';
    const normalizedStatus = isStreamLive || isRoomLive || currentAuction
        ? 'live'
        : room.status === 'ENDED' || metrics.status === 'ENDED'
            ? 'ended'
            : 'upcoming';

    return {
        id: room.roomKey,
        title: room.title,
        cover: room.coverImageUrl || currentAuction?.item?.imageUrl || '',
        anchor: room.seller?.displayName || room.seller?.username || '',
        status: normalizedStatus,
        viewers: String(metrics.onlineCount || 0),
        lotCount: String(auctions.length),
        likes: String(metrics.likes || 0),
        currentAuctionId: fallbackAuction ? String(fallbackAuction.id) : undefined
    };
}

class DesktopQueryService {
    constructor({ cacheService }) {
        this.cacheService = cacheService;
    }

    async listLots(filters = {}, user = null) {
        const where = {};
        const itemWhere = {};

        if (filters.sellerOnly && user?.role === USER_ROLES.MERCHANT_ADMIN) {
            where.sellerId = user.id;
        }
        if (filters.status) {
            where.status = filters.status;
        }
        if (filters.category) {
            itemWhere.category = filters.category;
        }
        if (filters.keyword) {
            const keyword = `%${filters.keyword}%`;
            where[Op.or] = [{ title: { [Op.like]: keyword } }];
            itemWhere[Op.or] = [
                { name: { [Op.like]: keyword } },
                { category: { [Op.like]: keyword } }
            ];
        }

        const auctions = await Auction.findAll({
            where,
            include: [
                {
                    model: AuctionItem,
                    as: 'item',
                    where: Object.keys(itemWhere).length ? itemWhere : undefined,
                    required: Boolean(Object.keys(itemWhere).length)
                },
                {
                    model: User,
                    as: 'seller',
                    attributes: ['id', 'username', 'displayName']
                },
                {
                    model: BidRecord,
                    as: 'bids',
                    attributes: ['id', 'bidPrice', 'createdAt'],
                    required: false
                }
            ],
            order: [['createdAt', 'DESC']]
        });

        return Promise.all(auctions.map(async (auction) => {
            const metrics = await this.getAuctionRealtimeMetrics(auction.id);
            return normalizeLot({
                ...auction.toJSON(),
                bidCount: auction.bids?.length || 0,
                watchCount: metrics.onlineCount
            });
        }));
    }

    async getLotDetail(auctionId, user = null) {
        const auction = await Auction.findByPk(auctionId, {
            include: [
                { model: AuctionItem, as: 'item' },
                { model: User, as: 'seller', attributes: ['id', 'username', 'displayName'] },
                {
                    model: BidRecord,
                    as: 'bids',
                    include: [{ model: User, as: 'user', attributes: ['id', 'username', 'displayName'] }],
                    order: [['createdAt', 'DESC']]
                }
            ]
        });

        if (!auction) {
            throw new HttpError(404, 'auction not found', 'AUCTION_NOT_FOUND');
        }

        const metrics = await this.getAuctionRealtimeMetrics(auction.id);
        const streamSession = auction.liveRoomId
            ? await LiveStreamSession.findOne({
                where: {
                    liveRoomId: auction.liveRoomId,
                    status: 'LIVE'
                },
                order: [['createdAt', 'DESC']]
            })
            : null;
        const [favorite, reminder, favoriteCount] = await Promise.all([
            user ? AuctionFavorite.findOne({ where: { auctionId: Number(auctionId), userId: user.id } }) : null,
            user ? AuctionReminder.findOne({ where: { auctionId: Number(auctionId), userId: user.id } }) : null,
            AuctionFavorite.count({ where: { auctionId: Number(auctionId) } })
        ]);
        const lot = normalizeLot({
            ...auction.toJSON(),
            bidCount: auction.bids?.length || 0,
            watchCount: metrics.onlineCount
        });

        return {
            ...lot,
            description: auction.item?.description || '',
            images: auction.item?.imageUrls?.length ? auction.item.imageUrls : [auction.item?.imageUrl].filter(Boolean),
            itemSource: auction.item?.source || '',
            itemEra: auction.item?.era || '',
            itemSpecification: auction.item?.specification || '',
            itemCategory: auction.item?.category || '',
            itemInventory: Number(auction.item?.inventory || 0),
            itemName: auction.item?.name || auction.title || '',
            likes: metrics.likes,
            onlineCount: metrics.onlineCount,
            favoriteCount,
            isFavorite: Boolean(favorite),
            reminderEnabled: Boolean(reminder?.enabled),
            countdownSeconds: Math.max(0, Math.floor((new Date(auction.endTime).getTime() - Date.now()) / 1000)),
            highestBidderId: auction.highestBidderId || null,
            livePlaybackUrl: streamSession?.playbackUrl || '',
            bidHistory: (auction.bids || []).map((bid) => ({
                id: String(bid.id),
                bidPrice: formatMoney(bid.bidPrice),
                createdAt: bid.createdAt,
                user: bid.user ? {
                    id: String(bid.user.id),
                    name: bid.user.displayName || bid.user.username
                } : null
            }))
        };
    }

    async listLiveRooms(user = null) {
        const roomWhere = user?.role === USER_ROLES.MERCHANT_ADMIN
            ? { sellerId: user.id }
            : {};

        const rooms = await LiveRoom.findAll({
            where: roomWhere,
            include: [{ model: User, as: 'seller', attributes: ['id', 'username', 'displayName'] }],
            order: [['createdAt', 'DESC']]
        });

        return Promise.all(rooms.map(async (room) => {
            const [auctions, metrics, streamSession] = await Promise.all([
                Auction.findAll({
                    where: { liveRoomId: room.roomKey },
                    include: [{ model: AuctionItem, as: 'item' }]
                }),
                this.getLiveRoomRealtimeMetrics(room.roomKey),
                LiveStreamSession.findOne({
                    where: { liveRoomId: room.roomKey },
                    order: [['createdAt', 'DESC']]
                })
            ]);

            return normalizeRoom(
                room.toJSON(),
                auctions.map((item) => item.toJSON()),
                metrics,
                streamSession?.toJSON ? streamSession.toJSON() : streamSession
            );
        }));
    }

    async getDashboard(user) {
        const sellerWhere = user?.role === USER_ROLES.MERCHANT_ADMIN ? { sellerId: user.id } : {};
        const [auctions, orders, users] = await Promise.all([
            Auction.findAll({ where: sellerWhere }),
            Order.findAll({
                include: [{
                    model: Auction,
                    as: 'auction',
                    attributes: ['id', 'sellerId']
                }]
            }),
            User.count({ where: user?.role === USER_ROLES.MERCHANT_ADMIN ? {} : { role: USER_ROLES.USER } })
        ]);

        const filteredOrders = user?.role === USER_ROLES.MERCHANT_ADMIN
            ? orders.filter((order) => order.auction?.sellerId === user.id)
            : orders;

        const liveCount = auctions.filter((item) => [AUCTION_STATUS.ACTIVE, AUCTION_STATUS.EXTENDED].includes(item.status)).length;
        const bidCount = await BidRecord.count({
            include: [{
                model: Auction,
                as: 'auction',
                where: sellerWhere,
                attributes: []
            }]
        });

        const totalAmount = filteredOrders.reduce((sum, item) => sum + Number(item.finalPrice || 0), 0);
        const roomIds = [...new Set(auctions.map((item) => item.liveRoomId).filter(Boolean))];
        let totalOnline = 0;
        for (const roomId of roomIds) {
            const metrics = await this.getLiveRoomRealtimeMetrics(roomId);
            totalOnline += Number(metrics.onlineCount || 0);
        }

        return {
            stats: {
                liveCount,
                bidCount,
                totalAmount: formatMoney(totalAmount),
                totalOnline,
                userCount: users
            }
        };
    }

    async getAnalytics(user = null) {
        const sellerWhere = user?.role === USER_ROLES.MERCHANT_ADMIN ? { sellerId: user.id } : {};
        const auctions = await Auction.findAll({
            where: sellerWhere,
            include: [{ model: AuctionItem, as: 'item', attributes: ['category'] }],
            order: [['createdAt', 'ASC']]
        });
        const bidRecords = await BidRecord.findAll({
            include: [{
                model: Auction,
                as: 'auction',
                where: sellerWhere,
                attributes: ['id']
            }],
            order: [['createdAt', 'ASC']]
        });
        const orders = await Order.findAll({
            include: [{
                model: Auction,
                as: 'auction',
                where: sellerWhere,
                attributes: ['id', 'sellerId']
            }],
            order: [['createdAt', 'ASC']]
        });

        const dayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
        const trafficMap = new Map(dayLabels.map((label) => [label, {
            name: label,
            viewers: 0,
            bids: 0,
            amount: 0
        }]));

        const roomIds = [...new Set(auctions.map((auction) => auction.liveRoomId).filter(Boolean))];
        const roomMetrics = await Promise.all(roomIds.map(async (liveRoomId) => {
            const metrics = await this.getLiveRoomRealtimeMetrics(liveRoomId);
            return Number(metrics.onlineCount || 0);
        }));
        const currentWeekdayKey = dayLabels[new Date().getDay() === 0 ? 6 : new Date().getDay() - 1];
        const currentEntry = trafficMap.get(currentWeekdayKey);
        currentEntry.viewers = roomMetrics.reduce((sum, value) => sum + value, 0);

        bidRecords.forEach((record) => {
            const key = dayLabels[new Date(record.createdAt).getDay() === 0 ? 6 : new Date(record.createdAt).getDay() - 1];
            const entry = trafficMap.get(key);
            entry.bids += 1;
        });

        orders.forEach((order) => {
            const key = dayLabels[new Date(order.createdAt).getDay() === 0 ? 6 : new Date(order.createdAt).getDay() - 1];
            const entry = trafficMap.get(key);
            entry.amount += Number(order.finalPrice || 0);
        });

        const categoryMap = new Map();
        auctions.forEach((auction) => {
            const category = auction.item?.category || 'uncategorized';
            categoryMap.set(category, (categoryMap.get(category) || 0) + 1);
        });

        const rankings = await this.getRankings(user);

        return {
            traffic: Array.from(trafficMap.values()),
            categories: Array.from(categoryMap.entries()).map(([name, value]) => ({ name, value })),
            rankings
        };
    }

    async listOrders(user = null) {
        const orders = await Order.findAll({
            include: [
                {
                    model: Auction,
                    as: 'auction',
                    attributes: ['id', 'title', 'sellerId']
                },
                {
                    model: AuctionItem,
                    as: 'item',
                    attributes: ['id', 'name']
                },
                {
                    model: User,
                    as: 'buyer',
                    attributes: ['id', 'username', 'displayName']
                },
                {
                    model: PaymentOrder,
                    as: 'paymentOrder'
                },
                {
                    model: Shipment,
                    as: 'shipment'
                },
                {
                    model: AfterSaleRequest,
                    as: 'afterSaleRequests'
                }
            ],
            order: [['createdAt', 'DESC']]
        });

        return orders
            .filter((order) => !user || user.role !== USER_ROLES.MERCHANT_ADMIN || order.auction?.sellerId === user.id)
            .map((order) => ({
                id: String(order.id),
                orderNo: `ORDER-${String(order.id).padStart(6, '0')}`,
                lotTitle: order.auction?.title || order.item?.name || '',
                buyer: order.buyer?.displayName || order.buyer?.username || '',
                amount: formatMoney(order.finalPrice),
                status: mapOrderStatus(order),
                createdAt: order.createdAt,
                paymentStatus: order.paymentStatus,
                shippingStatus: order.shippingStatus,
                receiverName: order.receiverName,
                receiverPhone: order.receiverPhone,
                receiverAddress: order.receiverAddress,
                paymentOrder: order.paymentOrder || null,
                shipment: order.shipment || null,
                afterSaleRequests: order.afterSaleRequests || []
            }));
    }

    async listUsers(user) {
        const sellerId = user?.role === USER_ROLES.MERCHANT_ADMIN ? user.id : null;

        if (!sellerId) {
            return [];
        }

        const [sellerAuctions, sellerOrders, sellerFavorites] = await Promise.all([
            Auction.findAll({
                where: { sellerId },
                attributes: ['id']
            }),
            Order.findAll({
                include: [{
                    model: Auction,
                    as: 'auction',
                    where: { sellerId },
                    attributes: ['id']
                }],
                attributes: ['buyerId']
            }),
            AuctionFavorite.findAll({
                include: [{
                    model: Auction,
                    as: 'auction',
                    where: { sellerId },
                    attributes: ['id']
                }],
                attributes: ['userId']
            })
        ]);

        const auctionIds = sellerAuctions.map((item) => item.id);
        if (!auctionIds.length) {
            return [];
        }

        const sellerBids = await BidRecord.findAll({
            where: {
                auctionId: { [Op.in]: auctionIds }
            },
            attributes: ['userId']
        });

        const relatedUserIds = new Set([
            ...sellerBids.map((item) => item.userId),
            ...sellerOrders.map((item) => item.buyerId),
            ...sellerFavorites.map((item) => item.userId)
        ].filter(Boolean));

        if (!relatedUserIds.size) {
            return [];
        }

        const users = await User.findAll({
            where: {
                id: { [Op.in]: [...relatedUserIds] },
                role: USER_ROLES.USER
            },
            order: [['createdAt', 'DESC']]
        });

        return Promise.all(users.map(async (targetUser) => {
            const metadata = parseUserMetadata(targetUser);
            const merchantMeta = getMerchantScopedUserMeta(metadata, sellerId);
            const isVip = Boolean(merchantMeta.isVip) || targetUser.sellerDepositPaid;
            const bidCount = await BidRecord.count({
                where: {
                    userId: targetUser.id,
                    auctionId: { [Op.in]: auctionIds }
                }
            });

            return {
                id: String(targetUser.id),
                nickname: targetUser.displayName || targetUser.username,
                avatar: targetUser.avatarUrl || '',
                level: isVip ? 'VIP' : 'STANDARD',
                phone: targetUser.phone || '',
                bidCount: String(bidCount),
                status: targetUser.accountStatus === 'DISABLED' ? 'disabled' : 'active'
            };
        }));
    }

    async getFinanceSummary(user = null) {
        const orders = await Order.findAll({
            include: [{
                model: Auction,
                as: 'auction',
                attributes: ['sellerId']
            }]
        });

        const filteredOrders = user?.role === USER_ROLES.MERCHANT_ADMIN
            ? orders.filter((order) => order.auction?.sellerId === user.id)
            : orders;

        const totalAmount = filteredOrders.reduce((sum, item) => sum + Number(item.finalPrice || 0), 0);
        const paidAmount = filteredOrders
            .filter((item) => item.paymentStatus === PAYMENT_STATUS.PAID)
            .reduce((sum, item) => sum + Number(item.finalPrice || 0), 0);
        const pendingAmount = filteredOrders
            .filter((item) => item.paymentStatus === PAYMENT_STATUS.PENDING)
            .reduce((sum, item) => sum + Number(item.finalPrice || 0), 0);
        const feeAmount = totalAmount * 0.05;

        return [
            { title: 'availableBalance', value: formatMoney(paidAmount - feeAmount), trend: '+0.0%' },
            { title: 'monthlyAmount', value: formatMoney(totalAmount), trend: '+0.0%' },
            { title: 'serviceFee', value: formatMoney(feeAmount), trend: '+0.0%' },
            { title: 'pendingSettlement', value: formatMoney(pendingAmount), trend: '+0.0%' }
        ];
    }

    async listFinanceRecords(user = null) {
        const orders = await this.listOrders(user);
        return orders.map((order) => ({
            id: order.id,
            type: order.status === 'pending_payment' ? 'sale_pending_payment' : 'sale_income',
            amount: order.amount,
            status: order.status,
            createdAt: order.createdAt
        }));
    }

    async search(keyword, user = null) {
        if (!String(keyword || '').trim()) {
            return {
                lots: [],
                liveRooms: [],
                users: []
            };
        }

        const [lots, liveRooms, users] = await Promise.all([
            this.listLots({ keyword }, user),
            this.listLiveRooms(user),
            this.listUsers()
        ]);

        const normalizedKeyword = String(keyword || '').trim().toLowerCase();
        const matches = (value) => String(value || '').toLowerCase().includes(normalizedKeyword);

        return {
            lots: lots.filter((item) => matches(item.title) || matches(item.category) || matches(item.lotNo)),
            liveRooms: liveRooms.filter((item) => matches(item.title) || matches(item.anchor)),
            users: users.filter((item) => matches(item.nickname))
        };
    }

    async getRankings(user = null) {
        const lots = await this.listLots({}, user);
        return {
            hot: [...lots].sort((left, right) => Number(right.watchCount) - Number(left.watchCount)).slice(0, 10),
            price: [...lots].sort((left, right) => Number(right.currentPrice) - Number(left.currentPrice)).slice(0, 10),
            bid: [...lots].sort((left, right) => Number(right.bidCount) - Number(left.bidCount)).slice(0, 10)
        };
    }

    async getAuctionRealtimeMetrics(auctionId) {
        const [state, onlineCount, likes] = await Promise.all([
            this.cacheService.getJson(`auction:state:${auctionId}`, {}),
            this.cacheService.getJson(`auction:metrics:${auctionId}:online`, 0),
            this.cacheService.getJson(`auction:metrics:${auctionId}:likes`, 0)
        ]);

        return {
            currentPrice: state?.currentPrice || 0,
            onlineCount: Number(onlineCount || 0),
            likes: Number(likes || 0)
        };
    }

    async getLiveRoomRealtimeMetrics(liveRoomId) {
        const [onlineCount, likes, status] = await Promise.all([
            this.cacheService.getJson(`live-room:${liveRoomId}:online`, 0),
            this.cacheService.getJson(`live-room:${liveRoomId}:likes`, 0),
            this.cacheService.getJson(`live-room:${liveRoomId}:status`, 'UPCOMING')
        ]);

        return {
            onlineCount: Number(onlineCount || 0),
            likes: Number(likes || 0),
            status
        };
    }
}

module.exports = { DesktopQueryService };
