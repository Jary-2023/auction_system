const http = require('http');
const path = require('path');
const { io } = require(path.resolve(__dirname, '..', '..', 'frontend', 'node_modules', 'socket.io-client'));

function parseNumber(value, fallback) {
    const parsed = parseInt(value || '', 10);
    return Number.isNaN(parsed) ? fallback : parsed;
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

async function ensureHealth(port) {
    const response = await requestJson({
        method: 'GET',
        path: '/api/health',
        port
    });

    if (response.status !== 200 || !response.json?.ok) {
        throw new Error(`health check failed: ${response.status} ${response.text}`);
    }

    return response.json;
}

async function register(port, username, password, displayName) {
    const response = await requestJson({
        method: 'POST',
        path: '/api/auth/register',
        port,
        body: { username, password, displayName }
    });

    if (response.status !== 201 || !response.json?.token) {
        throw new Error(`register failed for ${username}: ${response.status} ${response.text}`);
    }

    return response.json;
}

async function login(port, username, password) {
    const response = await requestJson({
        method: 'POST',
        path: '/api/auth/login',
        port,
        body: { username, password }
    });

    if (response.status !== 200 || !response.json?.token) {
        throw new Error(`login failed for ${username}: ${response.status} ${response.text}`);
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
            companyName: 'Reconnect Merchant',
            primaryCategory: 'jade',
            secondaryCategory: 'collectibles',
            contactName: 'Reconnect Admin',
            contactPhone: '13800000000',
            licenseNumber: `LIC-${Date.now()}`
        }
    });

    if (response.status !== 200) {
        throw new Error(`seller application failed: ${response.status} ${response.text}`);
    }

    return response.json;
}

async function issuePaymentToken(port, token, businessType, businessKey, amount) {
    const response = await requestJson({
        method: 'POST',
        path: '/api/auth/payment-token',
        port,
        token,
        body: {
            businessType,
            businessKey,
            amount
        }
    });

    if (response.status !== 201 || !response.json?.token) {
        throw new Error(`issue payment token failed: ${response.status} ${response.text}`);
    }

    return response.json.token;
}

async function paySellerDeposit(port, token, amount = 6000) {
    const paymentToken = await issuePaymentToken(port, token, 'seller_deposit', `seller_deposit_pay:self:${amount}`, amount);
    const response = await requestJson({
        method: 'POST',
        path: '/api/auth/seller-deposit',
        port,
        token,
        body: { amount, paymentToken }
    });

    if (response.status !== 200) {
        throw new Error(`seller deposit payment failed: ${response.status} ${response.text}`);
    }

    return response.json;
}

async function topUpBidDeposit(port, token, amount = 3000) {
    const paymentToken = await issuePaymentToken(port, token, 'bid_deposit', `bid_deposit_topup:self:${amount}`, amount);
    const response = await requestJson({
        method: 'POST',
        path: '/api/auth/bid-deposit',
        port,
        token,
        body: { amount, paymentToken }
    });

    if (response.status !== 200) {
        throw new Error(`bid deposit top-up failed: ${response.status} ${response.text}`);
    }

    return response.json;
}

async function createAuction({ port, token, title }) {
    const now = Date.now();
    const startTime = new Date(now + 5000);
    const endTime = new Date(now + 180000);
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
                description: 'Reconnect verification item'
            },
            startingPrice: 50,
            incrementAmount: 10,
            ceilingPrice: 9999,
            startTime: startTime.toISOString(),
            endTime: endTime.toISOString(),
            extensionSeconds: 15,
            extensionTriggerSeconds: 20,
            status: 'DRAFT'
        }
    });

    if (response.status !== 201) {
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

    return response.json;
}

async function placeBid({ port, token, auctionId, bidPrice, idempotencyKey }) {
    const response = await requestJson({
        method: 'POST',
        path: `/api/auctions/${auctionId}/bids`,
        port,
        token,
        body: { bidPrice, idempotencyKey }
    });

    if (response.status < 200 || response.status >= 300) {
        throw new Error(`place bid failed: ${response.status} ${response.text}`);
    }

    return response.json;
}

async function getAuction({ port, token, auctionId }) {
    const response = await requestJson({
        method: 'GET',
        path: `/api/auctions/${auctionId}`,
        port,
        token
    });

    if (response.status !== 200 || !response.json?.id) {
        throw new Error(`get auction failed: ${response.status} ${response.text}`);
    }

    return response.json;
}

function connectClient({ port, token }) {
    return io(`http://127.0.0.1:${port}`, {
        transports: ['websocket'],
        auth: { token },
        reconnection: false
    });
}

async function delay(ms) {
    await new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForCondition(checker, options = {}) {
    const timeoutMs = options.timeoutMs || 8000;
    const intervalMs = options.intervalMs || 150;
    const startedAt = Date.now();

    while (Date.now() - startedAt < timeoutMs) {
        const result = await checker();
        if (result) {
            return result;
        }
        await delay(intervalMs);
    }

    throw new Error(options.timeoutMessage || 'Timed out waiting for condition');
}

function waitForEvent(socket, eventName, matcher, timeoutMs = 5000) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            cleanup();
            reject(new Error(`Timed out waiting for ${eventName}`));
        }, timeoutMs);

        const handler = (payload) => {
            if (matcher && !matcher(payload)) {
                return;
            }
            cleanup();
            resolve(payload);
        };

        const cleanup = () => {
            clearTimeout(timer);
            socket.off(eventName, handler);
        };

        socket.on(eventName, handler);
    });
}

