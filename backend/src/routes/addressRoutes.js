const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { listAddresses, createAddress } = require('../services/addressService');

function createAddressRoutes() {
    const router = express.Router();

    router.get('/', requireAuth, async (req, res, next) => {
        try {
            res.json(await listAddresses(req.user.id));
        } catch (error) {
            next(error);
        }
    });

    router.post('/', requireAuth, async (req, res, next) => {
        try {
            res.status(201).json(await createAddress(req.user.id, req.body || {}));
        } catch (error) {
            next(error);
        }
    });

    return router;
}

module.exports = { createAddressRoutes };
