import { FormEvent, useEffect, useState } from 'react';
import { Bell, CircleUserRound, Home, Package, Radio, Search } from 'lucide-react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AppInput } from '@/components/common/AppInput';

const SEARCH_HISTORY_KEY = 'auction-search-history';
const MAX_HISTORY = 10;

const mobilePrimaryNav = [
  { label: '首页', path: '/', icon: Home },
  { label: '拍品', path: '/lots', icon: Package },
  { label: '开拍', path: '/upcoming', icon: Radio },
  { label: '消息', path: '/notifications', icon: Bell },
  { label: '我的', path: '/me', icon: CircleUserRound },
];

export function HeaderNav() {
  const navigate = useNavigate();
  const location = useLocation();
  const isSearchPage = location.pathname === '/search';
  const [keyword, setKeyword] = useState('');

  useEffect(() => {
    if (!isSearchPage) {
      setKeyword('');
    }
  }, [isSearchPage]);

  function submitSearch(nextKeyword: string) {
    const normalized = nextKeyword.trim();
    if (!normalized) {
      navigate('/lots');
      return;
    }

    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(SEARCH_HISTORY_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        const history = Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string' && item.trim()) : [];
        const nextHistory = [normalized, ...history.filter((item) => item !== normalized)].slice(0, MAX_HISTORY);
        window.localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(nextHistory));
      } catch {
        // Ignore local history persistence failures and keep the search flow working.
      }
    }

    navigate(`/lots?keyword=${encodeURIComponent(normalized)}`);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submitSearch(keyword);
  }

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-border-soft bg-bg-main/96 backdrop-blur-xl">
        <div className="mx-auto max-w-screen-md px-4 pb-3 pt-3">
          <form className="flex items-center gap-3" onSubmit={handleSubmit}>
            <AppInput
              prefix={<Search className="h-4 w-4" />}
              placeholder="搜索拍品、专场、店铺"
              className="h-11 flex-1 rounded-full border-border-soft bg-transparent"
              value={keyword}
              readOnly={!isSearchPage}
              aria-label="搜索"
              onChange={(event) => setKeyword(event.target.value)}
              onClick={() => {
                if (!isSearchPage) navigate('/search');
              }}
              onFocus={() => {
                if (!isSearchPage) navigate('/search');
              }}
            />
            <button
              type={isSearchPage ? 'submit' : 'button'}
              onClick={() => {
                if (!isSearchPage) navigate('/notifications');
              }}
              className="shrink-0 border-l border-border-soft pl-3 text-sm text-text-main"
            >
              {isSearchPage ? '搜索' : '消息'}
            </button>
          </form>
        </div>
      </header>

      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-border-soft bg-bg-main/96 px-2 pb-[calc(env(safe-area-inset-bottom,0px)+8px)] pt-2 backdrop-blur-xl">
        <div className="mx-auto grid max-w-screen-md grid-cols-5 gap-1">
          {mobilePrimaryNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                className={({ isActive }) =>
                  `flex flex-col items-center gap-1 rounded-2xl px-2 py-2 text-[11px] transition ${
                    isActive ? 'bg-primary/12 text-primary' : 'text-text-muted'
                  }`
                }
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>
    </>
  );
}
