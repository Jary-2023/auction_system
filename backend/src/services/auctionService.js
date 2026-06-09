const { Op } = require('sequelize');
const { Auction, AuctionItem, BidRecord, Order, User, LiveRoom } = require('../models');
const { AUCTION_STATUS, USER_ROLES } = require('../constants');
const { HttpError } = require('../utils/httpError');
const { normalizeAuctionStatus } = require('../utils/auctionStatus');
const { createOrderFromAuction } = require('./orderService');
const { auctionDetailKey, auctionRankingKey, auctionBidReadKey } = require('./cacheKeys');
const { buildPrimaryJsonOptions, buildPrimaryManagedOptions } = require('./cacheReadPolicies');
const { assertSellerDepositQualified } = require('./sellerDepositService');

function normalizeAuctionId(auctionId) {
    const numericId = Number(auctionId);
    if (!Number.isInteger(numericId) || numericId <= 0) {
        throw new HttpError(400, 'invalid auction id', 'INVALID_AUCTION_ID');
    }
    return numericId;
}

function normalizeImageUrls(input, fallbackImageUrl = '') {
    const values = Array.isArray(input)
        ? input
        : typeof input === 'string' && input
            ? [input]
            : fallbackImageUrl
                ? [fallbackImageUrl]
                : [];

    return values
        .map((value) => (typeof value === 'string' ? value.trim() : ''))
        .filter(Boolean);
}

function serializeAuction(auction, extra = {}) {
    const source = auction.toJSON ? auction.toJSON() : auction;
    const normalizedItem = source.item
        ? {
            ...source.item,
            imageUrls: normalizeImageUrls(source.item.imageUrls, source.item.imageUrl),
            imageUrl: normalizeImageUrls(source.item.imageUrls, source.item.imageUrl)[0] || ''
        }
        : source.item;

    return {
        ...source,
        item: normalizedItem,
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
            ? '成交价'
            : auction.status === AUCTION_STATUS.CANCELLED
                ? '结束价'
                : auction.status === AUCTION_STATUS.FAILED
                    ? '起拍价'
                    : '当前价',
        isEnded: [AUCTION_STATUS.SOLD, AUCTION_STATUS.CANCELLED, AUCTION_STATUS.FAILED].includes(auction.status)
    };
}

