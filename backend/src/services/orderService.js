const { Order } = require('../models');
const { PAYMENT_STATUS } = require('../constants');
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
            paymentStatus: PAYMENT_STATUS.PENDING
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

module.exports = {
    createOrderFromAuction,
    payOrder
};
