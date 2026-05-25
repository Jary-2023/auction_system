const { BidRecord, Auction, User } = require('../models');
const { AUCTION_STATUS } = require('../constants');
const { HttpError } = require('../utils/httpError');
const { createOrderFromAuction } = require('./orderService');

const WINDOW_MS = 200;
const WINDOW_TTL_SECONDS = 60;

function buildRanking(ranking, bidder, bidPrice, bidAt) {
    const next = ranking.filter((entry) => entry.userId !== bidder.id);
    next.push({
        userId: bidder.id,
        username: bidder.username,
        displayName: bidder.displayName,
        bidPrice,
        bidAt
    });
    next.sort((left, right) => {
        if (right.bidPrice !== left.bidPrice) {
            return right.bidPrice - left.bidPrice;
        }
        return new Date(left.bidAt).getTime() - new Date(right.bidAt).getTime();
    });
    return next.slice(0, 10).map((entry, index) => ({
        ...entry,
        rank: index + 1
    }));
}

function getWindowId(serverTime) {
    return Math.floor(serverTime / WINDOW_MS);
}

function getWindowMinimumBid(auction, state) {
    const currentPrice = Number(state.currentPrice ?? auction.currentPrice ?? auction.startingPrice);
    if (currentPrice === Number(auction.startingPrice) && !state.highestBidderId) {
        return Number(auction.startingPrice);
    }
    return currentPrice + Number(auction.incrementAmount);
}

function buildPendingResponse({ auction, bidPrice, windowId, serverTime }) {
    return {
        type: 'pending',
        status: 'PENDING',
        auctionId: auction.id,
        bidPrice,
        serverTime,
        windowId,
        recommendedBid: Math.min(
            Number(auction.ceilingPrice),
            bidPrice + Number(auction.incrementAmount || 0)
        )
    };
}

function classifyWindowBids(bids, minimumBid, ceilingPrice) {
    const invalidBids = [];
    const validBids = [];

    bids.forEach((entry) => {
        const numericBid = Number(entry.bidPrice);
        if (numericBid < minimumBid || numericBid > ceilingPrice) {
            invalidBids.push({
                ...entry,
                resultType: 'invalid_bid'
            });
            return;
        }

        validBids.push(entry);
    });

    validBids.sort((left, right) => {
        if (Number(right.bidPrice) !== Number(left.bidPrice)) {
            return Number(right.bidPrice) - Number(left.bidPrice);
        }
        return Number(left.serverTime) - Number(right.serverTime);
    });

    const winner = validBids[0] || null;
    const outbidBids = winner
        ? validBids.slice(1).map((entry) => ({
            ...entry,
            resultType: 'outbid_in_window'
        }))
        : [];

    return {
        winner,
        invalidBids,
        outbidBids
    };
}

class BidService {
    constructor(realtimeStore, auctionService, cacheService, syncService) {
        this.realtimeStore = realtimeStore;
        this.auctionService = auctionService;
        this.cacheService = cacheService;
        this.syncService = syncService;
        this.windowTimers = new Map();
        this.broadcastTimers = new Map();
    }

