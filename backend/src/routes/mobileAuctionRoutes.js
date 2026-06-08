const express = require('express');
const { requireAuth } = require('../middleware/auth');

function createMobileAuctionRoutes({ mobileAuctionService }) {
    const router = express.Router();

    router.get('/shop/detail', requireAuth, async (req, res, next) => {
        try {
            res.json(await mobileAuctionService.getShopDetail(req.query.shopId));
        } catch (error) {
            next(error);
        }
    });

    router.get('/shop/products', requireAuth, async (req, res, next) => {
        try {
            res.json(await mobileAuctionService.getShopProducts(req.query || {}));
        } catch (error) {
            next(error);
        }
    });

    router.get('/product/detail', requireAuth, async (req, res, next) => {
        try {
            res.json(await mobileAuctionService.getProductDetail(req.query.productId, req.user?.id));
        } catch (error) {
            next(error);
        }
    });

    router.get('/my-list', requireAuth, async (req, res, next) => {
        try {
            res.json(await mobileAuctionService.getMyList({
                userId: req.user.id,
                tab: req.query.tab,
                page: req.query.page,
                pageSize: req.query.pageSize
            }));
        } catch (error) {
            next(error);
        }
    });

    return router;
}

module.exports = { createMobileAuctionRoutes };
