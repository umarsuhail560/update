import type { CatalogProduct } from '../types';

type Product = Pick<CatalogProduct, 'productName' | 'netQuantity'>;

function packSize(text: string) {
  const amounts = new Set<string>();
  if (/\d\s*[x?]\s*\d/i.test(text)) return;
  const label = text.split(/\b(?:serving|nutrition|ingredients|per|protein|fat|sodium|sugar|carbohydrates)\b/i)[0];
  for (const line of label.split(/\r?\n/)) {
    const match = line.match(/(?:^\s*|\bnet\s*(?:wt|weight|qty|quantity|vol(?:ume)?|contents?)?\.?\s*[:=-]?\s*)(\d+(?:[.,]\d{1,2})?)\s*(kg|g|ml|l)\s*$/i);
    if (!match) continue;
    const unit = match[2].toLowerCase();
    const value = Number(match[1].replace(',', '.')) * (unit === 'kg' || unit === 'l' ? 1000 : 1);
    if (value > 0) amounts.add(value.toFixed(2) + (unit.endsWith('l') ? 'ml' : 'g'));
  }
  if (amounts.size === 1) return [...amounts][0];
}

function flavor(text: string) {
  const front = text.toLowerCase().split(/\b(?:ingredients|nutrition facts|contains)\b/)[0];
  const flavors = new Set(front.match(/\b(?:strawberry|vanilla|chocolate|choco|mango|banana|blueberry|butterscotch)\b/g)
    ?.map(word => word === 'choco' ? 'chocolate' : word));
  if (flavors.size === 1) return [...flavors][0];
}

// Use only the photographed label as evidence. Never inflate a model score.
export function labelConflicts(text: string) {
  const size = packSize(text);
  const taste = flavor(text);
  return (product: Product) => {
    const otherSize = packSize(product.netQuantity || '');
    const otherTaste = flavor(product.productName);
    return Boolean((size && otherSize && size !== otherSize) ||
      (taste && otherTaste && taste !== otherTaste));
  };
}
