const { sequelize, User, BidDepositHold, DepositLedger, Order } = require('../models');
const { HttpError } = require('../utils/httpError');
const { markBuyerDefault } = require('./escrowOrderService');
const { bidDepositSnapshotKey } = require('./cacheKeys');
const { getCacheService } = require('./cacheLocator');

const BID_DEPOSIT_RATE = 0.07;
const BID_DEPOSIT_WARNING_THRESHOLD = 0.8;

function getHoldAmountForBidPrice(bidPrice) {
    return Math.max(0, Number((Number(bidPrice || 0) * BID_DEPOSIT_RATE).toFixed(2)));
}

function getHoldAmountForAuction(auction) {
    return getHoldAmountForBidPrice(auction?.currentPrice || auction?.startingPrice || 0);
}

async function getBidDepositHoldRecord({ auctionId, userId, transaction = null }) {
    return BidDepositHold.findOne({
        where: {
            auctionId,
            userId
        },
        transaction,
        lock: transaction ? transaction.LOCK.UPDATE : undefined
    });
}

async function assertBidDepositCapacity({ auctionId, userId, targetBidPrice, transaction = null }) {
    const requiredDeposit = getHoldAmountForBidPrice(targetBidPrice);
    const user = await User.findByPk(userId, {
        transaction,
        lock: transaction ? transaction.LOCK.UPDATE : undefined
    });

    if (!user) {
        throw new HttpError(404, 'user not found', 'USER_NOT_FOUND');
    }

    const existingHold = auctionId ? await getBidDepositHoldRecord({ auctionId, userId, transaction }) : null;
    const reusableFrozenAmount = existingHold?.status === 'FROZEN' ? Number(existingHold.amount || 0) : 0;
    const currentDepositBalance = Number(user.bidDepositBalance || 0);
    const availableForThisBid = currentDepositBalance + reusableFrozenAmount;
    const usageRate = availableForThisBid > 0 ? requiredDeposit / availableForThisBid : 1;
    const warning = requiredDeposit > 0 && usageRate >= BID_DEPOSIT_WARNING_THRESHOLD
        ? {
            code: 'BID_DEPOSIT_LOW_BALANCE',
            requiredDeposit,
            currentDepositBalance,
            reusableFrozenAmount,
            availableForThisBid,
            usageRate: Number(usageRate.toFixed(4)),
            warningThreshold: BID_DEPOSIT_WARNING_THRESHOLD
        }
        : null;

    if (availableForThisBid < requiredDeposit) {
        const error = new HttpError(403, 'current bid deposit is insufficient for this bid', 'BID_DEPOSIT_AVAILABLE_INSUFFICIENT');
        error.details = {
            requiredDeposit,
            currentDepositBalance,
            currentFrozenAmount: Number(user.bidDepositFrozenAmount || 0),
            reusableFrozenAmount,
            availableForThisBid,
            usageRate: Number(usageRate.toFixed(4)),
            warningThreshold: BID_DEPOSIT_WARNING_THRESHOLD
        };
        throw error;
    }

    return {
        user,
        existingHold,
        requiredDeposit,
        currentDepositBalance,
        currentFrozenAmount: Number(user.bidDepositFrozenAmount || 0),
        reusableFrozenAmount,
        availableForThisBid,
        usageRate: Number(usageRate.toFixed(4)),
        warning
    };
}

async function getBidDepositSnapshot(cacheService, userId) {
    if (!cacheService || !userId) {
        return null;
    }
    return cacheService.getJson(bidDepositSnapshotKey(userId), null, {
        preferPrimary: true,
        useLocalCache: true,
        localTtlMs: 500
    });
}

async function saveBidDepositSnapshot(cacheService, user) {
    if (!cacheService || !user?.id) {
        return null;
    }
    const snapshot = {
        userId: Number(user.id),
        bidDepositBalance: Number(user.bidDepositBalance || 0),
        bidDepositFrozenAmount: Number(user.bidDepositFrozenAmount || 0),
        updatedAt: new Date().toISOString()
    };
    await cacheService.setJson(bidDepositSnapshotKey(user.id), snapshot, 30, {
        preferPrimary: true,
        useLocalCache: true,
        localTtlMs: 500
    });
    return snapshot;
}

