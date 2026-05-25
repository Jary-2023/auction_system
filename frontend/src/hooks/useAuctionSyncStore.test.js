import { renderHook, act } from '@testing-library/react';
import { useAuctionSyncStore } from './useAuctionSyncStore';

test('snapshot overwrites room state', () => {
  const { result } = renderHook(() => useAuctionSyncStore());

  act(() => {
    result.current.applySnapshot('1', {
      version: 3,
      auction: { id: 1, title: 'A', currentPrice: 100 },
      ranking: [{ userId: 1, rank: 1 }],
      countdown: { remainingMs: 1000, serverTime: Date.now() },
      myBidState: { type: 'pending' },
      serverTime: Date.now(),
    });
  });

  expect(result.current.rooms['1'].version).toBe(3);
  expect(result.current.rooms['1'].auction.currentPrice).toBe(100);
});

test('older delta version is ignored', () => {
  const { result } = renderHook(() => useAuctionSyncStore());

  act(() => {
    result.current.applySnapshot('1', {
      version: 5,
      auction: { id: 1, title: 'A', currentPrice: 100 },
      ranking: [],
      countdown: null,
      myBidState: null,
      serverTime: Date.now(),
    });
  });

  act(() => {
    result.current.applyDelta('1', 4, (prev) => ({
      ...prev,
      auction: {
        ...prev.auction,
        currentPrice: 999,
      }
    }));
  });

  expect(result.current.rooms['1'].auction.currentPrice).toBe(100);
});
