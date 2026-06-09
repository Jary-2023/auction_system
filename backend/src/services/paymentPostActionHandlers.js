const { createNotification } = require('./notificationService');
const { writeAuditLog } = require('./auditService');

function createPaymentPostActionHandlers() {
    return {
        async ['notification.create'](payload = {}) {
            await createNotification({
                userId: payload.userId,
                title: payload.title,
                content: payload.content,
                type: payload.type || 'system'
            });
        },
        async ['audit.log'](payload = {}) {
            await writeAuditLog({
                actorUserId: payload.actorUserId || null,
                action: payload.action,
                targetType: payload.targetType,
                targetId: payload.targetId,
                detail: payload.detail || {}
            });
        },
        async ['order.payment.post_actions'](payload = {}) {
            await createNotification({
                userId: payload.buyerId,
                title: 'Payment Completed',
                content: `Order ${payload.orderId} payment completed.`,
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
