import { memo } from 'react';
import { PriceText } from '@/components/common/PriceText';
import type { LiveAuctionDetail } from '@/stores/useAuctionRealtimeStore';

interface BidHistoryPanelProps {
  bidHistory: LiveAuctionDetail['bidHistory'];
}

function formatTime(value: string) {
  return new Date(value).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export const BidHistoryPanel = memo(function BidHistoryPanel({ bidHistory }: BidHistoryPanelProps) {
  const rows = [...bidHistory]
    .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())
    .slice(0, 5);

  if (!rows.length) {
    return <div className="rounded-2xl bg-black/10 px-3 py-2 text-xs text-white/65">No bids yet.</div>;
  }

  return (
    <div className="space-y-1.5">
      {rows.map((item, index) => (
        <div key={item.id} className="grid grid-cols-[18px_1fr_auto_auto] items-center gap-2 rounded-2xl bg-black/10 px-3 py-2 text-xs text-white">
          <span className="text-[10px] text-white/50">{index + 1}</span>
          <span className="truncate text-white/75">{item.user?.name || 'Bidder'}</span>
          <span className="text-[10px] text-white/45">{formatTime(item.createdAt)}</span>
          <PriceText value={item.bidPrice} size="sm" />
        </div>
      ))}
    </div>
  );
});
