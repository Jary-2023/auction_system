import { beforeEach, describe, expect, it } from 'vitest';
import { useUserAccountStore } from '@/stores/useUserAccountStore';

describe('useUserAccountStore', () => {
  beforeEach(() => {
    useUserAccountStore.getState().reset();
  });

  it('sets profile and orders', () => {
    useUserAccountStore.getState().setProfile({
      id: 1,
      username: 'u',
      displayName: 'U',
      avatarUrl: '',
      phone: '',
      role: 'user',
      accountStatus: 'active',
      bidDepositBalance: 0,
      sellerDepositPaid: false,
      sellerDepositAmount: 0,
      sellerApplicationStatus: 'NONE',
    });
    useUserAccountStore.getState().setOrders([{ id: 'o1', orderNo: 'NO1', lotTitle: '拍品', buyer: '买家', amount: '100', status: 'bidding', createdAt: '' }]);

    expect(useUserAccountStore.getState().profile?.username).toBe('u');
    expect(useUserAccountStore.getState().orders).toHaveLength(1);
  });

  it('stores notifications and marks read', () => {
    useUserAccountStore.getState().setNotifications([
      { id: 'n1', title: '通知', content: '内容', type: 'system', isRead: false, createdAt: '2026-05-29T00:00:00.000Z' },
    ]);

    useUserAccountStore.getState().markNotificationRead('n1');

    expect(useUserAccountStore.getState().notifications[0]?.isRead).toBe(true);
  });
});
