import type { ReactNode } from 'react';

interface AppCardProps {
  title?: ReactNode;
  extra?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function AppCard({ title, extra, children, className = '' }: AppCardProps) {
  return (
    <section className={`glass-panel rounded-card p-5 ${className}`}>
      {(title || extra) && (
        <div className="mb-4 flex items-center justify-between gap-4">
          {title && <h2 className="text-lg font-semibold text-text-main">{title}</h2>}
          {extra}
        </div>
      )}
      {children}
    </section>
  );
}
