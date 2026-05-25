import React from 'react';

export function useBidCooldown(durationMs = 1000) {
  const [cooldownUntil, setCooldownUntil] = React.useState(0);
  const [nowMs, setNowMs] = React.useState(Date.now());

  React.useEffect(() => {
    if (cooldownUntil <= Date.now()) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= cooldownUntil) {
        window.clearInterval(timer);
      }
    }, 100);

    return () => window.clearInterval(timer);
  }, [cooldownUntil]);

  const remainingMs = Math.max(0, cooldownUntil - nowMs);

  function startCooldown() {
    const nextNow = Date.now();
    setNowMs(nextNow);
    setCooldownUntil(nextNow + durationMs);
  }

  function resetCooldown() {
    const nextNow = Date.now();
    setNowMs(nextNow);
    setCooldownUntil(0);
  }

  return {
    isCoolingDown: remainingMs > 0,
    remainingMs,
    startCooldown,
    resetCooldown,
  };
}
