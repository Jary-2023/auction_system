import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PackagePlus, RotateCcw, Save, Search, Upload, X } from 'lucide-react';
import { AppButton } from '@/components/common/AppButton';
import { AppCard } from '@/components/common/AppCard';
import { SectionHeader } from '@/components/common/SectionHeader';
import { DataTable } from '@/components/merchant/DataTable';
import { resolveAssetUrl } from '@/lib/asset-url';
import { lotService } from '@/services/lotService';
import { useMerchantWorkspaceStore, type RoomAuctionRow } from '@/stores/useMerchantWorkspaceStore';
import type { TableColumn } from '@/types/common';
import type { MerchantAuction, MerchantItem, MerchantLiveRoom } from '@/types/merchant';

interface ItemFormState {
  name: string;
  category: string;
  imageUrls: string[];
  description: string;
  source: string;
  era: string;
  specification: string;
  inventory: number;
}

interface UploadAuctionFormState {
  liveRoomId: string;
  title: string;
  startingPrice: number;
  incrementAmount: number;
  buyoutPrice: number;
  lotOrder: number;
  durationMinutes: number;
  extensionSeconds: number;
  extensionTriggerSeconds: number;
  autoStartNextLotDelaySeconds: number;
}

interface ItemModalState {
  open: boolean;
  mode: 'create' | 'edit';
  itemId?: string;
  form: ItemFormState;
}

interface UploadModalState {
  open: boolean;
  item: MerchantItem | null;
  auction: MerchantAuction | null;
  form: UploadAuctionFormState;
}

interface PreviewModalState {
  open: boolean;
  item: MerchantItem | null;
}

interface CameraModalState {
  open: boolean;
}

interface ItemRow extends MerchantItem {
  currentAuction: MerchantAuction | null;
  displayAuction: MerchantAuction | null;
}

const MAX_UPLOAD_IMAGE_SIZE_BYTES = 3 * 1024 * 1024;
const DEFAULT_ITEM_CATEGORY = '其他';
const DISPLAY_AUCTION_PRIORITY = ['ACTIVE', 'EXTENDED', 'PAUSED', 'SCHEDULED', 'SOLD', 'FAILED', 'CANCELLED', 'DRAFT'];

function createInitialItemForm(): ItemFormState {
  return {
    name: '',
    category: DEFAULT_ITEM_CATEGORY,
    imageUrls: [],
    description: '',
    source: '',
    era: '',
    specification: '',
    inventory: 1,
  };
}

function createInitialUploadForm(): UploadAuctionFormState {
  return {
    liveRoomId: '',
    title: '',
    startingPrice: 1000,
    incrementAmount: 1,
    buyoutPrice: 0,
    lotOrder: 1,
    durationMinutes: 30,
    extensionSeconds: 10,
    extensionTriggerSeconds: 20,
    autoStartNextLotDelaySeconds: 5,
  };
}

function createInitialItemModalState(): ItemModalState {
  return {
    open: false,
    mode: 'create',
    form: createInitialItemForm(),
  };
}

function createInitialUploadModalState(): UploadModalState {
  return {
    open: false,
    item: null,
    auction: null,
    form: createInitialUploadForm(),
  };
}

function createInitialPreviewModalState(): PreviewModalState {
  return {
    open: false,
    item: null,
  };
}

function createInitialCameraModalState(): CameraModalState {
  return {
    open: false,
  };
}

function buildItemForm(item: MerchantItem): ItemFormState {
  const imageUrls = item.imageUrls?.length ? item.imageUrls : item.imageUrl ? [item.imageUrl] : [];
  return {
    name: item.name || '',
    category: item.category || DEFAULT_ITEM_CATEGORY,
    imageUrls,
    description: item.description || '',
    source: item.source || '',
    era: item.era || '',
    specification: item.specification || '',
    inventory: Math.max(1, Number(item.inventory || 1)),
  };
}

function buildAuctionSchedule(room: MerchantLiveRoom | null, lotOrder: number, durationMinutes: number) {
  const roomStart = room?.scheduledStartTime ? new Date(room.scheduledStartTime) : new Date(Date.now() + 5 * 60 * 1000);
  const safeOrder = Math.max(1, Number(lotOrder || 1));
  const startTime = new Date(roomStart.getTime() + (safeOrder - 1) * 30 * 60 * 1000);
  const endTime = new Date(startTime.getTime() + Math.max(1, Number(durationMinutes || 30)) * 60 * 1000);
  return {
    startTime: startTime.toISOString(),
    endTime: endTime.toISOString(),
  };
}

function buildUploadForm(item: MerchantItem, rooms: MerchantLiveRoom[], selectedRoomId: string, auction?: MerchantAuction | null): UploadAuctionFormState {
  const room = rooms.find((entry) => entry.liveRoomId === (auction?.liveRoomId || selectedRoomId)) || rooms[0] || null;
  return {
    liveRoomId: auction?.liveRoomId || room?.liveRoomId || '',
    title: auction?.title || `${item.name} 竞拍`,
    startingPrice: Number(auction?.startingPrice || 1000),
    incrementAmount: Math.max(1, Number(auction?.incrementAmount || 1)),
    buyoutPrice: Number(auction?.ceilingPrice || 0),
    lotOrder: Number(auction?.lotOrder || (room?.auctions?.length || 0) + 1 || 1),
    durationMinutes: Math.max(1, Number(auction?.durationMinutes || 30)),
    extensionSeconds: Math.max(0, Number(auction?.extensionSeconds || 10)),
    extensionTriggerSeconds: Math.max(0, Number(auction?.extensionTriggerSeconds || 20)),
    autoStartNextLotDelaySeconds: Math.max(0, Number(auction?.autoStartNextLotDelaySeconds || 5)),
  };
}

