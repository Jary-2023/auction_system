const env = require('../config/env');
const { buildPrimaryJsonOptions } = require('./cacheReadPolicies');

function auctionStateKey(auctionId) {
    return `auction:${auctionId}:state`;
}

function rankingKey(auctionId) {
    return `auction:${auctionId}:ranking`;
}

function idempotencyKey(auctionId) {
    return `auction:${auctionId}:idempotency`;
}

function bidWindowKey(auctionId, windowId) {
    return `auction:${auctionId}:window:${windowId}:bids`;
}

function recommendedBidsKey(auctionId) {
    return `auction:${auctionId}:recommended-bids`;
}

function normalizeAuctionState(rawState, auction) {
    if (!rawState) {
        return {
            currentPrice: auction.currentPrice,
            highestBidderId: auction.highestBidderId,
            lastBidAt: null
        };
    }

    return {
        currentPrice: Number(rawState.currentPrice ?? auction.currentPrice),
        highestBidderId: rawState.highestBidderId ? Number(rawState.highestBidderId) : null,
        lastBidAt: rawState.lastBidAt || null
    };
}

function buildRecommendedBids(auction, currentPrice) {
    const increments = Array.isArray(env.recommendedBidSteps) && env.recommendedBidSteps.length
        ? env.recommendedBidSteps
        : [1, 2, 3, 5];
    const basePrice = Number(currentPrice ?? auction.currentPrice ?? auction.startingPrice ?? 0);
    const ceilingPrice = Number(auction.ceilingPrice || Number.MAX_SAFE_INTEGER);
    const recommended = increments
        .map((step) => Number((basePrice + step).toFixed(2)))
        .filter((price) => price <= ceilingPrice);

    return Array.from(new Set(recommended));
}

class AuctionRealtimeStore {
    constructor(cacheService) {
        this.cache = cacheService;
    }

    async getAuctionState(auction) {
        if (this.cache.redisEnabled) {
            const snapshot = await this.cache.getHashAndJson(
                auctionStateKey(auction.id),
                rankingKey(auction.id),
                {
                    localTtlMs: 200,
                    preferPrimary: true
                }
            );
            const rawState = snapshot.hash || null;
            const rawRanking = snapshot.json || null;
            const state = normalizeAuctionState(rawState, auction);
            const ranking = rawRanking || [];

            return {
                ...state,
                ranking
            };
        }

        const rawState = await this.cache.getJson(auctionStateKey(auction.id), null);
        const state = normalizeAuctionState(rawState, auction);
        const ranking = await this.getRanking(auction.id);

        return {
            ...state,
            ranking
        };
    }

    async saveAuctionState(auctionId, state) {
        const snapshot = {
            currentPrice: state.currentPrice,
            highestBidderId: state.highestBidderId,
            lastBidAt: state.lastBidAt || null
        };

        if (this.cache.redisEnabled) {
            await this.cache.setHashAndJson(
                auctionStateKey(auctionId),
                snapshot,
                rankingKey(auctionId),
                state.ranking ? state.ranking.slice(0, 10) : undefined
            );
            return;
        }

        await this.cache.setJson(auctionStateKey(auctionId), snapshot);
        if (state.ranking) {
            await this.saveRanking(auctionId, state.ranking);
        }
    }

    async getRecommendedBids(auction) {
        const key = recommendedBidsKey(auction.id);
        const recommended = await this.cache.getJson(key, null, {
            ...buildPrimaryJsonOptions({
            localTtlMs: 1000
            })
        });

        if (Array.isArray(recommended) && recommended.length) {
            this.cache.metrics.recommendedBidCacheHits += 1;
            return recommended;
        }

        this.cache.metrics.recommendedBidCacheMisses += 1;
        const fallback = buildRecommendedBids(auction, auction.currentPrice ?? auction.startingPrice);
        await this.saveRecommendedBids(auction, fallback);
        return fallback;
    }

    async saveRecommendedBids(auction, recommendedBids = null) {
        const key = recommendedBidsKey(auction.id);
        const next = Array.isArray(recommendedBids)
            ? recommendedBids
            : buildRecommendedBids(auction, auction.currentPrice ?? auction.startingPrice);
        await this.cache.setJson(key, next, 30, {
            ...buildPrimaryJsonOptions({
            localTtlMs: 1000
            })
        });
        return next;
    }

    async getRanking(auctionId) {
        return this.cache.getJson(rankingKey(auctionId), [], buildPrimaryJsonOptions());
    }

    async saveRanking(auctionId, ranking) {
        await this.cache.setJson(rankingKey(auctionId), ranking.slice(0, 10));
    }

    async isIdempotent(auctionId, key) {
        const found = await this.cache.getSetMembership(idempotencyKey(auctionId), key, { preferPrimary: true });
        if (found) {
            this.cache.metrics.idempotencyHits += 1;
        }
        return found;
    }

    async markIdempotent(auctionId, key) {
        await this.cache.addSetValue(idempotencyKey(auctionId), key, 24 * 60 * 60);
    }

    async withAuctionLock(auctionId, handler) {
        return this.cache.withLock(`auction:${auctionId}`, handler, {
            retries: 10,
            retryDelayMs: 10
        });
    }

    async enqueueWindowBid(auctionId, windowId, payload) {
        await this.cache.appendJsonItem(bidWindowKey(auctionId, windowId), payload, 60);
    }

    async readWindowBids(auctionId, windowId) {
        return this.cache.getJsonList(bidWindowKey(auctionId, windowId), { preferPrimary: true });
    }

    async clearWindowBids(auctionId, windowId) {
        await this.cache.deleteKey(bidWindowKey(auctionId, windowId));
    }
}

module.exports = {
    AuctionRealtimeStore,
    auctionStateKey,
    rankingKey,
    bidWindowKey,
    recommendedBidsKey,
    buildRecommendedBids
};
