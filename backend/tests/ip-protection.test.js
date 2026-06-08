const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
process.env.IP_PROTECTION_TRUST_LOCALHOST = 'true';

const { createIpProtectionMiddleware } = require('../src/middleware/ipProtection');

function createCacheDouble() {
    const jsonMap = new Map();
    const counters = new Map();

    return {
        async getJson(key) {
            return jsonMap.get(key) || null;
        },
        async setJson(key, value) {
            jsonMap.set(key, value);
        },
        async incrementCounter(key) {
            const next = Number(counters.get(key) || 0) + 1;
            counters.set(key, next);
            return next;
        }
    };
}

function createReq(ip = '127.0.0.1') {
    return {
        ip,
        socket: {
            remoteAddress: ip
        },
        headers: {}
    };
}

test('ip protection trusts localhost when configured', async () => {
    const middleware = createIpProtectionMiddleware(createCacheDouble(), {
        scope: 'test',
        windowSeconds: 60,
        maxRequests: 1,
        blockSeconds: 60
    });

    let called = false;
    await middleware(createReq('127.0.0.1'), {}, (error) => {
        assert.equal(error, undefined);
        called = true;
    });

    assert.equal(called, true);
});

test('ip protection blocks abusive remote ip after threshold', async () => {
    const cache = createCacheDouble();
    const middleware = createIpProtectionMiddleware(cache, {
        scope: 'test',
        windowSeconds: 60,
        maxRequests: 2,
        blockSeconds: 60
    });

    const ip = '10.0.0.8';

    await middleware(createReq(ip), {}, (error) => {
        assert.equal(error, undefined);
    });

    await middleware(createReq(ip), {}, (error) => {
        assert.equal(error, undefined);
    });

    await middleware(createReq(ip), {}, (error) => {
        assert.equal(error.code, 'IP_RATE_LIMITED');
    });
});
