const { Op } = require('sequelize');
const { Auction, Order, SettlementStatement, User, WalletLedger, WithdrawRequest } = require('../models');
const { PAYMENT_STATUS } = require('../constants');
const { HttpError } = require('../utils/httpError');
const { createNotification } = require('./notificationService');
const { writeAuditLog } = require('./auditService');
const { assertSellerWithdrawAllowed } = require('./sellerDepositService');

function money(value) {
    return Number(value || 0);
}

function formatMoney(value) {
    return money(value).toFixed(2);
}

function buildSettlementBusinessKey(orderId, source = 'payment', occurredAt = null) {
    const timestamp = occurredAt instanceof Date
        ? occurredAt.getTime()
        : Number(occurredAt || Date.now());
    return `settlement:${orderId}:${source}:${timestamp}`;
}

function financeStatusLabel(status) {
    switch (String(status || '').toLowerCase()) {
        case 'pending':
            return '待审核';
        case 'approved':
            return '已审核';
        case 'paid':
            return '已打款';
        case 'rejected':
            return '已驳回';
        case 'ready':
            return '可结算';
        default:
            return status || '';
    }
}

async function getAvailableWithdrawAmount(userId) {
    const statements = await SettlementStatement.findAll({
        where: {
            sellerId: userId,
            status: 'ready'
        }
    });
    const approvedOrPaidRequests = await WithdrawRequest.findAll({
        where: {
            userId,
            status: {
                [Op.in]: ['pending', 'approved', 'paid']
            }
        }
    });

    const readyAmount = statements.reduce((sum, item) => sum + money(item.netAmount), 0);
    const frozenOrPaidAmount = approvedOrPaidRequests.reduce((sum, item) => sum + money(item.amount), 0);
    return Number((readyAmount - frozenOrPaidAmount).toFixed(2));
}

async function ensureSettlementForOrder(order, options = {}) {
    const transaction = options.transaction || null;
    const auction = options.auction || await Auction.findByPk(order.auctionId, { transaction });
    if (!auction) {
        return null;
    }
    const grossAmount = options.grossAmount !== undefined
        ? money(options.grossAmount)
        : money(order.finalPrice);
    const serviceFee = options.serviceFee !== undefined
        ? money(options.serviceFee)
        : Number((grossAmount * 0.05).toFixed(2));
    const netAmount = options.netAmount !== undefined
        ? money(options.netAmount)
        : Number((grossAmount - serviceFee).toFixed(2));
    const targetStatus = options.status
        || (order.paymentStatus === PAYMENT_STATUS.PAID ? 'ready' : 'pending');
    const source = String(options.source || 'payment');
    const occurredAt = options.occurredAt || new Date();
    const businessKey = String(options.businessKey || buildSettlementBusinessKey(order.id, source, occurredAt));

    const [statement] = await SettlementStatement.findOrCreate({
        where: { businessKey },
        defaults: {
            sellerId: auction.sellerId,
            businessKey,
            orderId: order.id,
            grossAmount,
            serviceFee,
            netAmount,
            status: targetStatus
        },
        transaction
    });

    return statement;
}

async function listSettlementStatements(user) {
    const where = {};
    if (user?.role === 'merchant_admin') {
        where.sellerId = user.id;
    }
    const statements = await SettlementStatement.findAll({
        where,
        include: [
            { model: User, as: 'seller', attributes: ['id', 'username', 'displayName'] },
            { model: Order, as: 'order' }
        ],
        order: [['createdAt', 'DESC']]
    });
    return statements.map((item) => ({
        id: String(item.id),
        seller: item.seller?.displayName || item.seller?.username || '',
        orderNo: `ORDER-${String(item.orderId).padStart(6, '0')}`,
        grossAmount: formatMoney(item.grossAmount),
        serviceFee: formatMoney(item.serviceFee),
        netAmount: formatMoney(item.netAmount),
        status: item.status,
        createdAt: item.createdAt
    }));
}

async function getFinanceSummary(user) {
    const availableWithdrawAmount = await getAvailableWithdrawAmount(user.id);
    const statements = await SettlementStatement.findAll({
        where: { sellerId: user.id }
    });
    const withdrawRequests = await WithdrawRequest.findAll({
        where: { userId: user.id }
    });

    const totalSettled = statements.reduce((sum, item) => sum + money(item.netAmount), 0);
    const pendingSettlement = statements
        .filter((item) => item.status !== 'ready')
        .reduce((sum, item) => sum + money(item.netAmount), 0);
    const totalWithdrawn = withdrawRequests
        .filter((item) => item.status === 'paid')
        .reduce((sum, item) => sum + money(item.amount), 0);
    const pendingWithdraw = withdrawRequests
        .filter((item) => ['pending', 'approved'].includes(String(item.status)))
        .reduce((sum, item) => sum + money(item.amount), 0);

    return [
        { title: '可提现余额', value: formatMoney(availableWithdrawAmount), trend: `已提现 ${formatMoney(totalWithdrawn)}` },
        { title: '累计可结算', value: formatMoney(totalSettled), trend: `待结算 ${formatMoney(pendingSettlement)}` },
        { title: '提现处理中', value: formatMoney(pendingWithdraw), trend: '待审核与待打款' },
        { title: '提现次数', value: String(withdrawRequests.length), trend: `已打款 ${withdrawRequests.filter((item) => item.status === 'paid').length}` }
    ];
}

