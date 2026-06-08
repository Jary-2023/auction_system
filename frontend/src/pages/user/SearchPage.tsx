import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Clock3, Crown, Flame, Gavel, TrendingUp } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { EmptyState } from '@/components/common/EmptyState';
import { lotService } from '@/services/lotService';
import type { Lot } from '@/types/lot';

const SEARCH_HISTORY_KEY = 'auction-search-history';
const MAX_HISTORY = 10;

type RankingGroups = { hot: Lot[]; price: Lot[]; bid: Lot[] };

const initialRankings: RankingGroups = { hot: [], price: [], bid: [] };

function readHistory() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SEARCH_HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string' && item.trim()) : [];
  } catch {
    return [];
  }
}

function writeHistory(items: string[]) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(items.slice(0, MAX_HISTORY)));
}

function formatCurrency(value: string | number | undefined) {
  return `¥${Number(value || 0).toLocaleString('zh-CN')}`;
}

function buildSections(rankings: RankingGroups) {
  return [
    {
      key: 'hot',
      title: '人气飙升榜',
      icon: Flame,
      lots: rankings.hot,
    },
    {
      key: 'price',
      title: '高价潜力榜',
      icon: TrendingUp,
      lots: rankings.price,
    },
    {
      key: 'bid',
      title: '竞价激烈榜',
      icon: Gavel,
      lots: rankings.bid,
    },
  ];
}

export function SearchPage() {
  const navigate = useNavigate();
  const [history, setHistory] = useState<string[]>([]);
  const [rankings, setRankings] = useState<RankingGroups>(initialRankings);

  useEffect(() => {
    setHistory(readHistory());
    void lotService.getRankings().then((result) => setRankings(result.data));
  }, []);

  const historyRows = useMemo(() => history.slice(0, MAX_HISTORY), [history]);
  const sections = useMemo(() => buildSections(rankings), [rankings]);

  function commitSearch(keyword: string) {
    const normalized = keyword.trim();
    if (!normalized) return;

    const nextHistory = [normalized, ...history.filter((item) => item !== normalized)].slice(0, MAX_HISTORY);
    setHistory(nextHistory);
    writeHistory(nextHistory);
    navigate(`/lots?keyword=${encodeURIComponent(normalized)}`);
  }

  function clearHistory() {
    setHistory([]);
    writeHistory([]);
  }

  return (
    <div className="divide-y divide-border-soft">
      <section className="pb-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-text-main">
            <Clock3 className="h-4 w-4 text-text-main" />
            搜索历史
          </div>
          {history.length ? (
            <button type="button" onClick={clearHistory} className="text-xs text-text-muted transition hover:text-text-main">
              清空
            </button>
          ) : null}
        </div>

        {historyRows.length ? (
          <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
            {historyRows.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => commitSearch(item)}
                className="border-b border-border-soft py-3 text-left text-sm text-text-main transition hover:opacity-70"
              >
                {item}
              </button>
            ))}
          </div>
        ) : (
          <div className="mt-6">
            <EmptyState title="暂无搜索历史" description="你搜索过的关键词会显示在这里。" />
          </div>
        )}
      </section>

      <section className="pt-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-text-main">
            <Crown className="h-4 w-4 text-text-main" />
            榜单导航
          </div>
          <button
            type="button"
            onClick={() => navigate('/ranking')}
            className="inline-flex items-center gap-1 text-xs text-text-muted transition hover:text-text-main"
          >
            全部榜单
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {sections.some((section) => section.lots.length) ? (
          <div className="mt-4 divide-y divide-border-soft">
            {sections.map((section) => {
              const Icon = section.icon;
              return (
                <div key={section.key} className="py-4 first:pt-0 last:pb-0">
                  <div className="mb-3 flex items-center gap-2 text-sm font-medium text-text-main">
                    <Icon className="h-4 w-4 text-text-main" />
                    <span>{section.title}</span>
                  </div>

                  {section.lots.length ? (
                    <div className="divide-y divide-border-soft">
                      {section.lots.slice(0, 3).map((lot, index) => (
                        <button
                          key={lot.id}
                          type="button"
                          onClick={() => navigate(`/live/${lot.id}`)}
                          className="flex w-full items-center gap-3 py-3 text-left transition hover:bg-white/[0.02]"
                        >
                          <div className="w-6 shrink-0 text-center text-sm font-semibold text-white">{index + 1}</div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-text-main">{lot.title}</p>
                            <p className="mt-1 text-xs text-text-muted">围观 {lot.watchCount} · 出价 {lot.bidCount}</p>
                          </div>
                          <div className="text-sm font-semibold text-text-main">{formatCurrency(lot.currentPrice)}</div>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="py-3 text-sm text-text-muted">暂无内容</p>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="mt-6">
            <EmptyState title="暂无榜单内容" description="稍后再来查看热门排行。" />
          </div>
        )}
      </section>
    </div>
  );
}

export default SearchPage;
