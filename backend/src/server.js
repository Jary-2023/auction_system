const fs = require('fs');
const path = require('path');
const http = require('http');
const env = require('./config/env');
const { sequelize } = require('./models');
const { logger } = require('./lib/logger');
const { CacheService } = require('./services/cacheService');
const { AuctionRealtimeStore } = require('./services/auctionRealtimeStore');
const { AuctionService } = require('./services/auctionService');
const { BidService } = require('./services/bidService');
const { RealtimeSyncService } = require('./services/realtimeSyncService');
const { createApp } = require('./app');
const { createRealtime } = require('./realtime');
const { runMigrations } = require('../scripts/migrate-core');

async function createServer() {
    ensureSqliteFolder();
    await runDatabaseBootstrap();

    const cacheService = new CacheService();
    await cacheService.connect();

    const realtimeStore = new AuctionRealtimeStore(cacheService);
    const syncService = new RealtimeSyncService(realtimeStore, cacheService);
    const auctionService = new AuctionService(realtimeStore, syncService);
    const bidService = new BidService(realtimeStore, auctionService, cacheService, syncService);

    const services = {
        cacheService,
        realtimeStore,
        syncService,
        auctionService,
        bidService,
        realtime: null
    };

    const app = createApp(services);
    const server = http.createServer(app);
    const realtime = await createRealtime(server, { auctionService, bidService, syncService });
    services.realtime = realtime;
    auctionService.setRealtime(realtime);

    await auctionService.bootstrapSchedules();

    await new Promise((resolve) => {
        server.listen(env.port, () => {
            logger.info({
                port: env.port,
                nodeEnv: env.nodeEnv,
                databaseDialect: sequelize.getDialect(),
                databaseSyncMode: env.databaseSyncMode
            }, 'backend started');
            resolve();
        });
    });

    let shuttingDown = false;
    const shutdown = async (signal) => {
        if (shuttingDown) {
            return;
        }
        shuttingDown = true;
        logger.info({ signal }, 'shutdown started');

        await new Promise((resolve) => {
            server.close(() => resolve());
        });

        services.bidService?.shutdown?.();
        services.auctionService?.shutdown?.();
        if (services.realtime?.close) {
            await services.realtime.close();
        }
        await services.cacheService.disconnect();
        await sequelize.close();
        logger.info({ signal }, 'shutdown completed');
    };

    process.on('SIGTERM', () => {
        shutdown('SIGTERM').catch((error) => {
            logger.error({ signal: 'SIGTERM', error }, 'shutdown failed');
            process.exit(1);
        }).finally(() => process.exit(0));
    });

    process.on('SIGINT', () => {
        shutdown('SIGINT').catch((error) => {
            logger.error({ signal: 'SIGINT', error }, 'shutdown failed');
            process.exit(1);
        }).finally(() => process.exit(0));
    });

    return { app, server, services, shutdown };
}

function ensureSqliteFolder() {
    const absolutePath = path.resolve(__dirname, '..', env.sqliteStorage);
    const folder = path.dirname(absolutePath);
    if (!fs.existsSync(folder)) {
        fs.mkdirSync(folder, { recursive: true });
    }
}

async function runDatabaseBootstrap() {
    if (env.databaseSyncMode === 'none') {
        await runMigrations();
        return;
    }

    if (env.databaseSyncMode === 'safe-sync' || env.databaseSyncMode === 'alter') {
        await runMigrations({ allowSyncFallback: true });
        return;
    }

    throw new Error(`Unsupported DB_SYNC_MODE: ${env.databaseSyncMode}`);
}

module.exports = { createServer };
