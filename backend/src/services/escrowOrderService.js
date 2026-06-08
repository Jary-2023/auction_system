const { EscrowOrder, BidDepositHold } = require('../models');
const { PAYMENT_STATUS, SHIPPING_STATUS } = require('../constants');
const { recordEscrowCredit, recordEscrowDebit, recordPenaltyCredit } = require('./platformAccountService');
const { ensureSettlementForOrder } = require('./financeWorkflowService');

const ESCROW_STATUS = {
    PENDING_PAYMENT: 'PENDING_PAYMENT',
    HELD: 'HELD',
    RELEASED_TO_SELLER: 'RELEASED_TO_SELLER',
    REFUNDED_TO_BUYER: 'REFUNDED_TO_BUYER',
    CANCELLED_BUYER_DEFAULT: 'CANCELLED_BUYER_DEFAULT',
    DISPUTED: 'DISPUTED'
};

const DEPOSIT_STATUS = {
    FROZEN: 'FROZEN',
    RELEASED: 'RELEASED',
    FORFEITED: 'FORFEITED'
};

const ORDER_PAYMENT_DEADLINE_MS = 24 * 60 * 60 * 1000;
const ORDER_SHIPPING_DEADLINE_MS = 7 * 24 * 60 * 60 * 1000;

function getPaymentDeadlineAt(order) {
    return new Date(new Date(order.createdAt).getTime() + ORDER_PAYMENT_DEADLINE_MS);
}

function getShippingDeadlineAt(paidAt = new Date()) {
    return new Date(new Date(paidAt).getTime() + ORDER_SHIPPING_DEADLINE_MS);
}

async function ensureEscrowOrderForOrder({ order, auction, transaction = null }) {
    const hold = await BidDepositHold.findOne({
        where: {
            auctionId: order.auctionId,
            userId: order.buyerId
        },
        transaction
    });

    const [escrowOrder] = await EscrowOrder.findOrCreate({
        where: { orderId: order.id },
        defaults: {
            orderId: order.id,
            auctionId: order.auctionId,
            itemId: order.itemId,
            buyerId: order.buyerId,
            sellerId: auction?.sellerId || null,
            finalPrice: Number(order.finalPrice || 0),
            buyerDepositAmount: Number(hold?.amount || 0),
            sellerDepositAmount: 0,
            paidAmount: 0,
            escrowAmount: 0,
            platformPenaltyAmount: 0,
            paymentStatus: order.paymentStatus,
            shippingStatus: order.shippingStatus,
            escrowStatus: ESCROW_STATUS.PENDING_PAYMENT,
            depositStatus: hold?.status || DEPOSIT_STATUS.FROZEN,
            settlementStatus: 'PENDING',
            paymentDeadlineAt: getPaymentDeadlineAt(order)
        },
        transaction
    });

    return escrowOrder;
}

async function markEscrowPaid({
    order,
    paymentOrder,
    businessKey,
    transaction
}) {
    const escrowOrder = await EscrowOrder.findOne({
        where: { orderId: order.id },
        transaction,
        lock: transaction.LOCK.UPDATE
    });

    if (!escrowOrder) {
        return null;
    }

    if (escrowOrder.escrowStatus === ESCROW_STATUS.HELD) {
        return escrowOrder;
    }

    const paidAt = paymentOrder?.paidAt || new Date();
    escrowOrder.paymentStatus = PAYMENT_STATUS.PAID;
    escrowOrder.shippingStatus = order.shippingStatus || SHIPPING_STATUS.PENDING;
    escrowOrder.paidAmount = Number(order.finalPrice || 0);
    escrowOrder.escrowAmount = Number(order.finalPrice || 0);
    escrowOrder.escrowStatus = ESCROW_STATUS.HELD;
    escrowOrder.depositStatus = DEPOSIT_STATUS.RELEASED;
    escrowOrder.paidAt = paidAt;
    escrowOrder.escrowHeldAt = paidAt;
    escrowOrder.shippingDeadlineAt = getShippingDeadlineAt(paidAt);
    await escrowOrder.save({ transaction });

    await recordEscrowCredit({
        orderId: order.id,
        userId: order.buyerId,
        businessKey: `${businessKey}:platform_escrow`,
        type: 'buyer_payment_held',
        amount: Number(order.finalPrice || 0),
        note: `buyer payment held in platform escrow order=${order.id}`,
        transaction
    });

    return escrowOrder;
}

