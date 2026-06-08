import type { FinanceRecord, FinanceSummary } from '@/types/finance';

export const financeSummary: FinanceSummary[] = [
  { title: '可提现余额', value: '【价格占位】368,000', trend: '+【数据占位】12.8%' },
  { title: '本月成交额', value: '【价格占位】1,268,000', trend: '+【数据占位】24.6%' },
  { title: '平台服务费', value: '【价格占位】38,600', trend: '-【数据占位】3.2%' },
  { title: '待结算金额', value: '【价格占位】92,400', trend: '+【数据占位】8.1%' },
];

export const financeRecords: FinanceRecord[] = [
  { id: 'fin_001', type: '【类型占位】成交入账', amount: '【价格占位】128,000', status: '待结算', createdAt: '【时间占位】2026-05-27' },
  { id: 'fin_002', type: '【类型占位】服务费扣除', amount: '【价格占位】6,400', status: '已完成', createdAt: '【时间占位】2026-05-26' },
  { id: 'fin_003', type: '【类型占位】提现申请', amount: '【价格占位】80,000', status: '审核中', createdAt: '【时间占位】2026-05-25' },
];
