const test = require('node:test');
const assert = require('node:assert/strict');
const { AlertService } = require('../src/services/alertService');

function createCacheServiceDouble() {
    const counters = new Map();
    return {
        async incrementCounter(key) {
            const next = Number(counters.get(key) || 0) + 1;
            counters.set(key, next);
            return next;
        }
    };
}

test('alert service throttles repeated alerts in the same cooldown window', async () => {
    const requests = [];
    const service = new AlertService(createCacheServiceDouble(), {
        fetchImpl: async (url, init) => {
            requests.push({ url, init });
            return { ok: true, status: 200 };
        }
    });

    const first = await service.trigger({
        scope: 'auction_sync',
        type: 'version_gap',
        resourceId: 9,
        title: 'first'
    });
    const second = await service.trigger({
        scope: 'auction_sync',
        type: 'version_gap',
        resourceId: 9,
        title: 'second'
    });

    assert.equal(first.throttled, false);
    assert.equal(second.throttled, true);
    assert.equal(requests.length <= 1, true);
});
