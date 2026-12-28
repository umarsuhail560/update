import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Home, Scan, Search, History, Settings } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

export const BottomNav: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTheme();

  const navItems = [
    { path: '/', label: t.home, icon: Home },
    { path: '/search', label: t.search, icon: Search },
    { path: '/scan', label: t.scanAI, icon: Scan, isPrimary: true },
    { path: '/history', label: t.history, icon: History },
    { path: '/settings', label: t.settings, icon: Settings },
  ];

  const isPathActive = (path: string) => {
    if (path === '/') return location.pathname === '/';
    if (path === '/history') return location.pathname === '/history' || location.pathname === '/saved';
    return location.pathname.startsWith(path);
  };

  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#0B111E]/95 backdrop-blur-lg border-t border-slate-200/80 dark:border-slate-800/80 px-2 pt-1.5 pb-safe transition-colors"
    >
      <div className="max-w-md mx-auto grid grid-cols-5 items-center gap-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = isPathActive(item.path);

          if (item.isPrimary) {
            return (
              <button
                key={item.path}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => isActive && location.pathname === item.path ? window.scrollTo({top:0,behavior:"smooth"}) : navigate(item.path)}
                aria-label={item.label}
                className="scan-tab flex flex-col items-center justify-center min-h-[50px] py-1 focus:outline-none group"
              >
                <div
                  className={`w-12 h-9 rounded-xl flex items-center justify-center transition-all shadow-sm ${
                    isActive
                      ? 'bg-emerald-700 text-white scale-105'
                      : 'bg-emerald-600 text-white group-active:scale-95'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 mt-1 leading-none">
                  {item.label}
                </span>
              </button>
            );
          }

          return (
            <button
              key={item.path}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => isActive && location.pathname === item.path ? window.scrollTo({top:0,behavior:"smooth"}) : navigate(item.path)}
              className={`relative flex flex-col items-center justify-center min-h-[50px] py-1 px-1 rounded-xl transition-colors ${
                isActive
                  ? 'text-emerald-700 dark:text-emerald-400 font-bold bg-emerald-50/60 dark:bg-emerald-500/10'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 font-medium'
              }`}
            >
              <Icon className="w-5 h-5" strokeWidth={isActive ? 2.4 : 1.9} />
              <span className="text-[10px] mt-1 leading-none truncate max-w-full">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
