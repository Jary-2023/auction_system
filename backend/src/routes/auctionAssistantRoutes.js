const express = require('express');
const { requireAuth, requireMerchantAdmin } = require('../middleware/auth');

function createAuctionAssistantRoutes({ auctionAssistantService }) {
    const router = express.Router();

    router.get('/live-rooms/:liveRoomId/sessions', requireAuth, async (req, res, next) => {
        try {
            res.json(await auctionAssistantService.listSessionsByLiveRoom(req.params.liveRoomId));
        } catch (error) {
            next(error);
        }
    });

    router.post('/live-rooms/:liveRoomId/auctions/:auctionId/transcripts', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.status(201).json(await auctionAssistantService.appendTranscript({
                liveRoomId: req.params.liveRoomId,
                auctionId: req.params.auctionId,
                sellerId: req.user.id,
                content: req.body?.content,
                source: req.body?.source || 'manual'
            }));
        } catch (error) {
            next(error);
        }
    });

    router.post('/live-rooms/:liveRoomId/auctions/:auctionId/questions', requireAuth, async (req, res, next) => {
        try {
            res.status(201).json(await auctionAssistantService.askQuestion({
                liveRoomId: req.params.liveRoomId,
                auctionId: req.params.auctionId,
                userId: req.user.id,
                question: req.body?.question
            }));
        } catch (error) {
            next(error);
        }
    });

    return router;
}

module.exports = { createAuctionAssistantRoutes };
