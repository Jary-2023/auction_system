const { Server } = require('socket.io');
const { createClient } = require('redis');
const { createAdapter } = require('@socket.io/redis-adapter');
const env = require('../config/env');
const { authenticateToken } = require('../services/authService');
const { logger } = require('../lib/logger');

async function createRealtime(httpServer, { auctionService, bidService, syncService }) {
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
        if (socket.user?.id) {
            socket.join(`user:${socket.user.id}`);
        }

        socket.on('auction:join', async (payload) => {
            const auctionId = typeof payload === 'object' ? payload.auctionId : payload;
            const lastVersion = typeof payload === 'object' ? Number(payload.lastVersion || 0) : 0;
            socket.join(`auction:${auctionId}`);

            const auction = await auctionService.getAuction(auctionId);
            const snapshot = await syncService.buildSnapshot(auction, {
                reconnect: lastVersion > 0
            });
            socket.emit('auction:snapshot', snapshot);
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
                    message: error.message || 'Failed to place bid.',
                    details: error.details || null,
                    serverTime: Date.now()
                });
            }
        });
    });

    const realtime = {
        io,
        supportsRedisAdapter: adapterState.enabled,
        adapterState,
        async close() {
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
            const snapshot = await syncService.buildSnapshot(auction, options);
            if (typeof socketOrRoom.emit === 'function') {
                socketOrRoom.emit('auction:snapshot', snapshot);
                return snapshot;
            }
            io.to(socketOrRoom).emit('auction:snapshot', snapshot);
            return snapshot;
        },
        async broadcastAuctionUpdate(auction) {
            const meta = await syncService.bumpVersion(auction.id);
            io.to(`auction:${auction.id}`).emit('auction:price_changed', syncService.buildPriceChanged(
                auction.id,
                meta.version,
                auction.currentPrice,
                auction.highestBidderId
            ));
            io.to(`auction:${auction.id}`).emit('auction:countdown_sync', syncService.buildCountdownSync(
                auction.id,
                meta.version,
                auction.endTime
            ));
        },
        async broadcastStatusChanged(auction) {
            const meta = await syncService.bumpVersion(auction.id);
            io.to(`auction:${auction.id}`).emit('auction:status_changed', syncService.buildStatusChanged(
                auction.id,
                meta.version,
                auction.status,
                auction.resultMessage || ''
            ));
            io.to(`auction:${auction.id}`).emit('auction:countdown_sync', syncService.buildCountdownSync(
                auction.id,
                meta.version,
                auction.endTime
            ));
        },
        async broadcastAuctionResult(auction) {
            const meta = await syncService.bumpVersion(auction.id);
            io.to(`auction:${auction.id}`).emit('auction:result', syncService.buildResult(
                auction.id,
                meta.version,
                {
                    status: auction.status,
                    resultMessage: auction.resultMessage || '',
                    currentPrice: Number(auction.currentPrice || 0),
                    highestBidderId: auction.highestBidderId || null,
                    endTime: auction.endTime
                }
            ));
        },
        async broadcastRankingChanged(auctionId, ranking) {
            const meta = await syncService.getSyncMeta(auctionId);
            io.to(`auction:${auctionId}`).emit('auction:ranking_changed', syncService.buildRankingChanged(
                auctionId,
                Number(meta.version || 0),
                ranking
            ));
        },
        async broadcastBidSettled(auctionId, payload) {
            const meta = await syncService.getSyncMeta(auctionId);
            io.to(`auction:${auctionId}`).emit('auction:bid_settled', syncService.buildBidSettled(
                auctionId,
                Number(meta.version || 0),
                payload
            ));
        },
        async broadcastWindowResults(auctionId, payload) {
            const meta = await syncService.getSyncMeta(auctionId);
            io.to(`auction:${auctionId}`).emit('auction:window_results', syncService.buildWindowResults(
                auctionId,
                Number(meta.version || 0),
                payload
            ));
        },
        async broadcastOverbid(userId, auctionId, payload) {
            const meta = await syncService.getSyncMeta(auctionId);
            io.to(`user:${userId}`).emit('auction:overbid', syncService.buildOverbid(
                auctionId,
                Number(meta.version || 0),
                payload
            ));
        },
        async broadcastBidOutcome(result) {
            const baseAuction = result.latestAuction || result.auction;
            const auction = baseAuction.toJSON ? baseAuction.toJSON() : baseAuction;
            const meta = await syncService.bumpVersion(auction.id);

            io.to(`auction:${auction.id}`).emit('auction:price_changed', syncService.buildPriceChanged(
                auction.id,
                meta.version,
                result.state.currentPrice,
                result.state.highestBidderId
            ));

            io.to(`auction:${auction.id}`).emit('auction:ranking_changed', syncService.buildRankingChanged(
                auction.id,
                meta.version,
                result.state.ranking || []
            ));

            io.to(`auction:${auction.id}`).emit('auction:countdown_sync', syncService.buildCountdownSync(
                auction.id,
                meta.version,
                auction.endTime
            ));

            io.to(`auction:${auction.id}`).emit('auction:window_results', syncService.buildWindowResults(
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
            ));

            io.to(`auction:${auction.id}`).emit('auction:bid_settled', syncService.buildBidSettled(
                auction.id,
                meta.version,
                {
                    highestBidderId: result.state.highestBidderId,
                    currentPrice: result.state.currentPrice
                }
            ));

            if (result.previousLeaderId && result.previousLeaderId !== result.state.highestBidderId) {
                io.to(`user:${result.previousLeaderId}`).emit('auction:overbid', syncService.buildOverbid(
                    auction.id,
                    meta.version,
                    {
                        currentPrice: result.state.currentPrice,
                        highestBidderId: result.state.highestBidderId
                    }
                ));
            }

            if (result.wasExtended) {
                io.to(`auction:${auction.id}`).emit('auction:status_changed', syncService.buildStatusChanged(
                    auction.id,
                    meta.version,
                    auction.status,
                    auction.resultMessage || ''
                ));
            }

            if (syncService.isTerminalStatus(auction.status)) {
                io.to(`auction:${auction.id}`).emit('auction:result', syncService.buildResult(
                    auction.id,
                    meta.version,
                    {
                        status: auction.status,
                        resultMessage: auction.resultMessage || '',
                        currentPrice: Number(auction.currentPrice || 0),
                        highestBidderId: auction.highestBidderId || null,
                        endTime: auction.endTime
                    }
                ));
            }
        }
    };

    countdownInterval = setInterval(async () => {
        const auctions = await auctionService.listAuctions();
        for (const auction of auctions.filter((item) => ['ACTIVE', 'EXTENDED'].includes(item.status))) {
            const meta = await syncService.getSyncMeta(auction.id);
            io.to(`auction:${auction.id}`).emit('auction:countdown_sync', syncService.buildCountdownSync(
                auction.id,
                Number(meta.version || 0),
                auction.endTime
            ));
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
