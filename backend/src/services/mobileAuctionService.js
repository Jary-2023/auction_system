const { Op } = require('sequelize');
const { Auction, AuctionItem, BidRecord, Order, User, LiveRoom } = require('../models');
const { AUCTION_STATUS, PAYMENT_STATUS } = require('../constants');
const { HttpError } = require('../utils/httpError');

const DEFAULT_SHOP_LOGO = 'https://dummyimage.com/120x120/e7d7b1/1f1711&text=Shop';
const DEFAULT_ITEM_IMAGE = 'https://dummyimage.com/640x360/e7d7b1/1f1711&text=Auction+Item';
const DEFAULT_DELIVERY_TAG = '顺丰配送';
const DEFAULT_SERVICES = [
    { code: 'NO_RETURN', label: '不支持7天无理由', description: '拍卖商品为特殊交易，不支持无理由退换。' },
    { code: 'DEPOSIT', label: '保证金说明', description: '保证金规则以后端状态与场次公告为准。' },
    { code: 'DELIVERY', label: '自提 / 邮寄', description: '支持自提或邮寄，运费由买家承担。' }
];
const DEFAULT_COLLAPSE_INFO = [
    { key: 'bidding', title: '竞价说明', content: '出价后按系统规则进入窗口结算，最终以拍卖结果为准。' },
    { key: 'logistics', title: '物流说明', content: '成交后可选择自提或邮寄，实际运费以商家确认为准。' },
    { key: 'agreement', title: '协议', content: '参与拍卖即视为接受本场拍卖规则与服务条款。' }
];

function normalizeImageUrls(imageUrls, imageUrl) {
    const values = Array.isArray(imageUrls)
        ? imageUrls
        : imageUrl
            ? [imageUrl]
            : [];

    return values
        .map((value) => (typeof value === 'string' ? value.trim() : ''))
        .filter(Boolean);
}

function getPrimaryImage(item) {
    return normalizeImageUrls(item?.imageUrls, item?.imageUrl)[0] || DEFAULT_ITEM_IMAGE;
}

function buildStatusView(auction) {
    if ([AUCTION_STATUS.ACTIVE, AUCTION_STATUS.EXTENDED].includes(auction.status)) {
        return { code: 'active', label: '正在拍卖' };
    }

    if (auction.status === AUCTION_STATUS.SCHEDULED || auction.status === AUCTION_STATUS.DRAFT) {
        return { code: 'not_started', label: '即将开始' };
    }

    if (auction.status === AUCTION_STATUS.SOLD) {
        return { code: 'ended', label: '拍卖结束' };
    }

    if (auction.status === AUCTION_STATUS.FAILED) {
        return { code: 'failed', label: '流拍' };
    }

    return { code: 'ended', label: '已结束' };
}

function buildPriceView(auction) {
    if (auction.status === AUCTION_STATUS.SOLD) {
        return {
            price: Number(auction.currentPrice || 0),
            priceLabel: '落槌价'
        };
    }

    if ([AUCTION_STATUS.ACTIVE, AUCTION_STATUS.EXTENDED].includes(auction.status)) {
        return {
            price: Number(auction.currentPrice || auction.startingPrice || 0),
            priceLabel: '当前价'
        };
    }

    return {
        price: Number(auction.startingPrice || 0),
        priceLabel: '起拍价'
    };
}

function inferActionState({ auction, order, userId, hasBidRecord }) {
    if (order && order.buyerId === userId && order.paymentStatus === PAYMENT_STATUS.PENDING) {
        return {
            code: 'PAY_NOW',
            label: '去支付',
            enabled: true,
            target: 'pay_order',
            payload: {
                orderId: order.id,
                auctionId: auction.id
            }
        };
    }

    if ([AUCTION_STATUS.ACTIVE, AUCTION_STATUS.EXTENDED].includes(auction.status)) {
        return {
            code: hasBidRecord ? 'CONTINUE_BIDDING' : 'BID_NOW',
            label: hasBidRecord ? '继续出价' : '立即出价',
            enabled: true,
            target: 'bid',
            payload: {
                auctionId: auction.id
            }
        };
    }

    if (auction.status === AUCTION_STATUS.SOLD) {
        return {
            code: 'VIEW_RESULT',
            label: '查看详情',
            enabled: true,
            target: 'view_result',
            payload: {
                auctionId: auction.id
            }
        };
    }

    if (auction.status === AUCTION_STATUS.SCHEDULED || auction.status === AUCTION_STATUS.DRAFT) {
        return {
            code: 'REMIND_PENDING',
            label: '提醒我',
            enabled: false,
            target: 'not_supported',
            payload: {
                reason: 'remind_not_supported'
            }
        };
    }

    return {
        code: 'ENDED_DISABLED',
        label: '拍卖已结束',
        enabled: false,
        target: 'none',
        payload: {
            auctionId: auction.id
        }
    };
}

function parseDescription(item, auction) {
    return {
        name: item?.name || auction.title,
        size: auction.title || '',
        condition: item?.description || '以商品图片和拍卖说明为准。',
        content: item?.description || ''
    };
}

