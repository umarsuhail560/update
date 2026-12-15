import { describe, expect, it } from 'vitest';
import { buildOfflineScanFromProduct } from '../engine/productToScanConverter';
import {
  askProductQuestionOfflineFirst,
  compareProductsOfflineFirst,
} from '../services/scanService';
import { buildDailyReferences, evaluateDietaryMatches } from '../utils/nutritionUtils';
import { TRANSLATIONS } from '../i18n/translations';
import { CatalogProduct } from '../types';

const rolledOats: CatalogProduct = {
  id: 'test-oats-1',
  barcode: '8901491100001',
  barcodeAliases: [],
  productName: '100% Wholegrain Rolled Oats',
  brand: 'NutriFarm',
  manufacturer: 'NutriFarm Foods',
  category: 'Breakfast Cereals',
  country: 'India',
  variant: '500g',
  imageUrl: '',
  ingredients: ['Wholegrain Rolled Oats'],
  ingredientsText: 'Wholegrain Rolled Oats (100%)',
  nutrition: {
    caloriesKcal: 370,
    proteinG: 13.5,
    fatG: 6.5,
    saturatedFatG: 1.1,
    carbohydratesG: 66,
    sugarG: 1.0,
    fiberG: 10.2,
    saltG: 0.02,
    sodiumMg: 8,
  },
  servingSize: '100g',
  netQuantity: '500g',
  allergens: [],
  additives: [],
  dietaryTags: ['Vegan', 'Wholegrain'],
  source: 'Open Food Facts (ODbL-1.0)',
  license: 'ODbL-1.0',
  verificationStatus: 'verified',
  dataQualityScore: 95,
  missingFields: [],
  lastUpdated: '2026-12-01T00:00:00Z',
};

const chocolateCookie: CatalogProduct = {
  id: 'test-cookie-1',
  barcode: '7622300336738',
  barcodeAliases: [],
  productName: 'Choco Creme Sandwich Biscuit',
  brand: 'SweetBake',
  manufacturer: 'SweetBake Confectionery',
  category: 'Biscuits & Cookies',
  country: 'India',
  variant: '120g',
  imageUrl: '',
  ingredients: [
    'Refined Wheat Flour',
    'Sugar',
    'Palm Oil',
    'Cocoa Powder',
    'Soy Lecithin (E322)',
    'Tartrazine (E102)',
    'Sodium Benzoate (E211)',
  ],
  ingredientsText:
    'Refined Wheat Flour, Sugar, Palm Oil, Cocoa Powder, Soy Lecithin (E322), Tartrazine (E102), Sodium Benzoate (E211)',
  nutrition: {
    caloriesKcal: 495,
    proteinG: 4.5,
    fatG: 22,
    saturatedFatG: 10.5,
    carbohydratesG: 69,
    sugarG: 37,
    fiberG: 2.1,
    saltG: 1.1,
    sodiumMg: 440,
  },
  servingSize: '100g',
  netQuantity: '120g',
  allergens: ['Gluten', 'Soy'],
  additives: ['E322', 'E102', 'E211'],
  dietaryTags: [],
  source: 'Open Food Facts (ODbL-1.0)',
  license: 'ODbL-1.0',
  verificationStatus: 'verified',
  dataQualityScore: 92,
  missingFields: [],
  lastUpdated: '2026-12-01T00:00:00Z',
};

