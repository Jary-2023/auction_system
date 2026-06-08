import {
  getDesktopUserDetail,
  listDesktopUsers,
  setDesktopUserBlacklist,
  setDesktopUserVip,
  updateDesktopUserNote,
  updateDesktopUserTags,
} from '@/lib/api-client';
import { http } from './http';

export const userService = {
  listUsers: () => http.wrap(listDesktopUsers()),
  getUserDetail: (userId: string) => http.wrap(getDesktopUserDetail(userId)),
  updateUserTags: (userId: string, tags: string[]) => http.wrap(updateDesktopUserTags(userId, tags)),
  updateUserNote: (userId: string, note: string) => http.wrap(updateDesktopUserNote(userId, note)),
  setUserVip: (userId: string) => http.wrap(setDesktopUserVip(userId)),
  setUserBlacklist: (userId: string) => http.wrap(setDesktopUserBlacklist(userId)),
};
