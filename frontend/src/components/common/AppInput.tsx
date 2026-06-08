import type { InputHTMLAttributes, ReactNode } from 'react';

interface AppInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'prefix'> {
  prefix?: ReactNode;
}

export function AppInput({ prefix, className = '', ...props }: AppInputProps) {
  return (
    <label className={`flex h-10 items-center gap-2 rounded-button border border-border-soft bg-bg-card-soft px-3 text-text-sub focus-within:border-primary/60 ${className}`}>
      {prefix}
      <input className="w-full bg-transparent text-sm text-text-main outline-none placeholder:text-text-muted" {...props} />
    </label>
  );
}
