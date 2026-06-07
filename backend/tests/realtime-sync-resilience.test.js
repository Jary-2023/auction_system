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

function buildAuction(overrides = {}) {
    return {
        id: 11,
        title: 'Lot 11',
        status: 'ACTIVE',
        currentPrice: 180,
        highestBidderId: 9,
        endTime: new Date(Date.now() + 60_000).toISOString(),
        startTime: new Date().toISOString(),
        resultMessage: '',
        incrementAmount: 20,
        ceilingPrice: 1000,
        startingPrice: 100,
        item: { name: 'Lot 11 item' },
        ranking: [],
        ...overrides
    };
}

test('markSnapshot records reconnect snapshot metrics separately', async () => {
    const syncService = new RealtimeSyncService(createRealtimeStoreDouble(), createCacheServiceDouble());

    await syncService.buildSnapshot(buildAuction(), { reconnect: true });

    const counters = syncService.getEventCounters();
    assert.equal(counters.snapshotCount, 1);
    assert.equal(counters.reconnectSnapshotCount, 1);
});

test('window and delta builders update counters for observability', async () => {
    const syncService = new RealtimeSyncService(createRealtimeStoreDouble(), createCacheServiceDouble());

    syncService.buildPriceChanged(11, 3, 220, 4);
    syncService.buildWindowResults(11, 4, {
        accepted: { userId: 4, bidPrice: 220 },
        outbidBids: [{ userId: 7, bidPrice: 200 }]
    });
    syncService.buildResult(11, 5, {
        status: 'SOLD',
        currentPrice: 220
    });

    const counters = syncService.getEventCounters();
    assert.equal(counters.deltaEventCount, 3);
    assert.equal(counters.windowSettlementCount, 1);
});

test('out-of-order drops are counted for later alerting', async () => {
    const syncService = new RealtimeSyncService(createRealtimeStoreDouble(), createCacheServiceDouble());

    syncService.countOutOfOrderDrop();
    syncService.countOutOfOrderDrop();

    const counters = syncService.getEventCounters();
    assert.equal(counters.outOfOrderDrops, 2);
});

test('reportVersionGap increments version gap count and alert count when alert is delivered', async () => {
    const deliveredAlerts = [];
    const alertService = {
        async trigger(payload) {
            deliveredAlerts.push(payload);
            return {
                delivered: true,
                throttled: false
            };
        }
    };
    const syncService = new RealtimeSyncService(createRealtimeStoreDouble(), createCacheServiceDouble(), alertService);

    await syncService.reportVersionGap(11, {
        expectedVersion: 8,
        receivedVersion: 10,
        socketId: 'socket-1',
        userId: 77
    });

    const counters = syncService.getEventCounters();
    assert.equal(counters.versionGapCount, 1);
    assert.equal(counters.alertTriggeredCount, 1);
    assert.equal(deliveredAlerts.length, 1);
});

test('buildResyncRequired includes gap and silent recovery reasons for clients', async () => {
    const syncService = new RealtimeSyncService(createRealtimeStoreDouble(), createCacheServiceDouble());

    const gapEvent = syncService.buildResyncRequired(11, 9, {
        reason: 'version_gap',
        expectedVersion: 8,
        receivedVersion: 10
    });
    const silentEvent = syncService.buildResyncRequired(11, 9, {
        reason: 'silent_timeout'
    });

    assert.equal(gapEvent.type, 'resync_required');
    assert.equal(gapEvent.reason, 'version_gap');
    assert.equal(silentEvent.reason, 'silent_timeout');

    const counters = syncService.getEventCounters();
    assert.equal(counters.versionGapCount, 1);
    assert.equal(counters.silentRecoverCount, 1);
});

test('buildSnapshot preserves explicit bid and window state for client recovery', async () => {
    const syncService = new RealtimeSyncService(createRealtimeStoreDouble(), createCacheServiceDouble());
    const snapshot = await syncService.buildSnapshot(buildAuction(), {
        myBidState: {
            bidStatus: 'PENDING',
            bidPrice: 220
        },
        windowState: {
            windowId: 1234,
            remainingMs: 80
        }
    });

    assert.deepEqual(snapshot.myBidState, {
        bidStatus: 'PENDING',
        bidPrice: 220
    });
    assert.deepEqual(snapshot.windowState, {
        windowId: 1234,
        remainingMs: 80
    });
});
