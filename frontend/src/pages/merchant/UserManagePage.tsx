import { Copy, Crown, Phone, Search, ShieldCheck, Users } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { SectionHeader } from '@/components/common/SectionHeader';
import { AppInput } from '@/components/common/AppInput';
import { AppButton } from '@/components/common/AppButton';
import { userService } from '@/services/userService';
import type { UserProfile } from '@/types/user';

function SummaryCard(props: { title: string; value: string; hint: string; icon: React.ReactNode }) {
  return (
    <section className="border border-border-soft bg-[#121a27] px-4 py-3">
      <div className="flex items-start gap-3">
        <div className="grid h-10 w-10 place-items-center border border-border-soft bg-[#0f1522] text-text-main">
          {props.icon}
        </div>
        <div className="min-w-0">
          <p className="text-xs text-text-muted">{props.title}</p>
          <p className="mt-2 text-[26px] font-semibold leading-none text-text-main">{props.value}</p>
          <p className="mt-2 text-[11px] text-text-muted">{props.hint}</p>
        </div>
      </div>
    </section>
  );
}

function StatusPill({ status }: { status: UserProfile['status'] }) {
  const active = status === 'active';
  return (
    <span className={`inline-flex px-2 py-0.5 text-[11px] ${active ? 'bg-green/15 text-green' : 'bg-danger/15 text-danger'}`}>
      {active ? '正常' : status === 'muted' ? '受限' : '已禁用'}
    </span>
  );
}

const fallbackAvatar = 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=80&q=80';

function toBidCount(value: string) {
  return Number(value || 0);
}

function formatDateTime(value?: string) {
  if (!value) return '暂无';
  return new Date(value).toLocaleString('zh-CN');
}

