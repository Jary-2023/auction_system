const { Server } = require('socket.io');
const env = require('../config/env');
const { authenticateToken } = require('../services/authService');

function createRealtime(httpServer, { auctionService, bidService }) {
    const io = new Server(httpServer, {
        cors: {
            origin: env.corsOrigin,
            methods: ['GET', 'POST', 'PATCH']
        }
    });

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
        socket.on('auction:join', async (auctionId) => {
            socket.join(`auction:${auctionId}`);
            const auction = await auctionService.getAuction(auctionId);
            socket.emit('auction:update', buildAuctionPayload(auction));
            socket.emit('auction:ranking', {
                auctionId: String(auctionId),
                ranking: auction.ranking || []
            });
        });

        socket.on('auction:bid', async (payload) => {
            try {
                if (!socket.user) {
                    socket.emit('auction:error', { code: 'UNAUTHORIZED', message: 'Please login first.' });
                    return;
                }
                const result = await bidService.placeBid({
                    auctionId: payload.auctionId,
                    bidPrice: Number(payload.bidPrice),
                    idempotencyKey: payload.idempotencyKey,
                    user: socket.user
                });
                await realtime.broadcastBidOutcome(result);
            } catch (error) {
                socket.emit('auction:error', {
                    code: error.code || 'BID_ERROR',
                    message: error.message || 'Failed to place bid.'
                });
            }
        });
    });

    const realtime = {
        io,
        broadcastAuctionUpdate(auction) {
            const payload = buildAuctionPayload(auction);
            io.emit('auction:update', payload);
            io.to(`auction:${auction.id}`).emit('auction:countdown', countdownPayload(auction));
        },
        broadcastAuctionResult(auction) {
            io.to(`auction:${auction.id}`).emit('auction:result', buildAuctionPayload(auction));
        },
        async broadcastBidOutcome(result) {
            const auction = result.auction.toJSON ? result.auction.toJSON() : result.auction;
            const payload = buildAuctionPayload({ ...auction, ranking: result.state.ranking });
            io.emit('auction:update', payload);
            io.to(`auction:${auction.id}`).emit('auction:ranking', {
                auctionId: String(auction.id),
                ranking: result.state.ranking
            });
            io.to(`auction:${auction.id}`).emit('auction:countdown', countdownPayload(auction));
            if (result.previousLeaderId && result.previousLeaderId !== result.state.highestBidderId) {
                io.to(`user:${result.previousLeaderId}`).emit('auction:overbid', payload);
            }
            if (result.wasExtended) {
                io.to(`auction:${auction.id}`).emit('auction:extended', payload);
            }
            if (auction.status === 'SOLD' || auction.status === 'FAILED' || auction.status === 'CANCELLED') {
                io.to(`auction:${auction.id}`).emit('auction:result', payload);
            }
        }
    };

    setInterval(async () => {
        const auctions = await auctionService.listAuctions();
        auctions
            .filter((auction) => ['ACTIVE', 'EXTENDED'].includes(auction.status))
            .forEach((auction) => {
                io.to(`auction:${auction.id}`).emit('auction:countdown', countdownPayload(auction));
            });
    }, 1000);

    io.on('connection', (socket) => {
        if (socket.user?.id) {
            socket.join(`user:${socket.user.id}`);
        }
    });

    return realtime;
}

function buildAuctionPayload(auction) {
    return {
        auctionId: String(auction.id),
        status: auction.status,
        title: auction.title,
        currentPrice: Number(auction.currentPrice || 0),
        highestBidderId: auction.highestBidderId || null,
        endTime: auction.endTime,
        remainingMs: Math.max(0, new Date(auction.endTime).getTime() - Date.now()),
        serverTime: Date.now(),
        resultMessage: auction.resultMessage || '',
        ranking: auction.ranking || []
    };
}

function countdownPayload(auction) {
    return {
        auctionId: String(auction.id),
        remainingMs: Math.max(0, new Date(auction.endTime).getTime() - Date.now()),
        serverTime: Date.now(),
        endTime: auction.endTime
    };
}

module.exports = { createRealtime, buildAuctionPayload };
