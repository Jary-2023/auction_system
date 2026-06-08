const fs = require('fs');
const path = require('path');
const { performance } = require('perf_hooks');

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
    const baseUrl = process.env.BASE_URL || 'http://127.0.0.1:3000';
    const token = process.env.AUTH_TOKEN;
    const itemId = process.env.ITEM_ID;
    const liveRoomId = process.env.LIVE_ROOM_ID;

    if (!token || !itemId || !liveRoomId) {
        throw new Error('AUTH_TOKEN, ITEM_ID, LIVE_ROOM_ID are required');
    }

    const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
    };

    const reportStartedAt = performance.now();

    const listItems = await timedFetch(
        'merchant_items',
        `${baseUrl}/api/items`,
        { headers }
    );

    const listUploadableRooms = await timedFetch(
        'uploadable_live_rooms',
        `${baseUrl}/api/auctions/live-rooms?uploadableOnly=true`,
        { headers }
    );

    const uploadPayload = {
        liveRoomId,
        title: `链路测速 ${Date.now()}`,
        startingPrice: 1000,
        incrementAmount: 1,
        ceilingPrice: 0,
        startTime: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
        endTime: new Date(Date.now() + 35 * 60 * 1000).toISOString(),
        extensionSeconds: 10,
        extensionTriggerSeconds: 20,
        status: 'scheduled',
        lotOrder: 999
    };

    const uploadToLiveRoom = await timedFetch(
        'upload_item_to_live_room',
        `${baseUrl}/api/items/${itemId}/upload-to-live-room`,
        {
            method: 'POST',
            headers,
            body: JSON.stringify(uploadPayload)
        }
    );

    const refreshLiveRoom = await timedFetch(
        'refresh_live_room_detail',
        `${baseUrl}/api/auctions/live-rooms/${liveRoomId}`,
        { headers }
    );

    const refreshUploadableRooms = await timedFetch(
        'refresh_uploadable_live_rooms',
        `${baseUrl}/api/auctions/live-rooms?uploadableOnly=true`,
        { headers }
    );

    const reportEndedAt = performance.now();
    const uploadTimings = uploadToLiveRoom.json?.timings || null;

    const report = {
        measuredAt: new Date().toISOString(),
        baseUrl,
        itemId,
        liveRoomId,
        totalEndToEndMs: Math.round(reportEndedAt - reportStartedAt),
        segments: [
            {
                label: listItems.label,
                elapsedMs: listItems.elapsedMs,
                status: listItems.status,
                ok: listItems.ok
            },
            {
                label: listUploadableRooms.label,
                elapsedMs: listUploadableRooms.elapsedMs,
                status: listUploadableRooms.status,
                ok: listUploadableRooms.ok
            },
            {
                label: uploadToLiveRoom.label,
                elapsedMs: uploadToLiveRoom.elapsedMs,
                status: uploadToLiveRoom.status,
                ok: uploadToLiveRoom.ok,
                serverTimings: uploadTimings
            },
            {
                label: refreshLiveRoom.label,
                elapsedMs: refreshLiveRoom.elapsedMs,
                status: refreshLiveRoom.status,
                ok: refreshLiveRoom.ok
            },
            {
                label: refreshUploadableRooms.label,
                elapsedMs: refreshUploadableRooms.elapsedMs,
                status: refreshUploadableRooms.status,
                ok: refreshUploadableRooms.ok
            }
        ],
        createdAuctionId: uploadToLiveRoom.json?.auction?.id || null
    };

    const outputPath = path.resolve(__dirname, 'measure-upload-chain-report.json');
    fs.writeFileSync(outputPath, JSON.stringify(report, null, 2), 'utf8');
    console.log(JSON.stringify(report, null, 2));
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
