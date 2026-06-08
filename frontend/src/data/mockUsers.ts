import type { UserProfile } from '@/types/user';

export const mockUsers: UserProfile[] = [
  {
    id: 'user_001',
    nickname: '【用户昵称占位】A',
    avatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=120&q=80',
    level: '【等级占位】VIP',
    phone: '【手机号占位】',
    bidCount: '【数据占位】28',
    status: 'active',
  },
  {
    id: 'user_002',
    nickname: '【用户昵称占位】B',
    avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=120&q=80',
    level: '【等级占位】普通',
    phone: '【手机号占位】',
    bidCount: '【数据占位】9',
    status: 'active',
  },
  {
    id: 'user_003',
    nickname: '【用户昵称占位】C',
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=120&q=80',
    level: '【等级占位】黑金',
    phone: '【手机号占位】',
    bidCount: '【数据占位】56',
    status: 'muted',
  },
];
