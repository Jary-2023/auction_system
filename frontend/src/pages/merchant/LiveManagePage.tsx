import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  CalendarClock,
  Copy,
  Mic,
  MicOff,
  MessageSquareText,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Save,
  Settings2,
  Share2,
  Square,
  Video,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { AppBadge } from '@/components/common/AppBadge';
import { AppButton } from '@/components/common/AppButton';
import { AppCard } from '@/components/common/AppCard';
import { SectionHeader } from '@/components/common/SectionHeader';
import { CameraPreview } from '@/components/user/live/CameraPreview';
import { StatusTag } from '@/components/merchant/StatusTag';
import { resolveAssetUrl } from '@/lib/asset-url';
import {
  ApiRequestError,
  createAuctionAssistantTranscript,
  endAuction,
  getAuctionComments,
  getServerTime,
  pauseAuction,
  sendAuctionComment,
  startAuction,
  transcribeAssistantAudio,
} from '@/lib/api-client';
import { connectSocket, getSocket } from '@/lib/socket';
import { lotService } from '@/services/lotService';
import { liveStreamService } from '@/services/liveStreamService';
import { useLiveManageStore, type LiveRoomRuleForm } from '@/stores/useLiveManageStore';
import type { AuctionComment } from '@/types/interaction';
import type { CreateLiveStreamSessionPayload } from '@/types/live-stream';
import type { MerchantAuction, MerchantLiveRoom } from '@/types/merchant';

interface LiveRoomCreateForm {
  liveRoomId: string;
  title: string;
  description: string;
  coverImageUrl: string;
  scheduledStartTime: string;
  scheduledEndTime: string;
  welcomeMessage: string;
  shareTitle: string;
  autoStartNextLotEnabled: boolean;
  autoStartNextLotDelaySeconds: number;
}

interface ToastState {
  tone: 'success' | 'error';
  text: string;
  actionLabel?: string;
  actionPath?: string;
}

type ModalType = 'create' | 'edit' | 'stream' | 'auction' | null;

interface AuctionRuleForm {
  autoStartNextLotEnabled: boolean;
  autoStartNextLotDelaySeconds: number;
  durationMinutes: number;
  extensionSeconds: number;
  extensionTriggerSeconds: number;
}

const createInitialRoomForm = (): LiveRoomCreateForm => ({
  liveRoomId: '',
  title: '',
  description: '',
  coverImageUrl: '',
  scheduledStartTime: '',
  scheduledEndTime: '',
  welcomeMessage: '',
  shareTitle: '',
  autoStartNextLotEnabled: true,
  autoStartNextLotDelaySeconds: 8,
});

const createDefaultStreamForm = (): CreateLiveStreamSessionPayload => ({
  protocol: 'RTMP',
  resolution: '1280x720',
  videoBitrateKbps: 2500,
  audioBitrateKbps: 128,
  frameRate: 30,
  reconnectPolicy: {
    maxRetries: 6,
    backoffMs: 1500,
  },
});

function toDateTimeInput(value?: string | null) {
  if (!value) return '';
  return new Date(value).toISOString().slice(0, 16);
}

function formatDateTime(value?: string | null) {
  return value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '未设置';
}

function formatDuration(seconds: number) {
  if (!seconds) return '0 秒';
  const minutes = Math.floor(seconds / 60);
  const remainSeconds = seconds % 60;
  if (!minutes) return `${remainSeconds} 秒`;
  return `${minutes} 分 ${remainSeconds} 秒`;
}

function formatMoney(value: number | string | undefined) {
  return `¥${Number(value || 0).toLocaleString('zh-CN')}`;
}

function getRoomStatusLabel(status?: string | null) {
  const normalized = String(status || '').toUpperCase();
  if (normalized === 'LIVE') return '直播中';
  if (normalized === 'ENDED') return '已结束';
  return '待开始';
}

function getAuctionStatusLabel(status?: string | null) {
  const normalized = String(status || '').toUpperCase();
  if (normalized === 'ACTIVE' || normalized === 'EXTENDED') return '竞拍中';
  if (normalized === 'SOLD') return '已卖出';
  if (normalized === 'FAILED') return '流拍';
  if (normalized === 'CANCELLED') return '已结束';
  return '待开始';
}

function buildRuleForm(room: MerchantLiveRoom): LiveRoomRuleForm {
  return {
    title: room.title || '',
    description: room.description || '',
    coverImageUrl: room.coverImageUrl || '',
    scheduledStartTime: toDateTimeInput(room.scheduledStartTime),
    scheduledEndTime: toDateTimeInput(room.scheduledEndTime),
    welcomeMessage: room.welcomeMessage || '',
    ruleSummary: room.ruleSummary || '',
    depositRule: room.depositRule || '',
    shareTitle: room.shareTitle || '',
    autoStartNextLotEnabled: Boolean(room.autoStartNextLotEnabled),
    autoStartNextLotDelaySeconds: Number(room.autoStartNextLotDelaySeconds || 5),
  };
}

function getPreviewImage(room: MerchantLiveRoom | null, auction: MerchantAuction | null) {
  return resolveAssetUrl(auction?.item?.imageUrl)
    || resolveAssetUrl(auction?.item?.imageUrls?.[0])
    || resolveAssetUrl(room?.coverImageUrl)
    || '';
}

function getCurrentAuction(queue: MerchantAuction[]) {
  return queue.find((auction) => ['ACTIVE', 'EXTENDED'].includes(String(auction.status).toUpperCase()))
    || queue.find((auction) => String(auction.status).toUpperCase() === 'SCHEDULED')
    || queue[0]
    || null;
}

function getCountdownPartsFromSeconds(totalSeconds: number) {
  const normalized = Math.max(0, Math.floor(totalSeconds));
  const hours = String(Math.floor(normalized / 3600)).padStart(2, '0');
  const minutes = String(Math.floor((normalized % 3600) / 60)).padStart(2, '0');
  const seconds = String(normalized % 60).padStart(2, '0');
  return [hours, minutes, seconds];
}

function buildAuctionRuleForm(auction: MerchantAuction): AuctionRuleForm {
  return {
    autoStartNextLotEnabled: Boolean(auction.autoStartNextLotEnabled),
    autoStartNextLotDelaySeconds: Math.max(0, Number(auction.autoStartNextLotDelaySeconds || 5)),
    durationMinutes: Math.max(1, Number(auction.durationMinutes || 30)),
    extensionSeconds: Math.max(0, Number(auction.extensionSeconds || 10)),
    extensionTriggerSeconds: Math.max(0, Number(auction.extensionTriggerSeconds || 20)),
  };
}

function getNextLotSwitchSeconds(auction: MerchantAuction | null, serverNow = Date.now()) {
  if (!auction) return 0;
  const normalizedStatus = String(auction.status || '').toUpperCase();
  if (!['ACTIVE', 'EXTENDED'].includes(normalizedStatus)) return 0;
  const endTimeMs = auction.endTime ? new Date(auction.endTime).getTime() : serverNow;
  const switchDelaySeconds = auction.autoStartNextLotEnabled
    ? Math.max(0, Number(auction.autoStartNextLotDelaySeconds || 0))
    : 0;
  const switchAtMs = endTimeMs + switchDelaySeconds * 1000;
  return Math.max(0, Math.floor((switchAtMs - serverNow) / 1000));
}

function getNextLotDelayHelpText(enabled: boolean, seconds: number) {
  if (!enabled) {
    return '当前拍品结束后不会自动切到下一件，需要商家手动开始下一件拍品。';
  }
  return `当前拍品结束后，系统会等待 ${seconds} 秒，再自动切到下一件拍品。`;
}

function getAuctionProgressPercent(auction: MerchantAuction | null, serverNow: number) {
  if (!auction?.startTime || !auction?.endTime) return 0;
  const start = new Date(auction.startTime).getTime();
  const end = new Date(auction.endTime).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  const elapsed = Math.min(Math.max(serverNow - start, 0), end - start);
  return Math.round((elapsed / (end - start)) * 100);
}

function MetricCard(props: { title: string; value: string; hint: string; icon: React.ReactNode }) {
  return (
    <div className="rounded-none border border-border-soft bg-bg-card-soft px-4 py-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs text-text-muted">{props.title}</p>
          <p className="mt-2 text-2xl font-semibold text-text-main">{props.value}</p>
          <p className="mt-2 text-xs text-text-muted">{props.hint}</p>
        </div>
        <div className="grid h-10 w-10 place-items-center border border-border-soft bg-bg-main text-text-main">
          {props.icon}
        </div>
      </div>
    </div>
  );
}

