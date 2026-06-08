import { Eye, Gavel, Heart } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppBadge } from '@/components/common/AppBadge';
import { Countdown } from '@/components/common/Countdown';
import { PriceText } from '@/components/common/PriceText';
import { resolveAssetUrl } from '@/lib/asset-url';
import type { Lot } from '@/types/lot';

interface LotCardProps {
  lot: Lot;
}

function getCountdownSeconds(endTime?: string) {
  if (!endTime) {
    return 0;
  }

  const parsed = new Date(endTime);
  if (Number.isNaN(parsed.getTime())) {
    return 0;
  }

  return Math.max(0, Math.floor((parsed.getTime() - Date.now()) / 1000));
}

export function LotCard({ lot }: LotCardProps) {
  const countdownSeconds = getCountdownSeconds(lot.endTime);

  return (
    <Link to={`/live/${lot.id}`} className="group block border border-border-soft bg-bg-main">
      <div className="relative aspect-square overflow-hidden border-b border-border-soft bg-bg-card-soft">
        <img src={resolveAssetUrl(lot.image)} alt={lot.title} className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.02]" />
        <div className="absolute left-2.5 top-2.5">
          <AppBadge status={lot.status} />
        </div>
        <button
          className={`absolute right-2.5 top-2.5 grid h-8 w-8 place-items-center bg-black/45 ${
            lot.isFavorite ? 'text-primary' : 'text-white'
          }`}
          type="button"
        >
          <Heart className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="divide-y divide-border-soft">
        <div className="px-3 py-3">
          <div className="mb-1.5 flex items-center justify-between gap-2 text-[10px] text-text-muted">
            <span>{lot.lotNo}</span>
            <span>{lot.category}</span>
          </div>
          <h3 className="line-clamp-2 min-h-[40px] text-sm font-semibold leading-5 text-text-main">{lot.title}</h3>
        </div>

        <div className="flex items-end justify-between gap-2 px-3 py-3">
          <div className="min-w-0">
            <p className="text-[10px] text-text-muted">当前价</p>
            <PriceText value={lot.currentPrice} />
          </div>
          <Countdown seconds={countdownSeconds} compact />
        </div>

        <div className="flex items-center justify-between px-3 py-2.5 text-[10px] text-text-muted">
          <span className="inline-flex items-center gap-1">
            <Gavel className="h-3.5 w-3.5" />
            {lot.bidCount} 次出价
          </span>
          <span className="inline-flex items-center gap-1">
            <Eye className="h-3.5 w-3.5" />
            {lot.watchCount} 围观
          </span>
        </div>
      </div>
    </Link>
  );
}
