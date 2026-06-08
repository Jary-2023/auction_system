import { create } from 'zustand';
import type { AccountProfile } from '@/types/auth';
import type { AppNotification } from '@/types/notification';
import type { Order } from '@/types/order';

interface UserAccountState {
  profile: AccountProfile | null;
  orders: Order[];
  currentOrder: Order | null;
  notifications: AppNotification[];
  setProfile: (profile: AccountProfile | null) => void;
  setOrders: (orders: Order[]) => void;
  setCurrentOrder: (order: Order | null) => void;
  setNotifications: (notifications: AppNotification[]) => void;
  markNotificationRead: (notificationId: string) => void;
  patchCurrentOrder: (updater: (order: Order) => Order) => void;
  reset: () => void;
}

const initialState = {
  profile: null,
  orders: [],
  currentOrder: null,
  notifications: [],
};

export const useUserAccountStore = create<UserAccountState>((set) => ({
  ...initialState,
  setProfile: (profile) => set({ profile }),
  setOrders: (orders) => set({ orders }),
  setCurrentOrder: (currentOrder) => set({ currentOrder }),
  setNotifications: (notifications) => set({ notifications }),
  markNotificationRead: (notificationId) => set((state) => ({
    notifications: state.notifications.map((item) => (item.id === notificationId ? { ...item, isRead: true } : item)),
  })),
  patchCurrentOrder: (updater) => set((state) => ({
    currentOrder: state.currentOrder ? updater(state.currentOrder) : null,
  })),
  reset: () => set(initialState),
}));
