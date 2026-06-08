const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';

const { sequelize, User, AuctionItem, Auction } = require('../src/models');
const { CacheService } = require('../src/services/cacheService');
const { AuctionRealtimeStore } = require('../src/services/auctionRealtimeStore');
const { RealtimeSyncService } = require('../src/services/realtimeSyncService');
const { AuctionService } = require('../src/services/auctionService');
const { LiveRoomService } = require('../src/services/liveRoomService');
const { AUCTION_STATUS, USER_ROLES } = require('../src/constants');

function createRealtimeStub() {
    return {
        updates: [],
        results: [],
        async broadcastAuctionUpdate(auction) {
            this.updates.push(String(auction.id));
        },
        async broadcastAuctionResult(auction) {
            this.results.push(String(auction.id));
        },
        async broadcastStatusChanged() {
            return null;
        }
    };
}

async function buildContext() {
    await sequelize.sync({ force: true });

    const cacheService = new CacheService();
    const realtimeStore = new AuctionRealtimeStore(cacheService);
    const syncService = new RealtimeSyncService(realtimeStore, cacheService);
    const auctionService = new AuctionService(realtimeStore, syncService);
    const liveRoomService = new LiveRoomService();
    const realtime = createRealtimeStub();
    auctionService.setRealtime(realtime);

    const seller = await User.create({
        username: `merchant_${Date.now()}_${Math.random()}`,
        displayName: 'Merchant',
        role: USER_ROLES.MERCHANT_ADMIN,
        sellerDepositPaid: true,
        sellerDepositAmount: 50000
    });

    return {
        cacheService,
        realtimeStore,
        syncService,
        auctionService,
        liveRoomService,
        realtime,
        seller
    };
}

test.after(async () => {
    await sequelize.close();
});

test('merchant can create live room for booking workflow', { concurrency: false }, async () => {
    const context = await buildContext();

    const room = await context.liveRoomService.createLiveRoom({
        title: 'Night Auction Room',
        description: 'Room for booking',
        scheduledStartTime: new Date(Date.now() + 60_000).toISOString(),
        scheduledEndTime: new Date(Date.now() + 120 * 60_000).toISOString(),
        autoStartNextLotEnabled: true,
        autoStartNextLotDelaySeconds: 8
    }, context.seller);

    assert.equal(room.title, 'Night Auction Room');
    assert.equal(room.status, 'UPCOMING');
    assert.equal(room.autoStartNextLotEnabled, true);
    assert.ok(room.liveRoomId);

    context.auctionService.shutdown();
    await context.cacheService.disconnect();
});

test('merchant can record item without assigning live room', { concurrency: false }, async () => {
    const context = await buildContext();

    const item = await AuctionItem.create({
        sellerId: context.seller.id,
        name: 'Standalone Item',
        category: 'collectibles',
        imageUrl: '',
        imageUrls: [],
        source: 'private collection',
        era: 'modern',
        specification: '10x10',
        inventory: 1,
        reviewStatus: 'draft',
        description: 'item only'
    });

    const auctions = await Auction.count({ where: { itemId: item.id } });

    assert.equal(item.name, 'Standalone Item');
    assert.equal(auctions, 0);

    context.auctionService.shutdown();
    await context.cacheService.disconnect();
});

test('merchant can create scheduled auction and update rules before start', { concurrency: false }, async () => {
    const context = await buildContext();

    const room = await context.liveRoomService.createLiveRoom({
        title: 'Rule Room'
    }, context.seller);

    const item = await AuctionItem.create({
        sellerId: context.seller.id,
        name: 'Rule Item',
        category: 'jade',
        imageUrl: '',
        imageUrls: [],
        source: '',
        era: '',
        specification: '',
        inventory: 1,
        reviewStatus: 'draft',
        description: 'rule item'
    });

    const created = await context.auctionService.createAuction({
        liveRoomId: room.liveRoomId,
        itemId: item.id,
        title: 'Rule Auction',
        startingPrice: 1000,
        incrementAmount: 100,
        ceilingPrice: 5000,
        startTime: new Date(Date.now() + 60_000).toISOString(),
        endTime: new Date(Date.now() + 30 * 60_000).toISOString(),
        extensionSeconds: 12,
        extensionTriggerSeconds: 18,
        status: AUCTION_STATUS.SCHEDULED,
        lotOrder: 1
    }, context.seller);

    const updated = await context.auctionService.updateAuction(created.id, {
        startingPrice: 1500,
        incrementAmount: 200,
        ceilingPrice: 8000,
        extensionSeconds: 20,
        extensionTriggerSeconds: 25,
        title: 'Rule Auction Updated'
    }, context.seller);

    assert.equal(updated.title, 'Rule Auction Updated');
    assert.equal(Number(updated.startingPrice), 1500);
    assert.equal(Number(updated.incrementAmount), 200);
    assert.equal(Number(updated.ceilingPrice), 8000);
    assert.equal(Number(updated.extensionSeconds), 20);
    assert.equal(Number(updated.extensionTriggerSeconds), 25);

    context.auctionService.shutdown();
    await context.cacheService.disconnect();
});

test('merchant can cancel abnormal scheduled auction', { concurrency: false }, async () => {
    const context = await buildContext();

    const room = await context.liveRoomService.createLiveRoom({
        title: 'Cancel Room'
    }, context.seller);

    const item = await AuctionItem.create({
        sellerId: context.seller.id,
        name: 'Cancel Item',
        category: 'art',
        imageUrl: '',
        imageUrls: [],
        source: '',
        era: '',
        specification: '',
        inventory: 1,
        reviewStatus: 'draft',
        description: 'cancel item'
    });

    const created = await context.auctionService.createAuction({
        liveRoomId: room.liveRoomId,
        itemId: item.id,
        title: 'Abnormal Auction',
        startingPrice: 1000,
        incrementAmount: 100,
        ceilingPrice: 3000,
        startTime: new Date(Date.now() + 60_000).toISOString(),
        endTime: new Date(Date.now() + 30 * 60_000).toISOString(),
        status: AUCTION_STATUS.SCHEDULED,
        lotOrder: 1
    }, context.seller);

    const cancelled = await context.auctionService.cancelAuction(created.id, context.seller);

    assert.equal(cancelled.status, AUCTION_STATUS.CANCELLED);

    context.auctionService.shutdown();
    await context.cacheService.disconnect();
});
