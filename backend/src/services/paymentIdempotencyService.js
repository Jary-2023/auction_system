const crypto = require('crypto');
const { sequelize, PaymentRequestToken } = require('../models');
const { HttpError } = require('../utils/httpError');

const TOKEN_TTL_SECONDS = 15 * 60;
const REDIS_TOKEN_PREFIX = 'paytoken:';
const LUA_CONSUME_PAYMENT_TOKEN = `
local current = redis.call("get", KEYS[1])
if not current then
  return 0
end
if current ~= ARGV[1] then
  return -1
end
redis.call("del", KEYS[1])
return 1
`;

function buildRedisTokenKey(token) {
    return `${REDIS_TOKEN_PREFIX}${token}`;
}

function buildToken() {
    return crypto.randomBytes(24).toString('hex');
}

function buildScopedBusinessKey(userId, businessKey) {
    return `user:${userId}:${businessKey}`;
}

function safeParseJson(value, fallback = null) {
    if (!value) {
        return fallback;
    }

    try {
        return JSON.parse(value);
    } catch (_error) {
        return fallback;
    }
}

class PaymentIdempotencyService {
    constructor(cacheService) {
        this.cacheService = cacheService;
        this.compensationTimers = new Map();
    }

    async issueToken({ businessType, businessKey, userId, amount, requestPayload, expiresInSeconds = TOKEN_TTL_SECONDS }) {
        const normalizedBusinessType = String(businessType || '').trim();
        const rawBusinessKey = String(businessKey || '').trim();
        const normalizedBusinessKey = buildScopedBusinessKey(userId, rawBusinessKey);
        if (!normalizedBusinessType || !normalizedBusinessKey) {
            throw new HttpError(400, 'businessType and businessKey are required', 'PAYMENT_TOKEN_INVALID');
        }

        const existing = await PaymentRequestToken.findOne({
            where: {
                businessType: normalizedBusinessType,
                businessKey: normalizedBusinessKey
            }
        });

        if (existing) {
            return {
                token: existing.token,
                status: existing.status,
                amount: Number(existing.amount || 0),
                businessType: existing.businessType,
                businessKey: rawBusinessKey,
                expiresAt: existing.expiresAt,
                response: safeParseJson(existing.responsePayload)
            };
        }

        const token = buildToken();
        const expiresAt = new Date(Date.now() + (expiresInSeconds * 1000));
        const created = await PaymentRequestToken.create({
            businessType: normalizedBusinessType,
            businessKey: normalizedBusinessKey,
            token,
            userId,
            amount: Number(amount || 0),
            status: 'PENDING',
            version: 0,
            requestPayload: requestPayload ? JSON.stringify(requestPayload) : null,
            responsePayload: null,
            providerStatus: 'NOT_PAID',
            expiresAt
        });

        if (this.cacheService.redisEnabled) {
            await this.cacheService.getWriteClient(buildRedisTokenKey(token)).set(buildRedisTokenKey(token), normalizedBusinessKey, {
                EX: expiresInSeconds
            });
        } else {
            this.cacheService.setLocalEntry(buildRedisTokenKey(token), normalizedBusinessKey, expiresInSeconds * 1000);
        }

        return {
            token: created.token,
            status: created.status,
            amount: Number(created.amount || 0),
            businessType: created.businessType,
            businessKey: rawBusinessKey,
            expiresAt: created.expiresAt,
            response: null
        };
    }

