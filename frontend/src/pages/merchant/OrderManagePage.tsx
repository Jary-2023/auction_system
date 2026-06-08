import { CreditCard, PackageCheck, ReceiptText, RotateCcw, Search, Truck, WalletCards } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppButton } from '@/components/common/AppButton';
import { AppCard } from '@/components/common/AppCard';
import { SectionHeader } from '@/components/common/SectionHeader';
import { DataTable } from '@/components/merchant/DataTable';
import { StatusTag } from '@/components/merchant/StatusTag';
import { orderService } from '@/services/orderService';
import type { TableColumn } from '@/types/common';
import type { Order } from '@/types/order';

function formatTime(value: string) {
  return new Date(value).toLocaleString('zh-CN', { hour12: false });
}

function SummaryCard(props: { title: string; value: string; icon: ReactNode; tone: string; hint: string }) {
  return (
    <div className="rounded-[18px] border border-border-soft bg-[#101725] p-5">
      <div className="flex items-center gap-4">
        <div className={`grid h-14 w-14 place-items-center rounded-[16px] ${props.tone}`}>{props.icon}</div>
        <div>
          <p className="text-sm text-text-muted">{props.title}</p>
          <p className="mt-2 text-[28px] font-semibold leading-none text-text-main">{props.value}</p>
          <p className="mt-3 text-xs text-text-muted">{props.hint}</p>
        </div>
      </div>
    </div>
  );
}

function getOrderBucket(order: Order) {
  const hasAfterSale = (order.afterSaleRequests?.length || 0) > 0;
  if (hasAfterSale) return 'after_sale';
  if (order.paymentStatus !== 'PAID') return 'pending_payment';
  if (order.shippingStatus === 'DELIVERED') return 'completed';
  return 'pending_shipment';
}

function getShippingStatusLabel(status?: string) {
  switch (String(status || '').toUpperCase()) {
    case 'PENDING':
      return '待发货';
    case 'SHIPPED':
      return '已发货';
    case 'DELIVERED':
      return '已签收';
    default:
      return status || '待发货';
  }
}

