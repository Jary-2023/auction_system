import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, ReceiptText, Store } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { AppButton } from '@/components/common/AppButton';
import { EmptyState } from '@/components/common/EmptyState';
import { SectionHeader } from '@/components/common/SectionHeader';
import { notificationService } from '@/services/notificationService';
import { useUserAccountStore } from '@/stores/useUserAccountStore';
import type { AppNotification } from '@/types/notification';

interface NotificationGroup {
  id: string;
  title: string;
  subtitle: string;
  createdAt: string;
  unreadCount: number;
  items: AppNotification[];
  icon: 'order' | 'merchant';
}

function formatTime(value: string) {
  return new Date(value).toLocaleString('zh-CN');
}

function isOrderNotification(item: AppNotification) {
  const source = `${item.title} ${item.content} ${item.type}`.toLowerCase();
  return ['订单', '支付', '物流', '售后', 'order', 'payment', 'shipping', 'refund'].some((keyword) =>
    source.includes(keyword.toLowerCase()),
  );
}

function getMerchantName(item: AppNotification) {
  const source = `${item.title} ${item.content}`;
  const match = source.match(/([^，。:：\s]{2,20})(店铺|商家|专场|直播间)/);
  if (match?.[1]) {
    return match[1];
  }
  return item.title || '商家消息';
}

function buildNotificationGroups(notifications: AppNotification[]) {
  const orderItems = notifications.filter(isOrderNotification);
  const merchantItems = notifications.filter((item) => !isOrderNotification(item));
  const groups: NotificationGroup[] = [];

  if (orderItems.length) {
    const latest = [...orderItems].sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())[0];
    groups.push({
      id: 'orders',
      title: '订单消息',
      subtitle: `共 ${orderItems.length} 条订单相关通知`,
      createdAt: latest.createdAt,
      unreadCount: orderItems.filter((item) => !item.isRead).length,
      items: orderItems,
      icon: 'order',
    });
  }

  const merchantMap = new Map<string, AppNotification[]>();
  merchantItems.forEach((item) => {
    const merchantName = getMerchantName(item);
    const existing = merchantMap.get(merchantName) || [];
    existing.push(item);
    merchantMap.set(merchantName, existing);
  });

  merchantMap.forEach((items, merchantName) => {
    const latest = [...items].sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())[0];
    groups.push({
      id: `merchant-${merchantName}`,
      title: merchantName,
      subtitle: latest.title,
      createdAt: latest.createdAt,
      unreadCount: items.filter((item) => !item.isRead).length,
      items,
      icon: 'merchant',
    });
  });

  return groups.sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime());
}

export function NotificationsPage() {
  const navigate = useNavigate();
  const notifications = useUserAccountStore((state) => state.notifications);
  const setNotifications = useUserAccountStore((state) => state.setNotifications);
  const markNotificationRead = useUserAccountStore((state) => state.markNotificationRead);
  const [openedGroupId, setOpenedGroupId] = useState('');

  useEffect(() => {
    void notificationService.listNotifications().then((result) => setNotifications(result.data));
  }, [setNotifications]);

  const groups = useMemo(() => buildNotificationGroups(notifications), [notifications]);

  async function handleRead(items: AppNotification[]) {
    const unreadItems = items.filter((item) => !item.isRead);
    await Promise.all(unreadItems.map((item) => notificationService.markRead(item.id)));
    unreadItems.forEach((item) => markNotificationRead(item.id));
  }

  async function handleOpenGroup(group: NotificationGroup) {
    if (group.unreadCount) {
      await handleRead(group.items);
    }

    if (group.icon === 'order') {
      navigate('/orders');
      return;
    }

    setOpenedGroupId((current) => (current === group.id ? '' : group.id));
  }

  return (
    <div className="space-y-4">
      <SectionHeader eyebrow="Notifications" title="消息中心" description="订单消息统一归类，其它消息按商家聚合显示。" />
      {groups.length ? (
        <div className="divide-y divide-border-soft border border-border-soft bg-bg-main">
          {groups.map((group) => {
            const clickable = group.icon === 'order';
            const Wrapper = clickable ? 'button' : 'div';
            const isOpened = openedGroupId === group.id;

            return (
              <Wrapper
                key={group.id}
                {...(clickable
                  ? {
                      type: 'button' as const,
                      onClick: () => void handleOpenGroup(group),
                    }
                  : {})}
                className={`w-full text-left ${group.unreadCount ? 'bg-bg-card-soft/30' : 'bg-transparent'} ${
                  clickable ? 'transition hover:bg-bg-card-soft/40' : ''
                }`}
              >
                <div className="flex items-center gap-3 px-4 py-3">
                  <div className="grid h-9 w-9 shrink-0 place-items-center border border-border-soft text-white">
                    {group.icon === 'order' ? <ReceiptText className="h-4 w-4" /> : <Store className="h-4 w-4" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-3">
                      <p className="truncate text-sm font-semibold text-text-main">{group.title}</p>
                      <div className="flex items-center gap-2 text-[11px] text-text-muted">
                        <span>{formatTime(group.createdAt)}</span>
                        {group.unreadCount ? (
                          <>
                            <span className="grid min-w-5 place-items-center bg-white px-1.5 py-0.5 text-[10px] font-semibold text-black">
                              {group.unreadCount}
                            </span>
                            <span className="h-2 w-2 shrink-0 bg-primary" />
                          </>
                        ) : null}
                        <ChevronRight className={`h-4 w-4 text-text-muted transition ${isOpened ? 'rotate-90' : ''}`} />
                      </div>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-3">
                      <p className="truncate text-sm text-text-sub">{group.subtitle}</p>
                      {!clickable && group.unreadCount ? (
                        <AppButton variant="secondary" className="h-9 rounded-none px-4" onClick={() => void handleRead(group.items)}>
                          标记已读
                        </AppButton>
                      ) : null}
                    </div>
                    {isOpened ? <div className="mt-3 space-y-2 border-t border-border-soft pt-3">
                      {group.items.map((item) => (
                        <div key={item.id} className={item.isRead ? 'opacity-70' : ''}>
                          <div className="flex items-center justify-between gap-3">
                            <p className="text-sm font-medium text-text-main">{item.title}</p>
                            <span className="shrink-0 text-[11px] text-text-muted">{formatTime(item.createdAt)}</span>
                          </div>
                          <p className="mt-1 text-sm text-text-sub">{item.content}</p>
                        </div>
                      ))}
                    </div> : null}
                  </div>
                </div>
              </Wrapper>
            );
          })}
        </div>
      ) : (
        <EmptyState title="暂无消息" description="订单、拍卖和商家通知会显示在这里。" />
      )}
    </div>
  );
}
