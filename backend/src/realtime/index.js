const { Server } = require('socket.io');
const { createClient } = require('redis');
const { createAdapter } = require('@socket.io/redis-adapter');
const env = require('../config/env');
const { authenticateToken } = require('../services/authService');
const { logger } = require('../lib/logger');

async function createRealtime(httpServer, { auctionService, bidService, syncService, cacheService, pgRealtimeBusService = null }) {
    const io = new Server(httpServer, {
        cors: {
            origin: env.corsOrigin,
            methods: ['GET', 'POST', 'PATCH']
        }
    });

    const adapterState = {
        enabled: false,
        mode: 'memory',
        lastError: null
    };

    const adapterResources = {
        pubClient: null,
        subClient: null
    };
    let countdownInterval = null;
    let isClosing = false;
    const joinedAuctionIds = new Set();

    async function publishDistributedEvent(event) {
        await pgRealtimeBusService?.publish?.(event);
    }

    async function emitDistributedEvent(event) {
        if (event.roomName) {
            io.to(event.roomName).emit(event.eventName, event.payload);
        } else if (event.targetUserId) {
            io.to(`user:${event.targetUserId}`).emit(event.eventName, event.payload);
        }
    }

    async function safeRealtimeAction(action) {
        if (isClosing) {
            return null;
        }

        try {
            return await action();
        } catch (error) {
            if (isClosing || error?.name === 'ClientClosedError' || error?.message === 'The client is closed') {
                return null;
            }
            throw error;
        }
    }

    io.use((socket, next) => {
        try {
            const token = socket.handshake.auth?.token;
            socket.user = token ? authenticateToken(token) : null;
            next();
        } catch (error) {
            next(error);
        }
    });

    io.on('connection', (socket) => {
        socket.data.joinedAuctions = new Map();

        if (socket.user?.id) {
            socket.join(`user:${socket.user.id}`);
        }

        socket.on('auction:join', async (payload) => {
            try {
                const auctionId = typeof payload === 'object' ? payload.auctionId : payload;
                const lastVersion = typeof payload === 'object' ? Number(payload.lastVersion || 0) : 0;
                socket.join(`auction:${auctionId}`);
                joinedAuctionIds.add(String(auctionId));

                const auction = await auctionService.getAuction(auctionId);
                socket.data.joinedAuctions.set(String(auctionId), String(auction.liveRoomId || ''));
                await syncAudienceMetrics({
                    io,
                    cacheService,
                    auctionId: String(auctionId),
                    liveRoomId: String(auction.liveRoomId || ''),
                });
                const snapshot = await syncService.buildSnapshot(auction, {
                    reconnect: lastVersion > 0
                });
                socket.emit('auction:snapshot', snapshot);
            } catch (error) {
                socket.emit('auction:error', {
                    type: 'error',
                    code: error.code || 'AUCTION_JOIN_ERROR',
                    message: error.message || 'Failed to join auction.',
                    details: error.details || null,
                    serverTime: Date.now()
                });
            }
        });

        socket.on('auction:resync', async (payload) => {
            try {
                const auctionId = typeof payload === 'object' ? payload.auctionId : payload;
                const reason = typeof payload === 'object' ? payload.reason || 'manual_resync' : 'manual_resync';
                const expectedVersion = typeof payload === 'object' ? Number(payload.expectedVersion || 0) : 0;
                const receivedVersion = typeof payload === 'object' ? Number(payload.receivedVersion || 0) : 0;
                const auction = await auctionService.getAuction(auctionId);

                if (reason === 'version_gap') {
                    await syncService.reportVersionGap(auctionId, {
                        expectedVersion,
                        receivedVersion,
                        socketId: socket.id,
                        userId: socket.user?.id || null
                    });
                }

                const snapshot = await syncService.buildResyncSnapshot(auction, {
                    reconnect: true
                });
                socket.emit('auction:snapshot', snapshot);
                socket.emit('auction:resync_ack', syncService.buildResyncRequired(
                    auctionId,
                    snapshot.version,
                    {
                        expectedVersion,
                        receivedVersion,
                        reason
                    }
                ));
            } catch (error) {
                socket.emit('auction:error', {
                    type: 'error',
                    code: error.code || 'AUCTION_RESYNC_ERROR',
                    message: error.message || 'Failed to resync auction state.',
                    details: error.details || null,
                    serverTime: Date.now()
                });
            }
        });

        socket.on('auction:bid', async (payload) => {
            try {
                if (!socket.user) {
                    socket.emit('auction:error', {
                        type: 'error',
                        code: 'UNAUTHORIZED',
                        message: 'Please login first.',
                        serverTime: Date.now()
                    });
                    return;
                }

                const result = await bidService.placeBid({
                    auctionId: payload.auctionId,
                    bidPrice: Number(payload.bidPrice),
                    idempotencyKey: payload.idempotencyKey,
                    user: socket.user
                });
                socket.emit('auction:bid_pending', result);
            } catch (error) {
                socket.emit('auction:error', {
                    type: 'error',
                    code: error.code || 'BID_ERROR',
                    message: error.message || '出价失败',
                    details: error.details || null,
                    serverTime: Date.now()
                });
            }
        });

        socket.on('disconnecting', async () => {
            const joined = Array.from((socket.data.joinedAuctions || new Map()).entries());
            await Promise.all(joined.map(async ([auctionId, liveRoomId]) => {
                await syncAudienceMetrics({
                    io,
                    cacheService,
                    auctionId,
                    liveRoomId,
                    leaving: true
                });
            }));
        });

        socket.on('disconnect', () => {
            const rooms = Array.from(socket.rooms.values()).filter((room) => room.startsWith('auction:'));
            for (const room of rooms) {
                const members = io.sockets.adapter.rooms.get(room);
                if (!members || members.size <= 1) {
                    joinedAuctionIds.delete(room.replace('auction:', ''));
                }
            }
            socket.data.joinedAuctions?.clear?.();
        });
    });

    await pgRealtimeBusService?.start?.(async (message) => {
        await emitDistributedEvent({
            roomName: message.roomName,
            targetUserId: message.targetUserId,
            eventName: message.eventName,
            payload: message.payload
        });
    });

    const realtime = {
        io,
        supportsRedisAdapter: adapterState.enabled,
        adapterState,
        async close() {
            isClosing = true;
            if (countdownInterval) {
                clearInterval(countdownInterval);
                countdownInterval = null;
            }
            io.removeAllListeners();
            await new Promise((resolve) => io.close(() => resolve()));
            const tasks = [];
            if (adapterResources.subClient?.isOpen) {
                tasks.push(adapterResources.subClient.quit().catch(() => {}));
            }
            if (adapterResources.pubClient?.isOpen) {
                tasks.push(adapterResources.pubClient.quit().catch(() => {}));
            }
            await Promise.all(tasks);
            adapterResources.pubClient = null;
            adapterResources.subClient = null;
        },
        async emitSnapshot(socketOrRoom, auction, options = {}) {
            return safeRealtimeAction(async () => {
                const snapshot = await syncService.buildSnapshot(auction, options);
                if (typeof socketOrRoom.emit === 'function') {
                    socketOrRoom.emit('auction:snapshot', snapshot);
                    return snapshot;
                }
                io.to(socketOrRoom).emit('auction:snapshot', snapshot);
                return snapshot;
            });
        },
        async broadcastAuctionUpdate(auction) {
            await safeRealtimeAction(async () => {
                const meta = await syncService.bumpVersion(auction.id);
                const pricePayload = syncService.buildPriceChanged(
                    auction.id,
                    meta.version,
                    auction.currentPrice,
                    auction.highestBidderId,
                    {
                        endTime: auction.endTime,
                        remainingMs: Math.max(0, new Date(auction.endTime).getTime() - Date.now()),
                        wasExtended: false,
                        extensionSeconds: Number(auction.extensionSeconds || 0)
                    }
                );
                await emitDistributedEvent({
                    roomName: `auction:${auction.id}`,
                    eventName: 'auction:price_changed',
                    payload: pricePayload
                });
                await publishDistributedEvent({
                    topic: 'auction',
                    roomName: `auction:${auction.id}`,
                    eventName: 'auction:price_changed',
                    payload: pricePayload
                });
                const countdownPayload = syncService.buildCountdownSync(
                    auction.id,
                    meta.version,
                    auction.endTime
                );
                await emitDistributedEvent({
                    roomName: `auction:${auction.id}`,
                    eventName: 'auction:countdown_sync',
                    payload: countdownPayload
                });
                await publishDistributedEvent({
                    topic: 'auction',
                    roomName: `auction:${auction.id}`,
                    eventName: 'auction:countdown_sync',
                    payload: countdownPayload
                });
            });
        },
        async broadcastStatusChanged(auction) {
            await safeRealtimeAction(async () => {
                const meta = await syncService.bumpVersion(auction.id);
                const statusPayload = syncService.buildStatusChanged(
                    auction.id,
                    meta.version,
                    auction.status,
                    auction.resultMessage || ''
                );
                await emitDistributedEvent({
                    roomName: `auction:${auction.id}`,
                    eventName: 'auction:status_changed',
                    payload: statusPayload
                });
                await publishDistributedEvent({
                    topic: 'auction',
                    roomName: `auction:${auction.id}`,
                    eventName: 'auction:status_changed',
                    payload: statusPayload
                });
                const countdownPayload = syncService.buildCountdownSync(
                    auction.id,
                    meta.version,
                    auction.endTime
                );
                await emitDistributedEvent({
                    roomName: `auction:${auction.id}`,
                    eventName: 'auction:countdown_sync',
                    payload: countdownPayload
                });
                await publishDistributedEvent({
                    topic: 'auction',
                    roomName: `auction:${auction.id}`,
                    eventName: 'auction:countdown_sync',
                    payload: countdownPayload
                });
            });
        },
        async broadcastAuctionResult(auction) {
            await safeRealtimeAction(async () => {
                const meta = await syncService.bumpVersion(auction.id);
                const resultPayload = syncService.buildResult(
                    auction.id,
                    meta.version,
                    {
                        status: auction.status,
                        resultMessage: auction.resultMessage || '',
                        currentPrice: Number(auction.currentPrice || 0),
                        highestBidderId: auction.highestBidderId || null,
                        endTime: auction.endTime
                    }
                );
                await emitDistributedEvent({
                    roomName: `auction:${auction.id}`,
                    eventName: 'auction:result',
                    payload: resultPayload
                });
                await publishDistributedEvent({
                    topic: 'auction',
                    roomName: `auction:${auction.id}`,
                    eventName: 'auction:result',
                    payload: resultPayload
                });
            });
        },
        async broadcastCommentAdded(auctionId, comment) {
            io.to(`auction:${auctionId}`).emit('auction:comment_added', {
                type: 'comment_added',
                auctionId: String(auctionId),
                comment,
                serverTime: Date.now()
            });
        },
        async broadcastLikeChanged(auctionId, payload) {
            io.to(`auction:${auctionId}`).emit('auction:like_changed', {
                type: 'like_changed',
                auctionId: String(auctionId),
                ...payload,
                serverTime: Date.now()
            });
        },
        async broadcastRankingChanged(auctionId, ranking) {
            await safeRealtimeAction(async () => {
                const meta = await syncService.getSyncMeta(auctionId);
                io.to(`auction:${auctionId}`).emit('auction:ranking_changed', syncService.buildRankingChanged(
                    auctionId,
                    Number(meta.version || 0),
                    ranking
                ));
            });
        },
        async broadcastBidSettled(auctionId, payload) {
            await safeRealtimeAction(async () => {
                const meta = await syncService.getSyncMeta(auctionId);
                io.to(`auction:${auctionId}`).emit('auction:bid_settled', syncService.buildBidSettled(
                    auctionId,
                    Number(meta.version || 0),
                    payload
                ));
            });
        },
        async broadcastWindowResults(auctionId, payload) {
            await safeRealtimeAction(async () => {
                const meta = await syncService.getSyncMeta(auctionId);
                const windowPayload = syncService.buildWindowResults(
                    auctionId,
                    Number(meta.version || 0),
                    payload
                );
                await emitDistributedEvent({
                    roomName: `auction:${auctionId}`,
                    eventName: 'auction:window_results',
                    payload: windowPayload
                });
                await publishDistributedEvent({
                    topic: 'auction',
                    roomName: `auction:${auctionId}`,
                    eventName: 'auction:window_results',
                    payload: windowPayload
                });
            });
        },
        async broadcastOverbid(userId, auctionId, payload) {
            await safeRealtimeAction(async () => {
                const meta = await syncService.getSyncMeta(auctionId);
                const overbidPayload = syncService.buildOverbid(
                    auctionId,
                    Number(meta.version || 0),
                    payload
                );
                await emitDistributedEvent({
                    targetUserId: userId,
                    eventName: 'auction:overbid',
                    payload: overbidPayload
                });
                await publishDistributedEvent({
                    topic: 'user',
                    targetUserId: userId,
                    eventName: 'auction:overbid',
                    payload: overbidPayload
                });
            });
        },
        async broadcastBidOutcome(result) {
            await safeRealtimeAction(async () => {
                const baseAuction = result.latestAuction || result.auction;
                const auction = baseAuction.toJSON ? baseAuction.toJSON() : baseAuction;
                const meta = await syncService.bumpVersion(auction.id);
                const roomName = `auction:${auction.id}`;
                const sharedEvents = [
                    {
                        eventName: 'auction:price_changed',
                        payload: syncService.buildPriceChanged(
                            auction.id,
                            meta.version,
                            result.state.currentPrice,
                            result.state.highestBidderId,
                            {
                                endTime: auction.endTime,
                                remainingMs: Math.max(0, new Date(auction.endTime).getTime() - Date.now()),
                                wasExtended: Boolean(result.wasExtended),
                                extensionSeconds: Number(auction.extensionSeconds || 0)
                            }
                        )
                    },
                    {
                        eventName: 'auction:ranking_changed',
                        payload: syncService.buildRankingChanged(
                            auction.id,
                            meta.version,
                            result.state.ranking || []
                        )
                    },
                    {
                        eventName: 'auction:countdown_sync',
                        payload: syncService.buildCountdownSync(
                            auction.id,
                            meta.version,
                            auction.endTime
                        )
                    },
                    {
                        eventName: 'auction:window_results',
                        payload: syncService.buildWindowResults(
                            auction.id,
                            meta.version,
                            {
                                accepted: {
                                    userId: result.state.highestBidderId,
                                    bidPrice: result.state.currentPrice
                                },
                                outbidBids: result.outbidBids || [],
                                invalidBids: result.invalidBids || []
                            }
                        )
                    },
                    {
                        eventName: 'auction:bid_settled',
                        payload: syncService.buildBidSettled(
                            auction.id,
                            meta.version,
                            {
                                highestBidderId: result.state.highestBidderId,
                                currentPrice: result.state.currentPrice
                            }
                        )
                    }
                ];

                for (const event of sharedEvents) {
                    // eslint-disable-next-line no-await-in-loop
                    await emitDistributedEvent({
                        roomName,
                        eventName: event.eventName,
                        payload: event.payload
                    });
                    // eslint-disable-next-line no-await-in-loop
                    await publishDistributedEvent({
                        topic: 'auction',
                        roomName,
                        eventName: event.eventName,
                        payload: event.payload
                    });
                }

                if (result.previousLeaderId && result.previousLeaderId !== result.state.highestBidderId) {
                    const overbidPayload = syncService.buildOverbid(
                        auction.id,
                        meta.version,
                        {
                            currentPrice: result.state.currentPrice,
                            highestBidderId: result.state.highestBidderId
                        }
                    );
                    await emitDistributedEvent({
                        targetUserId: result.previousLeaderId,
                        eventName: 'auction:overbid',
                        payload: overbidPayload
                    });
                    await publishDistributedEvent({
                        topic: 'user',
                        targetUserId: result.previousLeaderId,
                        eventName: 'auction:overbid',
                        payload: overbidPayload
                    });
                }

                if (result.wasExtended) {
                    const statusPayload = syncService.buildStatusChanged(
                        auction.id,
                        meta.version,
                        auction.status,
                        auction.resultMessage || ''
                    );
                    await emitDistributedEvent({
                        roomName,
                        eventName: 'auction:status_changed',
                        payload: statusPayload
                    });
                    await publishDistributedEvent({
                        topic: 'auction',
                        roomName,
                        eventName: 'auction:status_changed',
                        payload: statusPayload
                    });
                }

                if (syncService.isTerminalStatus(auction.status)) {
                    const resultPayload = syncService.buildResult(
                        auction.id,
                        meta.version,
                        {
                            status: auction.status,
                            resultMessage: auction.resultMessage || '',
                            currentPrice: Number(auction.currentPrice || 0),
                            highestBidderId: auction.highestBidderId || null,
                            endTime: auction.endTime
                        }
                    );
                    await emitDistributedEvent({
                        roomName,
                        eventName: 'auction:result',
                        payload: resultPayload
                    });
                    await publishDistributedEvent({
                        topic: 'auction',
                        roomName,
                        eventName: 'auction:result',
                        payload: resultPayload
                    });
                }
            });
        }
    };

    countdownInterval = setInterval(async () => {
        try {
            const auctionIds = Array.from(joinedAuctionIds.values());
            for (const auctionId of auctionIds) {
                const roomName = `auction:${auctionId}`;
                const members = io.sockets.adapter.rooms.get(roomName);
                if (!members || members.size === 0) {
                    joinedAuctionIds.delete(String(auctionId));
                    continue;
                }

                const auction = await auctionService.getAuction(auctionId);
                if (!['ACTIVE', 'EXTENDED'].includes(auction.status)) {
                    continue;
                }

                const meta = await syncService.getSyncMeta(auction.id);
                io.to(roomName).emit('auction:countdown_sync', syncService.buildCountdownSync(
                    auction.id,
                    Number(meta.version || 0),
                    auction.endTime
                ));
            }
        } catch (error) {
            logger.error({ error }, 'countdown broadcast loop failed');
        }
    }, 1000);

    if (env.socketAdapterEnabled && env.redisPubSubUrl) {
        try {
            await attachRedisAdapter(io, adapterState, adapterResources);
        } catch (error) {
            adapterState.enabled = false;
            adapterState.mode = 'memory';
            adapterState.lastError = error.message;
            logger.error({ error }, 'failed to attach redis socket adapter');
        }
    }

    return realtime;
}

async function attachRedisAdapter(io, adapterState, adapterResources) {
    const pubClient = createClient({ url: env.redisPubSubUrl });
    const subClient = pubClient.duplicate();
    await pubClient.connect();
    await subClient.connect();
    io.adapter(createAdapter(pubClient, subClient));
    adapterResources.pubClient = pubClient;
    adapterResources.subClient = subClient;
    adapterState.enabled = true;
    adapterState.mode = 'redis';
    adapterState.lastError = null;
    logger.info({ redisPubSubUrl: env.redisPubSubUrl }, 'redis socket adapter attached');
}

module.exports = { createRealtime };

async function syncAudienceMetrics({ io, cacheService, auctionId, liveRoomId, leaving = false }) {
    if (!cacheService || !auctionId) {
        return;
    }

    const auctionRoomName = `auction:${auctionId}`;
    const members = io.sockets.adapter.rooms.get(auctionRoomName);
    const onlineCount = Math.max(0, (members?.size || 0) - (leaving ? 1 : 0));

    await cacheService.setJson(`auction:metrics:${auctionId}:online`, onlineCount);

    if (liveRoomId) {
        await cacheService.setJson(`live-room:${liveRoomId}:online`, onlineCount);
    }
}
