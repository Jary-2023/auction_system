const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';

const { sequelize, User, AuctionItem, Auction, Order } = require('../src/models');
const { CacheService } = require('../src/services/cacheService');
const { AuctionRealtimeStore } = require('../src/services/auctionRealtimeStore');
const { RealtimeSyncService } = require('../src/services/realtimeSyncService');
const { AuctionService } = require('../src/services/auctionService');
const { AUCTION_STATUS, USER_ROLES } = require('../src/constants');

function createRealtimeStub() {
    return {
        updates: [],
        results: [],
        statuses: [],
        async broadcastAuctionUpdate(auction) {
            this.updates.push(auction.id);
        },
        async broadcastStatusChanged(auction) {
            this.statuses.push(auction.id);
        },
        async broadcastAuctionResult(auction) {
            this.results.push(auction.id);
        }
    };
}

async function createAuctionFixture({
    sellerId,
    liveRoomId,
    liveRoomTitle,
    lotOrder,
    autoStartNextLotEnabled,
    autoStartNextLotDelaySeconds,
    status,
    itemName,
    durationMinutes = 30,
    startOffsetMs = -1000,
    endOffsetMs = 60_000
}) {
    const item = await AuctionItem.create({
        sellerId,
        name: itemName,
        imageUrl: '',
        description: `${itemName} description`
    });

    return Auction.create({
        liveRoomId,
        liveRoomTitle,
        autoStartNextLotEnabled,
        autoStartNextLotDelaySeconds,
        lotOrder,
        itemId: item.id,
        sellerId,
        title: itemName,
        startingPrice: 100,
        incrementAmount: 10,
        ceilingPrice: 1000,
        startTime: new Date(Date.now() + startOffsetMs),
        endTime: new Date(Date.now() + endOffsetMs),
        durationMinutes,
        extensionSeconds: 15,
        extensionTriggerSeconds: 20,
        status,
        currentPrice: 100
    });
}

async function buildTestContext() {
    await sequelize.sync({ force: true });

    const cacheService = new CacheService();
    const realtimeStore = new AuctionRealtimeStore(cacheService);
    const syncService = new RealtimeSyncService(realtimeStore, cacheService);
    const auctionService = new AuctionService(realtimeStore, syncService);
    const realtime = createRealtimeStub();
    auctionService.setRealtime(realtime);

    const seller = await User.create({
        username: `seller_${Date.now()}_${Math.random()}`,
        displayName: 'Seller',
        role: USER_ROLES.MERCHANT_ADMIN,
        sellerDepositPaid: true,
        sellerDepositAmount: 50000
    });

    const buyer = await User.create({
        username: `buyer_${Date.now()}_${Math.random()}`,
        displayName: 'Buyer',
        role: USER_ROLES.USER
    });

    return {
        cacheService,
        realtimeStore,
        syncService,
        auctionService,
        realtime,
        seller,
        buyer
    };
}

test.after(async () => {
    await sequelize.close();
});

test('auto starts next lot after current lot is sold when live room switch is enabled', { concurrency: false }, async () => {
    const context = await buildTestContext();
    const liveRoomId = `room-auto-${Date.now()}`;

    const currentAuction = await createAuctionFixture({
        sellerId: context.seller.id,
        liveRoomId,
        liveRoomTitle: 'Auto Room',
        lotOrder: 1,
        autoStartNextLotEnabled: true,
        autoStartNextLotDelaySeconds: 1,
        status: AUCTION_STATUS.ACTIVE,
        itemName: 'Lot 1'
    });

    const nextAuction = await createAuctionFixture({
        sellerId: context.seller.id,
        liveRoomId,
        liveRoomTitle: 'Auto Room',
        lotOrder: 2,
        autoStartNextLotEnabled: true,
        autoStartNextLotDelaySeconds: 1,
        status: AUCTION_STATUS.SCHEDULED,
        itemName: 'Lot 2',
        startOffsetMs: 24 * 60 * 60 * 1000,
        endOffsetMs: 24 * 60 * 60 * 1000 + 60_000
    });

    currentAuction.highestBidderId = context.buyer.id;
    currentAuction.currentPrice = 220;
    await currentAuction.save();

    await context.realtimeStore.saveAuctionState(currentAuction.id, {
        currentPrice: 220,
        highestBidderId: context.buyer.id,
        ranking: [{
            userId: context.buyer.id,
            username: context.buyer.username,
            displayName: context.buyer.displayName,
            bidPrice: 220,
            rank: 1,
            bidAt: new Date().toISOString()
        }]
    });

    await context.auctionService.finishAuction(currentAuction.id);

    let activatedAuction = null;
    const deadline = Date.now() + 2500;
    while (Date.now() < deadline) {
        // eslint-disable-next-line no-await-in-loop
        activatedAuction = await Auction.findByPk(nextAuction.id);
        if (
            activatedAuction
            && activatedAuction.status === AUCTION_STATUS.ACTIVE
            && context.realtime.updates.includes(nextAuction.id)
        ) {
            break;
        }
        // eslint-disable-next-line no-await-in-loop
        await new Promise((resolve) => setTimeout(resolve, 100));
    }

    const finishedAuction = await Auction.findByPk(currentAuction.id);
    const order = await Order.findOne({ where: { auctionId: currentAuction.id } });

    assert.equal(finishedAuction.status, AUCTION_STATUS.SOLD);
    assert.equal(activatedAuction.status, AUCTION_STATUS.ACTIVE);
    assert.ok(order, 'order should be created for sold lot');
    assert.equal(order.buyerId, context.buyer.id);
    assert.ok(context.realtime.results.includes(currentAuction.id));
    assert.ok(context.realtime.updates.includes(nextAuction.id));

    context.auctionService.shutdown();
    await context.cacheService.disconnect();
});

