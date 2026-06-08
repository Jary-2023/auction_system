const test = require('node:test');
const assert = require('node:assert/strict');

const { CacheService } = require('../src/services/cacheService');
const { PaymentPostActionQueueService } = require('../src/services/paymentPostActionQueueService');

test('payment post-action queue retries and then moves failed tasks to DLQ', async () => {
    const cacheService = new CacheService();
    let attempts = 0;
    const queue = new PaymentPostActionQueueService(cacheService, {
        async ['order.payment.post_actions']() {
            attempts += 1;
            throw new Error(`failed-${attempts}`);
        }
    });

    await queue.enqueue({
        type: 'order.payment.post_actions',
        dedupeKey: 'order_payment_post_actions:1',
        payload: { orderId: 1 }
    });

    for (let i = 0; i < 6; i += 1) {
        // eslint-disable-next-line no-await-in-loop
        await queue.processQueue();
        // eslint-disable-next-line no-await-in-loop
        await cacheService.deleteKey('queue:payment:post-actions');
        const retryPayload = attempts < 5 ? [{
            type: 'order.payment.post_actions',
            dedupeKey: 'order_payment_post_actions:1',
            payload: { orderId: 1 },
            attempts,
            nextVisibleAt: 0
        }] : [];
        if (retryPayload.length) {
            // eslint-disable-next-line no-await-in-loop
            await cacheService.setJson('queue:payment:post-actions', retryPayload, 60);
        }
    }

    const dlqItems = await cacheService.getJsonList('queue:payment:post-actions:dlq');
    const metrics = queue.getMetricsSnapshot();

    assert.equal(attempts >= 5, true);
    assert.equal(dlqItems.length, 1);
    assert.equal(metrics.dlq, 1);
    assert.equal(metrics.handlerFailures >= 5, true);
});

test('payment post-action queue dedupes repeated enqueue by the same business key', async () => {
    const cacheService = new CacheService();
    const queue = new PaymentPostActionQueueService(cacheService, {
        async ['order.payment.post_actions']() {}
    });

    const first = await queue.enqueue({
        type: 'order.payment.post_actions',
        dedupeKey: 'order_payment_post_actions:2',
        payload: { orderId: 2 }
    });
    const second = await queue.enqueue({
        type: 'order.payment.post_actions',
        dedupeKey: 'order_payment_post_actions:2',
        payload: { orderId: 2 }
    });

    assert.equal(first.accepted, true);
    assert.equal(second.accepted, false);
    assert.equal(queue.getMetricsSnapshot().deduped, 1);
});

test('payment post-action queue uses staged retry backoff from design doc', async () => {
    const cacheService = new CacheService();
    const queue = new PaymentPostActionQueueService(cacheService, {
        async ['order.payment.post_actions']() {
            throw new Error('failed');
        }
    });

    const originalNow = Date.now;
    Date.now = () => 1_000_000;

    try {
        await queue.processItem({
            type: 'order.payment.post_actions',
            dedupeKey: 'order_payment_post_actions:3',
            payload: { orderId: 3 },
            attempts: 0
        });
        let retryItems = await cacheService.getJsonList('queue:payment:post-actions');
        assert.equal(retryItems[0].nextVisibleAt, 1_001_000);

        await cacheService.deleteKey('queue:payment:post-actions');
        await queue.processItem({
            type: 'order.payment.post_actions',
            dedupeKey: 'order_payment_post_actions:3',
            payload: { orderId: 3 },
            attempts: 1
        });
        retryItems = await cacheService.getJsonList('queue:payment:post-actions');
        assert.equal(retryItems[0].nextVisibleAt, 1_005_000);

        await cacheService.deleteKey('queue:payment:post-actions');
        await queue.processItem({
            type: 'order.payment.post_actions',
            dedupeKey: 'order_payment_post_actions:3',
            payload: { orderId: 3 },
            attempts: 2
        });
        retryItems = await cacheService.getJsonList('queue:payment:post-actions');
        assert.equal(retryItems[0].nextVisibleAt, 1_030_000);

        await cacheService.deleteKey('queue:payment:post-actions');
        await queue.processItem({
            type: 'order.payment.post_actions',
            dedupeKey: 'order_payment_post_actions:3',
            payload: { orderId: 3 },
            attempts: 3
        });
        retryItems = await cacheService.getJsonList('queue:payment:post-actions');
        assert.equal(retryItems[0].nextVisibleAt, 1_300_000);
    } finally {
        Date.now = originalNow;
    }
});

test('payment post-action DLQ items can be replayed back into the main queue', async () => {
    const cacheService = new CacheService();
    const queue = new PaymentPostActionQueueService(cacheService, {
        async ['order.payment.post_actions']() {
            throw new Error('failed');
        }
    });

    await cacheService.appendJsonItem('queue:payment:post-actions:dlq', {
        type: 'order.payment.post_actions',
        dedupeKey: 'order_payment_post_actions:4',
        payload: { orderId: 4 },
        attempts: 5,
        lastError: 'failed'
    }, 60);

    const replayed = await queue.replayDlqItem(0);
    const dlqItems = await queue.listDlqItems();
    const queuedItems = await cacheService.getJsonList('queue:payment:post-actions');
    const dedupeState = await cacheService.getJson('queue:payment:post-actions:dedupe:order_payment_post_actions:4');

    assert.equal(replayed.accepted, true);
    assert.equal(dlqItems.length, 0);
    assert.equal(queuedItems.length, 1);
    assert.equal(queuedItems[0].dedupeKey, 'order_payment_post_actions:4');
    assert.equal(dedupeState.status, 'queued');
});
