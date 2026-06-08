const crypto = require('crypto');
const { QueryTypes } = require('sequelize');
const { Client } = require('pg');
const env = require('../config/env');
const { sequelize, PgAsyncJob } = require('../models');

const DEFAULT_QUEUE = 'default';
const DEFAULT_MAX_ATTEMPTS = 5;
const BASE_RETRY_DELAY_MS = 1000;
const NOTIFY_CHANNEL = 'pg_async_jobs';

function computePartitionSlot(partitionKey, workerCount = 1) {
    const count = Math.max(1, Number(workerCount || 1));
    if (count === 1) {
        return 0;
    }

    const source = String(partitionKey || 'default');
    let hash = 0;
    for (let index = 0; index < source.length; index += 1) {
        hash = ((hash * 31) + source.charCodeAt(index)) >>> 0;
    }
    return hash % count;
}

class PgAsyncQueueService {
    constructor(handlers = {}, options = {}) {
        this.handlers = handlers;
        this.options = options;
        this.enabled = env.pgAsyncEnabled && sequelize.getDialect() === 'postgres';
        this.pollTimer = null;
        this.processing = false;
        this.listenerClient = null;
        this.workerId = options.workerId || `${env.pgNodeId}:${process.pid}`;
        this.workerIndex = Number(options.workerIndex ?? env.pgWorkerIndex ?? 0);
        this.workerCount = Math.max(1, Number(options.workerCount ?? env.pgWorkerCount ?? 1));
        this.batchSize = Math.max(1, Number(options.batchSize ?? env.pgAsyncBatchSize ?? 16));
        this.pollIntervalMs = Math.max(200, Number(options.pollIntervalMs ?? env.pgAsyncPollIntervalMs ?? 1000));
        this.metrics = {
            enqueued: 0,
            deduped: 0,
            processed: 0,
            retried: 0,
            dlq: 0,
            lastProcessedAt: null,
            lastFailureAt: null,
            lastDlqAt: null
        };
        this.schemaReady = false;
    }

    setHandlers(handlers = {}) {
        this.handlers = handlers;
    }

    async start() {
        if (!this.enabled || this.pollTimer) {
            return;
        }

        await this.ensureSchema();
        await this.attachListener().catch(() => {});
        this.pollTimer = setInterval(() => {
            this.processQueues().catch(() => {});
        }, this.pollIntervalMs);
        if (this.pollTimer.unref) {
            this.pollTimer.unref();
        }
    }

    async stop() {
        if (this.pollTimer) {
            clearInterval(this.pollTimer);
            this.pollTimer = null;
        }
        if (this.listenerClient) {
            await this.listenerClient.end().catch(() => {});
            this.listenerClient = null;
        }
    }

    async attachListener() {
        if (!this.enabled || this.listenerClient || !env.databaseUrl) {
            return;
        }

        this.listenerClient = new Client({ connectionString: env.databaseUrl });
        await this.listenerClient.connect();
        this.listenerClient.on('notification', () => {
            this.processQueues().catch(() => {});
        });
        await this.listenerClient.query(`LISTEN ${NOTIFY_CHANNEL}`);
    }

    async enqueue(task = {}) {
        if (!this.enabled) {
            return null;
        }
        await this.ensureSchema();

        const queueName = String(task.queueName || task.queue || DEFAULT_QUEUE).trim() || DEFAULT_QUEUE;
        const jobType = String(task.type || '').trim();
        const dedupeKey = task.dedupeKey ? String(task.dedupeKey).trim() : null;
        const partitionKey = task.partitionKey ? String(task.partitionKey).trim() : null;
        if (!jobType) {
            throw new Error('PG_ASYNC_JOB_TYPE_REQUIRED');
        }

        const partitionSlot = computePartitionSlot(partitionKey, this.workerCount);
        const nextVisibleAt = task.nextVisibleAt ? new Date(task.nextVisibleAt) : new Date();
        const payload = task.payload || {};
        const maxAttempts = Math.max(1, Number(task.maxAttempts || DEFAULT_MAX_ATTEMPTS));

        try {
            const job = await PgAsyncJob.create({
                queueName,
                partitionKey,
                partitionSlot,
                dedupeKey,
                jobType,
                payload,
                status: 'queued',
                attempts: Number(task.attempts || 0),
                maxAttempts,
                nextVisibleAt
            });
            this.metrics.enqueued += 1;
            await this.notify(queueName);
            return {
                accepted: true,
                task: job.toJSON()
            };
        } catch (error) {
            if (dedupeKey && error?.name === 'SequelizeUniqueConstraintError') {
                this.metrics.deduped += 1;
                const existing = await PgAsyncJob.findOne({
                    where: {
                        queueName,
                        dedupeKey
                    },
                    order: [['id', 'DESC']]
                });
                return {
                    accepted: false,
                    reason: 'deduped',
                    task: existing?.toJSON?.() || null
                };
            }
            throw error;
        }
    }

