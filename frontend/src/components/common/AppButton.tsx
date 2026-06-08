import type { ButtonHTMLAttributes, ReactNode } from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';

interface AppButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  children: ReactNode;
}

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-gradient-to-r from-primary to-primary-hover text-white shadow-glow hover:brightness-110',
  secondary: 'bg-bg-card-soft text-text-main surface-border hover:border-primary/40',
  ghost: 'bg-transparent text-text-sub hover:bg-white/5 hover:text-text-main',
  danger: 'bg-danger text-white hover:brightness-110',
  outline: 'border border-primary/45 text-primary hover:bg-primary/10',
};

export function AppButton({ variant = 'primary', className = '', children, ...props }: AppButtonProps) {
  return (
    <button
      className={`inline-flex h-10 items-center justify-center gap-2 rounded-button px-4 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
