const { createNotification } = require('./notificationService');
const { writeAuditLog } = require('./auditService');

function createPaymentPostActionHandlers() {
    return {
        async ['order.payment.post_actions'](payload = {}) {
            await createNotification({
                userId: payload.buyerId,
                title: '鏀粯鎴愬姛',
                content: `璁㈠崟 ${payload.orderId} 鏀粯鎴愬姛銆俙,
                type: 'payment'
            });

            await writeAuditLog({
                actorUserId: payload.actorUserId || null,
                action: 'order.pay',
                targetType: 'order',
                targetId: payload.orderId,
                detail: { paymentOrderId: payload.paymentOrderId }
            });
        }
    };
}

module.exports = { createPaymentPostActionHandlers };
