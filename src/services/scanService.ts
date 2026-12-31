import {
  collection,
  setDoc, onSnapshot, getDocsFromCache, waitForPendingWrites,
  getDocs, getDoc, getDocFromCache,
  query,
  where,
  doc,
  updateDoc,
  deleteDoc,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { CatalogProduct, FoodCategory, FoodScan } from '../types';
import {
  lookupProductByBarcodeOffline,
  searchProductsOffline,
} from '../db/localFoodDb';
import { buildOfflineScanFromProduct } from '../engine/productToScanConverter';
import { analyzeProductImageOffline, OfflineImageAnalysisOutcome, type ScanProgress } from '../ml/onDeviceClassifier';
import { cleanBarcodeDigits } from '../utils/catalogUtils';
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
    const lean = scans.map(scan=>scan.imageUrl?.startsWith('data:') ? {...scan,imageUrl:''} : scan);
    localStorage.setItem(getStorageKey(userId), JSON.stringify(lean));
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
  // Keep camera data on the device regardless of thumbnail size.
  if (typeof copy.imageUrl === 'string' && /^(data|blob):/i.test(copy.imageUrl)) {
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

function requireOwner(uid:string) {
  if (!isFirebaseSignedInForUser(uid) || !auth.currentUser?.emailVerified) throw new Error('Please sign in again.');
}
function scanQuery(uid:string) {
  requireOwner(uid);
  return query(collection(db,'scans'),where('userId','==',uid));
}
function toScans(snapshot:import('firebase/firestore').QuerySnapshot) {
  return snapshot.docs.map(row => ({...row.data(),id:row.id} as FoodScan))
    .sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
}
function reportSyncFailure() {
  window.dispatchEvent(new Event('scan-sync-error'));
}
export function watchScans(uid:string, receive:(items:FoodScan[])=>void) {
  if (uid === 'guest') {
    receive(getLocalScans());
    return () => {};
  }
  return onSnapshot(scanQuery(uid), snapshot=>receive(toScans(snapshot)), reportSyncFailure);
}
export async function saveScanToFirestore(scan:Omit<FoodScan,'id'>, userId:string):Promise<FoodScan> {
  const data = {...scan,userId,createdAt:scan.createdAt || new Date().toISOString()};
  if (userId === 'guest') return saveLocalScan({...data,id:crypto.randomUUID()});
  requireOwner(userId);
  const ref = doc(collection(db,'scans'));
  void setDoc(ref,sanitizeScanForCloud(data)).catch(reportSyncFailure);
  return {...data,id:ref.id};
}
export async function readReport(uid:string, id:string): Promise<FoodScan|null> {
  if (!id || id.includes('/')) return null;
  if (uid === 'guest') return getLocalScans().find(item=>item.id===id) ?? null;
  requireOwner(uid);
  const ref = doc(db,'scans',id);
  const row = await (navigator.onLine ? getDoc(ref) : getDocFromCache(ref));
  const data = row.data();
  return data?.userId === uid ? {...data,id:row.id} as FoodScan : null;
}

export async function fetchUserScans(uid:string) {
  if (uid === 'guest') return getLocalScans();
  const q = scanQuery(uid);
  return toScans(await (navigator.onLine ? getDocs(q) : getDocsFromCache(q)));
}
export async function toggleFavoriteScan(id:string,isFavorite:boolean,uid:string) {
  if (uid === 'guest') return updateLocalScanFavorite(id,isFavorite);
  requireOwner(uid);
  void updateDoc(doc(db,'scans',id),{isFavorite}).catch(reportSyncFailure);
}
export async function deleteScanFromFirestore(id:string,uid:string) {
  if (uid === 'guest') return deleteLocalScan(id);
  requireOwner(uid);
  void deleteDoc(doc(db,'scans',id)).catch(reportSyncFailure);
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
 * Search installed catalogs only.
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

  return {
    found: false,
    barcode: cleanCode,
    offline: true,
    message: 'Barcode missing from this device. Scan the nutrition label or add the product manually.',
  };
}

export async function analyzeBarcodeWithAI(barcode: string, userId = 'guest') {
  return analyzeBarcodeOfflineFirst(barcode, userId);
}

/**
 * Offline-First Image Analysis using on-device TF.js MobileNetV2 + Tesseract OCR + IndexedDB match.
 * Does NOT call external paid AI APIs.
 */
export async function analyzeImageOfflineFirst(
  imageBase64: string,
  userId = 'guest',
  userPrompt?: string,
  categoryHint?: FoodCategory,
  progress?: ScanProgress
): Promise<OfflineImageAnalysisOutcome> {
  const { dietaryPreferences, allergyPreferences } = getActiveAnalysisPreferences();
  return analyzeProductImageOffline(imageBase64, {
    ...progress,
    userId,
    userAllergies: allergyPreferences,
    dietaryPreferences,
    userPrompt,
    categoryHint,
  });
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
 * Offline-first catalog search in IndexedDB.
 */
export async function searchProductsOfflineFirst(
  queryStr: string,
  categoryFilter = 'All',
  offset = 0
): Promise<SearchProductSummary[]> {
  const localHits = await searchProductsOffline(queryStr, categoryFilter, 60, offset);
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
 * Wait for pending account changes to reach Firestore.
 */
export async function syncOfflineData(uid?:string) {
  if (uid && uid !== 'guest' && navigator.onLine) {
    requireOwner(uid);
    await waitForPendingWrites(db);
  }
}
