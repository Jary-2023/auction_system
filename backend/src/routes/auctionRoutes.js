const express = require('express');
const { requireAuth, requireAdmin } = require('../middleware/auth');

function createAuctionRoutes(services) {
    const { auctionService, bidService } = services;
    const router = express.Router();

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
            res.json(await auctionService.listLiveRooms(req.user));
        } catch (error) {
            next(error);
        }
    });

    router.post('/', requireAuth, requireAdmin, async (req, res, next) => {
        try {
            const auction = await auctionService.createAuction(req.body, req.user);
            getRealtime()?.broadcastAuctionUpdate(auction);
            res.status(201).json(auction);
        } catch (error) {
            next(error);
        }
    });

    router.get('/live-rooms/:liveRoomId', requireAuth, async (req, res, next) => {
        try {
            res.json(await auctionService.getLiveRoom(req.params.liveRoomId, req.user));
        } catch (error) {
            next(error);
        }
    });

    router.patch('/live-rooms/:liveRoomId', requireAuth, requireAdmin, async (req, res, next) => {
        try {
            res.json(await auctionService.updateLiveRoom(req.params.liveRoomId, req.body, req.user));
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

    router.patch('/:auctionId', requireAuth, requireAdmin, async (req, res, next) => {
        try {
            const auction = await auctionService.updateAuction(req.params.auctionId, req.body, req.user);
            getRealtime()?.broadcastAuctionUpdate(auction);
            res.json(auction);
        } catch (error) {
            next(error);
        }
    });

    router.post('/:auctionId/start', requireAuth, requireAdmin, async (req, res, next) => {
        try {
            const auction = await auctionService.startAuction(req.params.auctionId, req.user);
            getRealtime()?.broadcastAuctionUpdate(auction);
            res.json(auction);
        } catch (error) {
            next(error);
        }
    });

    router.post('/:auctionId/cancel', requireAuth, requireAdmin, async (req, res, next) => {
        try {
            const auction = await auctionService.cancelAuction(req.params.auctionId, req.user);
            getRealtime()?.broadcastAuctionUpdate(auction);
            getRealtime()?.broadcastAuctionResult(auction);
            res.json(auction);
        } catch (error) {
            next(error);
        }
    });

    router.post('/:auctionId/bids', requireAuth, async (req, res, next) => {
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

    return router;
}

module.exports = { createAuctionRoutes };
