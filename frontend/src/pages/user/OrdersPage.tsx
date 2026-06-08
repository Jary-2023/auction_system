import { useEffect } from 'react';
import { ChevronRight, ReceiptText } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppCard } from '@/components/common/AppCard';
import { EmptyState } from '@/components/common/EmptyState';
import { SectionHeader } from '@/components/common/SectionHeader';
import { orderService } from '@/services/orderService';
import { useUserAccountStore } from '@/stores/useUserAccountStore';
import type { Order } from '@/types/order';

function getStatusLabel(order: Order) {
  if (order.paymentStatus === 'PENDING') return '待支付';
  if (order.shippingStatus === 'AFTER_SALE') return '售后中';
  if (order.shippingStatus === 'DELIVERED') return '已签收';
  if (order.shippingStatus === 'SHIPPED') return '已发货';
  if (order.paymentStatus === 'PAID') return '已支付';
  return '处理中';
}

export function OrdersPage() {
  const orders = useUserAccountStore((state) => state.orders);
  const setOrders = useUserAccountStore((state) => state.setOrders);

  useEffect(() => {
    void orderService.listUserOrders().then((result) => setOrders(result.data));
  }, [setOrders]);

  return (
    <div className="space-y-4">
      <SectionHeader eyebrow="Orders" title="我的订单" description="查看成交订单、支付状态和售后入口。" />
      {orders.length ? (
        <div className="grid grid-cols-1 gap-3">
          {orders.map((order) => (
            <Link key={order.id} to={`/orders/${order.id}`} className="block">
              <AppCard className="rounded-[22px]">
                <div className="flex items-start gap-3">
                  <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primary/12 text-primary">
                    <ReceiptText className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-3">
                      <p className="truncate text-sm font-semibold text-text-main">{order.lotTitle}</p>
                      <ChevronRight className="h-4 w-4 text-text-muted" />
                    </div>
                    <p className="mt-1 text-xs text-text-muted">{order.orderNo}</p>
                    <div className="mt-3 flex items-center justify-between gap-3">
                      <span className="text-sm text-primary">¥ {order.amount}</span>
                      <span className="rounded-full bg-bg-card-soft px-3 py-1 text-xs text-text-sub surface-border">{getStatusLabel(order)}</span>
                    </div>
                  </div>
                </div>
              </AppCard>
            </Link>
          ))}
        </div>
      ) : (
        <EmptyState title="暂无订单" description="竞拍成交后，订单会显示在这里。" />
      )}
    </div>
  );
}
