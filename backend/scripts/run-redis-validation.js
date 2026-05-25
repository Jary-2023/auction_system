process.env.PORT = process.env.PORT || '3011';
process.env.REDIS_URL = process.env.REDIS_URL || 'redis://127.0.0.1:6379';
process.env.REDIS_READ_URL = process.env.REDIS_READ_URL || process.env.REDIS_URL;
process.env.REDIS_WRITE_URL = process.env.REDIS_WRITE_URL || process.env.REDIS_URL;
process.env.REDIS_PUBSUB_URL = process.env.REDIS_PUBSUB_URL || process.env.REDIS_URL;
process.env.SOCKET_REDIS_ADAPTER = process.env.SOCKET_REDIS_ADAPTER || 'true';

const path = require('path');
const { spawn } = require('child_process');
const { createServer } = require('../src/server');

function parseNumber(value, fallback) {
    const parsed = parseInt(value || '', 10);
    return Number.isNaN(parsed) ? fallback : parsed;
}

function extractJsonObjects(text) {
    const objects = [];
    let depth = 0;
    let startIndex = -1;
    let inString = false;
    let escaping = false;

    for (let index = 0; index < text.length; index += 1) {
        const char = text[index];

        if (inString) {
            if (escaping) {
                escaping = false;
            } else if (char === '\\') {
                escaping = true;
            } else if (char === '"') {
                inString = false;
            }
            continue;
        }

        if (char === '"') {
            inString = true;
            continue;
        }

        if (char === '{') {
            if (depth === 0) {
                startIndex = index;
            }
            depth += 1;
            continue;
        }

        if (char === '}') {
            if (depth === 0) {
                continue;
            }
            depth -= 1;
            if (depth === 0 && startIndex >= 0) {
                const candidate = text.slice(startIndex, index + 1);
                try {
                    objects.push(JSON.parse(candidate));
                } catch (_error) {
                    // ignore non-json fragments
                }
                startIndex = -1;
            }
        }
    }

    return objects;
}

function runNodeScript(scriptName, envOverrides = {}) {
    return new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [path.resolve(__dirname, scriptName)], {
            cwd: path.resolve(__dirname, '..'),
            env: {
                ...process.env,
                ...envOverrides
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
                reject(new Error(stderr || `script ${scriptName} exited with code ${code}`));
                return;
            }

            const jsonObjects = extractJsonObjects(stdout);
            resolve({
                stdout,
                stderr,
                json: jsonObjects.length ? jsonObjects[jsonObjects.length - 1] : null
            });
        });
    });
}

async function main() {
    const port = parseNumber(process.env.PORT, 3011);
    const instance = await createServer();

    try {
        const healthBefore = await runNodeScript('compare-health-load.js', {
            LOAD_TEST_PORT: String(port),
            LOAD_TEST_AUCTION_ID: '1',
            LOAD_TEST_CONCURRENCY: '1',
            LOAD_TEST_REQUESTS: '1',
            LOAD_TEST_TOKEN: 'skip'
        }).catch(() => null);

        const health = await fetch(`http://127.0.0.1:${port}/api/health`).then((response) => response.json());

        if (!health.cache?.redisEnabled) {
            throw new Error('Redis cache mode was not enabled');
        }

        if (!health.realtime?.adapter?.enabled || health.realtime?.adapter?.mode !== 'redis') {
            throw new Error(`Redis socket adapter was not enabled: ${JSON.stringify(health.realtime?.adapter || {})}`);
        }

        const reconnectResult = await runNodeScript('verify-reconnect.js', {
            LOAD_TEST_PORT: String(port)
        });

        const loadResult = await runNodeScript('run-load-suite.js', {
            LOAD_TEST_PORT: String(port),
            LOAD_TEST_MULTI_AUCTION_COUNT: process.env.LOAD_TEST_MULTI_AUCTION_COUNT || '3',
            LOAD_TEST_CONCURRENCY: process.env.LOAD_TEST_CONCURRENCY || '60',
            LOAD_TEST_REQUESTS: process.env.LOAD_TEST_REQUESTS || '300'
        });

        const healthAfter = await fetch(`http://127.0.0.1:${port}/api/health`).then((response) => response.json());

        console.log(JSON.stringify({
            ok: true,
            port,
            health: {
                adapter: healthAfter.realtime?.adapter,
                cache: healthAfter.cache,
                metrics: {
                    snapshotCount: healthAfter.metrics?.snapshotCount,
                    deltaEventCount: healthAfter.metrics?.deltaEventCount,
                    reconnectSnapshotCount: healthAfter.metrics?.reconnectSnapshotCount,
                    windowSettlementCount: healthAfter.metrics?.windowSettlementCount,
                    redisReads: healthAfter.metrics?.redisReads,
                    redisWrites: healthAfter.metrics?.redisWrites,
                    localCacheHits: healthAfter.metrics?.localCacheHits,
                    localCacheMisses: healthAfter.metrics?.localCacheMisses
                }
            },
            reconnect: reconnectResult.json,
            load: loadResult.json,
            note: healthBefore ? 'health baseline probe executed before validation' : 'health baseline probe skipped'
        }, null, 2));
    } finally {
        await instance.shutdown('redis-validation');
    }
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