async function refreshBidDepositSnapshotByUserId(userId, cacheService = getCacheService()) {
    if (!cacheService || !userId) {
        return null;
    }
    const user = await User.findByPk(userId);
    if (!user) {
        return null;
    }
    return saveBidDepositSnapshot(cacheService, user);
}

async function freezeOrReuseBidDepositHold({ auctionId, userId, amount, reason = 'leading_bid', transaction = null }) {
    const numericAmount = Number(amount || 0);
    if (numericAmount <= 0) {
        return null;
    }

    const user = await User.findByPk(userId, {
        transaction,
        lock: transaction ? transaction.LOCK.UPDATE : undefined
    });
    if (!user) {
        throw new HttpError(404, 'user not found', 'USER_NOT_FOUND');
    }

    let hold = await getBidDepositHoldRecord({ auctionId, userId, transaction });

    if (hold?.status === 'FROZEN' && Number(hold.amount || 0) === numericAmount) {
        return hold;
    }

    if (hold?.status === 'FROZEN') {
        user.bidDepositBalance = Number(user.bidDepositBalance || 0) + Number(hold.amount || 0);
        user.bidDepositFrozenAmount = Math.max(0, Number(user.bidDepositFrozenAmount || 0) - Number(hold.amount || 0));
        await DepositLedger.create({
            userId,
            orderId: null,
            businessKey: `hold:${auctionId}:${userId}:release-before-freeze:${Date.now()}`,
            type: 'release',
            amount: Number(hold.amount || 0),
            balanceAfter: Number(user.bidDepositBalance || 0),
            note: `release previous leading bid deposit auction=${auctionId}`
        }, { transaction });
    }

    if (Number(user.bidDepositBalance || 0) < numericAmount) {
        const error = new HttpError(403, 'current bid deposit is insufficient for this bid', 'BID_DEPOSIT_AVAILABLE_INSUFFICIENT');
        error.details = {
            requiredDeposit: numericAmount,
            currentDepositBalance: Number(user.bidDepositBalance || 0),
            currentFrozenAmount: Number(user.bidDepositFrozenAmount || 0)
        };
        throw error;
    }

    user.bidDepositBalance = Number(user.bidDepositBalance || 0) - numericAmount;
    user.bidDepositFrozenAmount = Number(user.bidDepositFrozenAmount || 0) + numericAmount;
    await user.save({ transaction });

    if (hold) {
        hold.amount = numericAmount;
        hold.status = 'FROZEN';
        hold.reason = reason;
        hold.orderId = null;
        hold.releasedAt = null;
        hold.forfeitedAt = null;
        await hold.save({ transaction });
    } else {
        hold = await BidDepositHold.create({
            auctionId,
            userId,
            amount: numericAmount,
            status: 'FROZEN',
            reason
        }, { transaction });
    }

    await DepositLedger.create({
        userId,
        orderId: null,
        businessKey: `hold:${auctionId}:${userId}:freeze:${Date.now()}`,
        type: 'freeze',
        amount: numericAmount,
        balanceAfter: Number(user.bidDepositBalance || 0),
        note: `freeze leading bid deposit auction=${auctionId}`
    }, { transaction });

    if (!transaction) {
        await saveBidDepositSnapshot(getCacheService(), user);
    }

    return hold;
}

