import { ChevronsLeft } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { merchantNavItems } from '@/data/mockNavigation';

export function Sidebar() {
  return (
    <aside className="fixed inset-y-0 left-0 z-40 flex w-[216px] flex-col overflow-hidden border-r border-white/[0.06] bg-[linear-gradient(180deg,#09101b_0%,#0a1020_100%)] shadow-[24px_0_48px_rgba(0,0,0,0.28)]">
      <div className="flex h-[76px] items-center gap-3 border-b border-white/[0.06] px-6">
        <div className="grid h-12 w-12 place-items-center rounded-[16px] bg-[radial-gradient(circle_at_30%_30%,#ff4d79_0%,#ff2d55_45%,#8b2fff_100%)] text-lg font-bold text-white shadow-[0_14px_28px_rgba(255,45,85,0.3)]">
          ♢
        </div>
        <div className="min-w-0">
          <p className="truncate text-[14px] font-bold tracking-[0.01em] text-primary">【平台名称】</p>
          <p className="mt-1 truncate text-[13px] font-medium text-text-main">直播拍卖｜商家后台</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1.5 px-4 py-6">
        {merchantNavItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/merchant'}
              className={({ isActive }) =>
                `group relative flex h-12 items-center gap-3 rounded-[14px] px-4 text-[15px] font-medium transition ${
                  isActive
                    ? 'bg-[linear-gradient(90deg,rgba(255,45,85,0.28),rgba(255,45,85,0.08))] text-white shadow-[inset_0_0_0_1px_rgba(255,45,85,0.18)]'
                    : 'text-text-sub hover:bg-white/[0.04] hover:text-text-main'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive ? <span className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-primary" /> : null}
                  {Icon ? <Icon className={`h-[18px] w-[18px] ${isActive ? 'text-primary' : 'text-text-muted group-hover:text-text-main'}`} /> : null}
                  <span>{item.label}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-white/[0.06] px-4 py-4">
        <button
          className="flex h-11 w-full items-center justify-center gap-2 rounded-[14px] border border-white/[0.08] bg-[#101826] text-sm text-text-sub transition hover:border-primary/30 hover:text-text-main"
          type="button"
        >
          <ChevronsLeft className="h-4 w-4" />
          收起菜单
        </button>
      </div>
    </aside>
  );
}
