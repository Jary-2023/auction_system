import { useMemo } from 'react';
import { AppTabs } from '@/components/common/AppTabs';
import { EmptyState } from '@/components/common/EmptyState';
import { SectionHeader } from '@/components/common/SectionHeader';
import { UpcomingCard } from '@/components/user/UpcomingCard';
import { useRealtimeLots } from '@/hooks/useRealtimeLots';
import { useTabs } from '@/hooks/useTabs';
import { useSession } from '@/hooks/useSession';
import type { Lot } from '@/types/lot';

type Tab = 'today' | 'tomorrow' | 'week';

function getScopeDateKey(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function filterLotsByScope(lots: Lot[], scope: Tab) {
  const now = new Date();
  const todayKey = getScopeDateKey(now);
  const tomorrowKey = getScopeDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const weekEndKey = getScopeDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 6));

  return lots.filter((lot) => {
    const startDate = new Date(lot.startTime);
    if (Number.isNaN(startDate.getTime())) {
      return false;
    }

    const lotDateKey = getScopeDateKey(startDate);
    if (scope === 'today') {
      return lotDateKey === todayKey;
    }
    if (scope === 'tomorrow') {
      return lotDateKey === tomorrowKey;
    }
    return lotDateKey >= todayKey && lotDateKey <= weekEndKey;
  });
}

export function UpcomingPage() {
  const { activeTab, setActiveTab } = useTabs<Tab>('today');
  useSession();
  const { lots } = useRealtimeLots();

  const visibleLots = useMemo(() => {
    const liveAndUpcomingLots = lots
      .filter((lot) => lot.status === 'upcoming' || lot.status === 'live' || lot.status === 'bidding')
      .sort((left, right) => {
        const leftWeight = left.status === 'live' || left.status === 'bidding' ? 0 : 1;
        const rightWeight = right.status === 'live' || right.status === 'bidding' ? 0 : 1;

        if (leftWeight !== rightWeight) {
          return leftWeight - rightWeight;
        }

        return new Date(left.startTime).getTime() - new Date(right.startTime).getTime();
      });

    return filterLotsByScope(liveAndUpcomingLots, activeTab);
  }, [activeTab, lots]);

  return (
    <div className="space-y-4">
      <SectionHeader
        eyebrow="Upcoming"
        title="开拍"
        description="优先显示当前正在开拍的拍品，其次显示即将开始的场次。"
        extra={
          <AppTabs
            active={activeTab}
            onChange={setActiveTab}
            tabs={[
              { label: '今日', value: 'today' },
              { label: '明日', value: 'tomorrow' },
              { label: '本周', value: 'week' },
            ]}
          />
        }
      />
      {visibleLots.length ? (
        <div className="grid grid-cols-1 gap-3">
          {visibleLots.map((lot) => (
            <UpcomingCard key={lot.id} lot={lot} />
          ))}
        </div>
      ) : (
        <EmptyState title="暂无开拍数据" description="当前时间范围内没有可展示的直播拍品。" />
      )}
    </div>
  );
}
