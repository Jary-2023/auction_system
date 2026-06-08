const fs = require('fs');
const path = require('path');
const { performance } = require('perf_hooks');

function average(values) {
    if (!values.length) {
        return 0;
    }
    return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

function percentile(values, ratio) {
    if (!values.length) {
        return 0;
    }
    const sorted = [...values].sort((left, right) => left - right);
    const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * ratio) - 1));
    return sorted[index];
}

async function timedFetch(label, url, options = {}) {
    const startedAt = performance.now();
    const response = await fetch(url, options);
    const text = await response.text();
    const endedAt = performance.now();
    const json = text ? JSON.parse(text) : null;

    return {
        label,
        elapsedMs: Math.round(endedAt - startedAt),
        status: response.status,
        ok: response.ok,
        json
    };
}

async function main() {
    const baseUrl = process.env.BASE_URL || 'http://127.0.0.1:3001';
    const username = process.env.MEASURE_USERNAME || 'demo_merchant';
    const password = process.env.MEASURE_PASSWORD || 'merchant123456';
    const uploadCount = Number(process.env.UPLOAD_COUNT || 30);

    const loginResponse = await timedFetch('login', `${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
    });

    if (!loginResponse.ok || !loginResponse.json?.token) {
        throw new Error(`login failed: ${loginResponse.status}`);
    }

    const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${loginResponse.json.token}`
    };

    const [itemsResponse, roomsResponse] = await Promise.all([
        timedFetch('merchant_items', `${baseUrl}/api/items`, { headers }),
        timedFetch('uploadable_live_rooms', `${baseUrl}/api/auctions/live-rooms?uploadableOnly=true`, { headers })
    ]);

    const items = Array.isArray(itemsResponse.json) ? itemsResponse.json : [];
    const rooms = Array.isArray(roomsResponse.json) ? roomsResponse.json : [];
    const item = items.find((entry) => !entry.liveRooms || entry.liveRooms.length === 0) || items[0];
    const room = rooms[0];

    if (!item?.id || !room?.liveRoomId) {
        throw new Error('missing item or live room for measurement');
    }

    const createdAuctions = [];
    const uploadResults = [];

    for (let index = 0; index < uploadCount; index += 1) {
        const payload = {
            liveRoomId: room.liveRoomId,
            title: `批量上传测速 ${Date.now()}-${index + 1}`,
            startingPrice: 1000 + index,
            incrementAmount: 1,
            ceilingPrice: 0,
            startTime: new Date(Date.now() + (5 + index) * 60 * 1000).toISOString(),
            endTime: new Date(Date.now() + (35 + index) * 60 * 1000).toISOString(),
            extensionSeconds: 10,
            extensionTriggerSeconds: 20,
            status: 'scheduled',
            lotOrder: 1000 + index
        };

        const uploadResult = await timedFetch(
            `upload_${index + 1}`,
            `${baseUrl}/api/items/${item.id}/upload-to-live-room`,
            {
                method: 'POST',
                headers,
                body: JSON.stringify(payload)
            }
        );

        if (!uploadResult.ok) {
            throw new Error(`upload ${index + 1} failed: ${uploadResult.status}`);
        }

        createdAuctions.push(uploadResult.json?.auction?.id || null);
        uploadResults.push({
            index: index + 1,
            elapsedMs: uploadResult.elapsedMs,
            serverTimings: uploadResult.json?.timings || null,
            createdAuctionId: uploadResult.json?.auction?.id || null
        });
    }

    const editableAuctionId = createdAuctions.find(Boolean);
    if (!editableAuctionId) {
        throw new Error('no created auction available for edit measurement');
    }

    const editResult = await timedFetch(
        'edit_created_auction',
        `${baseUrl}/api/auctions/${editableAuctionId}`,
        {
            method: 'PATCH',
            headers,
            body: JSON.stringify({
                title: `编辑测速 ${Date.now()}`,
                startingPrice: 1888,
                incrementAmount: 2,
                ceilingPrice: 0,
                lotOrder: 2000
            })
        }
    );

    if (!editResult.ok) {
        throw new Error(`edit auction failed: ${editResult.status}`);
    }

    const uploadElapsedValues = uploadResults.map((entry) => entry.elapsedMs);
    const uploadServerValues = uploadResults
        .map((entry) => Number(entry.serverTimings?.totalServerMs || 0))
        .filter((value) => value > 0);

    const report = {
        measuredAt: new Date().toISOString(),
        baseUrl,
        username,
        itemId: item.id,
        liveRoomId: room.liveRoomId,
        uploadCount,
        loginMs: loginResponse.elapsedMs,
        preflight: {
            merchantItemsMs: itemsResponse.elapsedMs,
            uploadableLiveRoomsMs: roomsResponse.elapsedMs
        },
        editAuction: {
            auctionId: editableAuctionId,
            elapsedMs: editResult.elapsedMs,
            status: editResult.status,
            ok: editResult.ok
        },
        uploads: {
            averageMs: average(uploadElapsedValues),
            p95Ms: percentile(uploadElapsedValues, 0.95),
            maxMs: uploadElapsedValues.length ? Math.max(...uploadElapsedValues) : 0,
            averageServerMs: average(uploadServerValues),
            p95ServerMs: percentile(uploadServerValues, 0.95),
            maxServerMs: uploadServerValues.length ? Math.max(...uploadServerValues) : 0,
            firstMs: uploadResults[0]?.elapsedMs || 0,
            lastMs: uploadResults[uploadResults.length - 1]?.elapsedMs || 0,
            details: uploadResults
        }
    };

    const outputPath = path.resolve(__dirname, 'measure-upload-batch-report.json');
    fs.writeFileSync(outputPath, JSON.stringify(report, null, 2), 'utf8');
    console.log(JSON.stringify(report, null, 2));
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
