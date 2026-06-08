import type { ReactNode } from 'react';

interface SectionHeaderProps {
  eyebrow?: string;
  title: string;
  description?: string;
  extra?: ReactNode;
}

export function SectionHeader({ eyebrow, title, description, extra }: SectionHeaderProps) {
  return (
    <div className="mb-4 space-y-3 md:mb-5 md:flex md:items-end md:justify-between md:gap-6 md:space-y-0">
      <div>
        {eyebrow ? <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">{eyebrow}</p> : null}
        <h1 className="text-xl font-bold text-text-main md:text-2xl">{title}</h1>
        {description ? <p className="mt-1 text-sm leading-6 text-text-muted">{description}</p> : null}
      </div>
      {extra ? <div className="md:shrink-0">{extra}</div> : null}
    </div>
  );
}
