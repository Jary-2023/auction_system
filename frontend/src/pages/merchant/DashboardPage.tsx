import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Camera,
  CircleDollarSign,
  Clapperboard,
  Cog,
  Gavel,
  Mic2,
  Radio,
  Send,
  Sparkles,
  SwitchCamera,
  Wand2,
} from 'lucide-react';
import { AppBadge } from '@/components/common/AppBadge';
import { AppButton } from '@/components/common/AppButton';
import { AppCard } from '@/components/common/AppCard';
import { AppInput } from '@/components/common/AppInput';
import { AppTabs } from '@/components/common/AppTabs';
import { PriceText } from '@/components/common/PriceText';
import { SectionHeader } from '@/components/common/SectionHeader';
import { DataTable } from '@/components/merchant/DataTable';
import { StatCard } from '@/components/merchant/StatCard';
import { StatusTag } from '@/components/merchant/StatusTag';
import { resolveAssetUrl } from '@/lib/asset-url';
import { connectSocket, getSocket } from '@/lib/socket';
import { getAuctionComments } from '@/lib/api-client';
import { lotService } from '@/services/lotService';
import { useTabs } from '@/hooks/useTabs';
import type { AuctionComment } from '@/types/interaction';
import type { TableColumn } from '@/types/common';
import type { MerchantAuction, MerchantLiveRoom } from '@/types/merchant';

function formatDateTime(value?: string | null) {
  if (!value) return '暂无';
  return new Date(value).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatMoney(value?: string | number | null) {
  return `¥ ${Number(value || 0).toFixed(2)}`;
}

function formatDurationFromTime(startedAt?: string | null, serverNow = Date.now()) {
  if (!startedAt) return '未开始';
  const diff = Math.max(0, serverNow - new Date(startedAt).getTime());
  const totalSeconds = Math.floor(diff / 1000);
  const hours = String(Math.floor(totalSeconds / 3600)).padStart(2, '0');
  const minutes = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, '0');
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return `${hours}:${minutes}:${seconds}`;
}

function getNextLotCountdown(auction?: MerchantAuction | null, serverNow = Date.now()) {
  if (!auction) return '00:00:00';
  const normalizedStatus = String(auction.status || '').toUpperCase();
  if (!['ACTIVE', 'EXTENDED'].includes(normalizedStatus)) return '00:00:00';
  const endTimeMs = auction.endTime ? new Date(auction.endTime).getTime() : serverNow;
  const switchDelaySeconds = Math.max(0, Number(auction.autoStartNextLotDelaySeconds || 0));
  const switchAtMs = endTimeMs + switchDelaySeconds * 1000;
  const totalSeconds = Math.max(0, Math.floor((switchAtMs - serverNow) / 1000));
  const hours = String(Math.floor(totalSeconds / 3600)).padStart(2, '0');
  const minutes = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, '0');
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return `${hours}:${minutes}:${seconds}`;
}

function getRoomStatusLabel(status?: string | null) {
  const normalized = String(status || '').toUpperCase();
  if (normalized === 'LIVE') return '直播中';
  if (normalized === 'ENDED') return '已结束';
  return '待开播';
}

function getAuctionStatusLabel(status?: string | null) {
  const normalized = String(status || '').toUpperCase();
  if (normalized === 'ACTIVE' || normalized === 'EXTENDED') return '竞拍中';
  if (normalized === 'SOLD') return '已卖出';
  if (normalized === 'FAILED') return '流拍';
  if (normalized === 'CANCELLED') return '已结束';
  return '待开拍';
}

function getCurrentAuction(room: MerchantLiveRoom | null) {
  if (!room) return null;
  if (room.currentAuction) return room.currentAuction;
  const queue = room.auctions || [];
  return queue.find((auction) => ['ACTIVE', 'EXTENDED'].includes(String(auction.status).toUpperCase())) || null;
}

function getPreviewImage(room: MerchantLiveRoom | null, auction: MerchantAuction | null) {
  return resolveAssetUrl(auction?.item?.imageUrl)
    || resolveAssetUrl(auction?.item?.imageUrls?.[0])
    || resolveAssetUrl(room?.coverImageUrl)
    || '';
}

