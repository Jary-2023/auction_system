import { useEffect, useMemo, useState } from 'react';
import { Gem, Search, SlidersHorizontal, X } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { AppButton } from '@/components/common/AppButton';
import { AppInput } from '@/components/common/AppInput';
import { AppTabs } from '@/components/common/AppTabs';
import { EmptyState } from '@/components/common/EmptyState';
import { SectionHeader } from '@/components/common/SectionHeader';
import { CategoryBar } from '@/components/user/CategoryBar';
import { LotCard } from '@/components/user/LotCard';
import { listTreasureLots } from '@/lib/api-client';
import { resolveAssetUrl } from '@/lib/asset-url';
import { lotService } from '@/services/lotService';
import { useTabs } from '@/hooks/useTabs';
import type { AuctionStatus } from '@/types/common';
import type { Lot } from '@/types/lot';

type ViewTab = 'all' | 'treasure';
type SortMode = 'latest' | 'price-desc' | 'price-asc' | 'watch-desc';

const ALL_CATEGORY = '全部';

const statusOptions: Array<{ label: string; value: AuctionStatus | 'all' }> = [
  { label: '全部状态', value: 'all' },
  { label: '直播中', value: 'live' },
  { label: '竞拍中', value: 'bidding' },
  { label: '即将开拍', value: 'upcoming' },
  { label: '已成交', value: 'sold' },
];

const sortOptions: Array<{ label: string; value: SortMode }> = [
  { label: '最新上架', value: 'latest' },
  { label: '价格从高到低', value: 'price-desc' },
  { label: '价格从低到高', value: 'price-asc' },
  { label: '围观人数最多', value: 'watch-desc' },
];

