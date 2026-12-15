import { CatalogProduct, FoodCategory, FoodScan, MLPredictionSummary } from '../types';
import { cleanBarcodeDigits, FOOD_CATEGORIES, isValidGS1Barcode, normalizeCatalogProduct } from '../utils/catalogUtils';
import {
  lookupProductByBarcodeOffline,
  matchCatalogProductsByVisualAndText,
  searchProductsOffline,
} from '../db/localFoodDb';
import { buildOfflineScanFromProduct } from '../engine/productToScanConverter';
import { parseNutritionAndIngredientsFromOCR, runOfflineOCR } from './ocrLabelParser';
import { compressImageDataUrl } from '../utils/imageUtils';

let mobilenetModelPromise: Promise<any> | null = null;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function getMobileNetModel() {
  if (!mobilenetModelPromise) {
    mobilenetModelPromise = (async () => {
      const tf = await import('@tensorflow/tfjs');
      await tf.ready();
      const mobilenet = await import('@tensorflow-models/mobilenet');
      // Lightweight alpha=0.50 MobileNetV2 optimized for mobile RAM & fast startup
      return mobilenet.load({ version: 2, alpha: 0.5 });
    })();
  }
  try {
    return await withTimeout(mobilenetModelPromise, 4500, 'MobileNet load');
  } catch (err) {
    mobilenetModelPromise = null;
    throw err;
  }
}

/**
 * Offline on-device barcode extraction from an uploaded/captured photo.
 * Uses native BarcodeDetector first (zero latency), then Html5Qrcode ZXing decoder.
 */
async function detectBarcodeFromImageOffline(dataUrl: string, imgEl?: HTMLImageElement): Promise<string | null> {
  // 1. Native Chromium/Android BarcodeDetector if available
  try {
    const BD = (window as any).BarcodeDetector;
    if (BD && imgEl) {
      const detector = new BD({
        formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'itf'],
      });
      const codes = await detector.detect(imgEl);
      for (const c of codes || []) {
        const digits = cleanBarcodeDigits(c.rawValue || '');
        if (digits.length >= 8 && isValidGS1Barcode(digits)) {
          return digits;
        }
      }
    }
  } catch {
    // ignore unsupported format
  }

  // 2. Offline ZXing decoder bundled inside html5-qrcode
  try {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    const file = new File([blob], 'capture.jpg', { type: blob.type || 'image/jpeg' });
    const { Html5Qrcode } = await import('html5-qrcode');
    const tempId = `off-scan-${Date.now()}`;
    const host = document.createElement('div');
    host.id = tempId;
    host.style.display = 'none';
    document.body.appendChild(host);
    try {
      const qr = new Html5Qrcode(tempId, false);
      const decoded = await qr.scanFile(file, false);
      await qr.clear();
      const digits = cleanBarcodeDigits(decoded || '');
      if (digits.length >= 8) {
        return digits;
      }
    } finally {
      host.remove();
    }
  } catch {
    // no barcode visible in photo
  }

  return null;
}

