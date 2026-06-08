import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AppButton } from '@/components/common/AppButton';
import { AppCard } from '@/components/common/AppCard';
import { EmptyState } from '@/components/common/EmptyState';
import { SectionHeader } from '@/components/common/SectionHeader';
import { useActionCooldown } from '@/hooks/useActionCooldown';
import { orderService } from '@/services/orderService';
import { useUserAccountStore } from '@/stores/useUserAccountStore';

function formatTime(value?: string | null) {
  return value ? new Date(value).toLocaleString('zh-CN') : '-';
}

export function OrderDetailPage() {
  const { orderId } = useParams();
  const order = useUserAccountStore((state) => state.currentOrder);
  const setCurrentOrder = useUserAccountStore((state) => state.setCurrentOrder);
  const [busy, setBusy] = useState<'pay' | 'after_sale' | null>(null);
  const { isCooling, triggerCooldown } = useActionCooldown(1000);

  useEffect(() => {
    if (!orderId) return;
    void orderService.getOrderDetail(orderId).then((result) => setCurrentOrder(result.data));
    return () => setCurrentOrder(null);
  }, [orderId, setCurrentOrder]);

  if (!order) {
    return <EmptyState title="加载中" description="正在获取订单详情。" />;
  }

  async function handlePay() {
    if (!orderId || isCooling('pay')) return;
    triggerCooldown('pay');
    setBusy('pay');
    try {
      const result = await orderService.payOrder(orderId);
      setCurrentOrder(result.data);
    } finally {
      setBusy(null);
    }
  }

  async function handleAfterSale() {
    if (!orderId || isCooling('after-sale')) return;
    triggerCooldown('after-sale');
    setBusy('after_sale');
    try {
      const result = await orderService.createAfterSale(orderId, {
        type: 'refund',
        reason: '用户在订单详情页发起售后申请',
        evidences: [
          {
            fileUrl: 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=400&q=80',
            fileType: 'image',
          },
        ],
      });
      setCurrentOrder(result.data);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <SectionHeader eyebrow="Order Detail" title="订单详情" description="查看支付、物流和售后状态。" />

      <AppCard title="订单信息" className="rounded-[22px]">
        <div className="grid grid-cols-1 gap-3 text-sm">
          {[
            ['订单编号', order.orderNo],
            ['拍品名称', order.lotTitle],
            ['买家', order.buyer],
            ['成交金额', `¥ ${order.amount}`],
            ['支付状态', order.paymentStatus || '-'],
            ['履约状态', order.shippingStatus || '-'],
            ['收货人', order.receiverName || '-'],
            ['联系方式', order.receiverPhone || '-'],
            ['收货地址', order.receiverAddress || '-'],
          ].map(([label, value]) => (
            <div key={label} className="rounded-2xl bg-bg-card-soft p-4">
              <p className="text-[11px] text-text-muted">{label}</p>
              <p className="mt-2 text-sm text-text-main">{value}</p>
            </div>
          ))}
        </div>
      </AppCard>

      <AppCard title="订单操作" className="rounded-[22px]">
        <div className="space-y-3">
          <AppButton className="h-12 w-full rounded-2xl text-base" onClick={() => void handlePay()} disabled={busy !== null || isCooling('pay') || order.paymentStatus === 'PAID'}>
            {busy === 'pay' ? '处理中...' : order.paymentStatus === 'PAID' ? '已支付' : '立即支付'}
          </AppButton>
          <AppButton variant="secondary" className="h-12 w-full rounded-2xl" onClick={() => void handleAfterSale()} disabled={busy !== null || isCooling('after-sale')}>
            {busy === 'after_sale' ? '提交中...' : '申请售后'}
          </AppButton>
        </div>

        <div className="mt-5 space-y-2 text-sm text-text-sub">
          <p>支付单号：{order.paymentOrder?.externalPaymentNo || '-'}</p>
          <p>支付时间：{formatTime(order.paymentOrder?.paidAt)}</p>
          <p>物流公司：{order.shipment?.courierCompany || '-'}</p>
          <p>运单号：{order.shipment?.trackingNo || '-'}</p>
          <p>发货时间：{formatTime(order.shipment?.shippedAt)}</p>
        </div>
      </AppCard>

      <AppCard title="售后记录" className="rounded-[22px]">
        {order.afterSaleRequests?.length ? (
          <div className="space-y-3">
            {order.afterSaleRequests.map((item) => (
              <div key={item.id} className="rounded-2xl bg-bg-card-soft p-4 surface-border">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-semibold text-text-main">{item.type}</p>
                  <span className="text-sm text-primary">{item.status}</span>
                </div>
                <p className="mt-2 text-sm text-text-sub">{item.reason}</p>
                <p className="mt-2 text-[11px] text-text-muted">{item.resolution || '等待商家处理'}</p>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState title="暂无售后记录" description="支付后如需退款或售后，可在此提交。" />
        )}
      </AppCard>
    </div>
  );
}
