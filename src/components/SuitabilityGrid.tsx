import React from 'react';
import { PopulationSuitability } from '../types';
import { useTheme } from '../context/ThemeContext';
import { Baby, Activity, Heart, User, Dumbbell, CheckCircle2, AlertCircle } from 'lucide-react';

interface SuitabilityGridProps {
  suitability: PopulationSuitability;
}

export const SuitabilityGrid: React.FC<SuitabilityGridProps> = ({ suitability }) => {
  const { t } = useTheme();

  const groups = [
    {
      key: 'children',
      title: t.children,
      icon: Baby,
      safe: suitability?.forChildren ?? true,
      notes: suitability?.childrenNotes || '',
    },
    {
      key: 'diabetics',
      title: t.diabetics,
      icon: Activity,
      safe: suitability?.forDiabetics ?? false,
      notes: suitability?.diabeticNotes || '',
    },
    {
      key: 'pregnant',
      title: t.pregnantWomen,
      icon: Heart,
      safe: suitability?.forPregnant ?? true,
      notes: suitability?.pregnantNotes || '',
    },
    {
      key: 'elderly',
      title: t.elderlyPeople,
      icon: User,
      safe: suitability?.forElderly ?? true,
      notes: suitability?.elderlyNotes || '',
    },
    {
      key: 'gym',
      title: t.gymAthletes,
      icon: Dumbbell,
      safe: suitability?.forGym ?? true,
      notes: suitability?.gymNotes || '',
    },
  ];

  return (
    <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
      <h3 className="text-sm font-bold text-slate-900 dark:text-white font-['Outfit']">
        {t.populationSuitability}
      </h3>

      <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
        {groups.map((group) => {
          const Icon = group.icon;
          return (
            <div key={group.key} className="py-3 first:pt-1 last:pb-1 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center ${
                      group.safe
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                        : 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-400'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-bold text-slate-900 dark:text-white">{group.title}</span>
                </div>

                {group.safe ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{t.safe}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 dark:text-rose-400">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>{t.caution}</span>
                  </span>
                )}
              </div>

              {group.notes && (
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed pl-9">
                  {group.notes}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
