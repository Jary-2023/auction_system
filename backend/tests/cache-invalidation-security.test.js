const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';

const { sequelize, CacheInvalidationEvent } = require('../src/models');
const { CacheConsistencyService } = require('../src/services/cacheConsistencyService');
const { CacheInvalidationOutboxService } = require('../src/services/cacheInvalidationOutboxService');

function createCacheDouble() {
    const deletedKeys = [];
    const savedJson = [];
    let clearCalls = 0;
    return {
        async deleteKeys(keys) {
            deletedKeys.push([...keys]);
        },
        async setJson(key, value) {
            savedJson.push({ key, value });
        },
        async appendJsonItem() {
            return null;
        },
        async getJsonList() {
            return [];
        },
        async deleteKey() {
            return null;
        },
        clearLocalCache() {
            clearCalls += 1;
        },
        deletedKeys,
        savedJson,
        get clearCalls() {
            return clearCalls;
        }
    };
}

test.after(async () => {
    await sequelize.close();
});

test('outbox consumer does not recursively enqueue cache invalidation events', { concurrency: false }, async () => {
    await sequelize.sync({ force: true });

    const cache = createCacheDouble();
    const consistencyService = new CacheConsistencyService(cache);
    const outboxService = new CacheInvalidationOutboxService(consistencyService);
    consistencyService.outboxService = outboxService;

    await outboxService.enqueue({
        eventType: 'auction.invalidate',
        aggregateType: 'auction',
        aggregateId: '123',
        payload: {
            auctionId: 123,
            liveRoomId: 'room-123'
        }
    });

    await outboxService.processPending();

    const events = await CacheInvalidationEvent.findAll({
        order: [['id', 'ASC']]
    });

    assert.equal(events.length, 1);
    assert.equal(events[0].status, 'DONE');
    assert.equal(cache.deletedKeys.length > 0, true);
});

test('invalidateAuction skipOutbox only deletes cache without writing new event', { concurrency: false }, async () => {
    await sequelize.sync({ force: true });

    const cache = createCacheDouble();
    const consistencyService = new CacheConsistencyService(cache, {
        async enqueue() {
            throw new Error('enqueue should not be called when skipOutbox is true');
        }
    });

    await consistencyService.invalidateAuction(456, 'room-456', {
        skipOutbox: true
    });

    const events = await CacheInvalidationEvent.findAll();
    assert.equal(events.length, 0);
    assert.equal(cache.deletedKeys.length, 1);
    assert.equal(cache.deletedKeys[0].includes('cache:auction:456:detail'), true);
});

test('handleDatabaseFailoverRecovery clears local cache and invalidates hotspot keys', async () => {
    const cache = createCacheDouble();
    const consistencyService = new CacheConsistencyService(cache);

    await consistencyService.handleDatabaseFailoverRecovery({
        auctionIds: [101],
        liveRoomIds: ['room-101'],
        reason: 'db_failover_recovery'
    });

    assert.equal(cache.clearCalls, 1);
    assert.equal(cache.deletedKeys.length >= 1, true);
    assert.equal(cache.deletedKeys[0].includes('cache:auction:101:detail'), true);
    assert.equal(cache.deletedKeys[0].includes('cache:auction:101:ranking'), true);
    assert.equal(cache.deletedKeys[0].includes('cache:live-room:room-101:detail'), true);
    assert.equal(cache.savedJson[0].key, 'cache:failover:recovery:last');
});
