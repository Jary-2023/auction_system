const test = require('node:test');
const assert = require('node:assert/strict');

const { preparePostgresTestDatabase } = require('./helpers/postgres-test-bootstrap');

let sequelize;
let models;
let services;
let constants;

test.before(async () => {
    ({ sequelize } = await preparePostgresTestDatabase());
    models = require('../src/models');
    services = {
        CacheService: require('../src/services/cacheService').CacheService,
        PaymentIdempotencyService: require('../src/services/paymentIdempotencyService').PaymentIdempotencyService,
        topUpBidDeposit: require('../src/services/accountService').topUpBidDeposit,
        paySellerDeposit: require('../src/services/accountService').paySellerDeposit,
        payOrder: require('../src/services/orderService').payOrder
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
    return {
        cacheService,
        paymentIdempotencyService
    };
}

async function issueToken(service, payload) {
    return service.issueToken(payload);
}

test('postgres: bid deposit top-up does not double charge with the same payment token', { concurrency: false }, async () => {
    const context = await buildContext();
    const user = await models.User.create({
        username: `pg_bid_deposit_${Date.now()}`,
        displayName: 'PG Bid Deposit User',
        role: constants.USER_ROLES.USER,
        bidDepositBalance: 0
    });

    const issued = await issueToken(context.paymentIdempotencyService, {
        businessType: 'bid_deposit',
        businessKey: 'pg_bid_deposit_topup:self:3000',
        userId: user.id,
        amount: 3000
    });

    const first = await services.topUpBidDeposit(user.id, 3000, issued.token, context.paymentIdempotencyService);
    const second = await services.topUpBidDeposit(user.id, 3000, issued.token, context.paymentIdempotencyService);
    const ledgers = await models.DepositLedger.findAll({ where: { userId: user.id } });

    assert.equal(Number(first.bidDepositBalance), 3000);
    assert.equal(Number(second.bidDepositBalance), 3000);
    assert.equal(ledgers.length, 1);
    context.paymentIdempotencyService.shutdown();
  });

test('postgres: order payment stays idempotent on repeated pay call', { concurrency: false }, async () => {
    const context = await buildContext();
    const buyer = await models.User.create({
        username: `pg_buyer_${Date.now()}`,
        displayName: 'PG Buyer',
        role: constants.USER_ROLES.USER
    });

    const seller = await models.User.create({
        username: `pg_seller_${Date.now()}`,
        displayName: 'PG Seller',
        role: constants.USER_ROLES.MERCHANT_ADMIN,
        sellerDepositPaid: true,
        sellerDepositAmount: 50000
    });

    const item = await models.AuctionItem.create({
        sellerId: seller.id,
        name: 'PG Payment Lot',
        imageUrl: '',
        imageUrls: [],
        description: 'postgres payment lot'
    });

    const auction = await models.Auction.create({
        liveRoomId: `pg-room-${Date.now()}`,
        liveRoomTitle: 'PG Payment Room',
        autoStartNextLotEnabled: false,
        autoStartNextLotDelaySeconds: 5,
        lotOrder: 1,
        itemId: item.id,
        sellerId: seller.id,
        title: 'PG Payment Auction',
        startingPrice: 888,
        incrementAmount: 10,
        ceilingPrice: 2000,
        startTime: new Date(Date.now() - 1000),
        endTime: new Date(Date.now() + 60_000),
        extensionSeconds: 10,
        extensionTriggerSeconds: 20,
        status: constants.AUCTION_STATUS.ACTIVE,
        currentPrice: 888
    });

    const order = await models.Order.create({
        auctionId: auction.id,
        itemId: item.id,
        buyerId: buyer.id,
        finalPrice: 888,
        paymentStatus: constants.PAYMENT_STATUS.PENDING,
        shippingStatus: constants.SHIPPING_STATUS.PENDING,
        sellerNote: '',
        receiverName: 'PG Buyer',
        receiverPhone: '13800000000',
        receiverAddress: 'PG Test Address'
    });

    await models.PaymentOrder.create({
        orderId: order.id,
        buyerId: buyer.id,
        amount: 888,
        status: 'pending',
        paymentChannel: 'mock_gateway',
        externalPaymentNo: `PG-PAY-${order.id}`
    });

    const issued = await issueToken(context.paymentIdempotencyService, {
        businessType: 'order_pay',
        businessKey: `pg_order_pay:${order.id}`,
        userId: buyer.id,
        amount: 888
    });

    const first = await services.payOrder(order.id, buyer, issued.token, context.paymentIdempotencyService);
    const second = await services.payOrder(order.id, buyer, issued.token, context.paymentIdempotencyService);
    const ledgers = await models.WalletLedger.findAll({ where: { orderId: order.id, type: 'payment' } });

    assert.equal(first.paymentStatus, constants.PAYMENT_STATUS.PAID);
    assert.equal(second.paymentStatus, constants.PAYMENT_STATUS.PAID);
    assert.equal(ledgers.length, 1);
    context.paymentIdempotencyService.shutdown();
});

test('postgres: seller deposit does not double charge with the same payment token', { concurrency: false }, async () => {
    const context = await buildContext();
    const user = await models.User.create({
        username: `pg_seller_deposit_${Date.now()}`,
        displayName: 'PG Seller Deposit User',
        role: constants.USER_ROLES.USER,
        sellerApplicationStatus: 'SUBMITTED',
        sellerApplicationPayload: JSON.stringify({
            quote: {
                depositAmount: 6000
            }
        })
    });

    const issued = await issueToken(context.paymentIdempotencyService, {
        businessType: 'seller_deposit',
        businessKey: 'pg_seller_deposit_pay:self:6000',
        userId: user.id,
        amount: 6000
    });

    const first = await services.paySellerDeposit(user.id, 6000, issued.token, context.paymentIdempotencyService);
    const second = await services.paySellerDeposit(user.id, 6000, issued.token, context.paymentIdempotencyService);
    const ledgers = await models.DepositLedger.findAll({ where: { userId: user.id } });

    assert.equal(first.role, constants.USER_ROLES.MERCHANT_ADMIN);
    assert.equal(second.role, constants.USER_ROLES.MERCHANT_ADMIN);
    assert.equal(ledgers.filter((entry) => entry.type === 'seller_deposit').length, 1);
    context.paymentIdempotencyService.shutdown();
});
