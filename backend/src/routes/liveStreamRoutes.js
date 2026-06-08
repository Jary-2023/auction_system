const express = require('express');
const { requireAuth, requireMerchantAdmin } = require('../middleware/auth');

function createLiveStreamRoutes(services) {
    const { liveStreamService } = services;
    const router = express.Router();

    router.get('/rooms/:liveRoomId/settings', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await liveStreamService.getStreamSettings(req.params.liveRoomId, req.user));
        } catch (error) {
            next(error);
        }
    });

    router.post('/rooms/:liveRoomId/sessions', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.status(201).json(await liveStreamService.createOrRotateStreamSession(req.params.liveRoomId, req.body, req.user));
        } catch (error) {
            next(error);
        }
    });

    router.post('/rooms/:liveRoomId/sessions/:sessionId/start', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await liveStreamService.startStreamSession(req.params.liveRoomId, req.params.sessionId, req.user));
        } catch (error) {
            next(error);
        }
    });

    router.post('/rooms/:liveRoomId/sessions/:sessionId/heartbeat', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await liveStreamService.heartbeatStreamSession(req.params.liveRoomId, req.params.sessionId, req.user, req.body));
        } catch (error) {
            next(error);
        }
    });

    router.post('/rooms/:liveRoomId/sessions/:sessionId/stop', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await liveStreamService.stopStreamSession(req.params.liveRoomId, req.params.sessionId, req.body, req.user));
        } catch (error) {
            next(error);
        }
    });

    router.post('/rooms/:liveRoomId/end', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await liveStreamService.endLiveRoom(req.params.liveRoomId, req.user));
        } catch (error) {
            next(error);
        }
    });

    router.get('/rooms/:liveRoomId/playback-records', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await liveStreamService.listPlaybackRecords(req.params.liveRoomId, req.user));
        } catch (error) {
            next(error);
        }
    });

    return router;
}

module.exports = { createLiveStreamRoutes };
