const test = require('node:test');
const assert = require('node:assert/strict');

const { SideEffectPublisher } = require('../src/services/sideEffectPublisher');

test('side effect publisher enqueues notification and audit tasks with stable payloads', async () => {
    const queued = [];
    const publisher = new SideEffectPublisher({
        async enqueue(task) {
            queued.push(task);
            return { accepted: true, task };
        }
    });

    await publisher.publishNotification({
        userId: 7,
        type: 'system',
        title: 'title',
        content: 'content',
        dedupeKey: 'notification:test:7'
    });
    await publisher.publishAuditLog({
        actorUserId: 7,
        action: 'live_room.update',
        targetType: 'live_room',
        targetId: 'room-7',
        detail: { ok: true },
        dedupeKey: 'audit:test:7'
    });

    assert.equal(queued.length, 2);
    assert.equal(queued[0].type, 'notification.create');
    assert.equal(queued[0].payload.userId, 7);
    assert.equal(queued[1].type, 'audit.log');
    assert.equal(queued[1].payload.action, 'live_room.update');
});
