const { AUCTION_STATUS } = require('../constants');
const env = require('../config/env');

function syncStateKey(auctionId) {
    return `auction:${auctionId}:sync-meta`;
}

function defaultSyncMeta() {
    return {
        version: 0,
        lastBroadcastAt: null,
        lastSnapshotAt: null,
        lastResyncAt: null
    };
}

class RealtimeSyncService {
    constructor(realtimeStore, cacheService, alertService = null) {
        this.realtimeStore = realtimeStore;
        this.cacheService = cacheService;
        this.alertService = alertService;
        this.eventCounters = {
            snapshotCount: 0,
            deltaEventCount: 0,
            reconnectSnapshotCount: 0,
            outOfOrderDrops: 0,
            windowSettlementCount: 0,
            resyncRequestCount: 0,
            resyncSuccessCount: 0,
            resyncFailureCount: 0,
            silentRecoverCount: 0,
            versionGapCount: 0,
            alertTriggeredCount: 0
        };
    }

    async getSyncMeta(auctionId) {
        const meta = await this.cacheService.getJson(syncStateKey(auctionId), null, {
            useLocalCache: true,
            localTtlMs: 250
        });
        return meta || defaultSyncMeta();
    }

    async setSyncMeta(auctionId, meta) {
        await this.cacheService.setJson(syncStateKey(auctionId), meta);
        return meta;
    }

    async bumpVersion(auctionId) {
        const current = await this.getSyncMeta(auctionId);
        const next = {
            ...current,
            version: Number(current.version || 0) + 1,
            lastBroadcastAt: Date.now()
        };
        await this.setSyncMeta(auctionId, next);
        return next;
    }

    async markSnapshot(auctionId, reconnect = false) {
        const current = await this.getSyncMeta(auctionId);
        const next = {
            ...current,
            lastSnapshotAt: Date.now()
        };
        this.eventCounters.snapshotCount += 1;
        if (reconnect) {
            this.eventCounters.reconnectSnapshotCount += 1;
        }
        await this.setSyncMeta(auctionId, next);
        return next;
    }

    countDeltaEvent() {
        this.eventCounters.deltaEventCount += 1;
    }

    countWindowSettlement() {
        this.eventCounters.windowSettlementCount += 1;
    }

    countOutOfOrderDrop() {
        this.eventCounters.outOfOrderDrops += 1;
    }

    countResyncRequest() {
        this.eventCounters.resyncRequestCount += 1;
    }

    countResyncSuccess() {
        this.eventCounters.resyncSuccessCount += 1;
    }

    countResyncFailure() {
        this.eventCounters.resyncFailureCount += 1;
    }

    countSilentRecover() {
        this.eventCounters.silentRecoverCount += 1;
    }

    countVersionGap() {
        this.eventCounters.versionGapCount += 1;
    }

    countAlertTriggered() {
        this.eventCounters.alertTriggeredCount += 1;
    }

    async buildSnapshot(auction, options = {}) {
        const state = await this.realtimeStore.getAuctionState(auction);
        const meta = await this.markSnapshot(auction.id, Boolean(options.reconnect));
        return {
            type: 'snapshot',
            auctionId: String(auction.id),
            version: Number(meta.version || 0),
            serverTime: Date.now(),
            auction: {
                id: auction.id,
                title: auction.title,
                status: auction.status,
                currentPrice: Number(state.currentPrice ?? auction.currentPrice ?? 0),
                highestBidderId: state.highestBidderId ?? auction.highestBidderId ?? null,
                endTime: auction.endTime,
                startTime: auction.startTime,
                resultMessage: auction.resultMessage || '',
                incrementAmount: Number(auction.incrementAmount || 0),
                ceilingPrice: Number(auction.ceilingPrice || 0),
                startingPrice: Number(auction.startingPrice || 0),
                item: auction.item || null
            },
            ranking: (state.ranking || []).slice(0, 5),
            recentBids: (state.ranking || [])
                .slice(0, 5)
                .map((entry) => ({
                    userId: entry.userId,
                    username: entry.username,
                    displayName: entry.displayName,
                    bidPrice: Number(entry.bidPrice),
                    bidAt: entry.bidAt,
                    rank: entry.rank
                })),
            countdown: {
                endTime: auction.endTime,
                remainingMs: Math.max(0, new Date(auction.endTime).getTime() - Date.now()),
                serverTime: Date.now()
            },
            myBidState: options.myBidState || null,
            windowState: options.windowState || null,
            sync: {
                gapResyncThreshold: Number(env.realtimeGapResyncThreshold || 1),
                silentResyncMs: Number(env.realtimeSilentResyncMs || 12_000)
            }
        };
    }