function getItemImages(item: MerchantItem | null) {
  const images = item?.imageUrls?.length ? item.imageUrls : item?.imageUrl ? [item.imageUrl] : [];
  return images.map((image) => resolveAssetUrl(image)).filter(Boolean) as string[];
}

async function toBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('图片读取失败'));
    reader.readAsDataURL(file);
  });
}

function overlayRoot() {
  return typeof document !== 'undefined' ? document.body : null;
}

function formatDateTime(value?: string | null) {
  return value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '--';
}

function formatMoney(value?: number | string | null) {
  if (value === undefined || value === null || value === '') return '--';
  return `¥ ${Number(value).toLocaleString('zh-CN')}`;
}

function formatAuctionStatus(status?: string | null) {
  switch (String(status || '').toUpperCase()) {
    case 'ACTIVE':
    case 'EXTENDED':
      return '拍卖中';
    case 'SCHEDULED':
      return '待开拍';
    case 'PAUSED':
      return '已暂停';
    case 'SOLD':
      return '已卖出';
    case 'FAILED':
      return '流拍';
    case 'CANCELLED':
      return '已结束';
    case 'DRAFT':
      return '草稿';
    default:
      return status || '-';
  }
}

function reviewLabel(status?: string | null) {
  switch (String(status || '').toLowerCase()) {
    case 'approved':
      return '已审核';
    case 'rejected':
      return '已驳回';
    case 'draft':
      return '草稿';
    default:
      return status || '-';
  }
}

function statusTone(status: string) {
  switch (status) {
    case '拍卖中':
      return 'border-green/30 bg-green/10 text-green';
    case '待开拍':
      return 'border-blue-500/30 bg-blue-500/10 text-blue-300';
    case '已卖出':
      return 'border-gold/30 bg-gold/10 text-gold';
    case '流拍':
      return 'border-slate-500/25 bg-slate-500/10 text-slate-300';
    case '已审核':
      return 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300';
    case '已驳回':
      return 'border-red-500/25 bg-red-500/10 text-red-300';
    case '草稿':
      return 'border-white/15 bg-white/5 text-text-sub';
    default:
      return 'border-white/15 bg-white/5 text-text-sub';
  }
}

function getDisplayAuction(auctions: MerchantAuction[]) {
  if (!auctions.length) return null;
  const byLatest = [...auctions].sort((left, right) => {
    const updatedDiff = new Date(right.endTime || 0).getTime() - new Date(left.endTime || 0).getTime();
    if (updatedDiff !== 0) {
      return updatedDiff;
    }
    return Number(right.id) - Number(left.id);
  });

  const soldAuction = byLatest.find((auction) => String(auction.status || '').toUpperCase() === 'SOLD');
  if (soldAuction) return soldAuction;

  const sorted = [...auctions].sort((left, right) => {
    const leftPriority = DISPLAY_AUCTION_PRIORITY.indexOf(String(left.status || '').toUpperCase());
    const rightPriority = DISPLAY_AUCTION_PRIORITY.indexOf(String(right.status || '').toUpperCase());
    if (leftPriority !== rightPriority) {
      return (leftPriority === -1 ? Number.MAX_SAFE_INTEGER : leftPriority) - (rightPriority === -1 ? Number.MAX_SAFE_INTEGER : rightPriority);
    }
    const updatedDiff = new Date(right.endTime || 0).getTime() - new Date(left.endTime || 0).getTime();
    if (updatedDiff !== 0) {
      return updatedDiff;
    }
    return Number(right.id) - Number(left.id);
  });
  return sorted[0] || null;
}

function getDisplayStatusCode(item: ItemRow) {
  return item.displayAuction
    ? String(item.displayAuction.status || '').toUpperCase()
    : String(item.reviewStatus || '').toUpperCase();
}

function SummaryCard(props: { title: string; value: string; subtext: string }) {
  return (
    <div className="rounded-[18px] border border-border-soft bg-[#101725] p-4">
      <p className="text-sm text-text-muted">{props.title}</p>
      <p className="mt-3 text-[28px] font-semibold leading-none text-text-main">{props.value}</p>
      <p className="mt-2 text-xs text-text-muted">{props.subtext}</p>
    </div>
  );
}

