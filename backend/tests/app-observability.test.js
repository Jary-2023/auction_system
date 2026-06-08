const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');

function createServices() {
    return {
        cacheService: {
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

async function request(app, path) {
    const server = app.listen(0);
    try {
        const { port } = server.address();
        const response = await fetch(`http://127.0.0.1:${port}${path}`);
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
