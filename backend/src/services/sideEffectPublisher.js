class SideEffectPublisher {
    constructor(paymentPostActionQueueService = null) {
        this.queue = paymentPostActionQueueService || null;
    }

    async publishNotification(task = {}) {
        if (!this.queue) {
            return null;
        }

        const userId = task.userId ?? null;
        const dedupeKey = String(task.dedupeKey || `notification:${userId || 'anonymous'}:${task.type || 'system'}:${task.title || 'untitled'}`).trim();
        return this.queue.enqueue({
            type: 'notification.create',
            dedupeKey,
            payload: {
                userId,
                title: task.title || '',
                content: task.content || '',
                type: task.type || 'system'
            }
        });
    }

    async publishAuditLog(task = {}) {
        if (!this.queue) {
            return null;
        }

        const dedupeKey = String(task.dedupeKey || `audit:${task.action || 'unknown'}:${task.targetType || 'unknown'}:${task.targetId || 'unknown'}`).trim();
        return this.queue.enqueue({
            type: 'audit.log',
            dedupeKey,
            payload: {
                actorUserId: task.actorUserId || null,
                action: task.action || '',
                targetType: task.targetType || '',
                targetId: task.targetId || '',
                detail: task.detail || {}
            }
        });
    }
}

module.exports = { SideEffectPublisher };
