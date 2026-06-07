const test = require('node:test');
const assert = require('node:assert/strict');
const { RealtimeSyncService } = require('../src/services/realtimeSyncService');

function createCacheServiceDouble() {
    const memory = new Map();
    return {
        async getJson(key, fallback) {
            return memory.has(key) ? memory.get(key) : fallback;
        },
        async setJson(key, value) {
            memory.set(key, value);
        }
    };
}

function createRealtimeStoreDouble() {
    return {
        async getAuctionState(auction) {
            return {
                currentPrice: auction.currentPrice,
                highestBidderId: auction.highestBidderId,
                ranking: auction.ranking || []
            };
        }
    };
}

test('builds snapshot with version and countdown', async () => {
    const syncService = new RealtimeSyncService(createRealtimeStoreDouble(), createCacheServiceDouble());
    const snapshot = await syncService.buildSnapshot({
        id: 1,
        title: 'A',
        status: 'ACTIVE',
        currentPrice: 100,
        highestBidderId: 2,
        endTime: new Date(Date.now() + 60_000).toISOString(),
        startTime: new Date().toISOString(),
        resultMessage: '',
        incrementAmount: 10,
        ceilingPrice: 1000,
        startingPrice: 0,
        item: { name: 'x' },
        ranking: []
    });

    assert.equal(snapshot.type, 'snapshot');
    assert.equal(snapshot.auctionId, '1');
    assert.equal(snapshot.version, 0);
    assert.equal(typeof snapshot.countdown.remainingMs, 'number');
});

test('bumpVersion increments monotonically', async () => {
    const syncService = new RealtimeSyncService(createRealtimeStoreDouble(), createCacheServiceDouble());
    const first = await syncService.bumpVersion(2);
    const second = await syncService.bumpVersion(2);

    assert.equal(first.version, 1);
    assert.equal(second.version, 2);
});

test('buildResyncSnapshot records resync metadata and returns reconnect snapshot', async () => {
    const syncService = new RealtimeSyncService(createRealtimeStoreDouble(), createCacheServiceDouble());
    const snapshot = await syncService.buildResyncSnapshot({
        id: 9,
        title: 'R',
        status: 'ACTIVE',
        currentPrice: 180,
        highestBidderId: 7,
        endTime: new Date(Date.now() + 60_000).toISOString(),
        startTime: new Date().toISOString(),
        resultMessage: '',
        incrementAmount: 10,
        ceilingPrice: 1000,
        startingPrice: 100,
        item: { name: 'x' },
        ranking: []
    });

    const counters = syncService.getEventCounters();
    assert.equal(snapshot.type, 'snapshot');
    assert.equal(counters.resyncRequestCount, 1);
    assert.equal(counters.resyncSuccessCount, 1);
    assert.equal(counters.reconnectSnapshotCount, 1);
});
