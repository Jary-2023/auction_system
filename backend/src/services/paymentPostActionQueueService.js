const env = require('../config/env');
const { sequelize } = require('../models');
const { PgAsyncQueueService } = require('./pgAsyncQueueService');
const { buildPrimaryJsonOptions, buildPrimaryListOptions } = require('./cacheReadPolicies');

const DEFAULT_QUEUE_KEY = 'queue:payment:post-actions';
const DEFAULT_DLQ_KEY = 'queue:payment:post-actions:dlq';
const DEFAULT_DEDUPE_KEY_PREFIX = 'queue:payment:post-actions:dedupe:';
const DEFAULT_POLL_INTERVAL_MS = 1000;
const DEFAULT_TTL_SECONDS = 24 * 60 * 60;
const DEFAULT_MAX_ATTEMPTS = 5;
const RETRY_DELAYS_MS = [1000, 5000, 30000, 5 * 60 * 1000];
const DEFAULT_QUEUE_NAME = 'payment_post_actions';

class PaymentPostActionQueueService {
    constructor(cacheService, handlers = {}, options = {}) {
        this.cacheService = cacheService;
        this.handlers = handlers;
        this.usePg = sequelize.getDialect() === 'postgres' && env.pgAsyncEnabled;
        this.pgQueue = this.usePg
            ? new PgAsyncQueueService(handlers, {
                ...options,
                workerId: options.workerId || 'payment-post-actions'
            })
            : null;
        this.pollTimer = null;
        this.processing = false;
        this.metrics = {
            enqueued: 0,
            deduped: 0,
            processed: 0,
            retried: 0,
            dlq: 0,
            handlerFailures: 0,
            lastProcessedAt: null,
            lastFailureAt: null,
            lastDlqAt: null,
            mode: this.usePg ? 'postgres' : 'redis'
        };
    }

    setHandlers(handlers = {}) {
        this.handlers = handlers;
        this.pgQueue?.setHandlers?.(handlers);
    }

    start() {
        if (this.usePg) {
            void this.pgQueue.start();
            return;
        }
        if (this.pollTimer) {
            return;
        }
        this.pollTimer = setInterval(() => {
            this.processQueue().catch(() => {});
        }, DEFAULT_POLL_INTERVAL_MS);
        if (this.pollTimer.unref) {
            this.pollTimer.unref();
        }
    }

    stop() {
        if (this.usePg) {
            return this.pgQueue.stop();
        }
        if (this.pollTimer) {
            clearInterval(this.pollTimer);
            this.pollTimer = null;
        }
        return undefined;
    }

    buildDedupeKey(dedupeKey) {
        return `${DEFAULT_DEDUPE_KEY_PREFIX}${dedupeKey}`;
    }

    async enqueue(task) {
        if (this.usePg) {
            const result = await this.pgQueue.enqueue({
                queueName: DEFAULT_QUEUE_NAME,
                type: task?.type,
                dedupeKey: task?.dedupeKey,
                partitionKey: task?.payload?.orderId || task?.dedupeKey || task?.type,
                payload: task?.payload || {},
                maxAttempts: DEFAULT_MAX_ATTEMPTS
            });
            this.syncPgMetrics();
            return result;
        }

        const normalized = {
            type: String(task?.type || '').trim(),
            dedupeKey: String(task?.dedupeKey || '').trim(),
            payload: task?.payload || {},
            attempts: Number(task?.attempts || 0),
            nextVisibleAt: Number(task?.nextVisibleAt || 0),
            createdAt: task?.createdAt || new Date().toISOString(),
            lastError: task?.lastError || null
        };

        if (!normalized.type || !normalized.dedupeKey) {
            throw new Error('PAYMENT_POST_ACTION_TASK_INVALID');
        }

        const dedupeKey = this.buildDedupeKey(normalized.dedupeKey);
        const existing = await this.cacheService.getJson(dedupeKey, null, {
            ...buildPrimaryJsonOptions({
                useLocalCache: !this.cacheService.redisEnabled
            })
        });
        if (existing) {
            this.metrics.deduped += 1;
            return {
                accepted: false,
                reason: 'deduped',
                task: existing
            };
        }

        await this.cacheService.setJson(dedupeKey, {
            status: 'queued',
            type: normalized.type,
            dedupeKey: normalized.dedupeKey,
            queuedAt: new Date().toISOString()
        }, DEFAULT_TTL_SECONDS);
        await this.cacheService.appendJsonItem(DEFAULT_QUEUE_KEY, normalized, DEFAULT_TTL_SECONDS);
        this.metrics.enqueued += 1;
        return {
            accepted: true,
            task: normalized
        };
    }

    async processQueue() {
        if (this.usePg) {
            await this.pgQueue.processQueues();
            this.syncPgMetrics();
            return;
        }

        if (this.processing) {
            return;
        }

        this.processing = true;
        try {
            const items = await this.cacheService.getJsonList(DEFAULT_QUEUE_KEY, {
                ...buildPrimaryListOptions({
                    useLocalCache: !this.cacheService.redisEnabled
                })
            });
            if (!items.length) {
                return;
            }

            await this.cacheService.deleteKey(DEFAULT_QUEUE_KEY);

            for (const item of items) {
                // eslint-disable-next-line no-await-in-loop
                await this.processItem(item);
            }
        } finally {
            this.processing = false;
        }
    }

