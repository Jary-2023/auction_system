import {
  createLiveStreamSession,
  endLiveRoom,
  getLiveStreamSettings,
  listLivePlaybackRecords,
  startLiveStreamSession,
  stopLiveStreamSession,
  heartbeatLiveStreamSession,
} from '@/lib/api-client';
import { http } from './http';

export const liveStreamService = {
  getSettings: (liveRoomId: string) => http.wrap(getLiveStreamSettings(liveRoomId)),
  createSession: (liveRoomId: string, payload: Parameters<typeof createLiveStreamSession>[1]) => http.wrap(createLiveStreamSession(liveRoomId, payload)),
  startSession: (liveRoomId: string, sessionId: string | number) => http.wrap(startLiveStreamSession(liveRoomId, sessionId)),
  heartbeatSession: (liveRoomId: string, sessionId: string | number, payload: Parameters<typeof heartbeatLiveStreamSession>[2]) => http.wrap(heartbeatLiveStreamSession(liveRoomId, sessionId, payload)),
  stopSession: (liveRoomId: string, sessionId: string | number, payload: Parameters<typeof stopLiveStreamSession>[2]) => http.wrap(stopLiveStreamSession(liveRoomId, sessionId, payload)),
  endRoom: (liveRoomId: string) => http.wrap(endLiveRoom(liveRoomId)),
  listPlaybackRecords: (liveRoomId: string) => http.wrap(listLivePlaybackRecords(liveRoomId)),
};
