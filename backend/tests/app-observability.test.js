const test = require('node:test');
const assert = require('node:assert/strict');
const env = require('../src/config/env');
const { createApp } = require('../src/app');
const { signToken } = require('../src/utils/token');
const { User } = require('../src/models');

function createServices() {
    const recoveryState = {
        value: null
    };
    return {
        cacheService: {
            metrics: {},
            async getJson(key) {
                if (key === 'cache:failover:recovery:last') {
                    return recoveryState.value;
                }
                return null;
            },
            getMetricsSnapshot() {
                return {
                    bidSuccess: 2,
                    bidRequests: 3,
                    cacheReads: 10,
                    cacheWrites: 4,
                    cacheMode: 'redis-layered',
                    cacheModeDetail: 'redis-layered',
                    redisEnabled: true,
                    recommendedBidCacheHits: 8,
                    recommendedBidCacheMisses: 2,
                    bidStageTotals: {
                        total_place_bid_ms: 120
                    },
                    bidStageMax: {
                        total_place_bid_ms: 18
                    },
                    redisReplicaLagMs: 180,
                    redisReplicaLagThresholdMs: 100,
                    redisReplicaHealthy: false,
                    redisReplicaLagFallbacks: 2,
                    redisForcedPrimaryReads: 5,
                    averageBidMs: 18.5,
                    failureByCode: { BID_REJECTED: 1 },
                    lastRedisErrorAt: '2026-06-09T10:00:00.000Z',
                    lastRedisErrorMessage: 'READONLY You can\'t write against a read only replica.'
                };
            }
        },
        cacheConsistencyService: {
            async handleDatabaseFailoverRecovery({ auctionIds = [], liveRoomIds = [], reason = 'db_failover_recovery' } = {}) {
                recoveryState.value = {
                    reason,
                    auctionIds,
                    liveRoomIds,
                    recoveredAt: '2026-06-08T13:40:00.000Z'
                };
            }
        },
        syncService: {
            getEventCounters() {
                return {
                    snapshotCount: 5,
                    resyncRequestCount: 2,
                    versionGapCount: 1
                };
            },
            async buildResyncSnapshot(auction) {
                return {
                    type: 'snapshot',
                    auctionId: String(auction.id),
                    version: 7,
                    serverTime: Date.now(),
                    auction: {
                        id: auction.id,
                        title: auction.title,
                        currentPrice: 188,
                        highestBidderId: 9,
                        status: auction.status,
                        endTime: auction.endTime
                    },
                    ranking: [],
                    recentBids: [],
                    countdown: {
                        endTime: auction.endTime,
                        remainingMs: 1000,
                        serverTime: Date.now()
                    }
                };
            }
        },
        auctionService: {
            async getAuction(auctionId) {
                return {
                    id: Number(auctionId),
                    title: `Lot ${auctionId}`,
                    status: 'ACTIVE',
                    endTime: new Date(Date.now() + 60_000).toISOString()
                };
            }
        },
        liveRoomService: {
            async listLiveRooms() {
                return [];
            }
        },
        bidService: {
            async placeBid() {
                return { type: 'pending' };
            }
        },
        paymentIdempotencyService: {
            async issueToken() {
                return { token: 'token' };
            }
        },
        alertService: {
            getStatusSnapshot() {
                return {
                    configured: true,
                    hasReceiver: true,
                    cooldownMs: 300000
                };
            }
        },
        metricsAlertMonitorService: {
            getStatusSnapshot() {
                return {
                    enabled: true,
                    running: true,
                    pollIntervalMs: 60000,
                    lastRunAt: '2026-06-09T10:10:00.000Z',
                    lastFindingCount: 1,
                    lastFindings: [{
                        type: 'payment_post_actions_dlq',
                        severity: 'error'
                    }]
                };
            },
            async runCheck() {
                return {
                    ok: true,
                    manual: true,
                    findings: [{
                        type: 'payment_post_actions_dlq',
                        severity: 'error'
                    }],
                    results: [{
                        type: 'payment_post_actions_dlq',
                        result: {
                            delivered: true,
                            throttled: false
                        }
                    }],
                    snapshot: {
                        capturedAt: '2026-06-09T10:11:00.000Z'
                    }
                };
            },
            async sendTestAlert() {
                return {
                    ok: true,
                    result: {
                        delivered: true,
                        throttled: false
                    }
                };
            }
        },
        paymentPostActionQueueService: {
            getMetricsSnapshot() {
                return {
                    enqueued: 2,
                    deduped: 1,
                    processed: 1,
                    retried: 1,
                    dlq: 0
                };
            },
            async listDlqItems() {
                return [{
                    type: 'order.payment.post_actions',
                    dedupeKey: 'order_payment_post_actions:1',
                    payload: { orderId: 1 },
                    attempts: 5,
                    lastError: 'failed'
                }];
            },
            async replayDlqItem(index) {
                return {
                    accepted: true,
                    replayedIndex: Number(index)
                };
            }
        },
        realtime: {
            adapterState: { enabled: false, mode: 'memory' },
            io: { sockets: { adapter: { rooms: new Map() } } }
        }
    };
}

