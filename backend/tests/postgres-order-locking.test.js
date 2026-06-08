const test = require('node:test');
const assert = require('node:assert/strict');

const { preparePostgresTestDatabase } = require('./helpers/postgres-test-bootstrap');

let sequelize;
let models;
let constants;

test.before(async () => {
    ({ sequelize } = await preparePostgresTestDatabase());
    models = require('../src/models');
    constants = require('../src/constants');
});

test.after(async () => {
    if (sequelize) {
        await sequelize.close();
    }
});

async function buildOrderFixture() {
    const buyer = await models.User.create({
        username: `lock_buyer_${Date.now()}`,
        displayName: 'Lock Buyer',
        role: constants.USER_ROLES.USER
    });

    const seller = await models.User.create({
        username: `lock_seller_${Date.now()}`,
        displayName: 'Lock Seller',
        role: constants.USER_ROLES.MERCHANT_ADMIN,
        sellerDepositPaid: true,
        sellerDepositAmount: 50000
    });

    const item = await models.AuctionItem.create({
        sellerId: seller.id,
        name: 'Lock Lot',
        imageUrl: '',
        imageUrls: [],
        description: 'lock lot'
    });

    const auction = await models.Auction.create({
        liveRoomId: `lock-room-${Date.now()}`,
        liveRoomTitle: 'Lock Room',
        autoStartNextLotEnabled: false,
        autoStartNextLotDelaySeconds: 5,
        lotOrder: 1,
        itemId: item.id,
        sellerId: seller.id,
        title: 'Lock Auction',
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
        receiverName: 'Lock Buyer',
        receiverPhone: '13800000000',
        receiverAddress: 'Lock Address'
    });

    return { order };
}

function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

test('postgres: second transaction observes committed value after first transaction releases row lock', { concurrency: false }, async () => {
    const { order } = await buildOrderFixture();
    const tx1 = await sequelize.transaction();
    const tx2 = await sequelize.transaction();

    try {
        const lockedOrder = await models.Order.findByPk(order.id, {
            transaction: tx1,
            lock: tx1.LOCK.UPDATE
        });
        lockedOrder.paymentStatus = constants.PAYMENT_STATUS.PAID;
        await lockedOrder.save({ transaction: tx1 });

        await tx1.commit();

        const row = await models.Order.findByPk(order.id, {
            transaction: tx2,
            lock: tx2.LOCK.UPDATE
        });
        const observedStatus = row.paymentStatus;
        await tx2.commit();
        assert.equal(observedStatus, constants.PAYMENT_STATUS.PAID);
    } catch (error) {
        await tx1.rollback().catch(() => {});
        await tx2.rollback().catch(() => {});
        throw error;
    }
});