export function AllLotsPage() {
  const { activeTab, setActiveTab } = useTabs<ViewTab>('all');
  const [searchParams, setSearchParams] = useSearchParams();
  const [category, setCategory] = useState(ALL_CATEGORY);
  const [categoryOptions, setCategoryOptions] = useState<string[]>([ALL_CATEGORY, '其他']);
  const [keyword, setKeyword] = useState(searchParams.get('keyword') || '');
  const [lots, setLots] = useState<Lot[]>([]);
  const [treasureLots, setTreasureLots] = useState<Lot[]>([]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<AuctionStatus | 'all'>('all');
  const [sortMode, setSortMode] = useState<SortMode>('latest');
  const [onlyFavorite, setOnlyFavorite] = useState(false);
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');

  useEffect(() => {
    setKeyword(searchParams.get('keyword') || '');
  }, [searchParams]);

  useEffect(() => {
    void lotService
      .listLots({
        category: category === ALL_CATEGORY ? undefined : category,
        keyword: keyword || undefined,
      })
      .then((result) => setLots(result.data));
  }, [category, keyword]);

  useEffect(() => {
    void listTreasureLots().then(setTreasureLots);
  }, []);

  useEffect(() => {
    let cancelled = false;

    void lotService.listItemCategories()
      .then((result) => {
        if (cancelled) {
          return;
        }

        setCategoryOptions(Array.from(new Set([
          ALL_CATEGORY,
          ...result.data
            .map((entry) => String(entry.name || '').trim())
            .filter(Boolean),
          '其他',
        ])));
      })
      .catch(() => {
        if (!cancelled) {
          setCategoryOptions([ALL_CATEGORY, '其他']);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const visibleLots = useMemo(() => {
    const base = activeTab === 'all' ? lots : treasureLots;
    const minValue = minPrice ? Number(minPrice) : null;
    const maxValue = maxPrice ? Number(maxPrice) : null;

    const filtered = base.filter((lot) => {
      const currentPrice = Number(lot.currentPrice || 0);
      const matchedStatus = statusFilter === 'all' || lot.status === statusFilter;
      const matchedFavorite = !onlyFavorite || Boolean(lot.isFavorite);
      const matchedMinPrice = minValue === null || Number.isNaN(minValue) || currentPrice >= minValue;
      const matchedMaxPrice = maxValue === null || Number.isNaN(maxValue) || currentPrice <= maxValue;
      return matchedStatus && matchedFavorite && matchedMinPrice && matchedMaxPrice;
    });

    return [...filtered].sort((left, right) => {
      if (sortMode === 'price-desc') {
        return Number(right.currentPrice) - Number(left.currentPrice);
      }
      if (sortMode === 'price-asc') {
        return Number(left.currentPrice) - Number(right.currentPrice);
      }
      if (sortMode === 'watch-desc') {
        return Number(right.watchCount) - Number(left.watchCount);
      }
      return new Date(right.startTime).getTime() - new Date(left.startTime).getTime();
    });
  }, [activeTab, lots, treasureLots, statusFilter, onlyFavorite, minPrice, maxPrice, sortMode]);

  function handleKeywordChange(value: string) {
    setKeyword(value);
    const trimmed = value.trim();
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (trimmed) {
        next.set('keyword', trimmed);
      } else {
        next.delete('keyword');
      }
      return next;
    });
  }

  function resetFilters() {
    setStatusFilter('all');
    setSortMode('latest');
    setOnlyFavorite(false);
    setMinPrice('');
    setMaxPrice('');
  }

  return (
    <div className="space-y-4">
      <SectionHeader
        eyebrow="Lots"
        title="拍品"
        description="全部拍品与珍品推荐统一在这里浏览。"
        extra={
          <AppButton variant="secondary" className="h-10 rounded-none" onClick={() => setFiltersOpen((value) => !value)}>
            <SlidersHorizontal className="h-4 w-4" />
            筛选
          </AppButton>
        }
      />

      <div className="divide-y divide-border-soft border border-border-soft bg-bg-main">
        <div className="px-4 py-4">
          <AppTabs
            active={activeTab}
            onChange={setActiveTab}
            tabs={[
              { label: '全部拍品', value: 'all' },
              { label: '珍品推荐', value: 'treasure' },
            ]}
          />
        </div>
        <div className="px-4 py-4">
          <AppInput
            prefix={<Search className="h-4 w-4" />}
            placeholder={activeTab === 'all' ? '搜索拍品名称' : '搜索珍品名称'}
            className="h-11 rounded-none border-border-soft bg-transparent"
            value={keyword}
            onChange={(event) => handleKeywordChange(event.target.value)}
          />
        </div>
        {activeTab === 'all' ? (
          <div className="px-4 py-4">
            <CategoryBar active={category} categories={categoryOptions} onChange={setCategory} />
          </div>
        ) : null}
      </div>

      {filtersOpen ? (
        <div className="divide-y divide-border-soft border border-border-soft bg-bg-main">
          <div className="flex items-center justify-between gap-3 px-4 py-4">
            <div>
              <h3 className="text-sm font-semibold text-text-main">筛选条件</h3>
              <p className="mt-1 text-xs text-text-muted">按状态、价格、收藏和排序方式过滤拍品。</p>
            </div>
            <button type="button" onClick={() => setFiltersOpen(false)} className="grid h-9 w-9 place-items-center border border-border-soft text-text-sub">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="px-4 py-4">
            <p className="mb-3 text-xs text-text-muted">拍卖状态</p>
            <div className="flex flex-wrap gap-2">
              {statusOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setStatusFilter(option.value)}
                  className={`border px-4 py-2 text-sm transition ${
                    statusFilter === option.value ? 'border-primary bg-primary text-white' : 'border-border-soft text-text-sub'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 px-4 py-4">
            <label className="space-y-2">
              <span className="text-xs text-text-muted">最低价</span>
              <input
                value={minPrice}
                onChange={(event) => setMinPrice(event.target.value)}
                placeholder="例如 1000"
                className="h-11 w-full border border-border-soft bg-transparent px-3 text-sm text-text-main outline-none"
              />
            </label>
            <label className="space-y-2">
              <span className="text-xs text-text-muted">最高价</span>
              <input
                value={maxPrice}
                onChange={(event) => setMaxPrice(event.target.value)}
                placeholder="例如 50000"
                className="h-11 w-full border border-border-soft bg-transparent px-3 text-sm text-text-main outline-none"
              />
            </label>
          </div>

          <div className="px-4 py-4">
            <p className="mb-3 text-xs text-text-muted">排序方式</p>
            <div className="grid grid-cols-2 gap-2">
              {sortOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setSortMode(option.value)}
                  className={`border px-4 py-3 text-sm transition ${
                    sortMode === option.value ? 'border-primary bg-primary text-white' : 'border-border-soft text-text-sub'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-3 px-4 py-4">
            <input type="checkbox" checked={onlyFavorite} onChange={(event) => setOnlyFavorite(event.target.checked)} className="h-4 w-4 accent-primary" />
            <span className="text-sm text-text-main">只看已收藏拍品</span>
          </label>

          <div className="flex gap-3 px-4 py-4">
            <AppButton variant="ghost" className="flex-1 rounded-none" onClick={resetFilters}>
              重置
            </AppButton>
            <AppButton className="flex-1 rounded-none" onClick={() => setFiltersOpen(false)}>
              完成
            </AppButton>
          </div>
        </div>
      ) : null}

      {activeTab === 'treasure' ? (
        visibleLots.length ? (
          <div className="space-y-3">
            {visibleLots.map((lot) => (
              <div key={lot.id} className="border border-border-soft bg-bg-main">
                <div className="grid gap-0 md:grid-cols-[260px_minmax(0,1fr)]">
                  <div className="border-b border-border-soft md:border-b-0 md:border-r">
                    <img src={resolveAssetUrl(lot.image)} alt={lot.title} className="h-full min-h-[220px] w-full object-cover" />
                  </div>
                  <div className="divide-y divide-border-soft">
                    <div className="px-4 py-4">
                      <p className="mb-2 inline-flex items-center gap-2 text-sm text-gold">
                        <Gem className="h-4 w-4" />
                        珍品推荐
                      </p>
                      <h3 className="text-lg font-bold text-text-main">{lot.title}</h3>
                      <p className="mt-2 text-sm text-text-sub">{lot.lotNo}</p>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-4 py-4">
                      <div>
                        <p className="text-xs text-text-muted">当前价</p>
                        <p className="mt-2 text-lg font-semibold text-primary">楼 {lot.currentPrice}</p>
                      </div>
                      <a href={`/live/${lot.id}`}>
                        <AppButton className="h-10 rounded-none px-4">进入竞拍</AppButton>
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState title="暂无符合条件的珍品" description="请调整筛选条件后重试。" />
        )
      ) : visibleLots.length ? (
        <div className="grid grid-cols-2 gap-0">
          {visibleLots.map((lot) => (
            <LotCard key={lot.id} lot={lot} />
          ))}
        </div>
      ) : (
        <EmptyState title="暂无符合条件的拍品" description="请调整搜索词或筛选条件。" />
      )}

      <div className="flex justify-center gap-0 border border-border-soft">
        {['1', '2', '3'].map((page, index) => (
          <button
            key={page}
            className={`h-10 min-w-10 px-4 text-sm ${
              index === 0 ? 'bg-primary text-white' : 'text-text-sub'
            } ${index > 0 ? 'border-l border-border-soft' : ''}`}
            type="button"
          >
            {page}
          </button>
        ))}
      </div>
    </div>
  );
}
