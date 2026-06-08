const express = require('express');
const { requireAuth, requireMerchantAdmin } = require('../middleware/auth');

function createContentRoutes({ contentService }) {
    const router = express.Router();

    router.get('/upcoming', requireAuth, async (req, res, next) => {
        try {
            res.json(await contentService.listUpcomingLots(String(req.query.scope || 'today')));
        } catch (error) {
            next(error);
        }
    });

    router.get('/treasure', requireAuth, async (_req, res, next) => {
        try {
            res.json(await contentService.listTreasureLots());
        } catch (error) {
            next(error);
        }
    });

    router.get('/help/user', requireAuth, async (_req, res, next) => {
        try {
            res.json(contentService.listHelpArticles('user'));
        } catch (error) {
            next(error);
        }
    });

    router.get('/help/merchant', requireAuth, requireMerchantAdmin, async (_req, res, next) => {
        try {
            res.json(contentService.listHelpArticles('merchant_admin'));
        } catch (error) {
            next(error);
        }
    });

    router.get('/merchant/settings', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await contentService.getMerchantSettings(req.user.id));
        } catch (error) {
            next(error);
        }
    });

    router.patch('/merchant/settings', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await contentService.updateMerchantSettings(req.user.id, req.body || {}));
        } catch (error) {
            next(error);
        }
    });

    return router;
}

module.exports = { createContentRoutes };