    async processItem(item) {
        if (!item?.type || !item?.dedupeKey) {
            return;
        }

        if (Number(item.nextVisibleAt || 0) > Date.now()) {
            await this.cacheService.appendJsonItem(DEFAULT_QUEUE_KEY, item, DEFAULT_TTL_SECONDS);
            return;
        }

        const handler = this.handlers[item.type];
        if (!handler) {
            await this.moveToDlq(item, 'HANDLER_NOT_FOUND');
            return;
        }

        try {
            await handler(item.payload || {});
            this.metrics.processed += 1;
            this.metrics.lastProcessedAt = new Date().toISOString();
            await this.cacheService.setJson(this.buildDedupeKey(item.dedupeKey), {
                status: 'processed',
                type: item.type,
                dedupeKey: item.dedupeKey,
                processedAt: this.metrics.lastProcessedAt
            }, DEFAULT_TTL_SECONDS);
        } catch (error) {
            this.metrics.handlerFailures += 1;
            this.metrics.lastFailureAt = new Date().toISOString();
            const attempts = Number(item.attempts || 0) + 1;
            if (attempts >= DEFAULT_MAX_ATTEMPTS) {
                await this.moveToDlq({
                    ...item,
                    attempts,
                    lastError: error.message
                }, error.message);
                return;
            }

            this.metrics.retried += 1;
            const nextDelayMs = this.getRetryDelayMs(attempts);
            await this.cacheService.appendJsonItem(DEFAULT_QUEUE_KEY, {
                ...item,
                attempts,
                lastError: error.message,
                nextVisibleAt: Date.now() + nextDelayMs
            }, DEFAULT_TTL_SECONDS);
        }
    }

    getRetryDelayMs(attempts) {
        const normalizedAttempts = Math.max(1, Number(attempts || 1));
        return RETRY_DELAYS_MS[Math.min(normalizedAttempts - 1, RETRY_DELAYS_MS.length - 1)];
    }

    async moveToDlq(item, errorMessage) {
        this.metrics.dlq += 1;
        this.metrics.lastDlqAt = new Date().toISOString();
        await this.cacheService.appendJsonItem(DEFAULT_DLQ_KEY, {
            ...item,
            movedToDlqAt: this.metrics.lastDlqAt,
            lastError: errorMessage || item?.lastError || null
        }, DEFAULT_TTL_SECONDS);
        await this.cacheService.setJson(this.buildDedupeKey(item.dedupeKey), {
            status: 'dlq',
            type: item.type,
            dedupeKey: item.dedupeKey,
            lastError: errorMessage || item?.lastError || null,
            movedToDlqAt: this.metrics.lastDlqAt
        }, DEFAULT_TTL_SECONDS);
    }

    async listDlqItems() {
        if (this.usePg && this.pgQueue?.listDlqItems) {
            return this.pgQueue.listDlqItems(DEFAULT_QUEUE_NAME);
        }
        return this.cacheService.getJsonList(DEFAULT_DLQ_KEY, {
            ...buildPrimaryListOptions({
                useLocalCache: false
            })
        });
    }

    async replayDlqItem(index) {
        if (this.usePg && this.pgQueue?.replayDlqItem) {
            const replayed = await this.pgQueue.replayDlqItem(DEFAULT_QUEUE_NAME, index);
            this.syncPgMetrics();
            return replayed;
        }

        const items = await this.listDlqItems();
        const normalizedIndex = Number(index);
        if (!Number.isInteger(normalizedIndex) || normalizedIndex < 0 || normalizedIndex >= items.length) {
            throw new Error('PAYMENT_POST_ACTION_DLQ_ITEM_NOT_FOUND');
        }

        const target = items[normalizedIndex];
        const remaining = items.filter((_item, itemIndex) => itemIndex !== normalizedIndex);
        await this.cacheService.deleteKey(DEFAULT_DLQ_KEY);
        for (const item of remaining) {
            // eslint-disable-next-line no-await-in-loop
            await this.cacheService.appendJsonItem(DEFAULT_DLQ_KEY, item, DEFAULT_TTL_SECONDS);
        }
        await this.cacheService.setJson(this.buildDedupeKey(target.dedupeKey), {
            status: 'queued',
            type: target.type,
            dedupeKey: target.dedupeKey,
            replayedAt: new Date().toISOString()
        }, DEFAULT_TTL_SECONDS);
        await this.cacheService.appendJsonItem(DEFAULT_QUEUE_KEY, {
            type: target.type,
            dedupeKey: target.dedupeKey,
            payload: target.payload || {},
            attempts: 0,
            nextVisibleAt: 0,
            createdAt: new Date().toISOString(),
            lastError: null
        }, DEFAULT_TTL_SECONDS);
        return {
            accepted: true,
            replayedItem: target
        };
    }

    syncPgMetrics() {
        if (!this.pgQueue) {
            return;
        }
        const snapshot = this.pgQueue.getMetricsSnapshot();
        this.metrics.enqueued = snapshot.enqueued;
        this.metrics.deduped = snapshot.deduped;
        this.metrics.processed = snapshot.processed;
        this.metrics.retried = snapshot.retried;
        this.metrics.dlq = snapshot.dlq;
        this.metrics.lastProcessedAt = snapshot.lastProcessedAt;
        this.metrics.lastFailureAt = snapshot.lastFailureAt;
        this.metrics.lastDlqAt = snapshot.lastDlqAt;
        this.metrics.mode = 'postgres';
    }

    getMetricsSnapshot() {
        if (this.usePg) {
            this.syncPgMetrics();
        }
        return {
            ...this.metrics
        };
    }
}

module.exports = { PaymentPostActionQueueService };
