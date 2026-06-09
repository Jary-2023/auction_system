const {
    Order,
    Auction,
    AuctionItem,
    PaymentOrder,
    Shipment,
    UserAddress,
    User,
    WalletLedger,
    AfterSaleRequest,
    AfterSaleEvidence,
    EscrowOrder
} = require('../models');
const { PAYMENT_STATUS, SHIPPING_STATUS } = require('../constants');
const { HttpError } = require('../utils/httpError');
const { createNotification } = require('./notificationService');
const { writeAuditLog } = require('./auditService');
const { forfeitWinnerDeposit, releaseBidDepositHold, refreshBidDepositSnapshotByUserId } = require('./bidDepositHoldService');
const { applySellerNonShipmentPenalty } = require('./sellerDepositService');
const { ensureSettlementForOrder } = require('./financeWorkflowService');
const {
    getPaymentDeadlineAt,
    ensureEscrowOrderForOrder,
    markEscrowPaid
} = require('./escrowOrderService');

const ORDER_PAYMENT_DEADLINE_MS = 24 * 60 * 60 * 1000;

function getOrderPaymentDeadlineAt(order) {
    return getPaymentDeadlineAt(order);
}

function isOrderPaymentExpired(order) {
    return order.paymentStatus === PAYMENT_STATUS.PENDING
        && Date.now() > getOrderPaymentDeadlineAt(order).getTime();
}

async function expirePendingOrderIfNeeded(order) {
    if (!order || !isOrderPaymentExpired(order)) {
        return false;
    }

    order.paymentStatus = PAYMENT_STATUS.CANCELLED;
    await order.save();
    await forfeitWinnerDeposit(order.id, 'buyer_payment_timeout');
    await createNotification({
        userId: order.buyerId,
        title: '订单已超时',
        content: `订单 ${order.id} 超过支付时限，已扣除竞拍保证金。`,
        type: 'order'
    });
    return true;
}

function annotateOrderState(order) {
    if (!order) {
        return order;
    }

    const deadlineAt = getOrderPaymentDeadlineAt(order);
    if (typeof order.setDataValue === 'function') {
        order.setDataValue('paymentDeadlineAt', deadlineAt.toISOString());
    } else {
        order.paymentDeadlineAt = deadlineAt.toISOString();
    }

    return order;
}

async function createOrderFromAuction(auction) {
    if (!auction.highestBidderId) {
        return null;
    }

    const buyer = await User.findByPk(auction.highestBidderId);
    const [order] = await Order.findOrCreate({
        where: { auctionId: auction.id },
        defaults: {
            auctionId: auction.id,
            itemId: auction.itemId,
            buyerId: auction.highestBidderId,
            finalPrice: auction.currentPrice,
            paymentStatus: PAYMENT_STATUS.PENDING,
            shippingStatus: SHIPPING_STATUS.PENDING,
            sellerNote: '',
            receiverName: buyer?.displayName || `buyer_${auction.highestBidderId}`,
            receiverPhone: '13800000000',
            receiverAddress: '待买家补充默认收货地址'
        }
    });

    await PaymentOrder.findOrCreate({
        where: { orderId: order.id },
        defaults: {
            orderId: order.id,
            buyerId: order.buyerId,
            amount: Number(order.finalPrice || 0),
            status: 'pending',
            paymentChannel: 'mock_gateway',
            externalPaymentNo: `PAY-${order.id}-${Date.now()}`
        }
    });

    await ensureEscrowOrderForOrder({
        order,
        auction
    });

    await createNotification({
        userId: order.buyerId,
        title: '订单待付款',
        content: `您竞拍成功，订单 ${order.id} 已生成，当前状态为待付款，请尽快完成支付。`,
        type: 'order'
    });

    if (auction.sellerId) {
        await createNotification({
            userId: auction.sellerId,
            title: '买家待付款',
            content: `拍品 ${auction.title || auction.id} 已成交，订单 ${order.id} 正等待买家付款。`,
            type: 'order'
        });
    }

    return order;
}

