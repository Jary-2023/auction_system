import { useEffect, useMemo, useState } from 'react';
import { AppButton } from '@/components/common/AppButton';
import { AppCard } from '@/components/common/AppCard';
import { AppInput } from '@/components/common/AppInput';
import { SectionHeader } from '@/components/common/SectionHeader';
import { DataTable } from '@/components/merchant/DataTable';
import { FilterBar } from '@/components/merchant/FilterBar';
import { ApiRequestError } from '@/lib/api-client';
import { financeService } from '@/services/financeService';
import type { TableColumn } from '@/types/common';
import type { FinanceRecord, SettlementStatement, WithdrawRequest } from '@/types/finance';

function formatTime(value: string) {
  return new Date(value).toLocaleString('zh-CN');
}

function parseMoney(value: string) {
  return Number(String(value || '0').replace(/[^\d.-]/g, '')) || 0;
}

function getFinanceStatusLabel(status?: string) {
  switch (String(status || '').toLowerCase()) {
    case 'ready':
      return '可结算';
    case 'pending':
      return '处理中';
    case 'approved':
      return '已审核';
    case 'paid':
      return '已打款';
    case 'rejected':
      return '已驳回';
    default:
      return status || '--';
  }
}

function getWithdrawStageText(amount: number, availableWithdrawAmount: number) {
  if (!Number.isFinite(amount) || amount <= 0) {
    return '第 1 步：输入有效提现金额';
  }
  if (amount > availableWithdrawAmount) {
    return '第 2 步：前端校验发现超出当前可提现额度';
  }
  return '第 3 步：提交后等待后端权威校验与提现审核';
}