    async placeBid({ auctionId, bidPrice, idempotencyKey, user }) {
        const startedAt = Date.now();
        this.cacheService.metrics.bidRequests += 1;
        this.cacheService.metrics.bidInFlight += 1;

        if (!idempotencyKey) {
            this.cacheService.metrics.bidRejected += 1;
            this.cacheService.incrementFailureCode('IDEMPOTENCY_REQUIRED');
            this.cacheService.metrics.bidInFlight = Math.max(0, this.cacheService.metrics.bidInFlight - 1);
            throw new HttpError(400, 'idempotencyKey is required', 'IDEMPOTENCY_REQUIRED');
        }

        try {
            const auction = await Auction.findByPk(auctionId);
            if (!auction) {
                throw new HttpError(404, 'auction not found', 'AUCTION_NOT_FOUND');
            }

            const bidder = await User.findByPk(user.id);
            if (!bidder) {
                throw new HttpError(401, 'user not found', 'USER_NOT_FOUND');
            }

            if (await this.realtimeStore.isIdempotent(auctionId, idempotencyKey)) {
                const state = await this.realtimeStore.getAuctionState(auction);
                this.cacheService.metrics.bidRepeated += 1;
                return {
                    type: 'accepted',
                    repeated: true,
                    auctionId: auction.id,
                    currentPrice: state.currentPrice,
                    highestBidderId: state.highestBidderId,
                    recommendedBid: Math.min(
                        Number(auction.ceilingPrice),
                        Number(state.currentPrice ?? auction.currentPrice ?? auction.startingPrice) + Number(auction.incrementAmount)
                    )
                };
            }

            if (![AUCTION_STATUS.ACTIVE, AUCTION_STATUS.EXTENDED].includes(auction.status)) {
                throw new HttpError(400, 'auction is not open for bidding', 'AUCTION_NOT_ACTIVE');
            }

            const serverTime = Date.now();
            const endTime = new Date(auction.endTime).getTime();
            if (serverTime >= endTime) {
                throw new HttpError(400, 'auction already ended', 'AUCTION_ENDED');
            }

            if (bidPrice > Number(auction.ceilingPrice)) {
                const state = await this.realtimeStore.getAuctionState(auction);
                const minimumBid = getWindowMinimumBid(auction, state);
                const error = new HttpError(400, `bid cannot exceed ceiling price ${auction.ceilingPrice}`, 'BID_OVER_CEILING');
                error.details = {
                    currentPrice: state.currentPrice ?? auction.currentPrice,
                    nextMinimumBid: minimumBid,
                    ceilingPrice: auction.ceilingPrice,
                    serverTime
                };
                throw error;
            }

            const windowId = getWindowId(serverTime);
            await this.realtimeStore.enqueueWindowBid(auctionId, windowId, {
                auctionId: Number(auctionId),
                userId: bidder.id,
                username: bidder.username,
                displayName: bidder.displayName,
                bidPrice,
                idempotencyKey,
                serverTime,
                receivedAt: new Date(serverTime).toISOString()
            }, WINDOW_TTL_SECONDS);

            await this.realtimeStore.markIdempotent(auctionId, idempotencyKey);
            this.scheduleWindowSettlement(auctionId, windowId);

            const spent = Date.now() - startedAt;
            this.cacheService.metrics.bidProcessingMsTotal += spent;
            this.cacheService.metrics.bidProcessingMsMax = Math.max(this.cacheService.metrics.bidProcessingMsMax, spent);
            this.cacheService.metrics.lastBidFinishedAt = new Date().toISOString();

            return buildPendingResponse({
                auction,
                bidPrice,
                windowId,
                serverTime
            });
        } catch (error) {
            this.cacheService.metrics.bidRejected += 1;
            this.cacheService.incrementFailureCode(error.code || error.message || 'UNKNOWN_ERROR');
            throw error;
        } finally {
            this.cacheService.metrics.bidInFlight = Math.max(0, this.cacheService.metrics.bidInFlight - 1);
        }
    }

    scheduleWindowSettlement(auctionId, windowId) {
        const key = `${auctionId}:${windowId}`;
        if (this.windowTimers.has(key)) {
            return;
        }

        const executeAt = ((windowId + 1) * WINDOW_MS) + 5;
        const delayMs = Math.max(0, executeAt - Date.now());
        const timer = setTimeout(() => {
            this.windowTimers.delete(key);
            this.processWindow(auctionId, windowId).catch((error) => {
                this.cacheService.incrementFailureCode(error.code || error.message || 'WINDOW_SETTLEMENT_FAILED');
            });
        }, delayMs);

        this.windowTimers.set(key, timer);
    }