function buildShopCard(seller) {
    return {
        shopId: String(seller.id),
        shopName: seller.displayName || seller.username,
        logo: DEFAULT_SHOP_LOGO,
        rating: 4.6,
        isFollowed: false
    };
}

function buildProductCard(auction) {
    const item = auction.item || {};
    const status = buildStatusView(auction);
    const priceView = buildPriceView(auction);

    return {
        productId: String(auction.id),
        auctionId: auction.id,
        lotNo: `lot${auction.id}`,
        title: auction.title || item.name || '',
        size: item.name || '',
        imageUrl: getPrimaryImage(item),
        imageUrls: normalizeImageUrls(item.imageUrls, item.imageUrl),
        price: priceView.price,
        priceLabel: priceView.priceLabel,
        status: status.code,
        statusLabel: status.label,
        deliveryTag: DEFAULT_DELIVERY_TAG,
        startTime: auction.startTime,
        endTime: auction.endTime
    };
}

function getOrderForAuction(ordersByAuctionId, auctionId) {
    return ordersByAuctionId.get(Number(auctionId)) || null;
}

class MobileAuctionService {
    async getShopDetail(shopId) {
        const seller = await User.findByPk(shopId);
        if (!seller) {
            throw new HttpError(404, 'shop not found', 'SHOP_NOT_FOUND');
        }

        return buildShopCard(seller);
    }

    async getShopProducts({ shopId, keyword = '', sortType = 'default', sortOrder = 'desc', page = 1, pageSize = 20 }) {
        const seller = await User.findByPk(shopId);
        if (!seller) {
            throw new HttpError(404, 'shop not found', 'SHOP_NOT_FOUND');
        }

        const where = { sellerId: seller.id };
        if (keyword) {
            where[Op.or] = [
                { title: { [Op.like]: `%${keyword}%` } },
                { '$item.name$': { [Op.like]: `%${keyword}%` } },
                { '$item.description$': { [Op.like]: `%${keyword}%` } }
            ];
        }

        let order;
        if (sortType === 'sales') {
            order = [['currentPrice', sortOrder === 'asc' ? 'ASC' : 'DESC'], ['createdAt', 'DESC']];
        } else if (sortType === 'new') {
            order = [['startTime', sortOrder === 'asc' ? 'ASC' : 'DESC'], ['createdAt', 'DESC']];
        } else if (sortType === 'price') {
            order = [['currentPrice', sortOrder === 'asc' ? 'ASC' : 'DESC'], ['startingPrice', sortOrder === 'asc' ? 'ASC' : 'DESC']];
        } else {
            order = [['createdAt', 'DESC']];
        }

        const offset = (Math.max(1, Number(page)) - 1) * Math.max(1, Number(pageSize));
        const limit = Math.max(1, Math.min(50, Number(pageSize)));

        const { rows, count } = await Auction.findAndCountAll({
            where,
            include: [
                { model: AuctionItem, as: 'item' },
                { model: User, as: 'seller', attributes: ['id', 'username', 'displayName'] },
                { model: User, as: 'highestBidder', attributes: ['id', 'username', 'displayName'] }
            ],
            order,
            limit,
            offset
        });

        return {
            shop: buildShopCard(seller),
            list: rows.map(buildProductCard),
            page: Number(page),
            pageSize: limit,
            total: count,
            hasMore: offset + rows.length < count
        };
    }

    async getProductDetail(productId, userId = null) {
        const auction = await Auction.findByPk(productId, {
            include: [
                { model: AuctionItem, as: 'item' },
                { model: User, as: 'seller', attributes: ['id', 'username', 'displayName'] },
                { model: User, as: 'highestBidder', attributes: ['id', 'username', 'displayName'] },
                {
                    model: BidRecord,
                    as: 'bids',
                    include: [{ model: User, as: 'user', attributes: ['id', 'username', 'displayName'] }]
                }
            ]
        });

        if (!auction) {
            throw new HttpError(404, 'product not found', 'PRODUCT_NOT_FOUND');
        }

        const order = await Order.findOne({ where: { auctionId: auction.id } });
        const imageUrls = normalizeImageUrls(auction.item?.imageUrls, auction.item?.imageUrl);
        const hasBidRecord = Boolean(userId) && (auction.bids || []).some((record) => Number(record.userId) === Number(userId));
        const status = buildStatusView(auction);
        const actionState = inferActionState({
            auction,
            order,
            userId,
            hasBidRecord
        });

        const sortedBids = [...(auction.bids || [])].sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime());

