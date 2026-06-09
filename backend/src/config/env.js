const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

const backendRoot = path.resolve(__dirname, '..', '..');
const nodeEnv = process.env.NODE_ENV || 'development';
const protectedKeys = new Set(
    [
        'NODE_ENV',
        'DATABASE_DIALECT',
        'DATABASE_URL',
        'DATABASE_WRITE_URL',
        'DATABASE_READ_URL',
        'DB_SYNC_MODE',
        'REDIS_URL',
        'REDIS_READ_URL',
        'REDIS_WRITE_URL',
        'REDIS_PUBSUB_URL',
        'SQLITE_STORAGE'
    ].filter((key) => Object.prototype.hasOwnProperty.call(process.env, key))
);

[
    '.env',
    `.env.${nodeEnv}`,
    '.env.local',
    `.env.${nodeEnv}.local`
].forEach((filename) => {
    const fullPath = path.join(backendRoot, filename);
    if (fs.existsSync(fullPath)) {
        const parsed = dotenv.parse(fs.readFileSync(fullPath));
        Object.entries(parsed).forEach(([key, value]) => {
            if (protectedKeys.has(key)) {
                return;
            }
            process.env[key] = value;
        });
    }
});

function parseInteger(value, fallback) {
    const parsed = parseInt(value || '', 10);
    return Number.isNaN(parsed) ? fallback : parsed;
}

function parseString(value, fallback = '') {
    if (typeof value !== 'string') {
        return fallback;
    }
    return value.trim();
}

function parseList(value) {
    if (typeof value !== 'string') {
        return [];
    }
    return value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
}

function parseNumberList(value, fallback = []) {
    if (typeof value !== 'string' || !value.trim()) {
        return fallback;
    }
    return value
        .split(',')
        .map((item) => Number(item.trim()))
        .filter((item) => Number.isFinite(item) && item > 0);
}

function parseBoolean(value, fallback) {
    if (value === undefined || value === null || value === '') {
        return fallback;
    }
    return String(value).trim().toLowerCase() === 'true';
}

function resolveDatabaseSyncMode() {
    if (process.env.DB_SYNC_MODE) {
        return process.env.DB_SYNC_MODE;
    }

    if (nodeEnv === 'production') {
        return 'none';
    }

    if ((process.env.DATABASE_DIALECT || '') === 'sqlite' || !process.env.DATABASE_URL) {
        return process.env.SQLITE_ALTER_SYNC === 'true' ? 'alter' : 'safe-sync';
    }

    return 'alter';
}

