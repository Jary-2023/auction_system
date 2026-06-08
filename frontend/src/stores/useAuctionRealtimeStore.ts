import { create } from 'zustand';
import type { AuctionComment } from '@/types/interaction';
import type { Lot } from '@/types/lot';

export type LiveAuctionDetail = Lot & {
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
  realtimeVersion?: number;
  bidHistory: Array<{
    id: string;
    bidPrice: string;
    createdAt: string;
    user: { id: string; name: string } | null;
  }>;
  isFavorite?: boolean;
};

interface AuctionRealtimeState {
  lot: LiveAuctionDetail | null;
  comments: AuctionComment[];
  message: string;
  setLot: (lot: LiveAuctionDetail | null | ((current: LiveAuctionDetail | null) => LiveAuctionDetail | null)) => void;
  patchLot: (updater: (current: LiveAuctionDetail) => LiveAuctionDetail) => void;
  setComments: (comments: AuctionComment[]) => void;
  prependComment: (comment: AuctionComment, limit?: number) => void;
  setMessage: (message: string) => void;
  reset: () => void;
}

const initialState = {
  lot: null,
  comments: [],
  message: '',
};

export const useAuctionRealtimeStore = create<AuctionRealtimeState>((set) => ({
  ...initialState,
  setLot: (lot) => set((state) => ({
    lot: typeof lot === 'function' ? lot(state.lot) : lot,
  })),
  patchLot: (updater) => set((state) => ({
    lot: state.lot ? updater(state.lot) : state.lot,
  })),
  setComments: (comments) => set({ comments }),
  prependComment: (comment, limit = 50) => set((state) => ({
    comments: [comment, ...state.comments.filter((item) => item.id !== comment.id)].slice(0, limit),
  })),
  setMessage: (message) => set({ message }),
  reset: () => set(initialState),
}));
