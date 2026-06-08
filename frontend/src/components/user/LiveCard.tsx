import { Link } from 'react-router-dom';
import { AppBadge } from '@/components/common/AppBadge';
import { resolveAssetUrl } from '@/lib/asset-url';
import type { LiveRoom } from '@/types/lot';

interface LiveCardProps {
  room: LiveRoom;
}

export function LiveCard({ room }: LiveCardProps) {
  const target = room.currentAuctionId ? `/live/${room.currentAuctionId}` : '/upcoming';

  return (
    <Link to={target} className="group block overflow-hidden border border-border-soft bg-bg-main">
      <div className="relative aspect-[16/9] overflow-hidden">
        <img src={resolveAssetUrl(room.cover)} alt={room.title} className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.02]" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-black/5 to-black/20" />
        <div className="absolute left-4 right-4 top-4 flex items-start justify-between gap-3">
          <p className="max-w-[75%] line-clamp-2 text-base font-semibold text-white">{room.title}</p>
          <AppBadge status={room.status} />
        </div>
      </div>
    </Link>
  );
}
