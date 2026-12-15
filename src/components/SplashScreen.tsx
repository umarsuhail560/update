import React, { useEffect } from 'react';
import { Scan, Leaf } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

interface SplashScreenProps {
  onFinish: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ onFinish }) => {
  const { t } = useTheme();

  useEffect(() => {
    const timer = setTimeout(() => {
      onFinish();
    }, 600);
    return () => clearTimeout(timer);
  }, [onFinish]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#F7F8FA] dark:bg-[#090D16] text-slate-900 dark:text-white px-4 transition-colors">
      <div className="w-20 h-20 rounded-2xl bg-emerald-600 flex items-center justify-center shadow-lg shadow-emerald-600/20 mb-5 relative">
        <Scan className="w-10 h-10 text-white" />
        <Leaf className="w-5 h-5 text-emerald-200 absolute -top-1.5 -right-1.5" />
      </div>

      <h1 className="text-2xl font-extrabold tracking-tight font-['Outfit'] text-slate-900 dark:text-white">
        {t.appName} <span className="text-emerald-600 dark:text-emerald-400">AI</span>
      </h1>
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-1.5 text-center max-w-xs">
        {t.splashTagline}
      </p>
    </div>
  );
};
