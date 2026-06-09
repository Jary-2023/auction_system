const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';

const { CacheService } = require('../src/services/cacheService');
const { AuctionRealtimeStore, recommendedBidsKey } = require('../src/services/auctionRealtimeStore');
const env = require('../src/config/env');

test('recommended bids cache stores and reuses precomputed ladder', async () => {
    const cacheService = new CacheService();
    const store = new AuctionRealtimeStore(cacheService);
    const auction = {
        id: 77,
        currentPrice: 100,
        startingPrice: 100,
        ceilingPrice: 105
    };

    const first = await store.getRecommendedBids(auction);
    const second = await store.getRecommendedBids(auction);
    const cached = await cacheService.getJson(recommendedBidsKey(auction.id), null, {
        preferPrimary: true,
        useLocalCache: true
    });

    assert.deepEqual(first, [101, 102, 103, 105]);
    assert.deepEqual(second, [101, 102, 103, 105]);
    assert.deepEqual(cached, [101, 102, 103, 105]);
    assert.equal(cacheService.metrics.recommendedBidCacheMisses, 1);
    assert.equal(cacheService.metrics.recommendedBidCacheHits, 1);
});

test('recommended bids cache respects configured steps and ceiling', async () => {
    const originalSteps = env.recommendedBidSteps;
    env.recommendedBidSteps = [2, 5, 8];

    try {
        const cacheService = new CacheService();
        const store = new AuctionRealtimeStore(cacheService);
        const auction = {
            id: 78,
            currentPrice: 100,
            startingPrice: 100,
            ceilingPrice: 106
        };

        const recommended = await store.getRecommendedBids(auction);
        assert.deepEqual(recommended, [102, 105]);
    } finally {
        env.recommendedBidSteps = originalSteps;
    }
});