async function joinAndGetSnapshot({ socket, auctionId, lastVersion = 0 }) {
    const snapshotPromise = waitForEvent(
        socket,
        'auction:snapshot',
        (payload) => String(payload.auctionId) === String(auctionId)
    );
    socket.emit('auction:join', { auctionId, lastVersion });
    return snapshotPromise;
}

async function main() {
    const port = parseNumber(process.env.LOAD_TEST_PORT, 3004);
    const healthBefore = await ensureHealth(port);
    const adminUsername = `reconnect-admin-${Date.now()}`;
    const bidderUsername = `reconnect-user-${Date.now()}`;
    const password = 'Passw0rd!';
    const admin = await register(port, adminUsername, password, adminUsername);
    const bidder = await register(port, bidderUsername, password, bidderUsername);
    await submitSellerApplication(port, admin.token);
    const merchantAdmin = await paySellerDeposit(port, admin.token);
    await topUpBidDeposit(port, admin.token);
    await topUpBidDeposit(port, bidder.token);

    const createdAuction = await createAuction({
        port,
        token: merchantAdmin.token || admin.token,
        title: `Reconnect Verification ${Date.now()}`
    });
    await startAuction({
        port,
        token: merchantAdmin.token || admin.token,
        auctionId: createdAuction.id
    });

    const socket = connectClient({ port, token: bidder.token });
    await new Promise((resolve, reject) => {
        socket.on('connect', resolve);
        socket.on('connect_error', reject);
    });

    const firstSnapshot = await joinAndGetSnapshot({
        socket,
        auctionId: createdAuction.id,
        lastVersion: 0
    });

    await placeBid({
        port,
        token: bidder.token,
        auctionId: createdAuction.id,
        bidPrice: 50,
        idempotencyKey: `reconnect-first-${Date.now()}`
    });

    const firstSettledAuction = await waitForCondition(
        async () => {
            const latestAuction = await getAuction({
                port,
                token: bidder.token,
                auctionId: createdAuction.id
            });
            if (Number(latestAuction.currentPrice || 0) >= 50 && latestAuction.highestBidderId === bidder.user.id) {
                return latestAuction;
            }
            return null;
        },
        {
            timeoutMessage: 'Timed out waiting for first bid settlement'
        }
    );

    const versionBeforeReconnect = Number(firstSnapshot.version || 0);
    socket.disconnect();

    await placeBid({
        port,
        token: admin.token,
        auctionId: createdAuction.id,
        bidPrice: Number(firstSettledAuction.currentPrice) + 10,
        idempotencyKey: `reconnect-second-${Date.now()}`
    });

    const secondSettledAuction = await waitForCondition(
        async () => {
            const latestAuction = await getAuction({
                port,
                token: admin.token,
                auctionId: createdAuction.id
            });
            if (Number(latestAuction.currentPrice || 0) > Number(firstSettledAuction.currentPrice || 0)) {
                return latestAuction;
            }
            return null;
        },
        {
            timeoutMessage: 'Timed out waiting for second bid settlement'
        }
    );

    const reconnectSocket = connectClient({ port, token: bidder.token });
    await new Promise((resolve, reject) => {
        reconnectSocket.on('connect', resolve);
        reconnectSocket.on('connect_error', reject);
    });

    let reconnectSnapshot = await joinAndGetSnapshot({
        socket: reconnectSocket,
        auctionId: createdAuction.id,
        lastVersion: versionBeforeReconnect
    });

    if (Number(reconnectSnapshot.version || 0) <= versionBeforeReconnect) {
        await delay(300);
        reconnectSnapshot = await joinAndGetSnapshot({
            socket: reconnectSocket,
            auctionId: createdAuction.id,
            lastVersion: versionBeforeReconnect
        });
    }

    reconnectSocket.disconnect();

    const healthAfter = await ensureHealth(port);
    const reconnectSnapshotDelta = Number(healthAfter.metrics?.reconnectSnapshotCount || 0)
        - Number(healthBefore.metrics?.reconnectSnapshotCount || 0);

    const snapshotAdvanced = Number(reconnectSnapshot.version || 0) > versionBeforeReconnect;
    const priceRecovered = Number(reconnectSnapshot.auction?.currentPrice || 0) >= Number(secondSettledAuction.currentPrice || 0);

    if (!snapshotAdvanced) {
        throw new Error(`Reconnect snapshot version did not advance. before=${versionBeforeReconnect}, after=${reconnectSnapshot.version}`);
    }

    if (!priceRecovered) {
        throw new Error(`Reconnect snapshot did not recover newer price. before=${priceChanged.currentPrice}, after=${reconnectSnapshot.auction?.currentPrice}`);
    }

    if (reconnectSnapshotDelta < 1) {
        throw new Error(`Reconnect snapshot counter did not increase. delta=${reconnectSnapshotDelta}`);
    }

    console.log(JSON.stringify({
        ok: true,
        port,
        auctionId: createdAuction.id,
        firstSnapshot: {
            version: firstSnapshot.version,
            currentPrice: firstSnapshot.auction?.currentPrice
        },
        beforeReconnect: {
            version: versionBeforeReconnect,
            currentPrice: Number(firstSettledAuction.currentPrice || 0)
        },
        reconnectSnapshot: {
            version: reconnectSnapshot.version,
            currentPrice: reconnectSnapshot.auction?.currentPrice
        },
        metricsDelta: {
            reconnectSnapshotCount: reconnectSnapshotDelta,
            snapshotCount: Number(healthAfter.metrics?.snapshotCount || 0) - Number(healthBefore.metrics?.snapshotCount || 0)
        }
    }, null, 2));
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
