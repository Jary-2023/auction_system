const express = require('express');
const { HttpError } = require('./utils/httpError');
const { createAuthRoutes } = require('./routes/authRoutes');
const { createAuctionRoutes } = require('./routes/auctionRoutes');
const { createOrderRoutes } = require('./routes/orderRoutes');

function createApp(services) {
    const app = express();
    app.use((req, res, next) => {
        res.header('Access-Control-Allow-Origin', '*');
        res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
        res.header('Access-Control-Allow-Methods', 'GET,POST,PATCH,OPTIONS');
        if (req.method === 'OPTIONS') {
            res.sendStatus(204);
            return;
        }
        next();
    });
    app.use(express.json());

    app.get('/api/health', (_req, res) => {
        res.json({
            ok: true,
            metrics: services.cacheService.metrics
        });
    });

    app.use('/api/auth', createAuthRoutes());
    app.use('/api/auctions', createAuctionRoutes(services));
    app.use('/api/orders', createOrderRoutes(services));

    app.use((req, _res, next) => {
        next(new HttpError(404, `route not found: ${req.method} ${req.path}`, 'ROUTE_NOT_FOUND'));
    });

    app.use((error, _req, res, _next) => {
        const status = error.status || 500;
        res.status(status).json({
            error: {
                code: error.code || 'INTERNAL_ERROR',
                message: error.message || 'Internal server error'
            }
        });
    });

    return app;
}

module.exports = { createApp };
