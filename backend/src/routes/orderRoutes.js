const express = require('express');
const { requireAuth, requireMerchantAdmin } = require('../middleware/auth');
const { createFailoverGuard } = require('../middleware/failoverGuard');
const { createRateLimiterMiddleware } = require('../middleware/rateLimiter');
const { listBuyerOrders, payOrder, updateOrderFulfillment, createAfterSale, reviewAfterSale, getOrderOrThrow } = require('../services/orderService');
const { HttpError } = require('../utils/httpError');

function createOrderRoutes({ auctionService, paymentIdempotencyService, cacheService, paymentPostActionQueueService }) {
    const router = express.Router();
    const orderPayFailoverGuard = createFailoverGuard({
        scope: 'order_payment_write',
        message: 'order payment is temporarily unavailable during database switch, please retry shortly'
    });
    const orderPayLimiter = createRateLimiterMiddleware(cacheService, {
        scope: 'order-pay',
        windowSeconds: 60,
        maxRequests: 180,
        blockSeconds: 60,
        message: 'payment requests are too frequent, please retry later',
        keyBuilders: [
            (req, { ip }) => ({ dimension: 'ip', value: ip }),
            (req) => ({ dimension: 'user', value: req.user?.id }),
            (req) => ({ dimension: 'order', value: req.params.orderId }),
            (req) => ({ dimension: 'payment-token', value: req.body?.paymentToken })
        ]
    });

    router.get('/my', requireAuth, async (req, res, next) => {
        try {
            res.json(await listBuyerOrders(req.user));
        } catch (error) {
            next(error);
        }
    });

    router.get('/', requireAuth, requireMerchantAdmin, async (_req, res, next) => {
        try {
            res.json(await auctionService.listOrders());
        } catch (error) {
            next(error);
        }
    });

    router.get('/:orderId', requireAuth, async (req, res, next) => {
        try {
            const order = await getOrderOrThrow(req.params.orderId);
            if (req.user.role !== 'platform_admin' && req.user.role !== 'merchant_admin' && Number(order.buyerId) !== Number(req.user.id)) {
                throw new HttpError(403, 'order access forbidden', 'ORDER_ACCESS_FORBIDDEN');
            }
            res.json(order);
        } catch (error) {
            next(error);
        }
    });

    router.post('/:orderId/pay', requireAuth, orderPayFailoverGuard, orderPayLimiter, async (req, res, next) => {
        try {
            res.json(await payOrder(
                req.params.orderId,
                req.user,
                req.body?.paymentToken,
                paymentIdempotencyService,
                paymentPostActionQueueService
            ));
        } catch (error) {
            next(error);
        }
    });

    router.patch('/:orderId/fulfillment', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await updateOrderFulfillment(req.params.orderId, req.body || {}, req.user));
        } catch (error) {
            next(error);
        }
    });

    router.post('/:orderId/after-sale', requireAuth, async (req, res, next) => {
        try {
            res.status(201).json(await createAfterSale(req.params.orderId, req.user, req.body || {}));
        } catch (error) {
            next(error);
        }
    });

    router.post('/:orderId/after-sale/:requestId/review', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            res.json(await reviewAfterSale(req.params.orderId, req.params.requestId, req.user, req.body || {}));
        } catch (error) {
            next(error);
        }
    });

    return router;
}

module.exports = { createOrderRoutes };
