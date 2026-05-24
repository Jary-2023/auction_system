function auctionStateKey(auctionId) {
    return `auction:${auctionId}:state`;
}

function rankingKey(auctionId) {
    return `auction:${auctionId}:ranking`;
}

function idempotencyKey(auctionId) {
    return `auction:${auctionId}:idempotency`;
}

class AuctionRealtimeStore {
    constructor(cacheService) {
        this.cache = cacheService;
    }

    async getAuctionState(auction) {
        return this.cache.getJson(auctionStateKey(auction.id), {
            currentPrice: auction.currentPrice,
            highestBidderId: auction.highestBidderId,
            ranking: []
        });
    }

    async saveAuctionState(auctionId, state) {
        await this.cache.setJson(auctionStateKey(auctionId), state);
    }

    async isIdempotent(auctionId, key) {
        return this.cache.getSetMembership(idempotencyKey(auctionId), key);
    }

    async markIdempotent(auctionId, key) {
        await this.cache.addSetValue(idempotencyKey(auctionId), key, 24 * 60 * 60);
    }

    async withAuctionLock(auctionId, handler) {
        return this.cache.withLock(`auction:${auctionId}`, handler);
    }
}

module.exports = { AuctionRealtimeStore, auctionStateKey, rankingKey };
