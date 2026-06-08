const express = require('express');

function createTimeRoutes() {
    const router = express.Router();

    router.get('/now', (_req, res) => {
        const now = new Date();
        const timezoneOffsetMinutes = -now.getTimezoneOffset();

        res.json({
            timestamp: now.getTime(),
            iso: now.toISOString(),
            timezoneOffsetMinutes,
            timezoneOffsetHours: timezoneOffsetMinutes / 60
        });
    });

    return router;
}

module.exports = { createTimeRoutes };