    buildResyncRequired(auctionId, currentVersion, payload = {}) {
        this.countDeltaEvent();
        if (payload.reason === 'version_gap') {
            this.countVersionGap();
        }
        if (payload.reason === 'silent_timeout') {
            this.countSilentRecover();
        }
        return {
            type: 'resync_required',
            auctionId: String(auctionId),
            version: Number(currentVersion || 0),
            expectedVersion: Number(payload.expectedVersion || 0),
            receivedVersion: Number(payload.receivedVersion || 0),
            reason: payload.reason || 'manual_resync',
            serverTime: Date.now()
        };
    }

    async buildResyncSnapshot(auction, options = {}) {
        this.countResyncRequest();
        try {
            const snapshot = await this.buildSnapshot(auction, {
                ...options,
                reconnect: true
            });
            const currentMeta = await this.getSyncMeta(auction.id);
            const nextMeta = {
                ...currentMeta,
                lastResyncAt: Date.now()
            };
            await this.setSyncMeta(auction.id, nextMeta);
            this.countResyncSuccess();
            return snapshot;
        } catch (error) {
            this.countResyncFailure();
            throw error;
        }
    }

    async reportVersionGap(auctionId, payload = {}) {
        this.countVersionGap();
        const result = await this.alertService?.trigger?.({
            scope: 'auction_sync',
            severity: 'warn',
            type: 'version_gap',
            resourceId: auctionId,
            title: `拍卖 ${auctionId} 实时版本出现跳跃`,
            description: `expected=${payload.expectedVersion || 0}, received=${payload.receivedVersion || 0}`,
            content: [
                `auctionId: ${auctionId}`,
                `expectedVersion: ${payload.expectedVersion || 0}`,
                `receivedVersion: ${payload.receivedVersion || 0}`,
                `socketId: ${payload.socketId || ''}`,
                `userId: ${payload.userId || ''}`
            ].join('\n')
        });
        if (result && !result.throttled) {
            this.countAlertTriggered();
        }
        return result;
    }

    buildPriceChanged(auctionId, version, currentPrice, highestBidderId) {
        this.countDeltaEvent();
        return {
            type: 'price_changed',
            auctionId: String(auctionId),
            version,
            currentPrice: Number(currentPrice),
            highestBidderId: highestBidderId || null,
            serverTime: Date.now()
        };
    }

    buildRankingChanged(auctionId, version, ranking) {
        this.countDeltaEvent();
        return {
            type: 'ranking_changed',
            auctionId: String(auctionId),
            version,
            ranking: (ranking || []).slice(0, 5),
            serverTime: Date.now()
        };
    }

    buildCountdownSync(auctionId, version, endTime) {
        this.countDeltaEvent();
        return {
            type: 'countdown_sync',
            auctionId: String(auctionId),
            version,
            endTime,
            remainingMs: Math.max(0, new Date(endTime).getTime() - Date.now()),
            serverTime: Date.now()
        };
    }

    buildStatusChanged(auctionId, version, status, resultMessage = '') {
        this.countDeltaEvent();
        return {
            type: 'status_changed',
            auctionId: String(auctionId),
            version,
            status,
            resultMessage,
            serverTime: Date.now()
        };
    }

    buildBidPending(auctionId, version, payload) {
        return {
            type: 'bid_pending',
            auctionId: String(auctionId),
            version,
            serverTime: Date.now(),
            ...payload
        };
    }

    buildBidSettled(auctionId, version, payload) {
        this.countDeltaEvent();
        return {
            type: 'bid_settled',
            auctionId: String(auctionId),
            version,
            serverTime: Date.now(),
            recentBids: (payload.recentBids || []).slice(0, 5),
            ...payload
        };
    }

    buildWindowResults(auctionId, version, payload) {
        this.countDeltaEvent();
        this.countWindowSettlement();
        return {
            type: 'window_results',
            auctionId: String(auctionId),
            version,
            accepted: payload.accepted || null,
            outbidBids: payload.outbidBids || [],
            invalidBids: payload.invalidBids || [],
            recentBids: (payload.recentBids || []).slice(0, 5),
            serverTime: Date.now()
        };
    }

    buildOverbid(auctionId, version, payload) {
        return {
            type: 'overbid',
            auctionId: String(auctionId),
            version,
            serverTime: Date.now(),
            ...payload
        };
    }

    buildResult(auctionId, version, payload) {
        this.countDeltaEvent();
        return {
            type: 'result',
            auctionId: String(auctionId),
            version,
            serverTime: Date.now(),
            ...payload
        };
    }

    getEventCounters() {
        return {
            ...this.eventCounters
        };
    }

    isTerminalStatus(status) {
        return [AUCTION_STATUS.SOLD, AUCTION_STATUS.CANCELLED, AUCTION_STATUS.FAILED].includes(status);
    }
}

module.exports = {
    RealtimeSyncService
};
