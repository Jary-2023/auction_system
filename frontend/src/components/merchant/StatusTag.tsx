import { AppBadge } from '@/components/common/AppBadge';
import type { AuctionStatus } from '@/types/common';

interface StatusTagProps {
  status: AuctionStatus | string;
}

export function StatusTag({ status }: StatusTagProps) {
  return <AppBadge status={status} />;
}
