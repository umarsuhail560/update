import React from 'react';
import { GradeType, RiskLevelType } from '../types';
import { useTheme } from '../context/ThemeContext';
import { translateRiskLevel } from '../i18n/translations';

interface HealthScoreGaugeProps {
  score: number;
  grade: GradeType;
  riskLevel: RiskLevelType;
  size?: number;
}

export const HealthScoreGauge: React.FC<HealthScoreGaugeProps> = ({
  score,
  grade,
  riskLevel,
  size = 176,
}) => {
  const { t } = useTheme();
  const strokeWidth = 12;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clampedScore = Math.max(0, Math.min(100, score));
  const strokeDashoffset = circumference - (clampedScore / 100) * circumference;

  const getColorConfig = (val: number) => {
    if (val >= 75) {
      return {
        stroke: '#059669',
        tone: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30',
      };
    }
    if (val >= 55) {
      return {
        stroke: '#65A30D',
        tone: 'bg-lime-50 text-lime-700 border-lime-200 dark:bg-lime-500/15 dark:text-lime-400 dark:border-lime-500/30',
      };
    }
    if (val >= 40) {
      return {
        stroke: '#D97706',
        tone: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-400 dark:border-amber-500/30',
      };
    }
    return {
      stroke: '#E11D48',
      tone: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-400 dark:border-rose-500/30',
    };
  };

  const config = getColorConfig(clampedScore);

  return (
    <div className="flex flex-col items-center justify-center">
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke="currentColor"
            strokeWidth={strokeWidth}
            className="text-slate-100 dark:text-slate-800"
            fill="transparent"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={config.stroke}
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            fill="transparent"
            className="transition-all duration-700 ease-out"
          />
        </svg>

        <div className="absolute flex flex-col items-center justify-center text-center">
          <span className="text-4xl font-extrabold font-['Outfit'] tabular-nums text-slate-900 dark:text-white tracking-tight leading-none">
            {score}
          </span>
          <span className="text-[11px] uppercase font-semibold text-slate-500 dark:text-slate-400 tracking-wider mt-1">
            {t.outOf100}
          </span>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-2">
        <span className="px-3 py-1 rounded-lg font-bold text-xs bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700">
          {t.grade} {grade}
        </span>
        <span className={`px-3 py-1 rounded-lg text-xs font-bold border ${config.tone}`}>
          {translateRiskLevel(riskLevel, t)}
        </span>
      </div>
    </div>
  );
};