async function request(app, path, options = {}) {
    const server = app.listen(0);
    try {
        const { port } = server.address();
        const response = await fetch(`http://127.0.0.1:${port}${path}`, options);
        return {
            status: response.status,
            headers: response.headers,
            body: await response.text()
        };
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }
}

test('health endpoint exposes database HA fields and merged observability metrics', async () => {
    const app = createApp(createServices());
    const response = await request(app, '/api/health');
    assert.equal(response.status, 200);

    const payload = JSON.parse(response.body);
    assert.equal(payload.ok, true);
    assert.equal(typeof payload.database.readWriteSeparated, 'boolean');
    assert.equal(typeof payload.database.degradedMode, 'boolean');
    assert.equal(typeof payload.database.failoverInProgress, 'boolean');
    assert.equal(typeof payload.cache.replicaHealthy, 'boolean');
    assert.equal(payload.cache.replicaLagMs, Number(env.redisReplicaLagMs || 0));
    assert.equal(payload.metrics.snapshotCount, 5);
    assert.equal(payload.metrics.bidRequests, 3);
    assert.equal(payload.metrics.paymentPostActions.enqueued, 2);
    assert.equal(payload.metrics.redisReplicaLagFallbacks, 2);
    assert.equal(payload.metrics.recommendedBidCacheHits, 8);
    assert.equal(payload.metrics.bidStageTotals.total_place_bid_ms, 120);
  });

test('metrics endpoint exports prometheus style counters', async () => {
    const app = createApp(createServices());
    const response = await request(app, '/api/metrics');

    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') || '', /text\/plain/);
    assert.match(response.body, /auction_cache_bidRequests 3/);
    assert.match(response.body, /auction_sync_snapshotCount 5/);
    assert.match(response.body, /auction_database_failoverInProgress [01]/);
    assert.match(response.body, /auction_paymentPostActions_enqueued 2/);
    assert.match(response.body, /auction_cacheInfra_redisReplicaHealthy [01]/);
    assert.match(response.body, /auction_cache_recommendedBidCacheHits 8/);
    assert.match(response.body, /auction_cache_bidStageTotals_total_place_bid_ms 120/);
});

