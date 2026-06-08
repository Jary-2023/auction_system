const { Op } = require('sequelize');
const { DepositLedger, Order, Auction, User } = require('../models');
const { PAYMENT_STATUS, SHIPPING_STATUS } = require('../constants');
const { HttpError } = require('../utils/httpError');
const { markSellerPenaltyRefund } = require('./escrowOrderService');

const MIN_SELLER_DEPOSIT = 50000;
const SELLER_COMPENSATION_RATE = 0.07;

function getSellerDepositShortfall(amount) {
    return Math.max(0, MIN_SELLER_DEPOSIT - Number(amount || 0));
}

function buildDepositErrorDetails(user, action) {
    const currentAmount = Number(user?.sellerDepositAmount || 0);
    return {
        action,
        requiredAmount: MIN_SELLER_DEPOSIT,
        currentAmount,
        shortfallAmount: getSellerDepositShortfall(currentAmount),
        redirectPath: '/merchant-apply'
    };
}

async function resolveSellerUser(userOrId, transaction = null) {
    if (userOrId && typeof userOrId === 'object' && 'id' in userOrId) {
        if (transaction) {
            return User.findByPk(userOrId.id, {
                transaction,
                lock: transaction.LOCK.UPDATE
            });
        }
        return userOrId;
    }

    return User.findByPk(userOrId, {
        transaction,
        lock: transaction ? transaction.LOCK.UPDATE : undefined
    });
}

async function assertSellerDepositQualified(userOrId, action = 'merchant_action', transaction = null) {
    const user = await resolveSellerUser(userOrId, transaction);
    if (!user) {
        throw new HttpError(404, 'user not found', 'USER_NOT_FOUND');
    }

    if (Number(user.sellerDepositAmount || 0) < MIN_SELLER_DEPOSIT) {
        const error = new HttpError(403, 'seller deposit is below the required minimum', 'SELLER_DEPOSIT_INSUFFICIENT');
        error.details = buildDepositErrorDetails(user, action);
        throw error;
    }

    return user;
}

async function assertSellerWithdrawAllowed(userId) {
    await assertSellerDepositQualified(userId, 'withdraw');

    const pendingShipmentCount = await Order.count({
        where: {
            paymentStatus: PAYMENT_STATUS.PAID,
            shippingStatus: {
                [Op.in]: [SHIPPING_STATUS.PENDING, SHIPPING_STATUS.PREPARING]
            }
        },
        include: [{
            model: Auction,
            as: 'auction',
            where: { sellerId: userId },
            attributes: []
        }]
    });

    if (pendingShipmentCount > 0) {
        const error = new HttpError(403, 'seller deposit cannot be withdrawn while there are orders pending shipment', 'SELLER_WITHDRAW_BLOCKED');
        error.details = {
            pendingShipmentOrderCount: pendingShipmentCount
        };
        throw error;
    }
}

async function applySellerNonShipmentPenalty({ order, afterSaleRequestId = null, transaction = null }) {
    const targetOrder = order?.id
        ? order
        : await Order.findByPk(order, {
            transaction,
            lock: transaction ? transaction.LOCK.UPDATE : undefined,
            include: [{
                model: Auction,
                as: 'auction',
                attributes: ['id', 'sellerId', 'title']
            }]
        });

    if (!targetOrder) {
        throw new HttpError(404, 'order not found', 'ORDER_NOT_FOUND');
    }
    if (!targetOrder.auction?.sellerId) {
        throw new HttpError(400, 'seller information is missing on the order', 'SELLER_NOT_FOUND_FOR_ORDER');
    }

    const seller = await User.findByPk(targetOrder.auction.sellerId, {
        transaction,
        lock: transaction ? transaction.LOCK.UPDATE : undefined
    });
    if (!seller) {
        throw new HttpError(404, 'seller not found', 'USER_NOT_FOUND');
    }

    const penaltyAmount = Number((Number(targetOrder.finalPrice || 0) * SELLER_COMPENSATION_RATE).toFixed(2));
    seller.sellerDepositAmount = Math.max(0, Number(seller.sellerDepositAmount || 0) - penaltyAmount);
    seller.sellerDepositPaid = Number(seller.sellerDepositAmount || 0) > 0;
    await seller.save({ transaction });

    await DepositLedger.create({
        userId: seller.id,
        orderId: targetOrder.id,
        businessKey: `seller_penalty:${targetOrder.id}:${afterSaleRequestId || 'manual'}`,
        type: 'seller_penalty',
        amount: -penaltyAmount,
        balanceAfter: Number(seller.sellerDepositAmount || 0),
        note: `seller non-shipment penalty order=${targetOrder.id}`
    }, { transaction });

    targetOrder.paymentStatus = PAYMENT_STATUS.REFUNDED;
    targetOrder.shippingStatus = SHIPPING_STATUS.AFTER_SALE;
    await targetOrder.save({ transaction });

    await markSellerPenaltyRefund({
        order: targetOrder,
        buyerId: targetOrder.buyerId,
        penaltyAmount,
        businessKey: `seller_penalty:${targetOrder.id}:${afterSaleRequestId || 'manual'}`,
        transaction
    });

    return {
        sellerId: seller.id,
        orderId: targetOrder.id,
        penaltyAmount,
        currentSellerDepositAmount: Number(seller.sellerDepositAmount || 0),
        shortfallAmount: getSellerDepositShortfall(seller.sellerDepositAmount)
    };
}

module.exports = {
    MIN_SELLER_DEPOSIT,
    SELLER_COMPENSATION_RATE,
    getSellerDepositShortfall,
    assertSellerDepositQualified,
    assertSellerWithdrawAllowed,
    applySellerNonShipmentPenalty
};
