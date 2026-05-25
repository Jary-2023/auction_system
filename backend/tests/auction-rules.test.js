const test = require('node:test');
const assert = require('node:assert/strict');
const { AUCTION_STATUS } = require('../src/constants');
const { HttpError } = require('../src/utils/httpError');
const { getWindowId, getWindowMinimumBid, buildRanking } = require('../src/services/bidService');

function validateBid({ currentPrice, startingPrice, incrementAmount, bidPrice, highestBidderId }) {
    const minimum = highestBidderId ? currentPrice + incrementAmount : startingPrice;
    return bidPrice >= minimum;
}

test('supports zero price start', () => {
    assert.equal(validateBid({
        currentPrice: 0,
        startingPrice: 0,
        incrementAmount: 10,
        bidPrice: 0,
        highestBidderId: null
    }), true);
});

test('requires increment after first bid', () => {
    assert.equal(validateBid({
        currentPrice: 100,
        startingPrice: 0,
        incrementAmount: 20,
        bidPrice: 110,
        highestBidderId: 1
    }), false);
});

test('allowed statuses include active and extended', () => {
    assert.deepEqual(
        [AUCTION_STATUS.ACTIVE, AUCTION_STATUS.EXTENDED],
        ['ACTIVE', 'EXTENDED']
    );
});

test('bid error details can include next minimum bid hint', () => {
    const error = new HttpError(400, 'bid must be at least 120', 'BID_TOO_LOW');
    error.details = {
        currentPrice: 110,
        nextMinimumBid: 120,
        serverTime: 1234567890
    };

    assert.equal(error.details.nextMinimumBid, 120);
});

test('window id groups bids into 200ms buckets', () => {
    assert.equal(getWindowId(0), 0);
    assert.equal(getWindowId(199), 0);
    assert.equal(getWindowId(200), 1);
});

test('window minimum bid uses frozen auction state', () => {
    assert.equal(getWindowMinimumBid({
        startingPrice: 50,
        currentPrice: 80,
        incrementAmount: 10
    }, {
        currentPrice: 80,
        highestBidderId: 1
    }), 90);
});

test('ranking prefers higher price and then earlier timestamp', () => {
    const ranking = buildRanking([
        {
            userId: 1,
            username: 'a',
            displayName: 'A',
            bidPrice: 100,
            bidAt: '2026-05-25T00:00:00.200Z'
        }
    ], {
        id: 2,
        username: 'b',
        displayName: 'B'
    }, 100, '2026-05-25T00:00:00.100Z');

    assert.equal(ranking[0].userId, 2);
    assert.equal(ranking[1].userId, 1);
});
