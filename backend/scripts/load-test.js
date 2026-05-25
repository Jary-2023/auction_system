const http = require('http');

function parseNumber(value, fallback) {
    const parsed = parseInt(value || '', 10);
    return Number.isNaN(parsed) ? fallback : parsed;
}

function requestJson({ method, path, token, body, port }) {
    return new Promise((resolve, reject) => {
        const payload = body ? JSON.stringify(body) : '';
        const req = http.request({
            hostname: 'localhost',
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
                resolve({
                    status: res.statusCode,
                    body: text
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

function safeJsonParse(text) {
    if (!text) {
        return null;
    }

    try {
        return JSON.parse(text);
    } catch (_error) {
        return null;
    }
}

function extractErrorCode(response) {
    const payload = safeJsonParse(response.body);
    return payload?.error?.code || (response.status >= 400 ? `HTTP_${response.status}` : null);
}

async function fetchAuction({ port, auctionId, token }) {
    const response = await requestJson({
        method: 'GET',
        port,
        path: `/api/auctions/${auctionId}`,
        token
    });

    if (response.status < 200 || response.status >= 300) {
        throw new Error(`Failed to fetch auction ${auctionId}: ${response.status}`);
    }

    return safeJsonParse(response.body);
}

function computeBidPrice(auction, fallbackIncrementAmount) {
    const currentPrice = Number(auction.currentPrice ?? auction.startingPrice ?? 0);
    const startingPrice = Number(auction.startingPrice ?? 0);
    const incrementAmount = Number(auction.incrementAmount ?? fallbackIncrementAmount ?? 1);
    const ceilingPrice = Number(auction.ceilingPrice ?? Number.MAX_SAFE_INTEGER);
    const hasLeader = Boolean(auction.highestBidderId);
    const minimumPrice = currentPrice === startingPrice && !hasLeader
        ? startingPrice
        : currentPrice + incrementAmount;

    return Math.min(ceilingPrice, minimumPrice);
}

async function sendBid({ port, auctionId, token, bidPrice, idempotencyKey }) {
    const startedAt = Date.now();
    const response = await requestJson({
        method: 'POST',
        port,
        path: `/api/auctions/${auctionId}/bids`,
        token,
        body: { bidPrice, idempotencyKey }
    });

    return {
        ...response,
        durationMs: Date.now() - startedAt
    };
}

async function runBuiltinLoad(options) {
    const results = [];
    const errorCodes = {};
    const statusTypes = {};
    const auctionIds = options.auctionIds.length ? options.auctionIds : [options.auctionId];

    for (let offset = 0; offset < options.totalRequests; offset += options.concurrency) {
        const auctions = await Promise.all(auctionIds.map((auctionId) => fetchAuction({
            port: options.port,
            auctionId,
            token: options.token
        })));

        const batch = [];
        for (let index = offset; index < Math.min(offset + options.concurrency, options.totalRequests); index += 1) {
            const auctionIndex = index % auctions.length;
            const selectedAuction = auctions[auctionIndex];
            const selectedAuctionId = auctionIds[auctionIndex];
            const bidPrice = computeBidPrice(selectedAuction, options.incrementAmount) + ((index - offset) * options.incrementAmount);
            batch.push(sendBid({
                port: options.port,
                auctionId: selectedAuctionId,
                token: options.token,
                bidPrice,
                idempotencyKey: `load-${Date.now()}-${selectedAuctionId}-${index}`
            }));
        }

        const settled = await Promise.allSettled(batch);
        results.push(...settled);
    }

    const fulfilled = results.filter((item) => item.status === 'fulfilled').map((item) => item.value);
    const rejected = results.filter((item) => item.status === 'rejected');
    const success = fulfilled.filter((item) => item.status >= 200 && item.status < 300).length;

    fulfilled
        .filter((item) => item.status >= 200 && item.status < 300)
        .forEach((item) => {
            const payload = safeJsonParse(item.body);
            const type = payload?.type || payload?.status || 'UNKNOWN_SUCCESS';
            statusTypes[type] = (statusTypes[type] || 0) + 1;
        });

    fulfilled
        .filter((item) => item.status >= 400)
        .forEach((item) => {
            const code = extractErrorCode(item);
            if (code) {
                errorCodes[code] = (errorCodes[code] || 0) + 1;
            }
        });

    rejected.forEach(() => {
        errorCodes.NETWORK_ERROR = (errorCodes.NETWORK_ERROR || 0) + 1;
    });

    const failed = fulfilled.length - success + rejected.length;
    const durations = fulfilled.map((item) => item.durationMs).sort((left, right) => left - right);
    const p95Index = durations.length ? Math.min(durations.length - 1, Math.floor(durations.length * 0.95)) : 0;

    console.log(JSON.stringify({
        engine: 'builtin-http',
        totalRequests: options.totalRequests,
        concurrency: options.concurrency,
        auctionIds,
        success,
        failed,
        averageMs: durations.length ? Number((durations.reduce((sum, value) => sum + value, 0) / durations.length).toFixed(2)) : 0,
        p95Ms: durations.length ? durations[p95Index] : 0,
        maxMs: durations.length ? durations[durations.length - 1] : 0,
        statusTypes,
        errorCodes
    }, null, 2));
}

async function runAutocannon(_options) {
    return false;
}

async function main() {
    const options = {
        port: parseNumber(process.env.LOAD_TEST_PORT, 3001),
        auctionId: parseNumber(process.env.LOAD_TEST_AUCTION_ID, 1),
        auctionIds: (process.env.LOAD_TEST_AUCTION_IDS || '')
            .split(',')
            .map((value) => parseNumber(value.trim(), 0))
            .filter((value) => value > 0),
        concurrency: parseNumber(process.env.LOAD_TEST_CONCURRENCY, 20),
        totalRequests: parseNumber(process.env.LOAD_TEST_REQUESTS, 100),
        startPrice: parseNumber(process.env.LOAD_TEST_START_PRICE, 1000),
        incrementAmount: parseNumber(process.env.LOAD_TEST_INCREMENT, 10),
        token: process.env.LOAD_TEST_TOKEN || ''
    };

    if (!options.token) {
        throw new Error('LOAD_TEST_TOKEN is required');
    }

    const usedAutocannon = await runAutocannon(options);
    if (!usedAutocannon) {
        await runBuiltinLoad(options);
    }
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
