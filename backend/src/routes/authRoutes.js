const express = require('express');
const { requireAuth, requirePlatformAdmin } = require('../middleware/auth');
const { createFailoverGuard } = require('../middleware/failoverGuard');
const { createRateLimiterMiddleware } = require('../middleware/rateLimiter');
const { login, register } = require('../services/authService');
const {
    getAccountProfile,
    listDepositLedger,
    topUpBidDeposit,
    submitSellerApplication,
    paySellerDeposit,
    updateUserProfile,
    updateMerchantProfile,
    listSellerApplications
} = require('../services/accountService');
const { getSellerRuleCatalog, listAvailableItemCategories, buildApplicationQuote } = require('../services/sellerRuleService');

function createAuthRoutes({ paymentIdempotencyService, cacheService }) {
    const router = express.Router();
    const paymentFailoverGuard = createFailoverGuard({
        scope: 'payment_write',
        message: 'payment operation is temporarily unavailable during database switch, please retry shortly'
    });
    const paymentLimiter = createRateLimiterMiddleware(cacheService, {
        scope: 'payment-entry',
        windowSeconds: 60,
        maxRequests: 180,
        blockSeconds: 60,
        message: 'payment requests are too frequent, please retry later',
        keyBuilders: [
            (req, { ip }) => ({ dimension: 'ip', value: ip }),
            (req) => ({ dimension: 'user', value: req.user?.id }),
            (req) => ({ dimension: 'payment-token', value: req.body?.paymentToken }),
            (req) => ({ dimension: 'business-type', value: req.body?.businessType }),
            (req) => ({ dimension: 'business-key', value: req.body?.businessKey || req.body?.amount })
        ]
    });

    router.post('/register', async (req, res, next) => {
        try {
            const result = await register(req.body || {});
            res.status(201).json(result);
        } catch (error) {
            next(error);
        }
    });

    router.post('/login', async (req, res, next) => {
        try {
            const result = await login(req.body || {});
            res.json(result);
        } catch (error) {
            next(error);
        }
    });

    router.get('/me', requireAuth, async (req, res, next) => {
        try {
            res.json(await getAccountProfile(req.user.id));
        } catch (error) {
            next(error);
        }
    });

    router.post('/payment-token', requireAuth, paymentFailoverGuard, paymentLimiter, async (req, res, next) => {
        try {
            res.status(201).json(await paymentIdempotencyService.issueToken({
                businessType: req.body?.businessType,
                businessKey: req.body?.businessKey,
                userId: req.user.id,
                amount: req.body?.amount,
                requestPayload: req.body || {}
            }));
        } catch (error) {
            next(error);
        }
    });

    router.post('/bid-deposit', requireAuth, paymentFailoverGuard, paymentLimiter, async (req, res, next) => {
        try {
            res.json(await topUpBidDeposit(req.user.id, req.body?.amount, req.body?.paymentToken, paymentIdempotencyService));
        } catch (error) {
            next(error);
        }
    });

    router.post('/seller-application', requireAuth, async (req, res, next) => {
        try {
            res.json(await submitSellerApplication(req.user.id, req.body || {}));
        } catch (error) {
            next(error);
        }
    });

    router.post('/seller-deposit', requireAuth, paymentFailoverGuard, paymentLimiter, async (req, res, next) => {
        try {
            res.json(await paySellerDeposit(req.user.id, req.body?.amount, req.body?.paymentToken, paymentIdempotencyService));
        } catch (error) {
            next(error);
        }
    });

    router.get('/deposit-ledger', requireAuth, async (req, res, next) => {
        try {
            res.json(await listDepositLedger(req.user.id, req.query.scope || 'all'));
        } catch (error) {
            next(error);
        }
    });

    router.patch('/profile', requireAuth, async (req, res, next) => {
        try {
            res.json(await updateUserProfile(req.user.id, req.body || {}));
        } catch (error) {
            next(error);
        }
    });

    router.patch('/merchant-profile', requireAuth, async (req, res, next) => {
        try {
            res.json(await updateMerchantProfile(req.user.id, req.body || {}));
        } catch (error) {
            next(error);
        }
    });

    router.get('/seller-rules', requireAuth, async (_req, res, next) => {
        try {
            res.json(getSellerRuleCatalog());
        } catch (error) {
            next(error);
        }
    });

    router.get('/item-categories', requireAuth, async (_req, res, next) => {
        try {
            res.json(listAvailableItemCategories());
        } catch (error) {
            next(error);
        }
    });

    router.post('/seller-rules/quote', requireAuth, async (req, res, next) => {
        try {
            res.json(buildApplicationQuote(req.body || {}));
        } catch (error) {
            next(error);
        }
    });

    router.get('/seller-applications', requireAuth, requirePlatformAdmin, async (_req, res, next) => {
        try {
            res.json(await listSellerApplications());
        } catch (error) {
            next(error);
        }
    });

    return router;
}

module.exports = { createAuthRoutes };
