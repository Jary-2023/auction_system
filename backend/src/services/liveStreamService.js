const crypto = require('crypto');
const { Op } = require('sequelize');
const { LiveRoom, LiveStreamSession, LivePlaybackRecord, Auction } = require('../models');
const { AUCTION_STATUS } = require('../constants');
const { HttpError } = require('../utils/httpError');
const env = require('../config/env');
const { assertSellerDepositQualified } = require('./sellerDepositService');

const STREAM_PROTOCOLS = ['RTMP', 'WEBRTC'];

function buildMediaConfig() {
    const protocol = env.liveStreamProtocol || 'RTMP';
    const ingestBaseUrl = env.liveStreamIngestBaseUrl || 'rtmp://localhost/live';
    const playbackBaseUrl = env.liveStreamPlaybackBaseUrl || 'https://cdn.local/live';
    const recordBaseUrl = env.liveStreamRecordBaseUrl || 'https://cdn.local/recordings';
    return {
        protocol,
        ingestBaseUrl,
        playbackBaseUrl,
        recordBaseUrl,
        provider: env.liveStreamProvider || 'internal-config',
    };
}

function normalizeProtocol(value) {
    const protocol = String(value || buildMediaConfig().protocol || 'RTMP').toUpperCase();
    if (!STREAM_PROTOCOLS.includes(protocol)) {
        throw new HttpError(400, `unsupported stream protocol: ${protocol}`, 'UNSUPPORTED_STREAM_PROTOCOL');
    }
    return protocol;
}

function normalizePositiveInteger(value, fallback, fieldName, { min = 1, max = 200000 } = {}) {
    const next = Number(value ?? fallback);
    if (!Number.isFinite(next) || next < min || next > max) {
        throw new HttpError(400, `${fieldName} is invalid`, 'INVALID_STREAM_CONFIG');
    }
    return Math.round(next);
}

function normalizeReconnectPolicy(value) {
    const payload = value || {};
    return {
        maxRetries: normalizePositiveInteger(payload.maxRetries, 6, 'reconnectPolicy.maxRetries', { min: 0, max: 50 }),
        backoffMs: normalizePositiveInteger(payload.backoffMs, 1500, 'reconnectPolicy.backoffMs', { min: 100, max: 60000 }),
    };
}

function generateToken() {
    return crypto.randomBytes(24).toString('hex');
}

function maskStreamKey(streamKey) {
    if (!streamKey) return '';
    if (streamKey.length <= 8) return '****';
    return `${streamKey.slice(0, 4)}****${streamKey.slice(-4)}`;
}

function buildStreamUrls(liveRoomId, streamKey) {
    const config = buildMediaConfig();
    const streamName = `${liveRoomId}-${streamKey}`;
    const extension = config.protocol === 'WEBRTC' ? '' : '.m3u8';
    return {
        streamName,
        ingestUrl: `${config.ingestBaseUrl}/${streamName}`,
        playbackUrl: `${config.playbackBaseUrl}/${streamName}${extension}`,
        recordingUrl: `${config.recordBaseUrl}/${streamName}.mp4`,
    };
}

function serializeSession(session, playbackRecords = []) {
    const source = session.toJSON ? session.toJSON() : session;
    return {
        id: source.id,
        liveRoomId: source.liveRoomId,
        sellerId: source.sellerId,
        protocol: source.protocol,
        provider: source.provider,
        ingestUrl: source.ingestUrl,
        playbackUrl: source.playbackUrl,
        streamKeyMasked: source.streamKeyMasked,
        authToken: source.authToken,
        streamName: source.streamName,
        resolution: source.resolution,
        videoBitrateKbps: source.videoBitrateKbps,
        audioBitrateKbps: source.audioBitrateKbps,
        frameRate: source.frameRate,
        reconnectPolicy: source.reconnectPolicy,
        status: source.status,
        startedAt: source.startedAt,
        endedAt: source.endedAt,
        lastHeartbeatAt: source.lastHeartbeatAt,
        playbackRecords,
    };
}

