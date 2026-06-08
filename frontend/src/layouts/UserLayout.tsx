import { Outlet } from 'react-router-dom';
import { HeaderNav } from '@/components/user/HeaderNav';

export function UserLayout() {
  return (
    <div className="min-h-screen bg-transparent">
      <HeaderNav />
      <main className="page-container safe-bottom">
        <Outlet />
      </main>
    </div>
  );
}