    async processQueues() {
        if (!this.enabled || this.processing) {
            return;
        }
        await this.ensureSchema();

        this.processing = true;
        try {
            let keepRunning = true;
            while (keepRunning) {
                // eslint-disable-next-line no-await-in-loop
                const rows = await this.claimJobs();
                if (!rows.length) {
                    keepRunning = false;
                    continue;
                }
                for (const row of rows) {
                    // eslint-disable-next-line no-await-in-loop
                    await this.processJob(row);
                }
            }
        } finally {
            this.processing = false;
        }
    }

    async claimJobs() {
        const sql = `
WITH claimable AS (
    SELECT id
    FROM "PgAsyncJobs"
    WHERE status = 'queued'
      AND "nextVisibleAt" <= NOW()
      AND "partitionSlot" = :workerIndex
    ORDER BY id ASC
    LIMIT :batchSize
    FOR UPDATE SKIP LOCKED
)
UPDATE "PgAsyncJobs" AS jobs
SET status = 'processing',
    "lockedAt" = NOW(),
    "lockedBy" = :workerId,
    "updatedAt" = NOW()
FROM claimable
WHERE jobs.id = claimable.id
RETURNING jobs.*;
`;

        return sequelize.query(sql, {
            type: QueryTypes.SELECT,
            replacements: {
                workerIndex: this.workerIndex,
                batchSize: this.batchSize,
                workerId: this.workerId
            }
        });
    }

    async ensureSchema() {
        if (this.schemaReady) {
            return;
        }
        await PgAsyncJob.sync();
        this.schemaReady = true;
    }

    async processJob(job) {
        const handler = this.handlers[job.jobType];
        if (!handler) {
            await this.markDlq(job, 'HANDLER_NOT_FOUND');
            return;
        }

        try {
            await handler(job.payload || {}, job);
            await PgAsyncJob.update({
                status: 'processed',
                processedAt: new Date(),
                lockedAt: null,
                lockedBy: null,
                updatedAt: new Date()
            }, {
                where: { id: job.id }
            });
            this.metrics.processed += 1;
            this.metrics.lastProcessedAt = new Date().toISOString();
        } catch (error) {
            const attempts = Number(job.attempts || 0) + 1;
            const maxAttempts = Math.max(1, Number(job.maxAttempts || DEFAULT_MAX_ATTEMPTS));
            this.metrics.lastFailureAt = new Date().toISOString();

            if (attempts >= maxAttempts) {
                await this.markDlq(job, error.message, attempts);
                return;
            }

            await PgAsyncJob.update({
                status: 'queued',
                attempts,
                lastError: error.message,
                lockedAt: null,
                lockedBy: null,
                nextVisibleAt: new Date(Date.now() + (BASE_RETRY_DELAY_MS * attempts)),
                updatedAt: new Date()
            }, {
                where: { id: job.id }
            });
            this.metrics.retried += 1;
            await this.notify(job.queueName);
        }
    }

    async markDlq(job, errorMessage, attempts = null) {
        await PgAsyncJob.update({
            status: 'dlq',
            attempts: attempts ?? Number(job.attempts || 0),
            lastError: errorMessage,
            lockedAt: null,
            lockedBy: null,
            updatedAt: new Date()
        }, {
            where: { id: job.id }
        });
        this.metrics.dlq += 1;
        this.metrics.lastDlqAt = new Date().toISOString();
    }

    async notify(queueName) {
        if (!this.enabled) {
            return;
        }
        const payload = JSON.stringify({
            id: crypto.randomUUID(),
            queueName
        });
        await sequelize.query('SELECT pg_notify(:channel, :payload)', {
            replacements: {
                channel: NOTIFY_CHANNEL,
                payload
            }
        });
    }

    getMetricsSnapshot() {
        return {
            ...this.metrics,
            enabled: this.enabled,
            workerIndex: this.workerIndex,
            workerCount: this.workerCount
        };
    }
}

module.exports = {
    PgAsyncQueueService,
    computePartitionSlot
};
