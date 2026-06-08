import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Store, Wallet } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useSessionContext } from '@/components/auth/SessionProvider';
import { AppButton } from '@/components/common/AppButton';
import { AppCard } from '@/components/common/AppCard';
import { AppInput } from '@/components/common/AppInput';
import { PriceText } from '@/components/common/PriceText';
import { SectionHeader } from '@/components/common/SectionHeader';
import { useActionCooldown } from '@/hooks/useActionCooldown';
import { getSellerRules, paySellerDeposit, quoteSellerApplication, submitSellerApplication } from '@/lib/api-client';
import type { AccountProfile, SellerQuote, SellerRules } from '@/types/auth';

function buildDefaultForm(account?: AccountProfile | null, rules?: SellerRules | null) {
  const firstPrimary = rules?.primaryCategories?.[0];
  const firstSecondary = firstPrimary?.entries?.[0];
  const firstMerchantType = rules?.specialMerchantTypes?.[0]?.merchantType || '拍卖商家';

  return {
    merchantType: account?.sellerApplicationPayload?.merchantType || firstMerchantType,
    companyName: account?.sellerApplicationPayload?.companyName || '',
    primaryCategory: account?.sellerApplicationPayload?.primaryCategory || firstPrimary?.primaryCategory || '',
    secondaryCategory: account?.sellerApplicationPayload?.secondaryCategory || firstSecondary?.secondaryCategory || '',
    contactName: account?.sellerApplicationPayload?.contactName || '',
    contactPhone: account?.sellerApplicationPayload?.contactPhone || '',
    licenseNumber: account?.sellerApplicationPayload?.licenseNumber || '',
    notes: account?.sellerApplicationPayload?.notes || '',
  };
}

const STATUS_TEXT: Record<string, string> = {
  NONE: '未申请',
  SUBMITTED: '已提交',
  APPROVED: '已审核通过',
  REJECTED: '已驳回',
  PAID: '已完成入驻',
};

