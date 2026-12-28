import model from './labelWeights.json';
import type { FoodCategory } from '../types';

export function labelCategory(text: string): FoodCategory | null {
  const scores = model.categories.map(()=>0);
  const raw = text.toLowerCase().match(/[\p{L}]{3,25}/gu) || [];
  const words = new Set([...raw,...raw.slice(1).map((w,i)=>raw[i]+' '+w)]);
  for (const word of words) {
    const weights = (model.weights as Record<string,number[]>)[word];
    if (!Array.isArray(weights)) continue;
    weights.forEach((value,i)=>{scores[i]+=value});
  }
  const total=scores.reduce((a,b)=>a+b,0);
  const best=Math.max(...scores);
  if (best<250 || best<total*0.55) return null;
  return model.categories[scores.indexOf(best)] as FoodCategory;
}
