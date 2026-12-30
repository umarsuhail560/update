import type React from 'react';
import {useState} from 'react';
import {ChartNoAxesColumn,ChartPie} from 'lucide-react';
import {useTheme} from '../context/ThemeContext';
import {parseNutrientGrams} from '../utils/nutritionUtils';

type Props={protein:string; fat:string; carbs:string; sugar:string};

export function NutritionPieChart({protein,fat,carbs,sugar}:Props) {
  const {t}=useTheme();
  const [bars,setBars]=useState(false);
  const [selection,select]=useState<number|null>(null);
  const values=[carbs,protein,fat];
  const labels=[t.carbohydrates,t.protein,t.fat];
  const colors=['#739cff','#49dbba','#ffc266'];
  const grams=values.map(value=>/^\s*\d+([.,]\d+)?\s*(mg|g)?\s*$/i.test(value||'') ? parseNutrientGrams(value) : null);
  const total=grams.reduce<number>((a,b)=>a+(b??0),0);
  const complete=grams.every(g=>g!==null) && total>0;
  const showBars=bars || !complete;
  const peak=Math.max(...grams.map(g=>g??0),0.001);
  const shares=grams.map(g=>total ? 100*(g??0)/total : 0);
  const selected=selection ?? shares.indexOf(Math.max(...shares));
  return <section className="macro-studio">
    <div className="macro-head">
      <h3>{t.macronutrientBreakdown}</h3>
      <div>
        <button aria-label="Ring chart" disabled={!complete} aria-pressed={!showBars} onClick={()=>setBars(false)}><ChartPie size={19}/></button>
        <button aria-label="Bar chart" aria-pressed={showBars} onClick={()=>setBars(true)}><ChartNoAxesColumn size={19}/></button>
      </div>
    </div>
    {!showBars && <div className="macro-orbit">
      <svg viewBox="0 0 180 180" aria-hidden="true">
        {shares.map((share,i)=>share>0 && <circle key={i} cx="90" cy="90" r="74" fill="none" pathLength="100"
          stroke={colors[i]} strokeWidth={selected===i?20:12} opacity={selected===i?1:.75}
          strokeDasharray={share+' '+(100-share)} strokeDashoffset={-shares.slice(0,i).reduce((a,b)=>a+b,0)}
          onClick={()=>select(i)}/>)}
      </svg>
      <div aria-live="polite"><strong>{Number(shares[selected].toFixed(1))}%</strong><span>{labels[selected]}</span><b>{values[selected]}</b></div>
    </div>}
    <p>{showBars?'Amounts by weight':'Share of total macro weight'}</p>
    {values.map((raw,i)=><button key={i} className="macro-row" aria-pressed={selected===i}
      onClick={()=>select(i)} style={{'--segment':colors[i]} as React.CSSProperties}>
      <i/>{labels[i]}<strong>{raw || '—'}</strong>
      {complete && <span>{Number(shares[i].toFixed(1))}%</span>}
      {showBars && grams[i]!==null && <b><i style={{width:100*(grams[i]??0)/peak+'%'}}/></b>}
    </button>)}
    {!complete && <p>Percentages need all three amounts and a nonzero total.</p>}
    <footer>{t.sugar} · {sugar || '—'}<br/>Sugar is included in carbohydrates.</footer>
  </section>;
}
