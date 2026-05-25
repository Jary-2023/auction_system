const { Order } = require('../models');
const { PAYMENT_STATUS, SHIPPING_STATUS } = require('../constants');
const { HttpError } = require('../utils/httpError');

async function createOrderFromAuction(auction) {
    if (!auction.highestBidderId) {
        return null;
    }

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
            receiverName: `买家${auction.highestBidderId}`,
            receiverPhone: '13800000000',
            receiverAddress: '示例地址：待商家确认收货信息'
        }
    });

    return order;
}

async function payOrder(orderId) {
    const order = await Order.findByPk(orderId);
    if (!order) {
        throw new HttpError(404, 'order not found', 'ORDER_NOT_FOUND');
    }
    order.paymentStatus = PAYMENT_STATUS.PAID;
    await order.save();
    return order;
}

async function updateOrderFulfillment(orderId, payload) {
    const order = await Order.findByPk(orderId);
    if (!order) {
        throw new HttpError(404, 'order not found', 'ORDER_NOT_FOUND');
    }

    if (payload.shippingStatus && !Object.values(SHIPPING_STATUS).includes(payload.shippingStatus)) {
        throw new HttpError(400, 'invalid shipping status', 'INVALID_SHIPPING_STATUS');
    }

    order.shippingStatus = payload.shippingStatus || order.shippingStatus;
    order.sellerNote = payload.sellerNote ?? order.sellerNote;
    order.receiverName = payload.receiverName ?? order.receiverName;
    order.receiverPhone = payload.receiverPhone ?? order.receiverPhone;
    order.receiverAddress = payload.receiverAddress ?? order.receiverAddress;

    await order.save();
    return order;
}

module.exports = {
    createOrderFromAuction,
    payOrder,
    updateOrderFulfillment
};
