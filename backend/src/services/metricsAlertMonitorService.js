const env = require('../config/env');
const { logger } = require('../lib/logger');

const DEFAULT_POLL_INTERVAL_MS = 60 * 1000;

class MetricsAlertMonitorService {
    constructor({
        cacheService,
        syncService,
        paymentPostActionQueueService,
        settlementWorkerService,
        alertService
    } = {}, options = {}) {
        this.cacheService = cacheService;
        this.syncService = syncService;
        this.paymentPostActionQueueService = paymentPostActionQueueService;
        this.settlementWorkerService = settlementWorkerService;
        this.alertService = alertService;
        this.enabled = options.enabled ?? env.metricsAlertMonitorEnabled;
        this.pollIntervalMs = Math.max(5_000, Number(options.pollIntervalMs ?? env.metricsAlertMonitorIntervalMs ?? DEFAULT_POLL_INTERVAL_MS));
        this.timer = null;
        this.lastSnapshot = null;
        this.lastRunAt = null;
        this.lastFindings = [];
        this.lastResults = [];
    }

    start() {
        if (!this.enabled || this.timer) {
            return;
        }
        this.timer = setInterval(() => {
            this.runCheck().catch((error) => {
                logger.error({ error }, 'metrics alert monitor tick failed');
            });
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

    captureSnapshot() {
        return {
            cache: this.cacheService?.getMetricsSnapshot?.() || {},
            sync: this.syncService?.getEventCounters?.() || {},
            paymentPostActions: this.paymentPostActionQueueService?.getMetricsSnapshot?.() || {},
            settlementWorker: this.settlementWorkerService?.getMetricsSnapshot?.() || {},
            capturedAt: new Date().toISOString()
        };
    }

    evaluate(snapshot, previousSnapshot = null) {
        const findings = [];
        const paymentMetrics = snapshot.paymentPostActions || {};
        const syncMetrics = snapshot.sync || {};
        const cacheMetrics = snapshot.cache || {};

        if (Number(paymentMetrics.dlq || 0) > 0) {
            findings.push({
                type: 'payment_post_actions_dlq',
                severity: 'error',
                resourceId: 'payment-post-actions',
                title: '支付后置队列出现 DLQ 积压',
                description: `dlq=${Number(paymentMetrics.dlq || 0)}`,
                content: [
                    `dlq: ${Number(paymentMetrics.dlq || 0)}`,
                    `processed: ${Number(paymentMetrics.processed || 0)}`,
                    `retried: ${Number(paymentMetrics.retried || 0)}`,
                    `lastDlqAt: ${paymentMetrics.lastDlqAt || ''}`
                ].join('\n')
            });
        }

        const handlerFailuresDelta = Number(paymentMetrics.handlerFailures || 0) - Number(previousSnapshot?.paymentPostActions?.handlerFailures || 0);
        if (handlerFailuresDelta > 0) {
            findings.push({
                type: 'payment_post_actions_handler_failure_spike',
                severity: 'warn',
                resourceId: 'payment-post-actions',
                title: '支付后置处理失败计数增长',
                description: `handlerFailuresDelta=${handlerFailuresDelta}`,
                content: [
                    `handlerFailuresDelta: ${handlerFailuresDelta}`,
                    `handlerFailuresTotal: ${Number(paymentMetrics.handlerFailures || 0)}`,
                    `lastFailureAt: ${paymentMetrics.lastFailureAt || ''}`
                ].join('\n')
            });
        }

        const versionGapDelta = Number(syncMetrics.versionGapCount || 0) - Number(previousSnapshot?.sync?.versionGapCount || 0);
        if (versionGapDelta > 0) {
            findings.push({
                type: 'realtime_version_gap_detected',
                severity: 'warn',
                resourceId: 'auction-sync',
                title: '实时同步出现 version gap',
                description: `versionGapDelta=${versionGapDelta}`,
                content: [
                    `versionGapDelta: ${versionGapDelta}`,
                    `versionGapCount: ${Number(syncMetrics.versionGapCount || 0)}`,
                    `resyncRequestCount: ${Number(syncMetrics.resyncRequestCount || 0)}`,
                    `resyncSuccessCount: ${Number(syncMetrics.resyncSuccessCount || 0)}`
                ].join('\n')
            });
        }

        if (cacheMetrics.cacheMode && cacheMetrics.cacheMode !== 'redis-layered') {
            findings.push({
                type: 'cache_mode_degraded',
                severity: 'error',
                resourceId: 'cache-service',
                title: '缓存已降级为非分层 Redis 模式',
                description: `cacheMode=${cacheMetrics.cacheMode}`,
                content: [
                    `cacheMode: ${cacheMetrics.cacheMode}`,
                    `cacheModeDetail: ${cacheMetrics.cacheModeDetail || ''}`,
                    `redisEnabled: ${Boolean(cacheMetrics.redisEnabled)}`
                ].join('\n')
            });
        }

        if (cacheMetrics.redisReplicaHealthy === false) {
            findings.push({
                type: 'redis_replica_unhealthy',
                severity: 'warn',
                resourceId: 'cache-service',
                title: 'Redis 副本延迟超阈值',
                description: `lag=${Number(cacheMetrics.redisReplicaLagMs || 0)} threshold=${Number(cacheMetrics.redisReplicaLagThresholdMs || 0)}`,
                content: [
                    `redisReplicaLagMs: ${Number(cacheMetrics.redisReplicaLagMs || 0)}`,
                    `redisReplicaLagThresholdMs: ${Number(cacheMetrics.redisReplicaLagThresholdMs || 0)}`,
                    `lastRedisErrorAt: ${cacheMetrics.lastRedisErrorAt || ''}`,
                    `lastRedisErrorMessage: ${cacheMetrics.lastRedisErrorMessage || ''}`
                ].join('\n')
            });
        } else if (cacheMetrics.lastRedisErrorAt) {
            findings.push({
                type: 'redis_recent_error',
                severity: 'warn',
                resourceId: 'cache-service',
                title: 'Redis 最近出现异常',
                description: cacheMetrics.lastRedisErrorMessage || 'recent redis error',
                content: [
                    `lastRedisErrorAt: ${cacheMetrics.lastRedisErrorAt || ''}`,
                    `lastRedisErrorMessage: ${cacheMetrics.lastRedisErrorMessage || ''}`
                ].join('\n')
            });
        }

        return findings;
    }

    async runCheck(options = {}) {
        const snapshot = this.captureSnapshot();
        const findings = this.evaluate(snapshot, this.lastSnapshot);
        const results = [];

        for (const finding of findings) {
            // eslint-disable-next-line no-await-in-loop
            const result = await this.alertService?.trigger?.({
                scope: 'metrics_monitor',
                severity: finding.severity,
                type: finding.type,
                resourceId: finding.resourceId,
                title: finding.title,
                description: finding.description,
                content: finding.content,
                details: {
                    manual: Boolean(options.manual),
                    capturedAt: snapshot.capturedAt
                }
            }) || {
                delivered: false,
                skipped: true,
                reason: 'alert_service_unavailable'
            };
            results.push({
                ...finding,
                result
            });
        }

        this.lastSnapshot = snapshot;
        this.lastRunAt = new Date().toISOString();
        this.lastFindings = findings;
        this.lastResults = results;

        return {
            ok: true,
            manual: Boolean(options.manual),
            findings,
            results,
            snapshot
        };
    }

    async sendTestAlert() {
        const result = await this.alertService?.trigger?.({
            scope: 'metrics_monitor',
            severity: 'warn',
            type: 'metrics_monitor_test',
            resourceId: 'manual',
            title: '指标监控测试告警',
            description: 'manual metrics monitor test alert',
            content: [
                'This is a manual metrics monitor test alert.',
                `sentAt: ${new Date().toISOString()}`
            ].join('\n')
        }) || {
            delivered: false,
            skipped: true,
            reason: 'alert_service_unavailable'
        };

        return {
            ok: true,
            result
        };
    }

    getStatusSnapshot() {
        return {
            enabled: Boolean(this.enabled),
            running: Boolean(this.timer),
            pollIntervalMs: this.pollIntervalMs,
            lastRunAt: this.lastRunAt,
            lastFindingCount: this.lastFindings.length,
            lastFindings: this.lastFindings,
            lastResults: this.lastResults
        };
    }
}

module.exports = { MetricsAlertMonitorService };
