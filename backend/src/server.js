const fs = require('fs');
const path = require('path');
const http = require('http');
const env = require('./config/env');
const { sequelize } = require('./models');
const { logger } = require('./lib/logger');
const { CacheService } = require('./services/cacheService');
const { CacheConsistencyService } = require('./services/cacheConsistencyService');
const { CacheInvalidationOutboxService } = require('./services/cacheInvalidationOutboxService');
const { AlertService } = require('./services/alertService');
const { MetricsAlertMonitorService } = require('./services/metricsAlertMonitorService');
const { PaymentPostActionQueueService } = require('./services/paymentPostActionQueueService');
const { createPaymentPostActionHandlers } = require('./services/paymentPostActionHandlers');
const { PgRealtimeBusService } = require('./services/pgRealtimeBusService');
const { SettlementWorkerService } = require('./services/settlementWorkerService');
const { AuctionRealtimeStore } = require('./services/auctionRealtimeStore');
const { AuctionService } = require('./services/auctionService');
const { LiveRoomService } = require('./services/liveRoomService');
const { LiveStreamService } = require('./services/liveStreamService');
const { BidService } = require('./services/bidService');
const { RealtimeSyncService } = require('./services/realtimeSyncService');
const { MobileAuctionService } = require('./services/mobileAuctionService');
const { DesktopQueryService } = require('./services/desktopQueryService');
const { DesktopUserInsightsService } = require('./services/desktopUserInsightsService');
const { DesktopAnalyticsDetailService } = require('./services/desktopAnalyticsDetailService');
const { ContentService } = require('./services/contentService');
const { InteractionService } = require('./services/interactionService');
const { MerchantWorkspaceService } = require('./services/merchantWorkspaceService');
const { AuctionAssistantService } = require('./services/auctionAssistantService');
const { AssistantTranscriptionService } = require('./services/assistantTranscriptionService');
const { PaymentIdempotencyService } = require('./services/paymentIdempotencyService');
const { SideEffectPublisher } = require('./services/sideEffectPublisher');
const { setCacheService } = require('./services/cacheLocator');
const { ensureDefaultPermissions } = require('./services/accessControlService');
const { bootstrapSettlements, listSettlementStatements, listWithdrawRequests, createWithdrawRequest, reviewWithdrawRequest } = require('./services/financeWorkflowService');
const { createApp } = require('./app');
const { createRealtime } = require('./realtime');
const { runMigrations } = require('../scripts/migrate-core');
const { assertCriticalSchema } = require('./services/schemaIntegrityService');

async function createServer() {
    logger.info('createServer: start');
    ensureSqliteFolder();
    logger.info('createServer: sqlite folder ensured');
    await runDatabaseBootstrap();
    logger.info('createServer: database bootstrap finished');

    const cacheService = new CacheService();
    setCacheService(cacheService);
    logger.info('createServer: cache service created');
    await cacheService.connect();
    logger.info('createServer: cache service connected');
    const cacheConsistencyService = new CacheConsistencyService(cacheService);
    const cacheInvalidationOutboxService = new CacheInvalidationOutboxService(cacheConsistencyService);
    const paymentIdempotencyService = new PaymentIdempotencyService(cacheService);
    const alertService = new AlertService(cacheService);
    const pgRealtimeBusService = new PgRealtimeBusService();
    const paymentPostActionQueueService = new PaymentPostActionQueueService(
        cacheService,
        createPaymentPostActionHandlers()
    );
    const sideEffectPublisher = new SideEffectPublisher(paymentPostActionQueueService);
    const settlementWorkerService = new SettlementWorkerService();
    cacheConsistencyService.outboxService = cacheInvalidationOutboxService;
    cacheConsistencyService.start();
    cacheInvalidationOutboxService.start();
    paymentPostActionQueueService.start();
    settlementWorkerService.start();
    logger.info('createServer: cache consistency services started');

    const realtimeStore = new AuctionRealtimeStore(cacheService);
    const syncService = new RealtimeSyncService(realtimeStore, cacheService, alertService);
    const auctionAssistantService = new AuctionAssistantService();
    const auctionService = new AuctionService(realtimeStore, syncService, cacheService, cacheConsistencyService, auctionAssistantService);
    const liveRoomService = new LiveRoomService({ cacheService, cacheConsistencyService, sideEffectPublisher });
    const liveStreamService = new LiveStreamService({ auctionService, liveRoomService, cacheService });
    const bidService = new BidService(realtimeStore, auctionService, cacheService, syncService, cacheConsistencyService);
    const mobileAuctionService = new MobileAuctionService();
    const desktopQueryService = new DesktopQueryService({ cacheService });
    const desktopUserInsightsService = new DesktopUserInsightsService();
    const desktopAnalyticsDetailService = new DesktopAnalyticsDetailService();
    const contentService = new ContentService();
    const interactionService = new InteractionService({ cacheService, realtime: null });
    const merchantWorkspaceService = new MerchantWorkspaceService();
    const assistantTranscriptionService = new AssistantTranscriptionService();
    const metricsAlertMonitorService = new MetricsAlertMonitorService({
        cacheService,
        syncService,
        paymentPostActionQueueService,
        settlementWorkerService,
        alertService
    });
    logger.info('createServer: domain services created');
    const financeWorkflowService = {
        listSettlementStatements,
        listWithdrawRequests,
        createWithdrawRequest,
        reviewWithdrawRequest
    };

    const services = {
        cacheService,
        realtimeStore,
        syncService,
        cacheConsistencyService,
        cacheInvalidationOutboxService,
        auctionService,
        liveRoomService,
        liveStreamService,
        bidService,
        mobileAuctionService,
        desktopQueryService,
        desktopUserInsightsService,
        desktopAnalyticsDetailService,
        contentService,
        interactionService,
        merchantWorkspaceService,
        auctionAssistantService,
        assistantTranscriptionService,
        paymentIdempotencyService,
        paymentPostActionQueueService,
        pgRealtimeBusService,
        settlementWorkerService,
        metricsAlertMonitorService,
        alertService,
        financeWorkflowService,
        realtime: null
    };

    const app = createApp(services);
    logger.info('createServer: express app created');
    const server = http.createServer(app);
    const realtime = await createRealtime(server, {
        auctionService,
        bidService,
        syncService,
        cacheService,
        pgRealtimeBusService
    });
    logger.info('createServer: realtime created');
    services.realtime = realtime;
    auctionService.setRealtime(realtime);
    interactionService.setRealtime(realtime);
    await ensureDefaultPermissions();
    logger.info('createServer: default permissions ensured');
    await bootstrapSettlements();
    logger.info('createServer: settlements bootstrapped');

    await auctionService.bootstrapSchedules();
    logger.info('createServer: auction schedules bootstrapped');
    metricsAlertMonitorService.start();
    logger.info('createServer: metrics alert monitor started');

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
        services.cacheConsistencyService?.stop?.();
        services.cacheInvalidationOutboxService?.stop?.();
        services.paymentPostActionQueueService?.stop?.();
        services.pgRealtimeBusService?.stop?.();
        services.settlementWorkerService?.stop?.();
        services.metricsAlertMonitorService?.stop?.();
        services.paymentIdempotencyService?.shutdown?.();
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
        await assertCriticalSchema(sequelize);
        return;
    }

    if (env.databaseSyncMode === 'safe-sync' || env.databaseSyncMode === 'alter') {
        await runMigrations({ allowSyncFallback: true });
        await assertCriticalSchema(sequelize);
        return;
    }

    throw new Error(`Unsupported DB_SYNC_MODE: ${env.databaseSyncMode}`);
}

module.exports = { createServer };
