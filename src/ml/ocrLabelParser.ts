import { ProductNutrition } from '../types';
import { isValidGS1Barcode, parseIngredientsList } from '../utils/catalogUtils';

export interface ParsedOCRLabel {
  rawText: string;
  detectedBarcode: string | null;
  servingSize: string | null;
  nutrition: ProductNutrition;
  ingredients: string[];
  ingredientsText: string;
  keywords: string[];
  extractedNutrientCount: number;
}

function matchNumberAfter(text: string, regex: RegExp): number | null {
  const m = text.match(regex);
  if (!m || !m[1]) return null;
  const val = parseFloat(m[1].replace(',', '.'));
  return Number.isFinite(val) && val >= 0 ? Math.round(val * 100) / 100 : null;
}

/**
 * Deterministic parser for printed packaged-food nutrition facts and ingredient lists
 * extracted via offline OCR (Tesseract.js). Never invents missing fields.
 */
export function parseNutritionAndIngredientsFromOCR(rawText: string): ParsedOCRLabel {
  const normalized = String(rawText || '')
    .replace(/\r/g, '\n')
    .replace(/[|]/g, ' ')
    .replace(/\u00a0/g, ' ');

  const lower = normalized.toLowerCase();

  // 1. Detect valid GS1 barcode digits printed on label
  let detectedBarcode: string | null = null;
  const digitRuns = normalized.match(/\b\d{8,14}\b/g) || [];
  for (const run of digitRuns) {
    if (isValidGS1Barcode(run)) {
      detectedBarcode = run;
      break;
    }
  }

  // 2. Serving size
  let servingSize: string | null = null;
  const servingMatch = normalized.match(/serving\s*size\s*[:\-]?\s*([^\n]{2,30})/i) ||
    normalized.match(/per\s*(100\s*g|100\s*ml|\d+\s*g|\d+\s*ml)/i);
  if (servingMatch && servingMatch[1]) {
    servingSize = servingMatch[1].trim().slice(0, 32);
  }

  // 3. Nutrition values
  let caloriesKcal =
    matchNumberAfter(lower, /(?:calories|energy)\s*[:\-]?\s*(\d{1,4}(?:[.,]\d+)?)\s*kcal/i);
  if (caloriesKcal === null) {
    const kj = matchNumberAfter(lower, /(?:calories|energy)\s*[:\-]?\s*(\d{2,4}(?:[.,]\d+)?)\s*kj/i);
    if (kj !== null) caloriesKcal = Math.round(kj / 4.184);
  }
  if (caloriesKcal === null) {
    caloriesKcal = matchNumberAfter(lower, /calories\s*[:\-]?\s*(\d{1,4}(?:[.,]\d+)?)/i);
  }

  const proteinG = matchNumberAfter(lower, /protein[s]?\s*[:\-]?\s*(\d{1,3}(?:[.,]\d+)?)\s*g?/i);
  const fatG = matchNumberAfter(lower, /(?:total\s*fat|fat)\s*[:\-]?\s*(\d{1,3}(?:[.,]\d+)?)\s*g?/i);
  const saturatedFatG = matchNumberAfter(lower, /(?:saturated\s*fat|saturates)\s*[:\-]?\s*(\d{1,3}(?:[.,]\d+)?)\s*g?/i);
  const carbohydratesG = matchNumberAfter(lower, /(?:total\s*carbohydrate[s]?|carbohydrates?)\s*[:\-]?\s*(\d{1,3}(?:[.,]\d+)?)\s*g?/i);
  const sugarG = matchNumberAfter(lower, /(?:total\s*sugars?|of\s*which\s*sugars?|sugars?)\s*[:\-]?\s*(\d{1,3}(?:[.,]\d+)?)\s*g?/i);
  const fiberG = matchNumberAfter(lower, /(?:dietary\s*fib(?:er|re)|fib(?:er|re))\s*[:\-]?\s*(\d{1,3}(?:[.,]\d+)?)\s*g?/i);

  let saltG = matchNumberAfter(lower, /\bsalt\s*[:\-]?\s*(\d{1,2}(?:[.,]\d+)?)\s*g?/i);
  const sodiumMg = matchNumberAfter(lower, /\bsodium\s*[:\-]?\s*(\d{1,4}(?:[.,]\d+)?)\s*(?:mg)?/i);
  if (saltG === null && sodiumMg !== null) {
    saltG = Math.round((sodiumMg * 2.5) / 10) / 100;
  }

  const nutrition: ProductNutrition = {
    caloriesKcal,
    proteinG,
    fatG,
    saturatedFatG,
    carbohydratesG,
    sugarG,
    fiberG,
    saltG,
    sodiumMg: sodiumMg ?? (saltG !== null ? Math.round(saltG * 400) : null),
  };

  const extractedNutrientCount = [
    caloriesKcal,
    proteinG,
    fatG,
    saturatedFatG,
    carbohydratesG,
    sugarG,
    fiberG,
    saltG,
  ].filter((v) => v !== null).length;

  // 4. Ingredients block extraction
  let ingredientsText = '';
  const ingMatch = normalized.match(/ingredients?\s*[:\-]\s*([\s\S]{5,800})/i);
  if (ingMatch && ingMatch[1]) {
    ingredientsText = ingMatch[1]
      .split(/\n(?:nutrition|allergen|storage|manufactured|best\s*before|net\s*w)/i)[0]
      .replace(/\n+/g, ' ')
      .trim();
  }
  const ingredients = parseIngredientsList(ingredientsText);

  // 5. Keyword tokens for catalog matching
  const stop = new Set([
    'nutrition', 'facts', 'ingredients', 'serving', 'size', 'calories', 'energy',
    'protein', 'carbohydrate', 'carbohydrates', 'sugars', 'total', 'fat', 'saturated',
    'sodium', 'salt', 'fiber', 'fibre', 'contains', 'manufactured', 'packed',
  ]);
  const words = lower.match(/[a-z]{3,20}/g) || [];
  const keywords = Array.from(new Set(words.filter((w) => !stop.has(w)))).slice(0, 30);

  return {
    rawText: normalized,
    detectedBarcode,
    servingSize,
    nutrition,
    ingredients,
    ingredientsText,
    keywords,
    extractedNutrientCount,
  };
}

export async function runOfflineOCR(imageDataUrl: string): Promise<{
  text: string;
  confidence: number;
  parsed: ParsedOCRLabel;
}> {
  const { createWorker } = await import('tesseract.js');
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const hasOrigin = origin.startsWith('http');

  const workerOptions = hasOrigin
    ? {
        workerPath: `${origin}/tesseract/worker.min.js`,
        workerBlobURL: false,
        corePath: `${origin}/tesseract/tesseract-core-lstm.wasm.js`,
        langPath: `${origin}/tesseract`,
        gzip: true,
      }
    : undefined;

  const worker = await createWorker('eng', 1, workerOptions);
  try {
    const result = await worker.recognize(imageDataUrl);
    const text = result.data?.text || '';
    const confidence = Math.round((result.data?.confidence || 0) * 100) / 100;
    const parsed = parseNutritionAndIngredientsFromOCR(text);
    return { text, confidence, parsed };
  } finally {
    await worker.terminate();
  }
}
