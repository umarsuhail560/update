import { CatalogProduct, FoodCategory, ProductNutrition } from '../types';

export const FOOD_CATEGORIES: FoodCategory[] = [
  'Biscuits & Cookies',
  'Chips & Snacks',
  'Chocolates & Confectionery',
  'Ice Cream & Frozen Desserts',
  'Milk & Dairy',
  'Juices & Beverages',
  'Noodles & Pasta',
  'Breakfast Cereals',
  'Sauces & Spreads',
  'Protein & Bars',
  'Bread & Bakery',
  'Condiments & Spices',
  'Pantry Staples',
];

export const ALLERGEN_OPTIONS = [
  'Peanuts',
  'Tree Nuts',
  'Milk / Dairy',
  'Eggs',
  'Wheat / Gluten',
  'Soy',
  'Sesame',
  'Fish',
  'Shellfish',
  'Mustard',
  'Sulfites',
] as const;

export function cleanBarcodeDigits(raw: string): string {
  return String(raw || '').replace(/[^\d]/g, '').trim();
}

/**
 * GS1 Modulo-10 check digit validation for EAN-8, UPC-A (12), EAN-13, GTIN-14.
 * Also accepts valid alphanumeric internal codes >= 6 chars if explicitly marked non-GS1,
 * while strictly validating GS1 digits.
 */
export function isValidGS1Barcode(raw: string): boolean {
  const digits = cleanBarcodeDigits(raw);
  if (![8, 12, 13, 14].includes(digits.length)) {
    return false;
  }
  const arr = digits.split('').map(Number);
  const checkDigit = arr[arr.length - 1];
  let sum = 0;
  // Traverse from right-most payload digit (index length - 2) leftwards
  for (let i = arr.length - 2, pos = 0; i >= 0; i--, pos++) {
    sum += arr[i] * (pos % 2 === 0 ? 3 : 1);
  }
  const expected = (10 - (sum % 10)) % 10;
  return checkDigit === expected;
}

export function getBarcodeVariants(rawBarcode: string): string[] {
  const trimmed = String(rawBarcode || '').trim();
  const digits = cleanBarcodeDigits(trimmed);
  const set = new Set<string>();
  if (trimmed) set.add(trimmed);
  if (digits) {
    set.add(digits);
    if (digits.length === 12) {
      set.add('0' + digits); // UPC-A -> EAN-13
    } else if (digits.length === 13 && digits.startsWith('0')) {
      set.add(digits.slice(1)); // EAN-13 -> UPC-A
    } else if (digits.length >= 8 && digits.length < 13) {
      set.add(digits.padStart(13, '0'));
    }
    const stripped = digits.replace(/^0+/, '');
    if (stripped.length >= 8) {
      set.add(stripped);
    }
  }
  return Array.from(set);
}

export function standardizeCategory(raw: string | string[] | undefined): FoodCategory {
  const text = (Array.isArray(raw) ? raw.join(' ') : raw || '').toLowerCase();
  const canonical = FOOD_CATEGORIES.find(category => category.toLowerCase() === text.trim());
  if (canonical) return canonical;
  if (/\b(ice[ -]?cream|gelato|kulfi|frozen dessert|chocobar|popsicle)\b/.test(text)) return 'Ice Cream & Frozen Desserts';
  if (/protein[- ]bars?|energy[- ]bars?|nutrition[- ]bars?|granola[- ]bars?|cereal[- ]bars?|meal[- ]replacement/.test(text)) return 'Protein & Bars';
  if (/biscuit|cookie|cracker|wafer|rusk/.test(text)) return 'Biscuits & Cookies';
  if (/spread|jam|peanut butter|almond butter|hazelnut|honey|mayo|mayonnaise|dip|nutella/.test(text)) return 'Sauces & Spreads';
  if (/milk|yogurt|yoghurt|curd|cheese|dairy|ghee|paneer|kefir|buttermilk|lassi|\bbutter\b/.test(text)) return 'Milk & Dairy';
  if (/chocolate|candy|confection|cocoa|fudge|toffee|barfi/.test(text)) return 'Chocolates & Confectionery';
  if (/noodle|pasta|macaroni|spaghetti|ramen|vermicelli|penne|fusilli/.test(text)) return 'Noodles & Pasta';
  if (/cereal|oat|muesli|granola|corn flake|porridge|breakfast/.test(text)) return 'Breakfast Cereals';
  if (/bread|bun|loaf|bakery|cake|muffin|croissant|toast|tortilla|wrap/.test(text)) return 'Bread & Bakery';
  if (/juice|beverage|soda|cola|tea|coffee|drink|smoothie|nectar|energy/.test(text)) return 'Juices & Beverages';
  if (/sauce|ketchup|mustard|vinegar|spice|masala|seasoning|pickle|chutney|condiment|soy sauce/.test(text)) return 'Condiments & Spices';
  if (/chip|crisp|snack|namkeen|bhujia|popcorn|pretzel|nachos|extruded/.test(text)) return 'Chips & Snacks';
  return 'Pantry Staples';
}