test('bid write path is rejected during database failover mode', async () => {
    const originalFailover = process.env.DATABASE_FAILOVER_IN_PROGRESS;
    process.env.DATABASE_FAILOVER_IN_PROGRESS = 'true';
    env.databaseFailoverInProgress = true;

    const originalFindByPk = User.findByPk;
    User.findByPk = async () => ({
        id: 7,
        username: 'tester',
        role: 'user',
        displayName: 'Tester',
        accountStatus: 'ACTIVE',
        bidDepositBalance: 5000,
        sellerDepositPaid: false,
        sellerDepositAmount: 0,
        sellerApplicationStatus: 'NONE'
    });

    try {
        const token = signToken({ id: 7, username: 'tester', role: 'user' }, env.jwtSecret);
        const app = createApp(createServices());
        const response = await request(app, '/api/auctions/11/bids', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                bidPrice: 188,
                idempotencyKey: 'bid-failover-test'
            })
        });

        assert.equal(response.status, 503);
        const payload = JSON.parse(response.body);
        assert.equal(payload.error.code, 'DB_FAILOVER_IN_PROGRESS');
    } finally {
        User.findByPk = originalFindByPk;
        if (originalFailover === undefined) {
            delete process.env.DATABASE_FAILOVER_IN_PROGRESS;
        } else {
            process.env.DATABASE_FAILOVER_IN_PROGRESS = originalFailover;
        }
        env.databaseFailoverInProgress = process.env.DATABASE_FAILOVER_IN_PROGRESS === 'true';
    }
});

test('snapshot endpoint returns recovery snapshot payload', async () => {
    const originalFindByPk = User.findByPk;
    User.findByPk = async () => ({
        id: 7,
        username: 'tester',
        role: 'user',
        displayName: 'Tester',
        accountStatus: 'ACTIVE',
        bidDepositBalance: 5000,
        sellerDepositPaid: false,
        sellerDepositAmount: 0,
        sellerApplicationStatus: 'NONE'
    });

    try {
        const token = signToken({ id: 7, username: 'tester', role: 'user' }, env.jwtSecret);
        const app = createApp(createServices());
        const response = await request(app, '/api/auctions/11/snapshot', {
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        assert.equal(response.status, 200);
        const payload = JSON.parse(response.body);
        assert.equal(payload.type, 'snapshot');
        assert.equal(payload.auctionId, '11');
        assert.equal(payload.version, 7);
    } finally {
        User.findByPk = originalFindByPk;
    }
});

test('platform admin can trigger cache failover recovery from ops endpoint', async () => {
    const originalFindByPk = User.findByPk;
    User.findByPk = async () => ({
        id: 1,
        username: 'platform-admin',
        role: 'platform_admin',
        displayName: 'Platform Admin',
        accountStatus: 'ACTIVE'
    });

    try {
        const token = signToken({ id: 1, username: 'platform-admin', role: 'platform_admin' }, env.jwtSecret);
        const app = createApp(createServices());
        const response = await request(app, '/api/admin/ops/cache-failover-recovery', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                auctionIds: [11],
                liveRoomIds: ['room-11'],
                reason: 'manual_test'
            })
        });

        assert.equal(response.status, 200);
        const payload = JSON.parse(response.body);
        assert.equal(payload.ok, true);
        assert.equal(payload.recovery.reason, 'manual_test');
        assert.deepEqual(payload.recovery.auctionIds, [11]);
    } finally {
        User.findByPk = originalFindByPk;
    }
});

