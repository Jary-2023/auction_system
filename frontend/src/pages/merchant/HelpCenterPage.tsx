import { BookOpen, CircleHelp, Headphones, LifeBuoy, Phone, ReceiptText, Search, ShieldCheck, WalletCards } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { AppButton } from '@/components/common/AppButton';
import { AppCard } from '@/components/common/AppCard';
import { SectionHeader } from '@/components/common/SectionHeader';
import { getMerchantHelpArticles } from '@/lib/api-client';

interface HelpArticle {
  id: string;
  title: string;
  description: string;
  content: string;
}

const quickEntries = [
  { title: '新手指南', sub: '快速了解后台操作', icon: BookOpen, tone: 'from-primary/30 to-primary/10 text-primary' },
  { title: '直播开播帮助', sub: '开播流程与配置说明', icon: Headphones, tone: 'from-purple/30 to-purple/10 text-purple' },
  { title: '拍品上架帮助', sub: '录入、编辑与规则设置', icon: CircleHelp, tone: 'from-blue-500/30 to-blue-500/10 text-blue-300' },
  { title: '订单与售后', sub: '发货、售后与退款处理', icon: ReceiptText, tone: 'from-green/30 to-green/10 text-green' },
  { title: '财务结算说明', sub: '结算周期与账单口径', icon: WalletCards, tone: 'from-orange-500/30 to-orange-500/10 text-orange-300' },
  { title: '账户与安全', sub: '权限、登录与安全设置', icon: ShieldCheck, tone: 'from-cyan-500/30 to-cyan-500/10 text-cyan-300' },
  { title: '常见问题', sub: '高频问题快速解答', icon: CircleHelp, tone: 'from-violet-500/30 to-violet-500/10 text-violet-300' },
  { title: '联系客服', sub: '提交工单与人工支持', icon: LifeBuoy, tone: 'from-rose-500/30 to-rose-500/10 text-rose-300' },
];

const categories = ['全部', '新手入门', '直播开播', '拍品管理', '订单售后', '财务结算', '账户安全', '平台规则'];

const tutorialVideos = [
  { title: '如何创建直播场次', description: '场次配置、封面设置与开播准备' },
  { title: '如何新增拍品并配置规则', description: '拍品信息、规则模板与上架流程' },
  { title: '订单发货与售后处理', description: '发货状态、物流信息与售后入口' },
  { title: '结算中心与提现说明', description: '结算单、提现申请与到账状态' },
];

const announcements = [
  { title: '系统升级维护通知', date: '05-20' },
  { title: '商家结算规则更新说明', date: '05-18' },
  { title: '平台活动规则调整公告', date: '05-15' },
];

