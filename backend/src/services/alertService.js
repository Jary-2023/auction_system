const { URLSearchParams } = require('url');
const env = require('../config/env');
const { logger } = require('../lib/logger');

function sanitizeSegment(value) {
    return String(value || 'unknown').replace(/[^a-zA-Z0-9:_-]/g, '_');
}

class AlertService {
    constructor(cacheService, options = {}) {
        this.cacheService = cacheService;
        this.fetchImpl = options.fetchImpl || global.fetch;
    }

    async trigger(alert) {
        const normalized = this.normalizeAlert(alert);
        const throttled = await this.shouldThrottle(normalized);
        if (throttled) {
            return {
                delivered: false,
                throttled: true,
                alert: normalized
            };
        }

        logger.warn({ alert: normalized }, 'alert triggered');

        if (!this.isMessagePusherConfigured()) {
            return {
                delivered: false,
                throttled: false,
                skipped: true,
                reason: 'message_pusher_not_configured',
                alert: normalized
            };
        }

        if (typeof this.fetchImpl !== 'function') {
            return {
                delivered: false,
                throttled: false,
                skipped: true,
                reason: 'fetch_not_available',
                alert: normalized
            };
        }

        try {
            const response = await this.fetchImpl(this.buildPushUrl(normalized), {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    title: normalized.title,
                    description: normalized.description,
                    content: normalized.content,
                    token: env.alertMessagePusherToken,
                    channel: env.alertMessagePusherChannel,
                    to: env.alertEmailReceiver || undefined
                })
            });

            if (!response.ok) {
                throw new Error(`message_pusher_http_${response.status}`);
            }

            return {
                delivered: true,
                throttled: false,
                alert: normalized
            };
        } catch (error) {
            logger.error({ alert: normalized, error }, 'alert delivery failed');
            return {
                delivered: false,
                throttled: false,
                error: error.message,
                alert: normalized
            };
        }
    }

    normalizeAlert(alert) {
        const scope = alert.scope || 'system';
        const severity = alert.severity || 'warn';
        const type = alert.type || 'unknown_alert';
        const resourceId = alert.resourceId ? String(alert.resourceId) : null;
        const title = alert.title || `[${severity.toUpperCase()}] ${type}`;
        const description = alert.description || title;
        const content = alert.content || description;

        return {
            scope,
            severity,
            type,
            resourceId,
            title,
            description,
            content,
            details: alert.details || null
        };
    }

    async shouldThrottle(alert) {
        const key = `alert:${sanitizeSegment(alert.scope)}:${sanitizeSegment(alert.type)}:${sanitizeSegment(alert.resourceId || 'global')}`;
        const count = await this.cacheService.incrementCounter(key, Math.ceil(env.alertCooldownMs / 1000));
        return Number(count) > 1;
    }

    isMessagePusherConfigured() {
        return Boolean(
            env.alertMessagePusherBaseUrl
            && env.alertMessagePusherUser
            && env.alertMessagePusherToken
        );
    }

    buildPushUrl() {
        const baseUrl = env.alertMessagePusherBaseUrl.replace(/\/$/, '');
        const path = `/push/${encodeURIComponent(env.alertMessagePusherUser)}`;
        const query = new URLSearchParams();
        if (env.alertMessagePusherChannel) {
            query.set('channel', env.alertMessagePusherChannel);
        }
        return `${baseUrl}${path}?${query.toString()}`;
    }

    getStatusSnapshot() {
        return {
            configured: this.isMessagePusherConfigured(),
            channel: env.alertMessagePusherChannel || null,
            hasReceiver: Boolean(env.alertEmailReceiver),
            cooldownMs: env.alertCooldownMs
        };
    }
}

module.exports = { AlertService };
