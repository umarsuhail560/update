import { lookupIngredientReference } from '../data/ingredientDatabase';
import {
  GradeType,
  HealthScoreBreakdown,
  ProductNutrition,
  RiskLevelType,
} from '../types';

export const SCORING_FORMULA_VERSION = 'NutriScan-FSA-NOVA v1.0';

/**
 * Deterministic, explainable health scoring engine based on per-100g/100ml nutrition
 * and transparent additive penalties. Never invents missing nutrition fields and never
 * generates random scores.
 */
export function calculateExplainableHealthScore(input: {
  nutrition: ProductNutrition;
  ingredients: string[];
  additives: string[];
  category?: string;
}): HealthScoreBreakdown {
  const n = input.nutrition;
  const explanation: string[] = [];
  const missingFields: string[] = [];

  if (n.caloriesKcal === null) missingFields.push('calories');
  if (n.sugarG === null) missingFields.push('sugar');
  if (n.saturatedFatG === null) missingFields.push('saturatedFat');
  if (n.saltG === null) missingFields.push('salt');
  if (n.proteinG === null) missingFields.push('protein');
  if (n.fiberG === null) missingFields.push('fiber');

  const availableCoreCount = 6 - missingFields.length;
  const completenessPercent = Math.round((availableCoreCount / 6) * 100);
  const insufficientData = availableCoreCount < 3;

  const baseScore = 70;
  explanation.push(`Base reference score: ${baseScore}/100 (${SCORING_FORMULA_VERSION}).`);

  // Negative nutritional points (capped per nutrient)
  let sugarPts = 0;
  if (n.sugarG !== null) {
    if (n.sugarG > 30) sugarPts = 25;
    else if (n.sugarG > 20) sugarPts = 20;
    else if (n.sugarG > 12.5) sugarPts = 14;
    else if (n.sugarG > 5) sugarPts = 7;
    if (sugarPts > 0) explanation.push(`-${sugarPts} pts for sugar (${n.sugarG}g per 100g/ml).`);
  }

  let satFatPts = 0;
  if (n.saturatedFatG !== null) {
    if (n.saturatedFatG > 12) satFatPts = 15;
    else if (n.saturatedFatG > 7) satFatPts = 11;
    else if (n.saturatedFatG > 3.5) satFatPts = 6;
    else if (n.saturatedFatG > 1.5) satFatPts = 2;
    if (satFatPts > 0) explanation.push(`-${satFatPts} pts for saturated fat (${n.saturatedFatG}g).`);
  }

  let sodiumPts = 0;
  if (n.saltG !== null) {
    if (n.saltG > 2.0) sodiumPts = 15;
    else if (n.saltG > 1.2) sodiumPts = 10;
    else if (n.saltG > 0.6) sodiumPts = 5;
    else if (n.saltG > 0.3) sodiumPts = 2;
    if (sodiumPts > 0) explanation.push(`-${sodiumPts} pts for salt (${n.saltG}g).`);
  }

  let calPts = 0;
  if (n.caloriesKcal !== null) {
    if (n.caloriesKcal > 500) calPts = 12;
    else if (n.caloriesKcal > 400) calPts = 8;
    else if (n.caloriesKcal > 280) calPts = 4;
    if (calPts > 0) explanation.push(`-${calPts} pts for high energy density (${n.caloriesKcal} kcal).`);
  }

  const totalNegative = sugarPts + satFatPts + sodiumPts + calPts;

  // Positive nutritional points
  let proteinPts = 0;
  if (n.proteinG !== null) {
    if (n.proteinG >= 12) proteinPts = 14;
    else if (n.proteinG >= 8) proteinPts = 10;
    else if (n.proteinG >= 4) proteinPts = 5;
    if (proteinPts > 0) explanation.push(`+${proteinPts} pts for protein content (${n.proteinG}g).`);
  }

  let fiberPts = 0;
  if (n.fiberG !== null) {
    if (n.fiberG >= 8) fiberPts = 14;
    else if (n.fiberG >= 4.5) fiberPts = 10;
    else if (n.fiberG >= 2) fiberPts = 5;
    if (fiberPts > 0) explanation.push(`+${fiberPts} pts for dietary fiber (${n.fiberG}g).`);
  }

  // Additive & ultra-processing penalty
  const flaggedAdditives: string[] = [];
  let highConcernCount = 0;
  let moderateCautionCount = 0;
  let wholeFoodMatches = 0;

  const combinedTokens = Array.from(new Set([...input.ingredients, ...input.additives]));
  for (const token of combinedTokens) {
    const ref = lookupIngredientReference(token);
    if (!ref) continue;
    if (ref.categoryType === 'wholefood') {
      wholeFoodMatches++;
    }
    if (ref.riskTier === 'high_concern') {
      highConcernCount++;
      flaggedAdditives.push(ref.eNumber ? `${token} (${ref.eNumber})` : token);
    } else if (ref.riskTier === 'moderate_caution' && ref.isAdditive) {
      moderateCautionCount++;
      flaggedAdditives.push(ref.eNumber ? `${token} (${ref.eNumber})` : token);
    }
  }

  const uniqueFlagged = Array.from(new Set(flaggedAdditives));
  const additivePenaltyVal = Math.min(18, highConcernCount * 4 + Math.round(moderateCautionCount * 1.5));
  if (additivePenaltyVal > 0) {
    explanation.push(
      `-${additivePenaltyVal} pts additive/processing penalty (${highConcernCount} high-concern, ${moderateCautionCount} moderate-caution items).`
    );
  }

  let wholeFoodBonus = 0;
  if (wholeFoodMatches >= 1 && highConcernCount === 0) {
    wholeFoodBonus = Math.min(8, wholeFoodMatches * 4);
    explanation.push(`+${wholeFoodBonus} pts for whole-food ingredients with zero high-concern additives.`);
  }

  const totalPositive = proteinPts + fiberPts + wholeFoodBonus;

  const rawScore = baseScore - totalNegative + totalPositive - additivePenaltyVal;
  const finalScore = Math.max(0, Math.min(100, Math.round(rawScore)));

  let grade: GradeType = 'E';
  if (finalScore >= 90) grade = 'A+';
  else if (finalScore >= 75) grade = 'A';
  else if (finalScore >= 60) grade = 'B';
  else if (finalScore >= 45) grade = 'C';
  else if (finalScore >= 30) grade = 'D';

  let riskLevel: RiskLevelType = 'Avoid Frequently';
  if (finalScore >= 80) riskLevel = 'Very Healthy';
  else if (finalScore >= 60) riskLevel = 'Healthy';
  else if (finalScore >= 45) riskLevel = 'Moderate';
  else if (finalScore >= 30) riskLevel = 'Unhealthy';

  if (insufficientData) {
    explanation.push(
      `Incomplete nutrition data (${completenessPercent}% available). Missing fields (${missingFields.join(', ')}) were not fabricated.`
    );
  }

  return {
    score: finalScore,
    grade,
    riskLevel,
    baseScore,
    negativePoints: {
      sugar: sugarPts,
      saturatedFat: satFatPts,
      sodium: sodiumPts,
      calories: calPts,
      total: totalNegative,
    },
    positivePoints: {
      protein: proteinPts,
      fiber: fiberPts,
      wholeFoodBonus,
      total: totalPositive,
    },
    additivePenalty: {
      count: uniqueFlagged.length,
      penalty: additivePenaltyVal,
      flaggedAdditives: uniqueFlagged,
    },
    completeness: {
      percent: completenessPercent,
      missingFields,
      insufficientData,
    },
    explanation,
    formulaVersion: SCORING_FORMULA_VERSION,
  };
}
