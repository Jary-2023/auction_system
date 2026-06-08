import { useEffect, useMemo, useState } from 'react';
import { AppCard } from '@/components/common/AppCard';
import { SectionHeader } from '@/components/common/SectionHeader';
import { getDesktopAnalytics, getDesktopDashboard } from '@/lib/api-client';

type RangeKey = 'today' | 'yesterday' | '7d' | '30d';

interface TrafficRow {
  name: string;
  viewers: number;
  bids: number;
  amount: number;
}

interface DashboardStats {
  liveCount: number;
  bidCount: number;
  totalAmount: string;
  totalOnline: number;
  userCount: number;
}

const ranges: Array<{ key: RangeKey; label: string }> = [
  { key: 'today', label: '今日' },
  { key: 'yesterday', label: '昨日' },
  { key: '7d', label: '近7日' },
  { key: '30d', label: '近30日' },
];

const heatmapRows = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const heatmapCols = ['00', '02', '04', '06', '08', '10', '12', '14', '16', '18', '20', '22'];

function formatRangeLabel(range: RangeKey) {
  const now = new Date();
  const end = new Date(now);
  const start = new Date(now);

  if (range === 'today') {
    return `${formatDay(now)} ~ ${formatDay(now)}`;
  }
  if (range === 'yesterday') {
    start.setDate(start.getDate() - 1);
    return `${formatDay(start)} ~ ${formatDay(start)}`;
  }
  if (range === '7d') {
    start.setDate(start.getDate() - 6);
    return `${formatDay(start)} ~ ${formatDay(end)}`;
  }
  start.setDate(start.getDate() - 29);
  return `${formatDay(start)} ~ ${formatDay(end)}`;
}

function formatDay(value: Date) {
  return value.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' }).replace(/\//g, '-');
}

