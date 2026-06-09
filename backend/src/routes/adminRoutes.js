const express = require('express');
const { requireAuth, requirePlatformAdmin } = require('../middleware/auth');
const { listReviewDashboard, reviewMerchantApplication, reviewContentTask, forfeitOrderDeposit, reviewAfterSaleByPlatform } = require('../services/adminService');
const { reviewWithdrawRequest } = require('../services/financeWorkflowService');
const { buildPrimaryJsonOptions } = require('../services/cacheReadPolicies');

function createAdminRoutes(services = {}) {
    const router = express.Router();

    router.get('/dashboard', requireAuth, requirePlatformAdmin, async (req, res, next) => {
        try {
            res.json(await listReviewDashboard());
        } catch (error) {
            next(error);
        }
    });

    router.post('/seller-applications/:userId/review', requireAuth, requirePlatformAdmin, async (req, res, next) => {
        try {
            res.json(await reviewMerchantApplication(req.user, req.params.userId, req.body || {}));
        } catch (error) {
            next(error);
        }
    });

    router.post('/content-reviews/:taskId/review', requireAuth, requirePlatformAdmin, async (req, res, next) => {
        try {
            res.json(await reviewContentTask(req.user, req.params.taskId, req.body || {}));
        } catch (error) {
            next(error);
        }
    });

    router.post('/withdraw-requests/:requestId/review', requireAuth, requirePlatformAdmin, async (req, res, next) => {
        try {
            res.json(await reviewWithdrawRequest(req.user, req.params.requestId, req.body || {}));
        } catch (error) {
            next(error);
        }
    });

    router.post('/orders/:orderId/deposit-forfeit', requireAuth, requirePlatformAdmin, async (req, res, next) => {
        try {
            res.json(await forfeitOrderDeposit(req.user, req.params.orderId, req.body || {}));
        } catch (error) {
            next(error);
        }
    });

    router.post('/after-sales/:requestId/review', requireAuth, requirePlatformAdmin, async (req, res, next) => {
        try {
            res.json(await reviewAfterSaleByPlatform(req.user, req.params.requestId, req.body || {}));
        } catch (error) {
            next(error);
        }
    });

    router.get('/ops/cache-failover-recovery', requireAuth, requirePlatformAdmin, async (_req, res, next) => {
        try {
            const recovery = await services.cacheService?.getJson?.('cache:failover:recovery:last', null, {
                ...buildPrimaryJsonOptions({
                    useLocalCache: false
                })
            }) || null;
            res.json({
                ok: true,
                recovery
            });
        } catch (error) {
            next(error);
        }
    });

    router.post('/ops/cache-failover-recovery', requireAuth, requirePlatformAdmin, async (req, res, next) => {
        try {
            const payload = req.body || {};
            await services.cacheConsistencyService?.handleDatabaseFailoverRecovery?.({
                auctionIds: Array.isArray(payload.auctionIds) ? payload.auctionIds : [],
                liveRoomIds: Array.isArray(payload.liveRoomIds) ? payload.liveRoomIds : [],
                reason: payload.reason || 'manual_ops_recovery'
            });
            const recovery = await services.cacheService?.getJson?.('cache:failover:recovery:last', null, {
                ...buildPrimaryJsonOptions({
                    useLocalCache: false
                })
            }) || null;
            res.json({
                ok: true,
                recovery
            });
        } catch (error) {
            next(error);
        }
    });

    router.get('/ops/payment-post-actions/dlq', requireAuth, requirePlatformAdmin, async (_req, res, next) => {
        try {
            const items = await services.paymentPostActionQueueService?.listDlqItems?.() || [];
            res.json({
                ok: true,
                count: items.length,
                items
            });
        } catch (error) {
            next(error);
        }
    });

    router.post('/ops/payment-post-actions/dlq/:index/replay', requireAuth, requirePlatformAdmin, async (req, res, next) => {
        try {
            const result = await services.paymentPostActionQueueService?.replayDlqItem?.(req.params.index);
            res.json({
                ok: true,
                result
            });
        } catch (error) {
            next(error);
        }
    });

    router.get('/ops/metrics-alerts/status', requireAuth, requirePlatformAdmin, async (_req, res, next) => {
        try {
            res.json({
                ok: true,
                status: services.metricsAlertMonitorService?.getStatusSnapshot?.() || {
                    enabled: false,
                    running: false
                }
            });
        } catch (error) {
            next(error);
        }
    });

    router.post('/ops/metrics-alerts/run', requireAuth, requirePlatformAdmin, async (_req, res, next) => {
        try {
            const result = await services.metricsAlertMonitorService?.runCheck?.({ manual: true }) || {
                ok: false,
                reason: 'metrics_alert_monitor_unavailable'
            };
            res.json(result);
        } catch (error) {
            next(error);
        }
    });

    router.post('/ops/metrics-alerts/test-email', requireAuth, requirePlatformAdmin, async (_req, res, next) => {
        try {
            const result = await services.metricsAlertMonitorService?.sendTestAlert?.() || {
                ok: false,
                reason: 'metrics_alert_monitor_unavailable'
            };
            res.json(result);
        } catch (error) {
            next(error);
        }
    });

    return router;
}

module.exports = { createAdminRoutes };
