const { createClient } = require('redis');
const env = require('../config/env');

class CacheService {
    constructor() {
        this.memory = new Map();
        this.localLocks = new Map();
        this.metrics = {
            bidSuccess: 0,
            lockFailures: 0
        };
        this.redisEnabled = false;
        this.client = null;
    }

    async connect() {
        if (!env.redisUrl) {
            return;
        }

        this.client = createClient({ url: env.redisUrl });
        this.client.on('error', () => {
            this.redisEnabled = false;
        });

        try {
            await this.client.connect();
            this.redisEnabled = true;
        } catch (error) {
            this.redisEnabled = false;
        }
    }

    async disconnect() {
        if (this.client && this.redisEnabled) {
            await this.client.quit();
        }
    }

    async getJson(key, fallback = null) {
        if (this.redisEnabled) {
            const value = await this.client.get(key);
            return value ? JSON.parse(value) : fallback;
        }
        return this.memory.has(key) ? this.memory.get(key) : fallback;
    }

    async setJson(key, value, ttlSeconds) {
        if (this.redisEnabled) {
            const text = JSON.stringify(value);
            if (ttlSeconds) {
                await this.client.set(key, text, { EX: ttlSeconds });
            } else {
                await this.client.set(key, text);
            }
            return;
        }
        this.memory.set(key, value);
    }

    async getSetMembership(key, value) {
        if (this.redisEnabled) {
            const found = await this.client.sIsMember(key, value);
            return Boolean(found);
        }
        const set = this.memory.get(key);
        return set ? set.has(value) : false;
    }

    async addSetValue(key, value, ttlSeconds) {
        if (this.redisEnabled) {
            await this.client.sAdd(key, value);
            if (ttlSeconds) {
                await this.client.expire(key, ttlSeconds);
            }
            return;
        }
        const set = this.memory.get(key) || new Set();
        set.add(value);
        this.memory.set(key, set);
    }

    async withLock(key, handler) {
        const lockKey = `lock:${key}`;
        const token = `${Date.now()}-${Math.random()}`;

        if (this.redisEnabled) {
            const acquired = await this.client.set(lockKey, token, { NX: true, EX: 5 });
            if (!acquired) {
                this.metrics.lockFailures += 1;
                throw new Error('LOCK_BUSY');
            }
            try {
                return await handler();
            } finally {
                const current = await this.client.get(lockKey);
                if (current === token) {
                    await this.client.del(lockKey);
                }
            }
        }

        if (this.localLocks.has(lockKey)) {
            this.metrics.lockFailures += 1;
            throw new Error('LOCK_BUSY');
        }

        this.localLocks.set(lockKey, token);
        try {
            return await handler();
        } finally {
            this.localLocks.delete(lockKey);
        }
    }
}

module.exports = { CacheService };
