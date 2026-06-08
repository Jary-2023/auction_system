import { Crown } from 'lucide-react';
import { PriceText } from '@/components/common/PriceText';
import type { Lot } from '@/types/lot';

interface RankingListProps {
  lots: Lot[];
}

export function RankingList({ lots }: RankingListProps) {
  return (
    <div className="space-y-3">
      {lots.map((lot, index) => (
        <div key={lot.id} className="flex items-center gap-4 rounded-card bg-bg-card-soft p-3 surface-border">
          <div className={`grid h-9 w-9 place-items-center rounded-xl font-bold ${index < 3 ? 'bg-gold/15 text-gold' : 'bg-white/5 text-text-muted'}`}>
            {index < 3 ? <Crown className="h-4 w-4" /> : index + 1}
          </div>
          <img src={lot.image} alt={lot.title} className="h-14 w-16 rounded-xl object-cover" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium text-text-main">{lot.title}</p>
            <p className="text-xs text-text-muted">{lot.bidCount} 次出价 · {lot.watchCount} 围观</p>
          </div>
          <PriceText value={lot.currentPrice} size="sm" />
        </div>
      ))}
    </div>
  );
}
