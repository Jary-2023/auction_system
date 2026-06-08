export interface FinanceRecord {
  id: string;
  type: string;
  amount: string;
  status: string;
  createdAt: string;
}

export interface FinanceSummary {
  title: string;
  value: string;
  trend: string;
}

export interface SettlementStatement {
  id: string;
  seller: string;
  orderNo: string;
  grossAmount: string;
  serviceFee: string;
  netAmount: string;
  status: string;
  createdAt: string;
}

export interface WithdrawRequest {
  id: string;
  merchant: string;
  amount: string;
  status: string;
  bankAccountName: string;
  bankAccountNo: string;
  reviewNote: string;
  createdAt: string;
}
