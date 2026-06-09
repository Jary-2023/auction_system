const path = require('path');
const http = require('http');
const { io } = require(path.resolve(__dirname, '..', '..', 'frontend', 'node_modules', 'socket.io-client'));

function parseNumber(value, fallback) {
    const parsed = parseInt(value || '', 10);
    return Number.isNaN(parsed) ? fallback : parsed;
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function pushLatency(store, payload) {
    const serverTime = Number(payload?.serverTime || 0);
    if (!serverTime) {
        return;
    }
    const latency = Date.now() - serverTime;
    if (latency >= 0) {
        store.push(latency);
    }
}

function summarizeLatencies(values) {
    if (!values.length) {
        return {
            count: 0,
            p50: 0,
            p95: 0,
            p99: 0,
            max: 0,
            average: 0
        };
    }

    const sorted = [...values].sort((left, right) => left - right);
    const pick = (ratio) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * ratio))];
    const total = sorted.reduce((sum, value) => sum + value, 0);

    return {
        count: sorted.length,
        p50: pick(0.5),
        p95: pick(0.95),
        p99: pick(0.99),
        max: sorted[sorted.length - 1],
        average: Number((total / sorted.length).toFixed(2))
    };
}

function requestJson({ method, path: requestPath, port, token, body }) {
    return new Promise((resolve, reject) => {
        const payload = body ? JSON.stringify(body) : '';
        const req = http.request({
            hostname: '127.0.0.1',
            port,
            path: requestPath,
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

async function register(port, username, password) {
    const response = await requestJson({
        method: 'POST',
        path: '/api/auth/register',
        port,
        body: {
            username,
            password,
            displayName: username
        }
    });

    if (response.status !== 201 || !response.json?.token) {
        throw new Error(`register failed for ${username}: ${response.status} ${response.text}`);
    }

    return response.json;
}

async function topUpBidDeposit(port, token, amount = 3000) {
    const paymentTokenResponse = await requestJsonWithRetry({
        method: 'POST',
        path: '/api/auth/payment-token',
        port,
        token,
        body: {
            businessType: 'bid_deposit',
            businessKey: `ws_room_bid_deposit_topup:${Date.now()}:${Math.random().toString(36).slice(2)}:${amount}`,
            amount
        }
    });

    if (paymentTokenResponse.status !== 201 || !paymentTokenResponse.json?.token) {
        throw new Error(`bid deposit payment token failed: ${paymentTokenResponse.status} ${paymentTokenResponse.text}`);
    }

    const response = await requestJson({
        method: 'POST',
        path: '/api/auth/bid-deposit',
        port,
        token,
        body: {
            amount,
            paymentToken: paymentTokenResponse.json.token
        }
    });

    if (response.status !== 200) {
        throw new Error(`bid deposit top-up failed: ${response.status} ${response.text}`);
    }

    return response.json;
}

async function loginMerchantReadyUser(port, usernameBase, password) {
    const account = await register(port, usernameBase, password);
    await requestJson({
        method: 'POST',
        path: '/api/auth/seller-application',
        port,
        token: account.token,
        body: {
            merchantType: 'enterprise',
            companyName: 'WS Load Merchant',
            primaryCategory: 'jade',
            secondaryCategory: 'collectibles',
            contactName: 'WS Load Merchant',
            contactPhone: '13800000002',
            licenseNumber: `WS-${Date.now()}`
        }
    });
    const sellerDepositTokenResponse = await requestJsonWithRetry({
        method: 'POST',
        path: '/api/auth/payment-token',
        port,
        token: account.token,
        body: {
            businessType: 'seller_deposit',
            businessKey: `ws_room_seller_deposit:${Date.now()}:${Math.random().toString(36).slice(2)}:50000`,
            amount: 50000
        }
    });
    if (sellerDepositTokenResponse.status !== 201 || !sellerDepositTokenResponse.json?.token) {
        throw new Error(`seller deposit payment token failed: ${sellerDepositTokenResponse.status} ${sellerDepositTokenResponse.text}`);
    }

    const sellerDepositResponse = await requestJson({
        method: 'POST',
        path: '/api/auth/seller-deposit',
        port,
        token: account.token,
        body: {
            amount: 50000,
            paymentToken: sellerDepositTokenResponse.json.token
        }
    });
    if (sellerDepositResponse.status !== 200) {
        throw new Error(`seller deposit failed: ${sellerDepositResponse.status} ${sellerDepositResponse.text}`);
    }
    return account;
}

async function createAuction({ port, token, title }) {
    const now = Date.now();
    const response = await requestJson({
        method: 'POST',
        path: '/api/auctions',
        port,
        token,
        body: {
            title,
            item: {
                name: `${title} Item`,
                imageUrl: '',
                description: 'ws room load'
            },
            startingPrice: 50,
            incrementAmount: 10,
            ceilingPrice: 999999,
            startTime: new Date(now).toISOString(),
            endTime: new Date(now + 10 * 60 * 1000).toISOString(),
            extensionSeconds: 15,
            extensionTriggerSeconds: 20,
            status: 'DRAFT'
        }
    });

    if (response.status !== 201 || !response.json?.id) {
        throw new Error(`create auction failed: ${response.status} ${response.text}`);
    }

    return response.json;
}

async function startAuction({ port, token, auctionId }) {
    const response = await requestJson({
        method: 'POST',
        path: `/api/auctions/${auctionId}/start`,
        port,
        token
    });

    if (response.status !== 200) {
        throw new Error(`start auction failed: ${response.status} ${response.text}`);
    }
}

async function placeBid({ port, token, auctionId, bidPrice, idempotencyKey }) {
    const response = await requestJson({
        method: 'POST',
        path: `/api/auctions/${auctionId}/bids`,
        port,
        token,
        body: {
            bidPrice,
            idempotencyKey
        }
    });

    if (response.status < 200 || response.status >= 300) {
        throw new Error(`place bid failed: ${response.status} ${response.text}`);
    }

    return response.json;
}

function createSocket({ port, token }) {
    return io(`http://127.0.0.1:${port}`, {
        transports: ['websocket'],
        auth: { token },
        reconnection: false,
        forceNew: true
    });
}

async function connectAndJoin({ port, token, auctionId, timeoutMs = 10000 }) {
    const socket = createSocket({ port, token });

    const result = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            reject(new Error('socket connect/join timeout'));
        }, timeoutMs);

        socket.on('connect', () => {
            socket.emit('auction:join', { auctionId, lastVersion: 0 });
        });

        socket.on('auction:snapshot', (payload) => {
            if (String(payload.auctionId) === String(auctionId)) {
                clearTimeout(timer);
                resolve({
                    socket,
                    version: payload.version
                });
            }
        });

        socket.on('connect_error', (error) => {
            clearTimeout(timer);
            reject(error);
        });

        socket.on('auction:error', (error) => {
            clearTimeout(timer);
            reject(new Error(error?.message || 'auction join error'));
        });
    });

    return result;
}

async function main() {
    const port = parseNumber(process.env.LOAD_TEST_PORT, 3001);
    const totalClients = parseNumber(process.env.WS_ROOM_CLIENTS, 1000);
    const batchSize = parseNumber(process.env.WS_ROOM_BATCH_SIZE, 50);
    const broadcastBursts = parseNumber(process.env.WS_ROOM_BID_BURSTS, 5);
    const password = 'Passw0rd!';

    const merchant = await loginMerchantReadyUser(port, `ws-merchant-${Date.now()}`, password);
    await topUpBidDeposit(port, merchant.token);
    const auction = await createAuction({
        port,
        token: merchant.token,
        title: `WS Room Load ${Date.now()}`
    });
    await startAuction({
        port,
        token: merchant.token,
        auctionId: auction.id
    });

    const sockets = [];
    let connected = 0;
    let failed = 0;
    const startedAt = Date.now();
    const eventCounters = {
        countdown_sync: 0,
        price_changed: 0,
        window_results: 0,
        bid_settled: 0
    };
    const eventLatencies = {
        countdown_sync: [],
        price_changed: [],
        window_results: [],
        bid_settled: []
    };

    for (let offset = 0; offset < totalClients; offset += batchSize) {
        const tasks = [];
        for (let index = offset; index < Math.min(offset + batchSize, totalClients); index += 1) {
            tasks.push((async () => {
                const username = `ws-user-${Date.now()}-${index}`;
                const account = await register(port, username, password);
                await topUpBidDeposit(port, account.token);
                const joined = await connectAndJoin({
                    port,
                    token: account.token,
                    auctionId: auction.id
                });
                joined.socket.on('auction:countdown_sync', (payload) => {
                    eventCounters.countdown_sync += 1;
                    pushLatency(eventLatencies.countdown_sync, payload);
                });
                joined.socket.on('auction:price_changed', (payload) => {
                    eventCounters.price_changed += 1;
                    pushLatency(eventLatencies.price_changed, payload);
                });
                joined.socket.on('auction:window_results', (payload) => {
                    eventCounters.window_results += 1;
                    pushLatency(eventLatencies.window_results, payload);
                });
                joined.socket.on('auction:bid_settled', (payload) => {
                    eventCounters.bid_settled += 1;
                    pushLatency(eventLatencies.bid_settled, payload);
                });
                sockets.push(joined.socket);
                connected += 1;
            })().catch(() => {
                failed += 1;
            }));
        }

        await Promise.all(tasks);
    }

    const elapsedMs = Date.now() - startedAt;

    let currentBidPrice = 50;
    const broadcastStartedAt = Date.now();
    for (let burst = 0; burst < broadcastBursts; burst += 1) {
        currentBidPrice += 10;
        await placeBid({
            port,
            token: merchant.token,
            auctionId: auction.id,
            bidPrice: currentBidPrice,
            idempotencyKey: `ws-room-burst-${Date.now()}-${burst}`
        });
        await new Promise((resolve) => setTimeout(resolve, 350));
    }
    const broadcastElapsedMs = Date.now() - broadcastStartedAt;

    await new Promise((resolve) => setTimeout(resolve, 1200));

    console.log(JSON.stringify({
        ok: failed === 0,
        port,
        auctionId: auction.id,
        requestedClients: totalClients,
        connectedClients: connected,
        failedClients: failed,
        batchSize,
        connectElapsedMs: elapsedMs,
        broadcastBursts,
        broadcastElapsedMs,
        eventCounters,
        eventLatencyMs: {
            countdown_sync: summarizeLatencies(eventLatencies.countdown_sync),
            price_changed: summarizeLatencies(eventLatencies.price_changed),
            window_results: summarizeLatencies(eventLatencies.window_results),
            bid_settled: summarizeLatencies(eventLatencies.bid_settled)
        }
    }, null, 2));

    for (const socket of sockets) {
        socket.disconnect();
    }
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
