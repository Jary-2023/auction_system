const test = require('node:test');
const assert = require('node:assert/strict');
const env = require('../src/config/env');
const { createApp } = require('../src/app');
const { signToken } = require('../src/utils/token');
const { User } = require('../src/models');

function createServices() {
    return {
        cacheService: {
            metrics: {},
            getMetricsSnapshot() {
                return {
                    bidSuccess: 2,
                    bidRequests: 3,
                    cacheReads: 10,
                    cacheWrites: 4,
                    cacheMode: 'redis-layered',
                    redisEnabled: true,
                    averageBidMs: 18.5,
                    failureByCode: { BID_REJECTED: 1 }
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
    assert.equal(payload.metrics.snapshotCount, 5);
    assert.equal(payload.metrics.bidRequests, 3);
  });

test('metrics endpoint exports prometheus style counters', async () => {
    const app = createApp(createServices());
    const response = await request(app, '/api/metrics');

    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') || '', /text\/plain/);
    assert.match(response.body, /auction_cache_bidRequests 3/);
    assert.match(response.body, /auction_sync_snapshotCount 5/);
    assert.match(response.body, /auction_database_failoverInProgress [01]/);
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
