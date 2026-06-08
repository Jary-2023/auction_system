const test = require('node:test');
const assert = require('node:assert/strict');
const { CacheService } = require('../src/services/cacheService');

test('getOrLoadJson caches null results with short ttl when cacheNull is enabled', async () => {
    const cacheService = new CacheService();
    let loadCount = 0;

    const first = await cacheService.getOrLoadJson('auction:missing', async () => {
        loadCount += 1;
        return null;
    }, {
        ttlSeconds: 10,
        nullTtlSeconds: 2,
        cacheNull: true,
        jitterRatio: 0,
        staleTtlSeconds: 0
    });

    const second = await cacheService.getOrLoadJson('auction:missing', async () => {
        loadCount += 1;
        return { shouldNot: 'run' };
    }, {
        ttlSeconds: 10,
        nullTtlSeconds: 2,
        cacheNull: true,
        jitterRatio: 0,
        staleTtlSeconds: 0
    });

    assert.equal(first, null);
    assert.equal(second, null);
    assert.equal(loadCount, 1);
    assert.equal(cacheService.getMetricsSnapshot().cacheNullHits, 1);
});

test('getOrLoadJson serves stale value immediately and refreshes in background', async () => {
    const cacheService = new CacheService();
    let loadCount = 0;

    const initial = await cacheService.getOrLoadJson('auction:detail:1', async () => {
        loadCount += 1;
        return { version: 1 };
    }, {
        ttlSeconds: 0.01,
        staleTtlSeconds: 1,
        jitterRatio: 0
    });

    assert.deepEqual(initial, { version: 1 });

    await cacheService.delay(20);

    const stale = await cacheService.getOrLoadJson('auction:detail:1', async () => {
        loadCount += 1;
        return { version: 2 };
    }, {
        ttlSeconds: 1,
        staleTtlSeconds: 1,
        jitterRatio: 0
    });

    assert.deepEqual(stale, { version: 1 });
    await cacheService.delay(50);

    const fresh = await cacheService.getOrLoadJson('auction:detail:1', async () => {
        loadCount += 1;
        return { version: 3 };
    }, {
        ttlSeconds: 1,
        staleTtlSeconds: 1,
        jitterRatio: 0
    });

    assert.deepEqual(fresh, { version: 2 });
    assert.equal(loadCount, 2);
    assert.equal(cacheService.getMetricsSnapshot().cacheStaleHits, 1);
});

test('ttl jitter extends freshness window beyond the base ttl', async () => {
    const cacheService = new CacheService();

    await cacheService.getOrLoadJson('live-room:list', async () => ({ ok: true }), {
        ttlSeconds: 1,
        staleTtlSeconds: 0,
        jitterRatio: 0.5
    });

    const envelope = cacheService.getLocalEntry('live-room:list');
    const freshTtlMs = envelope.freshUntil - Date.now();

    assert.ok(freshTtlMs > 1000, `expected ttl jitter above base ttl, got ${freshTtlMs}`);
    assert.ok(freshTtlMs <= 1500, `expected ttl jitter within configured range, got ${freshTtlMs}`);
});

test('rebuild concurrency limit rejects extra rebuilds and preserves single rebuild', async () => {
    const cacheService = new CacheService();
    let resolveLoader;
    let loadCount = 0;

    const first = cacheService.getOrLoadJson('auction:hot:1', async () => {
        loadCount += 1;
        await new Promise((resolve) => {
            resolveLoader = resolve;
        });
        return { ok: 1 };
    }, {
        ttlSeconds: 1,
        staleTtlSeconds: 0,
        jitterRatio: 0,
        rebuildConcurrencyLimit: 1
    });

    const second = cacheService.getOrLoadJson('auction:hot:2', async () => {
        loadCount += 1;
        return { ok: 2 };
    }, {
        ttlSeconds: 1,
        staleTtlSeconds: 0,
        jitterRatio: 0,
        rebuildConcurrencyLimit: 1,
        rebuildRetryDelayMs: 5
    });

    await cacheService.delay(20);
    resolveLoader();

    const firstResult = await first;
    const secondResult = await second;

    assert.deepEqual(firstResult, { ok: 1 });
    assert.deepEqual(secondResult, null);
    assert.equal(loadCount, 1);
    const metrics = cacheService.getMetricsSnapshot();
    assert.equal(metrics.cacheRebuildRejected, 1);
    assert.equal(metrics.dbFallbackRejected, 1);
});

test('clearLocalCache removes local entries and records clear reason', async () => {
    const cacheService = new CacheService();
    cacheService.setLocalEntry('auction:detail:1', { ok: true }, 5000);
    cacheService.setLocalEntry('live-room:list', [{ id: 1 }], 5000);

    cacheService.clearLocalCache('db_failover_recovery');

    assert.equal(cacheService.getLocalEntry('auction:detail:1'), null);
    assert.equal(cacheService.getLocalEntry('live-room:list'), null);
    const metrics = cacheService.getMetricsSnapshot();
    assert.equal(metrics.localCacheClears, 1);
    assert.equal(metrics.lastLocalCacheClearReason, 'db_failover_recovery');
});

test('critical redis keys are automatically routed to primary reads', () => {
    const cacheService = new CacheService();

    assert.equal(cacheService.shouldPreferPrimaryForKey('auction:11:state'), true);
    assert.equal(cacheService.shouldPreferPrimaryForKey('auction:11:sync-meta'), true);
    assert.equal(cacheService.shouldPreferPrimaryForKey('auction:11:window:22:bids'), true);
    assert.equal(cacheService.shouldPreferPrimaryForKey('auction:11:idempotency'), true);
    assert.equal(cacheService.shouldPreferPrimaryForKey('paytoken:abc'), true);
    assert.equal(cacheService.shouldPreferPrimaryForKey('queue:payment:post-actions'), true);
    assert.equal(cacheService.shouldPreferPrimaryForKey('live-room:11:online'), false);
    assert.equal(cacheService.shouldPreferPrimaryForKey('auction:metrics:11:likes'), false);
});

test('resolveReadOptions enables preferPrimary for critical keys without caller opt-in', () => {
    const cacheService = new CacheService();

    const critical = cacheService.resolveReadOptions('auction:11:state', {});
    const nonCritical = cacheService.resolveReadOptions('live-room:11:online', {});
    const explicit = cacheService.resolveReadOptions('live-room:11:online', { preferPrimary: true });

    assert.equal(critical.preferPrimary, true);
    assert.equal(critical.autoPreferPrimary, true);
    assert.equal(nonCritical.preferPrimary, false);
    assert.equal(nonCritical.autoPreferPrimary, false);
    assert.equal(explicit.preferPrimary, true);
    assert.equal(explicit.autoPreferPrimary, false);
});
