import { describe, expect, it } from 'vitest';
import { parseNutritionAndIngredientsFromOCR } from '../ml/ocrLabelParser';

describe('ocrLabelParser', () => {
  it('extracts nutrition facts, converts kJ to kcal and sodium mg to salt g, and parses GS1 barcode & ingredients', () => {
    const sampleOcr = `
      WHOLEGRAIN OAT BISCUITS
      Barcode: 8901063150218
      Serving size: 30g
      Energy: 1883 kJ
      Protein: 7.5g
      Total Fat: 16.2g
      Saturated Fat: 4.1g
      Total Carbohydrate: 66.0g
      Total Sugars: 14.5g
      Dietary Fiber: 5.8g
      Sodium: 320 mg
      Ingredients: Wholegrain oats, whole wheat flour, sugar, sunflower oil, baking soda (E500), salt.
      Allergen information: Contains wheat and oats.
    `;

    const parsed = parseNutritionAndIngredientsFromOCR(sampleOcr);
    expect(parsed.detectedBarcode).toBe('8901063150218');
    expect(parsed.servingSize).toContain('30g');
    expect(parsed.nutrition.caloriesKcal).toBe(450); // 1883 / 4.184 ≈ 450
    expect(parsed.nutrition.proteinG).toBe(7.5);
    expect(parsed.nutrition.sugarG).toBe(14.5);
    expect(parsed.nutrition.fiberG).toBe(5.8);
    expect(parsed.nutrition.sodiumMg).toBe(320);
    expect(parsed.nutrition.saltG).toBe(0.8); // 320 * 2.5 / 1000 = 0.8
    expect(parsed.ingredients.length).toBeGreaterThanOrEqual(5);
    expect(parsed.extractedNutrientCount).toBe(8);
  });

  it('leaves missing fields null without inventing numbers', () => {
    const sparse = parseNutritionAndIngredientsFromOCR('Protein: 10g\nIngredients: Milk solids, cocoa');
    expect(sparse.nutrition.proteinG).toBe(10);
    expect(sparse.nutrition.caloriesKcal).toBeNull();
    expect(sparse.nutrition.sugarG).toBeNull();
    expect(sparse.detectedBarcode).toBeNull();
  });
});
