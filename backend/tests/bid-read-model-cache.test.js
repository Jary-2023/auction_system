const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';

const { CacheService } = require('../src/services/cacheService');
const { AuctionService } = require('../src/services/auctionService');
const { RealtimeSyncService } = require('../src/services/realtimeSyncService');
const { AuctionRealtimeStore, recommendedBidsKey } = require('../src/services/auctionRealtimeStore');
const { getBidDepositSnapshot, saveBidDepositSnapshot } = require('../src/services/bidDepositHoldService');

test('auction bid read model is cached through managed cache path', async () => {
    const cacheService = new CacheService();
    const realtimeStore = new AuctionRealtimeStore(cacheService);
    const syncService = new RealtimeSyncService(realtimeStore, cacheService);
    const auctionService = new AuctionService(realtimeStore, syncService, cacheService);

    let loads = 0;
    auctionService.buildAuctionBidReadModel = (auction) => auction;
    auctionService.findAuctionById = async () => null;

    const originalFindByPk = require('../src/models').Auction.findByPk;
    require('../src/models').Auction.findByPk = async () => {
        loads += 1;
        return {
            id: 9,
            status: 'ACTIVE',
            currentPrice: 100,
            startingPrice: 90,
            incrementAmount: 10,
            ceilingPrice: 200,
            highestBidderId: 3,
            endTime: new Date(Date.now() + 1000).toISOString(),
            extensionSeconds: 10,
            extensionTriggerSeconds: 20,
            liveRoomId: 'room-1'
        };
    };

    try {
        const first = await auctionService.getAuctionBidReadModel(9);
        const second = await auctionService.getAuctionBidReadModel(9);
        assert.equal(first.id, 9);
        assert.equal(second.id, 9);
        assert.equal(loads, 1);
    } finally {
        require('../src/models').Auction.findByPk = originalFindByPk;
    }
});

test('recommended bids save overwrites stale cached value with latest ladder', async () => {
    const cacheService = new CacheService();
    const realtimeStore = new AuctionRealtimeStore(cacheService);
    const auction = {
        id: 11,
        currentPrice: 100,
        startingPrice: 100,
        ceilingPrice: 110
    };

    await cacheService.setJson(recommendedBidsKey(auction.id), [101], 30, {
        preferPrimary: true,
        useLocalCache: true
    });

    const saved = await realtimeStore.saveRecommendedBids({
        ...auction,
        currentPrice: 105
    }, null);

    assert.deepEqual(saved, [106, 107, 108, 110]);
});

test('bid deposit snapshot can be written and read from cache', async () => {
    const cacheService = new CacheService();
    await saveBidDepositSnapshot(cacheService, {
        id: 7,
        bidDepositBalance: 5200,
        bidDepositFrozenAmount: 80
    });

    const snapshot = await getBidDepositSnapshot(cacheService, 7);
    assert.equal(snapshot.userId, 7);
    assert.equal(snapshot.bidDepositBalance, 5200);
    assert.equal(snapshot.bidDepositFrozenAmount, 80);
});
