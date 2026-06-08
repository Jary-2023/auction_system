const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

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

function formatTimestamp(date = new Date()) {
    const pad = (value) => String(value).padStart(2, '0');
    return [
        date.getFullYear(),
        pad(date.getMonth() + 1),
        pad(date.getDate())
    ].join('') + '-' + [
        pad(date.getHours()),
        pad(date.getMinutes()),
        pad(date.getSeconds())
    ].join('');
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

async function submitSellerApplication(port, token) {
    const response = await requestJson({
        method: 'POST',
        path: '/api/auth/seller-application',
        port,
        token,
        body: {
            merchantType: 'enterprise',
            companyName: 'Load Test Merchant',
            primaryCategory: 'jade',
            secondaryCategory: 'collectibles',
            contactName: 'Load Test Admin',
            contactPhone: '13800000001',
            licenseNumber: `LOAD-${Date.now()}`
        }
    });

    if (response.status !== 200) {
        throw new Error(`seller application failed for load user: ${response.status} ${response.text}`);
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
        throw new Error(`issue payment token failed for load user: ${response.status} ${response.text}`);
    }

    return response.json.token;
}

async function paySellerDeposit(port, token, amount = 50000) {
    const paymentToken = await issuePaymentToken(port, token, 'seller_deposit', `seller_deposit_pay:self:${amount}`, amount);
    const response = await requestJson({
        method: 'POST',
        path: '/api/auth/seller-deposit',
        port,
        token,
        body: { amount, paymentToken }
    });

    if (response.status !== 200 || !response.json?.id) {
        throw new Error(`seller deposit failed for load user: ${response.status} ${response.text}`);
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
        throw new Error(`bid deposit top-up failed for load user: ${response.status} ${response.text}`);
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

async function createAuction({ port, token, title, username, startDelaySeconds, durationSeconds, startingPrice, incrementAmount, ceilingPrice, extensionSeconds, extensionTriggerSeconds }) {
    const now = Date.now();
    const startTime = new Date(now + (startDelaySeconds * 1000));
    const endTime = new Date(startTime.getTime() + (durationSeconds * 1000));

    const response = await requestJson({
        method: 'POST',
        path: '/api/auctions',
        port,
        token,
        body: {
            title,
            item: {
                name: `${title} 商品`,
                imageUrl: '',
                description: `自动压测创建，商家 ${username}`
            },
            startingPrice,
            incrementAmount,
            ceilingPrice,
            startTime: startTime.toISOString(),
            endTime: endTime.toISOString(),
            extensionSeconds,
            extensionTriggerSeconds,
            status: startDelaySeconds > 0 ? 'SCHEDULED' : 'DRAFT'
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

function runCompareProcess(env) {
    return new Promise((resolve, reject) => {
        const child = spawn(process.execPath, ['scripts/compare-health-load.js'], {
            cwd: path.resolve(__dirname, '..'),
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
                reject(new Error(stderr || `compare-health-load exited with code ${code}`));
                return;
            }

            const jsonObjects = extractJsonObjects(stdout);
            if (!jsonObjects.length) {
                reject(new Error('failed to parse compare-health-load output'));
                return;
            }

            resolve(jsonObjects[jsonObjects.length - 1]);
        });
    });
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
                    // Ignore non-JSON console fragments and continue scanning.
                }
                startIndex = -1;
            }
        }
    }

    return objects;
}

async function main() {
    const options = {
        port: parseNumber(process.env.LOAD_TEST_PORT, 3001),
        adminUsername: process.env.LOAD_TEST_ADMIN_USERNAME || `load-admin-${Date.now()}`,
        adminPassword: process.env.LOAD_TEST_ADMIN_PASSWORD || 'Passw0rd!',
        useExistingAuctionId: process.env.LOAD_TEST_AUCTION_ID || '',
        multiAuctionCount: parseNumber(process.env.LOAD_TEST_MULTI_AUCTION_COUNT, 1),
        createAuction: process.env.LOAD_TEST_CREATE_AUCTION !== 'false',
        autoStartAuction: process.env.LOAD_TEST_AUTO_START !== 'false',
        startDelaySeconds: parseNumber(process.env.LOAD_TEST_START_DELAY_SECONDS, 0),
        durationSeconds: parseNumber(process.env.LOAD_TEST_DURATION_SECONDS, 180),
        concurrency: parseNumber(process.env.LOAD_TEST_CONCURRENCY, 50),
        totalRequests: parseNumber(process.env.LOAD_TEST_REQUESTS, 200),
        sellerDepositAmount: parseNumber(process.env.LOAD_TEST_SELLER_DEPOSIT_AMOUNT, 50000),
        startingPrice: parseNumber(process.env.LOAD_TEST_START_PRICE, 50),
        incrementAmount: parseNumber(process.env.LOAD_TEST_INCREMENT, 10),
        extensionSeconds: parseNumber(process.env.LOAD_TEST_EXTENSION_SECONDS, 15),
        extensionTriggerSeconds: parseNumber(process.env.LOAD_TEST_EXTENSION_TRIGGER_SECONDS, 20),
        ceilingPrice: parseNumber(process.env.LOAD_TEST_CEILING_PRICE, 100000)
    };

    const health = await ensureHealth(options.port);
    const baseAdmin = await register(options.port, options.adminUsername, options.adminPassword, options.adminUsername);
    await submitSellerApplication(options.port, baseAdmin.token);
    await paySellerDeposit(options.port, baseAdmin.token, options.sellerDepositAmount);
    const loginResult = await login(options.port, options.adminUsername, options.adminPassword);
    await topUpBidDeposit(options.port, loginResult.token);

    let auctionId = options.useExistingAuctionId;
    let createdAuction = null;
    const createdAuctionIds = [];

    if (!auctionId && options.createAuction) {
        for (let index = 0; index < options.multiAuctionCount; index += 1) {
            const nextAuction = await createAuction({
                port: options.port,
                token: loginResult.token,
                title: `Load Test ${formatTimestamp()}-${index + 1}`,
                username: options.adminUsername,
                startDelaySeconds: options.startDelaySeconds,
                durationSeconds: options.durationSeconds,
                startingPrice: options.startingPrice,
                incrementAmount: options.incrementAmount,
                ceilingPrice: options.ceilingPrice,
                extensionSeconds: options.extensionSeconds,
                extensionTriggerSeconds: options.extensionTriggerSeconds
            });

            createdAuction = createdAuction || nextAuction;
            createdAuctionIds.push(String(nextAuction.id));
            auctionId = auctionId || String(nextAuction.id);

            if (options.autoStartAuction && options.startDelaySeconds === 0) {
                await startAuction({
                    port: options.port,
                    token: loginResult.token,
                    auctionId: String(nextAuction.id)
                });
            }
        }
    }

    if (!auctionId) {
        throw new Error('LOAD_TEST_AUCTION_ID is required when automatic auction creation is disabled');
    }

    const compareResult = await runCompareProcess({
        LOAD_TEST_PORT: String(options.port),
        LOAD_TEST_AUCTION_ID: String(auctionId),
        LOAD_TEST_AUCTION_IDS: createdAuctionIds.join(','),
        LOAD_TEST_CONCURRENCY: String(options.concurrency),
        LOAD_TEST_REQUESTS: String(options.totalRequests),
        LOAD_TEST_START_PRICE: String(options.startingPrice),
        LOAD_TEST_INCREMENT: String(options.incrementAmount),
        LOAD_TEST_TOKEN: loginResult.token
    });

    const report = {
        meta: {
            generatedAt: new Date().toISOString(),
            port: options.port,
            adminUser: loginResult.user,
            health: {
                database: health.database,
                cache: health.cache
            }
        },
        auction: createdAuction
            ? {
                id: createdAuction.id,
                ids: createdAuctionIds.map((value) => Number(value)),
                title: createdAuction.title,
                startTime: createdAuction.startTime,
                endTime: createdAuction.endTime,
                status: createdAuction.status
            }
            : {
                id: Number(auctionId),
                reused: true
            },
        loadOptions: {
            concurrency: options.concurrency,
            totalRequests: options.totalRequests,
            startingPrice: options.startingPrice,
            incrementAmount: options.incrementAmount,
            ceilingPrice: options.ceilingPrice,
            multiAuctionCount: options.multiAuctionCount
        },
        result: compareResult
    };

    const reportDir = path.resolve(__dirname, '..', 'load-reports');
    fs.mkdirSync(reportDir, { recursive: true });
    const reportPath = path.join(reportDir, `load-report-${formatTimestamp()}.json`);
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

    console.log(JSON.stringify({
        message: 'load suite completed',
        reportPath,
        auctionId: Number(auctionId),
        auctionIds: createdAuctionIds.map((value) => Number(value)),
        derived: compareResult.derived
    }, null, 2));
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
