const { LiveRoom, Auction, AuctionItem, User } = require('../models');
const { AUCTION_STATUS, USER_ROLES } = require('../constants');
const { HttpError } = require('../utils/httpError');
const { liveRoomDetailKey, liveRoomListKey } = require('./cacheKeys');
const { createNotification } = require('./notificationService');
const { writeAuditLog } = require('./auditService');

function buildRoomStatus(auctions, fallbackStatus = 'UPCOMING') {
    if ([AUCTION_STATUS.ACTIVE, AUCTION_STATUS.EXTENDED].some((status) => auctions.some((auction) => auction.status === status))) {
        return 'LIVE';
    }

    if (String(fallbackStatus).toUpperCase() === 'ENDED') {
        return 'ENDED';
    }

    if (!auctions.length) {
        return fallbackStatus;
    }

    if (auctions.every((auction) => [AUCTION_STATUS.SOLD, AUCTION_STATUS.CANCELLED, AUCTION_STATUS.FAILED].includes(auction.status))) {
        return 'ENDED';
    }

    return 'UPCOMING';
}

function sortAuctions(left, right) {
    if (Number(left.lotOrder || 0) !== Number(right.lotOrder || 0)) {
        return Number(left.lotOrder || 0) - Number(right.lotOrder || 0);
    }
    return new Date(left.startTime).getTime() - new Date(right.startTime).getTime();
}

function serializeRoom(room, auctions = [], realtime = null) {
    const source = room.toJSON ? room.toJSON() : room;
    const sorted = [...auctions].sort(sortAuctions);
    const currentAuction = sorted.find((auction) => [AUCTION_STATUS.ACTIVE, AUCTION_STATUS.EXTENDED].includes(auction.status)) || null;
    const upcomingAuctions = sorted.filter((auction) => [AUCTION_STATUS.DRAFT, AUCTION_STATUS.SCHEDULED].includes(auction.status));
    const endedAuctions = sorted.filter((auction) => [AUCTION_STATUS.SOLD, AUCTION_STATUS.CANCELLED, AUCTION_STATUS.FAILED].includes(auction.status));

        return {
            id: source.roomKey,
            liveRoomId: source.roomKey,
            title: source.title,
            description: source.description,
            coverImageUrl: source.coverImageUrl,
            welcomeMessage: source.welcomeMessage,
            ruleSummary: source.ruleSummary,
            depositRule: source.depositRule,
            shareTitle: source.shareTitle,
            sellerId: source.sellerId,
            seller: source.seller || null,
        autoStartNextLotEnabled: Boolean(source.autoStartNextLotEnabled),
        autoStartNextLotDelaySeconds: Number(source.autoStartNextLotDelaySeconds || 5),
        scheduledStartTime: source.scheduledStartTime,
        scheduledEndTime: source.scheduledEndTime,
        status: buildRoomStatus(sorted, source.status || 'UPCOMING'),
        auctionCount: sorted.length,
        currentAuction,
        upcomingAuctions,
        endedAuctions,
        auctions: sorted,
        realtime: realtime ? {
            onlineCount: Number(realtime.onlineCount || 0),
            likes: Number(realtime.likes || 0),
            status: realtime.status || buildRoomStatus(sorted, source.status || 'UPCOMING')
        } : {
            onlineCount: 0,
            likes: 0,
            status: buildRoomStatus(sorted, source.status || 'UPCOMING')
        }
    };
}

class LiveRoomService {
    constructor({ cacheService, cacheConsistencyService, sideEffectPublisher } = {}) {
        this.cacheService = cacheService || null;
        this.cacheConsistencyService = cacheConsistencyService || null;
        this.sideEffectPublisher = sideEffectPublisher || null;
    }

    async publishWorkspaceSideEffects(user, room, action, detail = {}) {
        const notificationTask = this.sideEffectPublisher?.publishNotification?.({
            userId: user?.id || null,
            type: 'system',
            title: '直播间配置已更新',
            content: `直播间 ${room?.title || room?.roomKey || ''} 已完成${action}。`,
            dedupeKey: `live_room_notification:${action}:${room?.roomKey || room?.id || 'unknown'}:${detail.updatedAt || 'na'}`
        });
        const auditTask = this.sideEffectPublisher?.publishAuditLog?.({
            actorUserId: user?.id || null,
            action: `live_room.${action}`,
            targetType: 'live_room',
            targetId: room?.roomKey || room?.id || '',
            detail,
            dedupeKey: `live_room_audit:${action}:${room?.roomKey || room?.id || 'unknown'}:${detail.updatedAt || 'na'}`
        });

        const [queuedNotification, queuedAudit] = await Promise.all([
            notificationTask || null,
            auditTask || null
        ]);

        if (!queuedNotification) {
            await createNotification({
                userId: user?.id || null,
                title: '直播间配置已更新',
                content: `直播间 ${room?.title || room?.roomKey || ''} 已完成${action}。`,
                type: 'system'
            });
        }

        if (!queuedAudit) {
            await writeAuditLog({
                actorUserId: user?.id || null,
                action: `live_room.${action}`,
                targetType: 'live_room',
                targetId: room?.roomKey || room?.id || '',
                detail
            });
        }
    }

