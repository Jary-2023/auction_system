import { clearSession, readSession } from './session';
import { disconnectSocket } from './socket';
import { API_ENDPOINTS } from '@/config/api/endpoints';
import type { UserAddress } from '@/types/address';
import type { AdminDashboardData } from '@/types/admin';
import type { AccountProfile, DepositLedgerEntry, SellerQuote, SellerRules, SessionPayload } from '@/types/auth';
import type { FinanceRecord, FinanceSummary, SettlementStatement, WithdrawRequest } from '@/types/finance';
import type { AuctionComment, AuctionInteractionState } from '@/types/interaction';
import type { LiveRoom, Lot } from '@/types/lot';
import type { AuctionAssistantSession, CreateLiveStreamSessionPayload, CreateLiveStreamSessionResponse, EndLiveRoomResponse, LivePlaybackRecord, LiveStreamSession, LiveStreamSettingsResponse } from '@/types/live-stream';
import type { MerchantAuction, MerchantItem, MerchantLiveRoom } from '@/types/merchant';
import type { AppNotification } from '@/types/notification';
import type { Order } from '@/types/order';
import type { UserProfile } from '@/types/user';

export class ApiRequestError extends Error {
  status: number;
  code?: string;
  details?: unknown;

  constructor(message: string, options: { status: number; code?: string; details?: unknown }) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = options.status;
    this.code = options.code;
    this.details = options.details;
  }
}

function resolveApiErrorMessage(data: any, fallback: string) {
  const code = data?.error?.code;
  const details = data?.error?.details;

  if (code === 'SELLER_DEPOSIT_REQUIRED' || code === 'SELLER_DEPOSIT_INSUFFICIENT') {
    const required = Number(details?.requiredAmount || 50000).toLocaleString('zh-CN');
    const shortfall = Number(details?.shortfallAmount || 0);
    const suffix = shortfall > 0 ? `，还差 ${shortfall.toLocaleString('zh-CN')} 元` : '';
    return `商家保证金不足 ${required} 元${suffix}，请先补缴保证金后再使用商家功能。`;
  }

  if (code === 'MERCHANT_ADMIN_REQUIRED') {
    return '当前账号还不是商家账号，请先完成商家入驻。';
  }

  if (code === 'SELLER_WITHDRAW_BLOCKED') {
    const count = Number(details?.pendingShipmentOrderCount || 0);
    return count > 0
      ? `当前还有 ${count} 笔待发货订单，暂时不能提现。请先完成发货后再提现。`
      : '当前存在待发货订单，暂时不能提现。';
  }

  if (code === 'WITHDRAW_AMOUNT_EXCEEDS_AVAILABLE') {
    const available = Number(details?.availableWithdrawAmount || 0).toFixed(2);
    return `提现金额超过当前实际可提现余额，当前实际可提现余额为 ¥ ${available}。`;
  }

  if (code === 'LIVE_ROOM_END_BLOCKED_BY_BID') {
    return '当前拍品已有人出价，请先完成结算后再结束直播。';
  }

  return data?.error?.message || fallback;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const session = readSession();
  const headers = new Headers(options.headers);
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;

  if (!headers.has('Content-Type') && options.body && !isFormData) {
    headers.set('Content-Type', 'application/json');
  }
  if (session?.token) {
    headers.set('Authorization', `Bearer ${session.token}`);
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  const text = await response.text();
  const data = text ? JSON.parse(text) : null;

  if (!response.ok) {
    const message = resolveApiErrorMessage(data, `请求失败：${response.status}`);
    const code = data?.error?.code;
    const details = data?.error?.details;
    const isSessionExpired = response.status === 401
      || code === 'STALE_SESSION'
      || code === 'INVALID_TOKEN'
      || message === 'session is stale, please login again';

    if (isSessionExpired) {
      clearSession();
      disconnectSocket();

      if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
        const next = encodeURIComponent(window.location.pathname + window.location.search);
        window.location.replace(`/login?reason=session-expired&next=${next}`);
      }
    }

    throw new ApiRequestError(message, {
      status: response.status,
      code,
      details,
    });
  }

  return data as T;
}

function withQuery(path: string, query: Record<string, string | number | boolean | undefined>) {
  const search = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value));
    }
  });
  const text = search.toString();
  return text ? `${path}?${text}` : path;
}

