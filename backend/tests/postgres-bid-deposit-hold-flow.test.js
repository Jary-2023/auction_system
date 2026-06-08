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
        BidService: require('../src/services/bidService').BidService,
        PaymentIdempotencyService: require('../src/services/paymentIdempotencyService').PaymentIdempotencyService,
        payOrder: require('../src/services/orderService').payOrder,
        forfeitOrderDeposit: require('../src/services/adminService').forfeitOrderDeposit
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
    const paymentIdempotencyService = new services.PaymentIdempotencyService(cacheService);
    const realtimeStore = new services.AuctionRealtimeStore(cacheService);
    const syncService = new services.RealtimeSyncService(realtimeStore, cacheService);
    const auctionService = new services.AuctionService(realtimeStore, syncService);
    const bidService = new services.BidService(realtimeStore, auctionService, cacheService, syncService);
    auctionService.setRealtime(createRealtimeStub());

    const seller = await models.User.create({
        username: `pg_seller_${Date.now()}_${Math.random()}`,
        displayName: 'PG Seller',
        role: constants.USER_ROLES.MERCHANT_ADMIN,
        sellerDepositPaid: true,
        sellerDepositAmount: 50000
    });

    const buyer = await models.User.create({
        username: `pg_buyer_${Date.now()}_${Math.random()}`,
        displayName: 'PG Buyer',
        role: constants.USER_ROLES.USER,
        bidDepositBalance: 5000
    });

    const admin = await models.User.create({
        username: `pg_admin_${Date.now()}_${Math.random()}`,
        displayName: 'PG Admin',
        role: constants.USER_ROLES.PLATFORM_ADMIN
    });

    const item = await models.AuctionItem.create({
        sellerId: seller.id,
        name: 'PG Hold Flow Item',
        imageUrl: '',
        imageUrls: [],
        description: 'pg hold flow item'
    });

    const auction = await models.Auction.create({
        liveRoomId: `pg-room-${Date.now()}`,
        liveRoomTitle: 'PG Hold Flow Room',
        autoStartNextLotEnabled: false,
        autoStartNextLotDelaySeconds: 5,
        lotOrder: 1,
        itemId: item.id,
        sellerId: seller.id,
        title: 'PG Hold Flow Auction',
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
        paymentIdempotencyService,
        realtimeStore,
        syncService,
        auctionService,
        bidService,
        seller,
        buyer,
        admin,
        auction
    };
}

async function cleanupContext(context) {
    context.bidService.shutdown();
    context.auctionService.shutdown();
    context.paymentIdempotencyService.shutdown();
    await context.cacheService.disconnect();
}

test('postgres: first bid freezes bid deposit once', { concurrency: false }, async () => {
    const context = await buildContext();

    const result = await context.bidService.placeBid({
        auctionId: context.auction.id,
        bidPrice: 1000,
        idempotencyKey: `pg_freeze_${Date.now()}`,
        user: { id: context.buyer.id }
    });
    await context.bidService.processWindow(result.auctionId, result.windowId);

    const buyer = await models.User.findByPk(context.buyer.id);
    const hold = await models.BidDepositHold.findOne({ where: { auctionId: context.auction.id, userId: context.buyer.id } });
    const freezeLedger = await models.DepositLedger.findOne({ where: { userId: context.buyer.id, type: 'freeze' } });

    assert.equal(Number(buyer.bidDepositBalance), 4930);
    assert.equal(Number(buyer.bidDepositFrozenAmount), 70);
    assert.equal(hold.status, 'FROZEN');
    assert.ok(freezeLedger);

    await cleanupContext(context);
});

test('postgres: order payment releases frozen bid deposit', { concurrency: false }, async () => {
    const context = await buildContext();

    const result = await context.bidService.placeBid({
        auctionId: context.auction.id,
        bidPrice: 5000,
        idempotencyKey: `pg_release_${Date.now()}`,
        user: { id: context.buyer.id }
    });
    await context.bidService.processWindow(result.auctionId, result.windowId);

    const order = await models.Order.findOne({ where: { auctionId: context.auction.id } });
    const paymentToken = await context.paymentIdempotencyService.issueToken({
        businessType: 'order_pay',
        businessKey: `pg_order_pay:${order.id}`,
        userId: context.buyer.id,
        amount: Number(order.finalPrice || 0)
    });

    await services.payOrder(order.id, context.buyer, paymentToken.token, context.paymentIdempotencyService);

    const buyer = await models.User.findByPk(context.buyer.id);
    const hold = await models.BidDepositHold.findOne({ where: { auctionId: context.auction.id, userId: context.buyer.id } });
    const releaseLedger = await models.DepositLedger.findOne({ where: { userId: context.buyer.id, type: 'release' } });

    assert.equal(Number(buyer.bidDepositFrozenAmount), 0);
    assert.equal(Number(buyer.bidDepositBalance), 5000);
    assert.equal(hold.status, 'RELEASED');
    assert.ok(releaseLedger);

    await cleanupContext(context);
});

test('postgres: admin can forfeit frozen bid deposit for defaulted order', { concurrency: false }, async () => {
    const context = await buildContext();

    const result = await context.bidService.placeBid({
        auctionId: context.auction.id,
        bidPrice: 5000,
        idempotencyKey: `pg_forfeit_${Date.now()}`,
        user: { id: context.buyer.id }
    });
    await context.bidService.processWindow(result.auctionId, result.windowId);

    const order = await models.Order.findOne({ where: { auctionId: context.auction.id } });
    await models.PaymentOrder.update({ status: 'pending' }, { where: { orderId: order.id } });
    await models.Order.update({
        paymentStatus: constants.PAYMENT_STATUS.PENDING,
        shippingStatus: constants.SHIPPING_STATUS.PENDING
    }, { where: { id: order.id } });

    await services.forfeitOrderDeposit(context.admin, order.id, { reason: 'buyer_default' });

    const buyer = await models.User.findByPk(context.buyer.id);
    const hold = await models.BidDepositHold.findOne({ where: { auctionId: context.auction.id, userId: context.buyer.id } });
    const forfeitLedger = await models.DepositLedger.findOne({ where: { userId: context.buyer.id, type: 'forfeit' } });

    assert.equal(Number(buyer.bidDepositBalance), 4650);
    assert.equal(Number(buyer.bidDepositFrozenAmount), 0);
    assert.equal(hold.status, 'FORFEITED');
    assert.ok(forfeitLedger);

    await cleanupContext(context);
});