test('platform admin can inspect payment post action dlq items', async () => {
    const originalFindByPk = User.findByPk;
    User.findByPk = async () => ({
        id: 1,
        username: 'platform-admin',
        role: 'platform_admin',
        displayName: 'Platform Admin',
        accountStatus: 'ACTIVE'
    });

    try {
        const token = signToken({ id: 1, username: 'platform-admin', role: 'platform_admin' }, env.jwtSecret);
        const app = createApp(createServices());
        const response = await request(app, '/api/admin/ops/payment-post-actions/dlq', {
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        assert.equal(response.status, 200);
        const payload = JSON.parse(response.body);
        assert.equal(payload.ok, true);
        assert.equal(payload.count, 1);
        assert.equal(payload.items[0].dedupeKey, 'order_payment_post_actions:1');
    } finally {
        User.findByPk = originalFindByPk;
    }
});

test('platform admin can replay a dlq item through ops endpoint', async () => {
    const originalFindByPk = User.findByPk;
    User.findByPk = async () => ({
        id: 1,
        username: 'platform-admin',
        role: 'platform_admin',
        displayName: 'Platform Admin',
        accountStatus: 'ACTIVE'
    });

    try {
        const token = signToken({ id: 1, username: 'platform-admin', role: 'platform_admin' }, env.jwtSecret);
        const app = createApp(createServices());
        const response = await request(app, '/api/admin/ops/payment-post-actions/dlq/0/replay', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({})
        });

        assert.equal(response.status, 200);
        const payload = JSON.parse(response.body);
        assert.equal(payload.ok, true);
        assert.equal(payload.result.accepted, true);
        assert.equal(payload.result.replayedIndex, 0);
    } finally {
        User.findByPk = originalFindByPk;
    }
});

test('platform admin can inspect metrics alert monitor status', async () => {
    const originalFindByPk = User.findByPk;
    User.findByPk = async () => ({
        id: 1,
        username: 'platform-admin',
        role: 'platform_admin',
        displayName: 'Platform Admin',
        accountStatus: 'ACTIVE'
    });

    try {
        const token = signToken({ id: 1, username: 'platform-admin', role: 'platform_admin' }, env.jwtSecret);
        const app = createApp(createServices());
        const response = await request(app, '/api/admin/ops/metrics-alerts/status', {
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        assert.equal(response.status, 200);
        const payload = JSON.parse(response.body);
        assert.equal(payload.ok, true);
        assert.equal(payload.status.enabled, true);
        assert.equal(payload.status.lastFindingCount, 1);
    } finally {
        User.findByPk = originalFindByPk;
    }
});

test('platform admin can run metrics alert monitor manually', async () => {
    const originalFindByPk = User.findByPk;
    User.findByPk = async () => ({
        id: 1,
        username: 'platform-admin',
        role: 'platform_admin',
        displayName: 'Platform Admin',
        accountStatus: 'ACTIVE'
    });

    try {
        const token = signToken({ id: 1, username: 'platform-admin', role: 'platform_admin' }, env.jwtSecret);
        const app = createApp(createServices());
        const response = await request(app, '/api/admin/ops/metrics-alerts/run', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({})
        });

        assert.equal(response.status, 200);
        const payload = JSON.parse(response.body);
        assert.equal(payload.ok, true);
        assert.equal(payload.manual, true);
        assert.equal(payload.findings[0].type, 'payment_post_actions_dlq');
    } finally {
        User.findByPk = originalFindByPk;
    }
});

test('platform admin can trigger metrics alert test email endpoint', async () => {
    const originalFindByPk = User.findByPk;
    User.findByPk = async () => ({
        id: 1,
        username: 'platform-admin',
        role: 'platform_admin',
        displayName: 'Platform Admin',
        accountStatus: 'ACTIVE'
    });

    try {
        const token = signToken({ id: 1, username: 'platform-admin', role: 'platform_admin' }, env.jwtSecret);
        const app = createApp(createServices());
        const response = await request(app, '/api/admin/ops/metrics-alerts/test-email', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({})
        });

        assert.equal(response.status, 200);
        const payload = JSON.parse(response.body);
        assert.equal(payload.ok, true);
        assert.equal(payload.result.delivered, true);
    } finally {
        User.findByPk = originalFindByPk;
    }
});

test('non-admin user is forbidden from ops cache recovery endpoint', async () => {
    const originalFindByPk = User.findByPk;
    User.findByPk = async () => ({
        id: 7,
        username: 'tester',
        role: 'user',
        displayName: 'Tester',
        accountStatus: 'ACTIVE',
        bidDepositBalance: 5000,
        sellerDepositPaid: false,
        sellerDepositAmount: 0,
        sellerApplicationStatus: 'NONE'
    });

    try {
        const token = signToken({ id: 7, username: 'tester', role: 'user' }, env.jwtSecret);
        const app = createApp(createServices());
        const response = await request(app, '/api/admin/ops/cache-failover-recovery', {
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        assert.equal(response.status, 403);
        const payload = JSON.parse(response.body);
        assert.equal(payload.error.code, 'PLATFORM_ADMIN_REQUIRED');
    } finally {
        User.findByPk = originalFindByPk;
    }
});
