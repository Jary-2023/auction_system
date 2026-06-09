const { HttpError } = require('../utils/httpError');
const env = require('../config/env');
const { buildPrimaryCounterOptions, buildPrimaryJsonOptions } = require('../services/cacheReadPolicies');

function extractClientIp(req) {
    const forwardedFor = req.headers['x-forwarded-for'];
    if (typeof forwardedFor === 'string' && forwardedFor.trim()) {
        return forwardedFor.split(',')[0].trim();
    }

    return req.ip || req.socket?.remoteAddress || 'unknown';
}

function createIpProtectionMiddleware(cacheService, options = {}) {
    const {
        windowSeconds = 60,
        maxRequests = 240,
        blockSeconds = 300,
        scope = 'global'
    } = options;

    return async (req, _res, next) => {
        try {
            const ip = extractClientIp(req);
            if (
                env.ipProtectionTrustLocalhost
                && ['127.0.0.1', '::1', '::ffff:127.0.0.1', 'localhost'].includes(ip)
            ) {
                req.clientIp = ip;
                next();
                return;
            }
            const blockKey = `security:block:${scope}:${ip}`;
            const counterKey = `security:rate:${scope}:${ip}:${Math.floor(Date.now() / (windowSeconds * 1000))}`;

            const blocked = await cacheService.getJson(blockKey, null, {
                ...buildPrimaryJsonOptions({
                    useLocalCache: false
                })
            });

            if (blocked) {
                throw new HttpError(429, 'too many requests from this ip, temporarily blocked', 'IP_TEMP_BLOCKED');
            }

            const current = Number(await cacheService.incrementCounter(counterKey, windowSeconds, {
                ...buildPrimaryCounterOptions()
            }));

            if (current > maxRequests) {
                await cacheService.setJson(blockKey, {
                    blockedAt: Date.now(),
                    scope
                }, blockSeconds);
                throw new HttpError(429, 'too many requests from this ip, temporarily blocked', 'IP_RATE_LIMITED');
            }

            req.clientIp = ip;
            next();
        } catch (error) {
            next(error);
        }
    };
}

module.exports = {
    createIpProtectionMiddleware,
    extractClientIp
};
