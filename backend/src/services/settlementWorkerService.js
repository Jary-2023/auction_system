const { Op } = require('sequelize');
const env = require('../config/env');
const { sequelize, EscrowOrder } = require('../models');
const { computePartitionSlot } = require('./pgAsyncQueueService');
const { ensureSettlementForOrder } = require('./financeWorkflowService');

class SettlementWorkerService {
    constructor(options = {}) {
        this.enabled = sequelize.getDialect() === 'postgres' && env.pgAsyncEnabled;
        this.workerIndex = Number(options.workerIndex ?? env.pgWorkerIndex ?? 0);
        this.workerCount = Math.max(1, Number(options.workerCount ?? env.pgWorkerCount ?? 1));
        this.pollIntervalMs = Math.max(1000, Number(options.pollIntervalMs ?? env.pgAsyncPollIntervalMs ?? 1000));
        this.timer = null;
        this.processing = false;
        this.metrics = {
            scanned: 0,
            processed: 0,
            skipped: 0,
            lastProcessedAt: null
        };
    }

    start() {
        if (!this.enabled || this.timer) {
            return;
        }
        this.timer = setInterval(() => {
            this.tick().catch(() => {});
        }, this.pollIntervalMs);
        if (this.timer.unref) {
            this.timer.unref();
        }
    }

    stop() {
        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }
    }

    async tick() {
        if (!this.enabled || this.processing) {
            return;
        }

        this.processing = true;
        try {
            const items = await EscrowOrder.findAll({
                where: {
                    settlementStatus: {
                        [Op.in]: ['READY', 'PENDING']
                    }
                },
                limit: 50,
                order: [['id', 'ASC']]
            });
            for (const item of items) {
                this.metrics.scanned += 1;
                const slot = computePartitionSlot(item.orderId, this.workerCount);
                if (slot !== this.workerIndex) {
                    this.metrics.skipped += 1;
                    continue;
                }
                // eslint-disable-next-line no-await-in-loop
                await ensureSettlementForOrder({
                    id: item.orderId,
                    auctionId: item.auctionId,
                    finalPrice: item.amount,
                    paymentStatus: 'PAID'
                }, {
                    source: 'escrow_worker',
                    occurredAt: item.updatedAt || item.createdAt || new Date(),
                    status: String(item.settlementStatus || '').toLowerCase() === 'ready' ? 'ready' : 'pending'
                });
                this.metrics.processed += 1;
                this.metrics.lastProcessedAt = new Date().toISOString();
            }
        } finally {
            this.processing = false;
        }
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

module.exports = { SettlementWorkerService };