const IMAGENET_TO_FOOD_CATEGORY: Array<{ pattern: RegExp; category: FoodCategory; weight: number }> = [
  { pattern: /\b(cookie|biscuit|cracker|wafer|pretzel|shortbread|bakery)\b/i, category: 'Biscuits & Cookies', weight: 0.85 },
  { pattern: /\b(bag|packet|chips|crisp|popcorn|snack|corn)\b/i, category: 'Chips & Snacks', weight: 0.78 },
  { pattern: /\b(chocolate|candy|confection|truffle|caramel|ice cream|cocoa)\b/i, category: 'Chocolates & Confectionery', weight: 0.88 },
  { pattern: /\b(milk|yogurt|butter|cheese|cream|carton|jug|dairy)\b/i, category: 'Milk & Dairy', weight: 0.85 },
  { pattern: /\b(juice|soda|pop bottle|water bottle|beer|cola|cup|espresso|tea|drink|can)\b/i, category: 'Juices & Beverages', weight: 0.82 },
  { pattern: /\b(spaghetti|pasta|noodle|macaroni|ramen|soup bowl|carbonara)\b/i, category: 'Noodles & Pasta', weight: 0.88 },
  { pattern: /\b(cereal|oat|granola|porridge|bowl|grain|cornflake)\b/i, category: 'Breakfast Cereals', weight: 0.80 },
  { pattern: /\b(jar|honey|jam|butter|peanut|spread|dip)\b/i, category: 'Sauces & Spreads', weight: 0.78 },
  { pattern: /\b(granola bar|energy bar|protein)\b/i, category: 'Protein & Bars', weight: 0.82 },
  { pattern: /\b(bread|loaf|bagel|bun|croissant|toast|dough|bakery)\b/i, category: 'Bread & Bakery', weight: 0.88 },
  { pattern: /\b(ketchup|sauce|bottle|mustard|vinegar|spice|pepper|salt)\b/i, category: 'Condiments & Spices', weight: 0.78 },
];

const OCR_CATEGORY_HINTS: Array<{ pattern: RegExp; category: FoodCategory }> = [
  { pattern: /\b(biscuit|cookie|creme|cracker|rusk|digestive|oreo|parle)\b/i, category: 'Biscuits & Cookies' },
  { pattern: /\b(chips|crisps|namkeen|bhujia|salted|masala|nachos|popcorn|lays|pringles)\b/i, category: 'Chips & Snacks' },
  { pattern: /\b(chocolate|cocoa|cacao|truffle|praline|caramel|wafer|snickers|lindt|kitkat)\b/i, category: 'Chocolates & Confectionery' },
  { pattern: /\b(milk|yogurt|yoghurt|curd|butter|cheese|paneer|dairy|oat drink|chobani|amul|alpro)\b/i, category: 'Milk & Dairy' },
  { pattern: /\b(juice|beverage|carbonated|cola|sparkling|drink|nectar|caffeine|taurine|pepsi|sprite|tropicana)\b/i, category: 'Juices & Beverages' },
  { pattern: /\b(noodles|pasta|spaghetti|macaroni|vermicelli|ramen|semolina|maggi|barilla)\b/i, category: 'Noodles & Pasta' },
  { pattern: /\b(oats|cereal|corn flakes|muesli|granola|wheat biscuits|quaker|kellogg|weetabix|saffola)\b/i, category: 'Breakfast Cereals' },
  { pattern: /\b(spread|hazelnut|peanut butter|almond butter|jam|mayonnaise|nutella)\b/i, category: 'Sauces & Spreads' },
  { pattern: /\b(protein bar|granola bar|energy bar|whey|kind|nature valley)\b/i, category: 'Protein & Bars' },
  { pattern: /\b(bread|loaf|bun|toast|tortilla|croissant)\b/i, category: 'Bread & Bakery' },
  { pattern: /\b(ketchup|sauce|masala|seasoning|vinegar|mustard|spice|heinz|kissan)\b/i, category: 'Condiments & Spices' },
];