async function markBuyerDefault({ order, amount, businessKey, transaction }) {
    const escrowOrder = await EscrowOrder.findOne({
        where: { orderId: order.id },
        transaction,
        lock: transaction.LOCK.UPDATE
    });
    if (!escrowOrder) {
        return null;
    }

    escrowOrder.paymentStatus = PAYMENT_STATUS.CANCELLED;
    escrowOrder.escrowStatus = ESCROW_STATUS.CANCELLED_BUYER_DEFAULT;
    escrowOrder.depositStatus = DEPOSIT_STATUS.FORFEITED;
    escrowOrder.platformPenaltyAmount = Number((Number(escrowOrder.platformPenaltyAmount || 0) + Number(amount || 0)).toFixed(2));
    escrowOrder.cancelledAt = new Date();
    await escrowOrder.save({ transaction });

    if (Number(amount || 0) > 0) {
        await recordPenaltyCredit({
            orderId: order.id,
            userId: order.buyerId,
            businessKey: `${businessKey}:platform_penalty`,
            type: 'buyer_deposit_forfeit',
            amount,
            note: `buyer deposit forfeited order=${order.id}`,
            transaction
        });

        await ensureSettlementForOrder(order, {
            transaction,
            source: 'buyer_default_deposit',
            occurredAt: escrowOrder.cancelledAt || new Date(),
            grossAmount: Number(amount || 0),
            serviceFee: 0,
            netAmount: Number(amount || 0),
            status: 'ready'
        });
        escrowOrder.settlementStatus = 'READY';
        await escrowOrder.save({ transaction });
    }

    return escrowOrder;
}

async function markSellerPenaltyRefund({
    order,
    buyerId,
    penaltyAmount,
    businessKey,
    transaction
}) {
    const escrowOrder = await EscrowOrder.findOne({
        where: { orderId: order.id },
        transaction,
        lock: transaction.LOCK.UPDATE
    });
    if (!escrowOrder) {
        return null;
    }

    escrowOrder.paymentStatus = PAYMENT_STATUS.REFUNDED;
    escrowOrder.escrowStatus = ESCROW_STATUS.REFUNDED_TO_BUYER;
    escrowOrder.platformPenaltyAmount = Number((Number(escrowOrder.platformPenaltyAmount || 0) + Number(penaltyAmount || 0)).toFixed(2));
    escrowOrder.refundedAt = new Date();
    await escrowOrder.save({ transaction });

    if (Number(escrowOrder.escrowAmount || 0) > 0) {
        await recordEscrowDebit({
            orderId: order.id,
            userId: buyerId,
            businessKey: `${businessKey}:escrow_refund`,
            type: 'buyer_refund',
            amount: Number(escrowOrder.escrowAmount || 0),
            note: `refund escrow to buyer order=${order.id}`,
            transaction
        });
    }

    if (Number(penaltyAmount || 0) > 0) {
        await recordPenaltyCredit({
            orderId: order.id,
            userId: buyerId,
            businessKey: `${businessKey}:seller_penalty`,
            type: 'seller_non_shipment_penalty',
            amount: penaltyAmount,
            note: `seller non-shipment penalty order=${order.id}`,
            transaction
        });
    }

    return escrowOrder;
}

module.exports = {
    ESCROW_STATUS,
    DEPOSIT_STATUS,
    ORDER_PAYMENT_DEADLINE_MS,
    ORDER_SHIPPING_DEADLINE_MS,
    getPaymentDeadlineAt,
    getShippingDeadlineAt,
    ensureEscrowOrderForOrder,
    markEscrowPaid,
    markBuyerDefault,
    markSellerPenaltyRefund
};
