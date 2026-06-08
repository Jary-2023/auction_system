import { createWithdrawRequest, getFinanceSummary, listFinanceRecords, listSettlementStatements, listWithdrawRequests } from '@/lib/api-client';
import { http } from './http';

export const financeService = {
  getSummary: () => http.wrap(getFinanceSummary()),
  listRecords: () => http.wrap(listFinanceRecords()),
  listSettlements: () => http.wrap(listSettlementStatements()),
  listWithdrawRequests: () => http.wrap(listWithdrawRequests()),
  createWithdrawRequest: (payload: Parameters<typeof createWithdrawRequest>[0]) => http.wrap(createWithdrawRequest(payload)),
};
