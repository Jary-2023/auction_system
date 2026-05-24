const test = require('node:test');
const assert = require('node:assert/strict');
const { AUCTION_STATUS } = require('../src/constants');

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
