import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PricePanel } from '@/components/user/live/PricePanel';
import type { LiveAuctionDetail } from '@/stores/useAuctionRealtimeStore';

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
    description: '测试描述',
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

describe('PricePanel', () => {
  it('renders price info and triggers bid', async () => {
    const user = userEvent.setup();
    const onBid = vi.fn();

    render(
      <PricePanel
        lot={createLot()}
        placingBid={false}
        busyAction={null}
        quickBidOptions={[1100, 1200]}
        onBid={onBid}
        onToggleReminder={vi.fn()}
        onToggleFavorite={vi.fn()}
        message=""
      />,
    );

    expect(screen.getByText('当前拍品')).toBeInTheDocument();
    expect(screen.getByText('¥ 1000')).toBeInTheDocument();

    await user.click(screen.getByText('+ ¥ 1100.00'));
    expect(onBid).toHaveBeenCalledWith(1100);
  });
});
