const {
    auctionDetailKey,
    auctionRankingKey,
    liveRoomDetailKey,
    liveRoomListKey,
    cacheInvalidationQueueKey
} = require('./cacheKeys');
const { buildPrimaryListOptions } = require('./cacheReadPolicies');

const DEFAULT_SECOND_DELETE_DELAY_MS = 300;
const RETRY_BASE_DELAY_MS = 500;
const MAX_RETRY_ATTEMPTS = 5;
const POLL_INTERVAL_MS = 1000;
const FAILOVER_RECOVERY_KEY_TTL_SECONDS = 60;

class CacheConsistencyService {
    constructor(cacheService, outboxService = null) {
        this.cacheService = cacheService;
        this.outboxService = outboxService;
        this.timers = new Set();
        this.pollTimer = null;
        this.processingQueue = false;
    }

    start() {
        if (this.pollTimer) {
            return;
        }

        this.pollTimer = setInterval(() => {
            this.processQueue().catch(() => {});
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

        for (const timer of this.timers) {
            clearTimeout(timer);
        }
        this.timers.clear();
    }

    async invalidateKeys(keys, options = {}) {
        const uniqueKeys = Array.from(new Set((keys || []).filter(Boolean)));
        if (!uniqueKeys.length) {
            return;
        }

        await this.deleteKeysNow(uniqueKeys);

        if (options.skipDelayedSecondDelete) {
            return;
        }

        const delayMs = Number(options.delayMs || DEFAULT_SECOND_DELETE_DELAY_MS);
        const timer = setTimeout(() => {
            this.deleteKeysNow(uniqueKeys).catch(() => {
                this.enqueueRetry(uniqueKeys, 1).catch(() => {});
            }).finally(() => {
                this.timers.delete(timer);
            });
        }, delayMs);

        this.timers.add(timer);
        if (timer.unref) {
            timer.unref();
        }
    }

    async invalidateAuction(auctionId, liveRoomId, options = {}) {
        const keys = [
            auctionDetailKey(auctionId),
            auctionRankingKey(auctionId),
            liveRoomListKey('public')
        ];

        if (liveRoomId) {
            keys.push(liveRoomDetailKey(liveRoomId));
        }

        if (!options.skipOutbox) {
            await this.outboxService?.enqueue({
                eventType: 'auction.invalidate',
                aggregateType: 'auction',
                aggregateId: auctionId,
                payload: {
                    auctionId,
                    liveRoomId
                }
            });
        }

        await this.invalidateKeys(keys);
    }

    async invalidateLiveRoom(liveRoomId, options = {}) {
        if (!options.skipOutbox) {
            await this.outboxService?.enqueue({
                eventType: 'liveRoom.invalidate',
                aggregateType: 'liveRoom',
                aggregateId: liveRoomId,
                payload: {
                    liveRoomId
                }
            });
        }

        await this.invalidateKeys([
            liveRoomDetailKey(liveRoomId),
            liveRoomListKey('public')
        ]);
    }

    async handleDatabaseFailoverRecovery({ auctionIds = [], liveRoomIds = [], reason = 'db_failover_recovery' } = {}) {
        const keys = [liveRoomListKey('public')];
        for (const auctionId of auctionIds) {
            if (!auctionId) {
                continue;
            }
            keys.push(auctionDetailKey(auctionId));
            keys.push(auctionRankingKey(auctionId));
        }
        for (const liveRoomId of liveRoomIds) {
            if (!liveRoomId) {
                continue;
            }
            keys.push(liveRoomDetailKey(liveRoomId));
        }

        this.cacheService.clearLocalCache(reason);
        await this.invalidateKeys(keys, {
            skipDelayedSecondDelete: false,
            delayMs: DEFAULT_SECOND_DELETE_DELAY_MS
        });
        await this.cacheService.setJson('cache:failover:recovery:last', {
            reason,
            auctionIds: auctionIds.filter(Boolean),
            liveRoomIds: liveRoomIds.filter(Boolean),
            recoveredAt: new Date().toISOString()
        }, FAILOVER_RECOVERY_KEY_TTL_SECONDS);
    }

    async deleteKeysNow(keys) {
        try {
            await this.cacheService.deleteKeys(keys);
        } catch (error) {
            await this.enqueueRetry(keys, 0, error.message);
            throw error;
        }
    }

    async enqueueRetry(keys, attempts = 0, lastError = null) {
        const payload = {
            keys,
            attempts,
            lastError,
            nextVisibleAt: Date.now() + (RETRY_BASE_DELAY_MS * Math.max(1, attempts + 1))
        };
        await this.cacheService.appendJsonItem(cacheInvalidationQueueKey(), payload, 24 * 60 * 60);
    }

    async processQueue() {
        if (this.processingQueue) {
            return;
        }

        this.processingQueue = true;
        try {
            const items = await this.cacheService.getJsonList(cacheInvalidationQueueKey(), buildPrimaryListOptions());
            if (!items.length) {
                return;
            }

            await this.cacheService.deleteKey(cacheInvalidationQueueKey());

            for (const item of items) {
                if (!item || !Array.isArray(item.keys) || !item.keys.length) {
                    continue;
                }

                if (Number(item.nextVisibleAt || 0) > Date.now()) {
                    await this.cacheService.appendJsonItem(cacheInvalidationQueueKey(), item, 24 * 60 * 60);
                    continue;
                }

                try {
                    await this.cacheService.deleteKeys(item.keys);
                } catch (error) {
                    const attempts = Number(item.attempts || 0) + 1;
                    if (attempts < MAX_RETRY_ATTEMPTS) {
                        await this.enqueueRetry(item.keys, attempts, error.message);
                    }
                }
            }
        } finally {
            this.processingQueue = false;
        }
    }
}

module.exports = { CacheConsistencyService };
