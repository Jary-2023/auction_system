interface PriceTextProps {
  value: string | number | undefined;
  size?: 'sm' | 'md' | 'lg';
}

const sizeMap = {
  sm: { symbol: 'text-[11px]', amount: 'text-base' },
  md: { symbol: 'text-sm', amount: 'text-xl' },
  lg: { symbol: 'text-base', amount: 'text-3xl' },
};

function parsePrice(value: string | number | undefined) {
  const normalized = Number(String(value ?? 0).replace(/[^\d.-]/g, ''));
  return Number.isFinite(normalized) ? normalized : 0;
}

function formatPriceAmount(value: string | number | undefined) {
  return new Intl.NumberFormat('zh-CN', {
    maximumFractionDigits: 0,
  }).format(Math.trunc(parsePrice(value)));
}

export function PriceText({ value, size = 'md' }: PriceTextProps) {
  const classes = sizeMap[size];

  return (
    <span className="inline-flex max-w-full flex-nowrap items-baseline gap-0.5 whitespace-nowrap leading-none text-primary">
      <span className={`${classes.symbol} font-semibold`}>{'\u00a5'}</span>
      <span className={`${classes.amount} font-bold tabular-nums`}>{formatPriceAmount(value)}</span>
    </span>
  );
}