async function bootstrapSettlements() {
    const paidOrders = await Order.findAll({
        where: {
            paymentStatus: { [Op.in]: [PAYMENT_STATUS.PAID, PAYMENT_STATUS.REFUNDED] }
        }
    });
    for (const order of paidOrders) {
        // eslint-disable-next-line no-await-in-loop
        await ensureSettlementForOrder(order, {
            source: 'order_paid',
            occurredAt: order.updatedAt || order.createdAt || new Date(),
            status: order.paymentStatus === PAYMENT_STATUS.PAID ? 'ready' : 'pending'
        });
    }
}

async function listWithdrawRequests(user) {
    const where = {};
    if (user?.role === 'merchant_admin') {
        where.userId = user.id;
    }
    const requests = await WithdrawRequest.findAll({
        where,
        include: [
            { model: User, as: 'user', attributes: ['id', 'username', 'displayName'] },
            { model: User, as: 'reviewer', attributes: ['id', 'username', 'displayName'] }
        ],
        order: [['createdAt', 'DESC']]
    });
    return requests.map((item) => ({
        id: String(item.id),
        merchant: item.user?.displayName || item.user?.username || '',
        amount: formatMoney(item.amount),
        status: item.status,
        bankAccountName: item.bankAccountName,
        bankAccountNo: item.bankAccountNo,
        reviewNote: item.reviewNote,
        createdAt: item.createdAt
    }));
}

async function createWithdrawRequest(user, payload) {
    await assertSellerWithdrawAllowed(user.id);

    const amount = money(payload?.amount);
    if (amount <= 0) {
        throw new HttpError(400, 'withdraw amount must be greater than 0', 'WITHDRAW_AMOUNT_INVALID');
    }

    const availableWithdrawAmount = await getAvailableWithdrawAmount(user.id);
    if (amount > availableWithdrawAmount) {
        const error = new HttpError(400, `withdraw amount exceeds available balance: ${formatMoney(availableWithdrawAmount)}`, 'WITHDRAW_AMOUNT_EXCEEDS_AVAILABLE');
        error.details = {
            requestedAmount: Number(amount.toFixed(2)),
            availableWithdrawAmount
        };
        throw error;
    }

    const request = await WithdrawRequest.create({
        userId: user.id,
        amount,
        status: 'pending',
        bankAccountName: String(payload?.bankAccountName || '').trim(),
        bankAccountNo: String(payload?.bankAccountNo || '').trim()
    });

    await createNotification({
        userId: user.id,
        title: '提现申请已提交',
        content: `提现申请 ${request.id} 已提交审核。`,
        type: 'finance'
    });
    await writeAuditLog({
        actorUserId: user.id,
        action: 'withdraw.create',
        targetType: 'withdraw_request',
        targetId: request.id,
        detail: payload
    });

    return request;
}

async function reviewWithdrawRequest(adminUser, requestId, payload) {
    const request = await WithdrawRequest.findByPk(requestId);
    if (!request) {
        throw new HttpError(404, 'withdraw request not found', 'WITHDRAW_REQUEST_NOT_FOUND');
    }

    const nextStatus = String(payload?.status || '').trim();
    if (!['approved', 'rejected', 'paid'].includes(nextStatus)) {
        throw new HttpError(400, 'withdraw status must be approved, rejected or paid', 'WITHDRAW_STATUS_INVALID');
    }

    request.status = nextStatus;
    request.reviewedBy = adminUser.id;
    request.reviewNote = String(payload?.reviewNote || '').trim();
    await request.save();

    if (nextStatus === 'paid') {
        await WalletLedger.create({
            userId: request.userId,
            type: 'withdraw',
            amount: -money(request.amount),
            note: `提现申请 ${request.id} 已打款`
        });
    }

    await createNotification({
        userId: request.userId,
        title: '提现申请状态更新',
        content: `提现申请 ${request.id} 状态已更新为 ${financeStatusLabel(request.status)}。`,
        type: 'finance'
    });
    await writeAuditLog({
        actorUserId: adminUser.id,
        action: 'withdraw.review',
        targetType: 'withdraw_request',
        targetId: request.id,
        detail: payload
    });

    return request;
}

module.exports = {
    ensureSettlementForOrder,
    getFinanceSummary,
    listSettlementStatements,
    bootstrapSettlements,
    listWithdrawRequests,
    createWithdrawRequest,
    reviewWithdrawRequest
};