export function OrderManagePage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    void orderService.listMerchantOrders().then((result) => {
      setOrders(result.data);
      setSelectedOrderId(result.data[0]?.id || '');
    });
  }, []);

  async function handleShip(orderId: string) {
    const targetOrder = orders.find((item) => item.id === orderId);
    if (!targetOrder || targetOrder.paymentStatus !== 'PAID') {
      setMessage('只有已支付订单才能发货。未支付订单不会再触发发货，也不应该触发保证金扣罚。');
      return;
    }

    setBusyOrderId(orderId);
    try {
      setMessage('');
      const result = await orderService.updateFulfillment(orderId, {
        shippingStatus: 'SHIPPED',
        courierCompany: '顺丰速运',
        trackingNo: `SF-${orderId}-${Date.now()}`,
      });
      setOrders((prev) => prev.map((item) => (item.id === orderId ? result.data : item)));
      setSelectedOrderId(orderId);
      setMessage('发货状态已更新。');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '发货失败');
    } finally {
      setBusyOrderId(null);
    }
  }

  const selectedOrder = useMemo(
    () => orders.find((item) => item.id === selectedOrderId) || orders[0] || null,
    [orders, selectedOrderId],
  );

  const columns: TableColumn<Order>[] = [
    {
      key: 'orderNo',
      title: '订单编号',
      render: (record) => (
        <button type="button" onClick={() => setSelectedOrderId(record.id)} className="text-left text-text-sub hover:text-primary">
          {record.orderNo}
        </button>
      ),
    },
    { key: 'buyer', title: '买家' },
    { key: 'lotTitle', title: '拍品信息' },
    { key: 'amount', title: '成交金额' },
    {
      key: 'paymentStatus',
      title: '支付方式',
      render: (record) => <span className="text-text-sub">{record.paymentOrder?.paymentChannel || '待支付'}</span>,
    },
    {
      key: 'status',
      title: '订单状态',
      render: (record) => {
        const bucket = getOrderBucket(record);
        if (bucket === 'pending_payment') return <StatusTag status="pending_payment" />;
        if (bucket === 'pending_shipment') return <StatusTag status="pending_delivery" />;
        if (bucket === 'completed') return <StatusTag status="sold" />;
        return <StatusTag status="ended" />;
      },
    },
    {
      key: 'shippingStatus',
      title: '发货状态',
      render: (record) => <span className="text-sm text-text-sub">{getShippingStatusLabel(record.shippingStatus)}</span>,
    },
    {
      key: 'createdAt',
      title: '下单时间',
      render: (record) => formatTime(record.createdAt),
    },
    {
      key: 'action',
      title: '操作',
      render: (record) => (
        <div className="flex gap-3 text-sm">
          <button type="button" className="text-primary" onClick={() => setSelectedOrderId(record.id)}>查看详情</button>
          <button
            type="button"
            className="text-primary disabled:text-text-muted"
            onClick={() => void handleShip(record.id)}
            disabled={busyOrderId === record.id || record.paymentStatus !== 'PAID' || record.shippingStatus === 'DELIVERED'}
          >
            {busyOrderId === record.id ? '处理中...' : '发货'}
          </button>
          <button type="button" className="text-text-sub">更多</button>
        </div>
      ),
    },
  ];

  const summary = useMemo(() => ({
    total: orders.length,
    pendingPayment: orders.filter((item) => getOrderBucket(item) === 'pending_payment').length,
    pendingShipment: orders.filter((item) => getOrderBucket(item) === 'pending_shipment').length,
    completed: orders.filter((item) => getOrderBucket(item) === 'completed').length,
    afterSale: orders.filter((item) => getOrderBucket(item) === 'after_sale').length,
  }), [orders]);

  return (
    <div className="space-y-5">
      <SectionHeader
        eyebrow="Merchant Orders"
        title="订单管理"
        description="订单列表、履约处理和详情面板统一按商家后台口径展示，待付款、待发货、已完成、售后中互斥统计。"
      />

      {message ? <div className="rounded-[16px] border border-primary/30 bg-primary/10 px-4 py-3 text-sm text-text-main">{message}</div> : null}

      <div className="grid gap-4 xl:grid-cols-5">
        <SummaryCard title="全部订单" value={String(summary.total)} icon={<ReceiptText className="h-7 w-7 text-primary" />} tone="bg-primary/15" hint="当前商家全部订单" />
        <SummaryCard title="待付款" value={String(summary.pendingPayment)} icon={<WalletCards className="h-7 w-7 text-purple" />} tone="bg-purple/15" hint="等待买家完成支付" />
        <SummaryCard title="待发货" value={String(summary.pendingShipment)} icon={<Truck className="h-7 w-7 text-blue-300" />} tone="bg-blue-500/15" hint="已支付但尚未签收" />
        <SummaryCard title="已完成" value={String(summary.completed)} icon={<PackageCheck className="h-7 w-7 text-green" />} tone="bg-green/15" hint="已签收或已完成订单" />
        <SummaryCard title="售后中" value={String(summary.afterSale)} icon={<CreditCard className="h-7 w-7 text-slate-300" />} tone="bg-slate-500/15" hint="存在退款或售后申请" />
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-[18px] border border-border-soft bg-[#101725] p-4">
        <div className="relative min-w-[260px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
          <input
            placeholder="请输入订单编号 / 买家昵称 / 拍品名称"
            className="h-11 w-full rounded-[14px] border border-border-soft bg-[#0f1522] pl-10 pr-4 text-sm text-text-main outline-none placeholder:text-text-muted"
          />
        </div>
        <input type="date" className="h-11 rounded-[14px] border border-border-soft bg-[#0f1522] px-3 text-sm text-text-main outline-none" />
        <input type="date" className="h-11 rounded-[14px] border border-border-soft bg-[#0f1522] px-3 text-sm text-text-main outline-none" />
        <select className="h-11 rounded-[14px] border border-border-soft bg-[#0f1522] px-3 text-sm text-text-main outline-none"><option>全部订单状态</option></select>
        <select className="h-11 rounded-[14px] border border-border-soft bg-[#0f1522] px-3 text-sm text-text-main outline-none"><option>全部支付状态</option></select>
        <select className="h-11 rounded-[14px] border border-border-soft bg-[#0f1522] px-3 text-sm text-text-main outline-none"><option>全部发货状态</option></select>
        <AppButton variant="secondary"><RotateCcw className="h-4 w-4" />重置</AppButton>
        <AppButton>导出订单</AppButton>
      </div>

      <AppCard title="订单列表">
        <DataTable columns={columns} data={orders} rowKey="id" />
      </AppCard>

      <AppCard
        title={selectedOrder ? `订单详情 · ${selectedOrder.orderNo}` : '订单详情'}
        extra={<span className="rounded-full bg-white/5 px-3 py-1 text-xs text-text-muted">当前仅展示已接入字段</span>}
      >
        {selectedOrder ? (
          <div className="grid gap-4 xl:grid-cols-5">
            <div className="rounded-[16px] bg-[#111827] p-4">
              <p className="text-sm font-semibold text-text-main">收货信息</p>
              <div className="mt-4 space-y-3 text-sm text-text-sub">
                <p>收货人：{selectedOrder.receiverName || '待补充'}</p>
                <p>手机号：{selectedOrder.receiverPhone || '待补充'}</p>
                <p>收货地址：{selectedOrder.receiverAddress || '待补充'}</p>
              </div>
            </div>

            <div className="rounded-[16px] bg-[#111827] p-4">
              <p className="text-sm font-semibold text-text-main">物流信息</p>
              <div className="mt-4 space-y-3 text-sm text-text-sub">
                <p>物流公司：{selectedOrder.shipment?.courierCompany || '待填写'}</p>
                <p>运单编号：{selectedOrder.shipment?.trackingNo || '待填写'}</p>
                <p>当前状态：{getShippingStatusLabel(selectedOrder.shipment?.status)}</p>
              </div>
            </div>

            <div className="rounded-[16px] bg-[#111827] p-4">
              <p className="text-sm font-semibold text-text-main">支付信息</p>
              <div className="mt-4 space-y-3 text-sm text-text-sub">
                <p>支付方式：{selectedOrder.paymentOrder?.paymentChannel || '未支付'}</p>
                <p>支付状态：{selectedOrder.paymentOrder?.status || '待支付'}</p>
                <p>实付金额：<span className="font-semibold text-primary">{selectedOrder.amount}</span></p>
              </div>
            </div>

            <div className="rounded-[16px] bg-[#111827] p-4">
              <p className="text-sm font-semibold text-text-main">发票信息</p>
              <div className="mt-4 space-y-3 text-sm text-text-sub">
                <p>发票类型：待后端接入</p>
                <p>发票抬头：待后端接入</p>
                <p>开票状态：待后端接入</p>
              </div>
            </div>

            <div className="rounded-[16px] bg-[#111827] p-4">
              <p className="text-sm font-semibold text-text-main">售后信息</p>
              <div className="mt-4 space-y-3 text-sm text-text-sub">
                <p>售后状态：{selectedOrder.afterSaleRequests?.[0]?.status || '暂无'}</p>
                <p>售后类型：{selectedOrder.afterSaleRequests?.[0]?.type || '暂无'}</p>
                <p>申请原因：{selectedOrder.afterSaleRequests?.[0]?.reason || '暂无'}</p>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-[16px] bg-[#111827] p-5 text-sm text-text-muted">暂无订单详情。</div>
        )}
      </AppCard>
    </div>
  );
}

export default OrderManagePage;
