const express = require('express');
const { login } = require('../services/authService');

function createAuthRoutes() {
    const router = express.Router();

    router.post('/login', async (req, res, next) => {
        try {
            const result = await login(req.body || {});
            res.json(result);
        } catch (error) {
            next(error);
        }
    });

    return router;
}

module.exports = { createAuthRoutes };