    async getLiveRoomRealtimeMetrics(liveRoomId, fallbackStatus = 'UPCOMING') {
        if (!this.cacheService) {
            return {
                onlineCount: 0,
                likes: 0,
                status: fallbackStatus
            };
        }

        const [onlineCount, likes, status] = await Promise.all([
            this.cacheService.getJson(`live-room:${liveRoomId}:online`, 0),
            this.cacheService.getJson(`live-room:${liveRoomId}:likes`, 0),
            this.cacheService.getJson(`live-room:${liveRoomId}:status`, fallbackStatus)
        ]);

        return {
            onlineCount: Number(onlineCount || 0),
            likes: Number(likes || 0),
            status: status || fallbackStatus
        };
    }

    async listLiveRooms(user, options = {}) {
        const cacheScope = user && user.role === USER_ROLES.MERCHANT_ADMIN ? `merchant:${user.id}` : 'public';
        if (this.cacheService) {
            return this.cacheService.getOrLoadJson(liveRoomListKey(`${cacheScope}:${options.uploadableOnly ? 'uploadable' : 'all'}`), async () => this.listLiveRoomsFromDb(user, options), {
                ttlSeconds: 15,
                staleTtlSeconds: 20,
                cacheNull: false,
                useLocalCache: true
            });
        }

        return this.listLiveRoomsFromDb(user, options);
    }

    async listLiveRoomsFromDb(user, options = {}) {
        const where = user && user.role === USER_ROLES.MERCHANT_ADMIN
            ? { sellerId: user.id }
            : {};

        const rooms = await LiveRoom.findAll({
            where,
            include: [{ model: User, as: 'seller', attributes: ['id', 'username', 'displayName'] }],
            order: [['createdAt', 'DESC']]
        });

        const roomKeys = rooms.map((room) => room.roomKey);
        const auctions = roomKeys.length
            ? await Auction.findAll({
                where: { liveRoomId: roomKeys },
                include: [
                    { model: AuctionItem, as: 'item' },
                    { model: User, as: 'seller', attributes: ['id', 'username', 'displayName'] },
                    { model: User, as: 'highestBidder', attributes: ['id', 'username', 'displayName'] }
                ],
                order: [['lotOrder', 'ASC'], ['startTime', 'ASC'], ['createdAt', 'ASC']]
            })
            : [];

        const grouped = new Map();
        auctions.forEach((auction) => {
            if (!grouped.has(auction.liveRoomId)) {
                grouped.set(auction.liveRoomId, []);
            }
            grouped.get(auction.liveRoomId).push(auction);
        });

        const serialized = await Promise.all(rooms.map(async (room) => {
            const roomAuctions = grouped.get(room.roomKey) || [];
            const fallbackStatus = buildRoomStatus(roomAuctions, room.status || 'UPCOMING');
            const realtime = await this.getLiveRoomRealtimeMetrics(room.roomKey, fallbackStatus);
            return serializeRoom(room, roomAuctions, realtime);
        }));

        if (options.uploadableOnly) {
            return serialized.filter((room) => String(room.status || '').toUpperCase() !== 'ENDED');
        }

        return serialized;
    }

    async getLiveRoom(liveRoomId, user) {
        if (this.cacheService) {
            const cached = await this.cacheService.getOrLoadJson(liveRoomDetailKey(liveRoomId), async () => {
                return this.getLiveRoomFromDb(liveRoomId, user);
            }, {
                ttlSeconds: 15,
                staleTtlSeconds: 20,
                nullTtlSeconds: 5,
                cacheNull: true,
                useLocalCache: true
            });

            if (!cached) {
                throw new HttpError(404, 'live room not found', 'LIVE_ROOM_NOT_FOUND');
            }

            return cached;
        }

        return this.getLiveRoomFromDb(liveRoomId, user);
    }

    async getLiveRoomFromDb(liveRoomId, user) {
        const where = user && user.role === USER_ROLES.MERCHANT_ADMIN
            ? { roomKey: liveRoomId, sellerId: user.id }
            : { roomKey: liveRoomId };

        const room = await LiveRoom.findOne({
            where,
            include: [{ model: User, as: 'seller', attributes: ['id', 'username', 'displayName'] }]
        });

        if (!room) {
            throw new HttpError(404, 'live room not found', 'LIVE_ROOM_NOT_FOUND');
        }

        const auctions = await Auction.findAll({
            where: { liveRoomId },
            include: [
                { model: AuctionItem, as: 'item' },
                { model: User, as: 'seller', attributes: ['id', 'username', 'displayName'] },
                { model: User, as: 'highestBidder', attributes: ['id', 'username', 'displayName'] }
            ],
            order: [['lotOrder', 'ASC'], ['startTime', 'ASC'], ['createdAt', 'ASC']]
        });

        const fallbackStatus = buildRoomStatus(auctions, room.status || 'UPCOMING');
        const realtime = await this.getLiveRoomRealtimeMetrics(liveRoomId, fallbackStatus);

        return serializeRoom(room, auctions, realtime);
    }

