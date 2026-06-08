import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        'bg-main': 'var(--bg-main)',
        'bg-page': 'var(--bg-page)',
        'bg-card': 'var(--bg-card)',
        'bg-card-soft': 'var(--bg-card-soft)',
        'border-soft': 'var(--border-soft)',
        primary: 'var(--primary)',
        'primary-hover': 'var(--primary-hover)',
        purple: 'var(--purple)',
        green: 'var(--green)',
        gold: 'var(--gold)',
        danger: 'var(--danger)',
        warning: 'var(--warning)',
        'text-main': 'var(--text-main)',
        'text-sub': 'var(--text-sub)',
        'text-muted': 'var(--text-muted)',
      },
      borderRadius: {
        card: '16px',
        'card-lg': '20px',
        button: '12px',
      },
      boxShadow: {
        glow: '0 0 36px rgba(255, 45, 85, 0.18)',
        card: '0 18px 50px rgba(0, 0, 0, 0.28)',
      },
      fontFamily: {
        sans: ['Inter', 'PingFang SC', 'Microsoft YaHei', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
