import { create } from 'zustand';
import type { MerchantAuction, MerchantItem, MerchantLiveRoom } from '@/types/merchant';

type RoomAuctionRow = MerchantAuction & { liveRoomTitle: string };

interface MerchantWorkspaceState {
  items: MerchantItem[];
  rooms: MerchantLiveRoom[];
  queue: RoomAuctionRow[];
  selectedRoomId: string;
  selectedItemIds: string[];
  replaceWorkspace: (payload: {
    items: MerchantItem[];
    rooms: MerchantLiveRoom[];
    selectedRoomId?: string;
    queue?: RoomAuctionRow[];
  }) => void;
  setItems: (items: MerchantItem[]) => void;
  setRooms: (rooms: MerchantLiveRoom[]) => void;
  setQueue: (queue: RoomAuctionRow[]) => void;
  upsertItem: (item: MerchantItem) => void;
  upsertRoom: (room: MerchantLiveRoom) => void;
  setSelectedRoomId: (selectedRoomId: string) => void;
  setSelectedItemIds: (selectedItemIds: string[]) => void;
  selectAllItems: (itemIds: string[]) => void;
  toggleSelectedItem: (itemId: string) => void;
  moveQueueItem: (auctionId: string, direction: -1 | 1) => void;
  reset: () => void;
}

const initialState = {
  items: [],
  rooms: [],
  queue: [],
  selectedRoomId: '',
  selectedItemIds: [],
};

export const useMerchantWorkspaceStore = create<MerchantWorkspaceState>((set) => ({
  ...initialState,
  replaceWorkspace: ({ items, rooms, selectedRoomId, queue }) => set({
    items,
    rooms,
    selectedRoomId: selectedRoomId ?? '',
    queue: queue ?? [],
  }),
  setItems: (items) => set({ items }),
  setRooms: (rooms) => set({ rooms }),
  setQueue: (queue) => set({ queue }),
  upsertItem: (item) => set((state) => ({
    items: state.items.some((entry) => entry.id === item.id)
      ? state.items.map((entry) => (entry.id === item.id ? item : entry))
      : [item, ...state.items],
  })),
  upsertRoom: (room) => set((state) => {
    const rooms = state.rooms.some((entry) => entry.liveRoomId === room.liveRoomId)
      ? state.rooms.map((entry) => (entry.liveRoomId === room.liveRoomId ? room : entry))
      : [room, ...state.rooms];
    const queue = state.selectedRoomId === room.liveRoomId
      ? (room.auctions || []).map((auction) => ({ ...auction, liveRoomTitle: auction.liveRoomTitle || room.title }))
      : state.queue;

    return { rooms, queue };
  }),
  setSelectedRoomId: (selectedRoomId) => set({ selectedRoomId }),
  setSelectedItemIds: (selectedItemIds) => set({ selectedItemIds }),
  selectAllItems: (itemIds) => set({ selectedItemIds: itemIds }),
  toggleSelectedItem: (itemId) => set((state) => ({
    selectedItemIds: state.selectedItemIds.includes(itemId)
      ? state.selectedItemIds.filter((id) => id !== itemId)
      : [...state.selectedItemIds, itemId],
  })),
  moveQueueItem: (auctionId, direction) => set((state) => {
    const currentIndex = state.queue.findIndex((item) => item.id === auctionId);
    const nextIndex = currentIndex + direction;
    if (currentIndex === -1 || nextIndex < 0 || nextIndex >= state.queue.length) {
      return state;
    }
    const next = [...state.queue];
    const [moved] = next.splice(currentIndex, 1);
    next.splice(nextIndex, 0, moved);
    return {
      queue: next.map((item, index) => ({ ...item, lotOrder: index + 1 })),
    };
  }),
  reset: () => set(initialState),
}));

export type { RoomAuctionRow };