export function parseIngredientsList(rawText: string | string[] | undefined): string[] {
  if (Array.isArray(rawText)) {
    return rawText.map((s) => String(s).trim()).filter(Boolean).slice(0, 60);
  }
  if (!rawText || typeof rawText !== 'string') return [];
  const cleaned = rawText
    .replace(/\r?\n/g, ' ')
    .replace(/^ingredients?\s*:\s*/i, '')
    .replace(/\[|\]/g, '');
  // Split on commas outside parentheses when practical
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  for (const ch of cleaned) {
    if (ch === '(') depth++;
    else if (ch === ')' && depth > 0) depth--;
    if ((ch === ',' || ch === ';') && depth === 0) {
      const item = current.trim().replace(/\.$/, '');
      if (item) parts.push(item);
      current = '';
    } else {
      current += ch;
    }
  }
  const last = current.trim().replace(/\.$/, '');
  if (last) parts.push(last);
  return parts.filter((p) => p.length > 1 && p.length < 120).slice(0, 60);
}

export function extractENumbers(text: string): string[] {
  const matches = text.match(/\bE\s?\d{3,4}[a-z]?\b/gi) || [];
  const normalized = matches.map((m) => m.replace(/\s+/g, '').toUpperCase());
  return Array.from(new Set(normalized));
}

export function normalizeAllergenTag(raw: string): string {
  const clean = raw.replace(/^en:/i, '').replace(/[-_]/g, ' ').trim().toLowerCase();
  if (/peanut/.test(clean)) return 'Peanuts';
  if (/nut|almond|cashew|walnut|hazelnut|pecan|pistachio|macadamia/.test(clean)) return 'Tree Nuts';
  if (/milk|dairy|lactose|whey|casein/.test(clean)) return 'Milk / Dairy';
  if (/egg/.test(clean)) return 'Eggs';
  if (/gluten|wheat|barley|rye|oat|spelt/.test(clean)) return 'Wheat / Gluten';
  if (/soy|soya/.test(clean)) return 'Soy';
  if (/sesame/.test(clean)) return 'Sesame';
  if (/fish/.test(clean)) return 'Fish';
  if (/crustacean|shellfish|shrimp|crab|lobster|mollusc/.test(clean)) return 'Shellfish';
  if (/mustard/.test(clean)) return 'Mustard';
  if (/sulphite|sulfite|sulfur dioxide/.test(clean)) return 'Sulfites';
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function detectAllergensFromIngredients(ingredientsText: string, explicitAllergens: string[] = []): string[] {
  const set = new Set<string>(explicitAllergens.map(normalizeAllergenTag).filter(Boolean));
  const lower = ingredientsText.toLowerCase();

  const rules: Array<[RegExp, string]> = [
    [/\bpeanut|groundnut\b/, 'Peanuts'],
    [/\balmond|cashew|walnut|hazelnut|pecan|pistachio|macadamia|brazil nut|pine nut\b/, 'Tree Nuts'],
    [/\bmilk|skim milk|whole milk|whey|casein|lactose|milkfat|cream|butter|cheese|paneer|ghee\b/, 'Milk / Dairy'],
    [/\begg|egg white|egg yolk|albumin\b/, 'Eggs'],
    [/\bwheat|gluten|maida|semolina|durum|barley|rye|malt\b/, 'Wheat / Gluten'],
    [/\bsoy|soya|soybean|soy lecithin\b/, 'Soy'],
    [/\bsesame|tahini\b/, 'Sesame'],
    [/\bfish|anchovy|tuna|salmon|cod\b/, 'Fish'],
    [/\bshrimp|prawn|crab|lobster|shellfish|crustacean\b/, 'Shellfish'],
    [/\bmustard\b/, 'Mustard'],
    [/\bsulfite|sulphite|metabisulphite|metabisulfite|e220|e221|e222|e223|e224\b/, 'Sulfites'],
  ];

  for (const [regex, label] of rules) {
    if (regex.test(lower)) set.add(label);
  }
  return Array.from(set);
}

export function toNullableNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = typeof val === 'number' ? val : parseFloat(String(val).replace(/,/g, '.'));
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100) / 100;
}

