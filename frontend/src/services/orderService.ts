import {
  createAfterSale,
  getOrderDetail,
  listDesktopOrders,
  listUserOrders,
  payOrderById,
  reviewAfterSale,
  updateOrderFulfillment,
} from '@/lib/api-client';
import { http } from './http';

export const orderService = {
  listUserOrders: () => http.wrap(listUserOrders()),
  listMerchantOrders: () => http.wrap(listDesktopOrders()),
  getOrderDetail: (orderId: string) => http.wrap(getOrderDetail(orderId)),
  payOrder: (orderId: string) => http.wrap(payOrderById(orderId)),
  updateFulfillment: (orderId: string, payload: Parameters<typeof updateOrderFulfillment>[1]) => http.wrap(updateOrderFulfillment(orderId, payload)),
  createAfterSale: (orderId: string, payload: Parameters<typeof createAfterSale>[1]) => http.wrap(createAfterSale(orderId, payload)),
  reviewAfterSale: (orderId: string, requestId: string, payload: Parameters<typeof reviewAfterSale>[2]) => http.wrap(reviewAfterSale(orderId, requestId, payload)),
};