export function HelpCenterPage() {
  const [articles, setArticles] = useState<HelpArticle[]>([]);
  const [expandedId, setExpandedId] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('全部');

  useEffect(() => {
    void getMerchantHelpArticles().then((result) => {
      setArticles(result);
      setExpandedId(result[0]?.id || '');
    });
  }, []);

  const filteredArticles = useMemo(() => {
    const keyword = search.trim().toLowerCase();

    return articles.filter((item) => {
      const matchKeyword = !keyword || [item.title, item.description, item.content].some((field) => field.toLowerCase().includes(keyword));
      const matchCategory = category === '全部' || item.title.includes(category) || item.description.includes(category) || item.content.includes(category);
      return matchKeyword && matchCategory;
    });
  }, [articles, category, search]);

  return (
    <div className="space-y-5">
      <SectionHeader
        eyebrow="Merchant Help"
        title="帮助中心"
        description="面向运营、客服和财务角色的统一支持台。当前优先接入文章列表，搜索、分类树和工单能力继续补后端接口。"
      />

      <div className="flex items-center gap-3 rounded-[18px] border border-border-soft bg-[#101725] p-4">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="搜索帮助文档，例如：如何开播、如何上架拍品、退款规则"
            className="h-12 w-full rounded-[14px] border border-border-soft bg-[#0f1522] pl-10 pr-4 text-sm text-text-main outline-none placeholder:text-text-muted"
          />
        </div>
        <AppButton className="h-12 px-6">搜索</AppButton>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.8fr_0.8fr]">
        <AppCard title="快捷入口">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {quickEntries.map((entry) => {
              const Icon = entry.icon;
              return (
                <button
                  key={entry.title}
                  type="button"
                  className="rounded-[18px] border border-border-soft bg-[#111827] p-4 text-left transition hover:border-primary/30 hover:bg-white/[0.03]"
                >
                  <div className={`grid h-14 w-14 place-items-center rounded-[16px] bg-gradient-to-br ${entry.tone}`}>
                    <Icon className="h-7 w-7" />
                  </div>
                  <p className="mt-4 text-base font-semibold text-text-main">{entry.title}</p>
                  <p className="mt-1 text-sm text-text-muted">{entry.sub}</p>
                </button>
              );
            })}
          </div>
        </AppCard>

        <div className="space-y-4">
          <AppCard title="在线客服" extra={<span className="rounded-full bg-primary/15 px-3 py-1 text-xs text-primary">在线</span>}>
            <p className="text-sm text-text-muted">在线客服可协助处理场次配置、订单履约和结算问题。</p>
            <div className="mt-5 flex items-center gap-4">
              <div className="grid h-14 w-14 place-items-center rounded-full bg-purple/20 text-purple">
                <Headphones className="h-7 w-7" />
              </div>
              <div className="text-sm text-text-sub">
                <p>服务时间：09:00 - 18:00（工作日）</p>
                <AppButton className="mt-3 h-10 px-5">立即咨询</AppButton>
              </div>
            </div>
          </AppCard>

          <AppCard title="工单支持">
            <p className="text-sm text-text-muted">提交复杂问题工单，适用于结算异常、资质审核和系统报错场景。</p>
            <AppButton variant="secondary" className="mt-4 h-10 px-5">提交工单</AppButton>
          </AppCard>

          <AppCard title="联系方式">
            <div className="space-y-3 text-sm text-text-sub">
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2"><Phone className="h-4 w-4" />客服电话</span>
                <span>400-888-8888</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2"><LifeBuoy className="h-4 w-4" />客服邮箱</span>
                <span>service@auction.com</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2"><BookOpen className="h-4 w-4" />服务时段</span>
                <span>09:00 - 18:00</span>
              </div>
            </div>
          </AppCard>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.8fr_0.8fr]">
        <AppCard title="知识库与常见问题">
          <div className="mb-4 flex flex-wrap items-center gap-5 border-b border-border-soft px-2">
            {categories.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setCategory(item)}
                className={`pb-3 text-sm transition ${category === item ? 'border-b-2 border-primary text-primary' : 'text-text-muted hover:text-text-sub'}`}
              >
                {item}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {filteredArticles.map((item) => {
              const expanded = expandedId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setExpandedId((prev) => (prev === item.id ? '' : item.id))}
                  className="w-full rounded-[16px] border border-border-soft bg-[#111827] px-4 py-4 text-left transition hover:border-primary/25"
                >
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-text-main">{item.title}</p>
                      <p className="mt-1 text-sm text-text-muted">{item.description}</p>
                    </div>
                    <span className="text-lg text-text-muted">{expanded ? '−' : '+'}</span>
                  </div>
                  {expanded ? <p className="mt-4 border-t border-border-soft pt-4 text-sm leading-6 text-text-sub">{item.content}</p> : null}
                </button>
              );
            })}
            {filteredArticles.length === 0 ? (
              <div className="rounded-[16px] bg-[#111827] px-4 py-6 text-sm text-text-muted">没有匹配的帮助内容。</div>
            ) : null}
          </div>
        </AppCard>

        <div className="space-y-4">
          <AppCard title="教学视频" extra={<button type="button" className="text-sm text-text-muted">查看更多</button>}>
            <div className="grid gap-3">
              {tutorialVideos.map((item) => (
                <div key={item.title} className="flex gap-3 rounded-[14px] bg-[#111827] p-3">
                  <div className="grid h-14 w-20 place-items-center rounded-[12px] bg-bg-card-soft text-text-main">▶</div>
                  <div className="text-sm text-text-sub">
                    <p>{item.title}</p>
                    <p className="mt-1 text-xs text-text-muted">{item.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </AppCard>

          <AppCard title="系统公告" extra={<button type="button" className="text-sm text-text-muted">查看更多</button>}>
            <div className="space-y-3 text-sm text-text-sub">
              {announcements.map((item) => (
                <div key={item.title} className="flex items-center justify-between gap-3">
                  <span>{item.title}</span>
                  <span className="text-text-muted">{item.date}</span>
                </div>
              ))}
            </div>
          </AppCard>
        </div>
      </div>
    </div>
  );
}

export default HelpCenterPage;
