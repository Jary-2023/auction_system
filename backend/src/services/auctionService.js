const { Op } = require('sequelize');
const { Auction, AuctionItem, BidRecord, Order, User } = require('../models');
const { AUCTION_STATUS } = require('../constants');
const { HttpError } = require('../utils/httpError');
const { createOrderFromAuction } = require('./orderService');

function serializeAuction(auction, extra = {}) {
    const source = auction.toJSON ? auction.toJSON() : auction;
    return {
        ...source,
        ...extra
    };
}

function displayPriceForAuction(auction) {
    if ([AUCTION_STATUS.SOLD, AUCTION_STATUS.CANCELLED].includes(auction.status)) {
        return Number(auction.currentPrice || auction.startingPrice || 0);
    }

    if (auction.status === AUCTION_STATUS.FAILED) {
        return Number(auction.startingPrice || 0);
    }

    return Number(auction.currentPrice || auction.startingPrice || 0);
}

function buildAuctionDisplay(auction) {
    const displayPrice = displayPriceForAuction(auction);
    return {
        ...auction,
        displayPrice,
        displayLabel: auction.status === AUCTION_STATUS.SOLD
            ? '落槌价'
            : auction.status === AUCTION_STATUS.CANCELLED
                ? '截断价'
                : auction.status === AUCTION_STATUS.FAILED
                    ? '起拍价'
                    : '当前价',
        isEnded: [AUCTION_STATUS.SOLD, AUCTION_STATUS.CANCELLED, AUCTION_STATUS.FAILED].includes(auction.status)
    };
}

function sortAuctions(left, right) {
    if (Number(left.lotOrder || 0) !== Number(right.lotOrder || 0)) {
        return Number(left.lotOrder || 0) - Number(right.lotOrder || 0);
    }
    return new Date(left.startTime).getTime() - new Date(right.startTime).getTime();
}

function buildLiveRoomSummary(liveRoomId, auctions) {
    const sorted = [...auctions].sort(sortAuctions);
    const currentAuction = sorted.find((auction) => [AUCTION_STATUS.ACTIVE, AUCTION_STATUS.EXTENDED].includes(auction.status)) || null;
    const upcomingAuctions = sorted.filter((auction) => [AUCTION_STATUS.DRAFT, AUCTION_STATUS.SCHEDULED].includes(auction.status));
    const endedAuctions = sorted.filter((auction) => [AUCTION_STATUS.SOLD, AUCTION_STATUS.CANCELLED, AUCTION_STATUS.FAILED].includes(auction.status));

    let roomStatus = 'UPCOMING';
    if (currentAuction) {
        roomStatus = 'LIVE';
    } else if (endedAuctions.length === sorted.length && sorted.length > 0) {
        roomStatus = 'ENDED';
    }

    return {
        id: liveRoomId,
        title: sorted[0]?.liveRoomTitle || sorted[0]?.title || liveRoomId,
        sellerId: sorted[0]?.sellerId || null,
        seller: sorted[0]?.seller || null,
        autoStartNextLotEnabled: Boolean(sorted[0]?.autoStartNextLotEnabled),
        autoStartNextLotDelaySeconds: Number(sorted[0]?.autoStartNextLotDelaySeconds || 5),
        status: roomStatus,
        auctionCount: sorted.length,
        currentAuction: currentAuction ? buildAuctionDisplay(currentAuction) : null,
        upcomingAuctions: upcomingAuctions.map(buildAuctionDisplay),
        endedAuctions: endedAuctions.map(buildAuctionDisplay),
        auctions: sorted.map(buildAuctionDisplay)
    };
}

class AuctionService {
    constructor(realtimeStore, syncService) {
        this.realtimeStore = realtimeStore;
        this.syncService = syncService;
        this.startTimers = new Map();
        this.endTimers = new Map();
        this.nextLotTimers = new Map();
        this.realtime = null;
    }

    setRealtime(realtime) {
        this.realtime = realtime;
    }

    async enrichAuctionState(auction) {
        await this.ensureAuctionLifecycle(auction);
        const state = await this.realtimeStore.getAuctionState(auction);
        return serializeAuction(auction, {
            currentPrice: state.currentPrice,
            highestBidderId: state.highestBidderId,
            ranking: state.ranking || []
        });
    }

