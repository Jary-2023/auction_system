import { beforeEach, describe, expect, it } from 'vitest';
import { useMerchantWorkspaceStore } from '@/stores/useMerchantWorkspaceStore';

describe('useMerchantWorkspaceStore', () => {
  beforeEach(() => {
    useMerchantWorkspaceStore.getState().reset();
  });

  it('toggles selected items', () => {
    useMerchantWorkspaceStore.getState().toggleSelectedItem('item-1');
    useMerchantWorkspaceStore.getState().toggleSelectedItem('item-2');
    useMerchantWorkspaceStore.getState().toggleSelectedItem('item-1');

    expect(useMerchantWorkspaceStore.getState().selectedItemIds).toEqual(['item-2']);
  });

  it('moves queue items and rewrites lot order', () => {
    useMerchantWorkspaceStore.getState().setQueue([
      { id: 'a', title: 'A', lotOrder: 1, liveRoomTitle: 'R', itemId: '1', liveRoomId: 'r', startingPrice: 1, currentPrice: 1, incrementAmount: 1, startTime: '', endTime: '', extensionSeconds: 10, extensionTriggerSeconds: 20, status: 'SCHEDULED' },
      { id: 'b', title: 'B', lotOrder: 2, liveRoomTitle: 'R', itemId: '2', liveRoomId: 'r', startingPrice: 1, currentPrice: 1, incrementAmount: 1, startTime: '', endTime: '', extensionSeconds: 10, extensionTriggerSeconds: 20, status: 'SCHEDULED' },
    ]);

    useMerchantWorkspaceStore.getState().moveQueueItem('b', -1);
    const queue = useMerchantWorkspaceStore.getState().queue;

    expect(queue.map((item) => item.id)).toEqual(['b', 'a']);
    expect(queue.map((item) => item.lotOrder)).toEqual([1, 2]);
  });

  it('replaces workspace payload', () => {
    useMerchantWorkspaceStore.getState().replaceWorkspace({
      items: [{ id: 'i1', name: 'x', category: '', imageUrl: '', imageUrls: [], description: '', source: '', era: '', specification: '', inventory: 1, reviewStatus: 'draft', usageCount: 0, liveRooms: [] }],
      rooms: [],
      selectedRoomId: 'room-1',
      queue: [],
    });

    const state = useMerchantWorkspaceStore.getState();
    expect(state.items).toHaveLength(1);
    expect(state.selectedRoomId).toBe('room-1');
  });
});
