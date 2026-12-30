import {darkPalette} from '../context/ThemeContext';
import React from 'react';
import {LANGUAGE_META} from '../i18n/translations';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { usePWAInstall } from '../context/PWAContext';
import {
  Scan,
  Sun,
  Moon,
  User as UserIcon,
  Download, RefreshCw, Languages,
} from 'lucide-react';

interface HeaderProps {
  onOpenAuth: () => void;
  onOpenProfile: () => void;
  deferredPrompt: any;
  onInstallPWA: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  onOpenAuth,
  onOpenProfile,
  deferredPrompt,
  onInstallPWA,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { userProfile, isGuest } = useAuth();
  const { theme, toggleTheme, language, setLanguage, t } = useTheme();
  const refreshLabel = {
    English:'Refresh', Spanish:'Actualizar', French:'Actualiser', German:'Aktualisieren',
    Hindi:'रीफ़्रेश करें', Arabic:'تحديث'
  }[language];
  const refresh = () => {
    const editing = document.querySelector('main .camera-frame img, main .scan-light') ||
      Array.from(document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
        'main textarea, main input:not([type=hidden]):not([type=range]):not([type=checkbox]):not([type=radio])'
      )).some(field => field.value && field.value !== field.defaultValue);
    if (editing && !window.confirm({
      English:'Refresh and discard unsaved changes?', Spanish:'¿Actualizar y descartar los cambios sin guardar?',
      French:'Actualiser et perdre les modifications non enregistrées ?', German:'Aktualisieren und ungespeicherte Änderungen verwerfen?',
      Hindi:'रीफ़्रेश करें और बिना सहेजे बदलाव हटाएँ?', Arabic:'هل تريد التحديث وتجاهل التغييرات غير المحفوظة؟'
    }[language])) return;
    window.location.reload();
  };
  const { isInstalled } = usePWAInstall();

  const navItems = [
    { path: '/', label: t.home },
    { path: '/search', label: t.search },
    { path: '/compare', label: t.compare },
    { path: '/history', label: t.history },
    { path: '/settings', label: t.settings },
  ];

  const isNavActive = (path: string) => {
    if (path === '/') return location.pathname === '/';
    if (path === '/history') return location.pathname === '/history' || location.pathname === '/saved';
    return location.pathname.startsWith(path);
  };

  return (
    <header className="sticky top-0 z-40 pt-safe bg-white/95 dark:bg-[#0B111E]/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80 transition-colors">
      <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
        {/* Left: Brand Identity */}
        <button
          type="button"
          aria-label={t.appName}
          onClick={() => navigate('/')}
          className="flex items-center gap-2 sm:gap-2.5 text-left focus:outline-none group flex-shrink-0 min-h-[44px]"
        >
          <div className="w-9 h-9 rounded-xl bg-emerald-600 flex items-center justify-center shadow-sm group-hover:bg-emerald-700 transition-colors">
            <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round">
              <path d="M3 10V7Q3 3 7 3H10 M22 3H25Q29 3 29 7V10 M3 22V25Q3 29 7 29H10 M22 29H25Q29 29 29 25V22"/>
              <path fill="#dcf7a1" stroke="none" d="M9 20Q6 10 23 8Q25 25 12 22L20 12Z"/>
              <path d="M9 24L16 16"/>
            </svg>
          </div>
          <span className="text-[15px] sm:text-lg font-extrabold font-['Outfit'] tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            {t.appName}
          </span>
        </button>

        {/* Center: Clean Editorial Desktop Navigation */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-1 lg:gap-2">
          {navItems.map((item) => {
            const active = isNavActive(item.path);
            return (
              <button
                key={item.path}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => navigate(item.path)}
                className={`relative px-3 py-2 rounded-xl text-[13px] font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-50/90 dark:bg-emerald-500/10'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100/80 dark:hover:bg-slate-800/60'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Right: Primary Action + Compact Touch Utility Cluster */}
        <div className="header-tools flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={() => navigate('/scan')}
            className="hidden md:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors"
          >
            <Scan className="w-3.5 h-3.5" />
            <span>{t.scanAI}</span>
          </button>

          {!isInstalled && (
            <button
              type="button"
              onClick={onInstallPWA}
              className="inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] sm:min-h-[40px] px-2.5 sm:px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors"
              title={deferredPrompt ? t.installApp : t.addToHomeScreen}
              aria-label={deferredPrompt ? t.installApp : t.install}
            >
              <Download className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span className="hidden sm:inline">{deferredPrompt ? t.installApp : t.install}</span>
            </button>
          )}

          <button type="button" className="header-shortcut" title={refreshLabel}
            aria-label={refreshLabel} onClick={refresh}>
            <RefreshCw size={18} aria-hidden="true" />
          </button>
          <label className="header-shortcut" title={t.languageLabel}>
            <Languages size={19} aria-hidden="true" />
            <select aria-label={t.languageLabel} value={language}
              onChange={event=>setLanguage(event.target.value)}>
              {Object.entries(LANGUAGE_META).map(([name,meta])=>(
                <option key={name} value={name} lang={meta.code} dir={meta.dir}>{meta.nativeName}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={toggleTheme}
            className="w-11 h-11 sm:w-10 sm:h-10 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 flex items-center justify-center transition-colors"
            title={t.toggleTheme}
            aria-label={t.toggleTheme}
          >
            {darkPalette(theme) ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-slate-700" />
            )}
          </button>

          {userProfile && !isGuest ? (
            <button
              type="button"
              onClick={onOpenProfile}
              className="w-11 h-11 sm:w-10 sm:h-10 rounded-full bg-emerald-600 text-white border border-slate-200 dark:border-slate-700 flex items-center justify-center overflow-hidden hover:ring-2 hover:ring-emerald-500 transition-all"
              title={userProfile.displayName || t.profile}
              aria-label={t.profile}
            >
              {userProfile.photoURL ? (
                <img
                  src={userProfile.photoURL}
                  alt={userProfile.displayName || 'User'}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="font-bold text-sm">
                  {(userProfile.displayName || 'U').charAt(0).toUpperCase()}
                </span>
              )}
            </button>
          ) : (
            <button
              type="button"
              aria-label={t.signIn} title={t.signIn}
              onClick={onOpenAuth}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold transition-colors"
            >
              <UserIcon className="w-3.5 h-3.5" />
              <span>{t.signIn}</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
