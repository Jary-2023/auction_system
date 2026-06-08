import { getMe, updateUserProfile } from '@/lib/api-client';
import { http } from './http';

export const accountService = {
  getMe: () => http.wrap(getMe()),
  updateProfile: (payload: Parameters<typeof updateUserProfile>[0]) => http.wrap(updateUserProfile(payload)),
};
