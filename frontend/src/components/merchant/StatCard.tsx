import type { ComponentType } from 'react';

interface StatCardProps {
  icon: ComponentType<{ className?: string }>;
  title: string;
  value: string;
  trend: string;
}

export function StatCard({ icon: Icon, title, value, trend }: StatCardProps) {
  return (
    <div className="rounded-card bg-bg-card p-5 surface-border interactive-card">
      <div className="flex items-center justify-between">
        <div className="grid h-11 w-11 place-items-center rounded-card bg-primary/12 text-primary">
          <Icon className="h-5 w-5" />
        </div>
        <span className="text-sm text-green">{trend}</span>
      </div>
      <p className="mt-5 text-sm text-text-muted">{title}</p>
      <p className="mt-2 text-2xl font-bold text-text-main">{value}</p>
    </div>
  );
}
