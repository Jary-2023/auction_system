import { useEffect, useMemo, useState } from 'react';
import { Bell, ChevronRight, LogOut, ReceiptText, ShieldCheck, Store, UserRound, Wallet, X } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { useSessionContext } from '@/components/auth/SessionProvider';
import { AppButton } from '@/components/common/AppButton';
import { AppCard } from '@/components/common/AppCard';
import { SectionHeader } from '@/components/common/SectionHeader';
import { getDepositLedger } from '@/lib/api-client';
import { useUserAccountStore } from '@/stores/useUserAccountStore';
import type { DepositLedgerEntry } from '@/types/auth';

const DEFAULT_AVATAR = 'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=120&q=80';

function overlayRoot() {
  return typeof document !== 'undefined' ? document.body : null;
}

function formatMoney(value: number) {
  return `¥ ${Number(value || 0).toFixed(2)}`;
}

function formatTime(value: string) {
  return new Date(value).toLocaleString('zh-CN', { hour12: false });
}

function getLedgerTypeLabel(type: string) {
  switch (String(type || '').toLowerCase()) {
    case 'topup':
      return '用户保证金充值';
    case 'freeze':
      return '竞拍保证金冻结';
    case 'release':
      return '竞拍保证金释放';
    case 'forfeit':
      return '竞拍保证金扣罚';
    case 'buyer_deposit_forfeit':
      return '买家违约扣罚保证金';
    case 'seller_deposit':
      return '商家保证金缴纳';
    case 'seller_penalty':
      return '商家保证金处罚';
    case 'seller_non_shipment_penalty':
      return '商家未发货保证金处罚';
    default:
      return type || '--';
  }
}

function getLedgerSignedAmount(entry: DepositLedgerEntry) {
  const type = String(entry.type || '').toLowerCase();
  const amount = Math.abs(Number(entry.amount || 0));
  if (['freeze', 'forfeit', 'buyer_deposit_forfeit', 'seller_penalty', 'seller_non_shipment_penalty'].includes(type)) {
    return -amount;
  }
  return amount;
}