function ModalRow(props: { label: string; children: React.ReactNode; alignStart?: boolean }) {
  return (
    <div className={`grid grid-cols-[92px_minmax(0,1fr)] gap-3 border-b border-black/10 py-2.5 ${props.alignStart ? 'items-start' : 'items-center'}`}>
      <div className="text-[13px] leading-5 text-black/72">{props.label}</div>
      <div className="min-w-0">{props.children}</div>
    </div>
  );
}

function ModalInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`h-9 w-full border-0 border-b border-black/20 bg-transparent px-0 text-[13px] leading-5 text-black outline-none placeholder:text-black/35 ${props.className || ''}`} />;
}

function ModalTextarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`w-full resize-none border-0 border-b border-black/20 bg-transparent px-0 py-1 text-[13px] leading-5 text-black outline-none placeholder:text-black/35 ${props.className || ''}`} />;
}

function ModalDateTimeInput(props: React.InputHTMLAttributes<HTMLInputElement> & { value: string }) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  function handleOpenPicker() {
    const input = inputRef.current;
    if (!input) return;
    if (typeof input.showPicker === 'function') {
      input.showPicker();
      return;
    }
    input.focus();
    input.click();
  }

  return (
    <div className="flex items-center gap-2 border-b border-black/20">
      <input {...props} ref={inputRef} type="datetime-local" className={`h-9 flex-1 border-0 bg-transparent px-0 text-[13px] leading-5 text-black outline-none ${props.className || ''}`} />
      <button type="button" onClick={handleOpenPicker} className="shrink-0 text-black/55 transition hover:text-black" aria-label="选择时间">
        <CalendarClock className="h-4 w-4" />
      </button>
    </div>
  );
}

function Modal(props: { title: string; open: boolean; onClose: () => void; children: React.ReactNode }) {
  if (!props.open) return null;
  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/45 p-3">
      <div className="w-[720px] max-w-full overflow-hidden rounded-[18px] bg-white shadow-[0_22px_56px_rgba(0,0,0,0.24)]">
        <div className="flex items-center justify-between border-b border-black/10 px-6 py-4">
          <h3 className="text-[15px] font-semibold leading-5 text-black">{props.title}</h3>
          <button type="button" onClick={props.onClose} className="text-black/45 transition hover:text-black">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-6 py-4 text-black">{props.children}</div>
      </div>
    </div>
  );
}