export function login(payload: { username: string; password: string }) {
  return request<SessionPayload>(API_ENDPOINTS.auth.login, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function register(payload: { username: string; password: string; displayName: string }) {
  return request<SessionPayload>(API_ENDPOINTS.auth.register, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getMe() {
  return request<AccountProfile>(API_ENDPOINTS.auth.me);
}

export function issuePaymentToken(payload: { businessType: string; businessKey: string; amount: number }) {
  return request<{ token: string; status: string; amount: number; businessType: string; businessKey: string; expiresAt: string }>(API_ENDPOINTS.auth.paymentToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getServerTime() {
  return request<{ timestamp: number; iso: string; timezoneOffsetMinutes: number; timezoneOffsetHours: number }>(API_ENDPOINTS.time.now);
}

export function updateUserProfile(payload: { displayName: string; avatarUrl?: string; phone?: string }) {
  return request<AccountProfile>(API_ENDPOINTS.auth.profile, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function listDesktopLots(query: Record<string, string | number | boolean | undefined> = {}) {
  return request<Lot[]>(withQuery(API_ENDPOINTS.desktop.lots, query));
}

export function getDesktopLotDetail(auctionId: string) {
  return request<Lot & {
    description: string;
    images: string[];
    liveRoomId?: string;
    itemSource?: string;
    itemEra?: string;
    itemSpecification?: string;
    itemCategory?: string;
    itemInventory?: number;
    itemName?: string;
    likes: number;
    onlineCount: number;
    countdownSeconds: number;
    highestBidderId: number | null;
    favoriteCount: number;
    reminderEnabled: boolean;
    bidHistory: Array<{ id: string; bidPrice: string; createdAt: string; user: { id: string; name: string } | null }>;
  }>(API_ENDPOINTS.desktop.lotDetail(auctionId));
}

export function listDesktopLiveRooms() {
  return request<LiveRoom[]>(API_ENDPOINTS.desktop.liveRooms);
}

export function getDesktopRankings() {
  return request<{ hot: Lot[]; price: Lot[]; bid: Lot[] }>(API_ENDPOINTS.desktop.rankings);
}

export function getDesktopDashboard() {
  return request<{ stats: { liveCount: number; bidCount: number; totalAmount: string; totalOnline: number; userCount: number } }>(API_ENDPOINTS.desktop.dashboard);
}

export function getDesktopAnalytics() {
  return request<{ traffic: Array<{ name: string; viewers: number; bids: number; amount: number }>; categories: Array<{ name: string; value: number }>; rankings: { hot: Lot[]; price: Lot[]; bid: Lot[] } }>(API_ENDPOINTS.desktop.analytics);
}

export function listDesktopOrders() {
  return request<Order[]>(API_ENDPOINTS.desktop.orders);
}

export function listUserOrders() {
  return request<Order[]>(API_ENDPOINTS.orders.listMine);
}

export function getOrderDetail(orderId: string) {
  return request<Order>(API_ENDPOINTS.orders.detail(orderId));
}

export async function payOrderById(orderId: string) {
  const payment = await issuePaymentToken({
    businessType: 'order_pay',
    businessKey: `order_pay:${orderId}`,
    amount: 0,
  });
  return request<Order>(API_ENDPOINTS.orders.pay(orderId), {
    method: 'POST',
    body: JSON.stringify({ paymentToken: payment.token }),
  });
}

export function updateOrderFulfillment(orderId: string, payload: {
  shippingStatus?: string;
  sellerNote?: string;
  receiverName?: string;
  receiverPhone?: string;
  receiverAddress?: string;
  courierCompany?: string;
  trackingNo?: string;
}) {
  return request<Order>(API_ENDPOINTS.orders.fulfillment(orderId), {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function createAfterSale(orderId: string, payload: { type: string; reason: string; evidences?: Array<{ fileUrl: string; fileType?: string }> }) {
  return request<Order>(API_ENDPOINTS.orders.afterSale(orderId), {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function reviewAfterSale(orderId: string, requestId: string, payload: { status: string; resolution?: string }) {
  return request<Order>(API_ENDPOINTS.orders.afterSaleReview(orderId, requestId), {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function listDesktopUsers() {
  return request<UserProfile[]>(API_ENDPOINTS.desktop.users);
}

export function getDesktopUserDetail(userId: string) {
  return request(API_ENDPOINTS.desktop.userDetail(userId));
}

export function updateDesktopUserTags(userId: string, tags: string[]) {
  return request(API_ENDPOINTS.desktop.userTags(userId), {
    method: 'PATCH',
    body: JSON.stringify({ tags }),
  });
}

export function updateDesktopUserNote(userId: string, note: string) {
  return request(API_ENDPOINTS.desktop.userNote(userId), {
    method: 'PATCH',
    body: JSON.stringify({ note }),
  });
}

export function setDesktopUserVip(userId: string) {
  return request(API_ENDPOINTS.desktop.userVip(userId), {
    method: 'POST',
  });
}

export function setDesktopUserBlacklist(userId: string) {
  return request(API_ENDPOINTS.desktop.userBlacklist(userId), {
    method: 'POST',
  });
}

export function listAddresses() {
  return request<UserAddress[]>(API_ENDPOINTS.addresses.list);
}

export function createAddress(payload: Omit<UserAddress, 'id'>) {
  return request<UserAddress>(API_ENDPOINTS.addresses.create, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getFinanceSummary() {
  return request<FinanceSummary[]>(API_ENDPOINTS.desktop.financeSummary);
}

export function listFinanceRecords() {
  return request<FinanceRecord[]>(API_ENDPOINTS.desktop.financeRecords);
}

export function listSettlementStatements() {
  return request<SettlementStatement[]>(API_ENDPOINTS.desktop.settlements);
}

export function listWithdrawRequests() {
  return request<WithdrawRequest[]>(API_ENDPOINTS.desktop.withdrawRequests);
}

export function createWithdrawRequest(payload: { amount: number; bankAccountName: string; bankAccountNo: string }) {
  return request<WithdrawRequest>(API_ENDPOINTS.desktop.withdrawRequests, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function listNotifications() {
  return request<AppNotification[]>(API_ENDPOINTS.notifications.list);
}

export function markNotificationRead(notificationId: string) {
  return request<AppNotification | null>(API_ENDPOINTS.notifications.read(notificationId), {
    method: 'POST',
  });
}

export function getLiveStreamSettings(liveRoomId: string) {
  return request<LiveStreamSettingsResponse>(API_ENDPOINTS.liveStream.settings(liveRoomId));
}

export function createLiveStreamSession(liveRoomId: string, payload: CreateLiveStreamSessionPayload) {
  return request<CreateLiveStreamSessionResponse>(API_ENDPOINTS.liveStream.sessions(liveRoomId), {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function startLiveStreamSession(liveRoomId: string, sessionId: string | number) {
  return request<LiveStreamSession>(API_ENDPOINTS.liveStream.start(liveRoomId, sessionId), {
    method: 'POST',
  });
}

export function heartbeatLiveStreamSession(liveRoomId: string, sessionId: string | number, payload: Partial<CreateLiveStreamSessionPayload>) {
  return request<LiveStreamSession>(API_ENDPOINTS.liveStream.heartbeat(liveRoomId, sessionId), {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function stopLiveStreamSession(liveRoomId: string, sessionId: string | number, payload: {
  title?: string;
  durationSeconds?: number;
  recordingEnabled?: boolean;
  recordingUrl?: string;
}) {
  return request<{ session: LiveStreamSession; playback: LivePlaybackRecord }>(API_ENDPOINTS.liveStream.stop(liveRoomId, sessionId), {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function listLivePlaybackRecords(liveRoomId: string) {
  return request<LivePlaybackRecord[]>(API_ENDPOINTS.liveStream.playbackRecords(liveRoomId));
}

export function listAuctionAssistantSessions(liveRoomId: string) {
  return request<AuctionAssistantSession[]>(API_ENDPOINTS.assistant.sessions(liveRoomId));
}

export function createAuctionAssistantTranscript(liveRoomId: string, auctionId: string, payload: { content: string; source?: string }) {
  return request<AuctionAssistantSession>(API_ENDPOINTS.assistant.transcripts(liveRoomId, auctionId), {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function transcribeAssistantAudio(payload: FormData) {
  return request<{ text: string; raw: unknown }>(API_ENDPOINTS.assistant.transcribe, {
    method: 'POST',
    body: payload,
  });
}

export function askAuctionAssistantQuestion(liveRoomId: string, auctionId: string, payload: { question: string }) {
  return request<AuctionAssistantSession>(API_ENDPOINTS.assistant.questions(liveRoomId, auctionId), {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function endLiveRoom(liveRoomId: string) {
  return request<EndLiveRoomResponse>(API_ENDPOINTS.liveStream.end(liveRoomId), {
    method: 'POST',
  });
}

export function getAdminDashboard() {
  return request<AdminDashboardData>(API_ENDPOINTS.admin.dashboard);
}

export function reviewSellerApplicationByAdmin(userId: string, payload: { decision: 'APPROVED' | 'REJECTED'; comment?: string }) {
  return request(API_ENDPOINTS.admin.sellerApplicationReview(userId), {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function reviewContentTask(taskId: string, payload: { status: string; comment?: string }) {
  return request(API_ENDPOINTS.admin.contentReview(taskId), {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function reviewWithdrawRequest(requestId: string, payload: { status: string; reviewNote?: string }) {
  return request(API_ENDPOINTS.admin.withdrawReview(requestId), {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function listMerchantItems() {
  return request<MerchantItem[]>(API_ENDPOINTS.items.list);
}

export function createMerchantItem(payload: Partial<MerchantItem>) {
  return request<MerchantItem>(API_ENDPOINTS.items.create, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function createMerchantItemsBatch(payload: { items: Partial<MerchantItem>[] }) {
  return request<{ items: MerchantItem[] }>(API_ENDPOINTS.items.batch, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateMerchantItem(itemId: string, payload: Partial<MerchantItem>) {
  return request<MerchantItem>(API_ENDPOINTS.items.detail(itemId), {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function deleteMerchantItem(itemId: string) {
  return request<{ success: boolean }>(API_ENDPOINTS.items.detail(itemId), {
    method: 'DELETE',
  });
}

export function uploadMerchantImage(payload: { fileName: string; contentType: string; base64Data: string }) {
  return request<{ url: string }>(API_ENDPOINTS.uploads.image, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function uploadMerchantItemToLiveRoom(itemId: string, payload: Record<string, any>) {
  return request<{ item: MerchantItem; liveRoom: MerchantLiveRoom; timings: Record<string, number> }>(`${API_ENDPOINTS.items.detail(itemId)}/upload-to-live-room`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function listMerchantLiveRooms(query?: { uploadableOnly?: boolean }) {
  return request<MerchantLiveRoom[]>(withQuery(API_ENDPOINTS.auctions.liveRooms, query || {}));
}

export function getMerchantLiveRoom(liveRoomId: string) {
  return request<MerchantLiveRoom>(API_ENDPOINTS.auctions.liveRoomDetail(liveRoomId));
}

export function createMerchantLiveRoom(payload: Partial<MerchantLiveRoom>) {
  return request<MerchantLiveRoom>(API_ENDPOINTS.auctions.liveRooms, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateMerchantLiveRoom(liveRoomId: string, payload: Partial<MerchantLiveRoom>) {
  return request<MerchantLiveRoom>(API_ENDPOINTS.auctions.liveRoomDetail(liveRoomId), {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function createMerchantAuction(payload: Partial<MerchantAuction>) {
  return request<MerchantAuction>(API_ENDPOINTS.auctions.create, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function createMerchantAuctionsBatch(payload: { auctions: Partial<MerchantAuction>[] }) {
  return request<{ auctions: MerchantAuction[] }>(API_ENDPOINTS.auctions.batch, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateMerchantAuction(auctionId: string, payload: Partial<MerchantAuction>) {
  return request<MerchantAuction>(API_ENDPOINTS.auctions.detail(auctionId), {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function cancelMerchantAuction(auctionId: string) {
  return request<MerchantAuction>(API_ENDPOINTS.auctions.cancel(auctionId), {
    method: 'POST',
  });
}

export function getItemCategories() {
  return request<Array<{ id: string; name: string }>>(API_ENDPOINTS.auth.itemCategories);
}

export function startAuction(auctionId: string) {
  return request<MerchantAuction>(API_ENDPOINTS.auctions.start(auctionId), {
    method: 'POST',
  });
}

export function pauseAuction(auctionId: string) {
  return request<MerchantAuction>(API_ENDPOINTS.auctions.pause(auctionId), {
    method: 'POST',
  });
}

export function endAuction(auctionId: string) {
  return request<MerchantAuction>(`${API_ENDPOINTS.auctions.detail(auctionId)}/end`, {
    method: 'POST',
  });
}

export function getAuctionComments(auctionId: string) {
  return request<AuctionComment[]>(API_ENDPOINTS.interactions.comments(auctionId));
}

export function sendAuctionComment(auctionId: string, payload: { content: string }) {
  return request<AuctionComment>(API_ENDPOINTS.interactions.comments(auctionId), {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getAuctionInteractionState(auctionId: string) {
  return request<AuctionInteractionState>(API_ENDPOINTS.interactions.detail(auctionId));
}

export function getSellerRules() {
  return request<SellerRules>(API_ENDPOINTS.auth.sellerRules);
}

export function getSellerQuote() {
  return request<SellerQuote>(API_ENDPOINTS.auth.sellerRulesQuote);
}

export function getDepositLedger(scope: 'all' | 'bid' | 'seller' = 'all') {
  return request<DepositLedgerEntry[]>(withQuery(API_ENDPOINTS.auth.depositLedger, { scope }));
}

export function topUpBidDeposit(amount: number) {
  return request<AccountProfile>(API_ENDPOINTS.auth.bidDeposit, {
    method: 'POST',
    body: JSON.stringify({ amount }),
  });
}

export function quoteSellerApplication(payload: { merchantType: string; primaryCategory: string; secondaryCategory: string }) {
  return request<SellerQuote>(API_ENDPOINTS.auth.sellerRulesQuote, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function submitSellerApplication(payload: Record<string, any>) {
  return request<AccountProfile>(API_ENDPOINTS.auth.sellerApplication, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function paySellerDeposit(amount: number) {
  return request<AccountProfile>(API_ENDPOINTS.auth.sellerDeposit, {
    method: 'POST',
    body: JSON.stringify({ amount }),
  });
}

export function listTreasureLots() {
  return request<Lot[]>(API_ENDPOINTS.content.treasure);
}

export function getUserHelpArticles() {
  return request<Array<{ id: string; title: string; description: string; content: string }>>(API_ENDPOINTS.content.userHelp);
}

export function getMerchantHelpArticles() {
  return request<Array<{ id: string; title: string; description: string; content: string }>>(API_ENDPOINTS.content.merchantHelp);
}

export function getMerchantSettings() {
  return request<{
    storeName: string;
    avatarUrl: string;
    liveAnnouncement: string;
    depositRule: string;
    supportContact: string;
    companyName: string;
    storeIntro: string;
  }>(API_ENDPOINTS.content.merchantSettings);
}

export function updateMerchantSettings(payload: Record<string, any>) {
  return request<{
    storeName: string;
    avatarUrl: string;
    liveAnnouncement: string;
    depositRule: string;
    supportContact: string;
    companyName: string;
    storeIntro: string;
  }>(API_ENDPOINTS.content.merchantSettings, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function placeBid(auctionId: string, payload: { bidPrice: number; idempotencyKey?: string }) {
  return request<any>(API_ENDPOINTS.auctions.bids(auctionId), {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function likeAuction(auctionId: string) {
  return request<any>(API_ENDPOINTS.interactions.like(auctionId), {
    method: 'POST',
  });
}

export function favoriteAuction(auctionId: string) {
  return request<any>(API_ENDPOINTS.interactions.favorite(auctionId), {
    method: 'POST',
  });
}

export function unfavoriteAuction(auctionId: string) {
  return request<any>(API_ENDPOINTS.interactions.favorite(auctionId), {
    method: 'DELETE',
  });
}

export function enableAuctionReminder(auctionId: string) {
  return request<any>(API_ENDPOINTS.interactions.reminder(auctionId), {
    method: 'POST',
  });
}

export function disableAuctionReminder(auctionId: string) {
  return request<any>(API_ENDPOINTS.interactions.reminder(auctionId), {
    method: 'DELETE',
  });
}
