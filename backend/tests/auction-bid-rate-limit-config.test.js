const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';

const env = require('../src/config/env');
const { buildBidRateLimitKeyBuilders } = require('../src/routes/auctionRoutes');
const { CacheService } = require('../src/services/cacheService');
const { createRateLimiterMiddleware } = require('../src/middleware/rateLimiter');

function runMiddleware(middleware, req) {
    return new Promise((resolve, reject) => {
        middleware(req, {}, (error) => {
            if (error) {
                reject(error);
                return;
            }
            resolve();
        });
    });
}

test('bid rate limit key builders default to ip and user only', () => {
    env.bidRateLimitByIp = true;
    env.bidRateLimitByUser = true;

    const keyBuilders = buildBidRateLimitKeyBuilders();
    const request = {
        ip: '10.0.0.1',
        headers: {},
        user: { id: 7 },
        params: { auctionId: '88' },
        body: { idempotencyKey: 'token-1' }
    };

    const keys = keyBuilders.map((builder) => builder(request, { ip: request.ip }));

    assert.deepEqual(keys, [
        { dimension: 'ip', value: '10.0.0.1' },
        { dimension: 'user', value: 7 }
    ]);
});

test('bid rate limit key builders can be disabled for throughput testing', () => {
    env.bidRateLimitByIp = false;
    env.bidRateLimitByUser = false;

    const keyBuilders = buildBidRateLimitKeyBuilders();
    assert.equal(keyBuilders.length, 0);

    env.bidRateLimitByIp = true;
    env.bidRateLimitByUser = true;
});

test('ip and user dimensions still enforce rate limits when enabled', async () => {
    env.bidRateLimitByIp = true;
    env.bidRateLimitByUser = true;

    const cacheService = new CacheService();
    const middleware = createRateLimiterMiddleware(cacheService, {
        scope: 'test-bid-business',
        windowSeconds: 60,
        maxRequests: 1,
        blockSeconds: 60,
        keyBuilders: buildBidRateLimitKeyBuilders()
    });

    const request = {
        ip: '10.0.0.2',
        headers: {},
        user: { id: 9 },
        params: { auctionId: '101' },
        body: { idempotencyKey: 'token-101' }
    };

    await runMiddleware(middleware, request);
    await assert.rejects(
        runMiddleware(middleware, request),
        (error) => error?.status === 429 && ['RATE_LIMITED', 'RATE_LIMIT_BLOCKED'].includes(error?.code)
    );
});