function getAuctionDurationMinutes(auction) {
    return Math.max(1, Number(auction.durationMinutes || 30));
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
    const upcomingAuctions = sorted.filter((auction) => [AUCTION_STATUS.DRAFT, AUCTION_STATUS.SCHEDULED, AUCTION_STATUS.PAUSED].includes(auction.status));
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
    constructor(realtimeStore, syncService, cacheService = null, cacheConsistencyService = null, auctionAssistantService = null) {
        this.realtimeStore = realtimeStore;
        this.syncService = syncService;
        this.cacheService = cacheService;
        this.cacheConsistencyService = cacheConsistencyService;
        this.auctionAssistantService = auctionAssistantService;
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
        const recommendedBids = await this.realtimeStore.getRecommendedBids({
            ...(auction.toJSON ? auction.toJSON() : auction),
            currentPrice: state.currentPrice
        });
        return serializeAuction(auction, {
            currentPrice: state.currentPrice,
            highestBidderId: state.highestBidderId,
            ranking: state.ranking || [],
            recommendedBids
        });
    }

    async listAuctions(user) {
        const where = user && user.role === USER_ROLES.MERCHANT_ADMIN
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
        const where = user && user.role === USER_ROLES.MERCHANT_ADMIN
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

        const roomTitle = payload.title ?? payload.liveRoomTitle;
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

        await Promise.all(auctions.map((auction) => this.cacheConsistencyService?.invalidateAuction(auction.id, auction.liveRoomId)));

        return this.getLiveRoom(liveRoomId, user);
    }

    async getAuction(auctionId) {
        const normalizedAuctionId = normalizeAuctionId(auctionId);
        if (!this.cacheService) {
            const auction = await this.findAuctionById(normalizedAuctionId);
            if (!auction) {
                throw new HttpError(404, 'auction not found', 'AUCTION_NOT_FOUND');
            }
            return this.enrichAuctionState(auction);
        }

        const cached = await this.cacheService.getOrLoadJson(auctionDetailKey(normalizedAuctionId), async () => {
            const auction = await this.findAuctionById(normalizedAuctionId);
            if (!auction) {
                return null;
            }
            return this.enrichAuctionState(auction);
        }, buildPrimaryManagedOptions({
            ttlSeconds: 15,
            staleTtlSeconds: 20,
            nullTtlSeconds: 5,
            cacheNull: true,
            useLocalCache: true
        }));

        if (!cached) {
            throw new HttpError(404, 'auction not found', 'AUCTION_NOT_FOUND');
        }

        return cached;
    }

    async getRanking(auctionId) {
        const normalizedAuctionId = normalizeAuctionId(auctionId);
        const auction = await Auction.findByPk(normalizedAuctionId);
        if (!auction) {
            throw new HttpError(404, 'auction not found', 'AUCTION_NOT_FOUND');
        }
        await this.ensureAuctionLifecycle(auction);
        if (!this.cacheService) {
            const state = await this.realtimeStore.getAuctionState(auction);
            return state.ranking || [];
        }

        return this.cacheService.getOrLoadJson(auctionRankingKey(normalizedAuctionId), async () => {
            const state = await this.realtimeStore.getAuctionState(auction);
            return state.ranking || [];
        }, buildPrimaryManagedOptions({
            ttlSeconds: 10,
            staleTtlSeconds: 8,
            cacheNull: false,
            useLocalCache: true
        }));
    }

    async getAuctionBidReadModel(auctionId) {
        const normalizedAuctionId = normalizeAuctionId(auctionId);
        if (!this.cacheService) {
            const auction = await Auction.findByPk(normalizedAuctionId);
            return auction ? this.buildAuctionBidReadModel(auction) : null;
        }

        return this.cacheService.getOrLoadJson(auctionBidReadKey(normalizedAuctionId), async () => {
            const auction = await Auction.findByPk(normalizedAuctionId);
            return auction ? this.buildAuctionBidReadModel(auction) : null;
        }, buildPrimaryManagedOptions({
            ttlSeconds: 10,
            staleTtlSeconds: 8,
            nullTtlSeconds: 3,
            cacheNull: true,
            localTtlMs: 500
        }));
    }

    buildAuctionBidReadModel(auction) {
        return {
            id: Number(auction.id),
            status: auction.status,
            currentPrice: Number(auction.currentPrice || 0),
            startingPrice: Number(auction.startingPrice || 0),
            incrementAmount: Number(auction.incrementAmount || 0),
            ceilingPrice: Number(auction.ceilingPrice || 0),
            highestBidderId: auction.highestBidderId ? Number(auction.highestBidderId) : null,
            endTime: auction.endTime,
            extensionSeconds: Number(auction.extensionSeconds || 0),
            extensionTriggerSeconds: Number(auction.extensionTriggerSeconds || 0),
            liveRoomId: auction.liveRoomId
        };
    }

    async createAuction(payload, user) {
        const [auction] = await this.createAuctionsBatch({
            ...payload,
            itemIds: payload.itemId ? [payload.itemId] : undefined
        }, user);
        return auction;
    }

    async createAuctionsBatch(payload, user) {
        await assertSellerDepositQualified(user.id, 'upload_lot');

        const itemIds = Array.isArray(payload.itemIds) && payload.itemIds.length
            ? payload.itemIds.map((value) => Number(value))
            : payload.itemId
                ? [Number(payload.itemId)]
                : [];
        const itemConfigs = Array.isArray(payload.itemConfigs) ? payload.itemConfigs : [];
        const itemIdsFromConfigs = itemConfigs
            .map((config) => Number(config?.itemId))
            .filter((value) => Number.isInteger(value) && value > 0);
        const resolvedItemIds = itemIds.length ? itemIds : itemIdsFromConfigs;

        if (!resolvedItemIds.length && !payload.item) {
            throw new HttpError(400, 'itemId or itemIds is required', 'ITEM_SELECTION_REQUIRED');
        }

        const items = resolvedItemIds.length
            ? await AuctionItem.findAll({ where: { id: resolvedItemIds, sellerId: user.id } })
            : [await AuctionItem.create({
                sellerId: user.id,
                name: payload.item.name,
                imageUrl: normalizeImageUrls(payload.item.imageUrls, payload.item.imageUrl)[0] || '',
                imageUrls: normalizeImageUrls(payload.item.imageUrls, payload.item.imageUrl),
                description: payload.item.description || ''
            })];

        if (resolvedItemIds.length && items.length !== resolvedItemIds.length) {
            throw new HttpError(404, 'one or more items were not found', 'ITEM_NOT_FOUND');
        }

        const itemsById = new Map(items.map((item) => [Number(item.id), item]));
        const orderedItems = resolvedItemIds.length ? resolvedItemIds.map((id) => itemsById.get(id)) : items;
        const itemConfigMap = new Map(itemConfigs.map((config) => [Number(config.itemId), config]));
        const requestedRoomId = payload.liveRoomId ? String(payload.liveRoomId).trim() : '';
        let liveRoom = null;

        if (requestedRoomId) {
            liveRoom = await LiveRoom.findOne({
                where: {
                    roomKey: requestedRoomId,
                    sellerId: user.id
                }
            });

            if (!liveRoom) {
                throw new HttpError(404, 'live room not found', 'LIVE_ROOM_NOT_FOUND');
            }
        }

        const liveRoomId = liveRoom?.roomKey || requestedRoomId || `room-${user.id}-${Date.now()}`;
        const liveRoomTitle = payload.liveRoomTitle || payload.title || liveRoom?.title || orderedItems[0].name;
        const startOrder = Number(payload.lotOrder || 1);
        const created = [];

        if (!liveRoom) {
            liveRoom = await LiveRoom.create({
                sellerId: user.id,
                roomKey: liveRoomId,
                title: liveRoomTitle,
                description: '',
                coverImageUrl: '',
                scheduledStartTime: payload.startTime || null,
                scheduledEndTime: payload.endTime || null,
                autoStartNextLotEnabled: Boolean(payload.autoStartNextLotEnabled),
                autoStartNextLotDelaySeconds: Number(payload.autoStartNextLotDelaySeconds || 5),
                status: 'UPCOMING'
            });
        } else {
            liveRoom.title = liveRoomTitle;
            liveRoom.autoStartNextLotEnabled = Boolean(payload.autoStartNextLotEnabled ?? liveRoom.autoStartNextLotEnabled);
            liveRoom.autoStartNextLotDelaySeconds = Number(payload.autoStartNextLotDelaySeconds ?? liveRoom.autoStartNextLotDelaySeconds ?? 5);
            if (payload.startTime !== undefined) {
                liveRoom.scheduledStartTime = payload.startTime || null;
            }
            if (payload.endTime !== undefined) {
                liveRoom.scheduledEndTime = payload.endTime || null;
            }
            await liveRoom.save();
        }

        for (let index = 0; index < orderedItems.length; index += 1) {
            const item = orderedItems[index];
            const config = itemConfigMap.get(Number(item.id)) || {};
            const auction = await Auction.create({
                liveRoomId,
                liveRoomTitle: liveRoom.title,
                autoStartNextLotEnabled: Boolean(liveRoom.autoStartNextLotEnabled),
                autoStartNextLotDelaySeconds: Number(liveRoom.autoStartNextLotDelaySeconds || 5),
                lotOrder: startOrder + index,
                itemId: item.id,
                sellerId: user.id,
                title: config.title || (orderedItems.length > 1 ? `${payload.title || item.name} - 第${startOrder + index}件` : (payload.title || item.name)),
                startingPrice: Number(config.startingPrice ?? payload.startingPrice),
                incrementAmount: Number(config.incrementAmount ?? payload.incrementAmount),
                ceilingPrice: Number(config.ceilingPrice ?? payload.ceilingPrice),
                startTime: config.startTime || payload.startTime,
                endTime: config.endTime || payload.endTime,
                durationMinutes: Number(config.durationMinutes ?? payload.durationMinutes ?? 30),
                extensionSeconds: Number(config.extensionSeconds ?? payload.extensionSeconds ?? 10),
                extensionTriggerSeconds: Number(config.extensionTriggerSeconds ?? payload.extensionTriggerSeconds ?? 20),
                status: normalizeAuctionStatus(config.status || payload.status, AUCTION_STATUS.DRAFT),
                currentPrice: Number(config.startingPrice ?? payload.startingPrice)
            });

            await this.realtimeStore.saveAuctionState(auction.id, {
                currentPrice: auction.currentPrice,
                highestBidderId: null,
                ranking: []
            });
            await this.realtimeStore.saveRecommendedBids(auction, null);
            await this.cacheConsistencyService?.invalidateAuction(auction.id, auction.liveRoomId);

            await this.syncSchedule(auction);
            created.push(await this.getAuction(auction.id));
        }

        return created;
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
            const normalizedImageUrls = normalizeImageUrls(payload.item.imageUrls, payload.item.imageUrl ?? auction.item.imageUrl);
            await auction.item.update({
                name: payload.item.name ?? auction.item.name,
                imageUrl: normalizedImageUrls[0] || '',
                imageUrls: normalizedImageUrls,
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
            'durationMinutes',
            'extensionSeconds',
            'extensionTriggerSeconds',
            'status'
        ];

        editableFields.forEach((field) => {
            if (payload[field] !== undefined) {
                auction[field] = field === 'status'
                    ? normalizeAuctionStatus(payload[field], auction.status)
                    : payload[field];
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
        await this.realtimeStore.saveRecommendedBids(auction, null);
        await this.cacheConsistencyService?.invalidateAuction(auction.id, auction.liveRoomId);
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
        if (![AUCTION_STATUS.DRAFT, AUCTION_STATUS.SCHEDULED, AUCTION_STATUS.PAUSED].includes(auction.status)) {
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

        const startedAt = new Date();
        auction.status = AUCTION_STATUS.ACTIVE;
        auction.startTime = startedAt;
        auction.endTime = new Date(startedAt.getTime() + (getAuctionDurationMinutes(auction) * 60 * 1000));
        auction.resultMessage = '拍卖进行中';
        await auction.save();
        await this.cacheConsistencyService?.invalidateAuction(auction.id, auction.liveRoomId);
        await this.auctionAssistantService?.ensureSessionForAuction(auction.id);
        await this.syncSchedule(auction);
        await this.realtime?.broadcastStatusChanged(await this.getAuction(auction.id));
        return this.getAuction(auction.id);
    }

    async pauseAuction(auctionId, user) {
        const auction = await Auction.findByPk(auctionId);
        if (!auction) {
            throw new HttpError(404, 'auction not found', 'AUCTION_NOT_FOUND');
        }
        if (auction.sellerId !== user.id) {
            throw new HttpError(403, 'you can only pause your own auction', 'AUCTION_PAUSE_FORBIDDEN_OWNER');
        }
        if (![AUCTION_STATUS.ACTIVE, AUCTION_STATUS.EXTENDED].includes(auction.status)) {
            throw new HttpError(400, 'auction cannot be paused', 'AUCTION_PAUSE_FORBIDDEN');
        }

        auction.status = AUCTION_STATUS.PAUSED;
        auction.resultMessage = '拍卖已暂停';
        await auction.save();
        await this.cacheConsistencyService?.invalidateAuction(auction.id, auction.liveRoomId);
        this.clearTimer(this.endTimers, auction.id);
        await this.realtime?.broadcastStatusChanged(await this.getAuction(auction.id));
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
        auction.resultMessage = '拍卖已结束';
        await auction.save();
        await this.cacheConsistencyService?.invalidateAuction(auction.id, auction.liveRoomId);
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
                    [Op.in]: [AUCTION_STATUS.DRAFT, AUCTION_STATUS.SCHEDULED, AUCTION_STATUS.PAUSED]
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

        const startedAt = new Date();
        nextAuction.status = AUCTION_STATUS.ACTIVE;
        nextAuction.startTime = startedAt;
        nextAuction.endTime = new Date(startedAt.getTime() + (getAuctionDurationMinutes(nextAuction) * 60 * 1000));
        nextAuction.resultMessage = '拍卖进行中';
        await nextAuction.save();
        await this.cacheConsistencyService?.invalidateAuction(nextAuction.id, nextAuction.liveRoomId);
        await this.auctionAssistantService?.ensureSessionForAuction(nextAuction.id);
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

        await this.cacheConsistencyService?.invalidateAuction(auction.id, auction.liveRoomId);
        this.clearTimer(this.endTimers, auction.id);
        await this.auctionAssistantService?.closeSessionForAuction(auction.id);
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

        if (now >= endTime && ![AUCTION_STATUS.SOLD, AUCTION_STATUS.CANCELLED, AUCTION_STATUS.FAILED, AUCTION_STATUS.PAUSED].includes(auction.status)) {
            await this.finishAuction(auction.id);
            await auction.reload();
            return;
        }

        if (now >= startTime && now < endTime && auction.status === AUCTION_STATUS.SCHEDULED) {
            auction.status = AUCTION_STATUS.ACTIVE;
            auction.resultMessage = '拍卖进行中';
            await auction.save();
            await this.cacheConsistencyService?.invalidateAuction(auction.id, auction.liveRoomId);
            await this.auctionAssistantService?.ensureSessionForAuction(auction.id);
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
                latest.resultMessage = '拍卖进行中';
                await latest.save();
                await this.cacheConsistencyService?.invalidateAuction(latest.id, latest.liveRoomId);
                await this.auctionAssistantService?.ensureSessionForAuction(latest.id);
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

    clearNextLotTimer(liveRoomId) {
        this.clearTimer(this.nextLotTimers, liveRoomId);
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

    async findAuctionById(auctionId) {
        return Auction.findByPk(auctionId, {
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
    }
}

module.exports = {
    AuctionService,
    serializeAuction,
    buildLiveRoomSummary,
    normalizeAuctionId
};