        return {
            productId: String(auction.id),
            lotNo: `lot${auction.id}`,
            title: auction.title || auction.item?.name || '',
            size: auction.item?.name || '',
            status: status.code,
            statusLabel: status.label,
            hammerPrice: auction.status === AUCTION_STATUS.SOLD ? Number(auction.currentPrice || 0) : null,
            startPrice: Number(auction.startingPrice || 0),
            currentPrice: Number(auction.currentPrice || auction.startingPrice || 0),
            deposit: Number(Math.max(0, Math.floor((auction.startingPrice || 0) * 0.3))),
            images: imageUrls.length ? imageUrls : [DEFAULT_ITEM_IMAGE],
            detailImages: imageUrls.length ? imageUrls : [DEFAULT_ITEM_IMAGE],
            services: DEFAULT_SERVICES,
            collapseInfo: DEFAULT_COLLAPSE_INFO,
            bidRecords: sortedBids.map((record, index) => ({
                id: record.id,
                userName: record.user?.displayName || record.user?.username || `用户${record.userId}`,
                avatar: DEFAULT_SHOP_LOGO,
                bidPrice: Number(record.bidPrice || 0),
                bidTime: record.createdAt,
                isHighest: index === 0
            })),
            description: parseDescription(auction.item, auction),
            shop: buildShopCard(auction.seller),
            deliveryTag: DEFAULT_DELIVERY_TAG,
            actionState,
            order: order ? {
                orderId: order.id,
                paymentStatus: order.paymentStatus
            } : null,
            auctionMeta: {
                auctionId: auction.id,
                liveRoomId: auction.liveRoomId,
                startTime: auction.startTime,
                endTime: auction.endTime
            }
        };
    }

    async getMyList({ userId, tab = 'participating', page = 1, pageSize = 20 }) {
        const normalizedTab = String(tab || 'participating');
        const limit = Math.max(1, Math.min(50, Number(pageSize)));
        const offset = (Math.max(1, Number(page)) - 1) * limit;

        if (normalizedTab === 'followed' || normalizedTab === 'registered') {
            return {
                tab: normalizedTab,
                list: [],
                page: Number(page),
                pageSize: limit,
                total: 0,
                hasMore: false,
                notSupportedYet: true
            };
        }

        let auctionIds = [];

        if (normalizedTab === 'pending_payment') {
            const orders = await Order.findAll({
                where: {
                    buyerId: userId,
                    paymentStatus: PAYMENT_STATUS.PENDING
                },
                order: [['createdAt', 'DESC']]
            });
            auctionIds = orders.map((order) => order.auctionId);
        } else if (normalizedTab === 'won') {
            const orders = await Order.findAll({
                where: { buyerId: userId },
                order: [['createdAt', 'DESC']]
            });
            auctionIds = orders.map((order) => order.auctionId);
        } else {
            const bidRecords = await BidRecord.findAll({
                where: { userId },
                attributes: ['auctionId'],
                group: ['auctionId'],
                order: [['auctionId', 'DESC']]
            });
            auctionIds = bidRecords.map((record) => record.auctionId);
        }

        if (!auctionIds.length) {
            return {
                tab: normalizedTab,
                list: [],
                page: Number(page),
                pageSize: limit,
                total: 0,
                hasMore: false,
                notSupportedYet: false
            };
        }

        const auctionWhere = { id: auctionIds };
        if (normalizedTab === 'participating') {
            auctionWhere.status = { [Op.in]: [AUCTION_STATUS.ACTIVE, AUCTION_STATUS.EXTENDED, AUCTION_STATUS.SCHEDULED, AUCTION_STATUS.DRAFT] };
        } else if (normalizedTab === 'ended') {
            auctionWhere.status = { [Op.in]: [AUCTION_STATUS.SOLD, AUCTION_STATUS.CANCELLED, AUCTION_STATUS.FAILED] };
        }

        const allAuctions = await Auction.findAll({
            where: auctionWhere,
            include: [
                { model: AuctionItem, as: 'item' },
                { model: User, as: 'seller', attributes: ['id', 'username', 'displayName'] }
            ],
            order: [['updatedAt', 'DESC']]
        });

        const orders = await Order.findAll({
            where: { auctionId: allAuctions.map((auction) => auction.id) }
        });
        const ordersByAuctionId = new Map(orders.map((order) => [Number(order.auctionId), order]));

        const filteredAuctions = normalizedTab === 'won'
            ? allAuctions.filter((auction) => {
                const order = getOrderForAuction(ordersByAuctionId, auction.id);
                return order && Number(order.buyerId) === Number(userId);
            })
            : allAuctions;

        const slicedAuctions = filteredAuctions.slice(offset, offset + limit);
        const list = slicedAuctions.map((auction) => {
            const order = getOrderForAuction(ordersByAuctionId, auction.id);
            const actionState = inferActionState({
                auction,
                order,
                userId,
                hasBidRecord: true
            });

            return {
                ...buildProductCard(auction),
                shop: buildShopCard(auction.seller),
                actionState,
                paymentStatus: order?.paymentStatus || null
            };
        });

        return {
            tab: normalizedTab,
            list,
            page: Number(page),
            pageSize: limit,
            total: filteredAuctions.length,
            hasMore: offset + slicedAuctions.length < filteredAuctions.length,
            notSupportedYet: false
        };
    }
}

module.exports = { MobileAuctionService };
