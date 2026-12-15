import { lookupIngredientReference } from '../data/ingredientDatabase';
import {
  AnalyzedIngredientEntry,
  IngredientAnalysisReport,
  PersonalAllergyAlert,
  ProductNutrition,
} from '../types';
import { detectAllergensFromIngredients } from '../utils/catalogUtils';

const ALLERGY_PATTERNS: Record<string, RegExp> = {
  Peanuts: /\b(peanut|peanuts|groundnut|arachis)\b/i,
  'Tree Nuts': /\b(tree\s*nut|almond|cashew|walnut|hazelnut|pecan|pistachio|macadamia|brazil\s*nut|pine\s*nut)\b/i,
  'Milk / Dairy': /\b(milk|dairy|lactose|whey|casein|butter|cheese|cream|yogurt|ghee|paneer)\b/i,
  Eggs: /\b(egg|eggs|egg\s*white|egg\s*yolk|albumin)\b/i,
  'Wheat / Gluten': /\b(wheat|gluten|maida|semolina|durum|barley|rye|malt|spelt|oat)\b/i,
  Soy: /\b(soy|soya|soybean|edamame|tofu)\b/i,
  Sesame: /\b(sesame|tahini)\b/i,
  Fish: /\b(fish|anchovy|tuna|salmon|cod|sardine)\b/i,
  Shellfish: /\b(shellfish|shrimp|prawn|crab|lobster|crustacean|mollusc)\b/i,
  Mustard: /\b(mustard)\b/i,
  Sulfites: /\b(sulfite|sulphite|metabisulfite|metabisulphite|sulfur\s*dioxide|e220|e221|e222|e223|e224)\b/i,
};

