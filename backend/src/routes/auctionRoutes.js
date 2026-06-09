const express = require('express');
const { requireAuth, requireMerchantAdmin } = require('../middleware/auth');
const { createFailoverGuard } = require('../middleware/failoverGuard');
const { createIpProtectionMiddleware } = require('../middleware/ipProtection');
const { createRateLimiterMiddleware } = require('../middleware/rateLimiter');
const env = require('../config/env');

function buildBidRateLimitKeyBuilders() {
    const keyBuilders = [];
    if (env.bidRateLimitByIp) {
        keyBuilders.push((req, { ip }) => ({ dimension: 'ip', value: ip }));
    }
    if (env.bidRateLimitByUser) {
        keyBuilders.push((req) => ({ dimension: 'user', value: req.user?.id }));
    }
    return keyBuilders;
}

function createAuctionRoutes(services) {
    const { auctionService, liveRoomService, bidService } = services;
    const router = express.Router();
    const bidProtection = createIpProtectionMiddleware(services.cacheService, {
        scope: 'bid',
        windowSeconds: 10,
        maxRequests: 12,
        blockSeconds: 60
    });
    const bidBusinessLimiter = createRateLimiterMiddleware(services.cacheService, {
        scope: 'bid-business',
        windowSeconds: 10,
        maxRequests: 12,
        blockSeconds: 60,
        message: 'bid requests are too frequent, please wait a moment',
        keyBuilders: buildBidRateLimitKeyBuilders()
    });
    const bidFailoverGuard = createFailoverGuard({
        scope: 'bid_write',
        message: 'bidding is temporarily unavailable during database switch, please retry shortly'
    });

    function getRealtime() {
        return services.realtime;
    }

    router.get('/', requireAuth, async (req, res, next) => {
        try {
            res.json(await auctionService.listAuctions(req.user));
        } catch (error) {
            next(error);
        }
    });

    router.get('/live-rooms', requireAuth, async (req, res, next) => {
        try {
            res.json(await liveRoomService.listLiveRooms(req.user, {
                uploadableOnly: String(req.query.uploadableOnly || '').toLowerCase() === 'true'
            }));
        } catch (error) {
            next(error);
        }
    });

    router.post('/live-rooms', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.status(201).json(await liveRoomService.createLiveRoom(req.body, req.user));
        } catch (error) {
            next(error);
        }
    });

    router.post('/', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            const auction = await auctionService.createAuction(req.body, req.user);
            getRealtime()?.broadcastAuctionUpdate(auction);
            res.status(201).json(auction);
        } catch (error) {
            next(error);
        }
    });

    router.post('/batch', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            const auctions = await auctionService.createAuctionsBatch(req.body, req.user);
            for (const auction of auctions) {
                getRealtime()?.broadcastAuctionUpdate(auction);
            }
            res.status(201).json(auctions);
        } catch (error) {
            next(error);
        }
    });

    router.get('/live-rooms/:liveRoomId', requireAuth, async (req, res, next) => {
        try {
            res.json(await liveRoomService.getLiveRoom(req.params.liveRoomId, req.user));
        } catch (error) {
            next(error);
        }
    });

    router.patch('/live-rooms/:liveRoomId', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await liveRoomService.updateLiveRoom(req.params.liveRoomId, req.body, req.user));
        } catch (error) {
            next(error);
        }
    });

    router.get('/:auctionId', async (req, res, next) => {
        try {
            res.json(await auctionService.getAuction(req.params.auctionId));
        } catch (error) {
            next(error);
        }
    });

    router.patch('/:auctionId', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            const auction = await auctionService.updateAuction(req.params.auctionId, req.body, req.user);
            getRealtime()?.broadcastAuctionUpdate(auction);
            res.json(auction);
        } catch (error) {
            next(error);
        }
    });

    router.post('/:auctionId/start', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            const auction = await auctionService.startAuction(req.params.auctionId, req.user);
            getRealtime()?.broadcastAuctionUpdate(auction);
            res.json(auction);
        } catch (error) {
            next(error);
        }
    });

    router.post('/:auctionId/pause', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            const auction = await auctionService.pauseAuction(req.params.auctionId, req.user);
            res.json(auction);
        } catch (error) {
            next(error);
        }
    });

    router.post('/:auctionId/cancel', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            const auction = await auctionService.cancelAuction(req.params.auctionId, req.user);
            getRealtime()?.broadcastAuctionUpdate(auction);
            getRealtime()?.broadcastAuctionResult(auction);
            res.json(auction);
        } catch (error) {
            next(error);
        }
    });

    router.post('/:auctionId/bids', requireAuth, bidFailoverGuard, bidProtection, bidBusinessLimiter, async (req, res, next) => {
        try {
            const result = await bidService.placeBid({
                auctionId: req.params.auctionId,
                bidPrice: Number(req.body.bidPrice),
                idempotencyKey: req.body.idempotencyKey,
                user: req.user
            });
            res.json(result);
        } catch (error) {
            next(error);
        }
    });

    router.get('/:auctionId/ranking', async (req, res, next) => {
        try {
            res.json(await auctionService.getRanking(req.params.auctionId));
        } catch (error) {
            next(error);
        }
    });

    router.get('/:auctionId/snapshot', requireAuth, async (req, res, next) => {
        try {
            const auction = await auctionService.getAuction(req.params.auctionId);
            const snapshot = await services.syncService.buildResyncSnapshot(auction, {
                myBidState: req.query.includeMine === 'true' ? {
                    userId: req.user.id
                } : null
            });
            res.json(snapshot);
        } catch (error) {
            next(error);
        }
    });

    return router;
}

module.exports = { createAuctionRoutes, buildBidRateLimitKeyBuilders };
