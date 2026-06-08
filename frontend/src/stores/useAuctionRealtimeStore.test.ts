import { beforeEach, describe, expect, it } from 'vitest';
import { useAuctionRealtimeStore, type LiveAuctionDetail } from '@/stores/useAuctionRealtimeStore';
import type { AuctionComment } from '@/types/interaction';

function createLot(): LiveAuctionDetail {
  return {
    id: '1',
    lotNo: 'LOT-1',
    title: '测试拍品',
    category: '测试',
    image: '/test.png',
    currentPrice: '1000',
    startPrice: '500',
    status: 'bidding',
    bidCount: '2',
    watchCount: '5',
    startTime: new Date().toISOString(),
    sellerName: 'seller',
    incrementAmount: '100',
    description: 'desc',
    images: [],
    likes: 2,
    onlineCount: 8,
    countdownSeconds: 99,
    highestBidderId: 1,
    favoriteCount: 1,
    reminderEnabled: false,
    bidHistory: [],
    isFavorite: false,
  };
}

function createComment(id: string): AuctionComment {
  return {
    id,
    content: `comment-${id}`,
    createdAt: new Date().toISOString(),
    user: { id, name: `user-${id}` },
  };
}

describe('useAuctionRealtimeStore', () => {
  beforeEach(() => {
    useAuctionRealtimeStore.getState().reset();
  });

  it('sets lot and patches lot', () => {
    useAuctionRealtimeStore.getState().setLot(createLot());
    useAuctionRealtimeStore.getState().patchLot((current) => ({
      ...current,
      currentPrice: '1200',
      likes: current.likes + 1,
    }));

    const state = useAuctionRealtimeStore.getState();
    expect(state.lot?.currentPrice).toBe('1200');
    expect(state.lot?.likes).toBe(3);
  });

  it('prepends comments with limit', () => {
    useAuctionRealtimeStore.getState().setComments([createComment('1')]);
    useAuctionRealtimeStore.getState().prependComment(createComment('2'), 2);
    useAuctionRealtimeStore.getState().prependComment(createComment('3'), 2);

    const state = useAuctionRealtimeStore.getState();
    expect(state.comments.map((item) => item.id)).toEqual(['3', '2']);
  });

  it('resets state', () => {
    useAuctionRealtimeStore.getState().setLot(createLot());
    useAuctionRealtimeStore.getState().setMessage('ok');
    useAuctionRealtimeStore.getState().reset();

    const state = useAuctionRealtimeStore.getState();
    expect(state.lot).toBeNull();
    expect(state.comments).toEqual([]);
    expect(state.message).toBe('');
  });
});
