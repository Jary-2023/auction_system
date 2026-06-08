import { useEffect, useMemo, useState } from 'react';
import { Crown, Flame, Gavel, Sparkles, TrendingUp } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { SectionHeader } from '@/components/common/SectionHeader';
import { lotService } from '@/services/lotService';
import type { Lot } from '@/types/lot';

interface RankingGroups {
  hot: Lot[];
  price: Lot[];
  bid: Lot[];
}

const initialRankings: RankingGroups = { hot: [], price: [], bid: [] };

const spotlightStyles = [
  {
    label: '冠军焦点',
    crownClassName: 'text-[#f6c453]',
    cardClassName: 'border-[#f6c453]/30 bg-[linear-gradient(135deg,rgba(246,196,83,0.18),rgba(255,255,255,0.06))]',
  },
  {
    label: '亚军焦点',
    crownClassName: 'text-[#c9d2df]',
    cardClassName: 'border-white/12 bg-[linear-gradient(135deg,rgba(201,210,223,0.14),rgba(255,255,255,0.04))]',
  },
  {
    label: '季军焦点',
    crownClassName: 'text-[#d89252]',
    cardClassName: 'border-[#d89252]/25 bg-[linear-gradient(135deg,rgba(216,146,82,0.16),rgba(255,255,255,0.04))]',
  },
];

function formatCurrency(value: string | number | undefined) {
  return `¥ ${Number(value || 0).toLocaleString('zh-CN')}`;
}

export function RankingPage() {
  const [rankings, setRankings] = useState<RankingGroups>(initialRankings);

  useEffect(() => {
    void lotService.getRankings().then((result) => setRankings(result.data));
  }, []);

  const sections = useMemo(
    () => [
      {
        key: 'hot',
        title: '人气飙升榜',
        description: '围观人数最高，适合快速追踪当前热度。',
        icon: Flame,
        accent: 'from-[#ff7b54] to-[#ff3d6e]',
        lots: rankings.hot,
      },
      {
        key: 'price',
        title: '高价潜力榜',
        description: '当前价格领先，优先关注高成交区间。',
        icon: TrendingUp,
        accent: 'from-[#e7b45c] to-[#f38b2a]',
        lots: rankings.price,
      },
      {
        key: 'bid',
        title: '竞价激烈榜',
        description: '出价最频繁，竞拍节奏最强。',
        icon: Gavel,
        accent: 'from-[#5bc0eb] to-[#3a86ff]',
        lots: rankings.bid,
      },
    ],
    [rankings],
  );

  const spotlightLots = useMemo(() => {
    const merged = [...rankings.hot, ...rankings.price, ...rankings.bid];
    const unique = merged.filter((lot, index, array) => array.findIndex((item) => item.id === lot.id) === index);
    return unique.slice(0, 3);
  }, [rankings]);

  return (
    <div className="space-y-5">
      <SectionHeader eyebrow="Ranking" title="榜单导航" description="焦点展示前三名，下方三类榜单以两到三列排布，一页看更多。" />

      {spotlightLots.length ? (
        <section className="overflow-hidden rounded-[28px] bg-[radial-gradient(circle_at_top_left,rgba(255,143,77,0.2),transparent_40%),linear-gradient(135deg,#131826,#090c14)] p-5 surface-border">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full bg-white/8 px-3 py-1 text-[11px] uppercase tracking-[0.18em] text-white/72">
                <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                榜单焦点
              </p>
              <h2 className="mt-3 text-2xl font-semibold text-white">前三名重点展示</h2>
              <p className="mt-2 text-sm leading-6 text-white/68">
                第一名金皇冠，第二名银皇冠，第三名铜皇冠，下方继续按榜单查看完整排行。
              </p>
            </div>
          </div>

          <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {spotlightLots.map((lot, index) => {
              const style = spotlightStyles[index];
              return (
                <article key={lot.id} className={`rounded-[24px] border p-4 ${style.cardClassName}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] uppercase tracking-[0.16em] text-white/52">{style.label}</p>
                      <h3 className="mt-2 line-clamp-2 text-base font-semibold text-white">{lot.title}</h3>
                    </div>
                    <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/10">
                      <Crown className={`h-5 w-5 ${style.crownClassName}`} />
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2 text-[11px] text-white/78">
                    <div className="rounded-2xl bg-black/18 px-3 py-2">
                      <p className="text-white/42">当前价</p>
                      <p className="mt-1 font-semibold text-white">{formatCurrency(lot.currentPrice)}</p>
                    </div>
                    <div className="rounded-2xl bg-black/18 px-3 py-2">
                      <p className="text-white/42">围观</p>
                      <p className="mt-1 font-semibold text-white">{lot.watchCount}</p>
                    </div>
                    <div className="rounded-2xl bg-black/18 px-3 py-2">
                      <p className="text-white/42">出价</p>
                      <p className="mt-1 font-semibold text-white">{lot.bidCount}</p>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ) : null}

      {sections.some((section) => section.lots.length) ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {sections.map((section) => {
            const Icon = section.icon;
            return (
              <section key={section.key} className="rounded-[24px] bg-bg-card p-4 surface-border">
                <div className="flex items-start gap-3">
                  <span
                    className={`grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-br ${section.accent} text-white shadow-[0_10px_24px_rgba(0,0,0,0.18)]`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div>
                    <h3 className="text-lg font-semibold text-text-main">{section.title}</h3>
                    <p className="mt-1 text-sm text-text-muted">{section.description}</p>
                  </div>
                </div>

                {section.lots.length ? (
                  <div className="mt-4 space-y-2.5">
                    {section.lots.slice(0, 9).map((lot, index) => (
                      <div key={lot.id} className="flex items-center gap-3 rounded-[18px] bg-bg-card-soft px-3 py-3 surface-border">
                        <div className="w-6 shrink-0">
                          {index === 0 ? (
                            <Crown className="h-4 w-4 text-[#f6c453]" />
                          ) : index === 1 ? (
                            <Crown className="h-4 w-4 text-[#c9d2df]" />
                          ) : index === 2 ? (
                            <Crown className="h-4 w-4 text-[#d89252]" />
                          ) : null}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-text-main">{lot.title}</p>
                          <p className="mt-1 text-xs text-text-muted">{formatCurrency(lot.currentPrice)}</p>
                        </div>
                        <div className="text-right text-[11px] text-text-sub">
                          <p>围观 {lot.watchCount}</p>
                          <p className="mt-1">出价 {lot.bidCount}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="mt-4">
                    <EmptyState title={`${section.title} 暂无数据`} description="当前没有可展示的榜单内容。" />
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <EmptyState title="暂无榜单数据" description="当前还没有可展示的榜单内容。" />
      )}
    </div>
  );
}
