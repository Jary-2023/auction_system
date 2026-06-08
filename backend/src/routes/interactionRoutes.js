const express = require('express');
const { requireAuth } = require('../middleware/auth');

function createInteractionRoutes({ interactionService }) {
    const router = express.Router();

    router.get('/auctions/:auctionId', requireAuth, async (req, res, next) => {
        try {
            res.json(await interactionService.getInteractionState(req.params.auctionId, req.user));
        } catch (error) {
            next(error);
        }
    });

    router.get('/auctions/:auctionId/comments', requireAuth, async (req, res, next) => {
        try {
            res.json(await interactionService.listComments(req.params.auctionId));
        } catch (error) {
            next(error);
        }
    });

    router.post('/auctions/:auctionId/comments', requireAuth, async (req, res, next) => {
        try {
            res.status(201).json(await interactionService.addComment(req.params.auctionId, req.user, req.body));
        } catch (error) {
            next(error);
        }
    });

    router.post('/auctions/:auctionId/like', requireAuth, async (req, res, next) => {
        try {
            res.json(await interactionService.likeAuction(req.params.auctionId));
        } catch (error) {
            next(error);
        }
    });

    router.post('/auctions/:auctionId/favorite', requireAuth, async (req, res, next) => {
        try {
            res.json(await interactionService.setFavorite(req.params.auctionId, req.user, true));
        } catch (error) {
            next(error);
        }
    });

    router.delete('/auctions/:auctionId/favorite', requireAuth, async (req, res, next) => {
        try {
            res.json(await interactionService.setFavorite(req.params.auctionId, req.user, false));
        } catch (error) {
            next(error);
        }
    });

    router.post('/auctions/:auctionId/reminder', requireAuth, async (req, res, next) => {
        try {
            res.json(await interactionService.setReminder(req.params.auctionId, req.user, true));
        } catch (error) {
            next(error);
        }
    });

    router.delete('/auctions/:auctionId/reminder', requireAuth, async (req, res, next) => {
        try {
            res.json(await interactionService.setReminder(req.params.auctionId, req.user, false));
        } catch (error) {
            next(error);
        }
    });

    return router;
}

module.exports = { createInteractionRoutes };
