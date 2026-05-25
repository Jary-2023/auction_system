const test = require('node:test');
const assert = require('node:assert/strict');

function buildSummary(before, after) {
    const beforeMetrics = before.metrics || {};
    const afterMetrics = after.metrics || {};

    const bidRequests = Number(afterMetrics.bidRequests || 0) - Number(beforeMetrics.bidRequests || 0);
    const localCacheHits = Number(afterMetrics.localCacheHits || 0) - Number(beforeMetrics.localCacheHits || 0);
    const localCacheMisses = Number(afterMetrics.localCacheMisses || 0) - Number(beforeMetrics.localCacheMisses || 0);
    const redisReads = Number(afterMetrics.redisReads || 0) - Number(beforeMetrics.redisReads || 0);
    const totalLocalCacheLookups = localCacheHits + localCacheMisses;

    return {
        localCacheHitRate: totalLocalCacheLookups > 0
            ? Number(((localCacheHits / totalLocalCacheLookups) * 100).toFixed(2))
            : 0,
        avgRedisReadsPerRequest: bidRequests > 0
            ? Number((redisReads / bidRequests).toFixed(2))
            : 0,
        hasObviousL1Benefit: localCacheHits > redisReads && totalLocalCacheLookups > 0
    };
}

test('calculates local cache hit rate correctly', () => {
    const result = buildSummary(
        { metrics: { localCacheHits: 10, localCacheMisses: 5, bidRequests: 10, redisReads: 20 } },
        { metrics: { localCacheHits: 70, localCacheMisses: 30, bidRequests: 110, redisReads: 50 } }
    );

    assert.equal(result.localCacheHitRate, 70.59);
    assert.equal(result.avgRedisReadsPerRequest, 0.3);
    assert.equal(result.hasObviousL1Benefit, true);
});

test('handles zero requests safely', () => {
    const result = buildSummary(
        { metrics: {} },
        { metrics: {} }
    );

    assert.equal(result.localCacheHitRate, 0);
    assert.equal(result.avgRedisReadsPerRequest, 0);
    assert.equal(result.hasObviousL1Benefit, false);
});
