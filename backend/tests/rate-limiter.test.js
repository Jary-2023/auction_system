const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';

const { CacheService } = require('../src/services/cacheService');
const { createRateLimiterMiddleware } = require('../src/middleware/rateLimiter');

function createResponse() {
    return {};
}

function runMiddleware(middleware, req) {
    return new Promise((resolve, reject) => {
        middleware(req, createResponse(), (error) => {
            if (error) {
                reject(error);
                return;
            }
            resolve();
        });
    });
}

test('rate limiter blocks repeated requests on the same business object', async () => {
    const cacheService = new CacheService();
    const middleware = createRateLimiterMiddleware(cacheService, {
        scope: 'test-order-pay',
        windowSeconds: 60,
        maxRequests: 1,
        blockSeconds: 60,
        keyBuilders: [
            (req, { ip }) => ({ dimension: 'ip', value: ip }),
            (req) => ({ dimension: 'user', value: req.user?.id }),
            (req) => ({ dimension: 'order', value: req.params?.orderId }),
            (req) => ({ dimension: 'payment-token', value: req.body?.paymentToken }),
        ],
    });

    const request = {
        ip: '10.0.0.8',
        headers: {},
        user: { id: 7 },
        params: { orderId: '88' },
        body: { paymentToken: 'token-88' },
    };

    await runMiddleware(middleware, request);

    await assert.rejects(
        runMiddleware(middleware, request),
        (error) => error?.status === 429 && ['RATE_LIMITED', 'RATE_LIMIT_BLOCKED'].includes(error?.code),
    );
});

test('rate limiter allows different business objects for the same user and ip', async () => {
    const cacheService = new CacheService();
    const middleware = createRateLimiterMiddleware(cacheService, {
        scope: 'test-bid',
        windowSeconds: 60,
        maxRequests: 1,
        blockSeconds: 60,
        keyBuilders: [
            (req, { ip }) => ({ dimension: 'ip', value: `${ip}:${req.params?.auctionId}` }),
            (req) => ({ dimension: 'user', value: `${req.user?.id}:${req.params?.auctionId}` }),
            (req) => ({ dimension: 'auction', value: req.params?.auctionId }),
        ],
    });

    await runMiddleware(middleware, {
        ip: '10.0.0.9',
        headers: {},
        user: { id: 9 },
        params: { auctionId: '101' },
        body: {},
    });

    await runMiddleware(middleware, {
        ip: '10.0.0.9',
        headers: {},
        user: { id: 9 },
        params: { auctionId: '102' },
        body: {},
    });
});
