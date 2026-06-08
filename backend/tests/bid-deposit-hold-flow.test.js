const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';

const { sequelize, User, AuctionItem, Auction, DepositLedger, BidDepositHold, Order, PaymentOrder, EscrowOrder, AccountLedger } = require('../src/models');
const { USER_ROLES, AUCTION_STATUS, PAYMENT_STATUS, SHIPPING_STATUS } = require('../src/constants');
const { CacheService } = require('../src/services/cacheService');
const { AuctionRealtimeStore } = require('../src/services/auctionRealtimeStore');
const { RealtimeSyncService } = require('../src/services/realtimeSyncService');
const { AuctionService } = require('../src/services/auctionService');
const { BidService } = require('../src/services/bidService');
const { PaymentIdempotencyService } = require('../src/services/paymentIdempotencyService');
const { payOrder } = require('../src/services/orderService');
const { forfeitOrderDeposit } = require('../src/services/adminService');

function createRealtimeStub() {
    return {
        async broadcastBidOutcome() { return null; },
        async broadcastAuctionUpdate() { return null; },
        async broadcastAuctionResult() { return null; },
        async broadcastWindowResults() { return null; },
        async broadcastStatusChanged() { return null; }
    };
}

async function buildContext() {
    await sequelize.sync({ force: true });

    const cacheService = new CacheService();
    const paymentIdempotencyService = new PaymentIdempotencyService(cacheService);
    const realtimeStore = new AuctionRealtimeStore(cacheService);
    const syncService = new RealtimeSyncService(realtimeStore, cacheService);
    const auctionService = new AuctionService(realtimeStore, syncService);
    const bidService = new BidService(realtimeStore, auctionService, cacheService, syncService);
    auctionService.setRealtime(createRealtimeStub());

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
        role: USER_ROLES.USER,
        bidDepositBalance: 5000
    });

    const admin = await User.create({
        username: `admin_${Date.now()}_${Math.random()}`,
        displayName: 'Admin',
        role: USER_ROLES.PLATFORM_ADMIN
    });

    const item = await AuctionItem.create({
        sellerId: seller.id,
        name: 'Hold Flow Item',
        imageUrl: '',
        imageUrls: [],
        description: 'hold flow item'
    });

    const auction = await Auction.create({
        liveRoomId: `room-${Date.now()}`,
        liveRoomTitle: 'Hold Flow Room',
        autoStartNextLotEnabled: false,
        autoStartNextLotDelaySeconds: 5,
        lotOrder: 1,
        itemId: item.id,
        sellerId: seller.id,
        title: 'Hold Flow Auction',
        startingPrice: 1000,
        incrementAmount: 50,
        ceilingPrice: 5000,
        startTime: new Date(Date.now() - 1000),
        endTime: new Date(Date.now() + 60_000),
        extensionSeconds: 10,
        extensionTriggerSeconds: 20,
        status: AUCTION_STATUS.ACTIVE,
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

test.after(async () => {
    await sequelize.close();
});

test('first bid freezes bid deposit once', { concurrency: false }, async () => {
    const context = await buildContext();

    const result = await context.bidService.placeBid({
        auctionId: context.auction.id,
        bidPrice: 1000,
        idempotencyKey: `freeze_${Date.now()}`,
        user: { id: context.buyer.id }
    });
    await context.bidService.processWindow(result.auctionId, result.windowId);

    const buyer = await User.findByPk(context.buyer.id);
    const hold = await BidDepositHold.findOne({ where: { auctionId: context.auction.id, userId: context.buyer.id } });
    const freezeLedger = await DepositLedger.findOne({ where: { userId: context.buyer.id, type: 'freeze' } });

    assert.equal(Number(buyer.bidDepositBalance), 4930);
    assert.equal(Number(buyer.bidDepositFrozenAmount), 70);
    assert.equal(hold.status, 'FROZEN');
    assert.ok(freezeLedger);

    await cleanupContext(context);
});

test('order payment releases frozen bid deposit', { concurrency: false }, async () => {
    const context = await buildContext();

    const result = await context.bidService.placeBid({
        auctionId: context.auction.id,
        bidPrice: 5000,
        idempotencyKey: `release_${Date.now()}`,
        user: { id: context.buyer.id }
    });
    await context.bidService.processWindow(result.auctionId, result.windowId);

    const order = await Order.findOne({ where: { auctionId: context.auction.id } });
    const paymentToken = await context.paymentIdempotencyService.issueToken({
        businessType: 'order_pay',
        businessKey: `order_pay:${order.id}`,
        userId: context.buyer.id,
        amount: Number(order.finalPrice || 0)
    });

    await payOrder(order.id, context.buyer, paymentToken.token, context.paymentIdempotencyService);

    const buyer = await User.findByPk(context.buyer.id);
    const hold = await BidDepositHold.findOne({ where: { auctionId: context.auction.id, userId: context.buyer.id } });
    const releaseLedger = await DepositLedger.findOne({ where: { userId: context.buyer.id, type: 'release' } });
    const escrowOrder = await EscrowOrder.findOne({ where: { orderId: order.id } });
    const escrowLedger = await AccountLedger.findOne({ where: { orderId: order.id, type: 'buyer_payment_held' } });

    assert.equal(Number(buyer.bidDepositFrozenAmount), 0);
    assert.equal(Number(buyer.bidDepositBalance), 5000);
    assert.equal(hold.status, 'RELEASED');
    assert.ok(releaseLedger);
    assert.equal(escrowOrder.escrowStatus, 'HELD');
    assert.equal(Number(escrowOrder.escrowAmount), 5000);
    assert.ok(escrowLedger);

    await cleanupContext(context);
});

test('admin can forfeit frozen bid deposit for defaulted order', { concurrency: false }, async () => {
    const context = await buildContext();

    const result = await context.bidService.placeBid({
        auctionId: context.auction.id,
        bidPrice: 5000,
        idempotencyKey: `forfeit_${Date.now()}`,
        user: { id: context.buyer.id }
    });
    await context.bidService.processWindow(result.auctionId, result.windowId);

    const order = await Order.findOne({ where: { auctionId: context.auction.id } });
    await PaymentOrder.update({
        status: 'pending'
    }, {
        where: { orderId: order.id }
    });
    await Order.update({
        paymentStatus: PAYMENT_STATUS.PENDING,
        shippingStatus: SHIPPING_STATUS.PENDING
    }, {
        where: { id: order.id }
    });

    await forfeitOrderDeposit(context.admin, order.id, { reason: 'buyer_default' });

    const buyer = await User.findByPk(context.buyer.id);
    const hold = await BidDepositHold.findOne({ where: { auctionId: context.auction.id, userId: context.buyer.id } });
    const forfeitLedger = await DepositLedger.findOne({ where: { userId: context.buyer.id, type: 'forfeit' } });

    assert.equal(Number(buyer.bidDepositBalance), 4650);
    assert.equal(Number(buyer.bidDepositFrozenAmount), 0);
    assert.equal(hold.status, 'FORFEITED');
    assert.ok(forfeitLedger);

    await cleanupContext(context);
});

test('outbid switches frozen deposit from previous leader to new leader exactly once', { concurrency: false }, async () => {
    const context = await buildContext();

    const challenger = await User.create({
        username: `challenger_${Date.now()}_${Math.random()}`,
        displayName: 'Challenger',
        role: USER_ROLES.USER,
        bidDepositBalance: 5000
    });

    const first = await context.bidService.placeBid({
        auctionId: context.auction.id,
        bidPrice: 1000,
        idempotencyKey: `switch_lead_first_${Date.now()}`,
        user: { id: context.buyer.id }
    });
    await context.bidService.processWindow(first.auctionId, first.windowId);

    const second = await context.bidService.placeBid({
        auctionId: context.auction.id,
        bidPrice: 1050,
        idempotencyKey: `switch_lead_second_${Date.now()}`,
        user: { id: challenger.id }
    });
    await context.bidService.processWindow(second.auctionId, second.windowId);

    const originalBuyer = await User.findByPk(context.buyer.id);
    const nextLeader = await User.findByPk(challenger.id);
    const originalBuyerHold = await BidDepositHold.findOne({ where: { auctionId: context.auction.id, userId: context.buyer.id } });
    const nextLeaderHold = await BidDepositHold.findOne({ where: { auctionId: context.auction.id, userId: challenger.id } });
    const originalBuyerReleases = await DepositLedger.findAll({ where: { userId: context.buyer.id, type: 'release' } });
    const nextLeaderFreezes = await DepositLedger.findAll({ where: { userId: challenger.id, type: 'freeze' } });

    assert.equal(Number(originalBuyer.bidDepositFrozenAmount), 0);
    assert.equal(Number(originalBuyer.bidDepositBalance), 5000);
    assert.equal(originalBuyerHold.status, 'RELEASED');
    assert.equal(originalBuyerReleases.length, 1);

    assert.equal(Number(nextLeader.bidDepositFrozenAmount), 73.5);
    assert.equal(Number(nextLeader.bidDepositBalance), 4926.5);
    assert.equal(nextLeaderHold.status, 'FROZEN');
    assert.equal(Number(nextLeaderHold.amount), 73.5);
    assert.equal(nextLeaderFreezes.length, 1);

    await cleanupContext(context);
});

test('expired order forfeits deposit only once across repeated pay attempts', { concurrency: false }, async () => {
    const context = await buildContext();
    try {
        const result = await context.bidService.placeBid({
            auctionId: context.auction.id,
            bidPrice: 5000,
            idempotencyKey: `expired_forfeit_${Date.now()}`,
            user: { id: context.buyer.id }
        });
        await context.bidService.processWindow(result.auctionId, result.windowId);

        const expiredCreatedAt = new Date(Date.now() - (25 * 60 * 60 * 1000));
        await Order.update({
            createdAt: expiredCreatedAt,
            updatedAt: new Date()
        }, {
            where: { auctionId: context.auction.id },
            silent: true
        });

        const order = await Order.findOne({ where: { auctionId: context.auction.id } });

        const firstPaymentToken = await context.paymentIdempotencyService.issueToken({
            businessType: 'order_pay',
            businessKey: `expired_order_pay_first:${order.id}`,
            userId: context.buyer.id,
            amount: Number(order.finalPrice || 0)
        });
        const secondPaymentToken = await context.paymentIdempotencyService.issueToken({
            businessType: 'order_pay',
            businessKey: `expired_order_pay_second:${order.id}`,
            userId: context.buyer.id,
            amount: Number(order.finalPrice || 0)
        });

        const assertExpiredOrNotPayable = (error) => {
            assert.ok(error);
            assert.match(String(error.code || ''), /ORDER_PAYMENT_EXPIRED|ORDER_NOT_PAYABLE/);
            return true;
        };

        await assert.rejects(
            () => payOrder(order.id, context.buyer, firstPaymentToken.token, context.paymentIdempotencyService),
            assertExpiredOrNotPayable
        );
        await assert.rejects(
            () => payOrder(order.id, context.buyer, secondPaymentToken.token, context.paymentIdempotencyService),
            assertExpiredOrNotPayable
        );

        const buyer = await User.findByPk(context.buyer.id);
        const hold = await BidDepositHold.findOne({ where: { auctionId: context.auction.id, userId: context.buyer.id } });
        const forfeitLedgers = await DepositLedger.findAll({ where: { userId: context.buyer.id, type: 'forfeit' } });
        const reloadedOrder = await Order.findByPk(order.id);

        assert.equal(reloadedOrder.paymentStatus, PAYMENT_STATUS.CANCELLED);
        assert.equal(hold.status, 'FORFEITED');
        assert.equal(forfeitLedgers.length, 1);
        assert.equal(Number(buyer.bidDepositFrozenAmount), 0);
        assert.equal(Number(buyer.bidDepositBalance), 4650);
    } finally {
        await cleanupContext(context);
    }
});