    async processWindow(auctionId, windowId) {
        await this.realtimeStore.withAuctionLock(auctionId, async () => {
            const auction = await Auction.findByPk(auctionId);
            if (!auction) {
                await this.realtimeStore.clearWindowBids(auctionId, windowId);
                return;
            }

            if (![AUCTION_STATUS.ACTIVE, AUCTION_STATUS.EXTENDED].includes(auction.status)) {
                await this.realtimeStore.clearWindowBids(auctionId, windowId);
                return;
            }

            const bids = await this.realtimeStore.readWindowBids(auctionId, windowId);
            await this.realtimeStore.clearWindowBids(auctionId, windowId);

            if (!bids.length) {
                return;
            }

            const state = await this.realtimeStore.getAuctionState(auction);
            const minimumBid = getWindowMinimumBid(auction, state);
            const { winner, invalidBids, outbidBids } = classifyWindowBids(
                bids,
                minimumBid,
                Number(auction.ceilingPrice)
            );

            if (!winner) {
                this.queueBufferedBroadcast(auctionId, async () => {
                    const latestAuction = await this.auctionService.getAuction(auctionId);
                    this.auctionService.realtime?.broadcastWindowResults(auctionId, {
                        accepted: null,
                        invalidBids,
                        outbidBids
                    });
                    this.auctionService.realtime?.broadcastAuctionUpdate(latestAuction);
                });
                return;
            }
            const bidder = await User.findByPk(winner.userId);
            if (!bidder) {
                return;
            }

            const previousLeaderId = state.highestBidderId;
            const ranking = buildRanking(
                (state.ranking || []).map((entry) => ({
                    ...entry,
                    bidAt: entry.bidAt || winner.receivedAt
                })),
                bidder,
                Number(winner.bidPrice),
                winner.receivedAt
            );

            auction.currentPrice = Number(winner.bidPrice);
            auction.highestBidderId = bidder.id;

            const remainingSeconds = Math.ceil((new Date(auction.endTime).getTime() - winner.serverTime) / 1000);
            let wasExtended = false;
            if (remainingSeconds <= auction.extensionTriggerSeconds && Number(winner.bidPrice) < Number(auction.ceilingPrice)) {
                auction.endTime = new Date(new Date(auction.endTime).getTime() + (auction.extensionSeconds * 1000));
                auction.status = AUCTION_STATUS.EXTENDED;
                wasExtended = true;
            }

            if (Number(winner.bidPrice) === Number(auction.ceilingPrice)) {
                auction.status = AUCTION_STATUS.SOLD;
                auction.resultMessage = 'Reached ceiling price, auto sold.';
            }

            await auction.save();
            await BidRecord.create({
                auctionId: auction.id,
                userId: bidder.id,
                bidPrice: Number(winner.bidPrice),
                idempotencyKey: winner.idempotencyKey
            });

            const nextState = {
                currentPrice: Number(winner.bidPrice),
                highestBidderId: bidder.id,
                ranking,
                lastBidAt: winner.receivedAt
            };

            await this.realtimeStore.saveAuctionState(auction.id, nextState);
            this.cacheService.metrics.bidSuccess += 1;

            if (auction.status === AUCTION_STATUS.SOLD) {
                await createOrderFromAuction(auction);
                this.auctionService.clearAuctionTimers(auction.id);
            } else {
                await this.auctionService.syncSchedule(auction);
            }

            this.queueBufferedBroadcast(auction.id, async () => {
                const latestAuction = await this.auctionService.getAuction(auction.id);
                await this.auctionService.realtime?.broadcastBidOutcome({
                    type: 'accepted',
                    auction,
                    state: nextState,
                    previousLeaderId,
                    wasExtended,
                    repeated: false,
                    recommendedBid: Math.min(Number(auction.ceilingPrice), Number(winner.bidPrice) + Number(auction.incrementAmount)),
                    settledAt: Date.now(),
                    latestAuction,
                    invalidBids,
                    outbidBids
                });
            });
        });
    }

    queueBufferedBroadcast(auctionId, handler) {
        const key = String(auctionId);
        if (this.broadcastTimers.has(key)) {
            return;
        }

        const timer = setTimeout(async () => {
            this.broadcastTimers.delete(key);
            await handler();
        }, WINDOW_MS);

        this.broadcastTimers.set(key, timer);
    }

    shutdown() {
        for (const timer of this.windowTimers.values()) {
            clearTimeout(timer);
        }
        for (const timer of this.broadcastTimers.values()) {
            clearTimeout(timer);
        }
        this.windowTimers.clear();
        this.broadcastTimers.clear();
    }
}

module.exports = { BidService, WINDOW_MS, getWindowId, getWindowMinimumBid, buildRanking, classifyWindowBids };
