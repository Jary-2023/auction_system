const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';

const { sequelize, User, LiveRoom, AuctionItem } = require('../src/models');
const { AuctionService } = require('../src/services/auctionService');
const { AuctionRealtimeStore } = require('../src/services/auctionRealtimeStore');
const { RealtimeSyncService } = require('../src/services/realtimeSyncService');
const { USER_ROLES } = require('../src/constants');

function createMemoryCache() {
    const jsonStore = new Map();
    const setStore = new Map();

    return {
        redisEnabled: false,
        metrics: {
            idempotencyHits: 0
        },
        async getJson(key, fallback) {
            return jsonStore.has(key) ? jsonStore.get(key) : fallback;
        },
        async setJson(key, value) {
            jsonStore.set(key, value);
        },
        async getSetMembership(key, value) {
            return setStore.get(key)?.has(value) || false;
        },
        async addSetValue(key, value) {
            if (!setStore.has(key)) {
                setStore.set(key, new Set());
            }
            setStore.get(key).add(value);
        },
        async withLock(_key, handler) {
            return handler();
        },
        async appendJsonItem(key, payload) {
            const current = jsonStore.get(key) || [];
            jsonStore.set(key, [...current, payload]);
        },
        async getJsonList(key) {
            return jsonStore.get(key) || [];
        },
        async deleteKey(key) {
            jsonStore.delete(key);
        }
    };
}

test.after(async () => {
    await sequelize.close();
});

test('createAuctionsBatch supports itemConfigs without itemIds', { concurrency: false }, async () => {
    await sequelize.sync({ force: true });

    const seller = await User.create({
        username: `batch_cfg_${Date.now()}`,
        displayName: 'Batch Config Merchant',
        role: USER_ROLES.MERCHANT_ADMIN,
        sellerDepositPaid: true,
        sellerDepositAmount: 50000,
    });

    await LiveRoom.create({
        sellerId: seller.id,
        roomKey: 'batch-room-1',
        title: 'Batch Room',
    });

    const item = await AuctionItem.create({
        sellerId: seller.id,
        name: 'Batch Item',
        category: 'Craft',
        imageUrl: '',
        imageUrls: [],
        description: 'test',
    });

    const cache = createMemoryCache();
    const realtimeStore = new AuctionRealtimeStore(cache);
    const syncService = new RealtimeSyncService(realtimeStore, cache);
    const service = new AuctionService(realtimeStore, syncService);

    const auctions = await service.createAuctionsBatch({
        liveRoomId: 'batch-room-1',
        itemConfigs: [{
            itemId: String(item.id),
            title: 'Batch Auction',
            startingPrice: 1000,
            incrementAmount: 100,
            ceilingPrice: 3000,
            startTime: new Date(Date.now() + 60_000).toISOString(),
            endTime: new Date(Date.now() + 120_000).toISOString(),
            status: 'scheduled',
            lotOrder: 1,
        }],
    }, seller);

    assert.equal(auctions.length, 1);
    assert.equal(auctions[0].itemId, item.id);
    assert.equal(auctions[0].status, 'SCHEDULED');
    service.shutdown();
});
