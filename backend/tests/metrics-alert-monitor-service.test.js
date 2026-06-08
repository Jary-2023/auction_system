const test = require('node:test');
const assert = require('node:assert/strict');
const { MetricsAlertMonitorService } = require('../src/services/metricsAlertMonitorService');

function createService({
    cacheSnapshot = {},
    syncSnapshot = {},
    paymentSnapshot = {},
    settlementSnapshot = {}
} = {}) {
    const alerts = [];
    const service = new MetricsAlertMonitorService({
        cacheService: {
            getMetricsSnapshot() {
                return cacheSnapshot;
            }
        },
        syncService: {
            getEventCounters() {
                return syncSnapshot;
            }
        },
        paymentPostActionQueueService: {
            getMetricsSnapshot() {
                return paymentSnapshot;
            }
        },
        settlementWorkerService: {
            getMetricsSnapshot() {
                return settlementSnapshot;
            }
        },
        alertService: {
            async trigger(payload) {
                alerts.push(payload);
                return { delivered: true, throttled: false, alert: payload };
            }
        }
    }, {
        enabled: true,
        pollIntervalMs: 10_000
    });

    return {
        service,
        alerts
    };
}

test('metrics alert monitor triggers alerts for dlq, version gap delta and redis degradation', async () => {
    const { service, alerts } = createService({
        cacheSnapshot: {
            cacheMode: 'memory',
            cacheModeDetail: 'degraded-memory-db',
            redisEnabled: false,
            redisReplicaHealthy: false,
            redisReplicaLagMs: 180,
            redisReplicaLagThresholdMs: 100,
            lastRedisErrorAt: '2026-06-09T10:00:00.000Z',
            lastRedisErrorMessage: 'READONLY'
        },
        syncSnapshot: {
            versionGapCount: 3,
            resyncRequestCount: 2,
            resyncSuccessCount: 1
        },
        paymentSnapshot: {
            dlq: 2,
            processed: 4,
            retried: 3,
            handlerFailures: 5,
            lastDlqAt: '2026-06-09T10:00:00.000Z',
            lastFailureAt: '2026-06-09T10:05:00.000Z'
        }
    });

    service.lastSnapshot = {
        cache: {
            cacheMode: 'redis-layered',
            redisReplicaHealthy: true
        },
        sync: {
            versionGapCount: 1
        },
        paymentPostActions: {
            handlerFailures: 2
        }
    };

    const result = await service.runCheck({ manual: true });

    assert.equal(result.ok, true);
    assert.equal(alerts.length, 5);
    assert.deepEqual(
        alerts.map((item) => item.type).sort(),
        [
            'cache_mode_degraded',
            'payment_post_actions_dlq',
            'payment_post_actions_handler_failure_spike',
            'realtime_version_gap_detected',
            'redis_replica_unhealthy'
        ].sort()
    );
});

test('metrics alert monitor test email uses independent alert type', async () => {
    const { service, alerts } = createService();

    const result = await service.sendTestAlert();

    assert.equal(result.ok, true);
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].type, 'metrics_monitor_test');
});
