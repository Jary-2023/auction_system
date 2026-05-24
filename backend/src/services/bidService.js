const { BidRecord, Auction, User } = require('../models');
const { AUCTION_STATUS } = require('../constants');
const { HttpError } = require('../utils/httpError');
const { createOrderFromAuction } = require('./orderService');

function buildRanking(ranking, bidder, bidPrice) {
    const next = ranking.filter((entry) => entry.userId !== bidder.id);
    next.push({
        userId: bidder.id,
        username: bidder.username,
        displayName: bidder.displayName,
        bidPrice
    });
    next.sort((left, right) => right.bidPrice - left.bidPrice);
    return next.slice(0, 10).map((entry, index) => ({
        ...entry,
        rank: index + 1
    }));
}

class BidService {
    constructor(realtimeStore, auctionService, cacheService) {
        this.realtimeStore = realtimeStore;
        this.auctionService = auctionService;
        this.cacheService = cacheService;
    }

    async placeBid({ auctionId, bidPrice, idempotencyKey, user }) {
        if (!idempotencyKey) {
            throw new HttpError(400, 'idempotencyKey is required', 'IDEMPOTENCY_REQUIRED');
        }

        const auction = await Auction.findByPk(auctionId);
        if (!auction) {
            throw new HttpError(404, 'auction not found', 'AUCTION_NOT_FOUND');
        }

        const bidder = await User.findByPk(user.id);
        if (!bidder) {
            throw new HttpError(401, 'user not found', 'USER_NOT_FOUND');
        }

        return this.realtimeStore.withAuctionLock(auctionId, async () => {
            if (await this.realtimeStore.isIdempotent(auctionId, idempotencyKey)) {
                const state = await this.realtimeStore.getAuctionState(auction);
                return {
                    auction,
                    state,
                    repeated: true
                };
            }

            if (![AUCTION_STATUS.ACTIVE, AUCTION_STATUS.EXTENDED].includes(auction.status)) {
                throw new HttpError(400, 'auction is not open for bidding', 'AUCTION_NOT_ACTIVE');
            }

            const now = Date.now();
            const endTime = new Date(auction.endTime).getTime();
            if (now >= endTime) {
                throw new HttpError(400, 'auction already ended', 'AUCTION_ENDED');
            }

            const state = await this.realtimeStore.getAuctionState(auction);
            const currentPrice = state.currentPrice ?? auction.currentPrice ?? auction.startingPrice;
            const minimumPrice = currentPrice === auction.startingPrice && !state.highestBidderId
                ? auction.startingPrice
                : currentPrice + auction.incrementAmount;

            if (bidPrice < minimumPrice) {
                throw new HttpError(400, `bid must be at least ${minimumPrice}`, 'BID_TOO_LOW');
            }
            if (bidPrice > auction.ceilingPrice) {
                throw new HttpError(400, `bid cannot exceed ceiling price ${auction.ceilingPrice}`, 'BID_OVER_CEILING');
            }

            const previousLeaderId = state.highestBidderId;
            const ranking = buildRanking(state.ranking || [], bidder, bidPrice);

            auction.currentPrice = bidPrice;
            auction.highestBidderId = bidder.id;

            const remainingSeconds = Math.ceil((endTime - now) / 1000);
            let wasExtended = false;
            if (remainingSeconds <= auction.extensionTriggerSeconds && bidPrice < auction.ceilingPrice) {
                auction.endTime = new Date(endTime + (auction.extensionSeconds * 1000));
                auction.status = AUCTION_STATUS.EXTENDED;
                wasExtended = true;
            }

            if (bidPrice === auction.ceilingPrice) {
                auction.status = AUCTION_STATUS.SOLD;
                auction.resultMessage = '达到封顶价，自动成交';
            }

            await auction.save();
            await BidRecord.create({
                auctionId: auction.id,
                userId: bidder.id,
                bidPrice,
                idempotencyKey
            });
            await this.realtimeStore.markIdempotent(auction.id, idempotencyKey);

            const nextState = {
                currentPrice: bidPrice,
                highestBidderId: bidder.id,
                ranking
            };
            await this.realtimeStore.saveAuctionState(auction.id, nextState);
            this.cacheService.metrics.bidSuccess += 1;

            if (auction.status === AUCTION_STATUS.SOLD) {
                await createOrderFromAuction(auction);
                this.auctionService.clearTimer(auction.id);
            } else {
                await this.auctionService.syncSchedule(auction);
            }

            return {
                auction,
                state: nextState,
                previousLeaderId,
                wasExtended,
                repeated: false
            };
        });
    }
}

module.exports = { BidService };
