const { Op } = require('sequelize');
const { CacheInvalidationEvent } = require('../models');

const POLL_INTERVAL_MS = 1000;
const MAX_ATTEMPTS = 10;

class CacheInvalidationOutboxService {
    constructor(cacheConsistencyService) {
        this.cacheConsistencyService = cacheConsistencyService;
        this.pollTimer = null;
        this.processing = false;
    }

    start() {
        if (this.pollTimer) {
            return;
        }

        this.pollTimer = setInterval(() => {
            this.processPending().catch(() => {});
        }, POLL_INTERVAL_MS);

        if (this.pollTimer.unref) {
            this.pollTimer.unref();
        }
    }

    stop() {
        if (this.pollTimer) {
            clearInterval(this.pollTimer);
            this.pollTimer = null;
        }
    }

    async enqueue({ eventType, aggregateType, aggregateId, payload }) {
        return CacheInvalidationEvent.create({
            eventType,
            aggregateType,
            aggregateId: String(aggregateId),
            payload: payload ? JSON.stringify(payload) : null,
            status: 'PENDING'
        });
    }

    async processPending() {
        if (this.processing) {
            return;
        }

        this.processing = true;
        try {
            const events = await CacheInvalidationEvent.findAll({
                where: {
                    status: {
                        [Op.in]: ['PENDING', 'FAILED']
                    },
                    availableAt: {
                        [Op.lte]: new Date()
                    },
                    attempts: {
                        [Op.lt]: MAX_ATTEMPTS
                    }
                },
                order: [['id', 'ASC']],
                limit: 50
            });

            for (const event of events) {
                await this.processEvent(event);
            }
        } finally {
            this.processing = false;
        }
    }

    async processEvent(event) {
        try {
            event.status = 'PROCESSING';
            event.attempts = Number(event.attempts || 0) + 1;
            await event.save();

            const payload = event.payload ? JSON.parse(event.payload) : {};
            await this.handleEvent(event.eventType, payload);

            event.status = 'DONE';
            event.lastError = null;
            event.processedAt = new Date();
            await event.save();
        } catch (error) {
            event.status = 'FAILED';
            event.lastError = error.message;
            event.availableAt = new Date(Date.now() + (Math.min(event.attempts, 5) * 1000));
            await event.save();
        }
    }

    async handleEvent(eventType, payload) {
        if (eventType === 'auction.invalidate') {
            await this.cacheConsistencyService.invalidateAuction(payload.auctionId, payload.liveRoomId, {
                skipOutbox: true
            });
            return;
        }

        if (eventType === 'liveRoom.invalidate') {
            await this.cacheConsistencyService.invalidateLiveRoom(payload.liveRoomId, {
                skipOutbox: true
            });
        }
    }
}

module.exports = { CacheInvalidationOutboxService };
