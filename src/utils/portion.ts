// Scale only single, explicit amounts. Preserve bounds and never turn missing data into zero.
export function portionAmount(label:string|undefined, factor:number):string|null {
  const match=label?.trim().match(/^([<>≤≥]?)\s*(\d+(?:[.,]\d+)?)\s*(kcal|kj|mg|g|kg|ml|l)$/i);
  if(!match || !Number.isFinite(factor) || factor<=0) return null;
  const amount=Number(match[2].replace(',','.'))*factor;
  if(!Number.isFinite(amount)) return null;
  return match[1]+Number(amount.toPrecision(10))+' '+match[3];
}
