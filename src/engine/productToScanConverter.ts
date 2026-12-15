import { CatalogProduct, FoodAlternative, FoodScan, PopulationSuitability } from '../types';
import { calculateExplainableHealthScore } from './healthScoringEngine';
import { analyzeIngredientsAndAllergens } from './ingredientAnalyzer';

function formatNutrient(val: number | null, unit: string): string {
  if (val === null || val === undefined) return 'Not listed';
  return `${val}${unit}`;
}

function buildAlternativesForCategory(category: string, score: number): FoodAlternative[] {
  if (score >= 78) return [];
  const map: Record<string, FoodAlternative[]> = {
    'Biscuits & Cookies': [
      { name: 'Wholegrain Digestive / Oat Crackers', reason: 'Lower refined sugar and higher dietary fiber per serving.' },
      { name: 'Roasted Chickpeas or Makhana', reason: 'Minimally processed crunchy snack with protein and minimal additives.' },
    ],
    'Chips & Snacks': [
      { name: 'Air-Popped Popcorn or Baked Lentil Chips', reason: 'Lower saturated fat and reduced sodium compared to deep-fried chips.' },
      { name: 'Unsalted Mixed Nuts & Seeds', reason: 'Rich in unsaturated fats and protein without flavor enhancers.' },
    ],
    'Chocolates & Confectionery': [
      { name: '70%+ Cocoa Dark Chocolate', reason: 'Significantly less added sugar and higher cocoa polyphenol content.' },
      { name: 'Dates Stuffed with Almonds', reason: 'Natural fruit sweetness paired with fiber and healthy fats.' },
    ],
    'Juices & Beverages': [
      { name: 'Sparkling Water with Fresh Lemon/Mint', reason: 'Zero added sugar, zero artificial colors, and zero calories.' },
      { name: 'Unsweetened Green Tea or Buttermilk', reason: 'Hydrating beverage without blood sugar spikes.' },
    ],
    'Noodles & Pasta': [
      { name: '100% Durum Wheat or Whole-Wheat Pasta', reason: 'Zero palm oil, lower sodium, and cleaner two-ingredient profile.' },
      { name: 'Millet or Oats Savoury Porridge', reason: 'Higher fiber and lower sodium than fried instant noodles.' },
    ],
    'Sauces & Spreads': [
      { name: '100% Roasted Nut Butter (No Added Sugar/Palm Oil)', reason: 'Higher protein and zero hydrogenated or palm oils.' },
      { name: 'Homemade Hummus or Greek Yogurt Dip', reason: 'High protein and nutrient-dense alternative to sugary spreads.' },
    ],
  };
  return (
    map[category] || [
      { name: 'Whole-Food / Unsweetened Alternative', reason: 'Choosing minimally processed options reduces excess sugar, salt, and additives.' },
    ]
  );
}

/**
 * Converts a local CatalogProduct into a complete, explainable FoodScan offline
 * without requiring any external LLM API call.
 */
