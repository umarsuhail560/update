import {
  collection,
  addDoc,
  getDocs,
  query,
  where,
  doc,
  updateDoc,
  deleteDoc,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { CatalogProduct, FoodScan } from '../types';
import {
  clearPendingSyncItem,
  getPendingSyncItems,
  lookupProductByBarcodeOffline,
  searchProductsOffline,
  upsertCatalogProduct,
} from '../db/localFoodDb';
import { buildOfflineScanFromProduct } from '../engine/productToScanConverter';
import { analyzeProductImageOffline, OfflineImageAnalysisOutcome } from '../ml/onDeviceClassifier';
import { cleanBarcodeDigits, normalizeCatalogProduct } from '../utils/catalogUtils';
import { parseCalories, parseNutrientGrams } from '../utils/nutritionUtils';
import { getStoredAllergyPreferences, getStoredDietaryPreferences } from '../utils/userPreferences';

const GUEST_STORAGE_KEY = 'nutriscan_guest_scans';

function getStorageKey(userId: string): string {
  if (!userId || userId === 'guest') return GUEST_STORAGE_KEY;
  return `nutriscan_scans_${userId}`;
}

export function getLocalScans(userId = 'guest'): FoodScan[] {
  try {
    const raw = localStorage.getItem(getStorageKey(userId));
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.error('Error reading local scans', err);
    return [];
  }
}

function setLocalScans(userId: string, scans: FoodScan[]) {
  try {
    localStorage.setItem(getStorageKey(userId), JSON.stringify(scans));
  } catch (err) {
    console.warn('Failed to write local scans:', err);
  }
}

export function saveLocalScan(scan: FoodScan, userId = 'guest'): FoodScan {
  const scans = getLocalScans(userId);
  const newScan = { ...scan, id: scan.id || `local_${Date.now()}` };
  const updated = [newScan, ...scans.filter((s) => s.id !== newScan.id)];
  setLocalScans(userId, updated);
  return newScan;
}

export function updateLocalScanFavorite(scanId: string, isFavorite: boolean, userId = 'guest') {
  const scans = getLocalScans(userId).map((s) => (s.id === scanId ? { ...s, isFavorite } : s));
  setLocalScans(userId, scans);
}

export function deleteLocalScan(scanId: string, userId = 'guest') {
  const scans = getLocalScans(userId).filter((s) => s.id !== scanId);
  setLocalScans(userId, scans);
}

function isFirebaseSignedInForUser(userId: string): boolean {
  return Boolean(auth.currentUser && userId && auth.currentUser.uid === userId);
}

function sanitizeScanForCloud(scan: Omit<FoodScan, 'id'>): Record<string, any> {
  const copy: Record<string, any> = { ...scan };
  // Avoid exceeding Firestore 1MB document limit with raw base64 camera photos
  if (typeof copy.imageUrl === 'string' && copy.imageUrl.startsWith('data:') && copy.imageUrl.length > 48000) {
    delete copy.imageUrl;
  }
  // Remove undefined values which Firestore rejects
  for (const key of Object.keys(copy)) {
    if (copy[key] === undefined) {
      delete copy[key];
    }
  }
  return copy;
}

// Firestore & Backend Scan Operations (Offline-Capable)
export async function saveScanToFirestore(scan: Omit<FoodScan, 'id'>, userId: string): Promise<FoodScan> {
  const newScanData: Omit<FoodScan, 'id'> = {
    ...scan,
    userId,
    createdAt: scan.createdAt || new Date().toISOString(),
  };

  if (!userId || userId === 'guest') {
    return saveLocalScan({ ...newScanData, id: `guest_${Date.now()}` }, 'guest');
  }

  // Always cache locally first so history is accessible offline
  const localId = `local_${Date.now()}`;
  const localSaved = saveLocalScan({ ...newScanData, id: localId }, userId);

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return localSaved;
  }

  if (isFirebaseSignedInForUser(userId)) {
    try {
      const docRef = await addDoc(collection(db, 'scans'), sanitizeScanForCloud(newScanData));
      const synced = { ...newScanData, id: docRef.id };
      const withoutTemp = getLocalScans(userId).filter((s) => s.id !== localId);
      setLocalScans(userId, [synced, ...withoutTemp]);
      return synced;
    } catch (err) {
      console.warn('Firestore write failed, kept in local offline storage:', err);
      try {
        handleFirestoreError(err, OperationType.CREATE, 'scans');
      } catch {
        // fallback returned below
      }
      return localSaved;
    }
  }

  // Local email-authenticated user: persist to backend + localStorage
  try {
    const res = await fetch(`/api/user-data/${encodeURIComponent(userId)}/scans`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sanitizeScanForCloud(newScanData)),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.scan) {
        const synced = { ...newScanData, ...data.scan } as FoodScan;
        const withoutTemp = getLocalScans(userId).filter((s) => s.id !== localId);
        setLocalScans(userId, [synced, ...withoutTemp]);
        return synced;
      }
    }
  } catch (err) {
    console.warn('Backend scan save failed, kept in local offline storage:', err);
  }
  return localSaved;
}

