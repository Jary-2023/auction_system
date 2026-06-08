import { useState } from 'react';
import { Wallet } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useSessionContext } from '@/components/auth/SessionProvider';
import { AppButton } from '@/components/common/AppButton';
import { AppCard } from '@/components/common/AppCard';
import { AppInput } from '@/components/common/AppInput';
import { SectionHeader } from '@/components/common/SectionHeader';
import { useActionCooldown } from '@/hooks/useActionCooldown';
import { topUpBidDeposit } from '@/lib/api-client';

export function BidDepositPage() {
  const navigate = useNavigate();
  const { session, refreshSession } = useSessionContext();
  const [amount, setAmount] = useState('3000');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const { isCooling, triggerCooldown } = useActionCooldown(1000);

  async function handleTopUp() {
    if (busy || isCooling('topup')) return;
    triggerCooldown('topup');
    setBusy(true);
    setMessage('');
    try {
      await topUpBidDeposit(Number(amount || 0));
      await refreshSession();
      setMessage('用户保证金已充值。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <SectionHeader eyebrow="Deposit" title="支付保证金" description="该页面只处理用户参拍保证金，不处理商家入驻保证金。" />

      <AppCard title="当前余额" className="rounded-[22px]">
        <div className="flex items-center gap-3 rounded-2xl bg-bg-card-soft p-4">
          <Wallet className="h-5 w-5 text-text-main" />
          <div>
            <p className="text-xs text-text-muted">用户保证金余额</p>
            <p className="mt-1 text-lg font-semibold text-text-main">¥ {Number(session?.account.bidDepositBalance || 0).toFixed(2)}</p>
          </div>
        </div>
      </AppCard>

      <AppCard title="支付保证金" className="rounded-[22px]">
        <div className="space-y-4">
          <div>
            <label className="mb-2 block text-sm text-text-muted">充值金额</label>
            <AppInput className="h-12 rounded-2xl" value={amount} onChange={(event) => setAmount(event.target.value)} />
          </div>
          <AppButton className="h-12 w-full rounded-2xl text-base" onClick={handleTopUp} disabled={busy || isCooling('topup')}>
            立即充值
          </AppButton>
          <AppButton variant="secondary" className="h-12 w-full rounded-2xl" onClick={() => navigate(-1)}>
            返回
          </AppButton>
          {message ? <p className="text-sm text-green">{message}</p> : null}
        </div>
      </AppCard>
    </div>
  );
}

export default BidDepositPage;
