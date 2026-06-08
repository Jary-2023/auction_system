const { User, MerchantProfile, ContentReviewTask, WithdrawRequest, AfterSaleRequest } = require('../models');
const { HttpError } = require('../utils/httpError');
const { reviewSellerApplication } = require('./accountService');
const { writeAuditLog } = require('./auditService');
const { forfeitWinnerDeposit, reviewAfterSale } = require('./orderService');

async function listReviewDashboard() {
    const [sellerApplications, contentTasks, withdraws, afterSales] = await Promise.all([
        User.findAll({
            where: {
                sellerApplicationStatus: ['SUBMITTED', 'APPROVED', 'REJECTED', 'PAID']
            },
            include: [{ model: MerchantProfile, as: 'merchantProfile' }],
            order: [['updatedAt', 'DESC']]
        }),
        ContentReviewTask.findAll({ order: [['createdAt', 'DESC']] }),
        WithdrawRequest.findAll({ order: [['createdAt', 'DESC']] }),
        AfterSaleRequest.findAll({ order: [['createdAt', 'DESC']] })
    ]);

    return {
        sellerApplications,
        contentTasks,
        withdrawRequests: withdraws,
        afterSaleRequests: afterSales
    };
}

async function reviewMerchantApplication(adminUser, userId, payload) {
    const result = await reviewSellerApplication(userId, payload);
    await writeAuditLog({
        actorUserId: adminUser.id,
        action: 'merchant.review',
        targetType: 'user',
        targetId: userId,
        detail: payload
    });
    return result;
}

async function reviewContentTask(adminUser, taskId, payload) {
    const task = await ContentReviewTask.findByPk(taskId);
    if (!task) {
        throw new HttpError(404, 'content review task not found', 'CONTENT_REVIEW_TASK_NOT_FOUND');
    }
    task.status = String(payload?.status || task.status);
    task.comment = String(payload?.comment || task.comment || '');
    await task.save();
    await writeAuditLog({
        actorUserId: adminUser.id,
        action: 'content.review',
        targetType: 'content_review_task',
        targetId: task.id,
        detail: payload
    });
    return task;
}

async function forfeitOrderDeposit(adminUser, orderId, payload) {
    const result = await forfeitWinnerDeposit(orderId, String(payload?.reason || 'manual_forfeit').trim());
    await writeAuditLog({
        actorUserId: adminUser.id,
        action: 'order.deposit.forfeit',
        targetType: 'order',
        targetId: orderId,
        detail: payload
    });
    return result;
}

async function reviewAfterSaleByPlatform(adminUser, requestId, payload) {
    const request = await AfterSaleRequest.findByPk(requestId);
    if (!request) {
        throw new HttpError(404, 'after-sale request not found', 'AFTER_SALE_NOT_FOUND');
    }

    const result = await reviewAfterSale(request.orderId, request.id, adminUser, payload);
    await writeAuditLog({
        actorUserId: adminUser.id,
        action: 'after_sale.platform_review',
        targetType: 'after_sale',
        targetId: request.id,
        detail: payload
    });
    return result;
}

module.exports = {
    listReviewDashboard,
    reviewMerchantApplication,
    reviewContentTask,
    forfeitOrderDeposit,
    reviewAfterSaleByPlatform
};
