import { describe, expect, it } from 'vitest';
import { analyzeIngredientsAndAllergens } from '../engine/ingredientAnalyzer';

describe('ingredientAnalyzer', () => {
  it('triggers personal allergy alerts from declared allergens and ingredient text', () => {
    const report = analyzeIngredientsAndAllergens(
      {
        ingredients: ['Roasted Peanuts', 'Sugar', 'Whey Powder', 'Soy Lecithin (E322)'],
        ingredientsText: 'Roasted Peanuts, Sugar, Whey Powder, Soy Lecithin (E322)',
        allergens: ['Peanuts', 'Soy'],
        additives: ['E322'],
        nutrition: {
          caloriesKcal: 540,
          proteinG: 20,
          fatG: 32,
          saturatedFatG: 6,
          carbohydratesG: 38,
          sugarG: 16,
          fiberG: 5,
          saltG: 0.4,
          sodiumMg: 160,
        },
      },
      ['Peanuts', 'Milk / Dairy'],
      ['Vegan', 'Nut-Free']
    );

    expect(report.confirmedAllergens).toContain('Peanuts');
    expect(report.confirmedAllergens).toContain('Milk / Dairy');
    expect(report.personalAllergyAlerts.map((a) => a.allergen)).toEqual(
      expect.arrayContaining(['Peanuts', 'Milk / Dairy'])
    );
    expect(report.dietarySummary.some((s) => s.includes('Vegan: Caution'))).toBe(true);
    expect(report.dietarySummary.some((s) => s.includes('Nut-Free: Caution'))).toBe(true);
  });

  it('keeps unfamiliar ingredients unclassified rather than falsely marking them harmful', () => {
    const report = analyzeIngredientsAndAllergens(
      {
        ingredients: ['Organic Himalayan Shatavari Root Extract', 'Water'],
        allergens: [],
        additives: [],
        nutrition: {
          caloriesKcal: 20,
          proteinG: 0.5,
          fatG: 0,
          saturatedFatG: 0,
          carbohydratesG: 4,
          sugarG: 1,
          fiberG: 1,
          saltG: 0,
          sodiumMg: 0,
        },
      },
      [],
      []
    );

    const exotic = report.analyzedIngredients.find((i) =>
      i.name.includes('Shatavari')
    );
    expect(exotic).toBeDefined();
    expect(exotic?.riskTier).toBe('unclassified');
    expect(exotic?.isAdditive).toBe(false);
    expect(report.potentialIngredientConcerns).toHaveLength(0);
  });
});