async function getOrderOrThrow(orderId) {
    const order = await Order.findByPk(orderId, {
        include: [
            { model: Auction, as: 'auction', attributes: ['id', 'title', 'sellerId'] },
            { model: PaymentOrder, as: 'paymentOrder' },
            { model: EscrowOrder, as: 'escrowOrder' },
            { model: Shipment, as: 'shipment' },
            { model: AfterSaleRequest, as: 'afterSaleRequests', include: [{ model: AfterSaleEvidence, as: 'evidences' }] }
        ]
    });
    if (!order) {
        throw new HttpError(404, 'order not found', 'ORDER_NOT_FOUND');
    }
    await expirePendingOrderIfNeeded(order);
    return annotateOrderState(order);
}

async function listBuyerOrders(user) {
    const orders = await Order.findAll({
        where: { buyerId: user.id },
        include: [
            { model: Auction, as: 'auction', attributes: ['id', 'title'] },
            { model: AuctionItem, as: 'item', attributes: ['id', 'name'] },
            { model: User, as: 'buyer', attributes: ['id', 'username', 'displayName'] }
        ],
        order: [['createdAt', 'DESC']]
    });

    for (const order of orders) {
        // eslint-disable-next-line no-await-in-loop
        await expirePendingOrderIfNeeded(order);
    }

    return orders.map((order) => ({
        id: String(order.id),
        orderNo: `ORDER-${String(order.id).padStart(6, '0')}`,
        lotTitle: order.auction?.title || order.item?.name || '',
        buyer: order.buyer?.displayName || order.buyer?.username || '',
        amount: Number(order.finalPrice || 0).toFixed(2),
        status: order.paymentStatus === PAYMENT_STATUS.PENDING ? 'pending_payment' : 'sold',
        createdAt: order.createdAt,
        paymentStatus: order.paymentStatus,
        shippingStatus: order.shippingStatus,
        paymentDeadlineAt: getOrderPaymentDeadlineAt(order).toISOString()
    }));
}

async function payOrder(orderId, user, paymentToken, paymentIdempotencyService, paymentPostActionQueueService = null) {
    if (!paymentToken) {
        throw new HttpError(400, 'paymentToken is required', 'PAYMENT_TOKEN_REQUIRED');
    }

    const order = await getOrderOrThrow(orderId);
    if (user && Number(order.buyerId) !== Number(user.id)) {
        throw new HttpError(403, 'you can only pay your own order', 'ORDER_PAY_FORBIDDEN');
    }
    if (order.paymentStatus === PAYMENT_STATUS.CANCELLED || isOrderPaymentExpired(order)) {
        await expirePendingOrderIfNeeded(order);
        throw new HttpError(400, 'order payment has expired and the deposit has been forfeited', 'ORDER_PAYMENT_EXPIRED');
    }

    const result = await paymentIdempotencyService.withExecution(paymentToken, null, async ({ tokenRecord, transaction }) => {
        const lockedOrder = await Order.findByPk(order.id, {
            transaction,
            lock: transaction.LOCK.UPDATE
        });

        if (lockedOrder.paymentStatus !== PAYMENT_STATUS.PENDING) {
            throw new HttpError(400, 'order payment status is not payable', 'ORDER_NOT_PAYABLE');
        }

        const paymentOrder = await PaymentOrder.findOne({
            where: { orderId: lockedOrder.id },
            transaction,
            lock: transaction.LOCK.UPDATE
        });
        if (!paymentOrder) {
            throw new HttpError(404, 'payment order not found', 'PAYMENT_ORDER_NOT_FOUND');
        }
        if (paymentOrder.status === 'paid') {
            throw new HttpError(400, 'payment order already paid', 'PAYMENT_ALREADY_PAID');
        }

        lockedOrder.paymentStatus = PAYMENT_STATUS.PAID;
        paymentOrder.status = 'paid';
        paymentOrder.paidAt = new Date();
        await lockedOrder.save({ transaction });
        await paymentOrder.save({ transaction });

        await WalletLedger.create({
            userId: lockedOrder.buyerId,
            orderId: lockedOrder.id,
            paymentOrderId: paymentOrder.id,
            businessKey: `${tokenRecord.businessKey}:ledger`,
            type: 'payment',
            amount: Number(lockedOrder.finalPrice || 0),
            note: '订单支付完成'
        }, { transaction });

        await markEscrowPaid({
            order: lockedOrder,
            paymentOrder,
            businessKey: tokenRecord.businessKey,
            transaction
        });

        await releaseBidDepositHold({
            auctionId: lockedOrder.auctionId,
            userId: lockedOrder.buyerId,
            orderId: lockedOrder.id,
            reason: 'order_paid',
            transaction
        });

        await ensureSettlementForOrder(lockedOrder, {
            transaction,
            source: 'order_paid',
            occurredAt: paymentOrder.paidAt || new Date(),
            status: 'ready'
        });

        return {
            paymentOrderId: paymentOrder.id
        };
    });
    await refreshBidDepositSnapshotByUserId(order.buyerId);

    await createNotification({
        userId: order.buyerId,
        title: '支付成功',
        content: `订单 ${order.id} 支付成功。`,
        type: 'payment'
    });
    const queued = await paymentPostActionQueueService?.enqueue?.({
        type: 'order.payment.post_actions',
        dedupeKey: `order_payment_post_actions:${order.id}`,
        payload: {
            orderId: order.id,
            buyerId: order.buyerId,
            actorUserId: user?.id || null,
            paymentOrderId: result.paymentOrderId
        }
    });

    if (!queued) {
        await writeAuditLog({
            actorUserId: user?.id || null,
            action: 'order.pay',
            targetType: 'order',
            targetId: order.id,
            detail: { paymentOrderId: result.paymentOrderId }
        });
    }

    return getOrderOrThrow(order.id);
}

