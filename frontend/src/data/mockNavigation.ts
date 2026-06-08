import {
  BarChart3,
  Bell,
  CircleHelp,
  CircleUserRound,
  Home,
  LayoutDashboard,
  Package,
  PlayCircle,
  Radio,
  Settings,
  ShoppingBag,
  Users,
  WalletCards,
} from 'lucide-react';
import type { NavItem } from '@/types/common';

export const userNavItems: NavItem[] = [
  { label: '首页', path: '/', icon: Home },
  { label: '拍品', path: '/lots', icon: Package },
  { label: '开拍', path: '/upcoming', icon: Radio },
  { label: '消息', path: '/notifications', icon: Bell },
  { label: '我的', path: '/me', icon: CircleUserRound },
  { label: '帮助', path: '/help', icon: CircleHelp },
];

export const merchantNavItems: NavItem[] = [
  { label: '首页', path: '/merchant', icon: LayoutDashboard },
  { label: '直播管理', path: '/merchant/live', icon: PlayCircle },
  { label: '拍品管理', path: '/merchant/lots', icon: Package },
  { label: '订单管理', path: '/merchant/orders', icon: ShoppingBag },
  { label: '用户管理', path: '/merchant/users', icon: Users },
  { label: '数据中心', path: '/merchant/data', icon: BarChart3 },
  { label: '财务中心', path: '/merchant/finance', icon: WalletCards },
  { label: '设置中心', path: '/merchant/settings', icon: Settings },
  { label: '帮助中心', path: '/merchant/help', icon: CircleHelp },
];
