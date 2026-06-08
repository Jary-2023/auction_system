const express = require('express');
const { requireAuth, requireMerchantAdmin } = require('../middleware/auth');

function createMerchantWorkspaceRoutes({ merchantWorkspaceService }) {
    const router = express.Router();

    router.get('/profile', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await merchantWorkspaceService.getWorkspaceProfile(req.user));
        } catch (error) {
            next(error);
        }
    });

    router.get('/theme', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await merchantWorkspaceService.getWorkspaceTheme(req.user));
        } catch (error) {
            next(error);
        }
    });

    router.patch('/theme', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await merchantWorkspaceService.updateWorkspaceTheme(req.user, req.body || {}));
        } catch (error) {
            next(error);
        }
    });

    return router;
}

module.exports = { createMerchantWorkspaceRoutes };
