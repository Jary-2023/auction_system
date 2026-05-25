const { AUCTION_STATUS } = require('../constants');

function syncStateKey(auctionId) {
    return `auction:${auctionId}:sync-meta`;
}

function defaultSyncMeta() {
    return {
        version: 0,
        lastBroadcastAt: null,
        lastSnapshotAt: null
    };
}

class RealtimeSyncService {
    constructor(realtimeStore, cacheService) {
        this.realtimeStore = realtimeStore;
        this.cacheService = cacheService;
        this.eventCounters = {
            snapshotCount: 0,
            deltaEventCount: 0,
            reconnectSnapshotCount: 0,
            outOfOrderDrops: 0,
            windowSettlementCount: 0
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
            ranking: (state.ranking || []).slice(0, 10),
            countdown: {
                endTime: auction.endTime,
                remainingMs: Math.max(0, new Date(auction.endTime).getTime() - Date.now()),
                serverTime: Date.now()
            },
            myBidState: options.myBidState || null,
            windowState: options.windowState || null
        };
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
            ranking: (ranking || []).slice(0, 10),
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