export function buildOfflineScanFromProduct(
  product: CatalogProduct,
  options: {
    userId: string;
    userAllergies?: string[];
    dietaryPreferences?: string[];
    analysisSource?: FoodScan['analysisSource'];
    imageOverride?: string;
  }
): FoodScan {
  const userAllergies = options.userAllergies || [];
  const dietaryPreferences = options.dietaryPreferences || [];

  const scoreBreakdown = calculateExplainableHealthScore({
    nutrition: product.nutrition,
    ingredients: product.ingredients,
    additives: product.additives,
    category: product.category,
  });

  const ingredientReport = analyzeIngredientsAndAllergens(
    {
      ingredients: product.ingredients,
      ingredientsText: product.ingredientsText,
      allergens: product.allergens,
      additives: product.additives,
      nutrition: product.nutrition,
      missingFields: product.missingFields,
    },
    userAllergies,
    dietaryPreferences
  );

  const artificialColors: string[] = [];
  const preservatives: string[] = [];
  const artificialSweeteners: string[] = [];
  const otherAdditives: string[] = [];

  for (const item of ingredientReport.analyzedIngredients) {
    if (!item.isAdditive) continue;
    const label =
      item.eNumber && !item.name.toUpperCase().includes(item.eNumber.toUpperCase())
        ? `${item.name} (${item.eNumber})`
        : item.name;
    if (/color/i.test(item.role)) artificialColors.push(label);
    else if (/preservative/i.test(item.role)) preservatives.push(label);
    else if (/sweetener/i.test(item.role)) artificialSweeteners.push(label);
    else otherAdditives.push(label);
  }

  const n = product.nutrition;
  const sugarVal = n.sugarG ?? 0;
  const saltVal = n.saltG ?? 0;
  const proteinVal = n.proteinG ?? 0;
  const fiberVal = n.fiberG ?? 0;

  const suitability: PopulationSuitability = {
    forChildren: scoreBreakdown.score >= 55 && artificialColors.length === 0 && artificialSweeteners.length === 0,
    childrenNotes:
      artificialColors.length > 0
        ? `Contains coloring additives (${artificialColors.join(', ')}). Limit frequent consumption for children.`
        : sugarVal > 15
        ? `High sugar (${sugarVal}g/100g); keep portions small for children.`
        : 'Reasonable option within balanced daily meals.',
    forDiabetics: n.sugarG !== null && n.sugarG <= 5 && (n.carbohydratesG === null || n.carbohydratesG <= 25 || fiberVal >= 5),
    diabeticNotes:
      n.sugarG === null
        ? 'Sugar data unavailable — verify physical label before consuming.'
        : n.sugarG <= 5
        ? `Low sugar (${n.sugarG}g per 100g/ml).`
        : `Contains ${n.sugarG}g sugar per 100g/ml — monitor glycemic load.`,
    forPregnant: !ingredientReport.analyzedIngredients.some((i) => i.eNumber === 'E954' || i.eNumber === 'E250'),
    pregnantNotes:
      ingredientReport.confirmedAllergens.length > 0
        ? `Check allergens (${ingredientReport.confirmedAllergens.join(', ')}) and caffeine/sodium levels if applicable.`
        : 'No pregnancy-restricted additive detected in local check; follow general dietary guidance.',
    forElderly: saltVal <= 1.2 && scoreBreakdown.score >= 45,
    elderlyNotes:
      saltVal > 1.2
        ? `High salt (${saltVal}g/100g) — monitor blood pressure and sodium intake.`
        : 'Moderate sodium profile; pair with fiber-rich whole foods.',
    forGym: proteinVal >= 8 || (fiberVal >= 5 && scoreBreakdown.score >= 60),
    gymNotes:
      proteinVal >= 10
        ? `Good protein contribution (${proteinVal}g per 100g).`
        : `Moderate/low protein (${formatNutrient(n.proteinG, 'g')}); pair with a lean protein source.`,
  };

  const goodPoints: string[] = [];
  if (proteinVal >= 8) goodPoints.push(`Good protein content (${proteinVal}g per ${product.servingSize}).`);
  if (fiberVal >= 4) goodPoints.push(`Source of dietary fiber (${fiberVal}g per ${product.servingSize}).`);
  if (n.sugarG !== null && n.sugarG <= 5) goodPoints.push(`Low sugar (${n.sugarG}g).`);
  if (n.saltG !== null && n.saltG <= 0.3) goodPoints.push(`Low sodium/salt (${n.saltG}g).`);
  if (scoreBreakdown.additivePenalty.count === 0 && product.ingredients.length > 0) {
    goodPoints.push('No high-concern additives detected in ingredient list.');
  }

  const badPoints: string[] = [...ingredientReport.nutritionalConcerns];
  if (scoreBreakdown.additivePenalty.flaggedAdditives.length > 0) {
    badPoints.push(`Flagged additives: ${scoreBreakdown.additivePenalty.flaggedAdditives.slice(0, 4).join(', ')}.`);
  }

  const warnings: string[] = [
    ...ingredientReport.personalAllergyAlerts.map(
      (a) => `PERSONAL ALLERGY ALERT (${a.allergen}): Matched "${a.matchedIn}" in product record.`
    ),
    ...ingredientReport.potentialIngredientConcerns.slice(0, 3),
    ...ingredientReport.missingInfoNotices,
  ];

  const summary = scoreBreakdown.completeness.insufficientData
    ? `${product.productName} scored ${scoreBreakdown.score}/100 (Grade ${scoreBreakdown.grade}) based on partial nutrition data (${scoreBreakdown.completeness.percent}% complete). Check packaging for missing fields.`
    : `${product.productName} (${product.brand}) achieves ${scoreBreakdown.score}/100 (Grade ${scoreBreakdown.grade} · ${scoreBreakdown.riskLevel}). ${
        goodPoints[0] || badPoints[0] || 'Analyzed locally using NutriScan evidence-based nutrition criteria.'
      }`;

  return {
    userId: options.userId,
    productName: product.productName,
    brand: product.brand,
    barcode: product.barcode,
    category: product.category,
    country: product.country,
    healthScore: scoreBreakdown.score,
    grade: scoreBreakdown.grade,
    riskLevel: scoreBreakdown.riskLevel,
    calories: n.caloriesKcal !== null ? `${n.caloriesKcal} kcal` : 'Not listed',
    protein: formatNutrient(n.proteinG, 'g'),
    fat: formatNutrient(n.fatG, 'g'),
    saturatedFat: formatNutrient(n.saturatedFatG, 'g'),
    sugar: formatNutrient(n.sugarG, 'g'),
    salt: formatNutrient(n.saltG, 'g'),
    fiber: formatNutrient(n.fiberG, 'g'),
    carbohydrates: formatNutrient(n.carbohydratesG, 'g'),
    servingSize: product.servingSize || '100g',
    netQuantity: product.netQuantity || undefined,
    ingredients: product.ingredients,
    artificialColors,
    preservatives,
    artificialSweeteners,
    additives: Array.from(new Set([...product.additives, ...otherAdditives])),
    allergens: ingredientReport.confirmedAllergens,
    suitability,
    goodPoints,
    badPoints,
    warnings,
    benefits: goodPoints,
    dailyAdvice:
      scoreBreakdown.score >= 75
        ? 'Suitable as a regular part of a balanced diet within normal portion sizes.'
        : scoreBreakdown.score >= 50
        ? 'Consume in moderation alongside fresh whole foods, fruits, and vegetables.'
        : 'Best reserved as an occasional treat rather than a daily staple.',
    alternatives: buildAlternativesForCategory(product.category, scoreBreakdown.score),
    summary,
    imageUrl: options.imageOverride || product.imageUrl || undefined,
    createdAt: new Date().toISOString(),
    isFavorite: false,
    dataSource: `${product.source} (${product.license})`,
    verificationStatus: product.verificationStatus,
    analysisSource: options.analysisSource || 'local_database',
    scoreBreakdown,
    ingredientReport,
  };
}
