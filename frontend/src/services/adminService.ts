import { getAdminDashboard, reviewContentTask, reviewSellerApplicationByAdmin, reviewWithdrawRequest } from '@/lib/api-client';
import { http } from './http';

export const adminService = {
  getDashboard: () => http.wrap(getAdminDashboard()),
  reviewSellerApplication: (userId: string, payload: Parameters<typeof reviewSellerApplicationByAdmin>[1]) => http.wrap(reviewSellerApplicationByAdmin(userId, payload)),
  reviewContentTask: (taskId: string, payload: Parameters<typeof reviewContentTask>[1]) => http.wrap(reviewContentTask(taskId, payload)),
  reviewWithdrawRequest: (requestId: string, payload: Parameters<typeof reviewWithdrawRequest>[1]) => http.wrap(reviewWithdrawRequest(requestId, payload)),
};