    async updateLiveRoom(liveRoomId, payload, user) {
        const room = await LiveRoom.findOne({
            where: { roomKey: liveRoomId, sellerId: user.id }
        });

        if (!room) {
            throw new HttpError(404, 'live room not found', 'LIVE_ROOM_NOT_FOUND');
        }

        const auctions = await Auction.findAll({
            where: { liveRoomId, sellerId: user.id },
            order: [['lotOrder', 'ASC'], ['createdAt', 'ASC']]
        });

        if (payload.liveRoomTitle !== undefined) {
            room.title = String(payload.liveRoomTitle || '').trim() || room.title;
        }
        if (payload.title !== undefined) {
            room.title = String(payload.title || '').trim() || room.title;
        }
        if (payload.description !== undefined) {
            room.description = String(payload.description || '').trim();
        }
        if (payload.coverImageUrl !== undefined) {
            room.coverImageUrl = String(payload.coverImageUrl || '').trim();
        }
        if (payload.welcomeMessage !== undefined) {
            room.welcomeMessage = String(payload.welcomeMessage || '').trim();
        }
        if (payload.ruleSummary !== undefined) {
            room.ruleSummary = String(payload.ruleSummary || '').trim();
        }
        if (payload.depositRule !== undefined) {
            room.depositRule = String(payload.depositRule || '').trim();
        }
        if (payload.shareTitle !== undefined) {
            room.shareTitle = String(payload.shareTitle || '').trim();
        }
        if (payload.autoStartNextLotEnabled !== undefined) {
            room.autoStartNextLotEnabled = Boolean(payload.autoStartNextLotEnabled);
        }
        if (payload.autoStartNextLotDelaySeconds !== undefined) {
            room.autoStartNextLotDelaySeconds = Number(payload.autoStartNextLotDelaySeconds || 5);
        }
        if (payload.scheduledStartTime !== undefined) {
            room.scheduledStartTime = payload.scheduledStartTime || null;
        }
        if (payload.scheduledEndTime !== undefined) {
            room.scheduledEndTime = payload.scheduledEndTime || null;
        }
        if (payload.status !== undefined) {
            room.status = String(payload.status || '').trim().toUpperCase() || room.status;
        }

        const orderIds = Array.isArray(payload.auctionOrder) ? payload.auctionOrder.map((value) => Number(value)) : null;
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

        await room.save();

        for (const auction of auctions) {
            auction.liveRoomTitle = room.title;
            auction.autoStartNextLotEnabled = Boolean(room.autoStartNextLotEnabled);
            auction.autoStartNextLotDelaySeconds = Number(room.autoStartNextLotDelaySeconds || 5);
            await auction.save();
        }

        await this.cacheConsistencyService?.invalidateLiveRoom(liveRoomId);
        await this.publishWorkspaceSideEffects(user, room, 'update', {
            liveRoomId,
            updatedAt: new Date().toISOString()
        });

        return this.getLiveRoom(liveRoomId, user);
    }

    async createLiveRoom(payload, user) {
        const title = String(payload.title || payload.liveRoomTitle || '').trim();
        if (!title) {
            throw new HttpError(400, 'live room title is required', 'LIVE_ROOM_TITLE_REQUIRED');
        }

        const roomKey = String(payload.liveRoomId || payload.roomKey || `room-${user.id}-${Date.now()}`).trim();
        const existing = await LiveRoom.findOne({ where: { roomKey } });
        if (existing) {
            throw new HttpError(409, 'live room id already exists', 'LIVE_ROOM_ID_CONFLICT');
        }

        const room = await LiveRoom.create({
            sellerId: user.id,
            roomKey,
            title,
            description: String(payload.description || '').trim(),
            coverImageUrl: String(payload.coverImageUrl || '').trim(),
            welcomeMessage: String(payload.welcomeMessage || '').trim(),
            ruleSummary: String(payload.ruleSummary || '').trim(),
            depositRule: String(payload.depositRule || '').trim(),
            shareTitle: String(payload.shareTitle || '').trim(),
            scheduledStartTime: payload.scheduledStartTime || null,
            scheduledEndTime: payload.scheduledEndTime || null,
            autoStartNextLotEnabled: Boolean(payload.autoStartNextLotEnabled),
            autoStartNextLotDelaySeconds: Number(payload.autoStartNextLotDelaySeconds || 5),
            status: 'UPCOMING'
        });

        await this.cacheConsistencyService?.invalidateLiveRoom(room.roomKey);
        await this.publishWorkspaceSideEffects(user, room, 'create', {
            liveRoomId: room.roomKey,
            updatedAt: new Date().toISOString()
        });

        return serializeRoom(room, [], {
            onlineCount: 0,
            likes: 0,
            status: 'UPCOMING'
        });
    }
}

module.exports = {
    LiveRoomService,
    serializeRoom,
};
