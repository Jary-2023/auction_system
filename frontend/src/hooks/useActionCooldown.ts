import { useEffect, useState } from 'react';

export function useActionCooldown(durationMs = 1000) {
  const [cooldowns, setCooldowns] = useState<Record<string, number>>({});

  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      setCooldowns((current) => {
        let changed = false;
        const next: Record<string, number> = {};

        Object.entries(current).forEach(([key, expiresAt]) => {
          if (expiresAt > now) {
            next[key] = expiresAt;
            return;
          }
          changed = true;
        });

        return changed ? next : current;
      });
    }, 200);

    return () => window.clearInterval(timer);
  }, []);

  function isCooling(key: string) {
    return (cooldowns[key] || 0) > Date.now();
  }

  function triggerCooldown(key: string, customDurationMs = durationMs) {
    setCooldowns((current) => ({
      ...current,
      [key]: Date.now() + customDurationMs,
    }));
  }

  return {
    isCooling,
    triggerCooldown,
  };
}
