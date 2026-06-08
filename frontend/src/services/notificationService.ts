import { listNotifications, markNotificationRead } from '@/lib/api-client';
import { http } from './http';

export const notificationService = {
  listNotifications: () => http.wrap(listNotifications()),
  markRead: (notificationId: string) => http.wrap(markNotificationRead(notificationId)),
};