async function applyDefaultAddress(order, buyerId) {
    const address = await UserAddress.findOne({
        where: {
            userId: buyerId,
            isDefault: true
        }
    });
    if (address) {
        order.receiverName = address.receiverName;
        order.receiverPhone = address.receiverPhone;
        order.receiverAddress = [address.province, address.city, address.district, address.detailAddress].filter(Boolean).join(' ');
        await order.save();
    }
}

async function updateOrderFulfillment(orderId, payload, user) {
    const order = await Order.findByPk(orderId, {
        include: [
            { model: Auction, as: 'auction', attributes: ['id', 'title', 'sellerId'] },
            { model: PaymentOrder, as: 'paymentOrder' },
            { model: EscrowOrder, as: 'escrowOrder' },
            { model: Shipment, as: 'shipment' },
            { model: AfterSaleRequest, as: 'afterSaleRequests', include: [{ model: AfterSaleEvidence, as: 'evidences' }] }
        ]
    });
    if (!order) {
        throw new HttpError(404, 'order not found', 'ORDER_NOT_FOUND');
    }

    if (order.paymentStatus !== PAYMENT_STATUS.PAID) {
        throw new HttpError(400, 'order must be paid before fulfillment update', 'ORDER_NOT_PAID');
    }

    if (payload.shippingStatus && !Object.values(SHIPPING_STATUS).includes(payload.shippingStatus)) {
        throw new HttpError(400, 'invalid shipping status', 'INVALID_SHIPPING_STATUS');
    }

    if (Number(order.buyerId) && !order.receiverAddress) {
        await applyDefaultAddress(order, order.buyerId);
    }

    let shipment = order.shipment;
    if (!shipment) {
        shipment = await Shipment.create({
            orderId: order.id,
            courierCompany: '',
            trackingNo: '',
            status: 'pending'
        });
    }

    order.shippingStatus = payload.shippingStatus || order.shippingStatus;
    order.sellerNote = payload.sellerNote ?? order.sellerNote;
    order.receiverName = payload.receiverName ?? order.receiverName;
    order.receiverPhone = payload.receiverPhone ?? order.receiverPhone;
    order.receiverAddress = payload.receiverAddress ?? order.receiverAddress;

    shipment.courierCompany = payload.courierCompany ?? shipment.courierCompany;
    shipment.trackingNo = payload.trackingNo ?? shipment.trackingNo;
    shipment.status = payload.shippingStatus === SHIPPING_STATUS.DELIVERED ? 'delivered' : payload.shippingStatus === SHIPPING_STATUS.SHIPPED ? 'shipped' : shipment.status;
    shipment.shippedAt = payload.shippingStatus === SHIPPING_STATUS.SHIPPED && !shipment.shippedAt ? new Date() : shipment.shippedAt;
    shipment.deliveredAt = payload.shippingStatus === SHIPPING_STATUS.DELIVERED ? new Date() : shipment.deliveredAt;

    await order.save();
    await shipment.save();

    await createNotification({
        userId: order.buyerId,
        title: '订单物流更新',
        content: `订单 ${order.id} 物流状态已更新为 ${order.shippingStatus}。`,
        type: 'shipment'
    });
    await writeAuditLog({
        actorUserId: user?.id || null,
        action: 'order.fulfillment.update',
        targetType: 'order',
        targetId: order.id,
        detail: payload
    });

    return getOrderOrThrow(order.id);
}

