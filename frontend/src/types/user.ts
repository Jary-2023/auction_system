export interface UserProfile {
  id: string;
  nickname: string;
  avatar: string;
  level: string;
  phone: string;
  bidCount: string;
  status: 'active' | 'muted' | 'disabled';
}
