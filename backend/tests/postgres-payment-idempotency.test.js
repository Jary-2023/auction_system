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
    require('../src/services/cacheLocator').setCacheService(null);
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
    require('../src/services/cacheLocator').setCacheService(cacheService);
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
    const snapshot = await context.cacheService.getJson(`cache:user:${user.id}:bid-deposit`);

    assert.equal(Number(first.bidDepositBalance), 3000);
    assert.equal(Number(second.bidDepositBalance), 3000);
    assert.equal(ledgers.length, 1);
    assert.equal(Number(snapshot.bidDepositBalance), 3000);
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
    const snapshot = await context.cacheService.getJson(`cache:user:${buyer.id}:bid-deposit`);

    assert.equal(first.paymentStatus, constants.PAYMENT_STATUS.PAID);
    assert.equal(second.paymentStatus, constants.PAYMENT_STATUS.PAID);
    assert.equal(ledgers.length, 1);
    assert.equal(Number(snapshot.bidDepositFrozenAmount || 0), 0);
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

test('postgres: concurrent payOrder requests on the same order produce one success state and one repeat-safe result', { concurrency: false }, async () => {
    const context = await buildContext();
    try {
        const buyer = await models.User.create({
            username: `pg_concurrent_buyer_${Date.now()}`,
            displayName: 'PG Concurrent Buyer',
            role: constants.USER_ROLES.USER
        });

        const seller = await models.User.create({
            username: `pg_concurrent_seller_${Date.now()}`,
            displayName: 'PG Concurrent Seller',
            role: constants.USER_ROLES.MERCHANT_ADMIN,
            sellerDepositPaid: true,
            sellerDepositAmount: 50000
        });

        const item = await models.AuctionItem.create({
            sellerId: seller.id,
            name: 'PG Concurrent Payment Lot',
            imageUrl: '',
            imageUrls: [],
            description: 'postgres concurrent payment lot'
        });

        const auction = await models.Auction.create({
            liveRoomId: `pg-concurrent-room-${Date.now()}`,
            liveRoomTitle: 'PG Concurrent Payment Room',
            autoStartNextLotEnabled: false,
            autoStartNextLotDelaySeconds: 5,
            lotOrder: 1,
            itemId: item.id,
            sellerId: seller.id,
            title: 'PG Concurrent Payment Auction',
            startingPrice: 999,
            incrementAmount: 10,
            ceilingPrice: 3000,
            startTime: new Date(Date.now() - 1000),
            endTime: new Date(Date.now() + 60_000),
            extensionSeconds: 10,
            extensionTriggerSeconds: 20,
            status: constants.AUCTION_STATUS.ACTIVE,
            currentPrice: 999
        });

        const order = await models.Order.create({
            auctionId: auction.id,
            itemId: item.id,
            buyerId: buyer.id,
            finalPrice: 999,
            paymentStatus: constants.PAYMENT_STATUS.PENDING,
            shippingStatus: constants.SHIPPING_STATUS.PENDING,
            sellerNote: '',
            receiverName: 'PG Concurrent Buyer',
            receiverPhone: '13800000000',
            receiverAddress: 'PG Concurrent Address'
        });

        await models.PaymentOrder.create({
            orderId: order.id,
            buyerId: buyer.id,
            amount: 999,
            status: 'pending',
            paymentChannel: 'mock_gateway',
            externalPaymentNo: `PG-CONCURRENT-PAY-${order.id}`
        });

        const issued = await issueToken(context.paymentIdempotencyService, {
            businessType: 'order_pay',
            businessKey: `pg_concurrent_order_pay:${order.id}`,
            userId: buyer.id,
            amount: 999
        });

        const results = await Promise.allSettled([
            services.payOrder(order.id, buyer, issued.token, context.paymentIdempotencyService),
            services.payOrder(order.id, buyer, issued.token, context.paymentIdempotencyService)
        ]);

        const fulfilled = results.filter((entry) => entry.status === 'fulfilled');
        const rejected = results.filter((entry) => entry.status === 'rejected');
        const latestOrder = await models.Order.findByPk(order.id);
        const paymentOrder = await models.PaymentOrder.findOne({ where: { orderId: order.id } });
        const ledgers = await models.WalletLedger.findAll({ where: { orderId: order.id, type: 'payment' } });

        assert.equal(fulfilled.length, 1);
        assert.equal(rejected.length, 1);
        assert.equal(fulfilled[0].value.paymentStatus, constants.PAYMENT_STATUS.PAID);
        assert.match(
            String(rejected[0].reason?.code || rejected[0].reason?.message || ''),
            /PAYMENT_REQUEST_PROCESSING|PAYMENT_REQUEST_STATE_CHANGED/
        );
        assert.equal(latestOrder.paymentStatus, constants.PAYMENT_STATUS.PAID);
        assert.equal(paymentOrder.status, 'paid');
        assert.equal(ledgers.length, 1);
    } finally {
        context.paymentIdempotencyService.shutdown();
    }
});

