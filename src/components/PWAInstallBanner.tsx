import React, { useEffect, useState } from 'react';
import { Download, X, Smartphone } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { usePWAInstall } from '../context/PWAContext';

export const PWAInstallBanner: React.FC = () => {
  const { t } = useTheme();
  const { isInstallable, isInstalled, triggerInstallOrGuide } = usePWAInstall();
  const [showBanner, setShowBanner] = useState<boolean>(false);

  useEffect(() => {
    const dismissed = localStorage.getItem('nutriscan_pwa_dismissed');
    if (isInstallable && !isInstalled && !dismissed) {
      const timer = setTimeout(() => setShowBanner(true), 2500);
      return () => clearTimeout(timer);
    }
    setShowBanner(false);
  }, [isInstallable, isInstalled]);

  const handleInstallClick = async () => {
    await triggerInstallOrGuide();
  };

  const handleDismiss = () => {
    setShowBanner(false);
    localStorage.setItem('nutriscan_pwa_dismissed', 'true');
  };

  if (!showBanner || !isInstallable || isInstalled) return null;

  return (
    <div className="fixed bottom-20 md:bottom-6 left-4 right-4 z-30 max-w-md md:ml-auto md:mr-6 mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 shadow-xl flex items-center justify-between gap-3 text-slate-900 dark:text-white">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-9 h-9 rounded-xl bg-emerald-600/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center flex-shrink-0">
          <Smartphone className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <h4 className="text-xs font-bold truncate">{t.pwaInstallTitle}</h4>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{t.pwaInstallDesc}</p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 flex-shrink-0">
        <button
          type="button"
          onClick={handleInstallClick}
          className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl transition-colors flex items-center gap-1"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{t.install}</span>
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss install prompt"
          className="p-2 text-slate-400 hover:text-slate-800 dark:hover:text-white rounded-lg"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
