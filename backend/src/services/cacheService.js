const { createClient } = require('redis');
const env = require('../config/env');

const RELEASE_LOCK_SCRIPT = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
end
return 0
`;

const PRIMARY_READ_KEY_PATTERNS = [
    /^auction:\d+:state$/,
    /^auction:\d+:window:[^:]+:bids$/,
    /^auction:\d+:idempotency$/,
    /^auction:\d+:recommended-bids$/,
    /^auction:\d+:sync-meta$/,
    /^paytoken:/,
    /^queue:payment:post-actions/,
    /^cache:invalidation:queue$/
];

class CacheService {
    constructor() {
        this.memory = new Map();
        this.localLocks = new Map();
        this.inflightLoads = new Map();
        this.activeRebuilds = 0;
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
            recommendedBidCacheHits: 0,
            recommendedBidCacheMisses: 0,
            redisReads: 0,
            redisPrimaryReads: 0,
            redisReplicaReads: 0,
            redisWrites: 0,
            idempotencyHits: 0,
            cacheRebuildHits: 0,
            cacheRebuildMisses: 0,
            cacheStaleHits: 0,
            cacheNullHits: 0,
            cacheRebuildWaits: 0,
            cacheRebuildRejected: 0,
            dbFallbackTotal: 0,
            dbFallbackRejected: 0,
            bidProcessingMsTotal: 0,
            bidProcessingMsMax: 0,
            bidInFlight: 0,
            lastBidFinishedAt: null,
            bidStageTotals: {},
            bidStageMax: {},
            settleStageTotals: {},
            settleStageMax: {},
            httpRequestsTotal: 0,
            http4xxTotal: 0,
            http5xxTotal: 0,
            httpRequestDurationMsTotal: 0,
            httpRequestDurationMsMax: 0,
            failureByCode: {}
        };
        this.redisEnabled = false;
        this.readClient = null;
        this.writeClient = null;
        this.readClients = [];
        this.writeClients = [];
        this.isClosing = false;
        this.isClosed = false;
        this.lastRedisErrorAt = null;
        this.lastRedisErrorMessage = null;
    }

    computeShardIndex(key, size) {
        const count = Math.max(1, Number(size || 1));
        if (count <= 1) {
            return 0;
        }
        const source = String(key || '');
        let hash = 0;
        for (let index = 0; index < source.length; index += 1) {
            hash = ((hash * 31) + source.charCodeAt(index)) >>> 0;
        }
        return hash % count;
    }

    getShardClients(key) {
        const shardCount = Math.max(this.readClients.length, this.writeClients.length, 1);
        const shardIndex = this.computeShardIndex(key, shardCount);
        return {
            readClient: this.readClients[shardIndex] || this.readClient || this.writeClient,
            writeClient: this.writeClients[shardIndex] || this.writeClient || this.readClient
        };
    }

    buildManagedEnvelope(value, options = {}) {
        const baseTtlSeconds = Number(options.ttlSeconds || 0);
        const nullTtlSeconds = Number(options.nullTtlSeconds ?? env.cacheNullTtlSeconds);
        const staleTtlSeconds = Number(options.staleTtlSeconds ?? env.cacheStaleTtlSeconds);
        const isNull = value === null || value === undefined;
        const ttlSeconds = isNull ? nullTtlSeconds : baseTtlSeconds;
        const ttlMs = this.resolveTtlMs(ttlSeconds, {
            jitterRatio: options.jitterRatio
        });
        const freshUntil = Date.now() + ttlMs;

        return {
            __cacheEnvelope: true,
            isNull,
            data: isNull ? null : value,
            freshUntil,
            staleUntil: freshUntil + Math.max(0, staleTtlSeconds * 1000)
        };
    }

    isManagedEnvelope(value) {
        return Boolean(value && typeof value === 'object' && value.__cacheEnvelope);
    }

    resolveTtlMs(ttlSeconds, options = {}) {
        const numericTtlSeconds = Number(ttlSeconds || 0);
        if (!numericTtlSeconds) {
            return env.localCacheTtlMs;
        }

        const jitterRatio = Math.max(0, Number(options.jitterRatio ?? env.cacheTtlJitterRatio) || 0);
        const baseMs = numericTtlSeconds * 1000;
        const jitterMs = jitterRatio ? Math.floor(Math.random() * baseMs * jitterRatio) : 0;
        return baseMs + jitterMs;
    }

    async readManagedEnvelope(key, options = {}) {
        const useLocalCache = options.useLocalCache !== false;
        const localValue = useLocalCache ? this.getLocalEntry(key) : null;
        if (this.isManagedEnvelope(localValue)) {
            return localValue;
        }

        if (!this.redisEnabled) {
            return null;
        }

        this.metrics.cacheReads += 1;
        this.metrics.redisReads += 1;
        const payload = await this.getReadClient(options, key).get(key);
        if (!payload) {
            return null;
        }

        const parsed = JSON.parse(payload);
        if (!this.isManagedEnvelope(parsed)) {
            return null;
        }

        if (useLocalCache) {
            const localTtlMs = Math.max(0, parsed.staleUntil - Date.now());
            if (localTtlMs > 0) {
                this.setLocalEntry(key, parsed, localTtlMs);
            }
        }

        return parsed;
    }

    async writeManagedEnvelope(key, envelope, options = {}) {
        const localTtlMs = Math.max(0, envelope.staleUntil - Date.now());
        if (this.redisEnabled) {
            this.metrics.cacheWrites += 1;
            this.metrics.redisWrites += 1;
            await this.getWriteClient(key).set(key, JSON.stringify(envelope), {
                PX: Math.max(1, envelope.staleUntil - Date.now())
            });
        }

        if (options.useLocalCache !== false && localTtlMs > 0) {
            this.setLocalEntry(key, envelope, localTtlMs);
        } else if (options.useLocalCache !== false && localTtlMs <= 0) {
            this.memory.delete(key);
        }
    }

    normalizeManagedHit(envelope) {
        return envelope.isNull ? null : envelope.data;
    }

    async tryReturnManagedValueOrStale(key, options = {}) {
        const envelope = await this.readManagedEnvelope(key, options);
        if (!envelope) {
            return {
                status: 'miss',
                value: null,
                envelope: null
            };
        }

        if (envelope.freshUntil > Date.now()) {
            if (envelope.isNull) {
                this.metrics.cacheNullHits += 1;
            } else {
                this.metrics.cacheRebuildHits += 1;
            }
            return {
                status: 'fresh',
                value: this.normalizeManagedHit(envelope),
                envelope
            };
        }

        if (envelope.staleUntil > Date.now()) {
            if (options.allowStale === false) {
                return {
                    status: 'miss',
                    value: null,
                    envelope
                };
            }
            this.metrics.cacheStaleHits += 1;
            if (envelope.isNull) {
                this.metrics.cacheNullHits += 1;
            }
            return {
                status: 'stale',
                value: this.normalizeManagedHit(envelope),
                envelope
            };
        }

        return {
            status: 'miss',
            value: null,
            envelope: null
        };
    }

    getReadClient(options = {}, key = '') {
        const { readClient, writeClient } = this.getShardClients(key);
        const replicaLagMs = Number(env.redisReplicaLagMs || 0);
        const replicaLagThresholdMs = Math.max(0, Number(env.redisReplicaLagThresholdMs || 0));
        const shouldFallbackToPrimary = replicaLagThresholdMs > 0 && replicaLagMs > replicaLagThresholdMs;
        const resolvedOptions = this.resolveReadOptions(key, options);
        if (resolvedOptions.preferPrimary && writeClient) {
            this.metrics.redisPrimaryReads += 1;
            if (options.preferPrimary) {
                this.metrics.redisForcedPrimaryReads = Number(this.metrics.redisForcedPrimaryReads || 0) + 1;
            } else if (resolvedOptions.autoPreferPrimary) {
                this.metrics.redisAutoPrimaryReads = Number(this.metrics.redisAutoPrimaryReads || 0) + 1;
            }
            return writeClient;
        }
        if (shouldFallbackToPrimary && writeClient) {
            this.metrics.redisPrimaryReads += 1;
            this.metrics.redisReplicaLagFallbacks = Number(this.metrics.redisReplicaLagFallbacks || 0) + 1;
            return writeClient;
        }
        if ((readClient || writeClient) === writeClient) {
            this.metrics.redisPrimaryReads += 1;
        } else {
            this.metrics.redisReplicaReads += 1;
        }
        return readClient || writeClient;
    }

    resolveReadOptions(key = '', options = {}) {
        const autoPreferPrimary = this.shouldPreferPrimaryForKey(key);
        return {
            ...options,
            preferPrimary: Boolean(options.preferPrimary || autoPreferPrimary),
            autoPreferPrimary
        };
    }

    shouldPreferPrimaryForKey(key = '') {
        const normalizedKey = String(key || '');
        return PRIMARY_READ_KEY_PATTERNS.some((pattern) => pattern.test(normalizedKey));
    }

    getWriteClient(key = '') {
        const { writeClient, readClient } = this.getShardClients(key);
        return writeClient || readClient;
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

        const readUrls = env.redisShardReadUrls.length ? env.redisShardReadUrls : [env.redisReadUrl];
        const writeUrls = env.redisShardWriteUrls.length ? env.redisShardWriteUrls : [env.redisWriteUrl];
        this.readClients = readUrls.filter(Boolean).map((url) => createClient({ url }));
        this.writeClients = writeUrls.filter(Boolean).map((url) => createClient({ url }));
        this.readClient = this.readClients[0] || null;
        this.writeClient = this.writeClients[0] || null;

        const handleError = (error) => {
            this.redisEnabled = false;
            this.lastRedisErrorAt = new Date().toISOString();
            this.lastRedisErrorMessage = error?.message || 'REDIS_CONNECTION_ERROR';
        };

        this.readClients.forEach((client) => client.on('error', handleError));
        this.writeClients.forEach((client) => client.on('error', handleError));

        try {
            for (const client of this.writeClients) {
                // eslint-disable-next-line no-await-in-loop
                await client.connect();
            }
            if (
                this.readClients.length === this.writeClients.length
                && this.readClients.length > 0
                && readUrls.every((url, index) => url === writeUrls[index])
            ) {
                this.readClients = this.writeClients;
                this.readClient = this.writeClient;
            } else {
                for (const client of this.readClients) {
                    // eslint-disable-next-line no-await-in-loop
                    await client.connect();
                }
            }
            this.redisEnabled = true;
        } catch (_error) {
            this.redisEnabled = false;
        }
    }

    async disconnect() {
        this.isClosing = true;
        for (const client of new Set([...this.readClients, ...this.writeClients].filter(Boolean))) {
            // eslint-disable-next-line no-await-in-loop
            await client.quit();
        }
        this.redisEnabled = false;
        this.isClosed = true;
    }

    clearLocalCache(reason = 'manual') {
        this.memory.clear();
        this.inflightLoads.clear();
        this.metrics.localCacheClears = Number(this.metrics.localCacheClears || 0) + 1;
        this.metrics.lastLocalCacheClearReason = reason;
        this.metrics.lastLocalCacheClearAt = new Date().toISOString();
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
            const value = await this.getReadClient(options, key).get(key);
            const parsed = value ? JSON.parse(value) : fallback;
            if (useLocalCache && parsed !== null && parsed !== undefined) {
                this.setLocalEntry(key, parsed, localTtlMs);
            }
            return parsed;
        }

        return fallback;
    }

    async setJson(key, value, ttlSeconds, options = {}) {
        this.metrics.cacheWrites += 1;
        const useLocalCache = options.useLocalCache !== false;
        const localTtlMs = options.localTtlMs ?? (ttlSeconds ? ttlSeconds * 1000 : env.localCacheTtlMs);
        if (this.redisEnabled) {
            this.metrics.redisWrites += 1;
            const text = JSON.stringify(value);
            if (ttlSeconds) {
                await this.getWriteClient(key).set(key, text, { EX: ttlSeconds });
            } else {
                await this.getWriteClient(key).set(key, text);
            }
            if (useLocalCache) {
                this.setLocalEntry(key, value, localTtlMs);
            } else {
                this.memory.delete(key);
            }
            return;
        }

        if (useLocalCache) {
            this.setLocalEntry(key, value, localTtlMs);
        } else {
            this.memory.delete(key);
        }
    }

    async appendJsonItem(key, value, ttlSeconds) {
        this.metrics.cacheWrites += 1;
        if (this.redisEnabled) {
            this.metrics.redisWrites += 1;
            await this.getWriteClient(key).rPush(key, JSON.stringify(value));
            if (ttlSeconds) {
                await this.getWriteClient(key).expire(key, ttlSeconds);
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
            const values = await this.getReadClient(options, key).lRange(key, 0, -1);
            return values.map((item) => JSON.parse(item));
        }

        const current = this.getLocalEntry(key);
        return Array.isArray(current) ? current : [];
    }

    async deleteKey(key) {
        if (this.redisEnabled) {
            this.metrics.redisWrites += 1;
            await this.getWriteClient(key).del(key);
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
            const clientGroups = new Map();
            uniqueKeys.forEach((key) => {
                const client = this.getWriteClient(key);
                const bucket = clientGroups.get(client) || [];
                bucket.push(key);
                clientGroups.set(client, bucket);
            });
            for (const [client, groupedKeys] of clientGroups.entries()) {
                // eslint-disable-next-line no-await-in-loop
                await client.del(groupedKeys);
            }
        }
    }

    async setIfAbsent(key, value, ttlMs) {
        this.metrics.cacheWrites += 1;
        if (this.redisEnabled) {
            this.metrics.redisWrites += 1;
            const text = typeof value === 'string' ? value : JSON.stringify(value);
            const result = await this.getWriteClient(key).set(key, text, {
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
            const value = await this.getReadClient(options, key).hGetAll(key);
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
            await this.getWriteClient(key).hSet(key, normalized);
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
            const results = await this.getReadClient(options, hashKey)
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

            const multi = this.getWriteClient(hashKey).multi().hSet(hashKey, normalized);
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
            const found = await this.getReadClient(options, key).sIsMember(key, value);
            return Boolean(found);
        }
        const set = this.memory.get(key);
        return set ? set.has(value) : false;
    }

    async addSetValue(key, value, ttlSeconds) {
        if (this.redisEnabled) {
            this.metrics.redisWrites += 1;
            const multi = this.getWriteClient(key).multi().sAdd(key, value);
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
            const client = this.getWriteClient(key);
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
        const managedState = await this.tryReturnManagedValueOrStale(key, options);
        if (managedState.status === 'fresh') {
            return managedState.value;
        }

        const inflightKey = `load:${key}`;
        if (managedState.status === 'stale') {
            this.scheduleManagedRefresh(key, loader, options, managedState.envelope, inflightKey);
            return managedState.value;
        }

        this.metrics.cacheRebuildMisses += 1;
        if (this.inflightLoads.has(inflightKey)) {
            this.metrics.cacheRebuildWaits += 1;
            return this.inflightLoads.get(inflightKey);
        }

        const task = this.rebuildManagedValue(key, loader, options, inflightKey).finally(() => {
            this.inflightLoads.delete(inflightKey);
        });

        this.inflightLoads.set(inflightKey, task);
        return task;
    }

    scheduleManagedRefresh(key, loader, options, staleEnvelope, inflightKey) {
        if (this.inflightLoads.has(inflightKey)) {
            return;
        }

        const refreshTask = this.rebuildManagedValue(key, loader, options, inflightKey, {
            staleEnvelope,
            returnStaleOnThrottle: true
        }).finally(() => {
            this.inflightLoads.delete(inflightKey);
        });

        this.inflightLoads.set(inflightKey, refreshTask);
        refreshTask.catch(() => null);
    }

    async rebuildManagedValue(key, loader, options, inflightKey, fallback = {}) {
        const maxConcurrentRebuilds = Number(options.rebuildConcurrencyLimit ?? env.cacheRebuildMaxConcurrency);
        if (maxConcurrentRebuilds > 0 && this.activeRebuilds >= maxConcurrentRebuilds) {
            this.metrics.cacheRebuildRejected += 1;
            this.metrics.dbFallbackRejected += 1;
            if (fallback.returnStaleOnThrottle && fallback.staleEnvelope) {
                return this.normalizeManagedHit(fallback.staleEnvelope);
            }
            if (options.rebuildRejectOnThrottle !== false) {
                return null;
            }
            await this.delay(Number(options.rebuildRetryDelayMs ?? env.cacheRebuildRetryDelayMs));
            const retried = await this.tryReturnManagedValueOrStale(key, {
                ...options,
                preferPrimary: true,
                allowStale: true
            });
            if (retried.status === 'fresh' || retried.status === 'stale') {
                return retried.value;
            }
        }

        this.activeRebuilds += 1;
        this.metrics.dbFallbackTotal += 1;
        try {
            return await this.withLock(`rebuild:${key}`, async () => {
                const secondCheck = await this.tryReturnManagedValueOrStale(key, {
                    ...options,
                    preferPrimary: true,
                    allowStale: false
                });
                if (secondCheck.status === 'fresh' || secondCheck.status === 'stale') {
                    return secondCheck.value;
                }

                const loadedValue = await loader();
                if (loadedValue !== null && loadedValue !== undefined || options.cacheNull) {
                    const envelope = this.buildManagedEnvelope(loadedValue, options);
                    await this.writeManagedEnvelope(key, envelope, options);
                }
                return loadedValue ?? null;
            }, {
                retries: options.lockRetries ?? 3,
                retryDelayMs: options.lockRetryDelayMs ?? 20
            });
        } finally {
            this.activeRebuilds = Math.max(0, this.activeRebuilds - 1);
        }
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
                const acquired = await this.getWriteClient(lockKey).set(lockKey, token, { NX: true, EX: 5 });
                if (acquired) {
                    this.metrics.lockAcquired += 1;
                    try {
                        return await handler();
                    } finally {
                        try {
                            if (!this.isClosing && !this.isClosed) {
                                await this.getWriteClient(lockKey).eval(RELEASE_LOCK_SCRIPT, {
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
        const averageHttpRequestMs = this.metrics.httpRequestsTotal
            ? Number((this.metrics.httpRequestDurationMsTotal / this.metrics.httpRequestsTotal).toFixed(2))
            : 0;

        return {
            ...this.metrics,
            failureByCode: { ...this.metrics.failureByCode },
            averageBidMs,
            averageHttpRequestMs,
            cacheMode: this.redisEnabled ? 'redis-layered' : 'memory',
            cacheModeDetail: this.redisEnabled ? 'redis-layered' : 'degraded-memory-db',
            redisEnabled: this.redisEnabled,
            redisReplicaLagMs: Number(env.redisReplicaLagMs || 0),
            redisReplicaLagThresholdMs: Number(env.redisReplicaLagThresholdMs || 0),
            redisReplicaHealthy: Number(env.redisReplicaLagMs || 0) <= Math.max(0, Number(env.redisReplicaLagThresholdMs || 0)),
            lastRedisErrorAt: this.lastRedisErrorAt,
            lastRedisErrorMessage: this.lastRedisErrorMessage,
            redisTopology: this.redisEnabled
                ? {
                    readUrl: env.redisReadUrl,
                    writeUrl: env.redisWriteUrl,
                    readWriteSeparated: env.redisReadUrl !== env.redisWriteUrl,
                    replicaLagMs: Number(env.redisReplicaLagMs || 0),
                    replicaLagThresholdMs: Number(env.redisReplicaLagThresholdMs || 0)
                }
                : null,
            activeRebuilds: this.activeRebuilds,
            inflightLoadCount: this.inflightLoads.size,
            localLockCount: this.localLocks.size,
            memoryKeyCount: this.memory.size
        };
    }
}

module.exports = { CacheService };