    async listAuctions(user) {
        const where = user && user.role === 'admin'
            ? { sellerId: user.id }
            : {};

        const auctions = await Auction.findAll({
            where,
            include: [
                { model: AuctionItem, as: 'item' },
                { model: User, as: 'seller', attributes: ['id', 'username', 'displayName'] },
                { model: User, as: 'highestBidder', attributes: ['id', 'username', 'displayName'] }
            ],
            order: [['createdAt', 'DESC']]
        });

        return Promise.all(auctions.map((auction) => this.enrichAuctionState(auction)));
    }

    async listLiveRooms(user) {
        const auctions = await this.listAuctions(user);
        const grouped = new Map();

        auctions.forEach((auction) => {
            if (!grouped.has(auction.liveRoomId)) {
                grouped.set(auction.liveRoomId, []);
            }
            grouped.get(auction.liveRoomId).push(auction);
        });

        return Array.from(grouped.entries()).map(([liveRoomId, items]) => buildLiveRoomSummary(liveRoomId, items));
    }

    async getLiveRoom(liveRoomId, user) {
        const where = user && user.role === 'admin'
            ? { liveRoomId, sellerId: user.id }
            : { liveRoomId };

        const auctions = await Auction.findAll({
            where,
            include: [
                { model: AuctionItem, as: 'item' },
                { model: User, as: 'seller', attributes: ['id', 'username', 'displayName'] },
                { model: User, as: 'highestBidder', attributes: ['id', 'username', 'displayName'] }
            ],
            order: [['lotOrder', 'ASC'], ['startTime', 'ASC'], ['createdAt', 'ASC']]
        });

        if (!auctions.length) {
            throw new HttpError(404, 'live room not found', 'LIVE_ROOM_NOT_FOUND');
        }

        const hydrated = await Promise.all(auctions.map((auction) => this.enrichAuctionState(auction)));
        return buildLiveRoomSummary(liveRoomId, hydrated);
    }

    async updateLiveRoom(liveRoomId, payload, user) {
        const auctions = await Auction.findAll({
            where: { liveRoomId, sellerId: user.id },
            order: [['lotOrder', 'ASC'], ['createdAt', 'ASC']]
        });

        if (!auctions.length) {
            throw new HttpError(404, 'live room not found', 'LIVE_ROOM_NOT_FOUND');
        }

        const roomTitle = payload.liveRoomTitle;
        const orderIds = Array.isArray(payload.auctionOrder) ? payload.auctionOrder.map((value) => Number(value)) : null;
        const autoStartNextLotEnabled = payload.autoStartNextLotEnabled;
        const autoStartNextLotDelaySeconds = payload.autoStartNextLotDelaySeconds;

        for (const auction of auctions) {
            if (roomTitle !== undefined) {
                auction.liveRoomTitle = roomTitle;
            }
            if (autoStartNextLotEnabled !== undefined) {
                auction.autoStartNextLotEnabled = Boolean(autoStartNextLotEnabled);
            }
            if (autoStartNextLotDelaySeconds !== undefined) {
                auction.autoStartNextLotDelaySeconds = Number(autoStartNextLotDelaySeconds);
            }
        }

        if (orderIds) {
            const auctionMap = new Map(auctions.map((auction) => [Number(auction.id), auction]));
            if (orderIds.length !== auctions.length || orderIds.some((id) => !auctionMap.has(id))) {
                throw new HttpError(400, 'invalid auction order for live room', 'LIVE_ROOM_ORDER_INVALID');
            }

            for (let index = 0; index < orderIds.length; index += 1) {
                const auction = auctionMap.get(orderIds[index]);
                if ([AUCTION_STATUS.ACTIVE, AUCTION_STATUS.EXTENDED].includes(auction.status) && index !== 0) {
                    throw new HttpError(400, 'active item must remain at the front of the live room queue', 'LIVE_ROOM_ACTIVE_ORDER_INVALID');
                }
                auction.lotOrder = index + 1;
            }
        }

        for (const auction of auctions) {
            await auction.save();
        }

        return this.getLiveRoom(liveRoomId, user);
    }

