const express = require('express');
const { HttpError } = require('./utils/httpError');
const { createAuthRoutes } = require('./routes/authRoutes');
const { createAuctionRoutes } = require('./routes/auctionRoutes');
const { createOrderRoutes } = require('./routes/orderRoutes');
const { createUploadRoutes } = require('./routes/uploadRoutes');
const env = require('./config/env');
const { sequelize } = require('./models');

function createApp(services) {
    const app = express();
    app.use((req, res, next) => {
        res.header('Access-Control-Allow-Origin', '*');
        res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
        res.header('Access-Control-Allow-Methods', 'GET,POST,PATCH,OPTIONS');
        if (req.method === 'OPTIONS') {
            res.sendStatus(204);
            return;
        }
        next();
    });
    app.use(express.json());
    app.use('/uploads', express.static('uploads'));

    app.get('/api/health', (_req, res) => {
        const metrics = services.cacheService.getMetricsSnapshot();
        const syncMetrics = services.syncService?.getEventCounters?.() || {};
        const rooms = services.realtime?.io?.sockets?.adapter?.rooms;
        const auctionRoomEntries = rooms
            ? Array.from(rooms.entries()).filter(([roomName]) => roomName.startsWith('auction:'))
            : [];

        res.json({
            ok: true,
            serverTime: Date.now(),
            database: {
                dialect: sequelize.getDialect(),
                syncMode: sequelize.getDialect() === 'sqlite'
                    ? (env.sqliteAlterSync ? 'alter' : 'safe-sync')
                    : 'alter'
            },
            cache: {
                mode: metrics.cacheMode,
                redisEnabled: metrics.redisEnabled,
                localCacheTtlMs: env.localCacheTtlMs,
                redisReadUrl: env.redisReadUrl || null,
                redisWriteUrl: env.redisWriteUrl || null,
                redisPubSubUrl: env.redisPubSubUrl || null,
                readWriteSeparated: Boolean(env.redisReadUrl && env.redisWriteUrl && env.redisReadUrl !== env.redisWriteUrl),
                bidWindowMs: 200
            },
            metrics: {
                ...metrics,
                ...syncMetrics
            },
            realtime: {
                adapter: services.realtime?.adapterState || { enabled: false, mode: 'memory' },
                auctionRoomCount: auctionRoomEntries.length,
                auctionRooms: auctionRoomEntries.map(([roomName, members]) => ({
                    roomName,
                    onlineCount: members.size
                }))
            }
        });
    });

    app.get('/api/ready', (_req, res) => {
        res.json({
            ok: true,
            serverTime: Date.now(),
            ready: true
        });
    });

    app.use('/api/auth', createAuthRoutes());
    app.use('/api/auctions', createAuctionRoutes(services));
    app.use('/api/orders', createOrderRoutes(services));
    app.use('/api/uploads', createUploadRoutes());

    app.use((req, _res, next) => {
        next(new HttpError(404, `route not found: ${req.method} ${req.path}`, 'ROUTE_NOT_FOUND'));
    });

    app.use((error, _req, res, _next) => {
        const status = error.status || 500;
        res.status(status).json({
            error: {
                code: error.code || 'INTERNAL_ERROR',
                message: error.message || 'Internal server error',
                details: error.details || null
            }
        });
    });

    return app;
}

module.exports = { createApp };
