const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';

const { sequelize, User, Order, PaymentOrder, DepositLedger, WalletLedger, AuctionItem, Auction } = require('../src/models');
const { USER_ROLES, PAYMENT_STATUS, SHIPPING_STATUS, AUCTION_STATUS } = require('../src/constants');
const { CacheService } = require('../src/services/cacheService');
const { PaymentIdempotencyService } = require('../src/services/paymentIdempotencyService');
const { topUpBidDeposit, paySellerDeposit } = require('../src/services/accountService');
const { payOrder } = require('../src/services/orderService');

async function buildContext() {
    await sequelize.sync({ force: true });

    const cacheService = new CacheService();
    const paymentIdempotencyService = new PaymentIdempotencyService(cacheService);

    return {
        cacheService,
        paymentIdempotencyService
    };
}

async function issueToken(service, payload) {
    return service.issueToken(payload);
}

test.after(async () => {
    await sequelize.close();
});

test('bid deposit top-up does not double charge with the same payment token', { concurrency: false }, async () => {
    const context = await buildContext();
    const user = await User.create({
        username: `bid_deposit_${Date.now()}`,
        displayName: 'Bid Deposit User',
        role: USER_ROLES.USER,
        bidDepositBalance: 0
    });

    const issued = await issueToken(context.paymentIdempotencyService, {
        businessType: 'bid_deposit',
        businessKey: 'bid_deposit_topup:self:3000',
        userId: user.id,
        amount: 3000
    });

    const first = await topUpBidDeposit(user.id, 3000, issued.token, context.paymentIdempotencyService);
    const second = await topUpBidDeposit(user.id, 3000, issued.token, context.paymentIdempotencyService);
    const ledgers = await DepositLedger.findAll({ where: { userId: user.id } });

    assert.equal(Number(first.bidDepositBalance), 3000);
    assert.equal(Number(second.bidDepositBalance), 3000);
    assert.equal(ledgers.length, 1);

    context.paymentIdempotencyService.shutdown();
});

test('seller deposit does not double charge with the same payment token', { concurrency: false }, async () => {
    const context = await buildContext();
    const user = await User.create({
        username: `seller_deposit_${Date.now()}`,
        displayName: 'Seller Deposit User',
        role: USER_ROLES.USER,
        sellerApplicationStatus: 'SUBMITTED',
        sellerApplicationPayload: JSON.stringify({
            quote: {
                depositAmount: 6000
            }
        })
    });

    const issued = await issueToken(context.paymentIdempotencyService, {
        businessType: 'seller_deposit',
        businessKey: 'seller_deposit_pay:self:6000',
        userId: user.id,
        amount: 6000
    });

    const first = await paySellerDeposit(user.id, 6000, issued.token, context.paymentIdempotencyService);
    const second = await paySellerDeposit(user.id, 6000, issued.token, context.paymentIdempotencyService);
    const ledgers = await DepositLedger.findAll({ where: { userId: user.id } });

    assert.equal(first.role, USER_ROLES.MERCHANT_ADMIN);
    assert.equal(second.role, USER_ROLES.MERCHANT_ADMIN);
    assert.equal(ledgers.filter((entry) => entry.type === 'seller_deposit').length, 1);

    context.paymentIdempotencyService.shutdown();
});

test('order payment does not double charge with the same payment token', { concurrency: false }, async () => {
    const context = await buildContext();
    const buyer = await User.create({
        username: `buyer_${Date.now()}`,
        displayName: 'Buyer',
        role: USER_ROLES.USER
    });

    const seller = await User.create({
        username: `seller_${Date.now()}`,
        displayName: 'Seller',
        role: USER_ROLES.MERCHANT_ADMIN,
        sellerDepositPaid: true,
        sellerDepositAmount: 50000
    });

    const item = await AuctionItem.create({
        sellerId: seller.id,
        name: 'Payment Lot',
        imageUrl: '',
        imageUrls: [],
        description: 'payment lot'
    });

    const auction = await Auction.create({
        liveRoomId: `room-${Date.now()}`,
        liveRoomTitle: 'Payment Room',
        autoStartNextLotEnabled: false,
        autoStartNextLotDelaySeconds: 5,
        lotOrder: 1,
        itemId: item.id,
        sellerId: seller.id,
        title: 'Payment Auction',
        startingPrice: 888,
        incrementAmount: 10,
        ceilingPrice: 2000,
        startTime: new Date(Date.now() - 1000),
        endTime: new Date(Date.now() + 60_000),
        extensionSeconds: 10,
        extensionTriggerSeconds: 20,
        status: AUCTION_STATUS.ACTIVE,
        currentPrice: 888
    });

    const order = await Order.create({
        auctionId: auction.id,
        itemId: item.id,
        buyerId: buyer.id,
        finalPrice: 888,
        paymentStatus: PAYMENT_STATUS.PENDING,
        shippingStatus: SHIPPING_STATUS.PENDING,
        sellerNote: '',
        receiverName: 'Buyer',
        receiverPhone: '13800000000',
        receiverAddress: 'Test Address'
    });

    await PaymentOrder.create({
        orderId: order.id,
        buyerId: buyer.id,
        amount: 888,
        status: 'pending',
        paymentChannel: 'mock_gateway',
        externalPaymentNo: `PAY-${order.id}`
    });

    const issued = await issueToken(context.paymentIdempotencyService, {
        businessType: 'order_pay',
        businessKey: `order_pay:${order.id}`,
        userId: buyer.id,
        amount: 888
    });

    const queuedTasks = [];
    const paymentPostActionQueueService = {
        async enqueue(task) {
            queuedTasks.push(task);
            return { accepted: true, task };
        }
    };

    const first = await payOrder(order.id, buyer, issued.token, context.paymentIdempotencyService, paymentPostActionQueueService);
    const second = await payOrder(order.id, buyer, issued.token, context.paymentIdempotencyService, paymentPostActionQueueService);
    const ledgers = await WalletLedger.findAll({ where: { orderId: order.id, type: 'payment' } });

    assert.equal(first.paymentStatus, PAYMENT_STATUS.PAID);
    assert.equal(second.paymentStatus, PAYMENT_STATUS.PAID);
    assert.equal(ledgers.length, 1);
    assert.equal(queuedTasks.length, 2);
    assert.equal(queuedTasks[0].dedupeKey, `order_payment_post_actions:${order.id}`);

    context.paymentIdempotencyService.shutdown();
});
