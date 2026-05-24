const express = require('express');
const { requireAuth, requireAdmin } = require('../middleware/auth');

function createAuctionRoutes({ auctionService, bidService, realtime }) {
    const router = express.Router();

    router.get('/', async (_req, res, next) => {
        try {
            res.json(await auctionService.listAuctions());
        } catch (error) {
            next(error);
        }
    });

    router.post('/', requireAuth, requireAdmin, async (req, res, next) => {
        try {
            const auction = await auctionService.createAuction(req.body);
            realtime.broadcastAuctionUpdate(auction);
            res.status(201).json(auction);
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
            const auction = await auctionService.updateAuction(req.params.auctionId, req.body);
            realtime.broadcastAuctionUpdate(auction);
            res.json(auction);
        } catch (error) {
            next(error);
        }
    });

    router.post('/:auctionId/start', requireAuth, requireAdmin, async (req, res, next) => {
        try {
            const auction = await auctionService.startAuction(req.params.auctionId);
            realtime.broadcastAuctionUpdate(auction);
            res.json(auction);
        } catch (error) {
            next(error);
        }
    });

    router.post('/:auctionId/cancel', requireAuth, requireAdmin, async (req, res, next) => {
        try {
            const auction = await auctionService.cancelAuction(req.params.auctionId);
            realtime.broadcastAuctionUpdate(auction);
            realtime.broadcastAuctionResult(auction);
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
            await realtime.broadcastBidOutcome(result);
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