export function LiveManagePage() {
  const navigate = useNavigate();
  const rooms = useLiveManageStore((state) => state.rooms);
  const selectedRoomId = useLiveManageStore((state) => state.selectedRoomId);
  const auctionQueue = useLiveManageStore((state) => state.auctionQueue);
  const ruleForm = useLiveManageStore((state) => state.ruleForm);
  const streamMedia = useLiveManageStore((state) => state.streamMedia);
  const streamSession = useLiveManageStore((state) => state.streamSession);
  const playbackRecords = useLiveManageStore((state) => state.playbackRecords);
  const replaceWorkspace = useLiveManageStore((state) => state.replaceWorkspace);
  const setSelectedRoomId = useLiveManageStore((state) => state.setSelectedRoomId);
  const setAuctionQueue = useLiveManageStore((state) => state.setAuctionQueue);
  const setRuleForm = useLiveManageStore((state) => state.setRuleForm);
  const setStreamState = useLiveManageStore((state) => state.setStreamState);
  const moveAuctionQueueItem = useLiveManageStore((state) => state.moveAuctionQueueItem);

  const [createForm, setCreateForm] = useState<LiveRoomCreateForm>(createInitialRoomForm);
  const [streamForm, setStreamForm] = useState<CreateLiveStreamSessionPayload>(createDefaultStreamForm);
  const [latestStreamKey, setLatestStreamKey] = useState('');
  const [dragAuctionId, setDragAuctionId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sorting, setSorting] = useState(false);
  const [streamActionLoading, setStreamActionLoading] = useState<'create' | 'start' | 'heartbeat' | 'stop' | 'end-room' | ''>('');
  const [auctionActionLoading, setAuctionActionLoading] = useState<'start' | 'pause' | 'end' | ''>('');
  const [streamActionMessage, setStreamActionMessage] = useState('');
  const [auctionActionMessage, setAuctionActionMessage] = useState('');
  const [toast, setToast] = useState<ToastState | null>(null);
  const [interactionTab, setInteractionTab] = useState<'comments' | 'bids'>('comments');
  const [comments, setComments] = useState<AuctionComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [assistantCommentText, setAssistantCommentText] = useState('');
  const [sendingComment, setSendingComment] = useState(false);
  const [sendingAssistantComment, setSendingAssistantComment] = useState(false);
  const [assistantListening, setAssistantListening] = useState(false);
  const [assistantSpeechSupported, setAssistantSpeechSupported] = useState(false);
  const [assistantSpeechDraft, setAssistantSpeechDraft] = useState('');
  const [assistantSpeechBusy, setAssistantSpeechBusy] = useState(false);
  const [serverNow, setServerNow] = useState(Date.now());
  const [activeModal, setActiveModal] = useState<ModalType>(null);
  const [editingRoomId, setEditingRoomId] = useState('');
  const [editingAuctionId, setEditingAuctionId] = useState('');
  const [auctionRuleForm, setAuctionRuleForm] = useState<AuctionRuleForm | null>(null);
  const [savingAuctionRule, setSavingAuctionRule] = useState(false);
  const assistantRecorderRef = useRef<MediaRecorder | null>(null);
  const assistantAudioStreamRef = useRef<MediaStream | null>(null);
  const assistantAudioChunksRef = useRef<Blob[]>([]);
  const [cameraPreviewEnabled, setCameraPreviewEnabled] = useState(false);

  const loadServerTime = useCallback(async () => {
    try {
      const result = await getServerTime();
      setServerNow(result.timestamp);
    } catch {
      setServerNow(Date.now());
    }
  }, []);

  useEffect(() => {
    void loadServerTime();
    const tick = window.setInterval(() => setServerNow((current) => current + 1000), 1000);
    const sync = window.setInterval(() => void loadServerTime(), 30000);
    return () => {
      window.clearInterval(tick);
      window.clearInterval(sync);
    };
  }, [loadServerTime]);

  useEffect(() => {
    const supported = typeof navigator !== 'undefined'
      && Boolean(navigator.mediaDevices?.getUserMedia)
      && typeof MediaRecorder !== 'undefined';
    setAssistantSpeechSupported(supported);

    return () => {
      assistantRecorderRef.current?.stop();
      assistantAudioStreamRef.current?.getTracks().forEach((track) => track.stop());
      assistantRecorderRef.current = null;
      assistantAudioStreamRef.current = null;
      assistantAudioChunksRef.current = [];
    };
  }, []);

  const loadStreamSettings = useCallback(async (liveRoomId: string) => {
    const [settingsResult, playbackResult] = await Promise.all([
      liveStreamService.getSettings(liveRoomId),
      liveStreamService.listPlaybackRecords(liveRoomId),
    ]);

    setStreamState({
      streamMedia: settingsResult.data.media,
      streamSession: settingsResult.data.session,
      playbackRecords: playbackResult.data,
    });

    if (settingsResult.data.session) {
      setStreamForm({
        protocol: settingsResult.data.session.protocol,
        resolution: settingsResult.data.session.resolution,
        videoBitrateKbps: settingsResult.data.session.videoBitrateKbps,
        audioBitrateKbps: settingsResult.data.session.audioBitrateKbps,
        frameRate: settingsResult.data.session.frameRate,
        reconnectPolicy: settingsResult.data.session.reconnectPolicy,
      });
    } else {
      setStreamForm(createDefaultStreamForm());
    }
  }, [setStreamState]);

  const refreshSelectedRoom = useCallback(async (liveRoomId: string) => {
    const [roomResult, settingsResult, playbackResult] = await Promise.all([
      lotService.getMerchantLiveRoom(liveRoomId),
      liveStreamService.getSettings(liveRoomId),
      liveStreamService.listPlaybackRecords(liveRoomId),
    ]);

    const nextRoom = roomResult.data;
    const nextRooms = rooms.some((room) => room.liveRoomId === nextRoom.liveRoomId)
      ? rooms.map((room) => (room.liveRoomId === nextRoom.liveRoomId ? nextRoom : room))
      : [nextRoom, ...rooms];

    replaceWorkspace({
      rooms: nextRooms,
      selectedRoomId: nextRoom.liveRoomId,
      ruleForm: buildRuleForm(nextRoom),
      auctionQueue: nextRoom.auctions || [],
      streamMedia: settingsResult.data.media,
      streamSession: settingsResult.data.session,
      playbackRecords: playbackResult.data,
    });
  }, [replaceWorkspace, rooms]);

  const loadRooms = useCallback(async (preferredRoomId?: string) => {
    setLoading(true);
    try {
      const result = await lotService.listMerchantLiveRooms();
      const nextSelectedId = preferredRoomId || selectedRoomId || result.data[0]?.liveRoomId || '';
      const selected = result.data.find((item) => item.liveRoomId === nextSelectedId) || result.data[0] || null;

      replaceWorkspace({
        rooms: result.data,
        selectedRoomId: selected?.liveRoomId || '',
        ruleForm: selected ? buildRuleForm(selected) : null,
        auctionQueue: selected?.auctions || [],
        streamMedia: null,
        streamSession: null,
        playbackRecords: [],
      });

      if (selected?.liveRoomId) {
        await loadStreamSettings(selected.liveRoomId);
      }
    } catch (error) {
      setToast({ tone: 'error', text: error instanceof Error ? error.message : '直播场次加载失败' });
    } finally {
      setLoading(false);
    }
  }, [loadStreamSettings, replaceWorkspace, selectedRoomId]);

  useEffect(() => {
    void loadRooms();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedRoomId) return;
    const room = rooms.find((item) => item.liveRoomId === selectedRoomId) || null;
    if (!room) return;
    setRuleForm(buildRuleForm(room));
    setAuctionQueue(room.auctions || []);
    void loadStreamSettings(room.liveRoomId);
  }, [loadStreamSettings, rooms, selectedRoomId, setAuctionQueue, setRuleForm]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    setCameraPreviewEnabled(false);
  }, [selectedRoomId]);

  const selectedRoom = useMemo(() => rooms.find((item) => item.liveRoomId === selectedRoomId) || null, [rooms, selectedRoomId]);
  const editingRoom = useMemo(() => rooms.find((item) => item.liveRoomId === editingRoomId) || null, [editingRoomId, rooms]);
  const editingAuction = useMemo(() => auctionQueue.find((item) => item.id === editingAuctionId) || null, [auctionQueue, editingAuctionId]);
  const currentAuction = useMemo(() => getCurrentAuction(auctionQueue), [auctionQueue]);
  const currentItem = currentAuction?.item || null;
  const nextLotSwitchSeconds = useMemo(() => getNextLotSwitchSeconds(currentAuction, serverNow), [currentAuction, serverNow]);
  const countdownParts = useMemo(() => getCountdownPartsFromSeconds(nextLotSwitchSeconds), [nextLotSwitchSeconds]);
  const currentAuctionProgress = useMemo(() => getAuctionProgressPercent(currentAuction, serverNow), [currentAuction, serverNow]);
  const roomRealtimeStatus = selectedRoom?.realtime?.status || selectedRoom?.status || 'UPCOMING';

  function buildErrorToast(error: unknown, fallback: string): ToastState {
    if (error instanceof ApiRequestError && ['SELLER_DEPOSIT_REQUIRED', 'SELLER_DEPOSIT_INSUFFICIENT'].includes(error.code || '')) {
      return {
        tone: 'error',
        text: error.message,
        actionLabel: '去补缴保证金',
        actionPath: '/merchant-apply',
      };
    }
    return {
      tone: 'error',
      text: error instanceof Error ? error.message : fallback,
    };
  }

  const loadComments = useCallback(async (auctionId?: string) => {
    if (!auctionId) {
      setComments([]);
      return;
    }
    try {
      const result = await getAuctionComments(auctionId);
      setComments(result);
    } catch {
      setComments([]);
    }
  }, []);

  useEffect(() => {
    void loadComments(currentAuction?.id);
  }, [currentAuction?.id, loadComments]);

  useEffect(() => {
    if (!selectedRoomId || !currentAuction?.id) return;
    const socket = connectSocket();
    socket.emit('auction:join', { auctionId: currentAuction.id });

    const handleAuctionRealtime = () => {
      void refreshSelectedRoom(selectedRoomId);
    };

    socket.on('auction:price_changed', handleAuctionRealtime);
    socket.on('auction:status_changed', handleAuctionRealtime);
    socket.on('auction:result', handleAuctionRealtime);
    socket.on('auction:bid_settled', handleAuctionRealtime);
    socket.on('auction:countdown_sync', handleAuctionRealtime);

    return () => {
      const client = getSocket();
      client.off('auction:price_changed', handleAuctionRealtime);
      client.off('auction:status_changed', handleAuctionRealtime);
      client.off('auction:result', handleAuctionRealtime);
      client.off('auction:bid_settled', handleAuctionRealtime);
      client.off('auction:countdown_sync', handleAuctionRealtime);
    };
  }, [currentAuction?.id, refreshSelectedRoom, selectedRoomId]);

  const stats = useMemo(() => {
    const total = auctionQueue.length;
    const liveCount = auctionQueue.filter((auction) => ['ACTIVE', 'EXTENDED'].includes(String(auction.status).toUpperCase())).length;
    const soldAuctions = auctionQueue.filter((auction) => String(auction.status).toUpperCase() === 'SOLD');
    const soldCount = soldAuctions.length;
    const soldAmount = soldAuctions.reduce((sum, auction) => sum + Number(auction.currentPrice || 0), 0);
    const onlineCount = Number(selectedRoom?.realtime?.onlineCount || 0);
    const likes = Number(selectedRoom?.realtime?.likes || 0);

    return {
      amount: formatMoney(soldAmount),
      amountHint: soldCount ? `已成交 ${soldCount} 件` : '当前场次暂无成交',
      viewers: `${onlineCount}`,
      viewersHint: likes ? `累计点赞 ${likes}` : '当前暂无点赞',
      lots: `${total}`,
      lotsHint: liveCount ? `${liveCount} 件进行中` : '当前无进行中的拍品',
      conversion: total ? `${Math.round((soldCount / total) * 100)}%` : '0%',
      conversionHint: total ? `已成交 ${soldCount} / ${total}` : '当前场次暂无拍品',
    };
  }, [auctionQueue, selectedRoom?.realtime?.likes, selectedRoom?.realtime?.onlineCount]);

  const bidRows = useMemo(
    () => auctionQueue.slice(0, 5).map((auction, index) => ({
      id: auction.id,
      user: `拍品 ${index + 1}`,
      amount: formatMoney(auction.currentPrice || auction.startingPrice),
      time: formatDateTime(auction.startTime),
      leading: index === 0,
    })),
    [auctionQueue],
  );

  async function handleCreateRoom(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreating(true);
    setToast(null);
    try {
      const created = await lotService.createMerchantLiveRoom({
        liveRoomId: createForm.liveRoomId || undefined,
        title: createForm.title,
        description: createForm.description,
        coverImageUrl: createForm.coverImageUrl,
        welcomeMessage: createForm.welcomeMessage,
        ruleSummary: '',
        depositRule: '',
        shareTitle: createForm.shareTitle,
        scheduledStartTime: createForm.scheduledStartTime || null,
        scheduledEndTime: createForm.scheduledEndTime || null,
        autoStartNextLotEnabled: createForm.autoStartNextLotEnabled,
        autoStartNextLotDelaySeconds: Number(createForm.autoStartNextLotDelaySeconds || 5),
      });
      setCreateForm(createInitialRoomForm());
      setActiveModal(null);
      setToast({ tone: 'success', text: '直播间已创建' });
      await loadRooms(created.data.liveRoomId);
    } catch (error) {
      setToast(buildErrorToast(error, '直播间创建失败'));
    } finally {
      setCreating(false);
    }
  }

  async function handleSaveRules(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const targetRoom = editingRoom || selectedRoom;
    if (!targetRoom || !ruleForm) return;
    setSaving(true);
    setToast(null);
    try {
      await lotService.updateMerchantLiveRoom(targetRoom.liveRoomId, {
        title: ruleForm.title,
        description: ruleForm.description,
        coverImageUrl: ruleForm.coverImageUrl,
        scheduledStartTime: ruleForm.scheduledStartTime || null,
        scheduledEndTime: ruleForm.scheduledEndTime || null,
        welcomeMessage: ruleForm.welcomeMessage,
        ruleSummary: ruleForm.ruleSummary,
        depositRule: ruleForm.depositRule,
        shareTitle: ruleForm.shareTitle,
        autoStartNextLotEnabled: ruleForm.autoStartNextLotEnabled,
        autoStartNextLotDelaySeconds: Number(ruleForm.autoStartNextLotDelaySeconds || 5),
      });
      setActiveModal(null);
      setEditingRoomId('');
      setToast({ tone: 'success', text: '直播规则已保存' });
      await loadRooms(targetRoom.liveRoomId);
    } catch (error) {
      setToast({ tone: 'error', text: error instanceof Error ? error.message : '直播规则保存失败' });
    } finally {
      setSaving(false);
    }
  }

  async function handleCancelRoom(liveRoomId: string) {
    setToast(null);
    try {
      await lotService.updateMerchantLiveRoom(liveRoomId, { status: 'ENDED' } as never);
      setToast({ tone: 'success', text: '直播间已取消' });
      await loadRooms(selectedRoomId === liveRoomId ? undefined : selectedRoomId);
    } catch (error) {
      setToast({ tone: 'error', text: error instanceof Error ? error.message : '直播间取消失败' });
    }
  }

  async function handleSaveQueueOrder() {
    if (!selectedRoom || !auctionQueue.length) return;
    setSorting(true);
    setToast(null);
    try {
      await lotService.updateMerchantLiveRoom(selectedRoom.liveRoomId, {
        auctionOrder: auctionQueue.map((item) => item.id),
      } as never);
      setToast({ tone: 'success', text: '拍品顺序已更新' });
      await loadRooms(selectedRoom.liveRoomId);
    } catch (error) {
      setToast({ tone: 'error', text: error instanceof Error ? error.message : '拍品顺序保存失败' });
    } finally {
      setSorting(false);
    }
  }

  async function handleCreateStreamSession() {
    if (!selectedRoom) return;
    setStreamActionLoading('create');
    setStreamActionMessage('');
    setToast(null);
    try {
      const result = await liveStreamService.createSession(selectedRoom.liveRoomId, streamForm);
      setLatestStreamKey(result.data.streamKey || '');
      setStreamState({ streamSession: result.data });
      setStreamActionMessage('已生成推流会话');
      setToast({ tone: 'success', text: '推流会话已生成' });
      await loadStreamSettings(selectedRoom.liveRoomId);
    } catch (error) {
      const message = error instanceof Error ? error.message : '推流会话创建失败';
      setStreamActionMessage(message);
      setToast({ tone: 'error', text: message });
    } finally {
      setStreamActionLoading('');
    }
  }

  async function handleStartStream() {
    if (!selectedRoom || !streamSession) return;
    setStreamActionLoading('start');
    setStreamActionMessage('');
    setToast(null);
    try {
      const result = await liveStreamService.startSession(selectedRoom.liveRoomId, streamSession.id);
      setStreamState({ streamSession: result.data });
      setStreamActionMessage('直播已开始');
      setToast({ tone: 'success', text: '直播已开始' });
      await refreshSelectedRoom(selectedRoom.liveRoomId);
    } catch (error) {
      const message = error instanceof Error ? error.message : '开始直播失败';
      setStreamActionMessage(message);
      setToast({ tone: 'error', text: message });
    } finally {
      setStreamActionLoading('');
    }
  }

  async function handleHeartbeat() {
    if (!selectedRoom || !streamSession) return;
    setStreamActionLoading('heartbeat');
    setStreamActionMessage('');
    setToast(null);
    try {
      const result = await liveStreamService.heartbeatSession(selectedRoom.liveRoomId, streamSession.id, streamForm);
      setStreamState({ streamSession: result.data });
      setStreamActionMessage('心跳已同步');
      setToast({ tone: 'success', text: '心跳已同步' });
      await refreshSelectedRoom(selectedRoom.liveRoomId);
    } catch (error) {
      const message = error instanceof Error ? error.message : '同步心跳失败';
      setStreamActionMessage(message);
      setToast({ tone: 'error', text: message });
    } finally {
      setStreamActionLoading('');
    }
  }

  async function handleStopStream() {
    if (!selectedRoom || !streamSession) return;
    setStreamActionLoading('stop');
    setStreamActionMessage('');
    setToast(null);
    try {
      const result = await liveStreamService.stopSession(selectedRoom.liveRoomId, streamSession.id, {
        title: `${selectedRoom.title} 回放`,
        durationSeconds: streamSession.startedAt ? Math.max(0, Math.floor((Date.now() - new Date(streamSession.startedAt).getTime()) / 1000)) : 0,
        recordingEnabled: true,
        recordingUrl: streamSession.playbackUrl,
      });
      setStreamState({
        streamSession: result.data.session,
        playbackRecords: [result.data.playback, ...playbackRecords],
      });
      setStreamActionMessage('直播已停止');
      setToast({ tone: 'success', text: '直播已停止' });
      await refreshSelectedRoom(selectedRoom.liveRoomId);
    } catch (error) {
      const message = error instanceof Error ? error.message : '停止直播失败';
      setStreamActionMessage(message);
      setToast({ tone: 'error', text: message });
    } finally {
      setStreamActionLoading('');
    }
  }

  async function handleEndLiveRoom() {
    if (!selectedRoom) return;
    setStreamActionLoading('end-room');
    setStreamActionMessage('');
    setToast(null);
    try {
      const result = await liveStreamService.endRoom(selectedRoom.liveRoomId);
      setStreamState({
        streamSession: result.data.streamSession,
        playbackRecords: result.data.playback ? [result.data.playback, ...playbackRecords] : playbackRecords,
      });
      setStreamActionMessage('直播间已结束');
      setToast({ tone: 'success', text: '直播间已结束' });
      await refreshSelectedRoom(selectedRoom.liveRoomId);
    } catch (error) {
      const message = error instanceof Error ? error.message : '结束直播失败';
      setStreamActionMessage(message);
      setToast({ tone: 'error', text: message });
    } finally {
      setStreamActionLoading('');
    }
  }

  async function handleAuctionAction(action: 'start' | 'pause' | 'end') {
    if (!currentAuction) return;
    setAuctionActionLoading(action);
    setAuctionActionMessage('');
    setToast(null);
    try {
      if (action === 'start') {
        await startAuction(currentAuction.id);
        setAuctionActionMessage('拍卖已开始');
      } else if (action === 'pause') {
        await pauseAuction(currentAuction.id);
        setAuctionActionMessage('拍卖已暂停');
      } else {
        await endAuction(currentAuction.id);
        setAuctionActionMessage('拍卖已结束');
      }
      setToast({ tone: 'success', text: action === 'start' ? '拍卖已开始' : action === 'pause' ? '拍卖已暂停' : '拍卖已结束' });
      if (selectedRoom) {
        await refreshSelectedRoom(selectedRoom.liveRoomId);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '拍卖操作失败';
      setAuctionActionMessage(message);
      setToast({ tone: 'error', text: message });
    } finally {
      setAuctionActionLoading('');
    }
  }

  async function handleSendComment() {
    if (!currentAuction || !commentText.trim()) return;
    setSendingComment(true);
    setToast(null);
    try {
      await sendAuctionComment(currentAuction.id, { content: commentText.trim() });
      setCommentText('');
      await loadComments(currentAuction.id);
    } catch (error) {
      setToast({ tone: 'error', text: error instanceof Error ? error.message : '评论发送失败' });
    } finally {
      setSendingComment(false);
    }
  }

  async function handleSendAssistantComment() {
    if (!selectedRoom || !currentAuction || !assistantCommentText.trim()) return;
    setSendingAssistantComment(true);
    setToast(null);
    try {
      await createAuctionAssistantTranscript(selectedRoom.liveRoomId, currentAuction.id, {
        content: assistantCommentText.trim(),
        source: 'merchant_live_input',
      });
      setAssistantCommentText('');
      setToast({ tone: 'success', text: '已写入竞拍助手讲解' });
    } catch (error) {
      setToast({ tone: 'error', text: error instanceof Error ? error.message : '写入竞拍助手讲解失败' });
    } finally {
      setSendingAssistantComment(false);
    }
  }

  async function handleStartAssistantSpeech() {
    if (!assistantSpeechSupported) {
      setToast({ tone: 'error', text: '当前环境不支持麦克风录音' });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
        },
        video: false,
      });

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);

      assistantAudioChunksRef.current = [];
      assistantAudioStreamRef.current = stream;
      assistantRecorderRef.current = recorder;
      setAssistantListening(true);
      setAssistantSpeechDraft('录音中...');
      setToast(null);

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          assistantAudioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        const chunks = assistantAudioChunksRef.current;
        assistantAudioChunksRef.current = [];
        assistantAudioStreamRef.current?.getTracks().forEach((track) => track.stop());
        assistantAudioStreamRef.current = null;
        assistantRecorderRef.current = null;
        setAssistantListening(false);

        if (!chunks.length) {
          setAssistantSpeechDraft('');
          return;
        }

        setAssistantSpeechBusy(true);
        setAssistantSpeechDraft('语音转文字中...');

        try {
          const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
          const formData = new FormData();
          formData.append('file', blob, `assistant-${Date.now()}.webm`);
          const result = await transcribeAssistantAudio(formData);
          const transcript = result.text.trim();
          if (!transcript) {
            setAssistantSpeechDraft('');
            setToast({ tone: 'error', text: '未识别到有效语音内容' });
            return;
          }

          const nextText = [assistantCommentText.trim(), transcript].filter(Boolean).join('\n');
          setAssistantCommentText(nextText);
          setAssistantSpeechDraft(transcript);
          setToast({ tone: 'success', text: '语音已转成文字并填入助手输入框' });
        } catch (error) {
          setAssistantSpeechDraft('');
          setToast({ tone: 'error', text: error instanceof Error ? error.message : '语音转文字失败' });
        } finally {
          setAssistantSpeechBusy(false);
        }
      };

      recorder.start();
    } catch (error) {
      setAssistantListening(false);
      setAssistantSpeechDraft('');
      setToast({ tone: 'error', text: error instanceof Error ? error.message : '麦克风启动失败' });
    }
  }

  function handleStopAssistantSpeech() {
    assistantRecorderRef.current?.stop();
  }

  async function handleCopy(value: string) {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setToast({ tone: 'success', text: '已复制到剪贴板' });
    } catch {
      setToast({ tone: 'error', text: '复制失败' });
    }
  }

  function handleDrop(targetAuctionId: string) {
    if (!dragAuctionId || dragAuctionId === targetAuctionId) return;
    moveAuctionQueueItem(dragAuctionId, targetAuctionId);
    setDragAuctionId(null);
  }

  function openAuctionRuleModal(auction: MerchantAuction) {
    setEditingAuctionId(auction.id);
    setAuctionRuleForm(buildAuctionRuleForm(auction));
    setActiveModal('auction');
  }

  async function handleSaveAuctionRules(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingAuction || !auctionRuleForm || !selectedRoom) return;
    setSavingAuctionRule(true);
    setToast(null);
    try {
      await lotService.updateMerchantAuction(editingAuction.id, {
        autoStartNextLotEnabled: auctionRuleForm.autoStartNextLotEnabled,
        autoStartNextLotDelaySeconds: Number(auctionRuleForm.autoStartNextLotDelaySeconds || 0),
        durationMinutes: Math.max(1, Number(auctionRuleForm.durationMinutes || 1)),
        extensionSeconds: Number(auctionRuleForm.extensionSeconds || 0),
        extensionTriggerSeconds: Number(auctionRuleForm.extensionTriggerSeconds || 0),
      });
      setActiveModal(null);
      setEditingAuctionId('');
      setAuctionRuleForm(null);
      setToast({ tone: 'success', text: '拍品规则已保存' });
      await refreshSelectedRoom(selectedRoom.liveRoomId);
    } catch (error) {
      setToast({ tone: 'error', text: error instanceof Error ? error.message : '拍品规则保存失败' });
    } finally {
      setSavingAuctionRule(false);
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeader eyebrow="Merchant Console" title="直播管理" description="左侧查看直播与拍品队列，右侧集中处理当前拍品、倒计时和互动消息。" />

      {toast ? (
        <div className={`fixed right-6 top-6 z-[10000] max-w-[420px] rounded-[18px] border px-5 py-4 text-sm shadow-[0_18px_42px_rgba(0,0,0,0.18)] backdrop-blur ${toast.tone === 'success' ? 'border-border-soft bg-bg-card-soft/95 text-text-main' : 'border-danger/40 bg-danger/10 text-text-main'}`}>
          <div>{toast.text}</div>
          {toast.actionLabel && toast.actionPath ? (
            <button type="button" className="mt-3 text-xs text-primary" onClick={() => navigate(toast.actionPath || '/')}>
              {toast.actionLabel}
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-3">
        <AppButton
          variant={cameraPreviewEnabled ? 'outline' : 'secondary'}
          className={cameraPreviewEnabled ? 'border-black/15 bg-white text-black hover:bg-black/[0.03]' : undefined}
          onClick={() => setCameraPreviewEnabled((current) => !current)}
          disabled={!selectedRoom}
        >
          {cameraPreviewEnabled ? <CameraOff className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
          {cameraPreviewEnabled ? '关闭摄像头' : '打开摄像头'}
        </AppButton>
        <AppButton
          variant={assistantListening ? 'outline' : 'secondary'}
          className={assistantListening ? 'border-black/15 bg-white text-black hover:bg-black/[0.03]' : undefined}
          onClick={() => {
            if (assistantListening) {
              handleStopAssistantSpeech();
              return;
            }
            void handleStartAssistantSpeech();
          }}
          disabled={!assistantSpeechSupported || assistantSpeechBusy || !selectedRoom}
        >
          {assistantListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          {assistantListening ? '关闭直播麦克风' : '打开直播麦克风'}
        </AppButton>
        <AppButton variant="secondary" onClick={() => setActiveModal('stream')} disabled={!selectedRoom}>
          <Video className="h-4 w-4" />
          推流设置
        </AppButton>
        <AppButton
          variant="secondary"
          onClick={() => {
            if (selectedRoom) {
              setEditingRoomId(selectedRoom.liveRoomId);
              setRuleForm(buildRuleForm(selectedRoom));
              setActiveModal('edit');
            }
          }}
          disabled={!selectedRoom}
        >
          <Settings2 className="h-4 w-4" />
          编辑直播规则
        </AppButton>
        <AppButton onClick={() => setActiveModal('create')}>
          <Play className="h-4 w-4" />
          新建直播间
        </AppButton>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.45fr)_420px]">
        <div className="space-y-4">
          <AppCard
            title="直播画面"
            extra={selectedRoom ? (
              <div className="flex items-center gap-2">
                <AppBadge status={String(roomRealtimeStatus).toLowerCase()}>{getRoomStatusLabel(roomRealtimeStatus)}</AppBadge>
                <span className="text-xs text-text-muted">{selectedRoom.liveRoomId}</span>
              </div>
            ) : null}
          >
            {selectedRoom ? (
              <div className="space-y-4">
                <div className="overflow-hidden border border-border-soft bg-black">
                  <div className="relative aspect-video">
                    <CameraPreview
                      enabled={cameraPreviewEnabled}
                      fallbackImage={getPreviewImage(selectedRoom, currentAuction)}
                      alt={selectedRoom.title}
                      playbackUrl={streamSession?.status === 'LIVE' ? streamSession.playbackUrl : undefined}
                    />
                    <div className="absolute left-4 top-4 flex items-center gap-2">
                      <AppBadge status={String(roomRealtimeStatus).toLowerCase()}>{getRoomStatusLabel(roomRealtimeStatus)}</AppBadge>
                      <span className="border border-white/15 bg-black/50 px-3 py-1 text-xs text-white">在线 {selectedRoom.realtime?.onlineCount ?? 0}</span>
                    </div>
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent p-4 text-white">
                      <p className="text-sm">{selectedRoom.welcomeMessage || '暂无欢迎语'}</p>
                      <p className="mt-1 text-xs text-white/75">{selectedRoom.ruleSummary || selectedRoom.depositRule || '暂无场次说明'}</p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
                  <MetricCard title="在线观众" value={stats.viewers} hint={stats.viewersHint} icon={<Radio className="h-4 w-4" />} />
                  <MetricCard title="成交额" value={stats.amount} hint={stats.amountHint} icon={<Share2 className="h-4 w-4" />} />
                  <MetricCard title="拍品数量" value={stats.lots} hint={stats.lotsHint} icon={<Video className="h-4 w-4" />} />
                  <MetricCard title="转化率" value={stats.conversion} hint={stats.conversionHint} icon={<CalendarClock className="h-4 w-4" />} />
                </div>
              </div>
            ) : (
              <div className="border border-border-soft bg-bg-card-soft px-4 py-4 text-sm text-text-muted">暂无直播间</div>
            )}
          </AppCard>

          <AppCard title="拍品顺序">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-text-muted">拖拽调整拍品顺序后，点击保存同步到直播间。</p>
              <button type="button" onClick={() => void handleSaveQueueOrder()} className="text-sm text-text-main" disabled={sorting}>
                {sorting ? '保存中...' : '保存顺序'}
              </button>
            </div>
            <div className="mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
              {auctionQueue.length ? auctionQueue.map((auction, index) => (
                <div
                  key={auction.id}
                  draggable
                  onDragStart={() => setDragAuctionId(auction.id)}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={() => handleDrop(auction.id)}
                  className="flex items-center gap-3 border border-border-soft bg-bg-card-soft px-3 py-3"
                >
                  <div className="w-6 text-sm text-text-muted">{index + 1}</div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-text-main">{auction.title}</p>
                    <p className="mt-1 text-xs text-text-muted">
                      起拍 {formatMoney(auction.startingPrice)} / 当前 {formatMoney(auction.currentPrice)}
                    </p>
                    <button type="button" className="mt-2 text-xs text-primary" onClick={() => openAuctionRuleModal(auction)}>
                      编辑拍品规则
                    </button>
                  </div>
                  <StatusTag status={auction.status} />
                </div>
              )) : (
                <div className="text-sm text-text-muted">当前场次暂无拍品队列</div>
              )}
            </div>
          </AppCard>
        </div>

        <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <AppCard title="当前拍品">
            {currentAuction && currentItem ? (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold text-text-main">{currentAuction.title}</h3>
                    <p className="mt-1 text-xs text-text-muted">拍品编号：{currentAuction.id}</p>
                  </div>
                  <AppBadge status={String(currentAuction.status).toLowerCase()}>{getAuctionStatusLabel(currentAuction.status)}</AppBadge>
                </div>

                <div className="flex gap-4">
                  <img
                    src={resolveAssetUrl(currentItem.imageUrl) || resolveAssetUrl(currentItem.imageUrls?.[0]) || getPreviewImage(selectedRoom, currentAuction)}
                    alt={currentAuction.title}
                    className="h-28 w-28 border border-border-soft object-cover"
                  />
                  <div className="min-w-0 flex-1 space-y-2 text-sm">
                    <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                      <div><p className="text-xs text-text-muted">规格</p><p className="mt-1 text-text-main">{currentItem.specification || '暂无'}</p></div>
                      <div><p className="text-xs text-text-muted">来源</p><p className="mt-1 text-text-main">{currentItem.source || '暂无'}</p></div>
                      <div><p className="text-xs text-text-muted">年代</p><p className="mt-1 text-text-main">{currentItem.era || '暂无'}</p></div>
                      <div><p className="text-xs text-text-muted">状态</p><p className="mt-1 text-text-main">{getAuctionStatusLabel(currentAuction.status)}</p></div>
                    </div>
                    <div><p className="text-xs text-text-muted">描述</p><p className="mt-1 text-text-main">{currentItem.description || '暂无'}</p></div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="border border-border-soft bg-bg-card-soft px-4 py-3"><p className="text-xs text-text-muted">起拍价</p><p className="mt-2 text-lg font-semibold text-text-main">{formatMoney(currentAuction.startingPrice)}</p></div>
                  <div className="border border-border-soft bg-bg-card-soft px-4 py-3"><p className="text-xs text-text-muted">当前价</p><p className="mt-2 text-lg font-semibold text-text-main">{formatMoney(currentAuction.currentPrice)}</p></div>
                  <div className="border border-border-soft bg-bg-card-soft px-4 py-3"><p className="text-xs text-text-muted">加价幅度</p><p className="mt-2 text-lg font-semibold text-text-main">{formatMoney(currentAuction.incrementAmount)}</p></div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-text-muted"><span>本轮进度</span><span>{currentAuctionProgress}%</span></div>
                  <div className="h-2 overflow-hidden bg-[#2a313d]"><div className="h-full bg-[#8a9099]" style={{ width: `${currentAuctionProgress}%` }} /></div>
                </div>

                <div className="flex items-center justify-between border border-border-soft bg-bg-card-soft px-4 py-3">
                  <span className="text-sm text-text-muted">距离切到下一个拍品</span>
                  <div className="flex items-center gap-2">
                    {countdownParts.map((part, index) => (
                      <div key={`${part}_${index}`} className="flex items-center gap-2">
                        <div className="min-w-10 border border-border-soft bg-bg-main px-2 py-2 text-center text-lg font-semibold text-text-main">{part}</div>
                        {index < 2 ? <span className="text-text-muted">:</span> : null}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="border border-border-soft bg-bg-card-soft px-4 py-3">
                    <p className="text-xs text-text-muted">切拍延迟</p>
                    <p className="mt-2 text-lg font-semibold text-text-main">{Number(currentAuction.autoStartNextLotDelaySeconds || 0)} 秒</p>
                  </div>
                  <div className="border border-border-soft bg-bg-card-soft px-4 py-3">
                    <p className="text-xs text-text-muted">触发延时阈值</p>
                    <p className="mt-2 text-lg font-semibold text-text-main">{Number(currentAuction.extensionTriggerSeconds || 0)} 秒</p>
                  </div>
                  <div className="border border-border-soft bg-bg-card-soft px-4 py-3">
                    <p className="text-xs text-text-muted">每次延长</p>
                    <p className="mt-2 text-lg font-semibold text-text-main">{Number(currentAuction.extensionSeconds || 0)} 秒</p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <AppButton className="h-11" disabled={auctionActionLoading !== ''} onClick={() => void handleAuctionAction('start')}><Play className="h-4 w-4" />{auctionActionLoading === 'start' ? '处理中...' : '开始拍卖'}</AppButton>
                  <AppButton variant="secondary" className="h-11" disabled={auctionActionLoading !== ''} onClick={() => void handleAuctionAction('pause')}><Pause className="h-4 w-4" />{auctionActionLoading === 'pause' ? '处理中...' : '暂停拍卖'}</AppButton>
                  <AppButton variant="outline" className="h-11 border-border-soft text-text-main" disabled={auctionActionLoading !== ''} onClick={() => void handleAuctionAction('end')}><Square className="h-4 w-4" />{auctionActionLoading === 'end' ? '处理中...' : '结束拍卖'}</AppButton>
                </div>
                <AppButton variant="secondary" className="h-11 w-full" onClick={() => openAuctionRuleModal(currentAuction)}>
                  <Settings2 className="h-4 w-4" />
                  编辑当前拍品规则
                </AppButton>
                {auctionActionMessage ? <p className="text-sm text-text-muted">{auctionActionMessage}</p> : null}
              </div>
            ) : (
              <div className="border border-border-soft bg-bg-card-soft px-4 py-4 text-sm text-text-muted">当前暂无拍品</div>
            )}
          </AppCard>

          <AppCard title="评论与互动">
            <div className="flex items-center gap-5 border-b border-border-soft pb-3">
              <button type="button" onClick={() => setInteractionTab('comments')} className={`text-sm ${interactionTab === 'comments' ? 'text-text-main' : 'text-text-muted'}`}>实时评论</button>
              <button type="button" onClick={() => setInteractionTab('bids')} className={`text-sm ${interactionTab === 'bids' ? 'text-text-main' : 'text-text-muted'}`}>拍品动态</button>
              <div className="ml-auto flex items-center gap-4 text-xs text-text-muted">
                <span>在线 {selectedRoom?.realtime?.onlineCount ?? 0}</span>
                <span>点赞 {selectedRoom?.realtime?.likes ?? 0}</span>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {interactionTab === 'comments' ? comments.map((row) => (
                <div key={row.id} className="border-b border-border-soft pb-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-medium text-text-main">{row.user?.name || '匿名用户'}</span>
                    <span className="text-xs text-text-muted">{formatDateTime(row.createdAt)}</span>
                  </div>
                  <p className="mt-2 text-sm text-text-sub">{row.content}</p>
                </div>
              )) : bidRows.map((row) => (
                <div key={row.id} className="border-b border-border-soft pb-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-medium text-text-main">{row.user}</span>
                    <span className="text-xs text-text-muted">{row.time}</span>
                  </div>
                  <div className="mt-2 flex items-center justify-between">
                    <span className="text-sm text-text-main">{row.amount}</span>
                    {row.leading ? <span className="text-xs text-text-muted">当前领先</span> : null}
                  </div>
                </div>
              ))}
              {interactionTab === 'comments' && !comments.length ? <div className="text-sm text-text-muted">当前暂无评论</div> : null}
            </div>

            <div className="mt-4 space-y-3">
              <div className="flex items-center gap-3">
                <input
                  value={commentText}
                  onChange={(event) => setCommentText(event.target.value)}
                  className="h-11 flex-1 rounded-none border border-border-soft bg-bg-card-soft px-3 text-sm text-text-main outline-none"
                  placeholder="输入直播评论"
                />
                <AppButton className="h-11 px-5" disabled={sendingComment || !currentAuction} onClick={() => void handleSendComment()}>
                  <MessageSquareText className="h-4 w-4" />
                  {sendingComment ? '发送中...' : '发送评论'}
                </AppButton>
              </div>
              <div className="flex items-center gap-3">
                <input
                  value={assistantCommentText}
                  onChange={(event) => setAssistantCommentText(event.target.value)}
                  className="h-11 flex-1 rounded-none border border-border-soft bg-bg-card-soft px-3 text-sm text-text-main outline-none"
                  placeholder="输入主播讲解，写给竞拍助手"
                />
                <AppButton
                  variant={assistantListening ? 'outline' : 'secondary'}
                  className={`h-11 px-5 ${assistantListening ? 'border-black/15 bg-white text-black hover:bg-black/[0.03]' : ''}`}
                  disabled={!assistantSpeechSupported || assistantSpeechBusy || !selectedRoom}
                  onClick={() => {
                    if (assistantListening) {
                      handleStopAssistantSpeech();
                      return;
                    }
                    void handleStartAssistantSpeech();
                  }}
                >
                  {assistantListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  {assistantListening ? '关闭麦克风' : '打开麦克风'}
                </AppButton>
                <AppButton
                  variant="secondary"
                  className="h-11 px-5"
                  disabled={sendingAssistantComment || !currentAuction || !selectedRoom}
                  onClick={() => void handleSendAssistantComment()}
                >
                  <MessageSquareText className="h-4 w-4" />
                  {sendingAssistantComment ? '写入中...' : '给助手说'}
                </AppButton>
              </div>
              {assistantSpeechDraft ? <div className="text-xs text-text-muted">{assistantSpeechDraft}</div> : null}
            </div>
          </AppCard>
        </div>
      </div>

      <AppCard title="直播间列表">
        {loading ? (
          <div className="text-sm text-text-muted">正在加载直播间...</div>
        ) : rooms.length ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {rooms.map((room) => {
              const active = room.liveRoomId === selectedRoomId;
              return (
                <div key={room.liveRoomId} className={`border px-4 py-4 ${active ? 'border-text-main bg-bg-main' : 'border-border-soft bg-bg-card-soft'}`}>
                  <button type="button" onClick={() => setSelectedRoomId(room.liveRoomId)} className="w-full text-left">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-text-main">{room.title}</p>
                        <p className="mt-1 truncate text-xs text-text-muted">{room.liveRoomId}</p>
                      </div>
                      <StatusTag status={room.realtime?.status || room.status} />
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-text-muted">
                      <span>拍品 {room.auctionCount}</span>
                      <span>{getRoomStatusLabel(room.realtime?.status || room.status)}</span>
                      <span>{formatDateTime(room.scheduledStartTime)}</span>
                      <span>{room.autoStartNextLotEnabled ? `自动切拍 ${room.autoStartNextLotDelaySeconds}s` : '手动切拍'}</span>
                    </div>
                  </button>
                  <div className="mt-4 flex items-center gap-3 border-t border-border-soft pt-3">
                    <button
                      type="button"
                      className="text-sm text-text-main"
                      onClick={() => {
                        setSelectedRoomId(room.liveRoomId);
                        setEditingRoomId(room.liveRoomId);
                        setRuleForm(buildRuleForm(room));
                        setActiveModal('edit');
                      }}
                    >
                      编辑
                    </button>
                    <button type="button" className="text-sm text-text-muted" onClick={() => void handleCancelRoom(room.liveRoomId)}>
                      取消
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-sm text-text-muted">暂无直播间</div>
        )}
      </AppCard>

      <Modal title="新建直播间" open={activeModal === 'create'} onClose={() => setActiveModal(null)}>
        <form onSubmit={handleCreateRoom}>
          <ModalRow label="直播标题">
            <ModalInput value={createForm.title} onChange={(event) => setCreateForm((prev) => ({ ...prev, title: event.target.value }))} placeholder="输入直播标题" required />
          </ModalRow>
          <ModalRow label="直播间 ID">
            <ModalInput value={createForm.liveRoomId} onChange={(event) => setCreateForm((prev) => ({ ...prev, liveRoomId: event.target.value }))} placeholder="可留空自动生成" />
          </ModalRow>
          <ModalRow label="直播简介" alignStart>
            <ModalTextarea value={createForm.description} onChange={(event) => setCreateForm((prev) => ({ ...prev, description: event.target.value }))} rows={3} placeholder="输入直播简介" />
          </ModalRow>
          <ModalRow label="开始时间">
            <ModalDateTimeInput value={createForm.scheduledStartTime} onChange={(event) => setCreateForm((prev) => ({ ...prev, scheduledStartTime: event.target.value }))} />
          </ModalRow>
          <ModalRow label="结束时间">
            <ModalDateTimeInput value={createForm.scheduledEndTime} onChange={(event) => setCreateForm((prev) => ({ ...prev, scheduledEndTime: event.target.value }))} />
          </ModalRow>
          <ModalRow label="欢迎语" alignStart>
            <ModalTextarea value={createForm.welcomeMessage} onChange={(event) => setCreateForm((prev) => ({ ...prev, welcomeMessage: event.target.value }))} rows={2} placeholder="输入欢迎语" />
          </ModalRow>
          <ModalRow label="自动切拍">
            <div className="flex items-center gap-6">
              <label className="inline-flex items-center gap-2 text-sm text-black">
                <input type="checkbox" checked={createForm.autoStartNextLotEnabled} onChange={(event) => setCreateForm((prev) => ({ ...prev, autoStartNextLotEnabled: event.target.checked }))} />
                开启
              </label>
              <ModalInput type="number" min={1} value={String(createForm.autoStartNextLotDelaySeconds || 5)} onChange={(event) => setCreateForm((prev) => ({ ...prev, autoStartNextLotDelaySeconds: Number(event.target.value || 1) }))} placeholder="延迟秒数" className="max-w-[160px]" />
            </div>
          </ModalRow>
          <div className="flex justify-end gap-2 py-2">
            <AppButton type="button" variant="outline" className="border-black/15 bg-white text-black hover:bg-black/[0.03]" onClick={() => setActiveModal(null)}>取消</AppButton>
            <AppButton type="submit" disabled={creating}>{creating ? '创建中...' : '创建直播间'}</AppButton>
          </div>
        </form>
      </Modal>

      <Modal title="编辑直播规则" open={activeModal === 'edit'} onClose={() => { setActiveModal(null); setEditingRoomId(''); }}>
        {!editingRoom || !ruleForm ? (
          <div className="py-6 text-sm text-black/55">请先选择直播间</div>
        ) : (
          <form onSubmit={handleSaveRules}>
            <ModalRow label="直播标题">
              <ModalInput value={ruleForm.title} onChange={(event) => setRuleForm({ ...ruleForm, title: event.target.value })} placeholder="输入直播标题" />
            </ModalRow>
            <ModalRow label="直播简介" alignStart>
              <ModalTextarea value={ruleForm.description} onChange={(event) => setRuleForm({ ...ruleForm, description: event.target.value })} rows={3} placeholder="输入直播简介" />
            </ModalRow>
            <ModalRow label="封面图 URL">
              <ModalInput value={ruleForm.coverImageUrl} onChange={(event) => setRuleForm({ ...ruleForm, coverImageUrl: event.target.value })} placeholder="输入封面图 URL" />
            </ModalRow>
            <ModalRow label="开始时间">
              <ModalDateTimeInput value={ruleForm.scheduledStartTime} onChange={(event) => setRuleForm({ ...ruleForm, scheduledStartTime: event.target.value })} />
            </ModalRow>
            <ModalRow label="结束时间">
              <ModalDateTimeInput value={ruleForm.scheduledEndTime} onChange={(event) => setRuleForm({ ...ruleForm, scheduledEndTime: event.target.value })} />
            </ModalRow>
            <ModalRow label="欢迎语" alignStart>
              <ModalTextarea value={ruleForm.welcomeMessage} onChange={(event) => setRuleForm({ ...ruleForm, welcomeMessage: event.target.value })} rows={2} placeholder="输入欢迎语" />
            </ModalRow>
            <ModalRow label="场次说明" alignStart>
              <ModalTextarea value={ruleForm.ruleSummary} onChange={(event) => setRuleForm({ ...ruleForm, ruleSummary: event.target.value })} rows={2} placeholder="输入场次说明" />
            </ModalRow>
            <ModalRow label="保障说明" alignStart>
              <ModalTextarea value={ruleForm.depositRule} onChange={(event) => setRuleForm({ ...ruleForm, depositRule: event.target.value })} rows={2} placeholder="输入保证金或保障说明" />
            </ModalRow>
            <ModalRow label="分享标题">
              <ModalInput value={ruleForm.shareTitle} onChange={(event) => setRuleForm({ ...ruleForm, shareTitle: event.target.value })} placeholder="输入分享标题" />
            </ModalRow>
            <ModalRow label="自动切拍">
              <div className="flex items-center gap-6">
                <label className="inline-flex items-center gap-2 text-sm text-black">
                  <input type="checkbox" checked={ruleForm.autoStartNextLotEnabled} onChange={(event) => setRuleForm({ ...ruleForm, autoStartNextLotEnabled: event.target.checked })} />
                  开启
                </label>
                <ModalInput type="number" min={1} value={String(ruleForm.autoStartNextLotDelaySeconds || 5)} onChange={(event) => setRuleForm({ ...ruleForm, autoStartNextLotDelaySeconds: Number(event.target.value || 1) })} placeholder="延迟秒数" className="max-w-[160px]" />
              </div>
            </ModalRow>
            <div className="flex justify-end gap-2 py-2">
              <AppButton type="button" variant="outline" className="border-black/15 bg-white text-black hover:bg-black/[0.03]" onClick={() => { setActiveModal(null); setEditingRoomId(''); }}>取消</AppButton>
              <AppButton type="submit" disabled={saving}><Save className="h-4 w-4" />{saving ? '保存中...' : '保存规则'}</AppButton>
            </div>
          </form>
        )}
      </Modal>

      <Modal title="推流设置" open={activeModal === 'stream'} onClose={() => setActiveModal(null)}>
        {!selectedRoom ? (
          <div className="py-6 text-sm text-black/55">请先选择直播间</div>
        ) : (
          <div>
            <ModalRow label="推流状态">
              <div className="flex items-center justify-between">
                <StatusTag status={streamSession?.status || 'draft'} />
                {streamActionMessage ? <span className="text-xs text-black/55">{streamActionMessage}</span> : null}
              </div>
            </ModalRow>
            <ModalRow label="推流地址" alignStart>
              <div>
                <div className="break-all text-sm text-black">{streamSession?.ingestUrl || streamMedia?.ingestBaseUrl || '未生成'}</div>
                {(streamSession?.ingestUrl || streamMedia?.ingestBaseUrl) ? <button type="button" onClick={() => void handleCopy(streamSession?.ingestUrl || streamMedia?.ingestBaseUrl || '')} className="mt-2 inline-flex items-center gap-1 text-xs text-black/55"><Copy className="h-3 w-3" />复制推流地址</button> : null}
              </div>
            </ModalRow>
            <ModalRow label="Stream Key" alignStart>
              <div>
                <div className="break-all text-sm text-black">{latestStreamKey || streamSession?.streamKeyMasked || '未生成'}</div>
                {latestStreamKey ? <button type="button" onClick={() => void handleCopy(latestStreamKey)} className="mt-2 inline-flex items-center gap-1 text-xs text-black/55"><Copy className="h-3 w-3" />复制 Stream Key</button> : null}
              </div>
            </ModalRow>
            <ModalRow label="分辨率">
              <ModalInput value={String(streamForm.resolution || '')} onChange={(event) => setStreamForm((prev) => ({ ...prev, resolution: event.target.value }))} placeholder="输入分辨率" />
            </ModalRow>
            <ModalRow label="帧率">
              <ModalInput value={String(streamForm.frameRate || '')} onChange={(event) => setStreamForm((prev) => ({ ...prev, frameRate: Number(event.target.value || 0) }))} placeholder="输入帧率" />
            </ModalRow>
            <ModalRow label="视频码率">
              <ModalInput value={String(streamForm.videoBitrateKbps || '')} onChange={(event) => setStreamForm((prev) => ({ ...prev, videoBitrateKbps: Number(event.target.value || 0) }))} placeholder="输入视频码率" />
            </ModalRow>
            <ModalRow label="音频码率">
              <ModalInput value={String(streamForm.audioBitrateKbps || '')} onChange={(event) => setStreamForm((prev) => ({ ...prev, audioBitrateKbps: Number(event.target.value || 0) }))} placeholder="输入音频码率" />
            </ModalRow>
            <ModalRow label="推流操作">
              <div className="grid grid-cols-2 gap-1.5">
                <AppButton onClick={() => void handleCreateStreamSession()} disabled={streamActionLoading !== ''}><Video className="h-4 w-4" />生成推流</AppButton>
                <AppButton variant="secondary" onClick={() => void handleStartStream()} disabled={!streamSession || streamActionLoading !== ''}><Play className="h-4 w-4" />开始直播</AppButton>
                <AppButton variant="secondary" onClick={() => void handleHeartbeat()} disabled={!streamSession || streamActionLoading !== ''}><RotateCcw className="h-4 w-4" />同步心跳</AppButton>
                <AppButton variant="outline" className="border-black/15 bg-white text-black hover:bg-black/[0.03]" onClick={() => void handleStopStream()} disabled={!streamSession || streamActionLoading !== ''}><Square className="h-4 w-4" />停止直播</AppButton>
                <AppButton variant="outline" className="border-red-200 bg-white text-red-600 hover:bg-red-50" onClick={() => void handleEndLiveRoom()} disabled={streamActionLoading !== ''}><X className="h-4 w-4" />结束直播</AppButton>
              </div>
            </ModalRow>
            <div className="py-5">
              <div className="pb-3 text-sm text-black/70">回放记录</div>
              <div className="space-y-3">
                {playbackRecords.length ? playbackRecords.map((record) => (
                  <div key={record.id} className="border-b border-black/10 pb-3 text-sm text-black">
                    <div className="flex items-center justify-between gap-3">
                      <p className="font-medium">{record.title}</p>
                      <StatusTag status={record.status} />
                    </div>
                    <div className="mt-2 space-y-1 text-xs text-black/55">
                      <p>时长：{formatDuration(record.durationSeconds)}</p>
                      <p>开始：{formatDateTime(record.startedAt)}</p>
                      <p>结束：{formatDateTime(record.endedAt)}</p>
                    </div>
                  </div>
                )) : <div className="text-sm text-black/55">暂无回放记录</div>}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <Modal title="编辑拍品规则" open={activeModal === 'auction'} onClose={() => { setActiveModal(null); setEditingAuctionId(''); setAuctionRuleForm(null); }}>
        {!editingAuction || !auctionRuleForm ? (
          <div className="py-6 text-sm text-black/55">请先选择拍品</div>
        ) : (
          <form onSubmit={handleSaveAuctionRules}>
            <ModalRow label="拍品标题">
              <div className="text-[13px] leading-5 text-black">{editingAuction.title}</div>
            </ModalRow>
            <ModalRow label="自动切拍">
              <label className="inline-flex items-center gap-2 text-sm text-black">
                <input
                  type="checkbox"
                  checked={auctionRuleForm.autoStartNextLotEnabled}
                  onChange={(event) => setAuctionRuleForm({ ...auctionRuleForm, autoStartNextLotEnabled: event.target.checked })}
                />
                开启
              </label>
            </ModalRow>
            <ModalRow label="切拍延迟秒数">
              <ModalInput
                type="number"
                min={0}
                value={String(auctionRuleForm.autoStartNextLotDelaySeconds)}
                onChange={(event) => setAuctionRuleForm({ ...auctionRuleForm, autoStartNextLotDelaySeconds: Math.max(0, Number(event.target.value || 0)) })}
                placeholder="当前拍品结束后，延迟多少秒切到下一个拍品"
              />
            </ModalRow>
            <ModalRow label="拍卖时长（分钟）">
              <ModalInput
                type="number"
                min={1}
                value={String(auctionRuleForm.durationMinutes)}
                onChange={(event) => setAuctionRuleForm({ ...auctionRuleForm, durationMinutes: Math.max(1, Number(event.target.value || 1)) })}
                placeholder="点击开始后，当前拍品持续拍卖多少分钟"
              />
            </ModalRow>
            <ModalRow label="触发延时阈值">
              <ModalInput
                type="number"
                min={0}
                value={String(auctionRuleForm.extensionTriggerSeconds)}
                onChange={(event) => setAuctionRuleForm({ ...auctionRuleForm, extensionTriggerSeconds: Math.max(0, Number(event.target.value || 0)) })}
                placeholder="剩余多少秒内出价会触发延时"
              />
            </ModalRow>
            <ModalRow label="每次延长秒数">
              <ModalInput
                type="number"
                min={0}
                value={String(auctionRuleForm.extensionSeconds)}
                onChange={(event) => setAuctionRuleForm({ ...auctionRuleForm, extensionSeconds: Math.max(0, Number(event.target.value || 0)) })}
                placeholder="触发延时后，每次顺延多少秒"
              />
            </ModalRow>
            <div className="flex justify-end gap-2 py-2">
              <AppButton type="button" variant="outline" className="border-black/15 bg-white text-black hover:bg-black/[0.03]" onClick={() => { setActiveModal(null); setEditingAuctionId(''); setAuctionRuleForm(null); }}>
                取消
              </AppButton>
              <AppButton type="submit" disabled={savingAuctionRule}>
                <Save className="h-4 w-4" />
                {savingAuctionRule ? '保存中...' : '保存拍品规则'}
              </AppButton>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

export default LiveManagePage;
