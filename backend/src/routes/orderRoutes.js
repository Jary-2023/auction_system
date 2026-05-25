const express = require('express');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { Order } = require('../models');
const { payOrder, updateOrderFulfillment } = require('../services/orderService');
const { HttpError } = require('../utils/httpError');

function createOrderRoutes({ auctionService }) {
    const router = express.Router();

    router.get('/', requireAuth, requireAdmin, async (_req, res, next) => {
        try {
            res.json(await auctionService.listOrders());
        } catch (error) {
            next(error);
        }
    });

    router.get('/:orderId', requireAuth, async (req, res, next) => {
        try {
            const order = await Order.findByPk(req.params.orderId);
            if (!order) {
                throw new HttpError(404, 'order not found', 'ORDER_NOT_FOUND');
            }
            res.json(order);
        } catch (error) {
            next(error);
        }
    });

    router.post('/:orderId/pay', requireAuth, async (req, res, next) => {
        try {
            res.json(await payOrder(req.params.orderId));
        } catch (error) {
            next(error);
        }
    });

    router.patch('/:orderId/fulfillment', requireAuth, requireAdmin, async (req, res, next) => {
        try {
            res.json(await updateOrderFulfillment(req.params.orderId, req.body || {}));
        } catch (error) {
            next(error);
        }
    });

    return router;
}

module.exports = { createOrderRoutes };