    async getAuction(auctionId) {
        const auction = await Auction.findByPk(auctionId, {
            include: [
                { model: AuctionItem, as: 'item' },
                { model: User, as: 'seller', attributes: ['id', 'username', 'displayName'] },
                { model: User, as: 'highestBidder', attributes: ['id', 'username', 'displayName'] },
                {
                    model: BidRecord,
                    as: 'bids',
                    include: [{ model: User, as: 'user', attributes: ['id', 'username', 'displayName'] }],
                    limit: 20,
                    order: [['createdAt', 'DESC']]
                }
            ]
        });

        if (!auction) {
            throw new HttpError(404, 'auction not found', 'AUCTION_NOT_FOUND');
        }

        return this.enrichAuctionState(auction);
    }

    async getRanking(auctionId) {
        const auction = await Auction.findByPk(auctionId);
        if (!auction) {
            throw new HttpError(404, 'auction not found', 'AUCTION_NOT_FOUND');
        }
        await this.ensureAuctionLifecycle(auction);
        const state = await this.realtimeStore.getAuctionState(auction);
        return state.ranking || [];
    }

    async createAuction(payload, user) {
        const item = await AuctionItem.create({
            name: payload.item.name,
            imageUrl: payload.item.imageUrl || '',
            description: payload.item.description || ''
        });

        const liveRoomId = payload.liveRoomId || `room-${user.id}-${Date.now()}`;
        const liveRoomTitle = payload.liveRoomTitle || payload.title || item.name;
        const lotOrder = Number(payload.lotOrder || 1);

        const auction = await Auction.create({
            liveRoomId,
            liveRoomTitle,
            autoStartNextLotEnabled: Boolean(payload.autoStartNextLotEnabled),
            autoStartNextLotDelaySeconds: Number(payload.autoStartNextLotDelaySeconds || 5),
            lotOrder,
            itemId: item.id,
            sellerId: user.id,
            title: payload.title || item.name,
            startingPrice: payload.startingPrice,
            incrementAmount: payload.incrementAmount,
            ceilingPrice: payload.ceilingPrice,
            startTime: payload.startTime,
            endTime: payload.endTime,
            extensionSeconds: payload.extensionSeconds || 10,
            extensionTriggerSeconds: payload.extensionTriggerSeconds || 20,
            status: payload.status || AUCTION_STATUS.DRAFT,
            currentPrice: payload.startingPrice
        });

        await this.realtimeStore.saveAuctionState(auction.id, {
            currentPrice: auction.currentPrice,
            highestBidderId: null,
            ranking: []
        });

        await this.syncSchedule(auction);
        return this.getAuction(auction.id);
    }

    async updateAuction(auctionId, payload, user) {
        const auction = await Auction.findByPk(auctionId, {
            include: [{ model: AuctionItem, as: 'item' }]
        });

        if (!auction) {
            throw new HttpError(404, 'auction not found', 'AUCTION_NOT_FOUND');
        }
        if (user && auction.sellerId !== user.id) {
            throw new HttpError(403, 'you can only edit your own auction', 'AUCTION_EDIT_FORBIDDEN_OWNER');
        }
        if (![AUCTION_STATUS.DRAFT, AUCTION_STATUS.SCHEDULED].includes(auction.status)) {
            throw new HttpError(400, 'only draft or scheduled auctions can be edited', 'AUCTION_EDIT_FORBIDDEN');
        }

        if (payload.item) {
            await auction.item.update({
                name: payload.item.name ?? auction.item.name,
                imageUrl: payload.item.imageUrl ?? auction.item.imageUrl,
                description: payload.item.description ?? auction.item.description
            });
        }

        const editableFields = [
            'title',
            'liveRoomId',
            'liveRoomTitle',
            'autoStartNextLotEnabled',
            'autoStartNextLotDelaySeconds',
            'lotOrder',
            'startingPrice',
            'incrementAmount',
            'ceilingPrice',
            'startTime',
            'endTime',
            'extensionSeconds',
            'extensionTriggerSeconds',
            'status'
        ];

        editableFields.forEach((field) => {
            if (payload[field] !== undefined) {
                auction[field] = payload[field];
            }
        });

        if (payload.startingPrice !== undefined) {
            auction.currentPrice = payload.startingPrice;
        }

        await auction.save();
        await this.realtimeStore.saveAuctionState(auction.id, {
            currentPrice: auction.currentPrice,
            highestBidderId: auction.highestBidderId,
            ranking: []
        });
        await this.syncSchedule(auction);
        return this.getAuction(auction.id);
    }

