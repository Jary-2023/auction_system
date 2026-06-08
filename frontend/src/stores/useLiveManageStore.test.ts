import { beforeEach, describe, expect, it } from 'vitest';
import { useLiveManageStore } from '@/stores/useLiveManageStore';

describe('useLiveManageStore', () => {
  beforeEach(() => {
    useLiveManageStore.getState().reset();
  });

  it('replaces workspace', () => {
    useLiveManageStore.getState().replaceWorkspace({
      rooms: [],
      selectedRoomId: 'room-1',
      auctionQueue: [],
      ruleForm: null,
      streamMedia: { protocol: 'RTMP', ingestBaseUrl: 'rtmp://localhost/live', playbackBaseUrl: 'https://cdn/live', recordBaseUrl: 'https://cdn/recordings', provider: 'internal-config' },
      streamSession: null,
      playbackRecords: [],
    });

    expect(useLiveManageStore.getState().selectedRoomId).toBe('room-1');
    expect(useLiveManageStore.getState().streamMedia?.protocol).toBe('RTMP');
  });

  it('moves auction queue item', () => {
    useLiveManageStore.getState().setAuctionQueue([
      { id: '1', itemId: 'a', liveRoomId: 'room', liveRoomTitle: '场次', title: 'A', startingPrice: 1, currentPrice: 1, incrementAmount: 1, startTime: '', endTime: '', extensionSeconds: 10, extensionTriggerSeconds: 20, lotOrder: 1, status: 'SCHEDULED' },
      { id: '2', itemId: 'b', liveRoomId: 'room', liveRoomTitle: '场次', title: 'B', startingPrice: 1, currentPrice: 1, incrementAmount: 1, startTime: '', endTime: '', extensionSeconds: 10, extensionTriggerSeconds: 20, lotOrder: 2, status: 'SCHEDULED' },
    ]);

    useLiveManageStore.getState().moveAuctionQueueItem('2', '1');
    expect(useLiveManageStore.getState().auctionQueue.map((item) => item.id)).toEqual(['2', '1']);
  });

  it('updates stream state independently', () => {
    useLiveManageStore.getState().setStreamState({
      streamSession: {
        id: 1,
        liveRoomId: 'room-1',
        sellerId: 1,
        protocol: 'RTMP',
        provider: 'internal-config',
        ingestUrl: 'rtmp://localhost/live/room-1',
        playbackUrl: 'https://cdn/live/room-1.m3u8',
        streamKeyMasked: 'abcd****wxyz',
        authToken: 'token',
        streamName: 'room-1-stream',
        resolution: '1280x720',
        videoBitrateKbps: 2500,
        audioBitrateKbps: 128,
        frameRate: 30,
        reconnectPolicy: { maxRetries: 6, backoffMs: 1500 },
        status: 'READY',
      },
    });

    expect(useLiveManageStore.getState().streamSession?.status).toBe('READY');
  });
});
