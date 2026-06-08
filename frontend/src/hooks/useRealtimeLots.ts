import { useEffect, useState } from 'react';
import { lotService } from '@/services/lotService';
import type { Lot } from '@/types/lot';

interface UseRealtimeLotsOptions {
  query?: Record<string, string | number | boolean | undefined>;
  refreshIntervalMs?: number;
}

export function useRealtimeLots(options: UseRealtimeLotsOptions = {}) {
  const { query, refreshIntervalMs = 10000 } = options;
  const [lots, setLots] = useState<Lot[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function loadLots() {
      try {
        const result = await lotService.listLots(query);
        if (!cancelled) {
          setLots(result.data);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadLots();
    const timer = window.setInterval(() => {
      void loadLots();
    }, refreshIntervalMs);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [query, refreshIntervalMs]);

  return { lots, loading, setLots };
}