    async startAuction(auctionId, user) {
        const auction = await Auction.findByPk(auctionId);
        if (!auction) {
            throw new HttpError(404, 'auction not found', 'AUCTION_NOT_FOUND');
        }
        if (auction.sellerId !== user.id) {
            throw new HttpError(403, 'you can only start your own auction', 'AUCTION_START_FORBIDDEN_OWNER');
        }
        if (![AUCTION_STATUS.DRAFT, AUCTION_STATUS.SCHEDULED].includes(auction.status)) {
            throw new HttpError(400, 'auction cannot be started', 'AUCTION_START_FORBIDDEN');
        }

        const activeSibling = await Auction.findOne({
            where: {
                liveRoomId: auction.liveRoomId,
                id: { [Op.ne]: auction.id },
                status: {
                    [Op.in]: [AUCTION_STATUS.ACTIVE, AUCTION_STATUS.EXTENDED]
                }
            }
        });

        if (activeSibling) {
            throw new HttpError(400, 'another item in this live room is already being auctioned', 'LIVE_ROOM_ALREADY_ACTIVE');
        }

        auction.status = AUCTION_STATUS.ACTIVE;
        await auction.save();
        await this.syncSchedule(auction);
        this.realtime?.broadcastAuctionUpdate(await this.getAuction(auction.id));
        return this.getAuction(auction.id);
    }

    async cancelAuction(auctionId, user) {
        const auction = await Auction.findByPk(auctionId);
        if (!auction) {
            throw new HttpError(404, 'auction not found', 'AUCTION_NOT_FOUND');
        }
        if (auction.sellerId !== user.id) {
            throw new HttpError(403, 'you can only cancel your own auction', 'AUCTION_CANCEL_FORBIDDEN_OWNER');
        }
        if ([AUCTION_STATUS.SOLD, AUCTION_STATUS.CANCELLED, AUCTION_STATUS.FAILED].includes(auction.status)) {
            throw new HttpError(400, 'auction cannot be cancelled', 'AUCTION_CANCEL_FORBIDDEN');
        }

        auction.status = AUCTION_STATUS.CANCELLED;
        auction.resultMessage = '竞拍已取消';
        await auction.save();
        this.clearTimer(this.startTimers, auction.id);
        this.clearTimer(this.endTimers, auction.id);
        return this.getAuction(auction.id);
    }

    scheduleNextLot(liveRoomId, delaySeconds) {
        this.clearTimer(this.nextLotTimers, liveRoomId);
        const timer = setTimeout(() => {
            this.startNextLot(liveRoomId).catch((error) => {
                console.error('Failed to auto-start next lot:', error);
            });
        }, delaySeconds * 1000);
        this.nextLotTimers.set(String(liveRoomId), timer);
    }

    async startNextLot(liveRoomId) {
        this.clearTimer(this.nextLotTimers, liveRoomId);
        const nextAuction = await Auction.findOne({
            where: {
                liveRoomId,
                status: {
                    [Op.in]: [AUCTION_STATUS.DRAFT, AUCTION_STATUS.SCHEDULED]
                }
            },
            order: [['lotOrder', 'ASC'], ['startTime', 'ASC']]
        });

        if (!nextAuction) {
            return;
        }

        const activeSibling = await Auction.findOne({
            where: {
                liveRoomId,
                id: { [Op.ne]: nextAuction.id },
                status: {
                    [Op.in]: [AUCTION_STATUS.ACTIVE, AUCTION_STATUS.EXTENDED]
                }
            }
        });

        if (activeSibling) {
            return;
        }

        nextAuction.status = AUCTION_STATUS.ACTIVE;
        await nextAuction.save();
        await this.syncSchedule(nextAuction);
        this.realtime?.broadcastAuctionUpdate(await this.getAuction(nextAuction.id));
    }

