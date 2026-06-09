const http = require('http');

function parseNumber(value, fallback) {
    const parsed = parseInt(value || '', 10);
    return Number.isNaN(parsed) ? fallback : parsed;
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function requestJson({ method, path, port, token, body }) {
    return new Promise((resolve, reject) => {
        const payload = body ? JSON.stringify(body) : '';
        const req = http.request({
            hostname: '127.0.0.1',
            port,
            path,
            method,
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(payload),
                ...(token ? { Authorization: `Bearer ${token}` } : {})
            }
        }, (res) => {
            let text = '';
            res.on('data', (chunk) => {
                text += chunk;
            });
            res.on('end', () => {
                let json = null;
                try {
                    json = text ? JSON.parse(text) : null;
                } catch (_error) {
                    json = null;
                }
                resolve({
                    status: res.statusCode,
                    text,
                    json
                });
            });
        });

        req.on('error', reject);
        if (payload) {
            req.write(payload);
        }
        req.end();
    });
}

async function requestJsonWithRetry(options, {
    retries = 3,
    retryDelayMs = 400,
    shouldRetry = (response) => response?.status === 429
} = {}) {
    let lastResponse = null;
    for (let attempt = 0; attempt < retries; attempt += 1) {
        // eslint-disable-next-line no-await-in-loop
        const response = await requestJson(options);
        lastResponse = response;
        if (!shouldRetry(response) || attempt === retries - 1) {
            return response;
        }
        // eslint-disable-next-line no-await-in-loop
        await sleep(retryDelayMs * (attempt + 1));
    }
    return lastResponse;
}

async function register(port, username, password, displayName = username) {
    const response = await requestJson({
        method: 'POST',
        path: '/api/auth/register',
        port,
        body: { username, password, displayName }
    });
    if (response.status !== 201 || !response.json?.token) {
        throw new Error(`register failed: ${response.status} ${response.text}`);
    }
    return response.json;
}

async function submitSellerApplication(port, token) {
    const response = await requestJson({
        method: 'POST',
        path: '/api/auth/seller-application',
        port,
        token,
        body: {
            merchantType: 'enterprise',
            companyName: 'Read QPS Merchant',
            primaryCategory: 'jade',
            secondaryCategory: 'collectibles',
            contactName: 'Read QPS Merchant',
            contactPhone: '13800000003',
            licenseNumber: `READ-${Date.now()}`
        }
    });
    if (response.status !== 200) {
        throw new Error(`seller application failed: ${response.status} ${response.text}`);
    }
}

async function issuePaymentToken(port, token, businessType, businessKey, amount) {
    const response = await requestJsonWithRetry({
        method: 'POST',
        path: '/api/auth/payment-token',
        port,
        token,
        body: { businessType, businessKey, amount }
    });
    if (response.status !== 201 || !response.json?.token) {
        throw new Error(`payment token failed: ${response.status} ${response.text}`);
    }
    return response.json.token;
}

async function paySellerDeposit(port, token, amount = 50000) {
    const paymentToken = await issuePaymentToken(
        port,
        token,
        'seller_deposit',
        `read_qps_seller_deposit:${Date.now()}:${Math.random().toString(36).slice(2)}:${amount}`,
        amount
    );
    const response = await requestJson({
        method: 'POST',
        path: '/api/auth/seller-deposit',
        port,
        token,
        body: { amount, paymentToken }
    });
    if (response.status !== 200) {
        throw new Error(`seller deposit failed: ${response.status} ${response.text}`);
    }
}

async function createLiveRoom(port, token, index) {
    const response = await requestJson({
        method: 'POST',
        path: '/api/auctions/live-rooms',
        port,
        token,
        body: {
            liveRoomId: `read-qps-room-${Date.now()}-${index}`,
            title: `Read QPS Room ${index}`,
            description: 'read qps room',
            autoStartNextLotEnabled: false,
            autoStartNextLotDelaySeconds: 5
        }
    });
    if (response.status !== 201 || !response.json?.liveRoomId) {
        throw new Error(`create live room failed: ${response.status} ${response.text}`);
    }
    return response.json;
}

function summarize(durations) {
    const sorted = [...durations].sort((a, b) => a - b);
    const total = sorted.reduce((sum, value) => sum + value, 0);
    const pick = (ratio) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * ratio))] || 0;
    return {
        averageMs: sorted.length ? Number((total / sorted.length).toFixed(2)) : 0,
        p95Ms: pick(0.95),
        p99Ms: pick(0.99),
        maxMs: sorted[sorted.length - 1] || 0
    };
}

async function runScenario({ port, token, path, concurrency, requests }) {
    const startedAt = Date.now();
    const tasks = [];
    const results = [];
    let sent = 0;

    async function worker() {
        while (sent < requests) {
            const current = sent;
            sent += 1;
            if (current >= requests) {
                return;
            }
            const requestStartedAt = Date.now();
            const response = await requestJson({
                method: 'GET',
                path,
                port,
                token
            });
            results.push({
                status: response.status,
                durationMs: Date.now() - requestStartedAt
            });
        }
    }

    for (let index = 0; index < concurrency; index += 1) {
        tasks.push(worker());
    }
    await Promise.all(tasks);

    const elapsedMs = Date.now() - startedAt;
    const success = results.filter((item) => item.status >= 200 && item.status < 300).length;
    const failed = results.length - success;
    const durations = results.map((item) => item.durationMs);
    const summary = summarize(durations);
    return {
        path,
        concurrency,
        requests,
        success,
        failed,
        elapsedMs,
        qps: elapsedMs > 0 ? Number(((success * 1000) / elapsedMs).toFixed(2)) : 0,
        ...summary
    };
}

async function main() {
    const port = parseNumber(process.env.LOAD_TEST_PORT, 3001);
    const password = 'Passw0rd!';
    const merchant = await register(port, `read-qps-merchant-${Date.now()}`, password);
    const viewer = await register(port, `read-qps-viewer-${Date.now()}`, password);
    await submitSellerApplication(port, merchant.token);
    await paySellerDeposit(port, merchant.token);
    const room = await createLiveRoom(port, merchant.token, 1);

    const concurrency = parseNumber(process.env.READ_QPS_CONCURRENCY, 50);
    const requests = parseNumber(process.env.READ_QPS_REQUESTS, 500);
    const scenarios = [
        { name: 'home_live_rooms', path: '/api/auctions/live-rooms', token: viewer.token },
        { name: 'live_room_detail', path: `/api/auctions/live-rooms/${room.liveRoomId}`, token: viewer.token },
        { name: 'merchant_dashboard', path: '/api/desktop/dashboard', token: merchant.token }
    ];

    const outputs = [];
    for (const scenario of scenarios) {
        // eslint-disable-next-line no-await-in-loop
        const result = await runScenario({
            port,
            token: scenario.token,
            path: scenario.path,
            concurrency,
            requests
        });
        outputs.push({
            name: scenario.name,
            ...result
        });
    }

    console.log(JSON.stringify({
        port,
        concurrency,
        requests,
        liveRoomId: room.liveRoomId,
        scenarios: outputs
    }, null, 2));
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
