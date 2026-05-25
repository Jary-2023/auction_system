const http = require('http');
const { spawn } = require('child_process');

function parseNumber(value, fallback) {
    const parsed = parseInt(value || '', 10);
    return Number.isNaN(parsed) ? fallback : parsed;
}

function requestJson({ method, path, port }) {
    return new Promise((resolve, reject) => {
        const req = http.request({
            hostname: 'localhost',
            port,
            path,
            method
        }, (res) => {
            let text = '';
            res.on('data', (chunk) => {
                text += chunk;
            });
            res.on('end', () => {
                try {
                    resolve(JSON.parse(text));
                } catch (error) {
                    reject(error);
                }
            });
        });

        req.on('error', reject);
        req.end();
    });
}

function diffNumber(after, before, key) {
    return Number(after?.[key] || 0) - Number(before?.[key] || 0);
}

function buildSummary(before, after, loadResult) {
    const beforeMetrics = before.metrics || {};
    const afterMetrics = after.metrics || {};
    const bidRequests = diffNumber(afterMetrics, beforeMetrics, 'bidRequests');
    const localCacheHits = diffNumber(afterMetrics, beforeMetrics, 'localCacheHits');
    const localCacheMisses = diffNumber(afterMetrics, beforeMetrics, 'localCacheMisses');
    const redisReads = diffNumber(afterMetrics, beforeMetrics, 'redisReads');
    const totalLocalCacheLookups = localCacheHits + localCacheMisses;
    const localCacheHitRate = totalLocalCacheLookups > 0
        ? Number(((localCacheHits / totalLocalCacheLookups) * 100).toFixed(2))
        : 0;
    const avgRedisReadsPerRequest = bidRequests > 0
        ? Number((redisReads / bidRequests).toFixed(2))
        : 0;
    const hasObviousL1Benefit = localCacheHits > redisReads && localCacheHitRate >= 50;

    return {
        health: {
            before: {
                cacheMode: before.cache?.mode || beforeMetrics.cacheMode,
                redisEnabled: before.cache?.redisEnabled ?? beforeMetrics.redisEnabled,
                localCacheTtlMs: before.cache?.localCacheTtlMs ?? null,
                readWriteSeparated: before.cache?.readWriteSeparated ?? false
            },
            after: {
                cacheMode: after.cache?.mode || afterMetrics.cacheMode,
                redisEnabled: after.cache?.redisEnabled ?? afterMetrics.redisEnabled,
                localCacheTtlMs: after.cache?.localCacheTtlMs ?? null,
                readWriteSeparated: after.cache?.readWriteSeparated ?? false
            }
        },
        realtime: after.realtime || {},
        loadTest: loadResult,
        metricDelta: {
            bidRequests,
            bidSuccess: diffNumber(afterMetrics, beforeMetrics, 'bidSuccess'),
            bidRejected: diffNumber(afterMetrics, beforeMetrics, 'bidRejected'),
            lockFailures: diffNumber(afterMetrics, beforeMetrics, 'lockFailures'),
            lockRetries: diffNumber(afterMetrics, beforeMetrics, 'lockRetries'),
            lockAcquired: diffNumber(afterMetrics, beforeMetrics, 'lockAcquired'),
            cacheReads: diffNumber(afterMetrics, beforeMetrics, 'cacheReads'),
            cacheWrites: diffNumber(afterMetrics, beforeMetrics, 'cacheWrites'),
            localCacheHits,
            localCacheMisses,
            redisReads,
            redisWrites: diffNumber(afterMetrics, beforeMetrics, 'redisWrites')
        },
        eventDelta: {
            snapshotCount: diffNumber(afterMetrics, beforeMetrics, 'snapshotCount'),
            deltaEventCount: diffNumber(afterMetrics, beforeMetrics, 'deltaEventCount'),
            reconnectSnapshotCount: diffNumber(afterMetrics, beforeMetrics, 'reconnectSnapshotCount'),
            outOfOrderDrops: diffNumber(afterMetrics, beforeMetrics, 'outOfOrderDrops'),
            windowSettlementCount: diffNumber(afterMetrics, beforeMetrics, 'windowSettlementCount')
        },
        derived: {
            localCacheHitRate,
            avgRedisReadsPerRequest,
            hasObviousL1Benefit
        }
    };
}

function runLoadTest(env) {
    return new Promise((resolve, reject) => {
        const child = spawn(process.execPath, ['scripts/load-test.js'], {
            cwd: process.cwd(),
            env: {
                ...process.env,
                ...env
            },
            stdio: ['ignore', 'pipe', 'pipe']
        });

        let stdout = '';
        let stderr = '';

        child.stdout.on('data', (chunk) => {
            const text = chunk.toString();
            stdout += text;
            process.stdout.write(text);
        });

        child.stderr.on('data', (chunk) => {
            const text = chunk.toString();
            stderr += text;
            process.stderr.write(text);
        });

        child.on('error', reject);
        child.on('close', (code) => {
            if (code !== 0) {
                reject(new Error(stderr || `load-test exited with code ${code}`));
                return;
            }

            const matches = stdout.match(/\{[\s\S]*\}/g);
            if (!matches || !matches.length) {
                reject(new Error('failed to parse load-test output'));
                return;
            }

            resolve(JSON.parse(matches[matches.length - 1]));
        });
    });
}

async function main() {
    const port = parseNumber(process.env.LOAD_TEST_PORT, 3001);
    const loadEnv = {
        LOAD_TEST_PORT: String(port),
        LOAD_TEST_AUCTION_ID: process.env.LOAD_TEST_AUCTION_ID || '1',
        LOAD_TEST_AUCTION_IDS: process.env.LOAD_TEST_AUCTION_IDS || '',
        LOAD_TEST_CONCURRENCY: process.env.LOAD_TEST_CONCURRENCY || '50',
        LOAD_TEST_REQUESTS: process.env.LOAD_TEST_REQUESTS || '200',
        LOAD_TEST_START_PRICE: process.env.LOAD_TEST_START_PRICE || '50',
        LOAD_TEST_INCREMENT: process.env.LOAD_TEST_INCREMENT || '10',
        LOAD_TEST_TOKEN: process.env.LOAD_TEST_TOKEN || ''
    };

    if (!loadEnv.LOAD_TEST_TOKEN) {
        throw new Error('LOAD_TEST_TOKEN is required');
    }

    const before = await requestJson({
        method: 'GET',
        path: '/api/health',
        port
    });

    const loadResult = await runLoadTest(loadEnv);

    const after = await requestJson({
        method: 'GET',
        path: '/api/health',
        port
    });

    console.log(JSON.stringify(buildSummary(before, after, loadResult), null, 2));
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
