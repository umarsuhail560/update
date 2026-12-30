import React from 'react';
import { Check, Download, ExternalLink, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../context/PWAContext';
import { useTheme } from '../context/ThemeContext';

interface PWAInstallButtonProps {
  className?: string;
}

export const PWAInstallModal: React.FC = () => {
  const { showInstallModal, setShowInstallModal, isIOS, isInIframe, isInstallable, installApp } =
    usePWAInstall();
  const { t } = useTheme();

  if (!showInstallModal) return null;

  const standaloneUrl = typeof window !== 'undefined' ? window.location.href : '/';

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 dark:bg-slate-950/80 sm:p-4 backdrop-blur-sm">
      <div className="w-full sm:max-w-sm bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl p-5 pb-safe text-slate-900 dark:text-white space-y-4 shadow-2xl">
        <div className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto -mt-1" />
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold font-['Outfit'] flex items-center gap-2 min-w-0">
            <Smartphone className="w-5 h-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
            <span className="truncate">{t.installGuideTitle}</span>
          </h3>
          <button
            type="button"
            aria-label="Close install guide"
            data-back-dismiss onClick={() => setShowInstallModal(false)}
            className="w-11 h-11 sm:w-9 sm:h-9 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center flex-shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isInstallable && (
          <button
            type="button"
            onClick={() => void installApp()}
            className="w-full h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>{t.installApp}</span>
          </button>
        )}

        {isInIframe && (
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/50 space-y-2">
            <p className="text-[11px] font-medium text-amber-800 dark:text-amber-200 leading-relaxed">
              You are viewing inside an embedded preview frame. Open directly in a standalone browser tab to install.
            </p>
            <a
              href={standaloneUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open Standalone Tab</span>
            </a>
          </div>
        )}

        <div className="space-y-2 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <div
            className={`p-3 rounded-xl border ${
              !isIOS
                ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-700/40'
                : 'bg-slate-50 dark:bg-[#0D1320] border-slate-200 dark:border-slate-800'
            }`}
          >
            {t.installGuideAndroid}
          </div>
          <div
            className={`p-3 rounded-xl border ${
              isIOS
                ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-700/40'
                : 'bg-slate-50 dark:bg-[#0D1320] border-slate-200 dark:border-slate-800'
            }`}
          >
            {t.installGuideIOS}
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800">
            {t.installGuideDesktop}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowInstallModal(false)}
          className="w-full min-h-[44px] bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-xs rounded-xl transition-colors"
        >
          {t.gotIt}
        </button>
      </div>
    </div>
  );
};

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ className = '' }) => {
  const { isInstallable, isInstalled, triggerInstallOrGuide } = usePWAInstall();
  const { t } = useTheme();

  if (isInstalled) {
    return (
      <div
        className={`inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-xs font-bold text-emerald-700 dark:text-emerald-400 ${className}`}
      >
        <Check className="w-4 h-4" />
        <span>{t.alreadyInstalled}</span>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void triggerInstallOrGuide()}
      className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition-colors ${className}`}
    >
      <Download className="w-4 h-4" />
      <span>{isInstallable ? t.installApp : t.addToHomeScreen}</span>
    </button>
  );
};
