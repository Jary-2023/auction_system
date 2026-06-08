import { useEffect, useMemo, useRef, useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { SectionHeader } from '@/components/common/SectionHeader';
import { HeroBanner } from '@/components/user/HeroBanner';
import { LiveCard } from '@/components/user/LiveCard';
import { LotCard } from '@/components/user/LotCard';
import { useRealtimeLots } from '@/hooks/useRealtimeLots';
import { connectSocket, getSocket } from '@/lib/socket';
import { lotService } from '@/services/lotService';
import type { LiveRoom } from '@/types/lot';

const AUTOPLAY_INTERVAL_MS = 5000;

function getRoomPriority(room: LiveRoom) {
  if (room.status === 'live') return 0;
  if (room.status === 'bidding') return 1;
  if (room.status === 'upcoming') return 2;
  return 3;
}

function normalizeRoomStatus(room: LiveRoom, activeLotIds: Set<string>) {
  if (room.currentAuctionId && activeLotIds.has(String(room.currentAuctionId))) {
    return 'live';
  }
  if (room.status === 'live' || room.status === 'bidding' || room.status === 'upcoming') {
    return room.status;
  }
  return room.currentAuctionId ? 'upcoming' : room.status;
}

export function HomePage() {
  const [liveRooms, setLiveRooms] = useState<LiveRoom[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const carouselRef = useRef<HTMLDivElement | null>(null);
  const autoplayRef = useRef<number | null>(null);
  const { lots } = useRealtimeLots();

  useEffect(() => {
    let cancelled = false;

    async function loadLiveRooms() {
      const rooms = await lotService.listLiveRooms();
      if (!cancelled) {
        setLiveRooms(rooms.data);
      }
    }

    void loadLiveRooms();
    const timer = window.setInterval(() => {
      void loadLiveRooms();
    }, 10000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const auctionIds = liveRooms.map((room) => String(room.currentAuctionId || '')).filter(Boolean);
    if (!auctionIds.length) {
      return;
    }

    const socket = connectSocket();
    auctionIds.forEach((auctionId) => {
      socket.emit('auction:join', { auctionId });
    });

    const handleRealtimeUpdate = async () => {
      const rooms = await lotService.listLiveRooms();
      setLiveRooms(rooms.data);
    };

    socket.on('auction:price_changed', handleRealtimeUpdate);
    socket.on('auction:status_changed', handleRealtimeUpdate);
    socket.on('auction:result', handleRealtimeUpdate);
    socket.on('auction:bid_settled', handleRealtimeUpdate);

    return () => {
      const client = getSocket();
      client.off('auction:price_changed', handleRealtimeUpdate);
      client.off('auction:status_changed', handleRealtimeUpdate);
      client.off('auction:result', handleRealtimeUpdate);
      client.off('auction:bid_settled', handleRealtimeUpdate);
    };
  }, [liveRooms]);

  const activeLotIds = useMemo(
    () => new Set(lots.filter((lot) => lot.status === 'live' || lot.status === 'bidding').map((lot) => String(lot.id))),
    [lots],
  );

  const showcasedRooms = useMemo(() => {
    const sortedRooms = [...liveRooms]
      .map((room) => ({
        ...room,
        status: normalizeRoomStatus(room, activeLotIds),
      }))
      .sort((left, right) => {
        const priorityDiff = getRoomPriority(left) - getRoomPriority(right);
        if (priorityDiff !== 0) {
          return priorityDiff;
        }

        const viewerDiff = Number(right.viewers || 0) - Number(left.viewers || 0);
        if (viewerDiff !== 0) {
          return viewerDiff;
        }

        return Number(right.likes || 0) - Number(left.likes || 0);
      });

    const liveOnlyRooms = sortedRooms.filter((room) => room.status === 'live');
    return (liveOnlyRooms.length ? liveOnlyRooms : sortedRooms).slice(0, 5);
  }, [activeLotIds, liveRooms]);

  const featuredLotId = useMemo(() => {
    const activeHotLot = lots.find((lot) => lot.status === 'live' || lot.status === 'bidding');
    return activeHotLot?.id || showcasedRooms.find((room) => room.currentAuctionId)?.currentAuctionId;
  }, [lots, showcasedRooms]);

  const hotLots = useMemo(() => lots.filter((lot) => lot.status === 'live' || lot.status === 'bidding').slice(0, 6), [lots]);

  useEffect(() => {
    setActiveIndex((current) => {
      if (!showcasedRooms.length) {
        return 0;
      }
      return Math.min(current, showcasedRooms.length - 1);
    });
  }, [showcasedRooms]);

  function scrollToIndex(index: number, behavior: ScrollBehavior = 'smooth') {
    const container = carouselRef.current;
    if (!container) {
      return;
    }

    const child = container.children[index] as HTMLElement | undefined;
    if (!child) {
      return;
    }

    child.scrollIntoView({ behavior, inline: 'center', block: 'nearest' });
    setActiveIndex(index);
  }

  useEffect(() => {
    if (showcasedRooms.length <= 1) {
      return undefined;
    }

    autoplayRef.current = window.setInterval(() => {
      setActiveIndex((current) => {
        const nextIndex = (current + 1) % showcasedRooms.length;
        scrollToIndex(nextIndex);
        return nextIndex;
      });
    }, AUTOPLAY_INTERVAL_MS);

    return () => {
      if (autoplayRef.current) {
        window.clearInterval(autoplayRef.current);
      }
    };
  }, [showcasedRooms]);

  function restartAutoplay() {
    if (autoplayRef.current) {
      window.clearInterval(autoplayRef.current);
      autoplayRef.current = null;
    }
  }

  function handleCarouselScroll() {
    const container = carouselRef.current;
    if (!container) {
      return;
    }

    const width = container.clientWidth || 1;
    const index = Math.round(container.scrollLeft / width);
    setActiveIndex(Math.max(0, Math.min(index, showcasedRooms.length - 1)));
  }

  return (
    <div className="space-y-5">
      <HeroBanner featuredLotId={featuredLotId} liveRoomCount={liveRooms.length} lotCount={lots.length} />

      <section className="space-y-3">
        <SectionHeader eyebrow="Live Rooms" title="热门直播专场" description="点击封面直接进入直播间，可左右滑动或点击右下角圆点切换。" />
        {showcasedRooms.length ? (
          <div className="relative">
            <div
              ref={carouselRef}
              onScroll={handleCarouselScroll}
              onPointerDown={restartAutoplay}
              className="flex snap-x snap-mandatory overflow-x-auto scroll-smooth"
              style={{ scrollbarWidth: 'none' }}
            >
              {showcasedRooms.map((room) => (
                <div key={room.id} className="w-full shrink-0 snap-center">
                  <LiveCard room={room} />
                </div>
              ))}
            </div>

            {showcasedRooms.length > 1 ? (
              <div className="pointer-events-none absolute bottom-4 right-4 z-10 rounded-full bg-black/40 px-3 py-2 backdrop-blur-sm">
                <div className="pointer-events-auto flex items-center gap-2">
                  {showcasedRooms.map((room, index) => (
                    <button
                      key={room.id}
                      type="button"
                      onClick={() => {
                        restartAutoplay();
                        scrollToIndex(index);
                      }}
                      aria-label={`切换到第 ${index + 1} 个热门直播间`}
                      className={`h-2.5 rounded-full transition-all ${
                        index === activeIndex ? 'w-6 bg-white' : 'w-2.5 bg-white/60'
                      }`}
                    />
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <EmptyState title="暂无直播专场" description="当前没有可展示的开播直播间。" />
        )}
      </section>

      <section>
        <SectionHeader title="正在热拍" description="只显示当前直播中或竞拍中的拍品，不再混入已结束内容。" />
        {hotLots.length ? (
          <div className="grid grid-cols-2 gap-3">
            {hotLots.map((lot) => (
              <LotCard key={lot.id} lot={lot} />
            ))}
          </div>
        ) : (
          <EmptyState title="暂无热拍拍品" description="当前没有处于直播中或竞拍中的拍品。" />
        )}
      </section>
    </div>
  );
}
