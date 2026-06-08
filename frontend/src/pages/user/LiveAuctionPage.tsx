import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronRight, Gavel, Heart, LoaderCircle, MessageCircle, Sparkles, Store, Users, X } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { AppButton } from '@/components/common/AppButton';
import { PriceText } from '@/components/common/PriceText';
import { AuctionAssistantPet } from '@/components/user/live/AuctionAssistantPet';
import { CameraPreview } from '@/components/user/live/CameraPreview';
import { ChatPanel } from '@/components/user/live/ChatPanel';
import { useActionCooldown } from '@/hooks/useActionCooldown';
import {
  ApiRequestError,
  disableAuctionReminder,
  enableAuctionReminder,
  favoriteAuction,
  getAuctionComments,
  getDesktopLotDetail,
  getMerchantLiveRoom,
  likeAuction,
  listDesktopLiveRooms,
  listAuctionAssistantSessions,
  placeBid,
  sendAuctionComment,
  unfavoriteAuction,
} from '@/lib/api-client';
import { resolveAssetUrl } from '@/lib/asset-url';
import { readSession } from '@/lib/session';
import { connectSocket, getSocket } from '@/lib/socket';
import { AUCTION_SOCKET_EVENTS } from '@/config/auction/constants';
import { useAuctionRealtimeStore } from '@/stores/useAuctionRealtimeStore';
import type { AuctionStatus } from '@/types/common';
import type { MerchantAuction, MerchantLiveRoom } from '@/types/merchant';
import type { AuctionAssistantSession } from '@/types/live-stream';
import hammerEndedMedia from '@/assets/auction/hammer-ended-once.webm';

type PanelSnap = 'closed' | 'half' | 'full';
type QueueLotPhase = 'current' | 'waiting' | 'ended';
type QueueLot = {
  id: string;
  title: string;
  image: string;
  startPrice: string;
  currentPrice: string;
  hammerPrice: string | null;
  status: string;
  startTime: string;
  endTime: string;
  countdownSeconds: number;
  phase: QueueLotPhase;
};

const LIVE_ROOM_HEIGHT = 'calc(100vh - 72px)';
const NEXT_LOT_DELAY_MS = 6600;
const EVENT_TOAST_MS = 3200;

const SNAP_HEIGHTS: Record<Exclude<PanelSnap, 'closed'>, number> = {
  half: 0.75,
  full: 1,
};

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function createIdempotencyKey() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `bid-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function parseMoney(value: number | string | undefined | null) {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  const normalized = String(value ?? '').replace(/[^\d.-]/g, '');
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatMoney(value: number | string | undefined | null) {
  return parseMoney(value).toFixed(2);
}

function formatCount(value: string | number | undefined) {
  const normalized = Number(value || 0);
  if (!Number.isFinite(normalized)) return String(value || 0);
  if (normalized >= 10000) return `${(normalized / 10000).toFixed(1)}w`;
  return `${normalized}`;
}

function formatTime(value: string | undefined) {
  if (!value) return '';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  const ms = String(parsed.getMilliseconds()).padStart(3, '0');
  return `${parsed.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })}.${ms}`;
}

function formatCountdown(seconds: number | undefined) {
  const total = Math.max(0, Math.floor(seconds || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainSeconds = total % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(remainSeconds).padStart(2, '0')}`;
  }
  return `${minutes}:${String(remainSeconds).padStart(2, '0')}`;
}

function resolveBidDepositMessage(error: ApiRequestError) {
  const details = (error.details || {}) as {
    requiredDeposit?: number;
    currentDepositBalance?: number;
  };

  if (error.code === 'BID_DEPOSIT_REQUIRED') {
    const required = Number(details.requiredDeposit || 0);
    return required > 0
      ? `出价前需要冻结保证金，当前可用余额不足，需补足 ¥${required}`
      : '出价前需要保证金';
  }

  if (error.code === 'BID_DEPOSIT_AVAILABLE_INSUFFICIENT') {
    const current = Number(details.currentDepositBalance || 0);
    return `可用保证金余额 ¥${current}，请先充值后再出价`;
  }

  return error.message;
}

function isCurrentAuction(status: string | undefined, countdownSeconds: number | undefined) {
  return (status === 'live' || status === 'bidding') && Number(countdownSeconds || 0) > 0;
}

function mapMerchantAuctionStatus(status: string | undefined): AuctionStatus {
  const normalized = String(status || '').toUpperCase();
  if (normalized === 'ACTIVE') return 'bidding';
  if (normalized === 'EXTENDED') return 'live';
  if (normalized === 'SOLD') return 'sold';
  if (normalized === 'FAILED') return 'passed';
  if (normalized === 'CANCELLED' || normalized === 'ENDED') return 'ended';
  if (normalized === 'DRAFT') return 'draft';
  return 'upcoming';
}

function getQueueLotCountdownSeconds(startTime: string, endTime: string, status: string) {
  const now = Date.now();
  const startMs = new Date(startTime).getTime();
  const endMs = new Date(endTime).getTime();
  const normalizedStatus = String(status || '').toUpperCase();

  if (['SOLD', 'CANCELLED', 'FAILED'].includes(normalizedStatus)) {
    return 0;
  }
  if (['ACTIVE', 'EXTENDED'].includes(normalizedStatus)) {
    return Math.max(0, Math.floor((endMs - now) / 1000));
  }
  return Math.max(0, Math.floor((startMs - now) / 1000));
}

function getQueueLotPhase(auction: MerchantAuction, currentLotId: string): QueueLotPhase {
  const normalizedStatus = String(auction.status || '').toUpperCase();
  if (String(auction.id) === String(currentLotId) && ['ACTIVE', 'EXTENDED'].includes(normalizedStatus)) {
    return 'current';
  }
  if (['SOLD', 'CANCELLED', 'FAILED'].includes(normalizedStatus)) {
    return 'ended';
  }
  return 'waiting';
}

function toQueueLot(auction: MerchantAuction, currentLotId: string): QueueLot {
  const phase = getQueueLotPhase(auction, currentLotId);
  return {
    id: String(auction.id),
    title: auction.item?.name || auction.item?.title || auction.title || '',
    image: auction.item?.imageUrls?.[0] || auction.item?.imageUrl || '',
    startPrice: formatMoney(auction.startingPrice),
    currentPrice: formatMoney(auction.currentPrice || auction.startingPrice),
    hammerPrice: phase === 'ended' ? formatMoney(auction.currentPrice || auction.startingPrice) : null,
    status: String(auction.status || ''),
    startTime: auction.startTime,
    endTime: auction.endTime,
    countdownSeconds: getQueueLotCountdownSeconds(auction.startTime, auction.endTime, auction.status),
    phase,
  };
}

function sortQueueLots(left: QueueLot, right: QueueLot) {
  const weights: Record<QueueLotPhase, number> = {
    current: 0,
    waiting: 1,
    ended: 2,
  };
  if (weights[left.phase] !== weights[right.phase]) {
    return weights[left.phase] - weights[right.phase];
  }
  if (left.phase === 'ended') {
    return new Date(left.endTime).getTime() - new Date(right.endTime).getTime();
  }
  return new Date(left.startTime).getTime() - new Date(right.startTime).getTime();
}

function getAuctionStatusLabel(status: string | undefined) {
  const normalized = String(status || '').toUpperCase();
  if (normalized === 'ACTIVE' || normalized === 'EXTENDED') return '进行中';
  if (normalized === 'SOLD') return '已成交';
  if (normalized === 'FAILED') return '流拍';
  if (normalized === 'CANCELLED' || normalized === 'ENDED') return '已结束';
  return '待开拍';
}

function maskDisplayName(value: string | undefined) {
  const source = String(value || '').trim();
  if (!source) return '神****';
  const first = Array.from(source)[0] || '神';
  return `${first}****`;
}

