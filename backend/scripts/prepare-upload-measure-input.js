const fs = require('fs');
const path = require('path');

async function main() {
    const baseUrl = process.env.BASE_URL || 'http://127.0.0.1:3001';
    const username = process.env.MEASURE_USERNAME || 'demo_merchant';
    const password = process.env.MEASURE_PASSWORD || 'merchant123456';

    const loginResponse = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
    });
    const loginText = await loginResponse.text();
    const loginJson = loginText ? JSON.parse(loginText) : null;

    if (!loginResponse.ok || !loginJson?.token) {
        throw new Error(`login failed: ${loginResponse.status} ${loginText}`);
    }

    const headers = { Authorization: `Bearer ${loginJson.token}` };
    const [itemsResponse, roomsResponse] = await Promise.all([
        fetch(`${baseUrl}/api/items`, { headers }),
        fetch(`${baseUrl}/api/auctions/live-rooms?uploadableOnly=true`, { headers })
    ]);

    const items = await itemsResponse.json();
    const rooms = await roomsResponse.json();

    const item = Array.isArray(items)
        ? items.find((entry) => !entry.liveRooms || entry.liveRooms.length === 0) || items[0]
        : null;
    const room = Array.isArray(rooms) ? rooms[0] : null;

    const result = {
        baseUrl,
        token: loginJson.token,
        itemId: item?.id || null,
        liveRoomId: room?.liveRoomId || null,
        itemCount: Array.isArray(items) ? items.length : 0,
        roomCount: Array.isArray(rooms) ? rooms.length : 0
    };

    const outputPath = path.resolve(__dirname, 'measure-upload-chain-input.json');
    fs.writeFileSync(outputPath, JSON.stringify(result, null, 2), 'utf8');
    console.log(JSON.stringify(result, null, 2));
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