function inferCategoryFromSignals(
  mobileNetPredictions: Array<{ className: string; probability: number }>,
  ocrText: string
): {
  predictedCategory: FoodCategory | null;
  categoryConfidence: number;
  topCategories: Array<{ category: FoodCategory; confidence: number }>;
} {
  const scores = new Map<FoodCategory, number>();
  for (const cat of FOOD_CATEGORIES) {
    scores.set(cat, 0);
  }

  for (const pred of mobileNetPredictions) {
    for (const rule of IMAGENET_TO_FOOD_CATEGORY) {
      if (rule.pattern.test(pred.className)) {
        scores.set(
          rule.category,
          (scores.get(rule.category) || 0) + pred.probability * rule.weight
        );
      }
    }
  }

  const lowerOcr = ocrText.toLowerCase();
  for (const hint of OCR_CATEGORY_HINTS) {
    if (hint.pattern.test(lowerOcr)) {
      scores.set(hint.category, (scores.get(hint.category) || 0) + 0.45);
    }
  }

  const ranked = Array.from(scores.entries())
    .map(([category, score]) => ({
      category,
      confidence: Math.min(0.96, Math.round(score * 100) / 100),
    }))
    .filter((x) => x.confidence > 0.05)
    .sort((a, b) => b.confidence - a.confidence);

  if (ranked.length === 0) {
    return {
      predictedCategory: null,
      categoryConfidence: 0,
      topCategories: [],
    };
  }

  return {
    predictedCategory: ranked[0].category,
    categoryConfidence: ranked[0].confidence,
    topCategories: ranked.slice(0, 3),
  };
}

function loadImageElement(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = dataUrl;
  });
}

export interface OfflineImageAnalysisOutcome {
  scan: FoodScan | null;
  mlSummary: MLPredictionSummary;
  candidateProducts: CatalogProduct[];
  ocrRawText: string;
  exactIdentified: boolean;
  needsMoreInfoReason?: string;
}

/**
 * Full on-device ML + OCR + Photo Barcode + Local IndexedDB identification pipeline.
 * Works 100% offline with zero paid AI API calls.
 */