class LiveStreamService {
    constructor({ auctionService, liveRoomService, cacheService } = {}) {
        this.auctionService = auctionService || null;
        this.liveRoomService = liveRoomService || null;
        this.cacheService = cacheService || null;
    }

    async getStreamSettings(liveRoomId, user) {
        await this.ensureRoomOwnership(liveRoomId, user);
        const session = await LiveStreamSession.findOne({
            where: { liveRoomId, sellerId: user.id },
            order: [['createdAt', 'DESC']],
        });
        const playbackRecords = session
            ? await LivePlaybackRecord.findAll({ where: { streamSessionId: session.id }, order: [['createdAt', 'DESC']] })
            : [];

        return {
            media: buildMediaConfig(),
            session: session ? serializeSession(session, playbackRecords) : null,
        };
    }

    async createOrRotateStreamSession(liveRoomId, payload = {}, user) {
        await this.ensureRoomOwnership(liveRoomId, user);

        const streamKey = generateToken();
        const authToken = generateToken();
        const config = buildMediaConfig();
        const protocol = normalizeProtocol(payload.protocol || config.protocol);
        const urls = buildStreamUrls(liveRoomId, streamKey);

        const session = await LiveStreamSession.create({
            liveRoomId,
            sellerId: user.id,
            protocol,
            ingestUrl: urls.ingestUrl,
            playbackUrl: urls.playbackUrl,
            streamKeyMasked: maskStreamKey(streamKey),
            authToken,
            streamName: urls.streamName,
            resolution: payload.resolution || '1280x720',
            videoBitrateKbps: normalizePositiveInteger(payload.videoBitrateKbps, 2500, 'videoBitrateKbps', { min: 200, max: 20000 }),
            audioBitrateKbps: normalizePositiveInteger(payload.audioBitrateKbps, 128, 'audioBitrateKbps', { min: 32, max: 512 }),
            frameRate: normalizePositiveInteger(payload.frameRate, 30, 'frameRate', { min: 1, max: 120 }),
            reconnectPolicy: normalizeReconnectPolicy(payload.reconnectPolicy),
            provider: config.provider,
            status: 'READY',
        });

        return {
            ...serializeSession(session),
            streamKey,
        };
    }

    async startStreamSession(liveRoomId, sessionId, user) {
        await assertSellerDepositQualified(user.id, 'start_live');
        const session = await LiveStreamSession.findOne({ where: { id: sessionId, liveRoomId, sellerId: user.id } });
        if (!session) {
            throw new HttpError(404, 'stream session not found', 'STREAM_SESSION_NOT_FOUND');
        }
        if (session.status === 'ENDED') {
            throw new HttpError(409, 'stream session already ended', 'STREAM_SESSION_ENDED');
        }
        session.status = 'LIVE';
        session.startedAt = new Date();
        session.endedAt = null;
        session.lastHeartbeatAt = new Date();
        await session.save();
        return serializeSession(session);
    }

    async heartbeatStreamSession(liveRoomId, sessionId, user, payload = {}) {
        const session = await LiveStreamSession.findOne({ where: { id: sessionId, liveRoomId, sellerId: user.id } });
        if (!session) {
            throw new HttpError(404, 'stream session not found', 'STREAM_SESSION_NOT_FOUND');
        }
        session.lastHeartbeatAt = new Date();
        if (payload.resolution) session.resolution = payload.resolution;
        if (payload.videoBitrateKbps) session.videoBitrateKbps = normalizePositiveInteger(payload.videoBitrateKbps, session.videoBitrateKbps, 'videoBitrateKbps', { min: 200, max: 20000 });
        if (payload.audioBitrateKbps) session.audioBitrateKbps = normalizePositiveInteger(payload.audioBitrateKbps, session.audioBitrateKbps, 'audioBitrateKbps', { min: 32, max: 512 });
        if (payload.frameRate) session.frameRate = normalizePositiveInteger(payload.frameRate, session.frameRate, 'frameRate', { min: 1, max: 120 });
        await session.save();
        return serializeSession(session);
    }