export function FinanceCenterPage() {
  const [summary, setSummary] = useState<Array<{ title: string; value: string; trend: string }>>([]);
  const [records, setRecords] = useState<FinanceRecord[]>([]);
  const [settlements, setSettlements] = useState<SettlementStatement[]>([]);
  const [withdrawRequests, setWithdrawRequests] = useState<WithdrawRequest[]>([]);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [withdrawForm, setWithdrawForm] = useState({
    amount: '1000',
    bankAccountName: '默认结算账户',
    bankAccountNo: '6222****8888',
  });

  useEffect(() => {
    void Promise.all([
      financeService.getSummary(),
      financeService.listRecords(),
      financeService.listSettlements(),
      financeService.listWithdrawRequests(),
    ]).then(([summaryResult, recordResult, settlementResult, withdrawResult]) => {
      setSummary(summaryResult.data);
      setRecords(recordResult.data);
      setSettlements(settlementResult.data);
      setWithdrawRequests(withdrawResult.data);
    });
  }, []);

  const availableWithdrawAmount = useMemo(() => {
    const readyAmount = settlements
      .filter((item) => String(item.status).toLowerCase() === 'ready')
      .reduce((sum, item) => sum + parseMoney(item.netAmount), 0);
    const occupiedAmount = withdrawRequests
      .filter((item) => ['pending', 'approved', 'paid'].includes(String(item.status).toLowerCase()))
      .reduce((sum, item) => sum + parseMoney(item.amount), 0);
    return Math.max(0, Number((readyAmount - occupiedAmount).toFixed(2)));
  }, [settlements, withdrawRequests]);

  const withdrawAmount = Number(withdrawForm.amount || 0);

  const columns: TableColumn<FinanceRecord>[] = [
    { key: 'type', title: '流水类型' },
    { key: 'amount', title: '金额' },
    { key: 'status', title: '状态', render: (record) => getFinanceStatusLabel(record.status) },
    { key: 'createdAt', title: '时间', render: (record: FinanceRecord) => formatTime(record.createdAt) },
  ];

  const settlementColumns: TableColumn<SettlementStatement>[] = [
    { key: 'orderNo', title: '订单编号' },
    { key: 'grossAmount', title: '成交金额' },
    { key: 'serviceFee', title: '服务费' },
    { key: 'netAmount', title: '应结算金额' },
    { key: 'status', title: '状态', render: (record) => getFinanceStatusLabel(record.status) },
    { key: 'createdAt', title: '生成时间', render: (record) => formatTime(record.createdAt) },
  ];

  const withdrawColumns: TableColumn<WithdrawRequest>[] = [
    { key: 'amount', title: '提现金额' },
    { key: 'status', title: '状态', render: (record) => getFinanceStatusLabel(record.status) },
    { key: 'bankAccountName', title: '收款账户' },
    { key: 'bankAccountNo', title: '账号' },
    { key: 'createdAt', title: '申请时间', render: (record) => formatTime(record.createdAt) },
  ];

  async function handleWithdraw() {
    const amount = Number(withdrawForm.amount || 0);

    if (!Number.isFinite(amount) || amount <= 0) {
      setMessage('第 1 步未通过：提现金额必须大于 0');
      return;
    }
    if (amount > availableWithdrawAmount) {
      setMessage(`第 2 步未通过：前端计算的可提现余额为 ¥ ${availableWithdrawAmount.toFixed(2)}，当前输入金额超出该额度`);
      return;
    }

    setSubmitting(true);
    setMessage('');
    try {
      const result = await financeService.createWithdrawRequest({
        amount,
        bankAccountName: withdrawForm.bankAccountName,
        bankAccountNo: withdrawForm.bankAccountNo,
      });
      setWithdrawRequests((prev) => [result.data, ...prev]);
      setMessage('第 3 步已完成：提现申请已提交，等待审核');
    } catch (error) {
      if (error instanceof ApiRequestError && error.code === 'WITHDRAW_AMOUNT_EXCEEDS_AVAILABLE') {
        const details = (error.details || {}) as { availableWithdrawAmount?: number };
        const serverAmount = Number(details.availableWithdrawAmount || 0).toFixed(2);
        setMessage(`后端校验未通过：当前实际可提现余额为 ¥ ${serverAmount}。页面顶部 availableBalance 是经营展示值，不等于实时可提现余额。`);
      } else if (error instanceof Error) {
        setMessage(error.message);
      } else {
        setMessage('提现申请提交失败');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        eyebrow="Finance"
        title="财务中心"
        description="顶部卡片保留经营展示口径，提现申请区域单独显示实时可提现余额，并在提交时以后端权威校验为准。"
      />

      <div className="grid grid-cols-4 gap-4">
        {summary.map((item) => (
          <AppCard key={item.title}>
            <p className="text-sm text-text-muted">{item.title}</p>
            <p className="mt-3 text-2xl font-bold text-text-main">{item.value}</p>
            <p className="mt-2 text-sm text-green">{item.trend}</p>
          </AppCard>
        ))}
      </div>

      <AppCard title="提现申请">
        <div className="mb-3 text-sm text-text-muted">当前实时可提现余额：¥ {availableWithdrawAmount.toFixed(2)}</div>
        <div className="mb-4 rounded-[16px] border border-border-soft bg-bg-card-soft p-4 text-sm text-text-muted">
          {getWithdrawStageText(withdrawAmount, availableWithdrawAmount)}
        </div>
        <div className="grid grid-cols-4 gap-4">
          <AppInput
            value={withdrawForm.amount}
            onChange={(event) => setWithdrawForm((prev) => ({ ...prev, amount: event.target.value }))}
            placeholder="本次提现金额"
          />
          <AppInput
            value={withdrawForm.bankAccountName}
            onChange={(event) => setWithdrawForm((prev) => ({ ...prev, bankAccountName: event.target.value }))}
            placeholder="收款账户名称"
          />
          <AppInput
            value={withdrawForm.bankAccountNo}
            onChange={(event) => setWithdrawForm((prev) => ({ ...prev, bankAccountNo: event.target.value }))}
            placeholder="收款账号"
          />
          <AppButton onClick={() => void handleWithdraw()} disabled={submitting}>
            {submitting ? '提交中...' : '提交提现申请'}
          </AppButton>
        </div>
        {message ? <p className="mt-3 text-sm text-text-muted">{message}</p> : null}
      </AppCard>

      <FilterBar placeholder="搜索流水类型 / 金额 / 状态" />

      <AppCard title="资金流水">
        <DataTable columns={columns} data={records} rowKey="id" />
      </AppCard>

      <AppCard title="结算单">
        <DataTable columns={settlementColumns} data={settlements} rowKey="id" />
      </AppCard>

      <AppCard title="提现申请记录">
        <DataTable columns={withdrawColumns} data={withdrawRequests} rowKey="id" />
      </AppCard>
    </div>
  );
}

export default FinanceCenterPage;