export function UserManagePage() {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [keyword, setKeyword] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [selectedUserDetail, setSelectedUserDetail] = useState<any>(null);

  useEffect(() => {
    void userService.listUsers().then((result) => {
      const realUsers = result.data.filter((item) => toBidCount(item.bidCount) > 0);
      setUsers(realUsers);
      setSelectedUserId(realUsers[0]?.id || '');
    });
  }, []);

  const filteredUsers = useMemo(() => {
    const text = keyword.trim().toLowerCase();
    if (!text) return users;
    return users.filter((item) =>
      item.nickname.toLowerCase().includes(text)
      || item.id.toLowerCase().includes(text)
      || item.phone.toLowerCase().includes(text),
    );
  }, [keyword, users]);

  const selectedUser = useMemo(
    () => filteredUsers.find((item) => item.id === selectedUserId) || filteredUsers[0] || null,
    [filteredUsers, selectedUserId],
  );

  useEffect(() => {
    if (!selectedUserId) {
      setSelectedUserDetail(null);
      return;
    }
    void userService.getUserDetail(selectedUserId)
      .then((result) => setSelectedUserDetail(result.data))
      .catch(() => setSelectedUserDetail(null));
  }, [selectedUserId]);

  const summary = useMemo(() => {
    const total = users.length;
    const active = users.filter((item) => item.status === 'active').length;
    const vip = users.filter((item) => item.level.toLowerCase().includes('vip')).length;
    const totalBidCount = users.reduce((sum, item) => sum + toBidCount(item.bidCount), 0);
    return { total, active, vip, totalBidCount };
  }, [users]);

  async function handleCopy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // no-op
    }
  }

  return (
    <div className="space-y-4">
      <SectionHeader
        eyebrow="Merchant Users"
        title="用户管理"
        description="当前只展示有真实参拍记录的用户。地址、收藏、备注、最近出价明细等字段尚无对应商家接口，因此不再显示占位数据。"
      />

      <div className="grid gap-3 xl:grid-cols-4">
        <SummaryCard title="真实参拍用户" value={String(summary.total)} hint="按真实出价次数过滤" icon={<Users className="h-5 w-5" />} />
        <SummaryCard title="活跃用户" value={String(summary.active)} hint="状态为正常" icon={<ShieldCheck className="h-5 w-5" />} />
        <SummaryCard title="VIP 用户" value={String(summary.vip)} hint="按用户等级统计" icon={<Crown className="h-5 w-5" />} />
        <SummaryCard title="累计参拍次数" value={String(summary.totalBidCount)} hint="来自真实 bidCount 字段" icon={<Users className="h-5 w-5" />} />
      </div>

      <div className="border border-border-soft bg-[#121a27] p-4">
        <div className="flex items-center gap-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
            <AppInput
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder="搜索昵称 / 用户 ID / 手机号"
              className="pl-9"
            />
          </div>
          <AppButton variant="secondary" className="h-10">仅看真实参拍</AppButton>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.7fr)_360px]">
        <section className="overflow-hidden border border-border-soft bg-[#121a27]">
          <div className="grid grid-cols-[2fr_1.1fr_0.9fr_0.9fr_0.9fr_0.8fr] gap-2 border-b border-border-soft px-4 py-3 text-xs text-text-muted">
            <span>用户信息</span>
            <span>用户 ID</span>
            <span>会员等级</span>
            <span>参拍次数</span>
            <span>手机号</span>
            <span>状态</span>
          </div>

          <div className="divide-y divide-border-soft">
            {filteredUsers.map((user) => (
              <button
                key={user.id}
                type="button"
                onClick={() => setSelectedUserId(user.id)}
                className={`grid w-full grid-cols-[2fr_1.1fr_0.9fr_0.9fr_0.9fr_0.8fr] gap-2 px-4 py-3 text-left transition hover:bg-white/[0.04] ${
                  selectedUser?.id === user.id ? 'bg-white/[0.03]' : ''
                }`}
              >
                <div className="flex items-center gap-3">
                  <img src={user.avatar || fallbackAvatar} alt="" className="h-10 w-10 rounded-full object-cover" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-text-main">{user.nickname}</p>
                    <p className="mt-0.5 text-xs text-text-muted">{user.phone || '暂无手机号'}</p>
                  </div>
                </div>
                <span className="truncate text-sm text-text-sub">{user.id}</span>
                <span className="text-sm text-text-sub">{user.level || '普通用户'}</span>
                <span className="text-sm text-text-main">{user.bidCount}</span>
                <span className="text-sm text-text-sub">{user.phone || '-'}</span>
                <div><StatusPill status={user.status} /></div>
              </button>
            ))}
            {!filteredUsers.length ? (
              <div className="px-4 py-8 text-sm text-text-muted">当前没有真实参拍用户</div>
            ) : null}
          </div>
        </section>

        <aside className="border border-border-soft bg-[#121a27] p-4">
          {selectedUser ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <img src={selectedUser.avatar || fallbackAvatar} alt="" className="h-16 w-16 rounded-full object-cover" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-lg font-semibold text-text-main">{selectedUser.nickname}</p>
                    <StatusPill status={selectedUser.status} />
                  </div>
                  <p className="mt-1 text-sm text-text-muted">{selectedUser.level || '普通用户'}</p>
                </div>
              </div>

              <div className="divide-y divide-border-soft border-y border-border-soft text-sm">
                <div className="grid grid-cols-[82px_1fr_auto] gap-3 py-2.5">
                  <span className="text-text-muted">用户 ID</span>
                  <span className="truncate text-text-main">{selectedUser.id}</span>
                  <button type="button" className="text-text-muted" onClick={() => void handleCopy(selectedUser.id)}>
                    <Copy className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid grid-cols-[82px_1fr_auto] gap-3 py-2.5">
                  <span className="text-text-muted">手机号</span>
                  <span className="truncate text-text-main">{selectedUser.phone || '暂无手机号'}</span>
                  <button type="button" className="text-text-muted" onClick={() => void handleCopy(selectedUser.phone || '')}>
                    <Phone className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid grid-cols-[82px_1fr] gap-3 py-2.5">
                  <span className="text-text-muted">会员等级</span>
                  <span className="text-text-main">{selectedUser.level || '普通用户'}</span>
                </div>
                <div className="grid grid-cols-[82px_1fr] gap-3 py-2.5">
                  <span className="text-text-muted">参拍次数</span>
                  <span className="text-text-main">{selectedUser.bidCount}</span>
                </div>
                <div className="grid grid-cols-[82px_1fr] gap-3 py-2.5">
                  <span className="text-text-muted">账户状态</span>
                  <span className="text-text-main">{selectedUserDetail?.accountStatus || selectedUser.status}</span>
                </div>
                <div className="grid grid-cols-[82px_1fr] gap-3 py-2.5">
                  <span className="text-text-muted">邮箱</span>
                  <span className="text-text-main">{selectedUserDetail?.email || '暂无'}</span>
                </div>
                <div className="grid grid-cols-[82px_1fr] gap-3 py-2.5">
                  <span className="text-text-muted">来源</span>
                  <span className="text-text-main">{selectedUserDetail?.sourceChannel || '暂无'}</span>
                </div>
                <div className="grid grid-cols-[82px_1fr] gap-3 py-2.5">
                  <span className="text-text-muted">注册时间</span>
                  <span className="text-text-main">{formatDateTime(selectedUserDetail?.createdAt)}</span>
                </div>
                <div className="grid grid-cols-[82px_1fr] gap-3 py-2.5">
                  <span className="text-text-muted">最后活跃</span>
                  <span className="text-text-main">{formatDateTime(selectedUserDetail?.lastActiveAt)}</span>
                </div>
                <div className="grid grid-cols-[82px_1fr] gap-3 py-2.5">
                  <span className="text-text-muted">累计消费</span>
                  <span className="text-text-main">{selectedUserDetail?.totalSpend || '0.00'}</span>
                </div>
              </div>

              <div className="space-y-3">
                <div className="border border-border-soft bg-[#0f1522] px-3 py-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-medium text-text-main">用户标签</h4>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {(selectedUserDetail?.tags || []).map((tag: string) => (
                      <span key={tag} className="bg-white/8 px-2 py-1 text-xs text-text-sub">{tag}</span>
                    ))}
                    {!selectedUserDetail?.tags?.length ? <span className="text-xs text-text-muted">暂无标签</span> : null}
                  </div>
                </div>

                <div className="border border-border-soft bg-[#0f1522] px-3 py-3">
                  <h4 className="text-sm font-medium text-text-main">用户备注</h4>
                  <p className="mt-2 text-sm text-text-sub">{selectedUserDetail?.note || '暂无备注'}</p>
                </div>

                <div className="border border-border-soft bg-[#0f1522] px-3 py-3">
                  <h4 className="text-sm font-medium text-text-main">默认地址</h4>
                  {selectedUserDetail?.addresses?.length ? (
                    <div className="mt-2 space-y-1 text-sm text-text-sub">
                      {selectedUserDetail.addresses.slice(0, 1).map((address: any) => (
                        <div key={address.id}>
                          <p>{address.receiverName} {address.receiverPhone}</p>
                          <p>{[address.province, address.city, address.district, address.detailAddress].filter(Boolean).join(' ')}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-2 text-sm text-text-muted">暂无地址</p>
                  )}
                </div>

                <div className="border border-border-soft bg-[#0f1522] px-3 py-3">
                  <h4 className="text-sm font-medium text-text-main">最近出价记录</h4>
                  <div className="mt-2 space-y-2">
                    {selectedUserDetail?.recentBids?.length ? selectedUserDetail.recentBids.map((bid: any) => (
                      <div key={bid.id} className="border-t border-border-soft py-2 first:border-t-0 first:pt-0">
                        <p className="text-sm text-text-main">{bid.auctionTitle || `拍品 ${bid.auctionId}`}</p>
                        <p className="mt-1 text-xs text-text-sub">出价 ¥ {bid.bidPrice}</p>
                        <p className="mt-1 text-xs text-text-muted">{formatDateTime(bid.createdAt)}</p>
                      </div>
                    )) : <p className="text-sm text-text-muted">暂无出价记录</p>}
                  </div>
                </div>

                <div className="border border-border-soft bg-[#0f1522] px-3 py-3">
                  <h4 className="text-sm font-medium text-text-main">收藏拍品</h4>
                  <div className="mt-3 grid grid-cols-4 gap-2">
                    {selectedUserDetail?.favorites?.length ? selectedUserDetail.favorites.slice(0, 8).map((favorite: any) => (
                      <div key={favorite.id} className="overflow-hidden border border-border-soft bg-[#121a27]">
                        <img src={favorite.image || fallbackAvatar} alt="" className="h-12 w-full object-cover" />
                      </div>
                    )) : <p className="col-span-4 text-sm text-text-muted">暂无收藏拍品</p>}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-sm text-text-muted">当前没有可展示的真实用户</div>
          )}
        </aside>
      </div>
    </div>
  );
}

export default UserManagePage;