async function releaseBidDepositHold({ auctionId, userId, orderId = null, reason = 'outbid', transaction = null }) {
    const hold = await getBidDepositHoldRecord({ auctionId, userId, transaction });

    if (!hold || hold.status !== 'FROZEN') {
        return hold;
    }

    const user = await User.findByPk(userId, {
        transaction,
        lock: transaction ? transaction.LOCK.UPDATE : undefined
    });

    user.bidDepositBalance = Number(user.bidDepositBalance || 0) + Number(hold.amount || 0);
    user.bidDepositFrozenAmount = Math.max(0, Number(user.bidDepositFrozenAmount || 0) - Number(hold.amount || 0));
    await user.save({ transaction });

    hold.status = 'RELEASED';
    hold.orderId = orderId;
    hold.reason = reason;
    hold.releasedAt = new Date();
    await hold.save({ transaction });

    await DepositLedger.create({
        userId,
        orderId,
        businessKey: `hold:${auctionId}:${userId}:release:${Date.now()}`,
        type: 'release',
        amount: Number(hold.amount || 0),
        balanceAfter: Number(user.bidDepositBalance || 0),
        note: `release bid deposit auction=${auctionId}`
    }, { transaction });

    if (!transaction) {
        await saveBidDepositSnapshot(getCacheService(), user);
    }

    return hold;
}

async function forfeitBidDepositHold({ auctionId, userId, orderId = null, reason = 'buyer_default', transaction = null }) {
    const hold = await getBidDepositHoldRecord({ auctionId, userId, transaction });

    if (!hold || hold.status !== 'FROZEN') {
        return hold;
    }

    const user = await User.findByPk(userId, {
        transaction,
        lock: transaction ? transaction.LOCK.UPDATE : undefined
    });

    user.bidDepositFrozenAmount = Math.max(0, Number(user.bidDepositFrozenAmount || 0) - Number(hold.amount || 0));
    await user.save({ transaction });

    hold.status = 'FORFEITED';
    hold.orderId = orderId;
    hold.reason = reason;
    hold.forfeitedAt = new Date();
    await hold.save({ transaction });

    await DepositLedger.create({
        userId,
        orderId,
        businessKey: `hold:${auctionId}:${userId}:forfeit:${Date.now()}`,
        type: 'forfeit',
        amount: Number(hold.amount || 0),
        balanceAfter: Number(user.bidDepositBalance || 0),
        note: `forfeit bid deposit auction=${auctionId}`
    }, { transaction });

    if (orderId) {
        await markBuyerDefault({
            order: { id: orderId, auctionId, buyerId: userId },
            amount: Number(hold.amount || 0),
            businessKey: `hold:${auctionId}:${userId}:forfeit:${orderId}:${reason}`,
            transaction
        });
    }

    if (!transaction) {
        await saveBidDepositSnapshot(getCacheService(), user);
    }

    return hold;
}

async function switchLeadingBidDepositHold({ auctionId, previousUserId = null, nextUserId, nextBidPrice, transaction = null }) {
    if (previousUserId) {
        await releaseBidDepositHold({
            auctionId,
            userId: previousUserId,
            reason: previousUserId === nextUserId ? 'self_overbid_reprice' : 'outbid',
            transaction
        });
    }

    return freezeOrReuseBidDepositHold({
        auctionId,
        userId: nextUserId,
        amount: getHoldAmountForBidPrice(nextBidPrice),
        reason: previousUserId === nextUserId ? 'self_overbid' : 'leading_bid',
        transaction
    });
}

async function forfeitWinnerDeposit(orderId, reason = 'buyer_default') {
    const hold = await sequelize.transaction(async (transaction) => {
        const order = await Order.findByPk(orderId, {
            transaction,
            lock: transaction.LOCK.UPDATE
        });
        if (!order) {
            throw new HttpError(404, 'order not found', 'ORDER_NOT_FOUND');
        }
        return forfeitBidDepositHold({
            auctionId: order.auctionId,
            userId: order.buyerId,
            orderId: order.id,
            reason,
            transaction
        });
    });
    if (hold?.userId) {
        await refreshBidDepositSnapshotByUserId(hold.userId);
    }
    return hold;
}

module.exports = {
    BID_DEPOSIT_RATE,
    BID_DEPOSIT_WARNING_THRESHOLD,
    getHoldAmountForAuction,
    getHoldAmountForBidPrice,
    getBidDepositSnapshot,
    saveBidDepositSnapshot,
    refreshBidDepositSnapshotByUserId,
    assertBidDepositCapacity,
    freezeOrReuseBidDepositHold,
    releaseBidDepositHold,
    forfeitBidDepositHold,
    switchLeadingBidDepositHold,
    forfeitWinnerDeposit
};