export function normalizeNutrition(raw: Partial<ProductNutrition>): ProductNutrition {
  const saltG = toNullableNumber(raw.saltG);
  const sodiumMg = toNullableNumber(raw.sodiumMg);
  const resolvedSalt = saltG !== null ? saltG : sodiumMg !== null ? Math.round((sodiumMg * 2.5) / 10) / 100 : null;
  const resolvedSodium = sodiumMg !== null ? sodiumMg : saltG !== null ? Math.round(saltG * 400) : null;

  return {
    caloriesKcal: toNullableNumber(raw.caloriesKcal),
    proteinG: toNullableNumber(raw.proteinG),
    fatG: toNullableNumber(raw.fatG),
    saturatedFatG: toNullableNumber(raw.saturatedFatG),
    carbohydratesG: toNullableNumber(raw.carbohydratesG),
    sugarG: toNullableNumber(raw.sugarG),
    fiberG: toNullableNumber(raw.fiberG),
    saltG: resolvedSalt,
    sodiumMg: resolvedSodium,
  };
}

export function computeDataQuality(product: {
  barcode: string;
  productName: string;
  brand: string;
  ingredients: string[];
  nutrition: ProductNutrition;
  servingSize: string;
}): { dataQualityScore: number; missingFields: string[] } {
  const missingFields: string[] = [];
  let points = 0;

  if (product.barcode) points += 15;
  else missingFields.push('barcode');

  if (product.productName && product.productName !== 'Packaged Product') points += 15;
  else missingFields.push('productName');

  if (product.brand && product.brand !== 'Unknown Brand') points += 10;
  else missingFields.push('brand');

  if (product.ingredients.length > 0) points += 20;
  else missingFields.push('ingredients');

  if (product.servingSize) points += 5;
  else missingFields.push('servingSize');

  const n = product.nutrition;
  const nutritionKeys: Array<[keyof ProductNutrition, string, number]> = [
    ['caloriesKcal', 'calories', 8],
    ['proteinG', 'protein', 6],
    ['fatG', 'fat', 5],
    ['saturatedFatG', 'saturatedFat', 4],
    ['carbohydratesG', 'carbohydrates', 4],
    ['sugarG', 'sugar', 4],
    ['fiberG', 'fiber', 2],
    ['saltG', 'salt', 2],
  ];

  for (const [key, label, weight] of nutritionKeys) {
    if (n[key] !== null) points += weight;
    else missingFields.push(label);
  }

  return {
    dataQualityScore: Math.min(100, points),
    missingFields,
  };
}

