import { CalendarClock, Radio } from 'lucide-react';
import { AppButton } from '@/components/common/AppButton';
import { AppBadge } from '@/components/common/AppBadge';
import { resolveAssetUrl } from '@/lib/asset-url';
import type { Lot } from '@/types/lot';

interface UpcomingCardProps {
  lot: Lot;
}

function getPrimaryActionLabel(status: Lot['status']) {
  if (status === 'live' || status === 'bidding') {
    return '进入直播';
  }
  return '开拍提醒';
}

export function UpcomingCard({ lot }: UpcomingCardProps) {
  const isLiveNow = lot.status === 'live' || lot.status === 'bidding';

  return (
    <div className="border border-border-soft bg-bg-main">
      <div className="grid gap-0 md:grid-cols-[220px_minmax(0,1fr)]">
        <div className="border-b border-border-soft md:border-b-0 md:border-r">
          <img src={resolveAssetUrl(lot.image)} alt={lot.title} className="h-full min-h-[180px] w-full object-cover" />
        </div>

        <div className="divide-y divide-border-soft">
          <div className="px-4 py-4">
            <div className="flex items-center gap-2">
              <AppBadge status={lot.status} />
              <span className="text-[11px] text-text-muted">{lot.lotNo}</span>
            </div>
            <h3 className="mt-2 text-base font-semibold text-text-main">{lot.title}</h3>
          </div>

          <div className="px-4 py-3 text-sm text-text-muted">
            <p className="inline-flex items-center gap-2">
              {isLiveNow ? <Radio className="h-4 w-4 text-primary" /> : <CalendarClock className="h-4 w-4" />}
              {isLiveNow ? '当前正在开拍' : lot.startTime}
            </p>
          </div>

          <div className="px-4 py-3">
            <AppButton variant={isLiveNow ? 'primary' : 'outline'} className="h-10 rounded-none px-4">
              {getPrimaryActionLabel(lot.status)}
            </AppButton>
          </div>
        </div>
      </div>
    </div>
  );
}
