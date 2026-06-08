import type { Order } from '@/types/order';

export const mockOrders: Order[] = [
  {
    id: 'order_001',
    orderNo: 'ORDER-【订单编号占位】001',
    lotTitle: '【拍品名称占位】东方古典瓷器珍藏',
    buyer: '【用户昵称占位】A',
    amount: '【价格占位】128,000',
    status: 'pending_payment',
    createdAt: '【时间占位】2026-05-27 20:30',
  },
  {
    id: 'order_002',
    orderNo: 'ORDER-【订单编号占位】002',
    lotTitle: '【拍品名称占位】翡翠珠宝套装',
    buyer: '【用户昵称占位】B',
    amount: '【价格占位】238,000',
    status: 'pending_delivery',
    createdAt: '【时间占位】2026-05-26 21:10',
  },
  {
    id: 'order_003',
    orderNo: 'ORDER-【订单编号占位】003',
    lotTitle: '【拍品名称占位】金色机械腕表',
    buyer: '【用户昵称占位】C',
    amount: '【价格占位】56,800',
    status: 'sold',
    createdAt: '【时间占位】2026-05-25 19:45',
  },
];
