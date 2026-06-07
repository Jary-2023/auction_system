const { createClient } = require('redis');
const env = require('../config/env');

const RELEASE_LOCK_SCRIPT = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
end
return 0
`;

class CacheService {
    constructor() {
        this.memory = new Map();
        this.localLocks = new Map();
        this.inflightLoads = new Map();
        this.metrics = {
            bidSuccess: 0,
            bidRequests: 0,
            bidRejected: 0,
            bidRepeated: 0,
            lockFailures: 0,
            lockRetries: 0,
            lockAcquired: 0,
            cacheReads: 0,
            cacheWrites: 0,
            localCacheHits: 0,
            localCacheMisses: 0,
            redisReads: 0,
            redisWrites: 0,
            idempotencyHits: 0,
            cacheRebuildHits: 0,
            cacheRebuildMisses: 0,
            bidProcessingMsTotal: 0,
            bidProcessingMsMax: 0,
            bidInFlight: 0,
            lastBidFinishedAt: null,
            failureByCode: {}
        };
        this.redisEnabled = false;
        this.readClient = null;
        this.writeClient = null;
        this.isClosing = false;
        this.isClosed = false;
    }

    getReadClient(options = {}) {
        if (options.preferPrimary && this.writeClient) {
            return this.writeClient;
        }
        return this.readClient || this.writeClient;
    }

    incrementFailureCode(code) {
        const failureCode = code || 'UNKNOWN_ERROR';
        this.metrics.failureByCode[failureCode] = (this.metrics.failureByCode[failureCode] || 0) + 1;
    }

    async connect() {
        this.isClosing = false;
        this.isClosed = false;
        if (!env.redisReadUrl || !env.redisWriteUrl) {
            return;
        }

        this.readClient = createClient({ url: env.redisReadUrl });
        this.writeClient = createClient({ url: env.redisWriteUrl });

        const handleError = () => {
            this.redisEnabled = false;
        };

        this.readClient.on('error', handleError);
        this.writeClient.on('error', handleError);

        try {
            await this.writeClient.connect();
            if (env.redisReadUrl === env.redisWriteUrl) {
                this.readClient = this.writeClient;
            } else {
                await this.readClient.connect();
            }
            this.redisEnabled = true;
        } catch (_error) {
            this.redisEnabled = false;
        }
    }

    async disconnect() {
        this.isClosing = true;
        if (this.readClient) {
            await this.readClient.quit();
        }
        if (this.writeClient && this.writeClient !== this.readClient) {
            await this.writeClient.quit();
        }
        this.redisEnabled = false;
        this.isClosed = true;
    }

    getLocalEntry(key) {
        const entry = this.memory.get(key);
        if (!entry) {
            this.metrics.localCacheMisses += 1;
            return null;
        }

        if (entry.expiresAt <= Date.now()) {
            this.memory.delete(key);
            this.metrics.localCacheMisses += 1;
            return null;
        }

        this.metrics.localCacheHits += 1;
        return entry.value;
    }

    setLocalEntry(key, value, ttlMs = env.localCacheTtlMs) {
        this.memory.set(key, {
            value,
            expiresAt: Date.now() + ttlMs
        });
    }

    async getJson(key, fallback = null, options = {}) {
        this.metrics.cacheReads += 1;
        const useLocalCache = options.useLocalCache !== false;
        const localTtlMs = options.localTtlMs ?? env.localCacheTtlMs;

        if (useLocalCache) {
            const localValue = this.getLocalEntry(key);
            if (localValue !== null) {
                return localValue;
            }
        }

        if (this.redisEnabled) {
            this.metrics.redisReads += 1;
            const value = await this.getReadClient(options).get(key);
            const parsed = value ? JSON.parse(value) : fallback;
            if (useLocalCache && parsed !== null && parsed !== undefined) {
                this.setLocalEntry(key, parsed, localTtlMs);
            }
            return parsed;
        }

        return fallback;
    }

    async setJson(key, value, ttlSeconds) {
        this.metrics.cacheWrites += 1;
        if (this.redisEnabled) {
            this.metrics.redisWrites += 1;
            const text = JSON.stringify(value);
            if (ttlSeconds) {
                await this.writeClient.set(key, text, { EX: ttlSeconds });
            } else {
                await this.writeClient.set(key, text);
            }
            this.setLocalEntry(key, value);
            return;
        }

        this.setLocalEntry(key, value, ttlSeconds ? ttlSeconds * 1000 : env.localCacheTtlMs);
    }

    async appendJsonItem(key, value, ttlSeconds) {
        this.metrics.cacheWrites += 1;
        if (this.redisEnabled) {
            this.metrics.redisWrites += 1;
            await this.writeClient.rPush(key, JSON.stringify(value));
            if (ttlSeconds) {
                await this.writeClient.expire(key, ttlSeconds);
            }
            return;
        }

        const current = this.getLocalEntry(key) || [];
        const next = Array.isArray(current) ? [...current, value] : [value];
        this.setLocalEntry(key, next, ttlSeconds ? ttlSeconds * 1000 : env.localCacheTtlMs);
    }

    async getJsonList(key, options = {}) {
        this.metrics.cacheReads += 1;
        if (this.redisEnabled) {
            this.metrics.redisReads += 1;
            const values = await this.getReadClient(options).lRange(key, 0, -1);
            return values.map((item) => JSON.parse(item));
        }

        const current = this.getLocalEntry(key);
        return Array.isArray(current) ? current : [];
    }

    async deleteKey(key) {
        if (this.redisEnabled) {
            this.metrics.redisWrites += 1;
            await this.writeClient.del(key);
            this.memory.delete(key);
            return;
        }

        this.memory.delete(key);
    }

    async deleteKeys(keys) {
        const uniqueKeys = Array.from(new Set((keys || []).filter(Boolean)));
        if (!uniqueKeys.length) {
            return;
        }

        uniqueKeys.forEach((key) => this.memory.delete(key));

        if (this.redisEnabled) {
            this.metrics.redisWrites += uniqueKeys.length;
            await this.writeClient.del(uniqueKeys);
        }
    }

    async setIfAbsent(key, value, ttlMs) {
        this.metrics.cacheWrites += 1;
        if (this.redisEnabled) {
            this.metrics.redisWrites += 1;
            const text = typeof value === 'string' ? value : JSON.stringify(value);
            const result = await this.writeClient.set(key, text, {
                NX: true,
                PX: ttlMs
            });
            return Boolean(result);
        }

        const current = this.memory.get(key);
        const now = Date.now();
        if (current && current.expiresAt > now) {
            return false;
        }

        this.memory.set(key, {
            value,
            expiresAt: now + ttlMs
        });
        return true;
    }

    async getHash(key, options = {}) {
        this.metrics.cacheReads += 1;
        const useLocalCache = options.useLocalCache !== false;
        const localTtlMs = options.localTtlMs ?? env.localCacheTtlMs;

        if (useLocalCache) {
            const localValue = this.getLocalEntry(key);
            if (localValue !== null) {
                return localValue;
            }
        }

        if (this.redisEnabled) {
            this.metrics.redisReads += 1;
            const value = await this.getReadClient(options).hGetAll(key);
            const normalized = Object.keys(value).length ? value : null;
            if (useLocalCache && normalized) {
                this.setLocalEntry(key, normalized, localTtlMs);
            }
            return normalized;
        }

        return null;
    }

    async setHash(key, value) {
        this.metrics.cacheWrites += 1;
        if (this.redisEnabled) {
            this.metrics.redisWrites += 1;
            const normalized = {};
            Object.entries(value).forEach(([field, fieldValue]) => {
                normalized[field] = fieldValue === null || fieldValue === undefined ? '' : String(fieldValue);
            });
            await this.writeClient.hSet(key, normalized);
            this.setLocalEntry(key, normalized);
            return;
        }

        this.setLocalEntry(key, value);
    }

    async getHashAndJson(hashKey, jsonKey, options = {}) {
        const useLocalCache = options.useLocalCache !== false;
        const localTtlMs = options.localTtlMs ?? env.localCacheTtlMs;

        const localHash = useLocalCache ? this.getLocalEntry(hashKey) : null;
        const localJson = useLocalCache ? this.getLocalEntry(jsonKey) : null;
        if (localHash !== null || localJson !== null) {
            return {
                hash: localHash,
                json: localJson
            };
        }

        if (this.redisEnabled) {
            this.metrics.cacheReads += 2;
            this.metrics.redisReads += 2;
            const results = await this.getReadClient(options)
                .multi()
                .hGetAll(hashKey)
                .get(jsonKey)
                .exec();

            const hash = results?.[0] && Object.keys(results[0]).length ? results[0] : null;
            const json = results?.[1] ? JSON.parse(results[1]) : null;

            if (useLocalCache) {
                if (hash) {
                    this.setLocalEntry(hashKey, hash, localTtlMs);
                }
                if (json) {
                    this.setLocalEntry(jsonKey, json, localTtlMs);
                }
            }

            return { hash, json };
        }

        return { hash: null, json: null };
    }

    async setHashAndJson(hashKey, hashValue, jsonKey, jsonValue) {
        this.metrics.cacheWrites += 2;
        if (this.redisEnabled) {
            this.metrics.redisWrites += 2;
            const normalized = {};
            Object.entries(hashValue).forEach(([field, fieldValue]) => {
                normalized[field] = fieldValue === null || fieldValue === undefined ? '' : String(fieldValue);
            });

            const multi = this.writeClient.multi().hSet(hashKey, normalized);
            if (jsonValue !== undefined) {
                multi.set(jsonKey, JSON.stringify(jsonValue));
            }
            await multi.exec();

            this.setLocalEntry(hashKey, normalized);
            if (jsonValue !== undefined) {
                this.setLocalEntry(jsonKey, jsonValue);
            }
            return;
        }

        this.setLocalEntry(hashKey, hashValue);
        if (jsonValue !== undefined) {
            this.setLocalEntry(jsonKey, jsonValue);
        }
    }

    async getSetMembership(key, value, options = {}) {
        if (this.redisEnabled) {
            this.metrics.redisReads += 1;
            const found = await this.getReadClient(options).sIsMember(key, value);
            return Boolean(found);
        }
        const set = this.memory.get(key);
        return set ? set.has(value) : false;
    }

    async addSetValue(key, value, ttlSeconds) {
        if (this.redisEnabled) {
            this.metrics.redisWrites += 1;
            const multi = this.writeClient.multi().sAdd(key, value);
            if (ttlSeconds) {
                multi.expire(key, ttlSeconds);
            }
            await multi.exec();
            return;
        }
        const set = this.memory.get(key) || new Set();
        set.add(value);
        this.memory.set(key, set);
    }

    async incrementCounter(key, ttlSeconds, options = {}) {
        if (this.redisEnabled) {
            this.metrics.redisWrites += 1;
            const client = this.writeClient;
            const current = await client.incr(key);
            if (ttlSeconds && current === 1) {
                await client.expire(key, ttlSeconds);
            }
            return Number(current);
        }

        const current = Number(this.getLocalEntry(key) || 0) + 1;
        this.setLocalEntry(key, current, ttlSeconds ? ttlSeconds * 1000 : env.localCacheTtlMs);
        return current;
    }

    async getOrLoadJson(key, loader, options = {}) {
        const cached = await this.getJson(key, null, options);
        if (cached !== null && cached !== undefined) {
            this.metrics.cacheRebuildHits += 1;
            return cached;
        }

        this.metrics.cacheRebuildMisses += 1;
        const inflightKey = `load:${key}`;
        if (this.inflightLoads.has(inflightKey)) {
            return this.inflightLoads.get(inflightKey);
        }

        const task = this.withLock(`rebuild:${key}`, async () => {
            const secondCheck = await this.getJson(key, null, {
                ...options,
                preferPrimary: true
            });
            if (secondCheck !== null && secondCheck !== undefined) {
                return secondCheck;
            }

            const value = await loader();
            if (value !== null && value !== undefined) {
                await this.setJson(key, value, options.ttlSeconds);
            }
            return value;
        }, {
            retries: options.lockRetries ?? 3,
            retryDelayMs: options.lockRetryDelayMs ?? 20
        }).finally(() => {
            this.inflightLoads.delete(inflightKey);
        });

        this.inflightLoads.set(inflightKey, task);
        return task;
    }

    async delay(ms) {
        await new Promise((resolve) => setTimeout(resolve, ms));
    }

    async withLock(key, handler, options = {}) {
        const lockKey = `lock:${key}`;
        const token = `${Date.now()}-${Math.random()}`;
        const retries = options.retries ?? 10;
        const retryDelayMs = options.retryDelayMs ?? 10;

        if (this.redisEnabled) {
            if (this.isClosing || this.isClosed) {
                return handler();
            }

            for (let attempt = 0; attempt <= retries; attempt += 1) {
                const acquired = await this.writeClient.set(lockKey, token, { NX: true, EX: 5 });
                if (acquired) {
                    this.metrics.lockAcquired += 1;
                    try {
                        return await handler();
                    } finally {
                        try {
                            if (!this.isClosing && !this.isClosed) {
                                await this.writeClient.eval(RELEASE_LOCK_SCRIPT, {
                                    keys: [lockKey],
                                    arguments: [token]
                                });
                            }
                        } catch (error) {
                            if (error?.name !== 'ClientClosedError') {
                                throw error;
                            }
                        }
                    }
                }

                if (attempt < retries) {
                    this.metrics.lockRetries += 1;
                    await this.delay(retryDelayMs);
                }
            }

            this.metrics.lockFailures += 1;
            throw new Error('LOCK_BUSY');
        }

        for (let attempt = 0; attempt <= retries; attempt += 1) {
            if (!this.localLocks.has(lockKey)) {
                this.localLocks.set(lockKey, token);
                this.metrics.lockAcquired += 1;
                try {
                    return await handler();
                } finally {
                    this.localLocks.delete(lockKey);
                }
            }

            if (attempt < retries) {
                this.metrics.lockRetries += 1;
                await this.delay(retryDelayMs);
            }
        }

        this.metrics.lockFailures += 1;
        throw new Error('LOCK_BUSY');
    }

    getMetricsSnapshot() {
        const averageBidMs = this.metrics.bidSuccess
            ? Number((this.metrics.bidProcessingMsTotal / this.metrics.bidSuccess).toFixed(2))
            : 0;

        return {
            ...this.metrics,
            failureByCode: { ...this.metrics.failureByCode },
            averageBidMs,
            cacheMode: this.redisEnabled ? 'redis-layered' : 'memory',
            redisEnabled: this.redisEnabled,
            redisTopology: this.redisEnabled
                ? {
                    readUrl: env.redisReadUrl,
                    writeUrl: env.redisWriteUrl,
                    readWriteSeparated: env.redisReadUrl !== env.redisWriteUrl
                }
                : null,
            inflightLoadCount: this.inflightLoads.size,
            localLockCount: this.localLocks.size,
            memoryKeyCount: this.memory.size
        };
    }
}

module.exports = { CacheService };
