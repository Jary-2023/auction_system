const express = require('express');
const { requireAuth, requireMerchantAdmin } = require('../middleware/auth');

function createDesktopRoutes({ desktopQueryService, desktopUserInsightsService, desktopAnalyticsDetailService, financeWorkflowService }) {
    const router = express.Router();

    router.get('/dashboard', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await desktopQueryService.getDashboard(req.user));
        } catch (error) {
            next(error);
        }
    });

    router.get('/live', requireAuth, async (req, res, next) => {
        try {
            res.json(await desktopQueryService.listLiveRooms(req.user));
        } catch (error) {
            next(error);
        }
    });

    router.get('/lots', requireAuth, async (req, res, next) => {
        try {
            res.json(await desktopQueryService.listLots({
                category: req.query.category,
                keyword: req.query.keyword,
                status: req.query.status,
                sellerOnly: req.query.sellerOnly === 'true'
            }, req.user));
        } catch (error) {
            next(error);
        }
    });

    router.get('/lots/:auctionId', requireAuth, async (req, res, next) => {
        try {
            res.json(await desktopQueryService.getLotDetail(req.params.auctionId, req.user));
        } catch (error) {
            next(error);
        }
    });

    router.get('/orders', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await desktopQueryService.listOrders(req.user));
        } catch (error) {
            next(error);
        }
    });

    router.get('/analytics', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await desktopQueryService.getAnalytics(req.user));
        } catch (error) {
            next(error);
        }
    });

    router.get('/analytics/detail', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await desktopAnalyticsDetailService.getDetail(req.user));
        } catch (error) {
            next(error);
        }
    });

    router.get('/analytics/compare', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await desktopAnalyticsDetailService.getCompare(req.user));
        } catch (error) {
            next(error);
        }
    });

    router.get('/users', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await desktopQueryService.listUsers(req.user));
        } catch (error) {
            next(error);
        }
    });

    router.get('/users/:userId', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await desktopUserInsightsService.getUserDetail(req.params.userId, req.user));
        } catch (error) {
            next(error);
        }
    });

    router.patch('/users/:userId/tags', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await desktopUserInsightsService.updateUserTags(req.params.userId, req.body?.tags, req.user));
        } catch (error) {
            next(error);
        }
    });

    router.patch('/users/:userId/note', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await desktopUserInsightsService.updateUserNote(req.params.userId, req.body?.note, req.user));
        } catch (error) {
            next(error);
        }
    });

    router.post('/users/:userId/vip', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await desktopUserInsightsService.setUserVip(req.params.userId, req.user));
        } catch (error) {
            next(error);
        }
    });

    router.post('/users/:userId/blacklist', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await desktopUserInsightsService.setUserBlacklist(req.params.userId, req.user));
        } catch (error) {
            next(error);
        }
    });

    router.get('/finance/summary', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await desktopQueryService.getFinanceSummary(req.user));
        } catch (error) {
            next(error);
        }
    });

    router.get('/finance/records', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await desktopQueryService.listFinanceRecords(req.user));
        } catch (error) {
            next(error);
        }
    });

    router.get('/finance/settlements', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await financeWorkflowService.listSettlementStatements(req.user));
        } catch (error) {
            next(error);
        }
    });

    router.get('/finance/withdraw-requests', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await financeWorkflowService.listWithdrawRequests(req.user));
        } catch (error) {
            next(error);
        }
    });

    router.post('/finance/withdraw-requests', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.status(201).json(await financeWorkflowService.createWithdrawRequest(req.user, req.body || {}));
        } catch (error) {
            next(error);
        }
    });

    router.get('/search', requireAuth, async (req, res, next) => {
        try {
            res.json(await desktopQueryService.search(req.query.keyword || '', req.user));
        } catch (error) {
            next(error);
        }
    });

    router.get('/rankings', requireAuth, async (req, res, next) => {
        try {
            res.json(await desktopQueryService.getRankings(req.user));
        } catch (error) {
            next(error);
        }
    });

    return router;
}

module.exports = { createDesktopRoutes };
