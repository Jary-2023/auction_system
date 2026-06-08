import { Outlet } from 'react-router-dom';
import { Sidebar } from '@/components/merchant/Sidebar';
import { TopBar } from '@/components/merchant/TopBar';

export function MerchantLayout() {
  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top,#11192b_0%,#0b1019_36%,#080b12_100%)] text-text-main">
      <Sidebar />
      <TopBar />
      <main className="ml-[216px] min-h-screen px-4 pb-4 pt-[76px]">
        <div className="min-h-[calc(100vh-88px)] rounded-[22px] border border-white/[0.04] bg-[linear-gradient(180deg,rgba(11,16,25,0.58),rgba(11,16,25,0.22))] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.02)] xl:p-4">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