export function analyzeIngredientsAndAllergens(
  input: {
    ingredients: string[];
    ingredientsText?: string;
    allergens: string[];
    additives: string[];
    nutrition: ProductNutrition;
    missingFields?: string[];
  },
  userAllergies: string[] = [],
  dietaryPrefs: string[] = []
): IngredientAnalysisReport {
  const fullText = [input.ingredientsText || '', ...(input.ingredients || [])].join(', ');
  const analyzedIngredients: AnalyzedIngredientEntry[] = [];
  const potentialIngredientConcerns: string[] = [];
  const nutritionalConcerns: string[] = [];
  const generalWarnings: string[] = [];
  const missingInfoNotices: string[] = [];
  const dietarySummary: string[] = [];

  // 1. Analyze each listed ingredient transparently (never mark unfamiliar items as harmful)
  for (const rawIng of input.ingredients) {
    const clean = rawIng.trim();
    if (!clean) continue;
    const ref = lookupIngredientReference(clean);
    if (ref) {
      analyzedIngredients.push({
        name: clean,
        role: ref.role,
        riskTier: ref.riskTier,
        note: ref.note,
        isAdditive: ref.isAdditive,
        eNumber: ref.eNumber,
      });
      if (ref.riskTier === 'high_concern') {
        potentialIngredientConcerns.push(`${clean} (${ref.role}): ${ref.note}`);
      } else if (ref.riskTier === 'moderate_caution' && ref.isAdditive) {
        potentialIngredientConcerns.push(`${clean} (${ref.role}): ${ref.note}`);
      }
    } else {
      analyzedIngredients.push({
        name: clean,
        role: 'Food Ingredient',
        riskTier: 'unclassified',
        note: 'Not flagged in the local additive reference database; review package label if you have rare sensitivities.',
        isAdditive: false,
      });
    }
  }

  // Also check explicit additives if not already included in ingredient list
  for (const addCode of input.additives || []) {
    const alreadyCovered = analyzedIngredients.some(
      (a) => a.eNumber?.toUpperCase().includes(addCode.toUpperCase()) || a.name.toUpperCase().includes(addCode.toUpperCase())
    );
    if (!alreadyCovered) {
      const ref = lookupIngredientReference(addCode);
      if (ref) {
        analyzedIngredients.push({
          name: addCode,
          role: ref.role,
          riskTier: ref.riskTier,
          note: ref.note,
          isAdditive: true,
          eNumber: ref.eNumber || addCode,
        });
        if (ref.riskTier === 'high_concern') {
          potentialIngredientConcerns.push(`${addCode} (${ref.role}): ${ref.note}`);
        }
      }
    }
  }

  // 2. Confirmed allergens vs ingredient text detection
  const confirmedAllergens = detectAllergensFromIngredients(fullText, input.allergens || []);

  // 3. Personal Allergy Matching
  const personalAllergyAlerts: PersonalAllergyAlert[] = [];
  for (const pref of userAllergies) {
    const prefLower = pref.trim().toLowerCase();
    const matchedConfirmed = confirmedAllergens.find(
      (a) => a.toLowerCase() === prefLower || (prefLower.length >= 3 && a.toLowerCase().includes(prefLower))
    );
    const regex = ALLERGY_PATTERNS[pref] || new RegExp(`\\b${pref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    const textMatch = fullText.match(regex);

    if (matchedConfirmed) {
      personalAllergyAlerts.push({
        allergen: pref,
        matchedIn: matchedConfirmed,
        source: 'confirmed_allergen',
      });
    } else if (textMatch) {
      personalAllergyAlerts.push({
        allergen: pref,
        matchedIn: textMatch[0],
        source: 'ingredient_text',
      });
    }
  }

  // 4. Nutritional Concerns (strictly from real numbers, never fabricated)
  const n = input.nutrition;
  if (n.sugarG !== null && n.sugarG >= 15) {
    nutritionalConcerns.push(`High sugar content (${n.sugarG}g per 100g/ml) — exceeds 15g/100g guideline.`);
  } else if (n.sugarG !== null && n.sugarG >= 10) {
    nutritionalConcerns.push(`Moderate-high sugar (${n.sugarG}g per 100g/ml).`);
  }

  if (n.saltG !== null && n.saltG >= 1.5) {
    nutritionalConcerns.push(`High salt content (${n.saltG}g per 100g) — watch daily sodium limit (6g salt/day).`);
  }

  if (n.saturatedFatG !== null && n.saturatedFatG >= 5) {
    nutritionalConcerns.push(`High saturated fat (${n.saturatedFatG}g per 100g).`);
  }

  if (n.caloriesKcal !== null && n.caloriesKcal >= 450) {
    nutritionalConcerns.push(`Calorie-dense product (${n.caloriesKcal} kcal per 100g) — mind portion size.`);
  }

  // 5. Missing / incomplete information notices
  if (input.ingredients.length === 0) {
    missingInfoNotices.push('Ingredient list is not available in this record. Check physical packaging before consuming.');
  }
  const missingNutrition: string[] = [];
  if (n.caloriesKcal === null) missingNutrition.push('calories');
  if (n.sugarG === null) missingNutrition.push('sugar');
  if (n.saturatedFatG === null) missingNutrition.push('saturated fat');
  if (n.saltG === null) missingNutrition.push('salt');
  if (n.proteinG === null) missingNutrition.push('protein');
  if (n.fiberG === null) missingNutrition.push('fiber');

  if (missingNutrition.length > 0) {
    missingInfoNotices.push(`Missing nutrition fields: ${missingNutrition.join(', ')}. Values are not estimated or invented.`);
  }

  // 6. General informational warnings & dietary notes
  if (confirmedAllergens.length > 0) {
    generalWarnings.push(`Contains or may contain allergens: ${confirmedAllergens.join(', ')}.`);
  }
  generalWarnings.push(
    'Informational analysis only — not a medical diagnosis. Always verify physical packaging for manufacturer updates.'
  );

  for (const pref of dietaryPrefs) {
    if (pref === 'Vegan') {
      const hasAnimal = confirmedAllergens.some((a) => ['Milk / Dairy', 'Eggs', 'Fish', 'Shellfish'].includes(a)) ||
        /\b(meat|chicken|beef|pork|gelatin|honey)\b/i.test(fullText);
      dietarySummary.push(hasAnimal ? 'Vegan: Caution (animal-derived ingredient detected)' : 'Vegan: Appears compatible based on listed ingredients');
    } else if (pref === 'Gluten-Free') {
      dietarySummary.push(
        confirmedAllergens.includes('Wheat / Gluten')
          ? 'Gluten-Free: Not compatible (gluten grain detected)'
          : 'Gluten-Free: No gluten ingredients detected in record'
      );
    } else if (pref === 'Nut-Free') {
      const hasNut = confirmedAllergens.includes('Peanuts') || confirmedAllergens.includes('Tree Nuts');
      dietarySummary.push(hasNut ? 'Nut-Free: Caution (nut allergen listed)' : 'Nut-Free: No nuts listed in record');
    } else if (pref === 'Diabetic-Friendly' && n.sugarG !== null) {
      dietarySummary.push(n.sugarG <= 5 ? 'Diabetic-Friendly: Low sugar per 100g' : `Diabetic-Friendly: Caution (${n.sugarG}g sugar/100g)`);
    } else if (pref === 'Low-Sodium' && n.saltG !== null) {
      dietarySummary.push(n.saltG <= 0.3 ? 'Low-Sodium: Low salt per 100g' : `Low-Sodium: Caution (${n.saltG}g salt/100g)`);
    }
  }

  return {
    analyzedIngredients,
    confirmedAllergens,
    personalAllergyAlerts,
    potentialIngredientConcerns: Array.from(new Set(potentialIngredientConcerns)),
    nutritionalConcerns,
    generalWarnings,
    missingInfoNotices,
    dietarySummary,
  };
}
