const express = require('express');
const crypto = require('crypto');
const { HttpError } = require('./utils/httpError');
const { createAuthRoutes } = require('./routes/authRoutes');
const { createAuctionRoutes } = require('./routes/auctionRoutes');
const { createOrderRoutes } = require('./routes/orderRoutes');
const { createUploadRoutes } = require('./routes/uploadRoutes');
const { createItemRoutes } = require('./routes/itemRoutes');
const { createMobileAuctionRoutes } = require('./routes/mobileAuctionRoutes');
const { createDesktopRoutes } = require('./routes/desktopRoutes');
const { createContentRoutes } = require('./routes/contentRoutes');
const { createInteractionRoutes } = require('./routes/interactionRoutes');
const { createAddressRoutes } = require('./routes/addressRoutes');
const { createNotificationRoutes } = require('./routes/notificationRoutes');
const { createAdminRoutes } = require('./routes/adminRoutes');
const { createLiveStreamRoutes } = require('./routes/liveStreamRoutes');
const { createMerchantWorkspaceRoutes } = require('./routes/merchantWorkspaceRoutes');
const { createTimeRoutes } = require('./routes/timeRoutes');
const { createAuctionAssistantRoutes } = require('./routes/auctionAssistantRoutes');
const { createAssistantTranscriptionRoutes } = require('./routes/assistantTranscriptionRoutes');
const { createIpProtectionMiddleware } = require('./middleware/ipProtection');
const env = require('./config/env');
const { sequelize } = require('./models');

function toPrometheusMetrics(sections = {}) {
    const lines = [];
    const appendValue = (name, value) => {
        if (typeof value !== 'number' || Number.isNaN(value)) {
            return;
        }
        lines.push(`${name} ${value}`);
    };
    const sanitize = (value) => String(value).replace(/[^a-zA-Z0-9_]/g, '_');

    Object.entries(sections).forEach(([sectionName, value]) => {
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
            return;
        }
        Object.entries(value).forEach(([key, innerValue]) => {
            if (typeof innerValue === 'number' && Number.isFinite(innerValue)) {
                appendValue(`auction_${sanitize(sectionName)}_${sanitize(key)}`, innerValue);
                return;
            }
            if (innerValue && typeof innerValue === 'object' && !Array.isArray(innerValue)) {
                Object.entries(innerValue).forEach(([nestedKey, nestedValue]) => {
                    if (typeof nestedValue === 'number' && Number.isFinite(nestedValue)) {
                        appendValue(`auction_${sanitize(sectionName)}_${sanitize(key)}_${sanitize(nestedKey)}`, nestedValue);
                    }
                });
            }
        });
    });

    return `${lines.join('\n')}\n`;
}