    async consumeToken(token, expectedBusinessKey) {
        const record = await PaymentRequestToken.findOne({
            where: { token }
        });
        if (!record) {
            throw new HttpError(404, 'payment token not found', 'PAYMENT_TOKEN_NOT_FOUND');
        }

        if (record.expiresAt && new Date(record.expiresAt).getTime() <= Date.now()) {
            throw new HttpError(410, 'payment token expired', 'PAYMENT_TOKEN_EXPIRED');
        }

        if (expectedBusinessKey && record.businessKey !== expectedBusinessKey) {
            throw new HttpError(409, 'payment token business mismatch', 'PAYMENT_TOKEN_MISMATCH');
        }

        if (record.status === 'SUCCESS') {
            return {
                record,
                repeated: true,
                response: safeParseJson(record.responsePayload)
            };
        }

        if (record.status === 'PROCESSING') {
            throw new HttpError(409, 'payment request is processing', 'PAYMENT_REQUEST_PROCESSING');
        }

        if (record.status === 'FAILED') {
            throw new HttpError(409, 'payment request already failed', 'PAYMENT_REQUEST_FAILED');
        }

        if (this.cacheService.redisEnabled) {
            const result = await this.cacheService.getWriteClient(buildRedisTokenKey(token)).eval(LUA_CONSUME_PAYMENT_TOKEN, {
                keys: [buildRedisTokenKey(token)],
                arguments: [record.businessKey]
            });

            if (Number(result) === -1) {
                throw new HttpError(409, 'payment token business mismatch', 'PAYMENT_TOKEN_MISMATCH');
            }
            if (Number(result) !== 1) {
                throw new HttpError(409, 'payment token already consumed', 'PAYMENT_TOKEN_ALREADY_CONSUMED');
            }
        }

        const [updatedCount] = await PaymentRequestToken.update({
            status: 'PROCESSING',
            version: Number(record.version || 0) + 1
        }, {
            where: {
                id: record.id,
                status: 'PENDING',
                version: Number(record.version || 0)
            }
        });

        if (!updatedCount) {
            const latest = await PaymentRequestToken.findByPk(record.id);
            if (latest?.status === 'SUCCESS') {
                return {
                    record: latest,
                    repeated: true,
                    response: safeParseJson(latest.responsePayload)
                };
            }
            throw new HttpError(409, 'payment request state changed', 'PAYMENT_REQUEST_STATE_CHANGED');
        }

        const latest = await PaymentRequestToken.findByPk(record.id);
        return {
            record: latest,
            repeated: false,
            response: null
        };
    }

    async markSuccess(recordId, responsePayload, providerStatus = 'PAID') {
        await PaymentRequestToken.update({
            status: 'SUCCESS',
            responsePayload: responsePayload ? JSON.stringify(responsePayload) : null,
            providerStatus,
            processedAt: new Date(),
            lastCheckedAt: new Date()
        }, {
            where: { id: recordId }
        });
        this.clearCompensation(recordId);
    }

    async markFailed(recordId, errorMessage, providerStatus = 'FAILED') {
        await PaymentRequestToken.update({
            status: 'FAILED',
            responsePayload: null,
            providerStatus,
            processedAt: new Date(),
            lastCheckedAt: new Date()
        }, {
            where: { id: recordId }
        });
        this.clearCompensation(recordId);
    }

    scheduleCompensation(record) {
        this.clearCompensation(record.id);
        const timer = setTimeout(async () => {
            await PaymentRequestToken.update({
                lastCheckedAt: new Date()
            }, {
                where: {
                    id: record.id,
                    status: 'PROCESSING'
                }
            });
        }, 3 * 60 * 1000);

        this.compensationTimers.set(String(record.id), timer);
    }

    clearCompensation(recordId) {
        const key = String(recordId);
        const timer = this.compensationTimers.get(key);
        if (timer) {
            clearTimeout(timer);
            this.compensationTimers.delete(key);
        }
    }

    shutdown() {
        for (const timer of this.compensationTimers.values()) {
            clearTimeout(timer);
        }
        this.compensationTimers.clear();
    }

    async withExecution(token, expectedBusinessKey, executor) {
        const consumed = await this.consumeToken(token, expectedBusinessKey);
        if (consumed.repeated) {
            return consumed.response;
        }

        this.scheduleCompensation(consumed.record);

        try {
            const response = await sequelize.transaction(async (transaction) => executor({
                tokenRecord: consumed.record,
                transaction
            }));
            await this.markSuccess(consumed.record.id, response, 'PAID');
            return response;
        } catch (error) {
            await this.markFailed(consumed.record.id, error.message, 'FAILED');
            throw error;
        }
    }
}

module.exports = {
    PaymentIdempotencyService
};