module.exports = {
    nodeEnv,
    isDevelopment: nodeEnv === 'development',
    isTest: nodeEnv === 'test',
    isProduction: nodeEnv === 'production',
    port: parseInteger(process.env.PORT, 3001),
    databaseUrl: parseString(process.env.DATABASE_URL),
    databaseDialect: parseString(process.env.DATABASE_DIALECT),
    databaseSyncMode: resolveDatabaseSyncMode(),
    databaseWriterUrl: parseString(process.env.DATABASE_WRITE_URL || process.env.DATABASE_URL),
    databaseReaderUrl: parseString(process.env.DATABASE_READ_URL || process.env.DATABASE_URL),
    databaseReplicaLagMs: parseInteger(process.env.DATABASE_REPLICA_LAG_MS, 0),
    databaseDegradedMode: process.env.DATABASE_DEGRADED_MODE === 'true',
    databaseFailoverInProgress: process.env.DATABASE_FAILOVER_IN_PROGRESS === 'true',
    databaseLastFailoverAt: parseString(process.env.DATABASE_LAST_FAILOVER_AT),
    databaseLastFailoverReason: parseString(process.env.DATABASE_LAST_FAILOVER_REASON),
    pgAsyncEnabled: process.env.PG_ASYNC_ENABLED === 'true',
    pgAsyncPollIntervalMs: parseInteger(process.env.PG_ASYNC_POLL_INTERVAL_MS, 1000),
    pgAsyncBatchSize: parseInteger(process.env.PG_ASYNC_BATCH_SIZE, 16),
    pgWorkerIndex: parseInteger(process.env.PG_WORKER_INDEX, 0),
    pgWorkerCount: Math.max(1, parseInteger(process.env.PG_WORKER_COUNT, 1)),
    pgNodeId: parseString(process.env.PG_NODE_ID, `${process.pid}`),
    redisUrl: parseString(process.env.REDIS_URL),
    redisReadUrl: parseString(process.env.REDIS_READ_URL || process.env.REDIS_URL),
    redisWriteUrl: parseString(process.env.REDIS_WRITE_URL || process.env.REDIS_URL),
    redisPubSubUrl: parseString(process.env.REDIS_PUBSUB_URL || process.env.REDIS_URL),
    redisShardReadUrls: parseList(process.env.REDIS_SHARD_READ_URLS),
    redisShardWriteUrls: parseList(process.env.REDIS_SHARD_WRITE_URLS),
    redisReplicaLagMs: parseInteger(process.env.REDIS_REPLICA_LAG_MS, 0),
    redisReplicaLagThresholdMs: parseInteger(process.env.REDIS_REPLICA_LAG_THRESHOLD_MS, 100),
    localCacheTtlMs: parseInteger(process.env.LOCAL_CACHE_TTL_MS, 250),
    cacheTtlJitterRatio: parseInteger(process.env.CACHE_TTL_JITTER_PERCENT, 15) / 100,
    cacheNullTtlSeconds: parseInteger(process.env.CACHE_NULL_TTL_SECONDS, 5),
    cacheStaleTtlSeconds: parseInteger(process.env.CACHE_STALE_TTL_SECONDS, 20),
    cacheRebuildMaxConcurrency: parseInteger(process.env.CACHE_REBUILD_MAX_CONCURRENCY, 16),
    cacheRebuildRetryDelayMs: parseInteger(process.env.CACHE_REBUILD_RETRY_DELAY_MS, 25),
    ipProtectionTrustLocalhost: process.env.IP_PROTECTION_TRUST_LOCALHOST === 'true',
    socketAdapterEnabled: process.env.SOCKET_REDIS_ADAPTER === 'true',
    socketPgBusEnabled: process.env.SOCKET_PG_BUS_ENABLED !== 'false',
    liveStreamProtocol: parseString(process.env.LIVE_STREAM_PROTOCOL, 'RTMP'),
    liveStreamProvider: parseString(process.env.LIVE_STREAM_PROVIDER, 'internal-config'),
    liveStreamIngestBaseUrl: parseString(process.env.LIVE_STREAM_INGEST_BASE_URL, 'rtmp://localhost/live'),
    liveStreamPlaybackBaseUrl: parseString(process.env.LIVE_STREAM_PLAYBACK_BASE_URL, 'https://cdn.local/live'),
    liveStreamRecordBaseUrl: parseString(process.env.LIVE_STREAM_RECORD_BASE_URL, 'https://cdn.local/recordings'),
    funAsrBaseUrl: parseString(process.env.FUNASR_BASE_URL, 'http://127.0.0.1:8000'),
    funAsrModel: parseString(process.env.FUNASR_MODEL, 'sensevoice'),
    realtimeGapResyncThreshold: parseInteger(process.env.REALTIME_GAP_RESYNC_THRESHOLD, 1),
    realtimeSilentResyncMs: parseInteger(process.env.REALTIME_SILENT_RESYNC_MS, 12_000),
    alertCooldownMs: parseInteger(process.env.ALERT_COOLDOWN_MS, 5 * 60 * 1000),
    alertMessagePusherBaseUrl: parseString(process.env.ALERT_MESSAGE_PUSHER_BASE_URL),
    alertMessagePusherUser: parseString(process.env.ALERT_MESSAGE_PUSHER_USER),
    alertMessagePusherToken: parseString(process.env.ALERT_MESSAGE_PUSHER_TOKEN),
    alertMessagePusherChannel: parseString(process.env.ALERT_MESSAGE_PUSHER_CHANNEL, 'email'),
    alertEmailReceiver: parseString(process.env.ALERT_EMAIL_RECEIVER),
    metricsAlertMonitorEnabled: process.env.METRICS_ALERT_MONITOR_ENABLED !== 'false',
    metricsAlertMonitorIntervalMs: parseInteger(process.env.METRICS_ALERT_MONITOR_INTERVAL_MS, 60 * 1000),
    bidRateLimitByIp: parseBoolean(process.env.BID_RATE_LIMIT_BY_IP, true),
    bidRateLimitByUser: parseBoolean(process.env.BID_RATE_LIMIT_BY_USER, true),
    bidDepositMirrorPreRejectEnabled: parseBoolean(process.env.BID_DEPOSIT_MIRROR_PRE_REJECT_ENABLED, false),
    bidDepositMirrorPreAllowEnabled: parseBoolean(process.env.BID_DEPOSIT_MIRROR_PRE_ALLOW_ENABLED, false),
    recommendedBidSteps: parseNumberList(process.env.RECOMMENDED_BID_STEPS, [1, 2, 3, 5]),
    jwtSecret: parseString(process.env.JWT_SECRET, 'auction-master-secret'),
    corsOrigin: parseString(process.env.CORS_ORIGIN, '*'),
    sqliteStorage: parseString(process.env.SQLITE_STORAGE, './data/auction.sqlite'),
    sqliteAlterSync: process.env.SQLITE_ALTER_SYNC === 'true'
};