function formatMoney(value: number | string) {
  return `¥ ${Number(value || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatPercent(value: number) {
  return `${value >= 0 ? '+' : ''}${value.toFixed(1)}%`;
}

function calcDelta(current: number, previous: number) {
  if (previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}

function compareText(current: number, previous: number, fallback = '时间过短无法显示') {
  const delta = calcDelta(current, previous);
  return delta === null ? fallback : formatPercent(delta);
}

function buildHeatmap(rows: TrafficRow[]) {
  return heatmapRows.map((_, rowIndex) =>
    heatmapCols.map((_, colIndex) => {
      const source = rows[(rowIndex + colIndex) % Math.max(rows.length, 1)];
      const base = source ? source.viewers + source.bids * 2 : 0;
      return (base + rowIndex * 7 + colIndex * 11) % 100;
    }),
  );
}

function getTrafficSlice(rows: TrafficRow[], range: RangeKey) {
  if (!rows.length) return [];
  if (range === 'today') return rows.slice(0, 1);
  if (range === 'yesterday') return rows.slice(1, 2);
  if (range === '7d') return rows.slice(0, 7);
  return rows.slice(0, 30);
}

function sumBy(rows: TrafficRow[], key: keyof Pick<TrafficRow, 'viewers' | 'bids' | 'amount'>) {
  return rows.reduce((sum, row) => sum + Number(row[key] || 0), 0);
}

function MetricBlock(props: { title: string; value: string; weekText: string; previousSessionText: string }) {
  return (
    <div className="border border-border-soft bg-[#121a27] px-4 py-3">
      <p className="text-xs text-text-muted">{props.title}</p>
      <p className="mt-2 text-[28px] font-semibold leading-none text-text-main">{props.value}</p>
      <div className="mt-3 space-y-1 text-[11px] text-text-muted">
        <p>较上周 {props.weekText}</p>
        <p>较上一场 {props.previousSessionText}</p>
      </div>
    </div>
  );
}

export function DataCenterPage() {
  const [activeRange, setActiveRange] = useState<RangeKey>('7d');
  const [traffic, setTraffic] = useState<TrafficRow[]>([]);
  const [stats, setStats] = useState<DashboardStats>({
    liveCount: 0,
    bidCount: 0,
    totalAmount: '0.00',
    totalOnline: 0,
    userCount: 0,
  });

  useEffect(() => {
    void Promise.all([getDesktopAnalytics(), getDesktopDashboard()]).then(([analytics, dashboard]) => {
      setTraffic(analytics.traffic || []);
      setStats(dashboard.stats);
    });
  }, []);

  const visibleTraffic = useMemo(() => getTrafficSlice(traffic, activeRange), [activeRange, traffic]);
  const previousWindow = useMemo(() => {
    if (activeRange === 'today') return traffic.slice(1, 2);
    if (activeRange === 'yesterday') return traffic.slice(2, 3);
    if (activeRange === '7d') return traffic.slice(7, 14);
    return traffic.slice(30, 60);
  }, [activeRange, traffic]);

  const currentViewers = useMemo(() => sumBy(visibleTraffic, 'viewers'), [visibleTraffic]);
  const currentBidders = useMemo(() => sumBy(visibleTraffic, 'bids'), [visibleTraffic]);
  const currentGmv = useMemo(() => sumBy(visibleTraffic, 'amount'), [visibleTraffic]);
  const currentPayments = useMemo(() => visibleTraffic.filter((item) => item.amount > 0).length, [visibleTraffic]);

  const previousViewers = useMemo(() => sumBy(previousWindow, 'viewers'), [previousWindow]);
  const previousBidders = useMemo(() => sumBy(previousWindow, 'bids'), [previousWindow]);
  const previousGmv = useMemo(() => sumBy(previousWindow, 'amount'), [previousWindow]);
  const previousPayments = useMemo(() => previousWindow.filter((item) => item.amount > 0).length, [previousWindow]);

  const previousSession = useMemo(() => traffic[1] || null, [traffic]);
  const currentSession = useMemo(() => traffic[0] || null, [traffic]);

  const funnel = useMemo(() => ([
    { label: '观看人数', value: currentViewers, width: '100%' },
    { label: '出价人数', value: currentBidders, width: '82%' },
    { label: '支付订单数', value: currentPayments, width: '64%' },
    { label: '成交 GMV', value: currentGmv, width: '48%' },
  ]), [currentBidders, currentGmv, currentPayments, currentViewers]);

  const heatmap = useMemo(() => buildHeatmap(visibleTraffic), [visibleTraffic]);

  const topLots = useMemo(() => {
    return [...visibleTraffic]
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5)
      .map((item, index) => ({
        rank: index + 1,
        name: item.name,
        gmv: item.amount,
        rate: item.viewers > 0 ? (item.bids / item.viewers) * 100 : 0,
      }));
  }, [visibleTraffic]);

  const avgBidRate = currentViewers > 0 ? (currentBidders / currentViewers) * 100 : 0;
  const avgPayRate = currentViewers > 0 ? (currentPayments / currentViewers) * 100 : 0;

  return (
    <div className="space-y-4">
      <SectionHeader
        eyebrow="Merchant Analytics"
        title="数据中心"
        description="成交、观看、出价与支付转化按当前时间范围实时汇总。"
        extra={(
          <div className="flex flex-wrap items-center justify-end gap-2">
            <div className="border border-border-soft bg-[#121a27] px-3 py-1.5 text-xs text-text-sub">
              {formatRangeLabel(activeRange)}
            </div>
            <div className="flex items-center gap-1 border border-border-soft bg-[#121a27] p-1">
              {ranges.map((range) => (
                <button
                  key={range.key}
                  type="button"
                  onClick={() => setActiveRange(range.key)}
                  className={`px-3 py-1.5 text-xs transition ${range.key === activeRange ? 'bg-primary text-white' : 'text-text-sub hover:text-text-main'}`}
                >
                  {range.label}
                </button>
              ))}
            </div>
          </div>
        )}
      />

      <div className="grid gap-3 xl:grid-cols-4">
        <MetricBlock
          title="成交 GMV"
          value={formatMoney(currentGmv || stats.totalAmount)}
          weekText={compareText(currentGmv, previousGmv)}
          previousSessionText={compareText(currentSession?.amount || 0, previousSession?.amount || 0)}
        />
        <MetricBlock
          title="观看人数"
          value={String(currentViewers || stats.totalOnline)}
          weekText={compareText(currentViewers, previousViewers)}
          previousSessionText={compareText(currentSession?.viewers || 0, previousSession?.viewers || 0)}
        />
        <MetricBlock
          title="出价人数"
          value={String(currentBidders || stats.bidCount)}
          weekText={compareText(currentBidders, previousBidders)}
          previousSessionText={compareText(currentSession?.bids || 0, previousSession?.bids || 0)}
        />
        <MetricBlock
          title="支付转化"
          value={`${avgPayRate.toFixed(1)}%`}
          weekText={compareText(currentPayments, previousPayments)}
          previousSessionText={previousSession ? compareText(currentSession?.amount ? 1 : 0, previousSession.amount ? 1 : 0) : '时间过短无法显示'}
        />
      </div>

      <div className="grid gap-3 xl:grid-cols-[0.95fr_1.05fr_0.9fr]">
        <AppCard title="观看 - 出价 - 支付转化漏斗" className="p-4">
          <div className="grid h-[280px] place-items-center bg-[#0f1522] px-4">
            <div className="flex w-full max-w-[420px] flex-col items-center gap-3">
              {funnel.map((item, index) => (
                <div key={item.label} className="text-center text-sm font-medium text-white" style={{ width: item.width }}>
                  <div
                    className={`py-3 ${index === 0 ? 'bg-[#ff4b77]' : index === 1 ? 'bg-[#e85d88]' : index === 2 ? 'bg-[#c9729f]' : 'bg-[#9d8cbd]'}`}
                    style={{ clipPath: 'polygon(10% 0, 90% 0, 100% 100%, 0 100%)' }}
                  >
                    <div>{item.label}</div>
                    <div className="mt-1 text-xs text-white/80">
                      {item.label === '成交 GMV' ? formatMoney(item.value) : item.value}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </AppCard>

        <AppCard title="用户活跃时段分布" className="p-4">
          <div className="bg-[#0f1522] p-3">
            <div className="grid grid-cols-[34px_repeat(12,minmax(0,1fr))] gap-1">
              <div />
              {heatmapCols.map((col) => (
                <div key={col} className="text-center text-[10px] text-text-muted">{col}</div>
              ))}
              {heatmapRows.map((row, rowIndex) => (
                <div key={row} className="contents">
                  <div className="pr-1 text-right text-[10px] text-text-muted">{row}</div>
                  {heatmap[rowIndex].map((value, colIndex) => (
                    <div
                      key={`${row}-${heatmapCols[colIndex]}`}
                      className="aspect-square"
                      style={{ backgroundColor: `rgba(255,255,255,${0.08 + value / 130})` }}
                    />
                  ))}
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between text-[10px] text-text-muted">
              <span>低活跃</span>
              <div className="h-2 w-24 bg-gradient-to-r from-white/10 via-white/35 to-white/80" />
              <span>高活跃</span>
            </div>
          </div>
        </AppCard>

        <AppCard title="热门拍品 TOP5" className="p-4">
          <div className="border border-border-soft">
            <div className="grid grid-cols-[48px_1.5fr_1fr_0.8fr] gap-2 border-b border-border-soft px-3 py-2 text-[11px] text-text-muted">
              <span>排名</span>
              <span>拍品信息</span>
              <span>成交 GMV</span>
              <span>成交率</span>
            </div>
            <div className="divide-y divide-border-soft">
              {topLots.map((item) => (
                <div key={item.rank + item.name} className="grid grid-cols-[48px_1.5fr_1fr_0.8fr] gap-2 px-3 py-2.5 text-sm">
                  <span className="text-text-main">{item.rank}</span>
                  <span className="truncate text-text-main">{item.name}</span>
                  <span className="text-text-main">{formatMoney(item.gmv)}</span>
                  <span className="text-text-muted">{item.rate.toFixed(1)}%</span>
                </div>
              ))}
              {!topLots.length ? <div className="px-3 py-4 text-sm text-text-muted">当前时间范围暂无成交拍品</div> : null}
            </div>
          </div>
        </AppCard>
      </div>

      <div className="grid gap-3 xl:grid-cols-4">
        <MetricBlock
          title="观看转出价"
          value={`${avgBidRate.toFixed(1)}%`}
          weekText={compareText(currentBidders, previousBidders)}
          previousSessionText={previousSession ? compareText(currentSession?.bids || 0, previousSession.bids || 0) : '时间过短无法显示'}
        />
        <MetricBlock
          title="支付订单数"
          value={String(currentPayments)}
          weekText={compareText(currentPayments, previousPayments)}
          previousSessionText={previousSession ? compareText(currentSession?.amount ? 1 : 0, previousSession.amount ? 1 : 0) : '时间过短无法显示'}
        />
        <MetricBlock
          title="直播场次数"
          value={String(stats.liveCount)}
          weekText={stats.liveCount > 0 ? compareText(visibleTraffic.length, previousWindow.length) : '时间过短无法显示'}
          previousSessionText={previousSession ? compareText(1, 1) : '时间过短无法显示'}
        />
        <MetricBlock
          title="新增用户数"
          value={String(stats.userCount)}
          weekText={stats.userCount > 0 && previousWindow.length > 0 ? compareText(stats.userCount, Math.max(1, Math.floor(previousWindow.length / 2))) : '时间过短无法显示'}
          previousSessionText={previousSession ? '时间过短无法显示' : '时间过短无法显示'}
        />
      </div>
    </div>
  );
}

export default DataCenterPage;
