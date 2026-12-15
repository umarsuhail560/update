import React from 'react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import { useTheme } from '../context/ThemeContext';

interface NutritionPieChartProps {
  protein: string;
  fat: string;
  carbs: string;
  sugar: string;
}

export const NutritionPieChart: React.FC<NutritionPieChartProps> = ({
  protein,
  fat,
  carbs,
  sugar,
}) => {
  const { theme, t } = useTheme();
  const isDark = theme === 'dark';

  const parseNum = (val: string) => {
    const matched = val ? val.match(/[\d.]+/) : null;
    return matched ? parseFloat(matched[0]) : 0;
  };

  const p = parseNum(protein);
  const f = parseNum(fat);
  const c = parseNum(carbs);
  const s = parseNum(sugar);

  const data = [
    { name: t.carbohydrates, value: c, color: '#3B82F6' },
    { name: t.protein, value: p, color: '#059669' },
    { name: t.fat, value: f, color: '#D97706' },
    { name: t.sugar, value: s, color: '#E11D48' },
  ].filter((d) => d.value > 0);

  if (data.length === 0) {
    return <div className="text-xs text-slate-500 text-center py-6">{t.noMacroData}</div>;
  }

  return (
    <div className="w-full flex flex-col items-center">
      <div className="w-full h-44">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              cx="50%"
              cy="50%"
              innerRadius={44}
              outerRadius={66}
              paddingAngle={3}
              dataKey="value"
            >
              {data.map((entry, index) => (
                <Cell
                  key={`cell-${index}`}
                  fill={entry.color}
                  stroke={isDark ? '#111827' : '#FFFFFF'}
                  strokeWidth={2}
                />
              ))}
            </Pie>
            <Tooltip
              contentStyle={{
                backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                borderColor: isDark ? '#1E293B' : '#E2E8F0',
                borderRadius: '10px',
                color: isDark ? '#F8FAFC' : '#0F172A',
                fontSize: '12px',
              }}
              formatter={(value: number) => [`${value}g`, t.amount]}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs w-full mt-1">
        {data.map((item) => (
          <div
            key={item.name}
            className="flex items-center gap-2 bg-slate-50 dark:bg-[#0D1320] px-2.5 py-2 rounded-xl"
          >
            <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: item.color }} />
            <span className="text-slate-600 dark:text-slate-300 font-medium truncate">{item.name}</span>
            <span className="text-slate-900 dark:text-white font-bold ml-auto tabular-nums">{item.value}g</span>
          </div>
        ))}
      </div>
    </div>
  );
};
