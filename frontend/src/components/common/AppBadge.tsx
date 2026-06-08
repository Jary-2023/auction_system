import type { ReactNode } from 'react';
import type { AuctionStatus } from '@/types/common';

interface AppBadgeProps {
  status: AuctionStatus | string;
  children?: ReactNode;
  className?: string;
}

const statusMap: Record<string, { label: string; className: string }> = {
  live: { label: '直播中', className: 'bg-primary/15 text-primary border-primary/30' },
  bidding: { label: '竞拍中', className: 'bg-green/15 text-green border-green/30' },
  upcoming: { label: '即将开拍', className: 'bg-purple/15 text-purple border-purple/30' },
  ended: { label: '已结束', className: 'bg-slate-500/15 text-slate-300 border-slate-400/20' },
  sold: { label: '已卖出', className: 'bg-gold/15 text-gold border-gold/30' },
  passed: { label: '已流拍', className: 'bg-danger/15 text-danger border-danger/30' },
  pending_payment: { label: '待付款', className: 'bg-warning/15 text-warning border-warning/30' },
  pending_delivery: { label: '待发货', className: 'bg-purple/15 text-purple border-purple/30' },
  draft: { label: '草稿', className: 'bg-slate-500/15 text-slate-300 border-slate-400/20' },
  disabled: { label: '已停用', className: 'bg-danger/15 text-danger border-danger/30' },
};

export function AppBadge({ status, children, className = '' }: AppBadgeProps) {
  const key = String(status || '').toLowerCase();
  const meta = statusMap[key] ?? { label: String(status), className: 'bg-white/10 text-text-sub border-white/10' };

  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium ${meta.className} ${className}`}>
      {children ?? meta.label}
    </span>
  );
}
