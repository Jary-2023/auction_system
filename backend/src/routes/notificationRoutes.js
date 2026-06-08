const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { listNotifications, markNotificationRead } = require('../services/notificationService');

function createNotificationRoutes() {
    const router = express.Router();

    router.get('/', requireAuth, async (req, res, next) => {
        try {
            res.json(await listNotifications(req.user.id));
        } catch (error) {
            next(error);
        }
    });

    router.post('/:notificationId/read', requireAuth, async (req, res, next) => {
        try {
            res.json(await markNotificationRead(req.params.notificationId, req.user.id));
        } catch (error) {
            next(error);
        }
    });

    return router;
}

module.exports = { createNotificationRoutes };