test('does not auto start next lot when live room switch is disabled', { concurrency: false }, async () => {
    const context = await buildTestContext();
    const liveRoomId = `room-manual-${Date.now()}`;

    const currentAuction = await createAuctionFixture({
        sellerId: context.seller.id,
        liveRoomId,
        liveRoomTitle: 'Manual Room',
        lotOrder: 1,
        autoStartNextLotEnabled: false,
        autoStartNextLotDelaySeconds: 1,
        status: AUCTION_STATUS.ACTIVE,
        itemName: 'Manual Lot 1'
    });

    const nextAuction = await createAuctionFixture({
        sellerId: context.seller.id,
        liveRoomId,
        liveRoomTitle: 'Manual Room',
        lotOrder: 2,
        autoStartNextLotEnabled: false,
        autoStartNextLotDelaySeconds: 1,
        status: AUCTION_STATUS.SCHEDULED,
        itemName: 'Manual Lot 2',
        startOffsetMs: 24 * 60 * 60 * 1000,
        endOffsetMs: 24 * 60 * 60 * 1000 + 60_000
    });

    currentAuction.highestBidderId = context.buyer.id;
    currentAuction.currentPrice = 180;
    await currentAuction.save();

    await context.realtimeStore.saveAuctionState(currentAuction.id, {
        currentPrice: 180,
        highestBidderId: context.buyer.id,
        ranking: []
    });

    await context.auctionService.finishAuction(currentAuction.id);
    await new Promise((resolve) => setTimeout(resolve, 1500));

    const finishedAuction = await Auction.findByPk(currentAuction.id);
    const untouchedNextAuction = await Auction.findByPk(nextAuction.id);

    assert.equal(finishedAuction.status, AUCTION_STATUS.SOLD);
    assert.equal(untouchedNextAuction.status, AUCTION_STATUS.SCHEDULED);
    assert.equal(context.realtime.updates.includes(nextAuction.id), false);

    context.auctionService.shutdown();
    await context.cacheService.disconnect();
});

test('startAuction resets endTime based on durationMinutes from the actual start time', { concurrency: false }, async () => {
    const context = await buildTestContext();
    const liveRoomId = `room-duration-${Date.now()}`;

    const auction = await createAuctionFixture({
        sellerId: context.seller.id,
        liveRoomId,
        liveRoomTitle: 'Duration Room',
        lotOrder: 1,
        autoStartNextLotEnabled: false,
        autoStartNextLotDelaySeconds: 0,
        status: AUCTION_STATUS.SCHEDULED,
        itemName: 'Duration Lot',
        durationMinutes: 2,
        startOffsetMs: -24 * 60 * 60 * 1000,
        endOffsetMs: -24 * 60 * 60 * 1000 + 60_000
    });

    const startedBefore = Date.now();
    const started = await context.auctionService.startAuction(auction.id, context.seller);
    const startedAfter = Date.now();

    const actualStartMs = new Date(started.startTime).getTime();
    const actualEndMs = new Date(started.endTime).getTime();
    const actualDurationMs = actualEndMs - actualStartMs;

    assert.equal(started.status, AUCTION_STATUS.ACTIVE);
    assert.ok(actualStartMs >= startedBefore && actualStartMs <= startedAfter + 1000);
    assert.ok(Math.abs(actualDurationMs - (2 * 60 * 1000)) <= 2000, `expected about 120000ms, got ${actualDurationMs}`);

    context.auctionService.shutdown();
    await context.cacheService.disconnect();
});
