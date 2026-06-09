const { HttpError } = require('../utils/httpError');
const { extractClientIp } = require('./ipProtection');
const { buildPrimaryCounterOptions, buildPrimaryJsonOptions } = require('../services/cacheReadPolicies');

function normalizeKeyPart(value, fallback = 'anonymous') {
    if (value === null || value === undefined || value === '') {
        return fallback;
    }

    return String(value).replace(/[^a-zA-Z0-9:_-]/g, '_');
}

function createRateLimiterMiddleware(cacheService, options = {}) {
    const {
        scope = 'default',
        windowSeconds = 60,
        maxRequests = 60,
        blockSeconds = 60,
        keyBuilders = [],
        message = 'too many requests, temporarily blocked'
    } = options;

    if (!cacheService) {
        throw new Error('cacheService is required for rate limiter');
    }

    return async (req, _res, next) => {
        try {
            const ip = req.clientIp || extractClientIp(req);
            const keyParts = keyBuilders
                .map((builder) => builder(req, { ip }))
                .filter(Boolean)
                .map((entry) => ({
                    dimension: normalizeKeyPart(entry.dimension, 'default'),
                    value: normalizeKeyPart(entry.value)
                }));

            for (const keyPart of keyParts) {
                const blockKey = `security:block:${scope}:${keyPart.dimension}:${keyPart.value}`;
                const counterKey = `security:rate:${scope}:${keyPart.dimension}:${keyPart.value}:${Math.floor(Date.now() / (windowSeconds * 1000))}`;

                const blocked = await cacheService.getJson(blockKey, null, {
                    ...buildPrimaryJsonOptions({
                        useLocalCache: false
                    })
                });

                if (blocked) {
                    throw new HttpError(429, message, 'RATE_LIMIT_BLOCKED', {
                        scope,
                        dimension: keyPart.dimension
                    });
                }

                const current = Number(await cacheService.incrementCounter(counterKey, windowSeconds, {
                    ...buildPrimaryCounterOptions()
                }));

                if (current > maxRequests) {
                    await cacheService.setJson(blockKey, {
                        blockedAt: Date.now(),
                        scope,
                        dimension: keyPart.dimension
                    }, blockSeconds);
                    throw new HttpError(429, message, 'RATE_LIMITED', {
                        scope,
                        dimension: keyPart.dimension
                    });
                }
            }

            next();
        } catch (error) {
            next(error);
        }
    };
}

module.exports = {
    createRateLimiterMiddleware
};
