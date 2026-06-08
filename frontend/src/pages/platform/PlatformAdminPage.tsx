import { useEffect, useState } from 'react';
import { AppButton } from '@/components/common/AppButton';
import { AppCard } from '@/components/common/AppCard';
import { SectionHeader } from '@/components/common/SectionHeader';
import { DataTable } from '@/components/merchant/DataTable';
import { adminService } from '@/services/adminService';
import type { AdminDashboardData, ContentReviewTask, SellerApplicationRecord } from '@/types/admin';
import type { TableColumn } from '@/types/common';

function formatTime(value: string) {
  return new Date(value).toLocaleString('zh-CN');
}

export function PlatformAdminPage() {
  const [data, setData] = useState<AdminDashboardData | null>(null);

  useEffect(() => {
    void adminService.getDashboard().then((result) => setData(result.data));
  }, []);

  async function refresh() {
    const result = await adminService.getDashboard();
    setData(result.data);
  }

  const sellerColumns: TableColumn<SellerApplicationRecord>[] = [
    { key: 'displayName', title: '商家名称' },
    { key: 'username', title: '账号' },
    { key: 'sellerApplicationStatus', title: '状态' },
    { key: 'company', title: '公司', render: (record) => record.sellerApplicationPayload?.companyName || '-' },
    { key: 'category', title: '主营类目', render: (record) => `${record.sellerApplicationPayload?.primaryCategory || '-'} / ${record.sellerApplicationPayload?.secondaryCategory || '-'}` },
    {
      key: 'action',
      title: '操作',
      render: (record) => (
        <div className="flex gap-2">
          <AppButton variant="secondary" onClick={() => void adminService.reviewSellerApplication(String(record.id), { decision: 'APPROVED', comment: '平台审核通过' }).then(refresh)}>通过</AppButton>
          <AppButton variant="ghost" onClick={() => void adminService.reviewSellerApplication(String(record.id), { decision: 'REJECTED', comment: '资料待补充' }).then(refresh)}>驳回</AppButton>
        </div>
      ),
    },
  ];

  const contentColumns: TableColumn<ContentReviewTask>[] = [
    { key: 'entityType', title: '内容类型' },
    { key: 'entityId', title: '内容编号' },
    { key: 'reviewType', title: '审核方式' },
    { key: 'status', title: '状态' },
    { key: 'createdAt', title: '提交时间', render: (record) => formatTime(record.createdAt) },
    {
      key: 'action',
      title: '操作',
      render: (record) => (
        <div className="flex gap-2">
          <AppButton variant="secondary" onClick={() => void adminService.reviewContentTask(String(record.id), { status: 'approved', comment: '审核通过' }).then(refresh)}>通过</AppButton>
          <AppButton variant="ghost" onClick={() => void adminService.reviewContentTask(String(record.id), { status: 'rejected', comment: '内容需修改' }).then(refresh)}>驳回</AppButton>
        </div>
      ),
    },
  ];

  if (!data) {
    return <div className="min-h-screen bg-bg-page p-6 text-text-main">加载中...</div>;
  }

  return (
    <div className="min-h-screen bg-bg-page p-6">
      <div className="mx-auto max-w-[1440px] space-y-6">
        <SectionHeader eyebrow="Platform Admin" title="平台审核后台" description="处理商家审核、内容审核、提现审核和售后监控。" />

        <div className="grid grid-cols-4 gap-4">
          {[
            ['待审商家', String(data.sellerApplications.length)],
            ['内容审核', String(data.contentTasks.length)],
            ['提现申请', String(data.withdrawRequests.length)],
            ['售后申请', String(data.afterSaleRequests.length)],
          ].map(([label, value]) => (
            <AppCard key={label}>
              <p className="text-sm text-text-muted">{label}</p>
              <p className="mt-3 text-3xl font-bold text-text-main">{value}</p>
            </AppCard>
          ))}
        </div>

        <AppCard title="商家审核">
          <DataTable columns={sellerColumns} data={data.sellerApplications} rowKey="id" />
        </AppCard>

        <AppCard title="内容审核">
          <DataTable columns={contentColumns} data={data.contentTasks} rowKey="id" />
        </AppCard>

        <AppCard title="提现审核">
          <div className="space-y-3">
            {data.withdrawRequests.map((item) => (
              <div key={item.id} className="flex items-center justify-between rounded-card bg-bg-card-soft p-4 surface-border">
                <div>
                  <p className="text-sm font-semibold text-text-main">{item.user?.displayName || item.user?.username || '商家'}</p>
                  <p className="mt-1 text-sm text-text-sub">金额：¥ {item.amount} / 账户：{item.bankAccountName} / {item.bankAccountNo}</p>
                  <p className="mt-1 text-xs text-text-muted">{formatTime(item.createdAt)}</p>
                </div>
                <div className="flex gap-2">
                  <AppButton variant="secondary" onClick={() => void adminService.reviewWithdrawRequest(String(item.id), { status: 'approved', reviewNote: '财务复核通过' }).then(refresh)}>通过</AppButton>
                  <AppButton variant="ghost" onClick={() => void adminService.reviewWithdrawRequest(String(item.id), { status: 'rejected', reviewNote: '账户信息不完整' }).then(refresh)}>驳回</AppButton>
                </div>
              </div>
            ))}
          </div>
        </AppCard>
      </div>
    </div>
  );
}
