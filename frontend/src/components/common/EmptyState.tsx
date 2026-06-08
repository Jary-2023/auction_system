import { Inbox } from 'lucide-react';

interface EmptyStateProps {
  title?: string;
  description?: string;
}

export function EmptyState({ title = '暂无数据', description = '当前筛选条件下暂无内容' }: EmptyStateProps) {
  return (
    <div className="flex min-h-48 flex-col items-center justify-center rounded-card border border-dashed border-border-soft bg-bg-card/40 text-center">
      <Inbox className="mb-3 h-10 w-10 text-text-muted" />
      <p className="font-medium text-text-main">{title}</p>
      <p className="mt-1 text-sm text-text-muted">{description}</p>
    </div>
  );
}
