import { getMinimumBid, validateBidInput } from './bid';

describe('bid helpers', () => {
  test('allows zero-price opening bid when there is no leader', () => {
    expect(getMinimumBid({
      startingPrice: 0,
      currentPrice: 0,
      incrementAmount: 10,
      highestBidderId: null,
    })).toBe(0);
  });

  test('requires current price plus increment after first valid bid', () => {
    expect(getMinimumBid({
      startingPrice: 50,
      currentPrice: 80,
      incrementAmount: 10,
      highestBidderId: 2,
    })).toBe(90);
  });

  test('rejects bid input below known minimum bid on the client', () => {
    expect(validateBidInput({
      startingPrice: 50,
      currentPrice: 80,
      incrementAmount: 10,
      highestBidderId: 2,
    }, '85')).toEqual({
      ok: false,
      minimumBid: 90,
      message: '金额过小，当前至少需要 ¥90',
    });
  });
});