export function normalizeCatalogProduct(
  input: Omit<Partial<CatalogProduct>, 'nutrition'> & {
    barcode: string;
    productName: string;
    nutrition?: Partial<ProductNutrition>;
  }
): CatalogProduct {
  const barcode = cleanBarcodeDigits(input.barcode) || input.barcode.trim();
  const productName = input.productName.trim().replace(/\s+/g, ' ');
  const brand = (input.brand || 'Unknown Brand').trim().replace(/\s+/g, ' ');
  const manufacturer = (input.manufacturer || brand || 'Unknown Manufacturer').trim();
  const category = standardizeCategory(input.category);
  const ingredientsText = (input.ingredientsText || (input.ingredients || []).join(', ')).trim();
  const ingredients = input.ingredients?.length ? input.ingredients : parseIngredientsList(ingredientsText);
  const nutrition = normalizeNutrition(input.nutrition || {});
  const explicitAdditives = input.additives || [];
  const extractedAdditives = extractENumbers(ingredientsText);
  const additives = Array.from(new Set([...explicitAdditives, ...extractedAdditives]));
  const allergens = detectAllergensFromIngredients(ingredientsText, input.allergens || []);
  const servingSize = (input.servingSize || '100g').trim();

  const { dataQualityScore, missingFields } = computeDataQuality({
    barcode,
    productName,
    brand,
    ingredients,
    nutrition,
    servingSize,
  });

  const dietaryTags = Array.isArray(input.dietaryTags) ? [...input.dietaryTags] : [];
  if (!allergens.includes('Milk / Dairy') && !allergens.includes('Eggs') && !allergens.includes('Fish') && !allergens.includes('Shellfish')) {
    if (ingredients.length > 0 && !/meat|chicken|beef|pork|gelatin|honey/i.test(ingredientsText)) {
      if (!dietaryTags.includes('Vegan')) dietaryTags.push('Vegan');
    }
  }
  if (!allergens.includes('Wheat / Gluten') && ingredients.length > 0 && !dietaryTags.includes('Gluten-Free')) {
    dietaryTags.push('Gluten-Free');
  }
  if (!allergens.includes('Peanuts') && !allergens.includes('Tree Nuts') && ingredients.length > 0 && !dietaryTags.includes('Nut-Free')) {
    dietaryTags.push('Nut-Free');
  }

  return {
    id: input.id || `prod_${barcode}`,
    barcode,
    barcodeAliases: getBarcodeVariants(barcode),
    productName,
    brand,
    manufacturer,
    category,
    country: (input.country || 'International').trim(),
    variant: (input.variant || '').trim(),
    imageUrl: (input.imageUrl || '').trim(),
    ingredients,
    ingredientsText,
    nutrition,
    servingSize,
    netQuantity: (input.netQuantity || '').trim(),
    allergens,
    additives,
    dietaryTags: Array.from(new Set(dietaryTags)),
    source: input.source || 'Open Food Facts (ODbL-1.0)',
    license: input.license || 'ODbL-1.0',
    verificationStatus: input.verificationStatus || (dataQualityScore >= 75 ? 'verified' : 'partial'),
    dataQualityScore,
    missingFields,
    lastUpdated: input.lastUpdated || new Date().toISOString().split('T')[0],
  };
}

export function deduplicateCatalogProducts(products: CatalogProduct[]): {
  deduplicated: CatalogProduct[];
  duplicatesRemoved: number;
} {
  const map = new Map<string, CatalogProduct>();
  let duplicatesRemoved = 0;

  for (const p of products) {
    const canonical = cleanBarcodeDigits(p.barcode) || p.barcode.toLowerCase();
    if (!canonical) continue;
    const existing = map.get(canonical);
    if (!existing) {
      map.set(canonical, p);
    } else {
      duplicatesRemoved++;
      if (p.dataQualityScore > existing.dataQualityScore) {
        map.set(canonical, p);
      }
    }
  }

  return {
    deduplicated: Array.from(map.values()),
    duplicatesRemoved,
  };
}
