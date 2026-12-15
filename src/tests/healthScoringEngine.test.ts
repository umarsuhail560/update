import { describe, expect, it } from 'vitest';
import {
  calculateExplainableHealthScore,
  SCORING_FORMULA_VERSION,
} from '../engine/healthScoringEngine';

describe('healthScoringEngine', () => {
  it('produces identical deterministic score across repeated calls for whole-food product', () => {
    const input = {
      nutrition: {
        caloriesKcal: 370,
        proteinG: 13.5,
        fatG: 6.5,
        saturatedFatG: 1.1,
        carbohydratesG: 66,
        sugarG: 1.2,
        fiberG: 10.2,
        saltG: 0.02,
        sodiumMg: 8,
      },
      ingredients: ['100% Wholegrain Rolled Oats'],
      additives: [],
      category: 'Breakfast Cereals',
    };

    const run1 = calculateExplainableHealthScore(input);
    const run2 = calculateExplainableHealthScore(input);

    expect(run1).toEqual(run2);
    expect(run1.formulaVersion).toBe(SCORING_FORMULA_VERSION);
    expect(run1.score).toBeGreaterThanOrEqual(85);
    expect(run1.grade).toMatch(/A\+|A/);
    expect(run1.completeness.insufficientData).toBe(false);
  });

  it('penalizes high sugar, saturated fat, salt, and high-concern additives transparently', () => {
    const junkSnack = calculateExplainableHealthScore({
      nutrition: {
        caloriesKcal: 530,
        proteinG: 3,
        fatG: 31,
        saturatedFatG: 14,
        carbohydratesG: 58,
        sugarG: 36,
        fiberG: 1,
        saltG: 2.2,
        sodiumMg: 880,
      },
      ingredients: ['Sugar', 'Palm Oil', 'Tartrazine E102', 'Sodium Nitrite E250'],
      additives: ['E102', 'E250'],
      category: 'Chips & Snacks',
    });

    expect(junkSnack.score).toBeLessThan(35);
    expect(['D', 'E']).toContain(junkSnack.grade);
    expect(junkSnack.negativePoints.total).toBeGreaterThan(40);
    expect(junkSnack.additivePenalty.penalty).toBeGreaterThan(0);
    expect(junkSnack.explanation.length).toBeGreaterThan(3);
  });

  it('flags incomplete nutrition records honestly without inventing missing nutrients', () => {
    const partial = calculateExplainableHealthScore({
      nutrition: {
        caloriesKcal: 210,
        proteinG: null,
        fatG: null,
        saturatedFatG: null,
        carbohydratesG: null,
        sugarG: null,
        fiberG: null,
        saltG: null,
        sodiumMg: null,
      },
      ingredients: ['Unfamiliar Local Spice Blend'],
      additives: [],
    });

    expect(partial.completeness.insufficientData).toBe(true);
    expect(partial.completeness.missingFields).toEqual(
      expect.arrayContaining(['sugar', 'saturatedFat', 'salt', 'protein', 'fiber'])
    );
    expect(partial.explanation.some((line) => line.includes('Incomplete nutrition data'))).toBe(true);
  });
});
