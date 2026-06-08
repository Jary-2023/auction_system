import { memo } from 'react';
import { Bell, Heart, Send, Share2, X } from 'lucide-react';
import { AppBadge } from '@/components/common/AppBadge';
import { AppButton } from '@/components/common/AppButton';
import { PriceText } from '@/components/common/PriceText';
import type { LiveAuctionDetail } from '@/stores/useAuctionRealtimeStore';

function getStatusLabel(status: string) {
  if (status === 'bidding' || status === 'live') return '直播中';
  if (status === 'upcoming') return '即将开拍';
  if (status === 'sold') return '已成交';
  return '已结束';
}

function formatWholePrice(value: string | number | undefined) {
  const normalized = Number(value || 0);
  return Number.isFinite(normalized) ? `¥${Math.trunc(normalized)}` : `¥${value}`;
}

interface PricePanelProps {
  lot: LiveAuctionDetail;
  placingBid: boolean;
  busyAction: 'favorite' | 'reminder' | 'like' | null;
  quickBidOptions: number[];
  onBid: (price: number) => void;
  onToggleReminder: () => void;
  onToggleFavorite: () => void;
  message: string;
  onClose?: () => void;
}

export const PricePanel = memo(function PricePanel({
  lot,
  placingBid,
  busyAction,
  quickBidOptions,
  onBid,
  onToggleReminder,
  onToggleFavorite,
  message,
  onClose,
}: PricePanelProps) {
  const currentPrice = Number(lot.currentPrice || 0);
  const increment = Math.max(Number(lot.incrementAmount || 0), 1);

  return (
    <div className="space-y-3 rounded-[24px] bg-black/18 p-3 text-white backdrop-blur-md">
      <div className="flex items-center justify-between gap-3">
        <AppBadge status={lot.status}>{getStatusLabel(lot.status)}</AppBadge>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-white/60">{lot.lotNo}</span>
          {onClose ? (
            <button type="button" className="grid h-8 w-8 place-items-center rounded-full bg-black/20 text-white" onClick={onClose}>
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 text-[11px] text-white/75">
        <div className="rounded-2xl bg-black/12 p-3">
          <p className="text-white/45">当前价格</p>
          <div className="mt-1">
            <PriceText value={lot.currentPrice} size="lg" />
          </div>
        </div>
        <div className="rounded-2xl bg-black/12 p-3">
          <p className="text-white/45">剩余秒数</p>
          <p className="mt-1 text-lg font-semibold text-white">{Math.max(0, Math.floor(lot.countdownSeconds || 0))}s</p>
        </div>
        <div className="rounded-2xl bg-black/12 p-3">
          <p className="text-white/45">起拍价</p>
          <p className="mt-1 text-lg font-semibold text-white">{formatWholePrice(lot.startPrice)}</p>
        </div>
        <div className="rounded-2xl bg-black/12 p-3">
          <p className="text-white/45">加价幅度</p>
          <p className="mt-1 text-lg font-semibold text-white">{formatWholePrice(lot.incrementAmount)}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {quickBidOptions.map((price) => (
          <AppButton key={price} variant="outline" className="h-10 rounded-2xl border-white/15 bg-transparent text-[11px] text-white" onClick={() => onBid(price)} disabled={placingBid}>
            + {formatWholePrice(price)}
          </AppButton>
        ))}
      </div>

      <AppButton className="h-11 w-full rounded-2xl text-sm" onClick={() => onBid(Number((currentPrice + increment).toFixed(2)))} disabled={placingBid}>
        <Send className="h-5 w-5" />
        {placingBid ? '出价中...' : '立即出价'}
      </AppButton>

      <div className="grid grid-cols-3 gap-2">
        <AppButton variant="secondary" className="h-10 rounded-2xl text-[11px]" onClick={onToggleReminder} disabled={busyAction === 'reminder'}>
          <Bell className="h-4 w-4" />
          {lot.reminderEnabled ? '已提醒' : '提醒'}
        </AppButton>
        <AppButton variant="secondary" className="h-10 rounded-2xl text-[11px]" onClick={onToggleFavorite} disabled={busyAction === 'favorite'}>
          <Heart className="h-4 w-4" />
          {lot.isFavorite ? '已收藏' : '收藏'}
        </AppButton>
        <AppButton variant="secondary" className="h-10 rounded-2xl text-[11px]">
          <Share2 className="h-4 w-4" />
          分享
        </AppButton>
      </div>

      <p className="text-[11px] leading-4 text-text-muted">出价即表示您已阅读并同意拍卖规则。</p>
      {message ? <p className="text-xs text-primary">{message}</p> : null}
    </div>
  );
});