export function MerchantApplyPage() {
  const navigate = useNavigate();
  const { session, refreshSession } = useSessionContext();
  const [rules, setRules] = useState<SellerRules | null>(null);
  const [account, setAccount] = useState<AccountProfile | null>(session?.account ?? null);
  const [quote, setQuote] = useState<SellerQuote | null>(session?.account.sellerApplicationQuote ?? null);
  const [form, setForm] = useState(buildDefaultForm(session?.account ?? null, null));
  const [depositAmount, setDepositAmount] = useState(String(session?.account.sellerApplicationQuote?.depositAmount || session?.account.sellerDepositAmount || 0));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const { isCooling, triggerCooldown } = useActionCooldown(1000);

  useEffect(() => {
    void getSellerRules().then((result) => {
      setRules(result);
      setForm((prev) => buildDefaultForm(account, result) || prev);
    });
  }, [account]);

  useEffect(() => {
    if (!form.primaryCategory || !form.secondaryCategory || !form.merchantType) {
      return;
    }
    void quoteSellerApplication({
      merchantType: form.merchantType,
      primaryCategory: form.primaryCategory,
      secondaryCategory: form.secondaryCategory,
    }).then((result) => {
      setQuote(result);
      setDepositAmount(String(result.depositAmount || 0));
    });
  }, [form.merchantType, form.primaryCategory, form.secondaryCategory]);

  const primaryOptions = rules?.primaryCategories || [];
  const secondaryOptions = useMemo(
    () => primaryOptions.find((item) => item.primaryCategory === form.primaryCategory)?.entries || [],
    [primaryOptions, form.primaryCategory],
  );

  const mergedAccount = account ?? session?.account ?? null;
  const isMerchant = mergedAccount?.role === 'merchant_admin';
  const sellerStatus = mergedAccount?.sellerApplicationStatus || 'NONE';
  const sellerDepositAmount = Number(mergedAccount?.sellerDepositAmount || 0);
  const sellerDepositRequiredAmount = Number(mergedAccount?.sellerDepositRequiredAmount || quote?.depositAmount || 50000);
  const sellerDepositQualified = Boolean(mergedAccount?.sellerDepositQualified) || sellerDepositAmount >= sellerDepositRequiredAmount;
  const sellerDepositPaid = sellerDepositQualified;
  const canSubmitApplication = !isMerchant && ['NONE', 'REJECTED'].includes(sellerStatus);
  const canPaySellerDeposit = !sellerDepositPaid && ['SUBMITTED', 'APPROVED', 'PAID'].includes(sellerStatus);
  async function handleSubmit() {
    if (busy || isCooling('submit') || !canSubmitApplication) return;
    triggerCooldown('submit');
    setBusy(true);
    setMessage('');
    try {
      const next = await submitSellerApplication(form);
      setAccount(next);
      await refreshSession();
      setMessage('商家申请已提交。');
    } finally {
      setBusy(false);
    }
  }

  async function handlePayDeposit() {
    if (busy || isCooling('pay-deposit') || !canPaySellerDeposit) return;
    triggerCooldown('pay-deposit');
    setBusy(true);
    setMessage('');
    try {
      const next = await paySellerDeposit(Number(depositAmount));
      setAccount(next);
      await refreshSession();
      setMessage('商家保证金已支付，已开通商家后台。');
      navigate('/merchant');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <SectionHeader
        eyebrow="Merchant"
        title="成为商家"
        description="该页面只处理商家申请与商家保证金支付。用户参拍保证金请在“我的”页面单独支付。"
      />

      <AppCard title="账户状态" className="rounded-[22px]">
        <div className="grid grid-cols-1 gap-3">
          {[
            ['当前角色', mergedAccount?.role || 'user'],
            ['竞拍保证金', `¥ ${mergedAccount?.bidDepositBalance ?? 0}`],
            ['商家保证金', `¥ ${mergedAccount?.sellerDepositAmount ?? 0}`],
            ['申请状态', STATUS_TEXT[sellerStatus] || sellerStatus],
          ].map(([label, value]) => (
            <div key={label} className="rounded-2xl bg-bg-card-soft p-4">
              <p className="text-[11px] text-text-muted">{label}</p>
              <p className="mt-2 text-sm font-medium text-text-main">{value}</p>
            </div>
          ))}
        </div>

        {isMerchant && sellerDepositQualified ? (
          <div className="mt-4 space-y-3">
            <div className="rounded-2xl bg-bg-card-soft p-4 text-sm text-text-sub">
              当前账号已经是商家账号，商家申请和商家保证金支付入口已关闭，不会再重复扣款。
            </div>
            <AppButton className="h-12 w-full rounded-2xl text-base" onClick={() => navigate('/merchant')}>
              进入商家后台
            </AppButton>
          </div>
        ) : null}
      </AppCard>

      {canSubmitApplication ? (
        <AppCard title="商家申请资料" className="rounded-[22px]">
          <div className="grid grid-cols-1 gap-4">
            <div>
              <label className="mb-2 block text-sm text-text-muted">商家类型</label>
              <select
                className="h-12 w-full rounded-2xl border border-border-soft bg-bg-card-soft px-3 text-sm text-text-main outline-none"
                value={form.merchantType}
                onChange={(event) => setForm((prev) => ({ ...prev, merchantType: event.target.value }))}
              >
                {(rules?.specialMerchantTypes || []).map((item) => (
                  <option key={item.merchantType} value={item.merchantType}>
                    {item.merchantType}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-2 block text-sm text-text-muted">公司名称</label>
              <AppInput className="h-12 rounded-2xl" value={form.companyName} onChange={(event) => setForm((prev) => ({ ...prev, companyName: event.target.value }))} />
            </div>
            <div>
              <label className="mb-2 block text-sm text-text-muted">一级类目</label>
              <select
                className="h-12 w-full rounded-2xl border border-border-soft bg-bg-card-soft px-3 text-sm text-text-main outline-none"
                value={form.primaryCategory}
                onChange={(event) => setForm((prev) => ({ ...prev, primaryCategory: event.target.value, secondaryCategory: '' }))}
              >
                {primaryOptions.map((item) => (
                  <option key={item.primaryCategory} value={item.primaryCategory}>
                    {item.primaryCategory}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-2 block text-sm text-text-muted">二级类目</label>
              <select
                className="h-12 w-full rounded-2xl border border-border-soft bg-bg-card-soft px-3 text-sm text-text-main outline-none"
                value={form.secondaryCategory}
                onChange={(event) => setForm((prev) => ({ ...prev, secondaryCategory: event.target.value }))}
              >
                {secondaryOptions.map((item) => (
                  <option key={item.secondaryCategory} value={item.secondaryCategory}>
                    {item.secondaryCategory}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-2 block text-sm text-text-muted">联系人</label>
              <AppInput className="h-12 rounded-2xl" value={form.contactName} onChange={(event) => setForm((prev) => ({ ...prev, contactName: event.target.value }))} />
            </div>
            <div>
              <label className="mb-2 block text-sm text-text-muted">联系电话</label>
              <AppInput className="h-12 rounded-2xl" value={form.contactPhone} onChange={(event) => setForm((prev) => ({ ...prev, contactPhone: event.target.value }))} />
            </div>
            <div>
              <label className="mb-2 block text-sm text-text-muted">营业执照号</label>
              <AppInput className="h-12 rounded-2xl" value={form.licenseNumber} onChange={(event) => setForm((prev) => ({ ...prev, licenseNumber: event.target.value }))} />
            </div>
            <div>
              <label className="mb-2 block text-sm text-text-muted">备注</label>
              <AppInput className="h-12 rounded-2xl" value={form.notes} onChange={(event) => setForm((prev) => ({ ...prev, notes: event.target.value }))} />
            </div>
          </div>
          <div className="mt-5">
            <AppButton className="h-12 rounded-2xl text-base" onClick={handleSubmit} disabled={busy || isCooling('submit')}>
              提交商家申请
            </AppButton>
          </div>
        </AppCard>
      ) : null}

      {canPaySellerDeposit ? (
        <AppCard title="商家保证金" className="rounded-[22px]">
          <div className="space-y-4">
            <div className="rounded-2xl bg-bg-card-soft p-4">
              <p className="text-sm text-text-muted">建议商家保证金</p>
              <div className="mt-2">
                <PriceText value={String(quote?.depositAmount || 0)} size="lg" />
              </div>
            </div>
            <div className="rounded-2xl bg-bg-card-soft p-4">
              <p className="text-sm text-text-muted">服务费率说明</p>
              <p className="mt-2 text-sm text-text-main">{quote?.serviceRateNote || '根据类目与商家类型自动计算。'}</p>
            </div>
            <div className="rounded-2xl bg-bg-card-soft p-4">
              <p className="text-sm text-text-muted">支付保证金金额</p>
              <AppInput className="mt-2 h-12 rounded-2xl" value={depositAmount} onChange={(event) => setDepositAmount(event.target.value)} />
              <AppButton className="mt-4 h-12 w-full rounded-2xl text-base" onClick={handlePayDeposit} disabled={busy || isCooling('pay-deposit') || !quote}>
                支付并开通商家
              </AppButton>
            </div>
          </div>
        </AppCard>
      ) : null}

      {!isMerchant && !canSubmitApplication && !canPaySellerDeposit ? (
        <AppCard title="当前状态" className="rounded-[22px]">
          <div className="rounded-2xl bg-bg-card-soft p-4 text-sm text-text-sub">
            当前申请状态为 {STATUS_TEXT[sellerStatus] || sellerStatus}。如需继续，请等待审核结果或重新发起申请。
          </div>
        </AppCard>
      ) : null}

      {message ? (
        <AppCard className="rounded-[22px]">
          <p className="text-sm text-green">{message}</p>
        </AppCard>
      ) : null}

      <AppCard title="开通条件" className="rounded-[22px]">
        <div className="space-y-3">
          {(rules?.baseConditions || []).map((item) => (
            <div key={item} className="flex items-start gap-3 rounded-2xl bg-bg-card-soft p-3">
              <CheckCircle2 className="mt-0.5 h-4 w-4 text-green" />
              <span className="text-sm text-text-sub">{item}</span>
            </div>
          ))}
        </div>
      </AppCard>

      <AppCard title="开通后能力" className="rounded-[22px]">
        <div className="space-y-3 text-sm text-text-sub">
          <div className="flex items-center gap-3 rounded-2xl bg-bg-card-soft p-3">
            <Store className="h-4 w-4 text-primary" />
            创建直播间、管理拍品、查看订单
          </div>
          <div className="flex items-center gap-3 rounded-2xl bg-bg-card-soft p-3">
            <Wallet className="h-4 w-4 text-gold" />
            进入财务中心和数据中心
          </div>
        </div>
      </AppCard>
    </div>
  );
}