export async function analyzeProductImageOffline(
  rawImageDataUrl: string,
  options: {
    userId: string;
    userAllergies?: string[];
    dietaryPreferences?: string[];
    userPrompt?: string;
  }
): Promise<OfflineImageAnalysisOutcome> {
  const start = performance.now();
  const compressedImage = await compressImageDataUrl(rawImageDataUrl, 960, 0.82);

  let imgEl: HTMLImageElement | undefined;
  try {
    imgEl = await loadImageElement(compressedImage);
  } catch {
    // ignore DOM load failure
  }

  // Task 0: Attempt direct barcode decoding from the photo first (100% offline ZXing + BarcodeDetector)
  const photoBarcode = await detectBarcodeFromImageOffline(compressedImage, imgEl);
  if (photoBarcode) {
    const exactByPhotoCode = await lookupProductByBarcodeOffline(photoBarcode);
    if (exactByPhotoCode) {
      const scan = buildOfflineScanFromProduct(exactByPhotoCode, {
        userId: options.userId,
        userAllergies: options.userAllergies,
        dietaryPreferences: options.dietaryPreferences,
        analysisSource: 'offline_ml',
        imageOverride: compressedImage,
      });
      const mlSummary: MLPredictionSummary = {
        predictedCategory: exactByPhotoCode.category,
        categoryConfidence: 0.98,
        topCategories: [{ category: exactByPhotoCode.category, confidence: 0.98 }],
        exactMatchConfidence: 0.99,
        matchedProductId: exactByPhotoCode.id,
        ocrUsed: false,
        ocrConfidence: 0,
        inferenceTimeMs: Math.round(performance.now() - start),
        modelUsed: 'On-Device Barcode Decoder + Local IndexedDB',
        honestNote: `Decoded barcode ${photoBarcode} directly from photo and matched in local database.`,
      };
      scan.mlPrediction = mlSummary;
      return {
        scan,
        mlSummary,
        candidateProducts: [exactByPhotoCode],
        ocrRawText: `Detected Barcode: ${photoBarcode}`,
        exactIdentified: true,
      };
    }
  }

  let mobileNetPredictions: Array<{ className: string; probability: number }> = [];
  let modelUsed = 'MobileNetV2 (TF.js On-Device) + Local Tesseract OCR';

  // Run MobileNetV2 classification on-device with fast timeout so offline mode never hangs
  try {
    if (imgEl) {
      const model = await getMobileNetModel();
      mobileNetPredictions = await withTimeout(model.classify(imgEl, 5), 4000, 'MobileNet classify');
    }
  } catch (err) {
    console.warn('[OnDeviceML] MobileNet inference skipped/offline:', err);
    modelUsed = 'Local Tesseract.js Offline OCR + IndexedDB Matcher';
  }

  // Run local offline OCR to read printed product name, brand, barcode, ingredients & nutrition table
  let ocrText = options.userPrompt ? `${options.userPrompt}\n` : '';
  let ocrConfidence = 0;
  let parsedOcr = parseNutritionAndIngredientsFromOCR(ocrText);

  try {
    const ocrResult = await withTimeout(runOfflineOCR(compressedImage), 22000, 'Local OCR');
    ocrText = `${ocrText}${ocrResult.text}`.trim();
    ocrConfidence = ocrResult.confidence;
    parsedOcr = parseNutritionAndIngredientsFromOCR(ocrText);
  } catch (err) {
    console.warn('[OfflineOCR] Tesseract OCR skipped/fallback:', err);
  }

  // Task A: Category classification
  const { predictedCategory, categoryConfidence, topCategories } = inferCategoryFromSignals(
    mobileNetPredictions,
    ocrText
  );

  // Task C: If OCR detected a valid printed barcode, perform exact lookup in IndexedDB
  if (parsedOcr.detectedBarcode) {
    const exactByCode = await lookupProductByBarcodeOffline(parsedOcr.detectedBarcode);
    if (exactByCode) {
      const scan = buildOfflineScanFromProduct(exactByCode, {
        userId: options.userId,
        userAllergies: options.userAllergies,
        dietaryPreferences: options.dietaryPreferences,
        analysisSource: 'offline_ml',
        imageOverride: compressedImage,
      });
      const mlSummary: MLPredictionSummary = {
        predictedCategory: exactByCode.category,
        categoryConfidence: Math.max(0.92, categoryConfidence),
        topCategories: [{ category: exactByCode.category, confidence: 0.95 }],
        exactMatchConfidence: 0.99,
        matchedProductId: exactByCode.id,
        ocrUsed: true,
        ocrConfidence,
        inferenceTimeMs: Math.round(performance.now() - start),
        modelUsed,
        honestNote: `Exact product identified via printed barcode ${parsedOcr.detectedBarcode} in local database.`,
      };
      scan.mlPrediction = mlSummary;
      return {
        scan,
        mlSummary,
        candidateProducts: [exactByCode],
        ocrRawText: ocrText,
        exactIdentified: true,
      };
    }
  }

  // Task B: Candidate matching via OCR + user note tokens + category
  const promptTokens = (options.userPrompt || '')
    .toLowerCase()
    .match(/[a-z0-9]{3,20}/g) || [];
  const tokens = Array.from(new Set([...promptTokens, ...(parsedOcr.keywords || [])]));
  const matches = await matchCatalogProductsByVisualAndText(tokens, predictedCategory, 6);
  const candidateProducts = matches.map((m) => m.product);

  // High-confidence exact match requires strong brand/product corroboration (>= 0.68)
  if (matches.length > 0 && matches[0].confidence >= 0.68) {
    const best = matches[0];
    const scan = buildOfflineScanFromProduct(best.product, {
      userId: options.userId,
      userAllergies: options.userAllergies,
      dietaryPreferences: options.dietaryPreferences,
      analysisSource: 'offline_ml',
      imageOverride: compressedImage,
    });
    const mlSummary: MLPredictionSummary = {
      predictedCategory: best.product.category,
      categoryConfidence: Math.max(categoryConfidence, best.confidence),
      topCategories: topCategories.length
        ? topCategories
        : [{ category: best.product.category, confidence: best.confidence }],
      exactMatchConfidence: best.confidence,
      matchedProductId: best.product.id,
      ocrUsed: Boolean(ocrText),
      ocrConfidence,
      inferenceTimeMs: Math.round(performance.now() - start),
      modelUsed,
      honestNote: `Matched ${best.product.productName} (${Math.round(best.confidence * 100)}% confidence) via ${best.matchReason}.`,
    };
    scan.mlPrediction = mlSummary;
    return {
      scan,
      mlSummary,
      candidateProducts,
      ocrRawText: ocrText,
      exactIdentified: true,
    };
  }

  // Task D: If nutrition facts or ingredient list were read via OCR, build an honest OCR-based scan
  if (parsedOcr.extractedNutrientCount >= 2 || parsedOcr.ingredients.length >= 2) {
    const inferredName =
      options.userPrompt?.trim() ||
      (predictedCategory ? `${predictedCategory} (OCR Label Scan)` : 'Packaged Food (OCR Label Scan)');

    const ocrProduct = normalizeCatalogProduct({
      id: `ocr_${Date.now()}`,
      barcode: parsedOcr.detectedBarcode || `OCR${Date.now().toString().slice(-8)}`,
      productName: inferredName,
      brand: 'Label Read via Offline OCR',
      category: predictedCategory || 'Pantry Staples',
      country: 'Local OCR',
      ingredients: parsedOcr.ingredients,
      ingredientsText: parsedOcr.ingredientsText,
      nutrition: parsedOcr.nutrition,
      servingSize: parsedOcr.servingSize || '100g',
      source: 'On-Device Tesseract OCR',
      license: 'User Photo',
      verificationStatus: 'partial',
    });

    const scan = buildOfflineScanFromProduct(ocrProduct, {
      userId: options.userId,
      userAllergies: options.userAllergies,
      dietaryPreferences: options.dietaryPreferences,
      analysisSource: 'offline_ocr',
      imageOverride: compressedImage,
    });

    const mlSummary: MLPredictionSummary = {
      predictedCategory,
      categoryConfidence,
      topCategories,
      exactMatchConfidence: matches[0]?.confidence || 0,
      ocrUsed: true,
      ocrConfidence,
      inferenceTimeMs: Math.round(performance.now() - start),
      modelUsed,
      honestNote: `Exact packaged product not confirmed in local catalog; analyzed ${parsedOcr.extractedNutrientCount} nutrition fields and ${parsedOcr.ingredients.length} ingredients directly from label OCR.`,
    };
    scan.mlPrediction = mlSummary;

    return {
      scan,
      mlSummary,
      candidateProducts,
      ocrRawText: ocrText,
      exactIdentified: false,
    };
  }

  // Honest Category-Only Fallback: DO NOT fabricate product name or nutrition values!
  const categoryFallbackCandidates =
    candidateProducts.length > 0
      ? candidateProducts
      : predictedCategory
      ? await searchProductsOffline(options.userPrompt || '', predictedCategory, 6)
      : options.userPrompt?.trim()
      ? await searchProductsOffline(options.userPrompt.trim(), 'All', 6)
      : [];

  const mlSummary: MLPredictionSummary = {
    predictedCategory,
    categoryConfidence,
    topCategories,
    exactMatchConfidence: matches[0]?.confidence || 0,
    ocrUsed: Boolean(ocrText),
    ocrConfidence,
    inferenceTimeMs: Math.round(performance.now() - start),
    modelUsed,
    honestNote: predictedCategory
      ? `Category predicted: ${predictedCategory} (${Math.round(categoryConfidence * 100)}% confidence). Select the matching product below, scan its barcode, or photograph the Nutrition Facts & Ingredients panel.`
      : 'Could not confirm the exact product from this photo alone. Try scanning the barcode, typing the product name above, or photographing the Nutrition Facts & Ingredients panel.',
  };

  return {
    scan: null,
    mlSummary,
    candidateProducts: categoryFallbackCandidates,
    ocrRawText: ocrText,
    exactIdentified: false,
    needsMoreInfoReason: mlSummary.honestNote,
  };
}
