import { create } from 'zustand';
import type { LivePlaybackRecord, LiveStreamMediaConfig, LiveStreamSession } from '@/types/live-stream';
import type { MerchantAuction, MerchantLiveRoom } from '@/types/merchant';

interface LiveRoomRuleForm {
  title: string;
  description: string;
  coverImageUrl: string;
  scheduledStartTime: string;
  scheduledEndTime: string;
  welcomeMessage: string;
  ruleSummary: string;
  depositRule: string;
  shareTitle: string;
  autoStartNextLotEnabled: boolean;
  autoStartNextLotDelaySeconds: number;
}

interface LiveManageState {
  rooms: MerchantLiveRoom[];
  selectedRoomId: string;
  auctionQueue: MerchantAuction[];
  ruleForm: LiveRoomRuleForm | null;
  streamMedia: LiveStreamMediaConfig | null;
  streamSession: LiveStreamSession | null;
  playbackRecords: LivePlaybackRecord[];
  replaceWorkspace: (payload: {
    rooms: MerchantLiveRoom[];
    selectedRoomId: string;
    auctionQueue: MerchantAuction[];
    ruleForm: LiveRoomRuleForm | null;
    streamMedia?: LiveStreamMediaConfig | null;
    streamSession?: LiveStreamSession | null;
    playbackRecords?: LivePlaybackRecord[];
  }) => void;
  setSelectedRoomId: (selectedRoomId: string) => void;
  setAuctionQueue: (auctionQueue: MerchantAuction[]) => void;
  setRuleForm: (ruleForm: LiveRoomRuleForm | null) => void;
  setStreamState: (payload: {
    streamMedia?: LiveStreamMediaConfig | null;
    streamSession?: LiveStreamSession | null;
    playbackRecords?: LivePlaybackRecord[];
  }) => void;
  moveAuctionQueueItem: (auctionId: string, toAuctionId: string) => void;
  reset: () => void;
}

const initialState = {
  rooms: [],
  selectedRoomId: '',
  auctionQueue: [],
  ruleForm: null,
  streamMedia: null,
  streamSession: null,
  playbackRecords: [],
};

export const useLiveManageStore = create<LiveManageState>((set) => ({
  ...initialState,
  replaceWorkspace: (payload) => set({
    rooms: payload.rooms,
    selectedRoomId: payload.selectedRoomId,
    auctionQueue: payload.auctionQueue,
    ruleForm: payload.ruleForm,
    streamMedia: payload.streamMedia ?? null,
    streamSession: payload.streamSession ?? null,
    playbackRecords: payload.playbackRecords ?? [],
  }),
  setSelectedRoomId: (selectedRoomId) => set({ selectedRoomId }),
  setAuctionQueue: (auctionQueue) => set({ auctionQueue }),
  setRuleForm: (ruleForm) => set({ ruleForm }),
  setStreamState: (payload) => set((state) => ({
    streamMedia: payload.streamMedia ?? state.streamMedia,
    streamSession: payload.streamSession ?? state.streamSession,
    playbackRecords: payload.playbackRecords ?? state.playbackRecords,
  })),
  moveAuctionQueueItem: (auctionId, toAuctionId) => set((state) => {
    const fromIndex = state.auctionQueue.findIndex((item) => item.id === auctionId);
    const toIndex = state.auctionQueue.findIndex((item) => item.id === toAuctionId);
    if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) {
      return state;
    }
    const next = [...state.auctionQueue];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    return {
      auctionQueue: next.map((item, index) => ({
        ...item,
        lotOrder: index + 1,
      })),
    };
  }),
  reset: () => set(initialState),
}));

export type { LiveRoomRuleForm };
