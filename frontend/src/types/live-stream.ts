export interface LivePlaybackRecord {
  id: number;
  liveRoomId: string;
  streamSessionId: number;
  sellerId: number;
  title: string;
  playbackUrl: string;
  recordingUrl: string;
  durationSeconds: number;
  startedAt?: string | null;
  endedAt?: string | null;
  status: string;
  createdAt?: string;
}

export interface LiveStreamMediaConfig {
  protocol: 'RTMP' | 'WEBRTC' | string;
  ingestBaseUrl: string;
  playbackBaseUrl: string;
  recordBaseUrl: string;
  provider: string;
}

export interface LiveStreamReconnectPolicy {
  maxRetries: number;
  backoffMs: number;
}

export interface LiveStreamSession {
  id: number;
  liveRoomId: string;
  sellerId: number;
  protocol: 'RTMP' | 'WEBRTC' | string;
  provider: string;
  ingestUrl: string;
  playbackUrl: string;
  streamKeyMasked: string;
  authToken: string;
  streamName: string;
  resolution: string;
  videoBitrateKbps: number;
  audioBitrateKbps: number;
  frameRate: number;
  reconnectPolicy: LiveStreamReconnectPolicy;
  status: 'IDLE' | 'READY' | 'LIVE' | 'ENDED' | string;
  startedAt?: string | null;
  endedAt?: string | null;
  lastHeartbeatAt?: string | null;
  playbackRecords?: LivePlaybackRecord[];
}

export interface LiveStreamSettingsResponse {
  media: LiveStreamMediaConfig;
  session: LiveStreamSession | null;
}

export interface CreateLiveStreamSessionPayload {
  protocol?: 'RTMP' | 'WEBRTC' | string;
  resolution?: string;
  videoBitrateKbps?: number;
  audioBitrateKbps?: number;
  frameRate?: number;
  reconnectPolicy?: LiveStreamReconnectPolicy;
}

export interface CreateLiveStreamSessionResponse extends LiveStreamSession {
  streamKey: string;
}

export interface EndLiveRoomResponse {
  liveRoom: import('@/types/merchant').MerchantLiveRoom | null;
  streamSession: LiveStreamSession | null;
  playback: LivePlaybackRecord | null;
}

export interface AuctionAssistantMessage {
  id: string;
  role: string;
  messageType: string;
  content: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface AuctionAssistantSession {
  id: string;
  liveRoomId: string;
  auctionId: string;
  sellerId: string;
  title: string;
  status: string;
  summary: string;
  summaryBullets: string[];
  startedAt?: string | null;
  endedAt?: string | null;
  auction?: {
    id: string;
    title: string;
    status: string;
    currentPrice: string;
    startingPrice: string;
    endTime?: string;
    startTime?: string;
    imageUrl?: string;
    itemName?: string;
  } | null;
  messages: AuctionAssistantMessage[];
}