async function createAfterSale(orderId, user, payload) {
    const order = await getOrderOrThrow(orderId);
    if (Number(order.buyerId) !== Number(user.id)) {
        throw new HttpError(403, 'you can only create after-sale request for your own order', 'AFTER_SALE_FORBIDDEN');
    }

    const request = await AfterSaleRequest.create({
        orderId: order.id,
        buyerId: user.id,
        type: String(payload?.type || 'seller_non_shipment'),
        reason: String(payload?.reason || '').trim(),
        status: 'arbitrating',
        resolution: '平台仲裁中，正在联系商家处理。'
    });

    if (Array.isArray(payload?.evidences)) {
        for (const evidence of payload.evidences) {
            // eslint-disable-next-line no-await-in-loop
            await AfterSaleEvidence.create({
                afterSaleRequestId: request.id,
                fileUrl: String(evidence?.fileUrl || '').trim(),
                fileType: String(evidence?.fileType || 'image').trim()
            });
        }
    }

    order.shippingStatus = SHIPPING_STATUS.AFTER_SALE;
    await order.save();

    await createNotification({
        userId: user.id,
        title: '售后申请已提交',
        content: `订单 ${order.id} 的售后申请已提交。`,
        type: 'after_sale'
    });
    await writeAuditLog({
        actorUserId: user.id,
        action: 'after_sale.create',
        targetType: 'order',
        targetId: order.id,
        detail: payload
    });

    return getOrderOrThrow(order.id);
}

async function reviewAfterSale(orderId, requestId, user, payload) {
    const request = await AfterSaleRequest.findOne({
        where: {
            id: requestId,
            orderId
        }
    });
    if (!request) {
        throw new HttpError(404, 'after-sale request not found', 'AFTER_SALE_NOT_FOUND');
    }

    request.status = String(payload?.status || 'arbitrating').trim();
    request.resolution = String(payload?.resolution || '').trim();
    await request.save();

    const order = await getOrderOrThrow(orderId);
    if (request.status === 'approved') {
        order.paymentStatus = PAYMENT_STATUS.REFUNDED;
        const paymentOrder = order.paymentOrder || await PaymentOrder.findOne({ where: { orderId: order.id } });
        if (paymentOrder) {
            paymentOrder.status = 'refunded';
            await paymentOrder.save();
        }
        await WalletLedger.create({
            userId: order.buyerId,
            orderId: order.id,
            paymentOrderId: paymentOrder?.id || null,
            type: 'refund',
            amount: Number(order.finalPrice || 0),
            note: '售后审核通过，订单退款'
        });
        await order.save();
    } else if (request.status === 'seller_penalty_pending_transfer') {
        await applySellerNonShipmentPenalty({
            order,
            afterSaleRequestId: request.id
        });
    }

    await createNotification({
        userId: request.buyerId,
        title: '售后申请已处理',
        content: `订单 ${order.id} 的售后状态更新为 ${request.status}。`,
        type: 'after_sale'
    });
    await writeAuditLog({
        actorUserId: user?.id || null,
        action: 'after_sale.review',
        targetType: 'after_sale',
        targetId: request.id,
        detail: payload
    });

    return getOrderOrThrow(order.id);
}

module.exports = {
    createOrderFromAuction,
    getOrderOrThrow,
    listBuyerOrders,
    payOrder,
    updateOrderFulfillment,
    createAfterSale,
    reviewAfterSale,
    forfeitWinnerDeposit
};