function createApp(services) {
    const app = express();
    app.use((req, res, next) => {
        const requestId = req.headers['x-request-id'] || crypto.randomUUID();
        const traceId = req.headers['x-trace-id'] || requestId;
        req.requestId = requestId;
        req.traceId = traceId;
        req.requestStartedAt = Date.now();
        res.setHeader('X-Request-Id', requestId);
        res.setHeader('X-Trace-Id', traceId);
        next();
    });
    app.use((req, res, next) => {
        const cacheMetrics = services.cacheService?.metrics;
        if (cacheMetrics) {
            cacheMetrics.httpRequestsTotal = Number(cacheMetrics.httpRequestsTotal || 0) + 1;
        }

        res.on('finish', () => {
            if (!cacheMetrics) {
                return;
            }
            const spent = Date.now() - Number(req.requestStartedAt || Date.now());
            cacheMetrics.httpRequestDurationMsTotal = Number(cacheMetrics.httpRequestDurationMsTotal || 0) + spent;
            cacheMetrics.httpRequestDurationMsMax = Math.max(Number(cacheMetrics.httpRequestDurationMsMax || 0), spent);
            if (res.statusCode >= 500) {
                cacheMetrics.http5xxTotal = Number(cacheMetrics.http5xxTotal || 0) + 1;
            } else if (res.statusCode >= 400) {
                cacheMetrics.http4xxTotal = Number(cacheMetrics.http4xxTotal || 0) + 1;
            }
        });

        next();
    });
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
    app.use(express.json({ limit: '20mb' }));
    app.use(createIpProtectionMiddleware(services.cacheService, {
        scope: 'global',
        windowSeconds: 60,
        maxRequests: 180,
        blockSeconds: 60
    }));

    app.get('/api/health', (_req, res) => {
        const metrics = services.cacheService.getMetricsSnapshot();
        const syncMetrics = services.syncService?.getEventCounters?.() || {};
        const paymentPostActionMetrics = services.paymentPostActionQueueService?.getMetricsSnapshot?.() || {};
        const settlementWorkerMetrics = services.settlementWorkerService?.getMetricsSnapshot?.() || {};
        const lastFailoverRecovery = services.cacheService?.getLocalEntry?.('cache:failover:recovery:last') || null;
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
                    : 'alter',
                writerConfigured: env.databaseWriterUrl || null,
                readerConfigured: env.databaseReaderUrl || null,
                readWriteSeparated: Boolean(env.databaseWriterUrl && env.databaseReaderUrl && env.databaseWriterUrl !== env.databaseReaderUrl),
                replicaLagMs: env.databaseReplicaLagMs,
                degradedMode: env.databaseDegradedMode,
                failoverInProgress: env.databaseFailoverInProgress,
                lastFailoverAt: env.databaseLastFailoverAt || null,
                lastFailoverReason: env.databaseLastFailoverReason || null
            },
            cache: {
                mode: metrics.cacheMode,
                modeDetail: metrics.cacheModeDetail,
                redisEnabled: metrics.redisEnabled,
                localCacheTtlMs: env.localCacheTtlMs,
                silentResyncMs: env.realtimeSilentResyncMs,
                gapResyncThreshold: env.realtimeGapResyncThreshold,
                redisReadUrl: env.redisReadUrl || null,
                redisWriteUrl: env.redisWriteUrl || null,
                redisPubSubUrl: env.redisPubSubUrl || null,
                replicaLagMs: Number(env.redisReplicaLagMs || 0),
                replicaLagThresholdMs: Number(env.redisReplicaLagThresholdMs || 0),
                replicaHealthy: Number(env.redisReplicaLagMs || 0) <= Math.max(0, Number(env.redisReplicaLagThresholdMs || 0)),
                readWriteSeparated: Boolean(env.redisReadUrl && env.redisWriteUrl && env.redisReadUrl !== env.redisWriteUrl),
                readWriteSeparationMode: Boolean(env.redisReadUrl && env.redisWriteUrl && env.redisReadUrl !== env.redisWriteUrl)
                    ? 'physical-separated'
                    : 'single-instance',
                bidWindowMs: 200,
                failoverRecovery: lastFailoverRecovery,
                lastRedisErrorAt: metrics.lastRedisErrorAt || null,
                lastRedisErrorMessage: metrics.lastRedisErrorMessage || null
            },
            metrics: {
                ...metrics,
                ...syncMetrics,
                paymentPostActions: paymentPostActionMetrics,
                settlementWorker: settlementWorkerMetrics
            },
            alerting: services.alertService?.getStatusSnapshot?.() || {
                configured: false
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

    app.get('/api/metrics', (_req, res) => {
        const cacheMetrics = services.cacheService.getMetricsSnapshot();
        const syncMetrics = services.syncService?.getEventCounters?.() || {};
        const paymentPostActionMetrics = services.paymentPostActionQueueService?.getMetricsSnapshot?.() || {};
        const settlementWorkerMetrics = services.settlementWorkerService?.getMetricsSnapshot?.() || {};
        const alertStatus = services.alertService?.getStatusSnapshot?.() || {};
        const payload = toPrometheusMetrics({
            cache: cacheMetrics,
            sync: syncMetrics,
            paymentPostActions: paymentPostActionMetrics,
            settlementWorker: settlementWorkerMetrics,
            alerting: {
                configured: alertStatus.configured ? 1 : 0,
                hasReceiver: alertStatus.hasReceiver ? 1 : 0,
                cooldownMs: Number(alertStatus.cooldownMs || 0)
            },
            database: {
                replicaLagMs: Number(env.databaseReplicaLagMs || 0),
                degradedMode: env.databaseDegradedMode ? 1 : 0,
                failoverInProgress: env.databaseFailoverInProgress ? 1 : 0,
                readWriteSeparated: env.databaseWriterUrl && env.databaseReaderUrl && env.databaseWriterUrl !== env.databaseReaderUrl ? 1 : 0
            },
            cacheInfra: {
                redisReplicaLagMs: Number(env.redisReplicaLagMs || 0),
                redisReplicaLagThresholdMs: Number(env.redisReplicaLagThresholdMs || 0),
                redisReplicaHealthy: Number(env.redisReplicaLagMs || 0) <= Math.max(0, Number(env.redisReplicaLagThresholdMs || 0)) ? 1 : 0
            }
        });
        res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
        res.send(payload);
    });

    app.get('/api/ready', (_req, res) => {
        res.json({
            ok: true,
            serverTime: Date.now(),
            ready: true
        });
    });

    app.use('/api/auth', createAuthRoutes(services));
    app.use('/api/items', createItemRoutes(services));
    app.use('/api/auctions', createAuctionRoutes(services));
    app.use('/api/orders', createOrderRoutes(services));
    app.use('/api/addresses', createAddressRoutes(services));
    app.use('/api/notifications', createNotificationRoutes(services));
    app.use('/api/uploads', createUploadRoutes());
    app.use('/api/auction', createMobileAuctionRoutes(services));
    app.use('/api/desktop', createDesktopRoutes(services));
    app.use('/api/content', createContentRoutes(services));
    app.use('/api/interactions', createInteractionRoutes(services));
    app.use('/api/admin', createAdminRoutes(services));
    app.use('/api/live-stream', createLiveStreamRoutes(services));
    app.use('/api/assistant', createAuctionAssistantRoutes(services));
    app.use('/api/assistant', createAssistantTranscriptionRoutes(services));
    app.use('/api/merchant/workspace', createMerchantWorkspaceRoutes(services));
    app.use('/api/time', createTimeRoutes());

    app.use((req, _res, next) => {
        next(new HttpError(404, `route not found: ${req.method} ${req.path}`, 'ROUTE_NOT_FOUND'));
    });

    app.use((error, _req, res, _next) => {
        if (
            error?.name === 'SequelizeForeignKeyConstraintError'
            || (typeof error?.message === 'string' && error.message.includes('FOREIGN KEY constraint failed'))
        ) {
            res.status(409).json({
                error: {
                    code: 'FOREIGN_KEY_CONSTRAINT',
                    message: 'related record not found, please refresh and login again',
                    details: {
                        originalMessage: error.message
                    }
                }
            });
            return;
        }

        const status = error.status || 500;
        res.status(status).json({
            error: {
                code: error.code || 'INTERNAL_ERROR',
                message: error.message || 'Internal server error',
                details: error.details || null,
                requestId: _req.requestId || null,
                traceId: _req.traceId || null
            }
        });
    });

    return app;
}

module.exports = { createApp };