test('postgres: concurrent payOrder requests with different tokens on the same order allow only one paid result', { concurrency: false }, async () => {
    const context = await buildContext();
    try {
        const buyer = await models.User.create({
            username: `pg_dual_token_buyer_${Date.now()}`,
            displayName: 'PG Dual Token Buyer',
            role: constants.USER_ROLES.USER
        });

        const seller = await models.User.create({
            username: `pg_dual_token_seller_${Date.now()}`,
            displayName: 'PG Dual Token Seller',
            role: constants.USER_ROLES.MERCHANT_ADMIN,
            sellerDepositPaid: true,
            sellerDepositAmount: 50000
        });

        const item = await models.AuctionItem.create({
            sellerId: seller.id,
            name: 'PG Dual Token Payment Lot',
            imageUrl: '',
            imageUrls: [],
            description: 'postgres dual token payment lot'
        });

        const auction = await models.Auction.create({
            liveRoomId: `pg-dual-token-room-${Date.now()}`,
            liveRoomTitle: 'PG Dual Token Payment Room',
            autoStartNextLotEnabled: false,
            autoStartNextLotDelaySeconds: 5,
            lotOrder: 1,
            itemId: item.id,
            sellerId: seller.id,
            title: 'PG Dual Token Payment Auction',
            startingPrice: 1200,
            incrementAmount: 10,
            ceilingPrice: 3200,
            startTime: new Date(Date.now() - 1000),
            endTime: new Date(Date.now() + 60_000),
            extensionSeconds: 10,
            extensionTriggerSeconds: 20,
            status: constants.AUCTION_STATUS.ACTIVE,
            currentPrice: 1200
        });

        const order = await models.Order.create({
            auctionId: auction.id,
            itemId: item.id,
            buyerId: buyer.id,
            finalPrice: 1200,
            paymentStatus: constants.PAYMENT_STATUS.PENDING,
            shippingStatus: constants.SHIPPING_STATUS.PENDING,
            sellerNote: '',
            receiverName: 'PG Dual Token Buyer',
            receiverPhone: '13800000000',
            receiverAddress: 'PG Dual Token Address'
        });

        await models.PaymentOrder.create({
            orderId: order.id,
            buyerId: buyer.id,
            amount: 1200,
            status: 'pending',
            paymentChannel: 'mock_gateway',
            externalPaymentNo: `PG-DUAL-TOKEN-PAY-${order.id}`
        });

        const tokenA = await issueToken(context.paymentIdempotencyService, {
            businessType: 'order_pay',
            businessKey: `pg_dual_token_order_pay_a:${order.id}`,
            userId: buyer.id,
            amount: 1200
        });
        const tokenB = await issueToken(context.paymentIdempotencyService, {
            businessType: 'order_pay',
            businessKey: `pg_dual_token_order_pay_b:${order.id}`,
            userId: buyer.id,
            amount: 1200
        });

        const results = await Promise.allSettled([
            services.payOrder(order.id, buyer, tokenA.token, context.paymentIdempotencyService),
            services.payOrder(order.id, buyer, tokenB.token, context.paymentIdempotencyService)
        ]);

        const fulfilled = results.filter((entry) => entry.status === 'fulfilled');
        const rejected = results.filter((entry) => entry.status === 'rejected');
        const latestOrder = await models.Order.findByPk(order.id);
        const paymentOrder = await models.PaymentOrder.findOne({ where: { orderId: order.id } });
        const ledgers = await models.WalletLedger.findAll({ where: { orderId: order.id, type: 'payment' } });

        assert.equal(fulfilled.length, 1);
        assert.equal(rejected.length, 1);
        assert.equal(fulfilled[0].value.paymentStatus, constants.PAYMENT_STATUS.PAID);
        assert.match(
            String(rejected[0].reason?.code || rejected[0].reason?.message || ''),
            /ORDER_NOT_PAYABLE|PAYMENT_ALREADY_PAID|PAYMENT_REQUEST_STATE_CHANGED/
        );
        assert.equal(latestOrder.paymentStatus, constants.PAYMENT_STATUS.PAID);
        assert.equal(paymentOrder.status, 'paid');
        assert.equal(ledgers.length, 1);
    } finally {
        context.paymentIdempotencyService.shutdown();
    }
});