function buildAvatarFallback(value: string | undefined) {
  const source = String(value || '').trim();
  return Array.from(source)[0] || '拍';
}

function shouldRequestResync(lastVersion: number, nextVersion: number) {
  if (!lastVersion || !nextVersion) return false;
  return nextVersion > lastVersion + 1;
}

export function LiveAuctionPage() {
  const { lotId = '' } = useParams();
  const navigate = useNavigate();
  const { lot, comments, message, setLot, setComments, prependComment, setMessage, reset } = useAuctionRealtimeStore();
  const session = readSession();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [placingBid, setPlacingBid] = useState(false);
  const [busyAction, setBusyAction] = useState<'favorite' | 'reminder' | 'like' | null>(null);
  const [submittingComment, setSubmittingComment] = useState(false);
  const [chatText, setChatText] = useState('');
  const [panelSnap, setPanelSnap] = useState<PanelSnap>('closed');
  const [panelHeight, setPanelHeight] = useState(SNAP_HEIGHTS.half);
  const [queueLots, setQueueLots] = useState<QueueLot[]>([]);
  const [eventToast, setEventToast] = useState<{
    tone: 'warning' | 'danger' | 'success';
    title: string;
    description: string;
    avatarUrl?: string;
    avatarFallback: string;
    maskedName: string;
    showHammer?: boolean;
  } | null>(null);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantPosition, setAssistantPosition] = useState({ x: 236, y: 98 });
  const [assistantSessionId, setAssistantSessionId] = useState('');
  const [assistantSessions, setAssistantSessions] = useState<AuctionAssistantSession[]>([]);
  const [showBidDetails, setShowBidDetails] = useState(false);
  const [livePlaybackUrl, setLivePlaybackUrl] = useState('');
  const [roomDetail, setRoomDetail] = useState<MerchantLiveRoom | null>(null);
  const { isCooling, triggerCooldown } = useActionCooldown(1000);
  const dragStartRef = useRef<{ y: number; height: number } | null>(null);
  const assistantDragRef = useRef<{ pointerId: number; offsetX: number; offsetY: number; startX: number; startY: number; dragged: boolean; containerLeft: number; containerTop: number; containerWidth: number; containerHeight: number; mode: 'button' | 'panel' } | null>(null);
  const previousCountdownRef = useRef<number | null>(null);
  const previousStatusRef = useRef('');
  const hasHydratedCountdownRef = useRef(false);
  const pendingNextLotTimerRef = useRef<number | null>(null);
  const realtimeVersionRef = useRef(0);
  const saleFlashActiveRef = useRef(false);
  const saleFlashShownLotRef = useRef('');
  const currentLotRef = useRef<typeof lot>(null);
  const eventToastTimerRef = useRef<number | null>(null);
  const [assistantPanelPosition, setAssistantPanelPosition] = useState({ x: 12, y: 220 });

  const showEventToast = useCallback((payload: {
    tone: 'warning' | 'danger' | 'success';
    title: string;
    description: string;
    avatarUrl?: string;
    avatarFallback: string;
    maskedName: string;
    showHammer?: boolean;
  }) => {
    if (eventToastTimerRef.current) {
      window.clearTimeout(eventToastTimerRef.current);
      eventToastTimerRef.current = null;
    }
    setEventToast(payload);
    eventToastTimerRef.current = window.setTimeout(() => {
      setEventToast(null);
      eventToastTimerRef.current = null;
    }, EVENT_TOAST_MS);
  }, []);

  async function refreshRoomQueue(nextRoomId: string, preferredAuctionId?: string) {
    const nextRoom = await getMerchantLiveRoom(nextRoomId).catch(() => null);
    if (!nextRoom) {
      return;
    }

    setRoomDetail(nextRoom);

    const nextQueue = ((nextRoom.auctions || []) as MerchantAuction[])
      .map((auction) => toQueueLot(auction, preferredAuctionId || lotId))
      .sort(sortQueueLots);
    setQueueLots(nextQueue);

    const preferredAuction = ((nextRoom.auctions || []) as MerchantAuction[])
      .find((auction) => String(auction.id) === String(preferredAuctionId || lotId));
    if (preferredAuction) {
      const normalizedStatus = String(preferredAuction.status || '').toUpperCase();
      setLot((current) => current && String(current.id) === String(preferredAuction.id)
        ? {
            ...current,
            status: mapMerchantAuctionStatus(normalizedStatus),
            currentPrice: formatMoney(preferredAuction.currentPrice || preferredAuction.startingPrice),
            endTime: preferredAuction.endTime,
            countdownSeconds: getQueueLotCountdownSeconds(preferredAuction.startTime, preferredAuction.endTime, normalizedStatus),
          }
        : current);
    }

    const nextCurrentAuction = nextRoom.currentAuction || nextRoom.auctions?.find((auction) => ['ACTIVE', 'EXTENDED'].includes(String(auction.status || '').toUpperCase())) || null;
    if (nextCurrentAuction && String(nextCurrentAuction.id) !== String(preferredAuctionId || lotId)) {
      const preferredClosed = preferredAuction
        ? ['SOLD', 'FAILED', 'CANCELLED', 'ENDED'].includes(String(preferredAuction.status || '').toUpperCase())
        : false;
      const goNext = () => navigate(`/live/${nextCurrentAuction.id}`, { replace: true });
      if (preferredClosed) {
        if (pendingNextLotTimerRef.current) {
          window.clearTimeout(pendingNextLotTimerRef.current);
        }
        pendingNextLotTimerRef.current = window.setTimeout(() => {
          pendingNextLotTimerRef.current = null;
          goNext();
        }, NEXT_LOT_DELAY_MS);
        return;
      }
      goNext();
    }
  }

  async function refreshAssistantSessions(nextRoomId: string, preferredAuctionId?: string) {
    const sessions = await listAuctionAssistantSessions(nextRoomId).catch(() => []);
    setAssistantSessions(sessions);
    if (preferredAuctionId) {
      const current = sessions.find((item) => String(item.auctionId) === String(preferredAuctionId));
      if (current) {
        setAssistantSessionId(current.id);
      }
    }
  }

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError('');
      setLivePlaybackUrl('');

      try {
        const [detail, auctionComments, liveRooms] = await Promise.all([
          getDesktopLotDetail(lotId),
          getAuctionComments(lotId),
          listDesktopLiveRooms().catch(() => []),
        ]);

        const nextRoomDetail = detail.liveRoomId
          ? await getMerchantLiveRoom(String(detail.liveRoomId)).catch(() => null)
          : null;

        if (!active) return;
        setLot({
          ...detail,
          realtimeVersion: 0,
        });
        setComments(auctionComments);
        setRoomDetail(nextRoomDetail);
        setQueueLots(((nextRoomDetail?.auctions || []) as MerchantAuction[]).map((auction) => toQueueLot(auction, detail.id)).sort(sortQueueLots));
        if (detail.liveRoomId) {
          const sessions = await listAuctionAssistantSessions(String(detail.liveRoomId)).catch(() => []);
          if (!active) return;
          setAssistantSessions(sessions);
          const currentSession = sessions.find((item) => String(item.auctionId) === String(detail.id));
          setAssistantSessionId(currentSession?.id || sessions[0]?.id || '');
        } else {
          setAssistantSessions([]);
          setAssistantSessionId('');
        }
        setLivePlaybackUrl(detail.livePlaybackUrl || '');
        setPanelSnap('closed');
        setPanelHeight(SNAP_HEIGHTS.half);
        setShowBidDetails(false);
      } catch (loadError) {
        if (!active) return;
        setError(loadError instanceof Error ? loadError.message : '直播间加载失败');
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => {
      active = false;
      if (pendingNextLotTimerRef.current) {
        window.clearTimeout(pendingNextLotTimerRef.current);
        pendingNextLotTimerRef.current = null;
      }
      saleFlashActiveRef.current = false;
      reset();
    };
  }, [lotId, reset, setComments, setLot]);

  useEffect(() => {
    currentLotRef.current = lot;
    realtimeVersionRef.current = Number(lot?.realtimeVersion || 0);
  }, [lot]);

  useEffect(() => {
    if (!lotId) {
      return undefined;
    }

    const socket = connectSocket();
    socket.emit(AUCTION_SOCKET_EVENTS.join, { auctionId: lotId, lastVersion: realtimeVersionRef.current });

    const requestResync = (payload: { expectedVersion?: number; receivedVersion?: number; reason?: string }) => {
      socket.emit(AUCTION_SOCKET_EVENTS.resync, {
        auctionId: lotId,
        expectedVersion: payload.expectedVersion || realtimeVersionRef.current,
        receivedVersion: payload.receivedVersion || 0,
        reason: payload.reason || 'version_gap',
      });
    };

    const handleSnapshot = (payload: {
      auctionId?: string;
      version?: number;
      auction?: { currentPrice?: number; highestBidderId?: number | null; status?: string; endTime?: string };
      ranking?: Array<{ userId: string; bidPrice: number; bidAt: string; username?: string; displayName?: string }>;
      countdown?: { endTime?: string };
    }) => {
      if (String(payload.auctionId || '') !== String(lotId)) {
        return;
      }
      const nextVersion = Number(payload.version || 0);
      realtimeVersionRef.current = nextVersion;
      setLot((current) => current ? {
        ...current,
        currentPrice: formatMoney(payload.auction?.currentPrice ?? current.currentPrice),
        highestBidderId: payload.auction?.highestBidderId ?? current.highestBidderId,
        status: payload.auction?.status ? mapMerchantAuctionStatus(payload.auction.status) : current.status,
        endTime: payload.auction?.endTime || current.endTime,
        countdownSeconds: payload.countdown?.endTime
          ? Math.max(0, Math.floor((new Date(payload.countdown.endTime).getTime() - Date.now()) / 1000))
          : current.countdownSeconds,
        realtimeVersion: nextVersion,
        bidHistory: (payload.ranking || []).map((entry, index) => ({
          id: `${entry.userId}-${entry.bidAt}-${index}`,
          bidPrice: formatMoney(entry.bidPrice),
          createdAt: entry.bidAt,
          user: entry.userId ? { id: String(entry.userId), name: entry.displayName || entry.username || `用户${entry.userId}` } : null,
        })),
      } : current);
    };

    const handlePriceChanged = (payload: { auctionId?: string; currentPrice?: number; highestBidderId?: number | null; version?: number }) => {
      if (String(payload.auctionId || '') !== String(lotId)) {
        return;
      }
      const nextVersion = Number(payload.version || 0);
      if (shouldRequestResync(realtimeVersionRef.current, nextVersion)) {
        requestResync({
          expectedVersion: realtimeVersionRef.current + 1,
          receivedVersion: nextVersion,
          reason: 'version_gap',
        });
        return;
      }
      realtimeVersionRef.current = Math.max(realtimeVersionRef.current, nextVersion);
      const currentUserId = Number(session?.user?.id || 0);
      const currentLeaderId = Number(currentLotRef.current?.highestBidderId || 0);
      const nextLeaderId = Number(payload.highestBidderId || 0);
      const displaySeed = session?.account?.displayName || session?.account?.username || session?.user?.username;
      const maskedName = maskDisplayName(displaySeed);
      const avatarFallback = buildAvatarFallback(displaySeed);
      setLot((current) => current ? {
        ...current,
        currentPrice: formatMoney(payload.currentPrice ?? current.currentPrice),
        highestBidderId: payload.highestBidderId ?? current.highestBidderId,
        realtimeVersion: Math.max(Number(current.realtimeVersion || 0), nextVersion),
      } : current);
      setQueueLots((current) => current.map((item) => (
        item.id === String(lotId)
          ? { ...item, currentPrice: formatMoney(payload.currentPrice ?? item.currentPrice) }
          : item
      )));
      if (currentUserId && nextLeaderId === currentUserId) {
        showEventToast({
          tone: 'success',
          title: '恭喜竞拍成功',
          description: `${maskedName} 当前领先出价，最新领先价格为 ¥${formatMoney(payload.currentPrice)}`,
          avatarUrl: session?.account?.avatarUrl,
          avatarFallback,
          maskedName,
        });
      }
    };

    const handleCountdownSync = (payload: { auctionId?: string; remainingMs?: number; remainingSeconds?: number; endTime?: string; version?: number }) => {
      if (String(payload.auctionId || '') !== String(lotId)) {
        return;
      }
      const nextVersion = Number(payload.version || 0);
      if (shouldRequestResync(realtimeVersionRef.current, nextVersion)) {
        requestResync({
          expectedVersion: realtimeVersionRef.current + 1,
          receivedVersion: nextVersion,
          reason: 'version_gap',
        });
        return;
      }
      realtimeVersionRef.current = Math.max(realtimeVersionRef.current, nextVersion);
      const nextSeconds = typeof payload.remainingSeconds === 'number'
        ? Math.max(0, Math.floor(payload.remainingSeconds))
        : payload.endTime
          ? Math.max(0, Math.floor((new Date(payload.endTime).getTime() - Date.now()) / 1000))
          : Math.max(0, Math.floor(Number(payload.remainingMs || 0) / 1000));
      const previousEndTime = currentLotRef.current?.endTime ? new Date(currentLotRef.current.endTime).getTime() : 0;
      const nextEndTime = payload.endTime ? new Date(payload.endTime).getTime() : previousEndTime;
      setLot((current) => current ? {
        ...current,
        countdownSeconds: nextSeconds,
        endTime: payload.endTime || current.endTime,
        realtimeVersion: Math.max(Number(current.realtimeVersion || 0), nextVersion),
      } : current);
      setQueueLots((current) => current.map((item) => (
        item.id === String(lotId)
          ? { ...item, countdownSeconds: nextSeconds, endTime: payload.endTime || item.endTime }
          : item
      )));
      if (hasHydratedCountdownRef.current && nextEndTime > previousEndTime + 500) {
        const extensionSeconds = Math.max(1, Math.round((nextEndTime - previousEndTime) / 1000));
        showEventToast({
          tone: 'warning',
          title: '竞拍延时',
          description: `最后时刻继续加价，当前拍品已自动延时 ${extensionSeconds} 秒`,
          avatarUrl: session?.account?.avatarUrl,
          avatarFallback: buildAvatarFallback(session?.account?.displayName || session?.account?.username || session?.user?.username),
          maskedName: maskDisplayName(session?.account?.displayName || session?.account?.username || session?.user?.username),
        });
      }
    };

    const handleOverbid = (payload: { auctionId?: string; currentPrice?: number }) => {
      if (String(payload.auctionId || '') !== String(lotId)) {
        return;
      }
      const displaySeed = session?.account?.displayName || session?.account?.username || session?.user?.username;
      showEventToast({
        tone: 'danger',
        title: '被超越啦',
        description: `${maskDisplayName(displaySeed)} 在激烈竞拍中暂时被超越，最新价格为 ¥${formatMoney(payload.currentPrice)}`,
        avatarUrl: session?.account?.avatarUrl,
        avatarFallback: buildAvatarFallback(displaySeed),
        maskedName: maskDisplayName(displaySeed),
      });
    };

    const handleStatusChanged = (payload: { auctionId?: string; status?: string; version?: number }) => {
      if (String(payload.auctionId || '') !== String(lotId)) {
        return;
      }
      const nextVersion = Number(payload.version || 0);
      if (shouldRequestResync(realtimeVersionRef.current, nextVersion)) {
        requestResync({
          expectedVersion: realtimeVersionRef.current + 1,
          receivedVersion: nextVersion,
          reason: 'version_gap',
        });
        return;
      }
      realtimeVersionRef.current = Math.max(realtimeVersionRef.current, nextVersion);
      if (hasHydratedCountdownRef.current && String(payload.status || '').toUpperCase() === 'EXTENDED') {
        showEventToast({
          tone: 'warning',
          title: '竞拍延时',
          description: '当前拍品已进入延时竞拍，请留意最终落锤时间',
          avatarUrl: session?.account?.avatarUrl,
          avatarFallback: buildAvatarFallback(session?.account?.displayName || session?.account?.username || session?.user?.username),
          maskedName: maskDisplayName(session?.account?.displayName || session?.account?.username || session?.user?.username),
        });
      }
      void handleStatusRefresh();
    };

    const handleAuctionResult = (payload: { auctionId?: string; status?: string; currentPrice?: number; highestBidderId?: number | null; version?: number }) => {
      if (String(payload.auctionId || '') !== String(lotId)) {
        return;
      }
      const nextVersion = Number(payload.version || 0);
      if (shouldRequestResync(realtimeVersionRef.current, nextVersion)) {
        requestResync({
          expectedVersion: realtimeVersionRef.current + 1,
          receivedVersion: nextVersion,
          reason: 'version_gap',
        });
        return;
      }
      realtimeVersionRef.current = Math.max(realtimeVersionRef.current, nextVersion);
      const normalized = String(payload.status || '').toUpperCase();
      const currentUserId = Number(session?.user?.id || 0);
      const winnerId = Number(payload.highestBidderId || currentLotRef.current?.highestBidderId || 0);
      if (normalized === 'SOLD' && currentUserId && winnerId === currentUserId) {
        const displaySeed = session?.account?.displayName || session?.account?.username || session?.user?.username;
        const maskedName = maskDisplayName(displaySeed);
        showEventToast({
          tone: 'success',
          title: '落锤定音 恭喜成交',
          description: `${maskedName} 经过${Math.max(1, Number(currentLotRef.current?.bidCount || 0))}轮的激烈竞拍成功拿下，¥${formatMoney(payload.currentPrice)} 为最终成交价`,
          avatarUrl: session?.account?.avatarUrl,
          avatarFallback: buildAvatarFallback(displaySeed),
          maskedName,
          showHammer: true,
        });
      }
      void handleStatusRefresh();
    };

    const handleResyncRequired = (payload: { auctionId?: string; expectedVersion?: number; receivedVersion?: number; reason?: string }) => {
      if (String(payload.auctionId || '') !== String(lotId)) {
        return;
      }
      requestResync(payload);
    };

    const handleStatusRefresh = async () => {
      const nextRoomId = roomDetail?.liveRoomId || lot?.liveRoomId;
      if (!nextRoomId) {
        return;
      }
      await refreshRoomQueue(String(nextRoomId), String(lotId));
      await refreshAssistantSessions(String(nextRoomId), String(lotId));
    };

    socket.on(AUCTION_SOCKET_EVENTS.snapshot, handleSnapshot);
    socket.on('auction:price_changed', handlePriceChanged);
    socket.on('auction:bid_settled', handlePriceChanged);
    socket.on('auction:countdown_sync', handleCountdownSync);
    socket.on('auction:overbid', handleOverbid);
    socket.on('auction:status_changed', handleStatusChanged);
    socket.on('auction:result', handleAuctionResult);
    socket.on(AUCTION_SOCKET_EVENTS.resyncRequired, handleResyncRequired);

    return () => {
      const client = getSocket();
      client.off(AUCTION_SOCKET_EVENTS.snapshot, handleSnapshot);
      client.off('auction:price_changed', handlePriceChanged);
      client.off('auction:bid_settled', handlePriceChanged);
      client.off('auction:countdown_sync', handleCountdownSync);
      client.off('auction:overbid', handleOverbid);
      client.off('auction:status_changed', handleStatusChanged);
      client.off('auction:result', handleAuctionResult);
      client.off(AUCTION_SOCKET_EVENTS.resyncRequired, handleResyncRequired);
    };
  }, [lot?.liveRoomId, lotId, navigate, roomDetail?.liveRoomId, setLot, showEventToast]);

  useEffect(() => () => {
    if (eventToastTimerRef.current) {
      window.clearTimeout(eventToastTimerRef.current);
      eventToastTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!lot || !isCurrentAuction(lot.status, lot.countdownSeconds)) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      setLot((current) => {
        if (!current || !isCurrentAuction(current.status, current.countdownSeconds)) {
          return current;
        }
        return {
          ...current,
          countdownSeconds: Math.max(0, Math.floor((current.countdownSeconds || 0) - 1)),
        };
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [lot, setLot]);

  useEffect(() => {
    if (!queueLots.length) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      setQueueLots((current) => current.map((item) => ({
        ...item,
        countdownSeconds: getQueueLotCountdownSeconds(item.startTime, item.endTime, item.status),
      })).sort(sortQueueLots));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [queueLots.length]);

  const quickBidOptions = useMemo(() => {
    const base = parseMoney(lot?.currentPrice);
    const step = Math.max(parseMoney(lot?.incrementAmount), 1);
    return [1, 2, 3, 5].map((multiplier) => Number((base + step * multiplier).toFixed(2)));
  }, [lot?.currentPrice, lot?.incrementAmount]);

  const sortedComments = useMemo(
    () => [...comments].sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()),
    [comments],
  );

  const recentBidHistory = useMemo(
    () => [...(lot?.bidHistory || [])]
      .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())
      .slice(0, 5),
    [lot?.bidHistory],
  );

  const activeAssistantSession = useMemo(
    () => assistantSessions.find((sessionItem) => sessionItem.id === assistantSessionId) || assistantSessions[0] || null,
    [assistantSessionId, assistantSessions],
  );

  useEffect(() => {
    if (!lot?.id || !assistantSessions.length) {
      return;
    }
    const currentSessionId = assistantSessions.find((item) => String(item.auctionId) === String(lot.id))?.id || '';
    setAssistantSessionId((current) => current || currentSessionId);
  }, [assistantSessions, lot?.id]);

  useEffect(() => {
    if (!lot?.id || !assistantSessions.length) {
      return;
    }
    const currentSessionId = assistantSessions.find((item) => String(item.auctionId) === String(lot.id))?.id || '';
    const matched = assistantSessions.some((sessionItem) => sessionItem.id === currentSessionId);
    if (matched) {
      setAssistantSessionId(currentSessionId);
    }
  }, [assistantSessions, lot?.id]);

  useEffect(() => {
    saleFlashActiveRef.current = false;
    previousCountdownRef.current = null;
    previousStatusRef.current = '';
    saleFlashShownLotRef.current = '';
    if (pendingNextLotTimerRef.current) {
      window.clearTimeout(pendingNextLotTimerRef.current);
      pendingNextLotTimerRef.current = null;
    }
  }, [lot?.id]);

  useEffect(() => {
    if (!lot) {
      return;
    }

    const seconds = Math.max(0, Math.floor(Number(lot.countdownSeconds || 0)));
    const status = String(lot.status || '').toUpperCase();
    const previousCountdown = previousCountdownRef.current;
    const previousStatus = previousStatusRef.current;
    const hasJustEnded = previousCountdown !== null
      && previousCountdown > 0
      && seconds === 0;
    const hasStatusJustClosed = ['SOLD', 'CANCELLED', 'FAILED'].includes(status)
      && !['SOLD', 'CANCELLED', 'FAILED'].includes(previousStatus);

    if ((hasJustEnded || hasStatusJustClosed) && saleFlashShownLotRef.current !== String(lot.id)) {
      saleFlashShownLotRef.current = String(lot.id);
      saleFlashActiveRef.current = true;
    }

    previousCountdownRef.current = seconds;
    previousStatusRef.current = status;
    hasHydratedCountdownRef.current = true;
  }, [lot]);

  const canBid = isCurrentAuction(lot?.status, lot?.countdownSeconds);
  const panelStyle = panelSnap === 'closed'
    ? { transform: 'translateY(100%)' }
    : { height: `calc(${LIVE_ROOM_HEIGHT} * ${panelHeight})` };

  function applySnap(next: PanelSnap) {
    setPanelSnap(next);
    setPanelHeight(next === 'closed' ? SNAP_HEIGHTS.half : SNAP_HEIGHTS[next]);
    if (next === 'closed') {
      setShowBidDetails(false);
    }
  }

  function resolveSnap(height: number) {
    if (height < 0.54) return 'closed';
    if (height < 0.9) return 'half';
    return 'full';
  }

  function handlePointerDown(event: React.PointerEvent<HTMLButtonElement>) {
    dragStartRef.current = { y: event.clientY, height: panelHeight };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLButtonElement>) {
    if (!dragStartRef.current) return;
    const deltaY = dragStartRef.current.y - event.clientY;
    const nextHeight = clamp(dragStartRef.current.height + deltaY / window.innerHeight, 0.48, 1);
    setPanelSnap('half');
    setPanelHeight(nextHeight);
  }

  function handlePointerUp(event: React.PointerEvent<HTMLButtonElement>) {
    if (!dragStartRef.current) return;
    event.currentTarget.releasePointerCapture(event.pointerId);
    const nextSnap = resolveSnap(panelHeight);
    dragStartRef.current = null;
    applySnap(nextSnap);
  }

  function openBidPanel() {
    setShowBidDetails(false);
    applySnap('half');
    if (!canBid) {
      setMessage('当前拍品暂不可出价');
    }
  }

  function startAssistantDrag(
    event: React.PointerEvent<HTMLElement>,
    mode: 'button' | 'panel',
  ) {
    const rect = event.currentTarget.getBoundingClientRect();
    const container = event.currentTarget.closest('[data-live-root="true"]') as HTMLElement | null;
    const containerRect = container?.getBoundingClientRect();

    assistantDragRef.current = {
      pointerId: event.pointerId,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      startX: event.clientX,
      startY: event.clientY,
      dragged: false,
      containerLeft: containerRect?.left || 0,
      containerTop: containerRect?.top || 0,
      containerWidth: containerRect?.width || window.innerWidth,
      containerHeight: containerRect?.height || window.innerHeight,
      mode,
    };

    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handleAssistantPointerDown(event: React.PointerEvent<HTMLButtonElement>) {
    startAssistantDrag(event, 'button');
  }

  function handleAssistantPanelPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    startAssistantDrag(event, 'panel');
  }

  function handleAssistantPointerMove(event: React.PointerEvent<HTMLElement>) {
    if (!assistantDragRef.current || assistantDragRef.current.pointerId !== event.pointerId) {
      return;
    }

    const movedX = Math.abs(event.clientX - assistantDragRef.current.startX);
    const movedY = Math.abs(event.clientY - assistantDragRef.current.startY);
    if (movedX < 6 && movedY < 6) {
      return;
    }
    assistantDragRef.current.dragged = true;

    const isButton = assistantDragRef.current.mode === 'button';
    const maxX = isButton
      ? Math.max(12, assistantDragRef.current.containerWidth - 116)
      : Math.max(12, assistantDragRef.current.containerWidth - 332);
    const maxY = isButton
      ? Math.max(96, assistantDragRef.current.containerHeight - 150)
      : Math.max(96, assistantDragRef.current.containerHeight - 160);

    const nextX = clamp(
      event.clientX - assistantDragRef.current.offsetX - assistantDragRef.current.containerLeft,
      12,
      maxX,
    );
    const nextY = clamp(
      event.clientY - assistantDragRef.current.offsetY - assistantDragRef.current.containerTop,
      96,
      maxY,
    );

    if (isButton) {
      setAssistantPosition({ x: nextX, y: nextY });
      if (!assistantOpen) {
        setAssistantPanelPosition({
          x: clamp(nextX - 244, 12, Math.max(12, assistantDragRef.current.containerWidth - 332)),
          y: clamp(nextY - 8, 96, Math.max(96, assistantDragRef.current.containerHeight - 160)),
        });
      }
      return;
    }

    setAssistantPanelPosition({ x: nextX, y: nextY });
  }

  function handleAssistantPointerUp(event: React.PointerEvent<HTMLElement>) {
    if (!assistantDragRef.current || assistantDragRef.current.pointerId !== event.pointerId) {
      return;
    }
    const wasDragged = assistantDragRef.current.dragged;
    const mode = assistantDragRef.current.mode;
    event.currentTarget.releasePointerCapture(event.pointerId);
    assistantDragRef.current = null;
    if (!wasDragged && mode === 'button') {
      setAssistantPanelPosition((current) => current.x === 12 && current.y === 220
        ? {
            x: clamp(assistantPosition.x - 244, 12, Math.max(12, window.innerWidth - 332)),
            y: clamp(assistantPosition.y - 8, 96, Math.max(96, window.innerHeight - 160)),
          }
        : current);
      setAssistantOpen((current) => !current);
    }
  }

  function revealBidDetails() {
    setShowBidDetails(true);
    if (!canBid) {
      applySnap('half');
      setMessage('当前拍品暂不可出价');
    }
  }

  async function handleBid(price: number) {
    if (!lot) return;
    if (placingBid || isCooling('bid')) return;
    if (!canBid) {
      setMessage('竞拍已结束，无法继续出价');
      return;
    }

    triggerCooldown('bid');
    setPlacingBid(true);
    setMessage('');

    try {
      const result = await placeBid(lot.id, { bidPrice: price, idempotencyKey: createIdempotencyKey() });
      const nextPrice = formatMoney(result.currentPrice ?? result.bidPrice ?? price);

      setLot({
        ...lot,
        currentPrice: nextPrice,
        highestBidderId: result.highestBidderId ?? lot.highestBidderId,
        bidHistory: [
          {
            id: `${Date.now()}`,
            bidPrice: nextPrice,
            createdAt: new Date().toISOString(),
            user: {
              id: String(readSession()?.user.id || 'me'),
              name: readSession()?.account.displayName || readSession()?.user.username || '?',
            },
          },
          ...(lot.bidHistory || []),
        ].slice(0, 10),
      });

      setQueueLots((current) => current.map((item) => (
        item.id === lot.id
          ? { ...item, currentPrice: formatMoney(nextPrice) }
          : item
      )));

      setMessage('出价成功');
      setShowBidDetails(true);
    } catch (bidError) {
      if (bidError instanceof ApiRequestError && ['BID_DEPOSIT_REQUIRED', 'BID_DEPOSIT_AVAILABLE_INSUFFICIENT'].includes(bidError.code || '')) {
        setMessage(resolveBidDepositMessage(bidError));
        window.setTimeout(() => navigate('/deposit/bid'), 300);
        return;
      }
      setMessage(bidError instanceof Error ? bidError.message : '出价失败');
    } finally {
      setPlacingBid(false);
    }
  }

  async function handleToggleReminder() {
    if (!lot) return;
    setBusyAction('reminder');
    setMessage('');

    try {
      const result = lot.reminderEnabled
        ? await disableAuctionReminder(lot.id)
        : await enableAuctionReminder(lot.id);
      setLot({ ...lot, reminderEnabled: result.enabled });
    } catch (actionError) {
      setMessage(actionError instanceof Error ? actionError.message : '提醒操作失败');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleToggleFavorite() {
    if (!lot) return;
    setBusyAction('favorite');
    setMessage('');

    try {
      const result = lot.isFavorite
        ? await unfavoriteAuction(lot.id)
        : await favoriteAuction(lot.id);
      setLot({
        ...lot,
        isFavorite: result.isFavorite,
        favoriteCount: result.favoriteCount,
      });
    } catch (actionError) {
      setMessage(actionError instanceof Error ? actionError.message : '收藏操作失败');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleLike() {
    if (!lot) return;
    setBusyAction('like');

    try {
      const result = await likeAuction(lot.id);
      setLot({ ...lot, likes: result.likes });
    } catch (actionError) {
      setMessage(actionError instanceof Error ? actionError.message : '点赞失败');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSendComment() {
    if (!lot || !chatText.trim()) return;
    setSubmittingComment(true);

    try {
      const comment = await sendAuctionComment(lot.id, { content: chatText.trim() });
      prependComment(comment, 40);
      setChatText('');
    } catch (commentError) {
      setMessage(commentError instanceof Error ? commentError.message : '评论发送失败');
    } finally {
      setSubmittingComment(false);
    }
  }

  if (loading) {
    return (
      <div className="-mx-4 -my-4 flex min-h-[calc(100vh-72px)] items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-text-sub">
          <LoaderCircle className="h-5 w-5 animate-spin" />
          正在进入直播间...
        </div>
      </div>
    );
  }

  if (error || !lot) {
    return (
      <div className="-mx-4 -my-4 flex min-h-[calc(100vh-72px)] items-center justify-center px-6">
        <div className="w-full rounded-[28px] border border-white/10 bg-black/30 p-6 text-center backdrop-blur">
          <p className="text-base font-semibold text-white">{error || '直播间加载失败'}</p>
          <AppButton className="mt-4 w-full" onClick={() => navigate(-1)}>
            返回
          </AppButton>
        </div>
      </div>
    );
  }

  return (
    <div className="-mx-4 -my-4 min-h-[calc(100vh-72px)] overflow-hidden bg-[#04070d] text-white">
      <div data-live-root="true" className="relative isolate min-h-[calc(100vh-72px)] overflow-hidden">
        <style>{`
          @keyframes liveFinalCountdownSpin {
            0% { opacity: 0; transform: perspective(900px) rotateX(72deg) rotateY(-28deg) scale(0.35); }
            45% { opacity: 1; transform: perspective(900px) rotateX(0deg) rotateY(0deg) scale(1.12); }
            100% { opacity: 1; transform: perspective(900px) rotateX(-10deg) rotateY(10deg) scale(1); }
          }
        `}</style>

        <div className="absolute inset-0">
          <CameraPreview
            enabled={false}
            playbackUrl={livePlaybackUrl}
            fallbackImage={resolveAssetUrl(lot.images[0] || lot.image)}
            alt={lot.title}
          />
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(2,5,12,0.35),rgba(2,5,12,0.04)_28%,rgba(2,6,14,0.24)_60%,rgba(2,6,14,0.9)_100%)]" />
        </div>

        {eventToast ? (
          <div className="pointer-events-none absolute inset-x-0 top-24 z-[152] flex justify-center px-4">
            <div
              className={`w-[min(92vw,420px)] rounded-[24px] border px-4 py-4 shadow-[0_18px_42px_rgba(0,0,0,0.35)] backdrop-blur-xl ${
                eventToast.tone === 'danger'
                  ? 'border-red-300/30 bg-red-500/92 text-white'
                  : eventToast.tone === 'warning'
                    ? 'border-amber-200/30 bg-amber-400/94 text-slate-950'
                    : 'border-emerald-200/30 bg-emerald-500/92 text-white'
              }`}
            >
              {eventToast.showHammer ? (
                <div className="mb-3 flex justify-center">
                  <video
                    src={hammerEndedMedia}
                    className="h-[112px] w-auto object-contain"
                    autoPlay
                    muted
                    playsInline
                    preload="auto"
                  />
                </div>
              ) : null}
              <div className="flex items-center gap-3">
                {eventToast.avatarUrl ? (
                  <img src={resolveAssetUrl(eventToast.avatarUrl)} alt={eventToast.maskedName} className="h-11 w-11 rounded-full object-cover ring-2 ring-white/25" />
                ) : (
                  <div className="grid h-11 w-11 place-items-center rounded-full bg-white/18 text-sm font-black ring-2 ring-white/25">
                    {eventToast.avatarFallback}
                  </div>
                )}
                <div className="min-w-0 flex-1 text-left">
                  <p className="text-[15px] font-black leading-none">{eventToast.title}</p>
                  <p className={`mt-2 text-[12px] leading-5 ${eventToast.tone === 'warning' ? 'text-slate-900/82' : 'text-white/88'}`}>
                    {eventToast.description}
                  </p>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        <div className="relative z-10 min-h-[calc(100vh-72px)]">
          <div className="flex items-start justify-between gap-3 px-4 pb-3 pt-4">
            <button type="button" className="grid h-11 w-11 place-items-center rounded-full bg-black/35 backdrop-blur" onClick={() => navigate(-1)}>
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2">
              <div className="rounded-full bg-black/35 px-3 py-2 text-[11px] backdrop-blur">
                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 ${canBid ? 'bg-emerald-500/18 text-emerald-100' : 'bg-slate-500/24 text-slate-200'}`}>
                  {canBid ? '竞拍中' : '已结束'}
                </span>
              </div>
              <button type="button" className="rounded-full bg-black/35 px-3 py-2 text-xs backdrop-blur" onClick={handleLike}>
                <span className="inline-flex items-center gap-1.5">
                  <Heart className={`h-4 w-4 ${busyAction === 'like' ? 'animate-pulse' : ''}`} />
                  {formatCount(lot.likes)}
                </span>
              </button>
            </div>
          </div>

          <div className="absolute left-4 top-20 flex items-center gap-2 rounded-full bg-black/28 px-3 py-2 text-[11px] text-white/82 backdrop-blur-md">
            <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" />{formatCount(lot.onlineCount)}</span>
            <span className="inline-flex items-center gap-1"><Gavel className="h-3.5 w-3.5" />{formatCount(lot.bidCount)}</span>
            <span className="inline-flex items-center gap-1"><MessageCircle className="h-3.5 w-3.5" />{comments.length}</span>
          </div>

          <div className="absolute right-4 top-20 z-30 w-[172px] rounded-[18px] bg-black/30 p-2 backdrop-blur-md">
            <div className="mb-1 flex items-center justify-between text-[10px] text-white/70">
              <span>最近出价</span>
              <span>{recentBidHistory.length}/5</span>
            </div>
            <div className="space-y-1">
              {recentBidHistory.length ? recentBidHistory.map((item, index) => (
                <div key={item.id} className="grid grid-cols-[14px_1fr_auto] items-center gap-1 rounded-[12px] bg-black/20 px-2 py-1 text-[10px] leading-none text-white/90">
                  <span className="text-white/45">{index + 1}</span>
                  <div className="min-w-0">
                    <div className="truncate">{item.user?.name || '匿名用户'}</div>
                    <div className="mt-0.5 text-[9px] text-primary">{'\u00a5'}{Math.trunc(parseMoney(item.bidPrice))}</div>
                  </div>
                  <span className="text-white/55">{formatTime(item.createdAt)}</span>
                </div>
              )) : (
                <div className="rounded-[12px] bg-black/20 px-2 py-2 text-[10px] text-white/55">暂无出价</div>
              )}
            </div>
          </div>

          <div className="absolute inset-x-0 bottom-4 z-40 px-3">
            <div className="flex items-end justify-between gap-2.5">
              <div className="w-[57%] max-w-[230px] rounded-[20px] bg-transparent p-0.5">
                <ChatPanel
                  comments={sortedComments}
                  chatText={chatText}
                  submittingComment={submittingComment}
                  onChatTextChange={setChatText}
                  onSend={() => void handleSendComment()}
                />
              </div>

              <button
                type="button"
                className="ml-auto w-[41%] min-w-[136px] max-w-[168px] overflow-hidden rounded-[22px] border border-black/8 bg-white p-2 text-left shadow-[0_18px_40px_rgba(0,0,0,0.22)]"
                onClick={openBidPanel}
              >
                <div className="relative">
                  <img src={resolveAssetUrl(lot.images[0] || lot.image)} alt={lot.title} className="h-[78px] w-full rounded-[16px] object-cover" />
                  <div className="absolute inset-x-0 bottom-0 rounded-b-[16px] bg-gradient-to-t from-black/45 to-transparent px-2 pb-1.5 pt-5">
                    <span className="inline-flex rounded-full bg-white/88 px-1.5 py-0.5 text-[9px] font-medium text-slate-800">当前拍品</span>
                  </div>
                </div>
                <div className="mt-2">
                  <p className="line-clamp-2 text-[11px] font-semibold leading-[1.25] text-slate-900">{lot.itemName || lot.title}</p>
                  <div className="mt-1 flex items-end justify-between gap-2">
                    <div className="min-w-0"><PriceText value={lot.currentPrice} size="sm" /></div>
                    <span className="text-[9px] text-slate-500">当前价</span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between rounded-[14px] border border-slate-200 bg-slate-50 px-2 py-1.5">
                    <div>
                      <p className="text-[8px] tracking-[0.08em] text-slate-500">倒计时</p>
                      <p className="mt-0.5 text-[10px] font-semibold leading-none text-slate-900">{formatCountdown(lot.countdownSeconds)}</p>
                    </div>
                    <div className="h-7 w-px bg-slate-200" />
                    <div className="text-right">
                      <p className="text-[8px] tracking-[0.08em] text-slate-500">商家</p>
                      <p className="mt-0.5 max-w-[54px] truncate text-[9px] font-medium leading-none text-slate-700">{lot.sellerName || '平台商家'}</p>
                    </div>
                  </div>
                  <div className={`mt-1.5 flex items-center justify-between rounded-[14px] px-2.5 py-2 text-[10px] font-semibold text-white ${canBid ? 'bg-primary shadow-[0_8px_18px_rgba(255,45,85,0.3)]' : 'bg-slate-500 shadow-none'}`}>
                    <span>{canBid ? '立即出价' : '查看详情'}</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </div>
                </div>
              </button>
            </div>
          </div>

          <button
            type="button"
            className="absolute z-[120] transition-transform duration-200 active:scale-95"
            style={{ left: assistantPosition.x, top: assistantPosition.y }}
            onPointerDown={handleAssistantPointerDown}
            onPointerMove={handleAssistantPointerMove}
            onPointerUp={handleAssistantPointerUp}
          >
            <AuctionAssistantPet open={assistantOpen} sessionCount={assistantSessions.length} />
          </button>

          {assistantOpen ? (
            <section
              className="absolute z-[90] w-[min(calc(100%-24px),320px)] max-h-[56vh] overflow-hidden rounded-[24px] border border-white/12 bg-[linear-gradient(180deg,rgba(14,18,29,0.98),rgba(8,11,20,0.99))] shadow-[0_20px_60px_rgba(0,0,0,0.58)] backdrop-blur-2xl"
              style={{ left: assistantPanelPosition.x, top: assistantPanelPosition.y }}
            >
              <div className="flex items-center justify-between border-b border-white/8 px-4 py-3">
                <div className="cursor-move" onPointerDown={handleAssistantPanelPointerDown} onPointerMove={handleAssistantPointerMove} onPointerUp={handleAssistantPointerUp}>
                  <p className="text-[11px] uppercase tracking-[0.18em] text-white/45">AUCTION ASSISTANT</p>
                  <p className="mt-1 text-[12px] text-white/72">拍卖助手会同步讲解拍品与出价动态</p>
                </div>
                <button type="button" className="grid h-9 w-9 place-items-center rounded-full bg-white/8 text-white/80" onClick={() => setAssistantOpen(false)}>
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="max-h-[calc(56vh-64px)] overflow-y-auto px-4 pb-4 pt-4">
                {assistantSessions.length ? (
                  <div className="overflow-x-auto pb-2" style={{ scrollbarWidth: 'none' }}>
                    <div className="flex gap-3">
                      {assistantSessions.map((sessionItem) => {
                        const isActive = sessionItem.id === activeAssistantSession?.id;
                        return (
                          <button
                            key={sessionItem.id}
                            type="button"
                            onClick={() => setAssistantSessionId(sessionItem.id)}
                            className={`w-[200px] shrink-0 overflow-hidden rounded-[22px] border text-left transition-all ${isActive ? 'border-[#ffd08b] bg-[linear-gradient(180deg,rgba(255,173,66,0.24),rgba(255,255,255,0.06))] shadow-[0_16px_32px_rgba(255,120,56,0.18)]' : 'border-white/10 bg-white/[0.04]'}`}
                          >
                            <div className="relative h-24 overflow-hidden">
                              <img src={resolveAssetUrl(sessionItem.auction?.imageUrl || lot.images[0] || lot.image)} alt={sessionItem.title} className="h-full w-full object-cover" />
                              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/12 to-transparent" />
                              <div className="absolute inset-x-3 bottom-3">
                                <span className="inline-flex rounded-full bg-black/45 px-2 py-1 text-[10px] font-semibold text-white backdrop-blur">
                                  {getAuctionStatusLabel(sessionItem.auction?.status || sessionItem.status)}
                                </span>
                                <p className="mt-2 line-clamp-2 text-[13px] font-semibold text-white">{sessionItem.title}</p>
                              </div>
                            </div>
                            <div className="space-y-1 px-3 pb-3 pt-2">
                              <p className="text-[10px] text-white/55">{formatTime(sessionItem.startedAt || undefined)}</p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                <div className="mt-3 px-1 pb-1">
                  {!activeAssistantSession ? (
                    <div className="px-3 py-3 text-center text-[13px] leading-6 text-white/72">
                      暂无拍卖助手内容，请等待商家开启讲解。
                    </div>
                  ) : (
                    <div className="space-y-3 px-3 py-2">
                      {activeAssistantSession.messages.filter((messageItem) => messageItem.role === 'assistant').slice(-6).map((messageItem) => (
                        <p key={messageItem.id} className="text-[12px] leading-[1.75] text-white/88">
                          {messageItem.content}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>
          ) : null}
        </div>

        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 pb-3">
          <section className={`relative mx-0 flex w-full flex-col overflow-hidden rounded-t-[28px] border border-white/10 bg-[rgba(7,10,18,0.97)] shadow-[0_-24px_60px_rgba(0,0,0,0.45)] backdrop-blur-2xl transition-[height,transform] duration-300 ease-out ${panelSnap === 'closed' ? 'pointer-events-none' : 'pointer-events-auto'}`} style={panelStyle}>
            <div className="relative flex items-center justify-center px-4 pt-3">
              <button type="button" className="flex h-10 w-full max-w-[160px] cursor-row-resize items-center justify-center" onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onDoubleClick={() => applySnap(panelSnap === 'full' ? 'half' : 'full')}>
                <span className="h-1.5 w-16 rounded-full bg-white/30" />
              </button>
              <button type="button" className="absolute right-4 top-3 grid h-9 w-9 place-items-center rounded-full bg-white/8" onClick={() => applySnap('closed')}>
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-44 pt-2">
              <div className="rounded-[24px] border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0.03))] p-4">
                <div className="mb-4 flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.18em] text-white/42">LOT DETAIL</p>
                    <p className="mt-1 text-[16px] font-semibold leading-[1.2] text-white">{lot.itemName || lot.title}</p>
                    <p className="mt-1 text-[11px] text-white/58">{lot.category}</p>
                  </div>
                </div>
                <div className="overflow-hidden rounded-[20px] bg-black/20">
                  <img src={resolveAssetUrl(lot.images[0] || lot.image)} alt={lot.title} className="h-[220px] w-full object-cover" />
                </div>
                <div className="mt-3 rounded-[18px] border border-white/8 bg-black/18 p-3.5">
                  <div className="flex items-center gap-2 text-[11px] text-white/72">
                    <Store className="h-3.5 w-3.5" />
                    <span>{lot.sellerName || '平台商家'}</span>
                  </div>
                  <p className="mt-2 text-[12px] leading-[1.55] text-white/88">{lot.description || '暂无拍品介绍'}</p>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-[16px] bg-white/[0.05] px-3 py-2.5"><p className="text-white/40">来源</p><p className="mt-1 text-white">{lot.itemSource || '-'}</p></div>
                  <div className="rounded-[16px] bg-white/[0.05] px-3 py-2.5"><p className="text-white/40">年代</p><p className="mt-1 text-white">{lot.itemEra || '-'}</p></div>
                  <div className="rounded-[16px] bg-white/[0.05] px-3 py-2.5"><p className="text-white/40">规格</p><p className="mt-1 text-white">{lot.itemSpecification || '-'}</p></div>
                  <div className="rounded-[16px] bg-white/[0.05] px-3 py-2.5"><p className="text-white/40">库存</p><p className="mt-1 text-white">{lot.itemInventory ?? 1}</p></div>
                </div>
              </div>

              <div className="mt-3 rounded-[24px] border border-white/10 bg-white/[0.04] p-3.5">
                <div className="mb-3">
                  <p className="text-[10px] uppercase tracking-[0.18em] text-white/42">AUCTION QUEUE</p>
                  <p className="mt-1 text-[11px] text-white/62">查看当前直播间的拍品顺序与成交状态</p>
                </div>
                {queueLots.length ? (
                  <div className="space-y-2.5">
                    {queueLots.map((item) => (
                      <button key={item.id} type="button" className={`grid w-full grid-cols-[56px_1fr_auto] items-center gap-3 rounded-[18px] px-2.5 py-2 text-left ${item.phase === 'ended' ? 'bg-white/[0.06] opacity-70' : 'bg-black/16'}`} onClick={() => navigate(`/live/${item.id}`)}>
                        <img src={resolveAssetUrl(item.image)} alt={item.title} className={`h-14 w-14 rounded-[14px] object-cover ${item.phase === 'ended' ? 'grayscale' : ''}`} />
                        <div className="min-w-0">
                          <p className="truncate text-[12px] font-medium text-white">{item.title}</p>
                          <p className="mt-1 text-[10px] text-white/60">{item.phase === 'current' ? `倒计时 ${formatCountdown(item.countdownSeconds)}` : item.phase === 'waiting' ? '待开拍' : '已结束'}</p>
                        </div>
                        <div className="min-w-[78px] text-right">
                          <p className="text-[10px] text-white/40">{item.phase === 'ended' ? '成交价' : item.phase === 'waiting' ? '起拍价' : '当前价'}</p>
                          <p className="mt-0.5 text-[12px] font-semibold text-white"><PriceText value={item.phase === 'ended' ? item.hammerPrice || item.currentPrice : item.phase === 'waiting' ? item.startPrice : item.currentPrice} size="sm" /></p>
                          <span className={`mt-2 inline-flex rounded-[10px] px-2 py-1 text-[10px] font-semibold ${item.phase === 'current' ? 'bg-white text-black' : item.phase === 'waiting' ? 'bg-primary text-white' : 'bg-slate-600 text-white/80'}`}>{item.phase === 'current' ? '进行中' : item.phase === 'waiting' ? '待开拍' : '已结束'}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-[18px] bg-black/16 px-3 py-3 text-[12px] text-white/62">暂无拍品队列</div>
                )}
              </div>
            </div>

            <div className={`absolute inset-x-4 bottom-[76px] z-10 overflow-hidden rounded-[24px] border border-white/10 bg-[rgba(18,22,34,0.96)] shadow-[0_-10px_30px_rgba(0,0,0,0.28)] backdrop-blur-xl transition-all duration-300 ${showBidDetails ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-6 opacity-0'}`}>
              <div className="p-3.5">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.18em] text-white/42">BID PANEL</p>
                    <p className="mt-1 text-[11px] text-white/62">选择加价幅度并确认出价</p>
                  </div>
                  <div className="flex items-start gap-2">
                    <div className="text-right">
                      <p className="text-[10px] text-white/40">剩余时间</p>
                      <p className="mt-1 text-[12px] font-semibold text-white">{formatCountdown(lot.countdownSeconds)}</p>
                    </div>
                    <button type="button" className="grid h-8 w-8 place-items-center rounded-full bg-white/8 text-white/80" onClick={() => setShowBidDetails(false)}>
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-[18px] bg-white/[0.05] p-3"><p className="text-[10px] text-white/38">当前价</p><div className="mt-1"><PriceText value={lot.currentPrice} size="lg" /></div></div>
                  <div className="rounded-[18px] bg-white/[0.05] p-3"><p className="text-[10px] text-white/38">加价幅度</p><div className="mt-1"><PriceText value={lot.incrementAmount || '1'} size="md" /></div></div>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {quickBidOptions.map((price) => (
                    <AppButton key={price} variant="outline" className="h-10 rounded-[14px] border-white/10 bg-white/[0.03] text-[11px] text-white" onClick={() => void handleBid(price)} disabled={placingBid || isCooling('bid') || !canBid}>
                      + {'\u00a5'}{Math.trunc(price)}
                    </AppButton>
                  ))}
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <AppButton variant="secondary" className="h-10 rounded-[14px] text-[11px]" onClick={() => void handleToggleReminder()} disabled={busyAction === 'reminder'}>{lot.reminderEnabled ? '取消提醒' : '开拍提醒'}</AppButton>
                  <AppButton variant="secondary" className="h-10 rounded-[14px] text-[11px]" onClick={() => void handleToggleFavorite()} disabled={busyAction === 'favorite'}>{lot.isFavorite ? '取消收藏' : '收藏'}</AppButton>
                  <div className="flex items-center justify-center rounded-[14px] bg-white/[0.04] text-[11px] text-white/68">{message || (canBid ? '可以出价' : '竞拍已结束')}</div>
                </div>
              </div>
            </div>

            <div className="absolute inset-x-0 bottom-0 border-t border-white/8 bg-[rgba(15,18,28,0.96)] px-4 pb-4 pt-3 backdrop-blur-xl">
              <button type="button" className={`flex h-12 w-full items-center justify-center rounded-[18px] text-[14px] font-semibold text-white ${canBid ? 'bg-primary shadow-[0_10px_24px_rgba(255,45,85,0.32)]' : 'bg-slate-600 shadow-none'}`} onClick={showBidDetails ? () => void handleBid(Number((parseMoney(lot.currentPrice) + Math.max(parseMoney(lot.incrementAmount), 1)).toFixed(2))) : revealBidDetails} disabled={placingBid || isCooling('bid') || (showBidDetails && !canBid)}>
                {placingBid ? '出价中...' : canBid ? '立即出价' : showBidDetails ? '竞拍已结束' : '查看出价'}
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