function getLiveDurationDisplay(room: MerchantLiveRoom | null, auction: MerchantAuction | null, serverNow = Date.now()) {
  const roomStatus = String(room?.realtime?.status || room?.status || '').toUpperCase();
  if (roomStatus !== 'LIVE' || !auction?.startTime) {
    return '';
  }

  const start = new Date(auction.startTime).getTime();
  const end = auction.endTime ? new Date(auction.endTime).getTime() : serverNow;
  const diff = Math.max(0, Math.min(serverNow, end) - start);
  const totalSeconds = Math.floor(diff / 1000);
  const hours = String(Math.floor(totalSeconds / 3600)).padStart(2, '0');
  const minutes = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, '0');
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return `${hours}:${minutes}:${seconds}`;
}

export function DashboardPage() {
  const { activeTab, setActiveTab } = useTabs<'comments' | 'bids'>('comments');
  const [rooms, setRooms] = useState<MerchantLiveRoom[]>([]);
  const [comments, setComments] = useState<AuctionComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [serverNow, setServerNow] = useState(Date.now());

  const loadRooms = useCallback(async () => {
    setLoading(true);
    try {
      const roomsResult = await lotService.listMerchantLiveRooms();
      setRooms(roomsResult.data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRooms();
  }, [loadRooms]);

  useEffect(() => {
    const timer = window.setInterval(() => setServerNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const selectedRoom = useMemo(() => {
    const liveRoom = rooms.find((room) => String(room.realtime?.status || room.status).toUpperCase() === 'LIVE');
    return liveRoom || rooms[0] || null;
  }, [rooms]);

  const currentAuction = useMemo(() => getCurrentAuction(selectedRoom), [selectedRoom]);
  const currentItem = currentAuction?.item || null;
  const liveDurationDisplay = useMemo(() => getLiveDurationDisplay(selectedRoom, currentAuction, serverNow), [currentAuction, selectedRoom, serverNow]);

  useEffect(() => {
    if (!currentAuction?.id) {
      setComments([]);
      return;
    }

    void getAuctionComments(currentAuction.id)
      .then((result) => setComments(result))
      .catch(() => setComments([]));
  }, [currentAuction?.id]);

  useEffect(() => {
    const auctionIds = rooms.flatMap((room) => (room.auctions || []).map((auction) => String(auction.id)));
    if (!auctionIds.length) {
      return;
    }

    const socket = connectSocket();
    auctionIds.forEach((auctionId) => {
      socket.emit('auction:join', { auctionId });
    });

    const handleRealtimeUpdate = () => {
      void loadRooms();
    };

    socket.on('auction:price_changed', handleRealtimeUpdate);
    socket.on('auction:status_changed', handleRealtimeUpdate);
    socket.on('auction:result', handleRealtimeUpdate);
    socket.on('auction:bid_settled', handleRealtimeUpdate);
    socket.on('auction:countdown_sync', handleRealtimeUpdate);

    return () => {
      const client = getSocket();
      client.off('auction:price_changed', handleRealtimeUpdate);
      client.off('auction:status_changed', handleRealtimeUpdate);
      client.off('auction:result', handleRealtimeUpdate);
      client.off('auction:bid_settled', handleRealtimeUpdate);
      client.off('auction:countdown_sync', handleRealtimeUpdate);
    };
  }, [loadRooms, rooms]);

  const stats = useMemo(() => {
    const auctions = rooms.flatMap((room) => room.auctions || []);
    const soldAuctions = auctions.filter((auction) => String(auction.status).toUpperCase() === 'SOLD');
    const liveRooms = rooms.filter((room) => String(room.realtime?.status || room.status).toUpperCase() === 'LIVE');
    const totalOnline = rooms.reduce((sum, room) => sum + Number(room.realtime?.onlineCount || 0), 0);
    const totalSoldAmount = soldAuctions.reduce((sum, auction) => sum + Number(auction.currentPrice || 0), 0);
    const conversion = auctions.length ? `${Math.round((soldAuctions.length / auctions.length) * 100)}%` : '0%';

    return {
      liveCount: String(liveRooms.length),
      totalOnline: String(totalOnline),
      totalAmount: formatMoney(totalSoldAmount),
      conversion,
    };
  }, [rooms]);

  const bidRecords = useMemo(() => {
    const queue = selectedRoom?.auctions || [];
    return queue.slice(0, 5).map((auction) => ({
      id: auction.id,
      title: auction.title,
      amount: formatMoney(auction.currentPrice || auction.startingPrice),
      time: formatDateTime(auction.startTime),
      status: getAuctionStatusLabel(auction.status),
    }));
  }, [selectedRoom?.auctions]);

  const toolButtons = [
    { label: '画面设置', icon: Camera },
    { label: '镜头切换', icon: SwitchCamera },
    { label: '美颜设置', icon: Wand2 },
    { label: '商品讲解', icon: Mic2 },
    { label: '直播工具', icon: Sparkles },
    { label: '更多功能', icon: Cog },
  ];

  const columns: TableColumn<MerchantAuction>[] = [
    { key: 'order', title: '顺序', render: (record) => String(record.lotOrder || '') },
    { key: 'title_text', title: '拍品名称', render: (record) => record.title },
    { key: 'status_text', title: '状态', render: (record) => <StatusTag status={record.status} /> },
    { key: 'start_price_text', title: '起拍价', render: (record) => formatMoney(record.startingPrice) },
    { key: 'current_price_text', title: '当前价', render: (record) => formatMoney(record.currentPrice || record.startingPrice) },
    { key: 'start_time_text', title: '开始时间', render: (record) => formatDateTime(record.startTime) },
  ];

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Merchant Console"
        title="商家首页"
        description="直播预览、当前拍品和互动消息统一使用直播间实时数据。"
      />

      <div className="grid grid-cols-4 gap-4">
        <StatCard icon={CircleDollarSign} title="累计成交额" value={stats.totalAmount} trend={loading ? '加载中' : '实时统计'} />
        <StatCard icon={Radio} title="在线观众" value={stats.totalOnline} trend={loading ? '加载中' : '实时统计'} />
        <StatCard icon={Clapperboard} title="直播场次" value={stats.liveCount} trend={loading ? '加载中' : '实时状态'} />
        <StatCard icon={Gavel} title="成交转化率" value={stats.conversion} trend={loading ? '加载中' : '按成交计算'} />
      </div>

      <div className="grid grid-cols-[1.05fr_1fr_0.82fr] gap-6">
        <AppCard title="直播预览">
          <div className="overflow-hidden rounded-card bg-black surface-border">
            <div className="relative aspect-video">
              {getPreviewImage(selectedRoom, currentAuction) ? (
                <img
                  src={getPreviewImage(selectedRoom, currentAuction)}
                  alt={selectedRoom?.title || '直播封面'}
                  className="h-full w-full object-cover opacity-90"
                />
              ) : (
                <div className="h-full w-full bg-bg-card-soft" />
              )}

              <div className="absolute left-4 top-4 flex items-center gap-2">
                <AppBadge status={String(selectedRoom?.realtime?.status || selectedRoom?.status || 'upcoming').toLowerCase()}>
                  {getRoomStatusLabel(selectedRoom?.realtime?.status || selectedRoom?.status)}
                </AppBadge>
                <span className="rounded-full bg-black/55 px-3 py-1 text-xs text-white surface-border">
                  直播时长：{liveDurationDisplay || formatDurationFromTime(currentAuction?.startTime, serverNow)}
                </span>
              </div>

              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent p-4 text-white">
                <p className="text-sm">{selectedRoom?.welcomeMessage?.trim() || '暂无欢迎语'}</p>
                <p className="mt-1 text-xs text-white/75">{selectedRoom?.depositRule?.trim() || selectedRoom?.ruleSummary?.trim() || '暂无保障说明'}</p>
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-3">
            {toolButtons.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  className="flex items-center justify-center gap-2 rounded-none border border-border-soft bg-bg-card-soft px-3 py-3 text-sm text-text-sub hover:text-text-main"
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </button>
              );
            })}
          </div>
        </AppCard>

        <AppCard
          title="当前拍品"
          extra={currentAuction ? (
            <div className="flex items-center gap-2">
              <AppBadge status={String(currentAuction.status).toLowerCase()}>{getAuctionStatusLabel(currentAuction.status)}</AppBadge>
              <span className="text-xs text-text-muted">拍品编号：{currentAuction.id}</span>
            </div>
          ) : null}
        >
          {currentAuction && currentItem ? (
            <div className="space-y-5">
              <div className="flex gap-4">
                <img
                  src={resolveAssetUrl(currentItem.imageUrl) || resolveAssetUrl(currentItem.imageUrls?.[0]) || getPreviewImage(selectedRoom, currentAuction)}
                  alt={currentAuction.title}
                  className="h-40 w-40 rounded-card object-cover"
                />
                <div className="flex-1">
                  <h3 className="text-xl font-bold text-text-main">{currentAuction.title}</h3>
                  <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                    {[
                      ['拍品规格', currentItem.specification || '暂无'],
                      ['拍品来源', currentItem.source || '暂无'],
                      ['拍品年代', currentItem.era || '暂无'],
                      ['拍品描述', currentItem.description || '暂无'],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-none border border-border-soft bg-bg-card-soft p-3">
                        <p className="text-text-muted">{label}</p>
                        <p className="mt-1 text-text-main">{value}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4">
                <div className="rounded-none border border-border-soft bg-bg-card-soft p-4">
                  <p className="text-sm text-text-muted">起拍价</p>
                  <p className="mt-2 text-xl font-semibold text-text-main">{formatMoney(currentAuction.startingPrice)}</p>
                </div>
                <div className="rounded-none border border-border-soft bg-bg-card-soft p-4">
                  <p className="text-sm text-text-muted">当前最高价</p>
                  <div className="mt-2">
                    <PriceText value={String(currentAuction.currentPrice || currentAuction.startingPrice)} size="lg" />
                  </div>
                </div>
                <div className="rounded-none border border-border-soft bg-bg-card-soft p-4">
                  <p className="text-sm text-text-muted">加价幅度</p>
                  <p className="mt-2 text-xl font-semibold text-text-main">{formatMoney(currentAuction.incrementAmount)}</p>
                </div>
              </div>

              <div className="rounded-none border border-border-soft bg-bg-card-soft p-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-text-muted">距离切到下一个拍品</span>
                  <span className="text-lg font-semibold text-text-main">{getNextLotCountdown(currentAuction, serverNow)}</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-none border border-border-soft bg-bg-card-soft p-5 text-sm text-text-muted">
              当前暂无拍品
            </div>
          )}
        </AppCard>

        <AppCard
          title="直播互动"
          extra={(
            <div className="grid grid-cols-3 gap-2 text-center text-xs text-text-muted">
              <span>在线人数：{selectedRoom?.realtime?.onlineCount ?? 0}</span>
              <span>点赞数：{selectedRoom?.realtime?.likes ?? 0}</span>
              <span>直播状态：{getRoomStatusLabel(selectedRoom?.realtime?.status || selectedRoom?.status)}</span>
            </div>
          )}
        >
          <AppTabs
            active={activeTab}
            onChange={setActiveTab}
            tabs={[
              { label: '实时评论', value: 'comments' },
              { label: '拍品动态', value: 'bids' },
            ]}
          />

          <div className="mt-4 space-y-3">
            {activeTab === 'comments'
              ? comments.map((item) => (
                <div key={item.id} className="flex gap-3 rounded-none border-b border-border-soft pb-3">
                  <div className="h-9 w-9 rounded-full bg-white/10" />
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-text-main">{item.user?.name || '用户'}</span>
                      <span className="text-xs text-text-muted">{formatDateTime(item.createdAt)}</span>
                    </div>
                    <p className="mt-1 text-sm text-text-sub">{item.content}</p>
                  </div>
                </div>
              ))
              : bidRecords.map((item) => (
                <div key={item.id} className="flex gap-3 rounded-none border-b border-border-soft pb-3">
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-text-main">{item.title}</span>
                      <span className="text-xs text-text-muted">{item.time}</span>
                    </div>
                    <div className="mt-1 flex items-center justify-between">
                      <span className="text-sm text-text-main">{item.amount}</span>
                      <AppBadge status="live">{item.status}</AppBadge>
                    </div>
                  </div>
                </div>
              ))}

            {activeTab === 'comments' && !comments.length ? (
              <div className="text-sm text-text-muted">当前暂无评论</div>
            ) : null}
          </div>

          <div className="mt-4 flex gap-2">
            <AppInput placeholder="输入评论内容" className="flex-1" />
            <AppButton className="h-10 px-4"><Send className="h-4 w-4" /></AppButton>
          </div>
        </AppCard>
      </div>

      <AppCard title="直播场次与拍品列表">
        {selectedRoom?.auctions?.length ? (
          <DataTable columns={columns} data={selectedRoom.auctions} rowKey="id" />
        ) : (
          <div className="text-sm text-text-muted">当前直播间暂无拍品</div>
        )}
      </AppCard>
    </div>
  );
}
