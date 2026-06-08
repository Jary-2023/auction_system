import { useEffect, useMemo, useState } from 'react';
import { Bell, ChevronDown, LogOut, MessageSquareMore } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useSessionContext } from '@/components/auth/SessionProvider';
import { connectSocket, getSocket } from '@/lib/socket';
import { lotService } from '@/services/lotService';
import { notificationService } from '@/services/notificationService';
import type { MerchantLiveRoom } from '@/types/merchant';

function IconBadge(props: { count: number; children: React.ReactNode }) {
  return (
    <button
      type="button"
      className="relative grid h-10 w-10 place-items-center rounded-full border border-white/[0.08] bg-[#121a27] text-text-sub transition hover:border-primary/30 hover:text-text-main"
    >
      {props.children}
      {props.count > 0 ? (
        <span className="absolute right-0 top-0 grid min-h-4.5 min-w-4.5 place-items-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-none text-white shadow-[0_8px_18px_rgba(255,45,85,0.3)]">
          {props.count}
        </span>
      ) : null}
    </button>
  );
}

export function TopBar() {
  const navigate = useNavigate();
  const { session, signOut } = useSessionContext();
  const merchantName = session?.account.merchantProfile?.storeName || session?.account.displayName || '店铺名称';
  const merchantAvatar = session?.account.merchantProfile?.avatarUrl || session?.account.avatarUrl || 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=80&q=80';

  const [rooms, setRooms] = useState<MerchantLiveRoom[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [statusError, setStatusError] = useState('');

  useEffect(() => {
    let active = true;

    async function loadTopBarData() {
      try {
        const [roomsResult, notificationsResult] = await Promise.all([
          lotService.listMerchantLiveRooms(),
          notificationService.listNotifications(),
        ]);

        if (!active) return;

        setRooms(roomsResult.data);
        setUnreadCount(notificationsResult.data.filter((item) => !item.isRead).length);
        setStatusError('');
      } catch (error) {
        if (!active) return;
        setStatusError(error instanceof Error ? error.message : '顶部状态加载失败');
      }
    }

    void loadTopBarData();
    const timer = window.setInterval(() => void loadTopBarData(), 30000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const auctionIds = rooms.flatMap((room) => (room.auctions || []).map((auction) => String(auction.id)));
    if (!auctionIds.length) {
      return;
    }

    const socket = connectSocket();
    auctionIds.forEach((auctionId) => {
      socket.emit('auction:join', { auctionId });
    });

    const handleRealtimeUpdate = async () => {
      try {
        const result = await lotService.listMerchantLiveRooms();
        setRooms(result.data);
      } catch (error) {
        setStatusError(error instanceof Error ? error.message : '顶部状态加载失败');
      }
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
  }, [rooms]);

  const liveSummary = useMemo(() => {
    const liveRooms = rooms.filter((room) => String(room.realtime?.status || room.status).toUpperCase() === 'LIVE');
    if (liveRooms.length > 0) {
      return {
        tone: 'bg-[linear-gradient(90deg,rgba(113,25,54,0.95),rgba(86,17,39,0.92))]',
        dot: 'bg-primary shadow-[0_0_12px_rgba(255,45,85,0.9)]',
        text: `直播状态：直播中 ${liveRooms.length} 场`,
      };
    }

    const upcomingRooms = rooms.filter((room) => String(room.realtime?.status || room.status).toUpperCase() === 'UPCOMING');
    if (upcomingRooms.length > 0) {
      return {
        tone: 'bg-[linear-gradient(90deg,rgba(29,78,216,0.9),rgba(30,64,175,0.88))]',
        dot: 'bg-blue-300 shadow-[0_0_12px_rgba(147,197,253,0.85)]',
        text: `直播状态：待开播 ${upcomingRooms.length} 场`,
      };
    }

    return {
      tone: 'bg-[linear-gradient(90deg,rgba(51,65,85,0.92),rgba(30,41,59,0.9))]',
      dot: 'bg-slate-300 shadow-[0_0_12px_rgba(203,213,225,0.75)]',
      text: statusError ? `直播状态：${statusError}` : '直播状态：暂无直播间',
    };
  }, [rooms, statusError]);

  function handleLogout() {
    signOut();
    navigate('/login', { replace: true });
  }

  function handleOpenNotifications() {
    navigate('/notifications');
  }

  return (
    <header className="fixed left-[216px] right-0 top-0 z-30 h-[64px] border-b border-white/[0.06] bg-[linear-gradient(180deg,rgba(12,18,30,0.96),rgba(10,15,25,0.92))] px-5 backdrop-blur-xl">
      <div className="flex h-full items-center justify-between gap-5">
        <div className="min-w-0">
          <h1 className="text-[14px] font-semibold text-text-main">商家后台控制台</h1>
          <p className="mt-0.5 text-[11px] text-text-muted">直播拍卖运营工作台</p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2.5 border-r border-white/[0.08] pr-3">
            <div onClick={handleOpenNotifications} className="contents">
              <IconBadge count={unreadCount}>
                <Bell className="h-4.5 w-4.5" />
              </IconBadge>
            </div>
            <div onClick={handleOpenNotifications} className="contents">
              <IconBadge count={unreadCount}>
                <MessageSquareMore className="h-4.5 w-4.5" />
              </IconBadge>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate('/me')}
            className="flex items-center gap-2.5 rounded-full border border-white/[0.08] bg-[#121a27] py-1 pl-1 pr-3 transition hover:border-primary/30"
          >
            <img
              className="h-9 w-9 rounded-full object-cover"
              src={merchantAvatar}
              alt="商家头像"
            />
            <div className="text-left">
              <div className="flex items-center gap-1.5">
                <span className="max-w-[124px] truncate text-sm font-medium text-text-main">{merchantName}</span>
                <ChevronDown className="h-3.5 w-3.5 text-text-muted" />
              </div>
            </div>
          </button>

          <div className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm text-white shadow-[0_10px_20px_rgba(255,45,85,0.18)] ${liveSummary.tone}`}>
            <span className={`h-2 w-2 rounded-full ${liveSummary.dot}`} />
            <span>{liveSummary.text}</span>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="rounded-full border border-white/[0.08] bg-[#121a27] px-3 py-1.5 text-sm text-text-sub transition hover:border-primary/30 hover:text-text-main"
          >
            <span className="inline-flex items-center gap-2">
              <LogOut className="h-4 w-4" />
              退出登录
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