    async finishAuction(auctionId) {
        const auction = await Auction.findByPk(auctionId);
        if (!auction || [AUCTION_STATUS.SOLD, AUCTION_STATUS.CANCELLED, AUCTION_STATUS.FAILED].includes(auction.status)) {
            return auction;
        }

        if (auction.highestBidderId) {
            auction.status = AUCTION_STATUS.SOLD;
            auction.resultMessage = '竞拍成交';
            await auction.save();
            await createOrderFromAuction(auction);
        } else {
            auction.status = AUCTION_STATUS.FAILED;
            auction.resultMessage = '无人出价，流拍';
            await auction.save();
        }

        this.clearTimer(this.endTimers, auction.id);
        this.realtime?.broadcastAuctionResult(await this.getAuction(auction.id));

        if (auction.autoStartNextLotEnabled) {
            this.scheduleNextLot(auction.liveRoomId, Number(auction.autoStartNextLotDelaySeconds || 5));
        }

        return auction;
    }

    async ensureAuctionLifecycle(auction) {
        const now = Date.now();
        const startTime = new Date(auction.startTime).getTime();
        const endTime = new Date(auction.endTime).getTime();

        if (now >= endTime && ![AUCTION_STATUS.SOLD, AUCTION_STATUS.CANCELLED, AUCTION_STATUS.FAILED].includes(auction.status)) {
            await this.finishAuction(auction.id);
            await auction.reload();
            return;
        }

        if (now >= startTime && now < endTime && auction.status === AUCTION_STATUS.SCHEDULED) {
            auction.status = AUCTION_STATUS.ACTIVE;
            await auction.save();
            this.realtime?.broadcastAuctionUpdate(await this.getAuction(auction.id));
        }

        await this.syncSchedule(auction);
    }

    async syncSchedule(auction) {
        this.clearTimer(this.startTimers, auction.id);
        this.clearTimer(this.endTimers, auction.id);

        const now = Date.now();
        const startTime = new Date(auction.startTime).getTime();
        const endTime = new Date(auction.endTime).getTime();

        if (auction.status === AUCTION_STATUS.SCHEDULED && startTime > now) {
            const startTimer = setTimeout(async () => {
                const latest = await Auction.findByPk(auction.id);
                if (!latest || latest.status !== AUCTION_STATUS.SCHEDULED) {
                    return;
                }
                latest.status = AUCTION_STATUS.ACTIVE;
                await latest.save();
                this.realtime?.broadcastAuctionUpdate(await this.getAuction(latest.id));
                await this.syncSchedule(latest);
            }, startTime - now);
            this.startTimers.set(String(auction.id), startTimer);
        }

        if ([AUCTION_STATUS.ACTIVE, AUCTION_STATUS.EXTENDED].includes(auction.status) && endTime > now) {
            const endTimer = setTimeout(() => {
                this.finishAuction(auction.id).catch((error) => {
                    console.error('Failed to finish auction:', error);
                });
            }, endTime - now);
            this.endTimers.set(String(auction.id), endTimer);
        }
    }

    clearTimer(timerMap, auctionId) {
        const key = String(auctionId);
        if (timerMap.has(key)) {
            clearTimeout(timerMap.get(key));
            timerMap.delete(key);
        }
    }

    clearAuctionTimers(auctionId) {
        this.clearTimer(this.startTimers, auctionId);
        this.clearTimer(this.endTimers, auctionId);
    }

    async bootstrapSchedules() {
        const auctions = await Auction.findAll();
        for (const auction of auctions) {
            await this.ensureAuctionLifecycle(auction);
        }
    }

    shutdown() {
        for (const timer of this.startTimers.values()) {
            clearTimeout(timer);
        }
        for (const timer of this.endTimers.values()) {
            clearTimeout(timer);
        }
        for (const timer of this.nextLotTimers.values()) {
            clearTimeout(timer);
        }
        this.startTimers.clear();
        this.endTimers.clear();
        this.nextLotTimers.clear();
    }

    async listOrders() {
        return Order.findAll({
            include: [
                { model: Auction, as: 'auction' },
                { model: User, as: 'buyer', attributes: ['id', 'username', 'displayName'] },
                { model: AuctionItem, as: 'item' }
            ],
            order: [['createdAt', 'DESC']]
        });
    }
}

module.exports = {
    AuctionService,
    serializeAuction,
    buildLiveRoomSummary
};