    async stopStreamSession(liveRoomId, sessionId, payload = {}, user) {
        const session = await LiveStreamSession.findOne({ where: { id: sessionId, liveRoomId, sellerId: user.id } });
        if (!session) {
            throw new HttpError(404, 'stream session not found', 'STREAM_SESSION_NOT_FOUND');
        }
        session.status = 'ENDED';
        session.endedAt = new Date();
        await session.save();

        const recordingUrl = payload.recordingUrl || `${buildMediaConfig().recordBaseUrl}/${session.streamName}.mp4`;
        const playback = await LivePlaybackRecord.create({
            liveRoomId,
            streamSessionId: session.id,
            sellerId: user.id,
            title: payload.title || `${liveRoomId} 直播回放`,
            playbackUrl: session.playbackUrl,
            recordingUrl,
            durationSeconds: Number(payload.durationSeconds || 0),
            startedAt: session.startedAt,
            endedAt: session.endedAt,
            status: payload.recordingEnabled === false ? 'SKIPPED' : 'READY',
        });

        return {
            session: serializeSession(session, [playback]),
            playback,
        };
    }

    async listPlaybackRecords(liveRoomId, user) {
        await this.ensureRoomOwnership(liveRoomId, user);
        return LivePlaybackRecord.findAll({
            where: { liveRoomId, sellerId: user.id },
            order: [['createdAt', 'DESC']],
        });
    }

    async endLiveRoom(liveRoomId, user) {
        const room = await this.ensureRoomOwnership(liveRoomId, user);

        const currentAuction = await Auction.findOne({
            where: {
                liveRoomId,
                sellerId: user.id,
                status: {
                    [Op.in]: [AUCTION_STATUS.ACTIVE, AUCTION_STATUS.EXTENDED]
                }
            },
            order: [['lotOrder', 'ASC'], ['createdAt', 'ASC']]
        });

        if (currentAuction?.highestBidderId) {
            throw new HttpError(409, '当前拍品已有人出价，请先完成结算后再结束直播', 'LIVE_ROOM_END_BLOCKED_BY_BID');
        }

        if (currentAuction) {
            currentAuction.autoStartNextLotEnabled = false;
            await currentAuction.save();
            this.auctionService?.clearNextLotTimer?.(liveRoomId);
            await this.auctionService?.finishAuction?.(currentAuction.id);
        } else {
            this.auctionService?.clearNextLotTimer?.(liveRoomId);
        }

        const session = await LiveStreamSession.findOne({
            where: { liveRoomId, sellerId: user.id },
            order: [['createdAt', 'DESC']]
        });

        let stopResult = null;
        if (session && session.status !== 'ENDED') {
            stopResult = await this.stopStreamSession(liveRoomId, session.id, {
                title: `${room.title} 回放`,
                durationSeconds: session.startedAt ? Math.max(0, Math.floor((Date.now() - new Date(session.startedAt).getTime()) / 1000)) : 0,
                recordingEnabled: true,
                recordingUrl: session.playbackUrl
            }, user);
        }

        room.status = 'ENDED';
        await room.save();
        await this.liveRoomService?.cacheConsistencyService?.invalidateLiveRoom?.(liveRoomId);

        if (this.cacheService) {
            await this.cacheService.setJson(`live-room:${liveRoomId}:status`, 'ENDED');
        }

        const liveRoom = this.liveRoomService
            ? await this.liveRoomService.getLiveRoom(liveRoomId, user)
            : null;

        return {
            liveRoom,
            streamSession: stopResult?.session || (session ? serializeSession(session) : null),
            playback: stopResult?.playback || null
        };
    }

    async ensureRoomOwnership(liveRoomId, user) {
        const room = await LiveRoom.findOne({ where: { roomKey: liveRoomId, sellerId: user.id } });
        if (!room) {
            throw new HttpError(404, 'live room not found', 'LIVE_ROOM_NOT_FOUND');
        }
        return room;
    }
}

module.exports = {
    LiveStreamService,
};