function MenuRow({
  to,
  icon,
  title,
  description,
}: {
  to: string;
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  return (
    <Link to={to} className="flex items-center gap-3 rounded-2xl bg-bg-card-soft p-4 surface-border">
      <div className="grid h-11 w-11 place-items-center rounded-full bg-primary/12 text-primary">{icon}</div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-text-main">{title}</p>
        <p className="mt-1 text-xs text-text-muted">{description}</p>
      </div>
      <ChevronRight className="h-4 w-4 text-text-muted" />
    </Link>
  );
}

function DepositLedgerModal(props: {
  open: boolean;
  title: string;
  entries: DepositLedgerEntry[];
  loading: boolean;
  onClose: () => void;
}) {
  const root = overlayRoot();
  if (!root || !props.open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/72 px-4 py-6 backdrop-blur-sm" onClick={props.onClose}>
      <div className="w-full max-w-xl rounded-[20px] bg-bg-card p-5 shadow-card surface-border" onClick={(event) => event.stopPropagation()}>
        <div className="mb-5 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-text-main">{props.title}</h2>
            <p className="mt-1 text-sm text-text-muted">展示该保证金账户的最近流水记录。</p>
          </div>
          <button type="button" onClick={props.onClose} className="grid h-10 w-10 place-items-center rounded-2xl bg-bg-card-soft text-text-sub surface-border">
            <X className="h-4 w-4" />
          </button>
        </div>

        {props.loading ? (
          <div className="rounded-[16px] bg-bg-card-soft p-6 text-sm text-text-muted">正在加载保证金流水...</div>
        ) : props.entries.length ? (
          <div className="max-h-[60vh] space-y-2 overflow-y-auto pr-1">
            {props.entries.map((entry) => (
              <div key={entry.id} className="rounded-[14px] bg-bg-card-soft p-3.5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-text-main">{getLedgerTypeLabel(entry.type)}</p>
                    <p className="mt-1 text-xs text-text-muted">{entry.note || '--'}</p>
                    <p className="mt-2 text-xs text-text-muted">{formatTime(entry.createdAt)}</p>
                  </div>
                  <div className="text-right">
                    <p className={`text-sm font-semibold ${getLedgerSignedAmount(entry) >= 0 ? 'text-green' : 'text-red-300'}`}>
                      {getLedgerSignedAmount(entry) >= 0 ? '+' : '-'}{formatMoney(Math.abs(getLedgerSignedAmount(entry)))}
                    </p>
                    <p className="mt-1 text-xs text-text-muted">余额：{formatMoney(entry.balanceAfter)}</p>
                    {entry.orderId ? <p className="mt-1 text-xs text-text-muted">订单：{entry.orderId}</p> : null}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-[16px] bg-bg-card-soft p-6 text-sm text-text-muted">暂无保证金流水。</div>
        )}
      </div>
    </div>,
    root,
  );
}

export function MePage() {
  const navigate = useNavigate();
  const { session, signOut, refreshSession } = useSessionContext();
  const profile = useUserAccountStore((state) => state.profile);
  const setProfile = useUserAccountStore((state) => state.setProfile);
  const [ledgerModal, setLedgerModal] = useState<{
    open: boolean;
    scope: 'bid' | 'seller';
    title: string;
  }>({
    open: false,
    scope: 'bid',
    title: '保证金流水',
  });
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [ledgerEntries, setLedgerEntries] = useState<DepositLedgerEntry[]>([]);

  useEffect(() => {
    setProfile(session?.account ?? null);
    return () => setProfile(null);
  }, [session?.account, setProfile]);

  useEffect(() => {
    let mounted = true;
    void refreshSession()
      .then((next) => {
        if (mounted) {
          setProfile(next?.account ?? null);
        }
      })
      .catch(() => undefined);

    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleLogout() {
    signOut();
    navigate('/login', { replace: true });
  }

  async function openLedger(scope: 'bid' | 'seller', title: string) {
    setLedgerModal({ open: true, scope, title });
    setLedgerLoading(true);
    try {
      const result = await getDepositLedger(scope);
      setLedgerEntries(result);
    } finally {
      setLedgerLoading(false);
    }
  }

  const account = profile ?? session?.account ?? null;
  const avatar = account?.avatarUrl || DEFAULT_AVATAR;
  const sellerDepositAmount = Number(account?.sellerDepositAmount || 0);
  const sellerDepositRequiredAmount = Number(account?.sellerDepositRequiredAmount || 50000);
  const hasMerchantAccess = account?.role === 'merchant_admin'
    && (Boolean(account?.sellerDepositQualified) || sellerDepositAmount >= sellerDepositRequiredAmount);
  const roleLabel = useMemo(() => {
    if (account?.role === 'merchant_admin') return '商家';
    if (account?.role === 'platform_admin') return '平台管理员';
    return '普通用户';
  }, [account?.role]);

  return (
    <div className="space-y-4">
      <SectionHeader eyebrow="My" title="我的" description="查看账号状态、订单、通知和保证金流水。" />

      <AppCard className="rounded-[22px]">
        <div className="flex items-center gap-4">
          <img className="h-16 w-16 rounded-full object-cover" src={avatar} alt="用户头像" />
          <div className="min-w-0 flex-1">
            <p className="text-lg font-semibold text-text-main">{account?.displayName || session?.user.username || '用户'}</p>
            <p className="mt-1 text-sm text-text-muted">@{account?.username || session?.user.username}</p>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <span className="rounded-full bg-bg-card-soft px-3 py-1 text-text-sub surface-border">角色：{roleLabel}</span>
              <span className="rounded-full bg-bg-card-soft px-3 py-1 text-text-sub surface-border">联系方式：{account?.phone || '未填写'}</span>
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => void openLedger('bid', '用户保证金流水')}
            className="rounded-2xl bg-bg-card-soft p-4 text-left transition hover:border-primary/40 hover:bg-primary/5 surface-border"
          >
            <p className="text-xs text-text-muted">用户保证金余额</p>
            <p className="mt-2 text-base font-semibold text-text-main">{formatMoney(Number(account?.bidDepositBalance || 0))}</p>
            <p className="mt-2 text-xs text-primary">点击查看用户保证金流水</p>
          </button>
          <button
            type="button"
            onClick={() => void openLedger('seller', '商家保证金流水')}
            className="rounded-2xl bg-bg-card-soft p-4 text-left transition hover:border-primary/40 hover:bg-primary/5 surface-border"
          >
            <p className="text-xs text-text-muted">商家保证金余额</p>
            <p className="mt-2 text-base font-semibold text-text-main">{formatMoney(Number(account?.sellerDepositAmount || 0))}</p>
            <p className="mt-2 text-xs text-primary">点击查看商家保证金流水</p>
          </button>
        </div>
      </AppCard>

      <AppCard title="支付保证金" className="rounded-[22px]">
        <div className="flex items-start gap-3 rounded-2xl bg-bg-card-soft p-4 surface-border">
          <div className="grid h-11 w-11 place-items-center rounded-full bg-primary/12 text-primary">
            <Wallet className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-text-main">用户保证金</p>
            <p className="mt-1 text-xs text-text-muted">单独支付用户参拍保证金，不和商家申请页面混在一起。</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <AppButton className="h-11 rounded-2xl px-5" onClick={() => navigate('/deposit/bid')}>
                支付保证金
              </AppButton>
              <AppButton variant="secondary" className="h-11 rounded-2xl px-5" onClick={() => void openLedger('bid', '用户保证金流水')}>
                查看流水
              </AppButton>
            </div>
          </div>
        </div>
      </AppCard>

      {hasMerchantAccess ? <AppButton className="h-12 w-full rounded-2xl text-base" onClick={() => navigate('/merchant')}>进入商家后台</AppButton> : null}

      <div className="grid grid-cols-1 gap-3">
        <MenuRow to="/me/edit" icon={<UserRound className="h-5 w-5" />} title="编辑账号信息" description="修改昵称、头像和联系方式" />
        <MenuRow to="/orders" icon={<ReceiptText className="h-5 w-5" />} title="查看我的订单" description="进入订单列表，查看支付状态和售后入口" />
        <MenuRow to="/notifications" icon={<Bell className="h-5 w-5" />} title="消息通知" description="查看成交、支付和物流提醒" />
        <MenuRow to="/deposit/bid" icon={<Wallet className="h-5 w-5" />} title="支付保证金" description="进入用户保证金页面，单独完成充值支付" />
        <MenuRow to="/merchant-apply" icon={<Store className="h-5 w-5" />} title="申请成为商家" description="提交商家资料并支付商家保证金" />
        <MenuRow to={hasMerchantAccess ? '/merchant' : '/merchant-apply'} icon={<ShieldCheck className="h-5 w-5" />} title="商家入口" description={hasMerchantAccess ? '进入商家后台管理直播和拍品' : '进入商家申请与商家保证金页面'} />
        <MenuRow to="/help" icon={<UserRound className="h-5 w-5" />} title="账号与规则" description="查看竞拍规则、账户说明和帮助文档。" />
      </div>

      <AppCard title="账号操作" className="rounded-[22px]">
        <div className="space-y-3">
          <AppButton variant="secondary" className="h-12 w-full rounded-2xl" onClick={() => navigate('/me/edit')}>编辑账号信息</AppButton>
          <AppButton variant="secondary" className="h-12 w-full rounded-2xl" onClick={() => navigate('/orders')}>查看我的订单</AppButton>
          <AppButton variant="secondary" className="h-12 w-full rounded-2xl" onClick={() => void openLedger('seller', '商家保证金流水')}>查看商家保证金流水</AppButton>
          {hasMerchantAccess ? <AppButton variant="secondary" className="h-12 w-full rounded-2xl" onClick={() => navigate('/merchant')}>进入商家后台</AppButton> : null}
          <AppButton className="h-12 w-full rounded-2xl text-base" onClick={handleLogout}>
            <LogOut className="h-4 w-4" />
            退出登录
          </AppButton>
        </div>
      </AppCard>

      <DepositLedgerModal
        open={ledgerModal.open}
        title={ledgerModal.title}
        entries={ledgerEntries}
        loading={ledgerLoading}
        onClose={() => setLedgerModal((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
}
