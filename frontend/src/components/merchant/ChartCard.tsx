import type { ReactNode } from 'react';
import { AppCard } from '@/components/common/AppCard';

interface ChartCardProps {
  title: string;
  children: ReactNode;
}

export function ChartCard({ title, children }: ChartCardProps) {
  return (
    <AppCard title={title}>
      <div className="h-72">{children}</div>
    </AppCard>
  );
}