describe('offlinePipeline integration', () => {
  it('builds a full explainable FoodScan offline including personal allergy alerts', () => {
    const scan = buildOfflineScanFromProduct(chocolateCookie, {
      userId: 'user-1',
      userAllergies: ['Soy'],
      dietaryPreferences: ['Gluten-Free'],
      analysisSource: 'local_database',
    });

    expect(scan.productName).toBe(chocolateCookie.productName);
    expect(scan.healthScore).toBeLessThan(45);
    expect(scan.suitability.forChildren).toBe(false);
    expect(scan.suitability.forDiabetics).toBe(false);
    expect(scan.artificialColors.length).toBeGreaterThan(0);
    expect(scan.preservatives.length).toBeGreaterThan(0);
    expect(scan.warnings.some((w) => w.includes('PERSONAL ALLERGY ALERT (Soy)'))).toBe(true);
    expect(scan.alternatives.length).toBeGreaterThan(0);
  });

  it('compares two products deterministically offline and selects healthier winner', () => {
    const oatsScan = buildOfflineScanFromProduct(rolledOats, { userId: 'user-1' });
    const cookieScan = buildOfflineScanFromProduct(chocolateCookie, { userId: 'user-1' });

    const comparison = compareProductsOfflineFirst(cookieScan, oatsScan);

    expect(comparison.winner).toBe('B');
    expect(comparison.headline).toContain(rolledOats.productName);
    expect(comparison.keyDifferences.length).toBeGreaterThan(2);
    expect(comparison.recommendation).toContain(rolledOats.productName);
  });

  it('answers grounded nutrition, diabetes, kid, swap, additive, and allergen questions offline', () => {
    const cookieScanWithAllergy = buildOfflineScanFromProduct(chocolateCookie, {
      userId: 'user-1',
      userAllergies: ['Gluten'],
    });
    const cookieScan = buildOfflineScanFromProduct(chocolateCookie, {
      userId: 'user-1',
    });

    const allergyGuardAnswer = askProductQuestionOfflineFirst(cookieScanWithAllergy, 'Is this safe to eat for kids?');
    const kidAnswer = askProductQuestionOfflineFirst(cookieScan, 'Is this good for children?');
    const diabetesAnswer = askProductQuestionOfflineFirst(cookieScan, 'How is the glycemic sugar profile for diabetics?');
    const weightAnswer = askProductQuestionOfflineFirst(cookieScan, 'Is it good for weight loss?');
    const swapAnswer = askProductQuestionOfflineFirst(cookieScan, 'What is a healthier swap?');
    const additiveAnswer = askProductQuestionOfflineFirst(cookieScan, 'What additives are inside?');
    const allergenAnswer = askProductQuestionOfflineFirst(cookieScan, 'Does it contain gluten or allergens?');
    const saltAnswer = askProductQuestionOfflineFirst(cookieScan, 'How much salt or sodium?');
    const generalAnswer = askProductQuestionOfflineFirst(cookieScan, 'Summarize this food');

    expect(allergyGuardAnswer).toContain('Allergy Alert');
    expect(kidAnswer).toContain('Caution advised');
    expect(diabetesAnswer).toContain('37g');
    expect(weightAnswer).toContain('495 kcal');
    expect(swapAnswer).toContain('Wholegrain Digestive');
    expect(additiveAnswer.toLowerCase()).toContain('additive');
    expect(allergenAnswer).toContain('Gluten');
    expect(saltAnswer).toContain('1.1g');
    expect(generalAnswer).toContain(cookieScan.productName);
  });

  it('computes daily reference percentages and dietary compatibility accurately', () => {
    const t = TRANSLATIONS.English;
    const oatsScan = buildOfflineScanFromProduct(rolledOats, { userId: 'user-1' });
    const cookieScan = buildOfflineScanFromProduct(chocolateCookie, { userId: 'user-1' });

    const refs = buildDailyReferences(oatsScan, t);
    expect(refs).toHaveLength(6);
    const sugarRef = refs.find((r) => r.key === 'sugar');
    expect(sugarRef?.numeric).toBe(1);
    expect(sugarRef?.percent).toBe(4);

    const dietMatches = evaluateDietaryMatches(
      cookieScan,
      ['Diabetic-Friendly', 'Gluten-Free', 'Nut-Free'],
      t
    );
    const diabetic = dietMatches.find((d) => d.key === 'Diabetic-Friendly');
    const glutenFree = dietMatches.find((d) => d.key === 'Gluten-Free');
    const nutFree = dietMatches.find((d) => d.key === 'Nut-Free');

    expect(diabetic?.compatible).toBe(false);
    expect(glutenFree?.compatible).toBe(false);
    expect(nutFree?.compatible).toBe(true);
  });
});
