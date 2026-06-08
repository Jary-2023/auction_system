const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';

const { sequelize, User, AuctionItem, Auction, BidRecord } = require('../src/models');
const { CacheService } = require('../src/services/cacheService');
const { AuctionRealtimeStore } = require('../src/services/auctionRealtimeStore');
const { RealtimeSyncService } = require('../src/services/realtimeSyncService');
const { AuctionService } = require('../src/services/auctionService');
const { BidService } = require('../src/services/bidService');
const { AUCTION_STATUS, USER_ROLES } = require('../src/constants');

function createRealtimeStub() {
    return {
        async broadcastBidOutcome() { return null; },
        async broadcastAuctionUpdate() { return null; },
        async broadcastAuctionResult() { return null; },
        async broadcastWindowResults() { return null; },
        async broadcastStatusChanged() { return null; }
    };
}

async function buildContext() {
    await sequelize.sync({ force: true });

    const cacheService = new CacheService();
    const realtimeStore = new AuctionRealtimeStore(cacheService);
    const syncService = new RealtimeSyncService(realtimeStore, cacheService);
    const auctionService = new AuctionService(realtimeStore, syncService);
    const bidService = new BidService(realtimeStore, auctionService, cacheService, syncService);
    auctionService.setRealtime(createRealtimeStub());

    const seller = await User.create({
        username: `seller_${Date.now()}_${Math.random()}`,
        displayName: 'Seller',
        role: USER_ROLES.MERCHANT_ADMIN,
        sellerDepositPaid: true,
        sellerDepositAmount: 50000
    });

    const bidder = await User.create({
        username: `bidder_${Date.now()}_${Math.random()}`,
        displayName: 'Bidder',
        role: USER_ROLES.USER,
        bidDepositBalance: 6000
    });

    const item = await AuctionItem.create({
        sellerId: seller.id,
        name: 'Bid Test Item',
        category: 'test',
        imageUrl: '',
        imageUrls: [],
        source: '',
        era: '',
        specification: '',
        inventory: 1,
        reviewStatus: 'draft',
        description: 'test item'
    });

    const auction = await Auction.create({
        liveRoomId: `room-${Date.now()}`,
        liveRoomTitle: 'Bid Test Room',
        autoStartNextLotEnabled: false,
        autoStartNextLotDelaySeconds: 5,
        lotOrder: 1,
        itemId: item.id,
        sellerId: seller.id,
        title: 'Bid Test Auction',
        startingPrice: 100,
        incrementAmount: 10,
        ceilingPrice: 200,
        startTime: new Date(Date.now() - 5000),
        endTime: new Date(Date.now() + 60000),
        extensionSeconds: 10,
        extensionTriggerSeconds: 20,
        status: AUCTION_STATUS.ACTIVE,
        currentPrice: 100
    });

    await realtimeStore.saveAuctionState(auction.id, {
        currentPrice: 100,
        highestBidderId: null,
        ranking: []
    });

    return { cacheService, realtimeStore, syncService, auctionService, bidService, bidder, auction };
}

async function settleWindow(context, result) {
    assert.equal(result.type, 'pending');
    await context.bidService.processWindow(result.auctionId, result.windowId);
}

test.after(async () => {
    await sequelize.close();
});

test('bid workflow: successful bid updates current price and ranking', { concurrency: false }, async () => {
    const context = await buildContext();

    const result = await context.bidService.placeBid({
        auctionId: context.auction.id,
        bidPrice: 100,
        idempotencyKey: `success_${Date.now()}`,
        user: { id: context.bidder.id }
    });

    await settleWindow(context, result);

    const auction = await Auction.findByPk(context.auction.id);
    const bids = await BidRecord.findAll({ where: { auctionId: context.auction.id } });
    const state = await context.realtimeStore.getAuctionState(auction);

    assert.equal(Number(auction.currentPrice), 100);
    assert.equal(auction.highestBidderId, context.bidder.id);
    assert.equal(bids.length, 1);
    assert.equal(state.ranking[0].userId, context.bidder.id);

    context.bidService.shutdown();
    context.auctionService.shutdown();
    await context.cacheService.disconnect();
});

test('bid workflow: rejects bidder with insufficient deposit', { concurrency: false }, async () => {
    const context = await buildContext();
    await User.update({ bidDepositBalance: 1 }, { where: { id: context.bidder.id } });

    await assert.rejects(
        context.bidService.placeBid({
            auctionId: context.auction.id,
            bidPrice: 100,
            idempotencyKey: `deposit_${Date.now()}`,
            user: { id: context.bidder.id }
        }),
        (error) => {
            assert.equal(error.code, 'BID_DEPOSIT_AVAILABLE_INSUFFICIENT');
            return true;
        }
    );

    context.bidService.shutdown();
    context.auctionService.shutdown();
    await context.cacheService.disconnect();
});

test('bid workflow: rejects non-active auction status', { concurrency: false }, async () => {
    const context = await buildContext();
    await context.auction.update({ status: AUCTION_STATUS.SCHEDULED });

    await assert.rejects(
        context.bidService.placeBid({
            auctionId: context.auction.id,
            bidPrice: 100,
            idempotencyKey: `status_${Date.now()}`,
            user: { id: context.bidder.id }
        }),
        (error) => {
            assert.equal(error.code, 'AUCTION_NOT_ACTIVE');
            return true;
        }
    );

    context.bidService.shutdown();
    context.auctionService.shutdown();
    await context.cacheService.disconnect();
});

test('bid workflow: rejects bid over ceiling price', { concurrency: false }, async () => {
    const context = await buildContext();

    await assert.rejects(
        context.bidService.placeBid({
            auctionId: context.auction.id,
            bidPrice: 201,
            idempotencyKey: `ceiling_${Date.now()}`,
            user: { id: context.bidder.id }
        }),
        (error) => {
            assert.equal(error.code, 'BID_OVER_CEILING');
            assert.equal(error.details.ceilingPrice, 200);
            return true;
        }
    );

    context.bidService.shutdown();
    context.auctionService.shutdown();
    await context.cacheService.disconnect();
});

test('bid workflow: successful bid within configured extension window extends auction end time', { concurrency: false }, async () => {
    const context = await buildContext();
    const originalEndTime = new Date(Date.now() + 15_000);

    await context.auction.update({
        endTime: originalEndTime,
        extensionSeconds: 10,
        extensionTriggerSeconds: 20,
        status: AUCTION_STATUS.ACTIVE
    });

    const result = await context.bidService.placeBid({
        auctionId: context.auction.id,
        bidPrice: 100,
        idempotencyKey: `extend_${Date.now()}`,
        user: { id: context.bidder.id }
    });

    await settleWindow(context, result);

    const updatedAuction = await Auction.findByPk(context.auction.id);
    assert.ok(updatedAuction);
    assert.equal(updatedAuction.status, AUCTION_STATUS.EXTENDED);
    assert.equal(
        new Date(updatedAuction.endTime).getTime(),
        originalEndTime.getTime() + 10_000
    );

    context.bidService.shutdown();
    context.auctionService.shutdown();
    await context.cacheService.disconnect();
});