function Modal(props: {
  open: boolean;
  title: string;
  description?: string;
  maxWidthClass?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const root = overlayRoot();
  if (!root || !props.open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/72 px-4 py-6 backdrop-blur-sm" onClick={props.onClose}>
      <div className={`w-full ${props.maxWidthClass || 'max-w-4xl'} rounded-[24px] bg-bg-card p-6 shadow-card surface-border`} onClick={(event) => event.stopPropagation()}>
        <div className="mb-5 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-text-main">{props.title}</h2>
            {props.description ? <p className="mt-1 text-sm text-text-muted">{props.description}</p> : null}
          </div>
          <button type="button" onClick={props.onClose} className="grid h-10 w-10 place-items-center rounded-2xl bg-bg-card-soft text-text-sub surface-border">
            <X className="h-4 w-4" />
          </button>
        </div>
        {props.children}
      </div>
    </div>,
    root,
  );
}

const ItemInfoFields = memo(function ItemInfoFields(props: {
  form: ItemFormState;
  categoryOptions: string[];
  uploadingImage: boolean;
  onChange: (updater: (prev: ItemFormState) => ItemFormState) => void;
  onUploadImage: (file: File) => Promise<void>;
  onRemoveImage: (index: number) => void;
  onOpenCamera: () => void;
}) {
  const { form, categoryOptions, uploadingImage, onChange, onUploadImage, onRemoveImage, onOpenCamera } = props;

  return (
    <div className="grid gap-5">
      <div className="grid gap-4 md:grid-cols-2">
        <label className="space-y-2 text-sm text-text-sub">
          <span>拍品名称</span>
          <input value={form.name} onChange={(event) => onChange((prev) => ({ ...prev, name: event.target.value }))} className="h-11 w-full rounded-[14px] border border-border-soft bg-bg-card-soft px-3 text-text-main outline-none" required />
        </label>
        <label className="space-y-2 text-sm text-text-sub">
          <span>拍品分类</span>
          <select value={form.category} onChange={(event) => onChange((prev) => ({ ...prev, category: event.target.value }))} className="h-11 w-full rounded-[14px] border border-border-soft bg-bg-card-soft px-3 text-text-main outline-none">
            {categoryOptions.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
        </label>
      </div>

      <label className="space-y-2 text-sm text-text-sub">
        <span>拍品描述</span>
        <textarea rows={4} value={form.description} onChange={(event) => onChange((prev) => ({ ...prev, description: event.target.value }))} className="w-full rounded-[14px] border border-border-soft bg-bg-card-soft px-3 py-3 text-text-main outline-none" />
      </label>

      <div className="grid gap-4 md:grid-cols-2">
        <label className="space-y-2 text-sm text-text-sub">
          <span>来源</span>
          <input value={form.source} onChange={(event) => onChange((prev) => ({ ...prev, source: event.target.value }))} className="h-11 w-full rounded-[14px] border border-border-soft bg-bg-card-soft px-3 text-text-main outline-none" />
        </label>
        <div className="grid gap-4 md:grid-cols-2">
          <label className="space-y-2 text-sm text-text-sub">
            <span>年代</span>
            <input value={form.era} onChange={(event) => onChange((prev) => ({ ...prev, era: event.target.value }))} className="h-11 w-full rounded-[14px] border border-border-soft bg-bg-card-soft px-3 text-text-main outline-none" />
          </label>
          <label className="space-y-2 text-sm text-text-sub">
            <span>库存</span>
            <input type="number" min={1} value={form.inventory} onChange={(event) => onChange((prev) => ({ ...prev, inventory: Math.max(1, Number(event.target.value) || 1) }))} className="h-11 w-full rounded-[14px] border border-border-soft bg-bg-card-soft px-3 text-text-main outline-none" />
          </label>
        </div>
      </div>

      <label className="space-y-2 text-sm text-text-sub">
        <span>规格</span>
        <input value={form.specification} onChange={(event) => onChange((prev) => ({ ...prev, specification: event.target.value }))} className="h-11 w-full rounded-[14px] border border-border-soft bg-bg-card-soft px-3 text-text-main outline-none" />
      </label>

      <div className="space-y-3 text-sm text-text-sub">
        <span className="block">拍品图片</span>
        <div className="flex flex-wrap gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-[14px] border border-border-soft bg-bg-card-soft px-4 py-3 text-text-main">
            <Upload className="h-4 w-4" />
            从本地上传
            <input
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(event) => {
                const files = Array.from(event.target.files || []);
                files.forEach((file) => void onUploadImage(file));
                event.currentTarget.value = '';
              }}
            />
          </label>
          <button type="button" onClick={onOpenCamera} className="inline-flex items-center gap-2 rounded-[14px] border border-border-soft bg-bg-card-soft px-4 py-3 text-text-main">
            <Upload className="h-4 w-4" />
            使用摄像头拍照
          </button>
          {uploadingImage ? <span className="inline-flex items-center text-xs text-text-muted">图片上传中...</span> : null}
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {form.imageUrls.map((image, index) => (
            <div key={`${image}_${index}`} className="relative overflow-hidden rounded-[16px] border border-border-soft bg-bg-card-soft">
              <img src={resolveAssetUrl(image)} alt={`拍品图片 ${index + 1}`} className="h-28 w-full object-cover" />
              <button type="button" onClick={() => onRemoveImage(index)} className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-black/60 text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
});

const UploadToLiveRoomFields = memo(function UploadToLiveRoomFields(props: {
  rooms: MerchantLiveRoom[];
  form: UploadAuctionFormState;
  onChange: (updater: (prev: UploadAuctionFormState) => UploadAuctionFormState) => void;
}) {
  const { rooms, form, onChange } = props;

  return (
    <div className="grid gap-4">
      <div className="grid gap-4 md:grid-cols-2">
        <label className="space-y-2 text-sm text-text-sub">
          <span>上传到直播间</span>
          <select value={form.liveRoomId} onChange={(event) => onChange((prev) => ({ ...prev, liveRoomId: event.target.value }))} className="h-11 w-full rounded-[14px] border border-border-soft bg-bg-card-soft px-3 text-text-main outline-none" required>
            <option value="">请选择直播间</option>
            {rooms.map((room) => <option key={room.liveRoomId} value={room.liveRoomId}>{room.title}</option>)}
          </select>
        </label>
        <label className="space-y-2 text-sm text-text-sub">
          <span>拍卖标题</span>
          <input value={form.title} onChange={(event) => onChange((prev) => ({ ...prev, title: event.target.value }))} className="h-11 w-full rounded-[14px] border border-border-soft bg-bg-card-soft px-3 text-text-main outline-none" />
        </label>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <label className="space-y-2 text-sm text-text-sub">
          <span>拍卖时长（分钟）</span>
          <input type="number" min={1} value={form.durationMinutes} onChange={(event) => onChange((prev) => ({ ...prev, durationMinutes: Math.max(1, Number(event.target.value) || 1) }))} className="h-11 w-full rounded-[14px] border border-border-soft bg-bg-card-soft px-3 text-text-main outline-none" />
        </label>
        <label className="space-y-2 text-sm text-text-sub">
          <span>起拍价</span>
          <input type="number" min={1} value={form.startingPrice} onChange={(event) => onChange((prev) => ({ ...prev, startingPrice: Math.max(1, Number(event.target.value) || 1) }))} className="h-11 w-full rounded-[14px] border border-border-soft bg-bg-card-soft px-3 text-text-main outline-none" required />
        </label>
        <label className="space-y-2 text-sm text-text-sub">
          <span>最小加价</span>
          <input type="number" min={1} value={form.incrementAmount} onChange={(event) => onChange((prev) => ({ ...prev, incrementAmount: Math.max(1, Number(event.target.value) || 1) }))} className="h-11 w-full rounded-[14px] border border-border-soft bg-bg-card-soft px-3 text-text-main outline-none" required />
        </label>
        <label className="space-y-2 text-sm text-text-sub">
          <span>一口价</span>
          <input type="number" min={0} value={form.buyoutPrice} onChange={(event) => onChange((prev) => ({ ...prev, buyoutPrice: Math.max(0, Number(event.target.value) || 0) }))} className="h-11 w-full rounded-[14px] border border-border-soft bg-bg-card-soft px-3 text-text-main outline-none" />
        </label>
      </div>

      <label className="space-y-2 text-sm text-text-sub">
        <span>直播间内顺位</span>
        <input type="number" min={1} value={form.lotOrder} onChange={(event) => onChange((prev) => ({ ...prev, lotOrder: Math.max(1, Number(event.target.value) || 1) }))} className="h-11 w-full rounded-[14px] border border-border-soft bg-bg-card-soft px-3 text-text-main outline-none" />
      </label>

      <div className="grid gap-4 md:grid-cols-3">
        <label className="space-y-2 text-sm text-text-sub">
          <span>切到下一个拍品延迟秒数</span>
          <input type="number" min={0} value={form.autoStartNextLotDelaySeconds} onChange={(event) => onChange((prev) => ({ ...prev, autoStartNextLotDelaySeconds: Math.max(0, Number(event.target.value) || 0) }))} className="h-11 w-full rounded-[14px] border border-border-soft bg-bg-card-soft px-3 text-text-main outline-none" />
        </label>
        <label className="space-y-2 text-sm text-text-sub">
          <span>触发延时阈值（秒）</span>
          <input type="number" min={0} value={form.extensionTriggerSeconds} onChange={(event) => onChange((prev) => ({ ...prev, extensionTriggerSeconds: Math.max(0, Number(event.target.value) || 0) }))} className="h-11 w-full rounded-[14px] border border-border-soft bg-bg-card-soft px-3 text-text-main outline-none" />
        </label>
        <label className="space-y-2 text-sm text-text-sub">
          <span>每次延长秒数</span>
          <input type="number" min={0} value={form.extensionSeconds} onChange={(event) => onChange((prev) => ({ ...prev, extensionSeconds: Math.max(0, Number(event.target.value) || 0) }))} className="h-11 w-full rounded-[14px] border border-border-soft bg-bg-card-soft px-3 text-text-main outline-none" />
        </label>
      </div>
    </div>
  );
});

const CameraCapture = memo(function CameraCapture(props: {
  stream: MediaStream | null;
  onCapture: (file: File) => Promise<void>;
  onCancel: () => void;
}) {
  const { stream, onCapture, onCancel } = props;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [capturing, setCapturing] = useState(false);

  useEffect(() => {
    if (!videoRef.current || !stream) return;
    videoRef.current.srcObject = stream;
    void videoRef.current.play().catch(() => undefined);
  }, [stream]);

  const handleCapture = async () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    setCapturing(true);
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
      if (!blob) throw new Error('拍照失败');
      const file = new File([blob], `camera_${Date.now()}.jpg`, { type: 'image/jpeg' });
      await onCapture(file);
    } finally {
      setCapturing(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-[18px] border border-border-soft bg-black">
        <video ref={(node) => { videoRef.current = node; }} className="h-[420px] w-full object-cover" playsInline muted />
      </div>
      <div className="flex justify-end gap-3">
        <AppButton variant="ghost" onClick={onCancel}>取消</AppButton>
        <AppButton onClick={() => void handleCapture()} disabled={capturing || !stream}>
          {capturing ? '上传中...' : '拍照并上传'}
        </AppButton>
      </div>
    </div>
  );
});

export function LotManagePage() {
  const items = useMerchantWorkspaceStore((state) => state.items);
  const rooms = useMerchantWorkspaceStore((state) => state.rooms);
  const selectedRoomId = useMerchantWorkspaceStore((state) => state.selectedRoomId);
  const replaceWorkspace = useMerchantWorkspaceStore((state) => state.replaceWorkspace);
  const setQueue = useMerchantWorkspaceStore((state) => state.setQueue);
  const upsertItem = useMerchantWorkspaceStore((state) => state.upsertItem);
  const upsertRoom = useMerchantWorkspaceStore((state) => state.upsertRoom);

  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [searchKeyword, setSearchKeyword] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [busy, setBusy] = useState<'item' | 'upload' | ''>('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [categoryOptions, setCategoryOptions] = useState<string[]>([DEFAULT_ITEM_CATEGORY]);
  const [itemModal, setItemModal] = useState<ItemModalState>(createInitialItemModalState);
  const [uploadModal, setUploadModal] = useState<UploadModalState>(createInitialUploadModalState);
  const [previewModal, setPreviewModal] = useState<PreviewModalState>(createInitialPreviewModalState);
  const [cameraModal, setCameraModal] = useState<CameraModalState>(createInitialCameraModalState);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);

  const allAuctionRows = useMemo<RoomAuctionRow[]>(
    () => rooms.flatMap((room) => (room.auctions || []).map((auction) => ({ ...auction, liveRoomTitle: auction.liveRoomTitle || room.title }))),
    [rooms],
  );

  const selectedRoom = useMemo(
    () => rooms.find((room) => room.liveRoomId === selectedRoomId) || rooms[0] || null,
    [rooms, selectedRoomId],
  );

  const sourceOptions = useMemo(() => Array.from(new Set(items.map((item) => item.source).filter(Boolean))), [items]);

  const loadData = useCallback(async (preferredRoomId?: string) => {
    setLoading(true);
    setMessage('');
    try {
      const [itemsResult, roomsResult] = await Promise.all([
        lotService.listMerchantItems(),
        lotService.listMerchantLiveRooms(),
      ]);
      const nextRoomId = preferredRoomId || selectedRoomId || roomsResult.data[0]?.liveRoomId || '';
      const nextRoom = roomsResult.data.find((room) => room.liveRoomId === nextRoomId) || roomsResult.data[0] || null;
      replaceWorkspace({
        items: itemsResult.data,
        rooms: roomsResult.data,
        selectedRoomId: nextRoom?.liveRoomId || '',
        queue: nextRoom?.auctions?.map((auction) => ({ ...auction, liveRoomTitle: auction.liveRoomTitle || nextRoom.title })) || [],
      });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '拍品数据加载失败');
    } finally {
      setLoading(false);
    }
  }, [replaceWorkspace, selectedRoomId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    let cancelled = false;
    void lotService.listItemCategories()
      .then((result) => {
        if (cancelled) return;
        setCategoryOptions(Array.from(new Set([
          ...result.data.map((entry) => String(entry.name || '').trim()).filter(Boolean),
          ...items.map((item) => item.category).filter(Boolean),
          DEFAULT_ITEM_CATEGORY,
        ])));
      })
      .catch(() => {
        if (cancelled) return;
        setCategoryOptions(Array.from(new Set([
          ...items.map((item) => item.category).filter(Boolean),
          DEFAULT_ITEM_CATEGORY,
        ])));
      });

    return () => {
      cancelled = true;
    };
  }, [items]);

  useEffect(() => {
    if (!selectedRoom) {
      setQueue([]);
      return;
    }
    setQueue((selectedRoom.auctions || []).map((auction) => ({ ...auction, liveRoomTitle: auction.liveRoomTitle || selectedRoom.title })));
  }, [selectedRoom, setQueue]);

  const itemRows = useMemo<ItemRow[]>(() => (
    items.map((item) => {
      const auctions = allAuctionRows.filter((auction) => auction.itemId === item.id);
      const sortedAuctions = [...auctions].sort((left, right) => {
        const updatedDiff = new Date(right.endTime || 0).getTime() - new Date(left.endTime || 0).getTime();
        if (updatedDiff !== 0) {
          return updatedDiff;
        }
        return Number(right.id) - Number(left.id);
      });

      return {
        ...item,
        currentAuction: sortedAuctions[0] || null,
        displayAuction: getDisplayAuction(sortedAuctions),
      };
    })
  ), [allAuctionRows, items]);

  const filteredRows = useMemo(() => {
    const keyword = searchKeyword.trim().toLowerCase();
    return itemRows.filter((item) => {
      const keywordMatch = !keyword || [item.id, item.name, item.category, item.description].some((field) => String(field || '').toLowerCase().includes(keyword));
      const categoryMatch = categoryFilter === 'all' || item.category === categoryFilter;
      const sourceMatch = sourceFilter === 'all' || item.source === sourceFilter;
      const statusLabel = item.displayAuction ? formatAuctionStatus(item.displayAuction.status) : reviewLabel(item.reviewStatus);
      const statusMatch = statusFilter === 'all' || statusLabel === statusFilter;
      return keywordMatch && categoryMatch && sourceMatch && statusMatch;
    });
  }, [categoryFilter, itemRows, searchKeyword, sourceFilter, statusFilter]);

  const summary = useMemo(() => {
    return {
      total: itemRows.length,
      active: itemRows.filter((item) => ['ACTIVE', 'EXTENDED'].includes(getDisplayStatusCode(item))).length,
      upcoming: itemRows.filter((item) => ['SCHEDULED', 'PAUSED'].includes(getDisplayStatusCode(item))).length,
      sold: itemRows.filter((item) => getDisplayStatusCode(item) === 'SOLD').length,
      failed: itemRows.filter((item) => getDisplayStatusCode(item) === 'FAILED').length,
      draft: itemRows.filter((item) => getDisplayStatusCode(item) === 'DRAFT').length,
    };
  }, [itemRows]);

  const openCreateModal = () => {
    setItemModal({
      open: true,
      mode: 'create',
      form: createInitialItemForm(),
    });
  };

  const openEditModal = (item: MerchantItem) => {
    setItemModal({
      open: true,
      mode: 'edit',
      itemId: item.id,
      form: buildItemForm(item),
    });
  };

  const openUploadModal = (item: MerchantItem) => {
    const currentAuction = itemRows.find((entry) => entry.id === item.id)?.currentAuction || null;
    setUploadModal({
      open: true,
      item,
      auction: currentAuction,
      form: buildUploadForm(item, rooms, selectedRoom?.liveRoomId || '', currentAuction),
    });
  };

  const openPreviewModal = (item: MerchantItem) => {
    setPreviewModal({
      open: true,
      item,
    });
  };

  const closeCameraModal = useCallback(() => {
    if (cameraStream) {
      cameraStream.getTracks().forEach((track) => track.stop());
    }
    setCameraStream(null);
    setCameraModal(createInitialCameraModalState());
  }, [cameraStream]);

  const openCameraModal = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMessage('当前设备或浏览器不支持调用摄像头');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      setCameraStream(stream);
      setCameraModal({ open: true });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '摄像头打开失败');
    }
  }, []);

  useEffect(() => {
    return () => {
      if (cameraStream) {
        cameraStream.getTracks().forEach((track) => track.stop());
      }
    };
  }, [cameraStream]);

  async function uploadItemImage(file: File) {
    if (file.size > MAX_UPLOAD_IMAGE_SIZE_BYTES) {
      setMessage('图片不能超过 3MB，请压缩后再上传');
      return;
    }

    setUploadingImage(true);
    setMessage('');
    try {
      const base64 = await toBase64(file);
      const uploaded = await lotService.uploadMerchantImage({
        fileName: file.name,
        contentType: file.type || 'image/png',
        base64Data: base64,
      });
      setItemModal((prev) => ({
        ...prev,
        form: {
          ...prev.form,
          imageUrls: [...prev.form.imageUrls, uploaded.data.url],
        },
      }));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '图片上传失败');
    } finally {
      setUploadingImage(false);
    }
  }

  async function handleSaveItem(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!itemModal.form.name.trim()) {
      setMessage('请填写拍品名称');
      return;
    }

    setBusy('item');
    setMessage('');
    try {
      const payload = {
        ...itemModal.form,
        imageUrl: itemModal.form.imageUrls[0] || '',
        imageUrls: itemModal.form.imageUrls,
      };
      if (itemModal.mode === 'create') {
        await lotService.createMerchantItem({
          ...payload,
          reviewStatus: 'draft',
        });
      } else if (itemModal.itemId) {
        await lotService.updateMerchantItem(itemModal.itemId, payload);
      }
      await loadData();
      setItemModal(createInitialItemModalState());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '保存拍品失败');
    } finally {
      setBusy('');
    }
  }

  async function handleUploadToLiveRoom(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!uploadModal.item) return;
    if (!uploadModal.form.liveRoomId) {
      setMessage('请先选择直播间');
      return;
    }
    if (uploadModal.form.incrementAmount < 1) {
      setMessage('最小加价不能小于 1');
      return;
    }

    setBusy('upload');
    setMessage('');
    try {
      const room = rooms.find((entry) => entry.liveRoomId === uploadModal.form.liveRoomId) || null;
      const schedule = buildAuctionSchedule(room, uploadModal.form.lotOrder, uploadModal.form.durationMinutes);
      const payload = {
        liveRoomId: uploadModal.form.liveRoomId,
        itemId: uploadModal.item.id,
        title: uploadModal.form.title || `${uploadModal.item.name} 竞拍`,
        startingPrice: Number(uploadModal.form.startingPrice),
        incrementAmount: Math.max(1, Number(uploadModal.form.incrementAmount)),
        ceilingPrice: Math.max(0, Number(uploadModal.form.buyoutPrice || 0)),
        lotOrder: Math.max(1, Number(uploadModal.form.lotOrder || 1)),
        startTime: schedule.startTime,
        endTime: schedule.endTime,
        durationMinutes: Math.max(1, Number(uploadModal.form.durationMinutes || 1)),
        extensionSeconds: Math.max(0, Number(uploadModal.form.extensionSeconds || 0)),
        extensionTriggerSeconds: Math.max(0, Number(uploadModal.form.extensionTriggerSeconds || 0)),
        autoStartNextLotDelaySeconds: Math.max(0, Number(uploadModal.form.autoStartNextLotDelaySeconds || 0)),
      };

      if (uploadModal.auction) {
        await lotService.updateMerchantAuction(uploadModal.auction.id, {
          ...payload,
          status: uploadModal.auction.status,
        });
        await loadData(uploadModal.form.liveRoomId);
        setMessage('拍卖配置已更新');
      } else {
        const result = await lotService.uploadMerchantItemToLiveRoom(uploadModal.item.id, {
          ...payload,
          status: 'scheduled',
        });
        upsertItem(result.data.item);
        upsertRoom(result.data.liveRoom);
        setMessage('拍品已上传到直播间');
      }
      setUploadModal(createInitialUploadModalState());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '上传到直播间失败');
    } finally {
      setBusy('');
    }
  }

  const itemColumns = useMemo<TableColumn<ItemRow>[]>(() => [
    {
      key: 'image',
      title: '图片',
      width: '88px',
      render: (record) => (
        <button type="button" onClick={() => openPreviewModal(record)} className="h-14 w-14 overflow-hidden rounded-[12px] border border-border-soft bg-bg-card-soft">
          <img src={resolveAssetUrl(record.imageUrls?.[0] || record.imageUrl) || 'https://images.unsplash.com/photo-1578926375605-eaf7559b1458?auto=format&fit=crop&w=160&q=80'} alt={record.name} className="h-full w-full object-cover" />
        </button>
      ),
    },
    { key: 'id', title: '拍品编号', render: (record) => <span className="text-text-sub">{record.id}</span> },
    { key: 'name', title: '拍品名称', render: (record) => <button type="button" onClick={() => openPreviewModal(record)} className="font-medium text-text-main">{record.name}</button> },
    { key: 'category', title: '分类', render: (record) => record.category || '--' },
    {
      key: 'status',
      title: '状态',
      render: (record) => {
        const label = record.displayAuction ? formatAuctionStatus(record.displayAuction.status) : reviewLabel(record.reviewStatus);
        return <span className={`inline-flex rounded-full border px-3 py-1 text-xs ${statusTone(label)}`}>{label}</span>;
      },
    },
    { key: 'inventory', title: '库存', width: '80px', render: (record) => String(record.inventory || 0) },
    { key: 'startingPrice', title: '起拍价', render: (record) => formatMoney(record.displayAuction?.startingPrice) },
    { key: 'currentPrice', title: '当前价', render: (record) => record.displayAuction ? <span className="font-medium text-text-main">{formatMoney(record.displayAuction.currentPrice)}</span> : '--' },
    { key: 'liveRoom', title: '所在直播间', render: (record) => record.displayAuction?.liveRoomTitle || record.liveRooms?.[0]?.liveRoomTitle || '--' },
    { key: 'startTime', title: '开拍时间', render: (record) => record.displayAuction ? formatDateTime(record.displayAuction.startTime) : '--' },
    {
      key: 'actions',
      title: '操作',
      width: '220px',
      render: (record) => (
        <div className="flex items-center gap-3 text-sm">
          <button type="button" className="text-primary" onClick={() => openEditModal(record)}>编辑拍品</button>
          <button type="button" className="text-primary" onClick={() => openUploadModal(record)}>上传到直播间</button>
        </div>
      ),
    },
  ], [itemRows, rooms, selectedRoom]);

  return (
    <div className="space-y-5">
      <SectionHeader
        eyebrow="Merchant Lots"
        title="拍品管理"
        description="统一维护拍品资料、图片和上拍配置。状态展示优先使用实际拍卖记录，只有完全没有拍卖记录时才回退审核状态。"
        extra={<AppButton onClick={openCreateModal}><PackagePlus className="h-4 w-4" />新增拍品</AppButton>}
      />

      {message ? <div className="rounded-[16px] border border-primary/30 bg-primary/10 px-4 py-3 text-sm text-text-main">{message}</div> : null}

      <div className="flex flex-wrap items-center gap-3 rounded-[18px] border border-border-soft bg-[#101725] p-4">
        <label className="relative min-w-[280px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
          <input value={searchKeyword} onChange={(event) => setSearchKeyword(event.target.value)} placeholder="输入拍品名称、编号或描述" className="h-11 w-full rounded-[14px] border border-border-soft bg-[#0f1522] pl-10 pr-3 text-sm text-text-main outline-none" />
        </label>
        <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} className="h-11 min-w-[140px] rounded-[14px] border border-border-soft bg-[#0f1522] px-3 text-sm text-text-main outline-none">
          <option value="all">全部分类</option>
          {categoryOptions.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
        <select value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value)} className="h-11 min-w-[140px] rounded-[14px] border border-border-soft bg-[#0f1522] px-3 text-sm text-text-main outline-none">
          <option value="all">全部来源</option>
          {sourceOptions.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
        <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="h-11 min-w-[140px] rounded-[14px] border border-border-soft bg-[#0f1522] px-3 text-sm text-text-main outline-none">
          <option value="all">全部状态</option>
          <option value="拍卖中">拍卖中</option>
          <option value="待开拍">待开拍</option>
          <option value="已卖出">已卖出</option>
          <option value="流拍">流拍</option>
          <option value="草稿">草稿</option>
          <option value="已审核">已审核</option>
          <option value="已驳回">已驳回</option>
        </select>
        <AppButton variant="secondary" onClick={() => {
          setSearchKeyword('');
          setCategoryFilter('all');
          setSourceFilter('all');
          setStatusFilter('all');
        }}>
          <RotateCcw className="h-4 w-4" />
          重置
        </AppButton>
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        <SummaryCard title="全部拍品" value={String(summary.total)} subtext="当前商家名下全部拍品" />
        <SummaryCard title="拍卖中" value={String(summary.active)} subtext="正在竞拍中的拍品" />
        <SummaryCard title="待开拍" value={String(summary.upcoming)} subtext="已排期等待开拍" />
        <SummaryCard title="已卖出" value={String(summary.sold)} subtext="成交完成的拍品" />
        <SummaryCard title="流拍 / 草稿" value={String(summary.failed + summary.draft)} subtext="未成交或尚未上拍" />
      </div>

      <AppCard title="拍品列表">
        {loading ? <p className="text-sm text-text-muted">正在加载拍品数据...</p> : <DataTable columns={itemColumns} data={filteredRows} rowKey="id" />}
      </AppCard>

      <Modal
        open={itemModal.open}
        title={itemModal.mode === 'create' ? '新增拍品' : '编辑拍品'}
        description="这里维护拍品基础资料和图片，不处理直播间规则。"
        onClose={() => !busy && !uploadingImage && setItemModal(createInitialItemModalState())}
      >
        <form className="space-y-6" onSubmit={handleSaveItem}>
          <ItemInfoFields
            form={itemModal.form}
            categoryOptions={categoryOptions}
            uploadingImage={uploadingImage}
            onChange={(updater) => setItemModal((prev) => ({ ...prev, form: updater(prev.form) }))}
            onUploadImage={uploadItemImage}
            onRemoveImage={(index) => setItemModal((prev) => ({ ...prev, form: { ...prev.form, imageUrls: prev.form.imageUrls.filter((_, currentIndex) => currentIndex !== index) } }))}
            onOpenCamera={() => void openCameraModal()}
          />
          <div className="flex justify-end gap-3">
            <AppButton variant="ghost" type="button" onClick={() => setItemModal(createInitialItemModalState())} disabled={Boolean(busy) || uploadingImage}>取消</AppButton>
            <AppButton type="submit" disabled={busy === 'item' || uploadingImage}>
              <Save className="h-4 w-4" />
              {busy === 'item' ? '保存中...' : '保存拍品'}
            </AppButton>
          </div>
        </form>
      </Modal>

      <Modal
        open={uploadModal.open}
        title="上传到直播间"
        description="设置拍卖时长、延时规则和起拍信息后，将拍品上架到指定直播间。"
        maxWidthClass="max-w-3xl"
        onClose={() => !busy && setUploadModal(createInitialUploadModalState())}
      >
        <form className="space-y-6" onSubmit={handleUploadToLiveRoom}>
          <UploadToLiveRoomFields
            rooms={rooms}
            form={uploadModal.form}
            onChange={(updater) => setUploadModal((prev) => ({ ...prev, form: updater(prev.form) }))}
          />
          <div className="rounded-[16px] border border-border-soft bg-bg-card-soft p-4 text-sm text-text-muted">
            拍卖结束时间按“开始时间 + 时长分钟数”生成。若最后阶段有人出价，按“触发延时阈值 + 每次延长秒数”继续顺延。
          </div>
          <div className="flex justify-end gap-3">
            <AppButton variant="ghost" type="button" onClick={() => setUploadModal(createInitialUploadModalState())} disabled={Boolean(busy)}>取消</AppButton>
            <AppButton type="submit" disabled={busy === 'upload'}>
              <Save className="h-4 w-4" />
              {busy === 'upload' ? '提交中...' : '确认上传'}
            </AppButton>
          </div>
        </form>
      </Modal>

      <Modal
        open={previewModal.open}
        title={previewModal.item?.name || '拍品预览'}
        description="查看拍品基础信息与图片。"
        maxWidthClass="max-w-3xl"
        onClose={() => setPreviewModal(createInitialPreviewModalState())}
      >
        {previewModal.item ? (
          <div className="space-y-5">
            <div className="grid gap-3 md:grid-cols-3">
              {getItemImages(previewModal.item).length ? getItemImages(previewModal.item).map((image, index) => (
                <div key={`${image}_${index}`} className="overflow-hidden rounded-[16px] border border-border-soft bg-bg-card-soft">
                  <img src={image} alt={`${previewModal.item?.name}_${index + 1}`} className="h-48 w-full object-cover" />
                </div>
              )) : (
                <div className="rounded-[16px] border border-border-soft bg-bg-card-soft p-4 text-sm text-text-muted">暂无图片</div>
              )}
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <p className="text-xs text-text-muted">拍品编号</p>
                <p className="mt-1 text-sm text-text-main">{previewModal.item.id}</p>
              </div>
              <div>
                <p className="text-xs text-text-muted">拍品分类</p>
                <p className="mt-1 text-sm text-text-main">{previewModal.item.category || '--'}</p>
              </div>
              <div>
                <p className="text-xs text-text-muted">来源</p>
                <p className="mt-1 text-sm text-text-main">{previewModal.item.source || '--'}</p>
              </div>
              <div>
                <p className="text-xs text-text-muted">年代</p>
                <p className="mt-1 text-sm text-text-main">{previewModal.item.era || '--'}</p>
              </div>
              <div>
                <p className="text-xs text-text-muted">规格</p>
                <p className="mt-1 text-sm text-text-main">{previewModal.item.specification || '--'}</p>
              </div>
              <div>
                <p className="text-xs text-text-muted">库存</p>
                <p className="mt-1 text-sm text-text-main">{previewModal.item.inventory || 0}</p>
              </div>
            </div>
            <div>
              <p className="text-xs text-text-muted">拍品描述</p>
              <p className="mt-1 text-sm leading-6 text-text-main">{previewModal.item.description || '暂无描述'}</p>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={cameraModal.open}
        title="摄像头拍照"
        description="拍摄完成后会直接上传到当前拍品图片列表。"
        maxWidthClass="max-w-3xl"
        onClose={closeCameraModal}
      >
        <CameraCapture
          stream={cameraStream}
          onCancel={closeCameraModal}
          onCapture={async (file) => {
            await uploadItemImage(file);
            closeCameraModal();
          }}
        />
      </Modal>
    </div>
  );
}

export default LotManagePage;
