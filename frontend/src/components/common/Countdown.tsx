import { useCountdown } from '@/hooks/useCountdown';

interface CountdownProps {
  seconds?: number;
  compact?: boolean;
}

export function Countdown({ seconds = 7200, compact = false }: CountdownProps) {
  const time = useCountdown(seconds);
  const boxes = [time.hours, time.minutes, time.seconds];

  return (
    <div className="flex items-center gap-1.5">
      {boxes.map((item, index) => (
        <div className="flex items-center gap-1.5" key={`${item}-${index}`}>
          <span className={`border border-border-soft bg-bg-main text-center font-semibold text-text-main ${compact ? 'min-w-8 px-2 py-1 text-xs' : 'min-w-11 px-3 py-2 text-base'}`}>
            {item}
          </span>
          {index < boxes.length - 1 && <span className="text-text-muted">:</span>}
        </div>
      ))}
    </div>
  );
}
