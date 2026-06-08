const test = require('node:test');
const assert = require('node:assert/strict');

const { preparePostgresTestDatabase } = require('./helpers/postgres-test-bootstrap');

let sequelize;
let models;
let services;
let constants;

function createRealtimeStub() {
    return {
        async broadcastBidOutcome() { return null; },
        async broadcastAuctionUpdate() { return null; },
        async broadcastAuctionResult() { return null; },
        async broadcastWindowResults() { return null; },
        async broadcastStatusChanged() { return null; }
    };
}

test.before(async () => {
    ({ sequelize } = await preparePostgresTestDatabase());
    models = require('../src/models');
    services = {
        CacheService: require('../src/services/cacheService').CacheService,
        AuctionRealtimeStore: require('../src/services/auctionRealtimeStore').AuctionRealtimeStore,
        RealtimeSyncService: require('../src/services/realtimeSyncService').RealtimeSyncService,
        AuctionService: require('../src/services/auctionService').AuctionService,
        BidService: require('../src/services/bidService').BidService
    };
    constants = require('../src/constants');
});

test.after(async () => {
    if (sequelize) {
        await sequelize.close();
    }
});

async function buildContext() {
    const cacheService = new services.CacheService();
    const realtimeStore = new services.AuctionRealtimeStore(cacheService);
    const syncService = new services.RealtimeSyncService(realtimeStore, cacheService);
    const auctionService = new services.AuctionService(realtimeStore, syncService);
    const bidService = new services.BidService(realtimeStore, auctionService, cacheService, syncService);
    auctionService.setRealtime(createRealtimeStub());

    const seller = await models.User.create({
        username: `pg_bid_seller_${Date.now()}_${Math.random()}`,
        displayName: 'PG Bid Seller',
        role: constants.USER_ROLES.MERCHANT_ADMIN,
        sellerDepositPaid: true,
        sellerDepositAmount: 50000
    });

    const bidderA = await models.User.create({
        username: `pg_bidder_a_${Date.now()}_${Math.random()}`,
        displayName: 'PG Bidder A',
        role: constants.USER_ROLES.USER,
        bidDepositBalance: 10000
    });

    const bidderB = await models.User.create({
        username: `pg_bidder_b_${Date.now()}_${Math.random()}`,
        displayName: 'PG Bidder B',
        role: constants.USER_ROLES.USER,
        bidDepositBalance: 10000
    });

    const item = await models.AuctionItem.create({
        sellerId: seller.id,
        name: 'PG Concurrent Bid Item',
        imageUrl: '',
        imageUrls: [],
        description: 'pg concurrent bid item'
    });

    const auction = await models.Auction.create({
        liveRoomId: `pg-bid-room-${Date.now()}`,
        liveRoomTitle: 'PG Bid Concurrency Room',
        autoStartNextLotEnabled: false,
        autoStartNextLotDelaySeconds: 5,
        lotOrder: 1,
        itemId: item.id,
        sellerId: seller.id,
        title: 'PG Bid Concurrency Auction',
        startingPrice: 1000,
        incrementAmount: 50,
        ceilingPrice: 5000,
        startTime: new Date(Date.now() - 1000),
        endTime: new Date(Date.now() + 60_000),
        extensionSeconds: 10,
        extensionTriggerSeconds: 20,
        status: constants.AUCTION_STATUS.ACTIVE,
        currentPrice: 1000
    });

    await realtimeStore.saveAuctionState(auction.id, {
        currentPrice: 1000,
        highestBidderId: null,
        ranking: []
    });

    return {
        cacheService,
        realtimeStore,
        syncService,
        auctionService,
        bidService,
        auction,
        bidderA,
        bidderB
    };
}

async function cleanupContext(context) {
    context.bidService.shutdown();
    context.auctionService.shutdown();
    await context.cacheService.disconnect();
}

test('postgres: concurrent bids in the same window settle to one winner and one persisted bid record', { concurrency: false }, async () => {
    const context = await buildContext();

    const [first, second] = await Promise.all([
        context.bidService.placeBid({
            auctionId: context.auction.id,
            bidPrice: 1200,
            idempotencyKey: `pg_same_window_a_${Date.now()}`,
            user: { id: context.bidderA.id }
        }),
        context.bidService.placeBid({
            auctionId: context.auction.id,
            bidPrice: 1300,
            idempotencyKey: `pg_same_window_b_${Date.now()}`,
            user: { id: context.bidderB.id }
        })
    ]);

    assert.equal(first.type, 'pending');
    assert.equal(second.type, 'pending');
    assert.equal(first.windowId, second.windowId);

    await context.bidService.processWindow(context.auction.id, first.windowId);

    const latestAuction = await models.Auction.findByPk(context.auction.id);
    const bids = await models.BidRecord.findAll({ where: { auctionId: context.auction.id } });
    const buyerA = await models.User.findByPk(context.bidderA.id);
    const buyerB = await models.User.findByPk(context.bidderB.id);
    const holdA = await models.BidDepositHold.findOne({ where: { auctionId: context.auction.id, userId: context.bidderA.id } });
    const holdB = await models.BidDepositHold.findOne({ where: { auctionId: context.auction.id, userId: context.bidderB.id } });

    assert.equal(Number(latestAuction.currentPrice), 1300);
    assert.equal(Number(latestAuction.highestBidderId), Number(context.bidderB.id));
    assert.equal(bids.length, 1);
    assert.equal(Number(bids[0].bidPrice), 1300);
    assert.equal(Number(bids[0].userId), Number(context.bidderB.id));

    assert.equal(Number(buyerA.bidDepositFrozenAmount || 0), 0);
    assert.ok(Number(buyerB.bidDepositFrozenAmount || 0) > 0);
    assert.ok(!holdA || holdA.status !== 'FROZEN');
    assert.equal(holdB.status, 'FROZEN');

    await cleanupContext(context);
});

test('postgres: same-price concurrent bids in the same window respect first-arrival ordering', { concurrency: false }, async () => {
    const context = await buildContext();

    const first = await context.bidService.placeBid({
        auctionId: context.auction.id,
        bidPrice: 1200,
        idempotencyKey: `pg_same_price_first_${Date.now()}`,
        user: { id: context.bidderA.id }
    });
    const second = await context.bidService.placeBid({
        auctionId: context.auction.id,
        bidPrice: 1200,
        idempotencyKey: `pg_same_price_second_${Date.now()}`,
        user: { id: context.bidderB.id }
    });

    assert.equal(first.type, 'pending');
    assert.equal(second.type, 'pending');
    assert.equal(first.windowId, second.windowId);

    await context.bidService.processWindow(context.auction.id, first.windowId);

    const latestAuction = await models.Auction.findByPk(context.auction.id);
    const bids = await models.BidRecord.findAll({ where: { auctionId: context.auction.id } });
    const holdA = await models.BidDepositHold.findOne({ where: { auctionId: context.auction.id, userId: context.bidderA.id } });
    const holdB = await models.BidDepositHold.findOne({ where: { auctionId: context.auction.id, userId: context.bidderB.id } });

    assert.equal(Number(latestAuction.currentPrice), 1200);
    assert.equal(Number(latestAuction.highestBidderId), Number(context.bidderA.id));
    assert.equal(bids.length, 1);
    assert.equal(Number(bids[0].userId), Number(context.bidderA.id));
    assert.equal(holdA.status, 'FROZEN');
    assert.ok(!holdB || holdB.status !== 'FROZEN');

    await cleanupContext(context);
});
