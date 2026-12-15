import React, { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

export const OfflineIndicator: React.FC = () => {
  const { t } = useTheme();
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-800/60 px-4 py-1.5 text-center"
    >
      <div className="max-w-7xl mx-auto flex items-center justify-center gap-2 text-xs font-medium text-amber-800 dark:text-amber-200">
        <WifiOff className="w-3.5 h-3.5 flex-shrink-0 text-amber-600 dark:text-amber-400" />
        <span>{t.offlineModeBanner}</span>
      </div>
    </div>
  );
};
