const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';

const { sequelize, User, LiveRoom } = require('../src/models');
const { LiveStreamService } = require('../src/services/liveStreamService');
const { USER_ROLES } = require('../src/constants');

test.after(async () => {
    await sequelize.close();
});

test('merchant can create, start, heartbeat and stop live stream session', { concurrency: false }, async () => {
    await sequelize.sync({ force: true });

    const seller = await User.create({
        username: `stream_${Date.now()}`,
        displayName: 'Streamer',
        role: USER_ROLES.MERCHANT_ADMIN,
        sellerDepositPaid: true,
        sellerDepositAmount: 50000
    });

    await LiveRoom.create({
        sellerId: seller.id,
        roomKey: 'room-stream-1',
        title: '直播间1'
    });

    const service = new LiveStreamService();
    const created = await service.createOrRotateStreamSession('room-stream-1', {
        protocol: 'RTMP',
        resolution: '1920x1080',
        videoBitrateKbps: 3500,
        frameRate: 30
    }, seller);

    assert.equal(created.liveRoomId, 'room-stream-1');
    assert.equal(created.protocol, 'RTMP');
    assert.ok(created.streamKey);

    const started = await service.startStreamSession('room-stream-1', created.id, seller);
    assert.equal(started.status, 'LIVE');

    const heartbeat = await service.heartbeatStreamSession('room-stream-1', created.id, seller, {
        videoBitrateKbps: 2800
    });
    assert.equal(Number(heartbeat.videoBitrateKbps), 2800);

    const stopped = await service.stopStreamSession('room-stream-1', created.id, {
        durationSeconds: 120,
        recordingEnabled: true
    }, seller);
    assert.equal(stopped.session.status, 'ENDED');
    assert.equal(stopped.playback.durationSeconds, 120);
});