export async function fetchUserScans(userId: string): Promise<FoodScan[]> {
  if (!userId || userId === 'guest') {
    return getLocalScans('guest').sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  const localScans = getLocalScans(userId);
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return localScans.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  if (isFirebaseSignedInForUser(userId)) {
    try {
      const q = query(collection(db, 'scans'), where('userId', '==', userId));
      const snapshot = await getDocs(q);
      const merged = new Map<string, FoodScan>();
      for (const ls of localScans) {
        if (ls.id?.startsWith('local_')) merged.set(ls.id, ls);
      }
      snapshot.forEach((docSnap) => {
        merged.set(docSnap.id, { id: docSnap.id, ...(docSnap.data() as Omit<FoodScan, 'id'>) });
      });
      const result = Array.from(merged.values()).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
      setLocalScans(userId, result);
      return result;
    } catch (err) {
      console.warn('Firestore read failed, falling back to local cache:', err);
      try {
        handleFirestoreError(err, OperationType.LIST, 'scans');
      } catch {
        // fallback below
      }
      return localScans.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
  }

  try {
    const res = await fetch(`/api/user-data/${encodeURIComponent(userId)}/scans`);
    if (res.ok) {
      const data = await res.json();
      const serverScans: FoodScan[] = Array.isArray(data.scans) ? data.scans : [];
      if (serverScans.length > 0) {
        const merged = new Map<string, FoodScan>();
        for (const s of serverScans) merged.set(s.id || s.createdAt, s);
        for (const ls of localScans) {
          if (ls.id?.startsWith('local_') && !merged.has(ls.id)) merged.set(ls.id, ls);
        }
        const sorted = Array.from(merged.values()).sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        setLocalScans(userId, sorted);
        return sorted;
      }
    }
  } catch {
    // use local fallback
  }
  return localScans.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function toggleFavoriteScan(scanId: string, isFavorite: boolean, userId: string): Promise<void> {
  updateLocalScanFavorite(scanId, isFavorite, userId || 'guest');

  if (!userId || userId === 'guest' || scanId.startsWith('local_') || scanId.startsWith('guest_')) {
    return;
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }

  if (isFirebaseSignedInForUser(userId)) {
    const path = `scans/${scanId}`;
    try {
      const scanRef = doc(db, 'scans', scanId);
      await updateDoc(scanRef, { isFavorite });
      return;
    } catch (err) {
      console.warn('Firestore toggle favorite failed, kept locally:', err);
      try {
        handleFirestoreError(err, OperationType.UPDATE, path);
      } catch {
        // kept locally
      }
      return;
    }
  }

  fetch(`/api/user-data/${encodeURIComponent(userId)}/scans/${encodeURIComponent(scanId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ isFavorite }),
  }).catch(() => {});
}

export async function deleteScanFromFirestore(scanId: string, userId: string): Promise<void> {
  deleteLocalScan(scanId, userId || 'guest');

  if (!userId || userId === 'guest' || scanId.startsWith('local_') || scanId.startsWith('guest_')) {
    return;
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }

  if (isFirebaseSignedInForUser(userId)) {
    const path = `scans/${scanId}`;
    try {
      const scanRef = doc(db, 'scans', scanId);
      await deleteDoc(scanRef);
      return;
    } catch (err) {
      console.warn('Firestore delete failed:', err);
      try {
        handleFirestoreError(err, OperationType.DELETE, path);
      } catch {
        // deleted locally
      }
      return;
    }
  }

  fetch(`/api/user-data/${encodeURIComponent(userId)}/scans/${encodeURIComponent(scanId)}`, {
    method: 'DELETE',
  }).catch(() => {});
}

function getActiveAnalysisPreferences() {
  const language =
    (typeof localStorage !== 'undefined' ? localStorage.getItem('nutriscan_lang') : null) || 'English';
  const dietaryPreferences = getStoredDietaryPreferences();
  const allergyPreferences = getStoredAllergyPreferences();
  return { language, dietaryPreferences, allergyPreferences };
}

export interface OfflineBarcodeLookupResult {
  found: boolean;
  barcode: string;
  source?: string;
  offline: boolean;
  data?: FoodScan;
  product?: CatalogProduct;
  message?: string;
}

/**
 * Offline-First Barcode Lookup Pipeline:
 * 1. Check local IndexedDB catalog first (O(1) barcode + alias index, zero API calls).
 * 2. Only when missing locally AND device is online, query Open Food Facts public v2 API,
 *    normalize, cache locally in IndexedDB, and build deterministic FoodScan.
 * 3. If not found, return honest unknown status without fabricating nutrition values.
 */
export async function analyzeBarcodeOfflineFirst(
  barcode: string,
  userId = 'guest'
): Promise<OfflineBarcodeLookupResult> {
  const cleanCode = cleanBarcodeDigits(barcode) || barcode.trim();
  const { dietaryPreferences, allergyPreferences } = getActiveAnalysisPreferences();

  // Step 1: Local IndexedDB Catalog Lookup
  const localHit = await lookupProductByBarcodeOffline(cleanCode);
  if (localHit) {
    const scan = buildOfflineScanFromProduct(localHit, {
      userId,
      userAllergies: allergyPreferences,
      dietaryPreferences,
      analysisSource: localHit.verificationStatus === 'user_submitted' ? 'user_submitted' : 'local_database',
    });
    return {
      found: true,
      barcode: cleanCode,
      source: localHit.source,
      offline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
      product: localHit,
      data: scan,
    };
  }

  // Step 2: Online Open Food Facts public lookup fallback (no paid LLM required)
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  if (isOnline && cleanCode.length >= 8) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(
        `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(cleanCode)}.json`,
        { signal: controller.signal }
      );
      clearTimeout(timer);

      if (res.ok) {
        const json: any = await res.json();
        if (json?.status === 1 && json.product) {
          const p = json.product;
          const productName = p.product_name || p.product_name_en || p.generic_name || '';
          if (productName) {
            const nutr = p.nutriments || {};
            const normalized = normalizeCatalogProduct({
              barcode: cleanCode,
              productName,
              brand: p.brands || 'Unknown Brand',
              manufacturer: p.manufacturing_places || p.brands || '',
              category: p.categories || p.categories_tags?.[0] || 'Pantry Staples',
              country: p.countries || 'International',
              imageUrl: p.image_front_url || p.image_url || '',
              ingredientsText: p.ingredients_text_en || p.ingredients_text || '',
              allergens: Array.isArray(p.allergens_tags) ? p.allergens_tags : [],
              additives: Array.isArray(p.additives_tags)
                ? p.additives_tags.map((t: string) => t.replace(/^en:/i, '').toUpperCase())
                : [],
              servingSize: p.serving_size || '100g',
              netQuantity: p.quantity || '',
              nutrition: {
                caloriesKcal: nutr['energy-kcal_100g'] ?? nutr['energy-kcal'] ?? null,
                proteinG: nutr.proteins_100g ?? nutr.proteins ?? null,
                fatG: nutr.fat_100g ?? nutr.fat ?? null,
                saturatedFatG: nutr['saturated-fat_100g'] ?? nutr['saturated-fat'] ?? null,
                carbohydratesG: nutr.carbohydrates_100g ?? nutr.carbohydrates ?? null,
                sugarG: nutr.sugars_100g ?? nutr.sugars ?? null,
                fiberG: nutr.fiber_100g ?? nutr.fiber ?? null,
                saltG: nutr.salt_100g ?? nutr.salt ?? null,
                sodiumMg:
                  typeof nutr.sodium_100g === 'number'
                    ? Math.round(nutr.sodium_100g * 1000)
                    : null,
              },
              source: 'Open Food Facts Live Sync (ODbL-1.0)',
              license: 'ODbL-1.0',
              verificationStatus: 'community',
            });

            await upsertCatalogProduct(normalized, false);
            const scan = buildOfflineScanFromProduct(normalized, {
              userId,
              userAllergies: allergyPreferences,
              dietaryPreferences,
              analysisSource: 'local_database',
            });

            return {
              found: true,
              barcode: cleanCode,
              source: normalized.source,
              offline: false,
              product: normalized,
              data: scan,
            };
          }
        }
      }
    } catch {
      // ignore network error and fall through to honest unknown response
    }
  }

  return {
    found: false,
    barcode: cleanCode,
    offline: !isOnline,
    message: isOnline
      ? `Barcode ${cleanCode} was not found in the local database or Open Food Facts. You can scan the nutrition label with OCR or add this product manually.`
      : `Offline mode: Barcode ${cleanCode} is not in the preloaded local database. Scan the nutrition label via Offline OCR or add it manually to your local database.`,
  };
}

/**
 * Compatibility wrapper preserving existing signature while delegating to offline-first lookup.
 */
export async function analyzeBarcodeWithAI(barcode: string, userId = 'guest') {
  return analyzeBarcodeOfflineFirst(barcode, userId);
}

/**
 * Offline-First Image Analysis using on-device TF.js MobileNetV2 + Tesseract OCR + IndexedDB match.
 * Does NOT call external paid AI APIs unless explicitly requested online fallback.
 */
export async function analyzeImageOfflineFirst(
  imageBase64: string,
  userId = 'guest',
  userPrompt?: string
): Promise<OfflineImageAnalysisOutcome> {
  const { dietaryPreferences, allergyPreferences } = getActiveAnalysisPreferences();
  return analyzeProductImageOffline(imageBase64, {
    userId,
    userAllergies: allergyPreferences,
    dietaryPreferences,
    userPrompt,
  });
}

export async function analyzeImageWithAI(imageBase64: string, mimeType = 'image/jpeg', userPrompt?: string) {
  const outcome = await analyzeImageOfflineFirst(imageBase64, 'guest', userPrompt);
  if (outcome.scan) {
    return outcome.scan;
  }
  const response = await fetch('/api/analyze-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      imageBase64,
      mimeType,
      userPrompt,
      ...getActiveAnalysisPreferences(),
    }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.requiresClientOCR || !result.data) {
    throw new Error(
      result.message ||
        outcome.needsMoreInfoReason ||
        'Could not identify product from image. Try scanning the barcode or taking a sharp Nutrition Facts & Ingredients label photo.'
    );
  }
  return result.data;
}

export interface SearchProductSummary {
  productName: string;
  brand: string;
  barcode: string;
  category?: string;
  country?: string;
  verificationStatus?: string;
  nutriscore?: string;
  imageUrl: string;
  calories: string;
  sugar: string;
  protein: string;
  catalogProduct?: CatalogProduct;
  isRemote?: boolean;
}

/**
 * Offline-first catalog search in IndexedDB, optionally enriched from Open Food Facts when online.
 */
export async function searchProductsOfflineFirst(
  queryStr: string,
  categoryFilter = 'All'
): Promise<SearchProductSummary[]> {
  const localHits = await searchProductsOffline(queryStr, categoryFilter, 60);
  const mappedLocal: SearchProductSummary[] = localHits.map((p) => {
    const scoreQuick = buildOfflineScanFromProduct(p, { userId: 'guest' });
    return {
      productName: p.productName,
      brand: p.brand,
      barcode: p.barcode,
      category: p.category,
      country: p.country,
      verificationStatus: p.verificationStatus,
      nutriscore: scoreQuick.grade,
      imageUrl: p.imageUrl,
      calories: p.nutrition.caloriesKcal !== null ? `${p.nutrition.caloriesKcal} kcal` : 'Not listed',
      sugar: p.nutrition.sugarG !== null ? `${p.nutrition.sugarG}g` : 'Not listed',
      protein: p.nutrition.proteinG !== null ? `${p.nutrition.proteinG}g` : 'Not listed',
      catalogProduct: p,
      isRemote: false,
    };
  });

  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  const trimmed = queryStr.trim();
  if (!isOnline || trimmed.length < 2 || mappedLocal.length >= 2) {
    return mappedLocal;
  }

  const queryTokens = trimmed
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const offRes = await fetch(
      `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(trimmed)}&search_simple=1&action=process&json=1&page_size=10`,
      { signal: controller.signal }
    );
    clearTimeout(timer);

    if (offRes.ok) {
      const data: any = await offRes.json();
      const seenBarcodes = new Set(mappedLocal.map((m) => m.barcode));
      if (Array.isArray(data?.products)) {
        for (const p of data.products) {
          const code = cleanBarcodeDigits(p.code || '');
          const nameRaw = String(p.product_name || p.product_name_en || '').trim();
          const brandRaw = String(p.brands || '').trim();
          if (!code || !nameRaw || seenBarcodes.has(code)) continue;
          const hay = `${nameRaw} ${brandRaw}`.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
          if (queryTokens.length > 0 && !queryTokens.every((t) => hay.includes(t))) continue;
          seenBarcodes.add(code);
          mappedLocal.push({
            productName: nameRaw,
            brand: brandRaw || 'Open Food Facts',
            barcode: code,
            category: p.categories || '',
            country: p.countries || '',
            verificationStatus: 'community',
            nutriscore: (p.nutriscore_grade || '').toUpperCase(),
            imageUrl: p.image_small_url || p.image_front_small_url || '',
            calories:
              p.nutriments?.['energy-kcal_100g'] !== undefined
                ? `${Math.round(p.nutriments['energy-kcal_100g'])} kcal`
                : 'Not listed',
            sugar:
              p.nutriments?.sugars_100g !== undefined
                ? `${Math.round(p.nutriments.sugars_100g * 10) / 10}g`
                : 'Not listed',
            protein:
              p.nutriments?.proteins_100g !== undefined
                ? `${Math.round(p.nutriments.proteins_100g * 10) / 10}g`
                : 'Not listed',
            isRemote: true,
          });
        }
      }
    }
  } catch {
    // offline or timeout — return local catalog hits cleanly
  }

  return mappedLocal;
}

export async function searchProductsQuery(queryStr: string) {
  return searchProductsOfflineFirst(queryStr);
}

export interface ProductComparisonResult {
  winner: 'A' | 'B' | 'Tie';
  headline: string;
  verdict: string;
  keyDifferences: string[];
  recommendation: string;
}

/**
 * Deterministic offline side-by-side product comparison using nutrition facts,
 * additives, health scores, and personal allergy preferences.
 */
export function compareProductsOfflineFirst(
  productA: FoodScan,
  productB: FoodScan
): ProductComparisonResult {
  const { allergyPreferences } = getActiveAnalysisPreferences();

  const scoreDiff = (productA.healthScore || 0) - (productB.healthScore || 0);
  const sugarA = parseNutrientGrams(productA.sugar);
  const sugarB = parseNutrientGrams(productB.sugar);
  const saltA = parseNutrientGrams(productA.salt);
  const saltB = parseNutrientGrams(productB.salt);
  const proteinA = parseNutrientGrams(productA.protein);
  const proteinB = parseNutrientGrams(productB.protein);
  const fiberA = parseNutrientGrams(productA.fiber);
  const fiberB = parseNutrientGrams(productB.fiber);
  const calA = parseCalories(productA.calories);
  const calB = parseCalories(productB.calories);
  const addA = (productA.additives || []).length + (productA.artificialColors || []).length;
  const addB = (productB.additives || []).length + (productB.artificialColors || []).length;

  let winner: 'A' | 'B' | 'Tie' = 'Tie';
  if (Math.abs(scoreDiff) >= 3) {
    winner = scoreDiff > 0 ? 'A' : 'B';
  } else {
    const netA = proteinA + fiberA - sugarA * 0.5 - saltA * 4 - addA * 2;
    const netB = proteinB + fiberB - sugarB * 0.5 - saltB * 4 - addB * 2;
    if (Math.abs(netA - netB) >= 1) {
      winner = netA > netB ? 'A' : 'B';
    }
  }

  const keyDifferences: string[] = [];
  if (scoreDiff !== 0) {
    keyDifferences.push(
      `Health Score: ${productA.productName} (${productA.healthScore}/100, Grade ${productA.grade}) vs ${productB.productName} (${productB.healthScore}/100, Grade ${productB.grade}).`
    );
  }
  if (Math.abs(sugarA - sugarB) >= 0.5) {
    keyDifferences.push(
      `Sugar: ${sugarA <= sugarB ? productA.productName : productB.productName} has less sugar (${Math.min(sugarA, sugarB)}g vs ${Math.max(sugarA, sugarB)}g).`
    );
  }
  if (Math.abs(saltA - saltB) >= 0.1) {
    keyDifferences.push(
      `Salt: ${saltA <= saltB ? productA.productName : productB.productName} is lower in salt (${Math.min(saltA, saltB)}g vs ${Math.max(saltA, saltB)}g).`
    );
  }
  if (Math.abs(proteinA - proteinB) >= 1 || Math.abs(fiberA - fiberB) >= 1) {
    keyDifferences.push(
      `Protein & Fiber: ${productA.productName} (${proteinA}g protein, ${fiberA}g fiber) vs ${productB.productName} (${proteinB}g protein, ${fiberB}g fiber).`
    );
  }
  if (addA !== addB) {
    keyDifferences.push(
      `Additives: ${productA.productName} lists ${addA} flagged additive(s) vs ${addB} in ${productB.productName}.`
    );
  }
  if (calA > 0 && calB > 0 && Math.abs(calA - calB) >= 20) {
    keyDifferences.push(
      `Calories: ${productA.productName} (${calA} kcal) vs ${productB.productName} (${calB} kcal).`
    );
  }

  const winningProduct = winner === 'A' ? productA : productB;
  const losingProduct = winner === 'A' ? productB : productA;

  const headline =
    winner === 'Tie'
      ? `Close match between ${productA.productName} and ${productB.productName}`
      : `${winningProduct.productName} is the healthier choice (${winningProduct.healthScore}/100 vs ${losingProduct.healthScore}/100)`;

  const verdict =
    winner === 'Tie'
      ? `Both products score closely (${productA.healthScore}/100 vs ${productB.healthScore}/100). Compare individual sugar, salt, and allergen details below to pick what fits your meal.`
      : `${winningProduct.productName} achieves a stronger overall nutrition profile (Grade ${winningProduct.grade}) with ${
          sugarA !== sugarB ? 'better sugar balance and ' : ''
        }fewer risk penalties than ${losingProduct.productName} (Grade ${losingProduct.grade}).`;

  const allergyWarnings: string[] = [];
  for (const allergy of allergyPreferences) {
    const aHas = (productA.allergens || []).some((x) => x.toLowerCase().includes(allergy.toLowerCase()));
    const bHas = (productB.allergens || []).some((x) => x.toLowerCase().includes(allergy.toLowerCase()));
    if (aHas) allergyWarnings.push(`${productA.productName} triggers your ${allergy} allergy alert`);
    if (bHas) allergyWarnings.push(`${productB.productName} triggers your ${allergy} allergy alert`);
  }

  const recommendation =
    allergyWarnings.length > 0
      ? `Allergy Notice: ${allergyWarnings.join('; ')}. Verify packaging labels directly before choosing.`
      : winner === 'Tie'
      ? 'Pick the option with fewer additives and lower added sugar for everyday use.'
      : `Choose ${winningProduct.productName} for regular consumption and keep ${losingProduct.productName} for occasional portions.`;

  return {
    winner,
    headline,
    verdict,
    keyDifferences,
    recommendation,
  };
}

export async function compareProductsWithAI(
  productA: FoodScan,
  productB: FoodScan
): Promise<ProductComparisonResult> {
  return compareProductsOfflineFirst(productA, productB);
}

/**
 * Deterministic, offline nutrition Q&A grounded strictly in the scanned product record.
 */
export function askProductQuestionOfflineFirst(scan: FoodScan, question: string): string {
  const q = question.trim().toLowerCase();
  const sugar = parseNutrientGrams(scan.sugar);
  const salt = parseNutrientGrams(scan.salt);
  const protein = parseNutrientGrams(scan.protein);
  const fiber = parseNutrientGrams(scan.fiber);
  const cal = parseCalories(scan.calories);
  const personalAlerts = scan.ingredientReport?.personalAllergyAlerts || [];

  if (personalAlerts.length > 0 && /(safe|allerg|eat|consume|kid|child|pregnan)/i.test(q)) {
    return `Important Allergy Alert: This product matched your personal allergy preference (${personalAlerts
      .map((a) => `${a.allergen} via "${a.matchedIn}"`)
      .join(', ')}). Check the physical packaging and avoid if sensitive.`;
  }

  if (/(kid|child|children)/i.test(q)) {
    return `${scan.suitability?.forChildren ? 'Generally suitable in small portions' : 'Caution advised'} for children. ${
      scan.suitability?.childrenNotes ||
      `It contains ${scan.sugar} sugar and ${(scan.artificialColors || []).length} artificial color(s) per ${scan.servingSize}.`
    }`;
  }

  if (/(diabet|blood sugar|glucose|glycemic)/i.test(q)) {
    return `${scan.suitability?.forDiabetics ? 'Lower sugar profile' : 'Monitor portion size'} for blood-sugar management: ${
      scan.suitability?.diabeticNotes || `Sugar is ${scan.sugar} and carbs are ${scan.carbohydrates} per ${scan.servingSize}.`
    }`;
  }

  if (/(weight|diet|calorie|fat|slim|loss)/i.test(q)) {
    return `${scan.productName} provides ${scan.calories}, ${scan.fat} fat, ${scan.sugar} sugar, ${scan.protein} protein, and ${scan.fiber} fiber per ${scan.servingSize}. ${
      cal > 380 || sugar > 12
        ? 'Because it is calorie- or sugar-dense, enjoy in measured portions rather than daily snacking.'
        : 'With moderate calories, it can fit well into a calorie-aware meal plan.'
    }`;
  }

  if (/(swap|alternative|better|replace|healthier)/i.test(q)) {
    if (scan.alternatives?.length > 0) {
      return `Healthier alternatives: ${scan.alternatives
        .map((a) => `${a.name} (${a.reason})`)
        .join('; ')}.`;
    }
    return `${scan.productName} already scores ${scan.healthScore}/100 (Grade ${scan.grade}). Fresh whole foods or unsweetened variants offer even fewer additives.`;
  }

  if (/(time|when|morning|evening|night|breakfast|snack)/i.test(q)) {
    if (sugar > 12 || cal > 350) {
      return `Best enjoyed earlier in the day or around physical activity rather than late at night, since it carries ${scan.calories} and ${scan.sugar} sugar per ${scan.servingSize}.`;
    }
    if (protein >= 8 || fiber >= 4) {
      return `Works well at breakfast, post-workout, or as a daytime snack thanks to ${scan.protein} protein and ${scan.fiber} fiber per ${scan.servingSize}.`;
    }
    return `Can be paired with whole fruit, yogurt, or vegetables during daytime meals. ${scan.dailyAdvice}`;
  }

  if (/(additive|preservative|color|chemical|e-number|ingredient)/i.test(q)) {
    const adds = [...(scan.additives || []), ...(scan.artificialColors || []), ...(scan.preservatives || [])];
    return adds.length > 0
      ? `Detected additives/preservatives: ${Array.from(new Set(adds)).join(', ')}. ${scan.ingredientReport?.potentialIngredientConcerns?.[0] || ''}`
      : `No high-concern synthetic additives were detected in the ${scan.ingredients?.length || 0} listed ingredients.`;
  }

  if (/(allergen|milk|dairy|nut|peanut|gluten|wheat|soy|egg)/i.test(q)) {
    return scan.allergens?.length > 0
      ? `Confirmed/detected allergens in this record: ${scan.allergens.join(', ')}. Always verify physical package allergen statements.`
      : 'No common allergens were flagged in the stored ingredient list, though trace cross-contamination warnings on the physical pack should still be checked.';
  }

  if (/(salt|sodium|bp|pressure|heart)/i.test(q)) {
    return `Contains ${scan.salt} salt per ${scan.servingSize}. ${
      salt > 1.2
        ? 'This is relatively high in sodium; balance with low-salt fresh foods throughout the day.'
        : 'Sodium level is low to moderate per serving.'
    }`;
  }

  return `${scan.productName} scores ${scan.healthScore}/100 (Grade ${scan.grade} · ${scan.riskLevel}) with ${scan.calories}, ${scan.sugar} sugar, ${scan.protein} protein, ${scan.fiber} fiber, and ${scan.salt} salt per ${scan.servingSize}. ${scan.dailyAdvice}`;
}

export async function askProductQuestionWithAI(scan: FoodScan, question: string): Promise<string> {
  return askProductQuestionOfflineFirst(scan, question);
}

/**
 * Syncs queued user-submitted products and pending local scans when the device regains internet connectivity.
 */
export async function syncOfflineData(userId?: string): Promise<{ syncedProducts: number; syncedScans: number }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { syncedProducts: 0, syncedScans: 0 };
  }

  let syncedProducts = 0;
  let syncedScans = 0;

  try {
    const pending = await getPendingSyncItems();
    for (const item of pending) {
      if (item.type === 'upsert_product' && item.payload) {
        const res = await fetch('/api/catalog/contribute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ product: item.payload }),
        });
        if (res.ok) {
          await clearPendingSyncItem(item.queueId);
          syncedProducts++;
        }
      }
    }
  } catch {
    // retry on next online event
  }

  if (userId && userId !== 'guest') {
    const localScans = getLocalScans(userId);
    const unsynced = localScans.filter((s) => s.id?.startsWith('local_'));
    for (const scan of unsynced) {
      try {
        const { id: tempId, ...rest } = scan;
        if (isFirebaseSignedInForUser(userId)) {
          const docRef = await addDoc(collection(db, 'scans'), sanitizeScanForCloud(rest));
          const updatedList = getLocalScans(userId).map((s) =>
            s.id === tempId ? { ...s, id: docRef.id } : s
          );
          setLocalScans(userId, updatedList);
          syncedScans++;
        } else {
          const res = await fetch(`/api/user-data/${encodeURIComponent(userId)}/scans`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(sanitizeScanForCloud(rest)),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.scan) {
              const updatedList = getLocalScans(userId).map((s) =>
                s.id === tempId ? { ...s, id: data.scan.id } : s
              );
              setLocalScans(userId, updatedList);
              syncedScans++;
            }
          }
        }
      } catch {
        // stop/retry later
      }
    }
  }

  return { syncedProducts, syncedScans };
}
