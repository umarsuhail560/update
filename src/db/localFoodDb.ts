import { CatalogProduct, FoodCategory, ProductNutrition } from '../types';
import {
  cleanBarcodeDigits,
  deduplicateCatalogProducts,
  getBarcodeVariants,
  normalizeCatalogProduct,
} from '../utils/catalogUtils';

const DB_NAME = 'NutriScanLocalDB';
const DB_VERSION = 2;
const STORE_PRODUCTS = 'products';
const STORE_META = 'meta';
const STORE_SYNC_QUEUE = 'sync_queue';

export interface CatalogManifest {
  version: string;
  generatedAt: string;
  totalProducts: number;
  verifiedProducts: number;
  averageQualityScore: number;
  shards?: string[];
  categories: Record<string, number>;
  countries: Record<string, number>;
  sources: Array<{ name: string; license: string; url?: string; attribution: string }>;
}

export interface LocalDbStats {
  version: string;
  totalProducts: number;
  verifiedCount: number;
  userSubmittedCount: number;
  categories: Record<string, number>;
  countries: Record<string, number>;
  lastSyncedAt: string | null;
  pendingSyncCount: number;
  storageEngine: 'IndexedDB (PWA Offline)' | 'Capacitor SQLite Ready (Web Fallback IndexedDB)';
}

interface SearchIndexEntry {
  id: string;
  barcode: string;
  barcodeAliases: string[];
  productName: string;
  productNameLower: string;
  nameNorm: string;
  nameCompact: string;
  nameWords: Set<string>;
  nameWordList: string[];
  brand: string;
  brandLower: string;
  brandNorm: string;
  brandWords: Set<string>;
  brandWordList: string[];
  category: FoodCategory;
  categoryLower: string;
  categoryNorm: string;
  country: string;
  verificationStatus: CatalogProduct['verificationStatus'];
  dataQualityScore: number;
  ingredientsPreviewLower: string;
}

export function normalizeSearchText(raw: string): string {
  return String(raw || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const SINGULAR_EXACT_MAP: Record<string, string> = {
  biscuits: 'biscuit',
  cookies: 'cookie',
  noodles: 'noodle',
  chips: 'chip',
  crisps: 'crisp',
  oats: 'oat',
  chocolates: 'chocolate',
  crackers: 'cracker',
  snacks: 'snack',
  juices: 'juice',
  cereals: 'cereal',
  drinks: 'drink',
  packets: 'packet',
  bars: 'bar',
  spreads: 'spread',
  almonds: 'almond',
  peanuts: 'peanut',
  rusks: 'rusk',
  cakes: 'cake',
  wafers: 'wafer',
  yogurts: 'yogurt',
  yoghurt: 'yogurt',
  yoghurts: 'yogurt',
};

function stemSearchToken(tok: string): string {
  if (SINGULAR_EXACT_MAP[tok]) return SINGULAR_EXACT_MAP[tok];
  if (tok.length > 4 && tok.endsWith('s') && !tok.endsWith('ss')) {
    return tok.slice(0, -1);
  }
  return tok;
}

function tokenizeNormalizedWords(norm: string): string[] {
  if (!norm) return [];
  return norm.split(/\s+/).filter(Boolean);
}

function buildStemmedWordSet(words: string[]): Set<string> {
  const set = new Set<string>();
  for (const w of words) {
    set.add(w);
    const stem = stemSearchToken(w);
    if (stem !== w) set.add(stem);
  }
  return set;
}

function containsWholePhrase(hayNorm: string, phraseNorm: string): boolean {
  if (!hayNorm || !phraseNorm) return false;
  if (hayNorm === phraseNorm) return true;
  return (` ${hayNorm} `).includes(` ${phraseNorm} `);
}

function startsWithWholePhrase(hayNorm: string, phraseNorm: string): boolean {
  if (!hayNorm || !phraseNorm) return false;
  return hayNorm === phraseNorm || hayNorm.startsWith(`${phraseNorm} `);
}

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

// In-memory fallback for environments without IndexedDB (e.g., unit tests / SSR)
const memoryProducts = new Map<string, CatalogProduct>();
const memoryMeta = new Map<string, any>();
const memorySyncQueue: any[] = [];

// Lightweight in-memory search index for <15ms search across 50,200+ products
let searchIndexCache: SearchIndexEntry[] | null = null;
let searchIndexPromise: Promise<SearchIndexEntry[]> | null = null;

function toSearchIndexEntry(p: CatalogProduct): SearchIndexEntry {
  const nameNorm = normalizeSearchText(p.productName);
  const nameWordList = tokenizeNormalizedWords(nameNorm);
  const brandNorm = normalizeSearchText(p.brand);
  const brandWordList = tokenizeNormalizedWords(brandNorm);
  const categoryNorm = normalizeSearchText(p.category);

  return {
    id: p.id,
    barcode: p.barcode,
    barcodeAliases: p.barcodeAliases || [p.barcode],
    productName: p.productName,
    productNameLower: p.productName.toLowerCase(),
    nameNorm,
    nameCompact: nameNorm.replace(/\s+/g, ''),
    nameWords: buildStemmedWordSet(nameWordList),
    nameWordList,
    brand: p.brand,
    brandLower: p.brand.toLowerCase(),
    brandNorm,
    brandWords: buildStemmedWordSet(brandWordList),
    brandWordList,
    category: p.category,
    categoryLower: p.category.toLowerCase(),
    categoryNorm,
    country: p.country,
    verificationStatus: p.verificationStatus,
    dataQualityScore: p.dataQualityScore,
    ingredientsPreviewLower: normalizeSearchText((p.ingredientsText || '').slice(0, 180)),
  };
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PRODUCTS)) {
        const store = db.createObjectStore(STORE_PRODUCTS, { keyPath: 'id' });
        store.createIndex('barcode', 'barcode', { unique: false });
        store.createIndex('barcodeAliases', 'barcodeAliases', { unique: false, multiEntry: true });
        store.createIndex('category', 'category', { unique: false });
        store.createIndex('verificationStatus', 'verificationStatus', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_SYNC_QUEUE)) {
        db.createObjectStore(STORE_SYNC_QUEUE, { keyPath: 'queueId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getMeta(key: string): Promise<any> {
  if (!isIndexedDbAvailable()) return memoryMeta.get(key) ?? null;
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readonly');
    const req = tx.objectStore(STORE_META).get(key);
    req.onsuccess = () => resolve(req.result?.value ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function setMeta(key: string, value: any): Promise<void> {
  if (!isIndexedDbAvailable()) {
    memoryMeta.set(key, value);
    return;
  }
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).put({ key, value });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function putProductsInBatches(db: IDBDatabase, products: CatalogProduct[], batchSize = 1500): Promise<void> {
  for (let i = 0; i < products.length; i += batchSize) {
    const chunk = products.slice(i, i + batchSize);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PRODUCTS, 'readwrite');
      const store = tx.objectStore(STORE_PRODUCTS);
      for (const item of chunk) {
        if (item && item.id && item.barcode) {
          store.put(item);
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
}

let seedPromise: Promise<void> | null = null;

/**
 * Ensures the preloaded packaged-food catalog (50,200+ products via sharded chunks)
 * is indexed inside IndexedDB. Preserves user-submitted products across catalog updates.
 */
export async function ensureCatalogSeeded(
  forceReload = false,
  onProgress?: (progress: { loaded: number; total: number }) => void
): Promise<{
  seeded: boolean;
  version: string;
  count: number;
}> {
  if (!isIndexedDbAvailable()) {
    return { seeded: true, version: 'memory', count: memoryProducts.size };
  }

  if (!seedPromise || forceReload) {
    seedPromise = (async () => {
      try {
        const manifestRes = await fetch('/data/catalog-manifest.json');
        if (!manifestRes.ok) return;
        const manifest = (await manifestRes.json()) as CatalogManifest;

        const currentVersion = await getMeta('catalog_version');
        const existingCount = await countCatalogProducts();

        if (!forceReload && currentVersion === manifest.version && existingCount >= manifest.totalProducts) {
          onProgress?.({ loaded: existingCount, total: manifest.totalProducts });
          return;
        }

        const db = await openDatabase();
        const shardUrls =
          Array.isArray(manifest.shards) && manifest.shards.length > 0
            ? manifest.shards
            : ['/data/products-catalog.json'];

        const indexBuffer: SearchIndexEntry[] = [];
        let loadedCount = 0;

        for (const shardUrl of shardUrls) {
          const shardRes = await fetch(shardUrl);
          if (!shardRes.ok) continue;
          const products = (await shardRes.json()) as CatalogProduct[];
          if (!Array.isArray(products) || products.length === 0) continue;

          await putProductsInBatches(db, products, 1500);
          for (const item of products) {
            if (item && item.id && item.barcode) {
              indexBuffer.push(toSearchIndexEntry(item));
            }
          }
          loadedCount += products.length;
          onProgress?.({ loaded: loadedCount, total: manifest.totalProducts });
        }

        if (indexBuffer.length > 0) {
          searchIndexCache = indexBuffer;
          searchIndexPromise = null;
        }

        if (loadedCount > 0) {
          await setMeta('catalog_version', manifest.version);
          await setMeta('catalog_manifest', manifest);
          await setMeta('last_synced_at', new Date().toISOString());
        } else {
          seedPromise = null;
        }
      } catch (err) {
        seedPromise = null;
        console.warn('[LocalFoodDB] Catalog seed skipped/deferred:', err);
      }
    })();
  }

  await seedPromise;
  const version = (await getMeta('catalog_version')) || '2026.12.3';
  const count = await countCatalogProducts();
  return { seeded: count > 0, version, count };
}

export async function countCatalogProducts(): Promise<number> {
  if (!isIndexedDbAvailable()) return memoryProducts.size;
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PRODUCTS, 'readonly');
    const req = tx.objectStore(STORE_PRODUCTS).count();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getAllCatalogProducts(): Promise<CatalogProduct[]> {
  if (!isIndexedDbAvailable()) return Array.from(memoryProducts.values());
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PRODUCTS, 'readonly');
    const req = tx.objectStore(STORE_PRODUCTS).getAll();
    req.onsuccess = () => resolve((req.result as CatalogProduct[]) || []);
    req.onerror = () => reject(req.error);
  });
}

async function getProductsByIds(ids: string[]): Promise<CatalogProduct[]> {
  if (ids.length === 0) return [];
  if (!isIndexedDbAvailable()) {
    return ids.map((id) => memoryProducts.get(id)).filter((x): x is CatalogProduct => Boolean(x));
  }
  const db = await openDatabase();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_PRODUCTS, 'readonly');
    const store = tx.objectStore(STORE_PRODUCTS);
    const out: Array<CatalogProduct | undefined> = new Array(ids.length);
    let done = 0;

    ids.forEach((id, idx) => {
      const req = store.get(id);
      req.onsuccess = () => {
        out[idx] = req.result as CatalogProduct | undefined;
        done++;
        if (done === ids.length) {
          resolve(out.filter((x): x is CatalogProduct => Boolean(x)));
        }
      };
      req.onerror = () => {
        done++;
        if (done === ids.length) {
          resolve(out.filter((x): x is CatalogProduct => Boolean(x)));
        }
      };
    });
  });
}

async function getSearchIndex(): Promise<SearchIndexEntry[]> {
  if (!isIndexedDbAvailable()) {
    return Array.from(memoryProducts.values()).map(toSearchIndexEntry);
  }
  if (searchIndexCache) return searchIndexCache;
  if (!searchIndexPromise) {
    searchIndexPromise = (async () => {
      const db = await openDatabase();
      const entries = await new Promise<SearchIndexEntry[]>((resolve, reject) => {
        const list: SearchIndexEntry[] = [];
        const tx = db.transaction(STORE_PRODUCTS, 'readonly');
        const req = tx.objectStore(STORE_PRODUCTS).openCursor();
        req.onsuccess = () => {
          const cursor = req.result;
          if (cursor) {
            list.push(toSearchIndexEntry(cursor.value as CatalogProduct));
            cursor.continue();
          } else {
            resolve(list);
          }
        };
        req.onerror = () => reject(req.error);
      });
      searchIndexCache = entries;
      return entries;
    })().finally(() => {
      searchIndexPromise = null;
    });
  }
  return searchIndexPromise;
}

/**
 * Exact O(1) indexed lookup by barcode or barcode alias (EAN-13 / UPC-A variants).
 */
export async function lookupProductByBarcodeOffline(rawBarcode: string): Promise<CatalogProduct | null> {
  const variants = getBarcodeVariants(rawBarcode);
  if (variants.length === 0) return null;

  if (!isIndexedDbAvailable()) {
    for (const item of memoryProducts.values()) {
      if (variants.includes(item.barcode) || item.barcodeAliases.some((a) => variants.includes(a))) {
        return item;
      }
    }
    return null;
  }

  await ensureCatalogSeeded();
  const db = await openDatabase();

  for (const code of variants) {
    const hit = await new Promise<CatalogProduct | null>((resolve) => {
      const tx = db.transaction(STORE_PRODUCTS, 'readonly');
      const index = tx.objectStore(STORE_PRODUCTS).index('barcodeAliases');
      const req = index.get(code);
      req.onsuccess = () => resolve((req.result as CatalogProduct) || null);
      req.onerror = () => resolve(null);
    });
    if (hit) return hit;
  }

  return null;
}

function scoreTokenAgainstWordSet(tok: string, words: Set<string>, wordList: string[]): number {
  const stem = stemSearchToken(tok);
  if (words.has(tok) || words.has(stem)) return 2; // exact word / singular-plural match
  if (tok.length >= 3) {
    for (const w of wordList) {
      if (w.startsWith(tok)) return 1; // clean word-prefix match (never arbitrary mid-word substring)
    }
  }
  return 0;
}

/**
 * High-accuracy word-boundary, phrase, and brand+product offline search across 50,200+ products.
 */
export async function searchProductsOffline(
  queryText: string,
  categoryFilter?: string,
  limit = 40
): Promise<CatalogProduct[]> {
  await ensureCatalogSeeded();
  const index = await getSearchIndex();
  const qNorm = normalizeSearchText(queryText);
  const qCompact = qNorm.replace(/\s+/g, '');
  const rawTokens = tokenizeNormalizedWords(qNorm);
  const tokens =
    rawTokens.length > 1
      ? rawTokens.filter((t) => t.length >= 2 || /^[a-z0-9]$/.test(t))
      : rawTokens;
  const digits = cleanBarcodeDigits(queryText);
  const isBarcodeQuery = digits.length >= 6 && /^\s*[\d\s-]+\s*$/.test(queryText);

  const primaryScored: Array<{ id: string; rank: number }> = [];
  const fallbackScored: Array<{ id: string; rank: number }> = [];

  for (const item of index) {
    if (categoryFilter && categoryFilter !== 'All' && item.category !== categoryFilter) {
      continue;
    }

    const qualityBoost =
      (item.verificationStatus === 'user_submitted' ? 18 : item.verificationStatus === 'verified' ? 12 : 0) +
      item.dataQualityScore * 0.1;

    if (!qNorm && !digits) {
      primaryScored.push({
        id: item.id,
        rank: item.dataQualityScore + qualityBoost,
      });
      continue;
    }

    // 1. Exact or prefix barcode lookup
    if (digits.length >= 4 && (item.barcode === digits || item.barcodeAliases.includes(digits))) {
      primaryScored.push({ id: item.id, rank: 1000 + qualityBoost });
      continue;
    }
    if (isBarcodeQuery) {
      if (item.barcode.startsWith(digits)) {
        primaryScored.push({ id: item.id, rank: 600 + qualityBoost });
      }
      continue;
    }

    let rank = 0;

    // 2. Exact & whole-phrase product name matches
    if (item.nameNorm === qNorm || (qCompact.length >= 3 && item.nameCompact === qCompact)) {
      rank += 700;
    } else if (startsWithWholePhrase(item.nameNorm, qNorm)) {
      rank += 460;
    } else if (containsWholePhrase(item.nameNorm, qNorm)) {
      rank += 360;
    } else if (qCompact.length >= 4 && item.nameCompact.includes(qCompact)) {
      rank += 300;
    }

    // Combined brand + product phrase (e.g., "Britannia Good Day", "Amul Taaza")
    const brandPlusName = item.brandNorm ? `${item.brandNorm} ${item.nameNorm}` : item.nameNorm;
    if (tokens.length >= 2 && containsWholePhrase(brandPlusName, qNorm)) {
      rank += 260;
    }

    // 3. Word-level token evaluation strictly on Product Name & Brand (never category substring pollution)
    let matchedTokens = 0;
    let exactWordNameHits = 0;
    let nameScore = 0;
    let brandScore = 0;

    for (const tok of tokens) {
      const inName = scoreTokenAgainstWordSet(tok, item.nameWords, item.nameWordList);
      const isUnknownBrand = !item.brandNorm || item.brandNorm === 'unknown brand';
      const inBrand = isUnknownBrand ? 0 : scoreTokenAgainstWordSet(tok, item.brandWords, item.brandWordList);

      if (inName === 2) {
        exactWordNameHits++;
        nameScore += 65;
      } else if (inName === 1) {
        nameScore += 28;
      }

      if (inBrand === 2) {
        brandScore += 42;
      } else if (inBrand === 1) {
        brandScore += 18;
      }

      if (inName > 0 || inBrand > 0) {
        matchedTokens++;
      }
    }

    if (tokens.length >= 2) {
      if (matchedTokens === tokens.length) {
        // Strict all-token gate
        rank += 260 + nameScore + brandScore;
        if (exactWordNameHits === tokens.length) rank += 80;

        // Reward matching word order in productName
        let lastIdx = -1;
        let inOrder = true;
        for (const tok of tokens) {
          const stem = stemSearchToken(tok);
          const pos = item.nameWordList.findIndex((w, i) => i > lastIdx && (w === tok || w === stem || (tok.length >= 3 && w.startsWith(tok))));
          if (pos === -1) {
            inOrder = false;
            break;
          }
          lastIdx = pos;
        }
        if (inOrder && exactWordNameHits >= 1) rank += 50;

        // Slight tie-breaker bonus if user query word also matches category (after name/brand already matched)
        if (tokens.some((t) => t.length >= 3 && containsWholePhrase(item.categoryNorm, t))) {
          rank += 8;
        }

        // Concise titles rank above overly wordy noisy entries for identical hits
        const lengthBonus = Math.max(0, 20 - item.nameWordList.length * 1.5);
        primaryScored.push({ id: item.id, rank: rank + lengthBonus + qualityBoost });
      } else if (matchedTokens >= Math.ceil(tokens.length * 0.5) && (nameScore > 0 || rank > 0)) {
        // Partial fallback ONLY if primary hits are scarce
        const partialRank = rank + nameScore * 0.6 + brandScore * 0.4 + matchedTokens * 20;
        fallbackScored.push({ id: item.id, rank: partialRank + qualityBoost });
      }
    } else if (tokens.length === 1) {
      const tok = tokens[0];
      if (matchedTokens === 1) {
        rank += nameScore * 2.2 + brandScore * 1.8;
        // Compound suffix match only when exact word or prefix didn't miss
        const lengthBonus = Math.max(0, 18 - item.nameWordList.length * 1.5);
        primaryScored.push({ id: item.id, rank: rank + lengthBonus + qualityBoost });
      } else if (tok.length >= 4) {
        // Check compound word endings (e.g. "oatmilk" / "buttermilk" for "milk") or category/ingredients ONLY into fallback
        const compoundNameHit = item.nameWordList.some((w) => w.endsWith(tok));
        const categoryHit = containsWholePhrase(item.categoryNorm, tok);
        const ingHit = containsWholePhrase(item.ingredientsPreviewLower, tok);
        if (compoundNameHit) {
          fallbackScored.push({ id: item.id, rank: 70 + qualityBoost });
        } else if (categoryHit) {
          fallbackScored.push({ id: item.id, rank: 40 + qualityBoost });
        } else if (ingHit) {
          fallbackScored.push({ id: item.id, rank: 15 + qualityBoost });
        }
      }
    }
  }

  primaryScored.sort((a, b) => b.rank - a.rank);

  let selected = primaryScored;
  // Never dilute exact all-token matches with partial-word fallback hits
  if (selected.length === 0 && fallbackScored.length > 0) {
    fallbackScored.sort((a, b) => b.rank - a.rank);
    selected = fallbackScored.slice(0, limit);
  }

  const topIds = selected.slice(0, limit).map((s) => s.id);
  return getProductsByIds(topIds);
}

/**
 * Finds candidate exact products from OCR/label tokens + optional predicted category.
 */
export async function matchCatalogProductsByVisualAndText(
  tokens: string[],
  predictedCategory?: FoodCategory | null,
  limit = 5
): Promise<Array<{ product: CatalogProduct; confidence: number; matchReason: string }>> {
  await ensureCatalogSeeded();
  const index = await getSearchIndex();
  const cleanTokens = tokens
    .map((t) => t.toLowerCase().trim())
    .filter((t) => t.length >= 3 && !/^(the|and|with|for|from|net|wt|gram|kcal|food|pack)$/.test(t));

  if (cleanTokens.length === 0 && !predictedCategory) {
    return [];
  }

  const ranked: Array<{ id: string; confidence: number; matchReason: string }> = [];

  for (const item of index) {
    let score = 0;
    const reasons: string[] = [];

    if (predictedCategory && item.category === predictedCategory) {
      score += 0.25;
      reasons.push(`Category match (${predictedCategory})`);
    }

    let tokenHits = 0;
    let brandHit = false;
    let exactWordInName = false;

    for (const rawTok of cleanTokens) {
      const tok = normalizeSearchText(rawTok);
      if (!tok || tok.length < 3) continue;
      if (
        item.brandNorm.length >= 3 &&
        item.brandNorm !== 'unknown brand' &&
        (item.brandWords.has(tok) || item.brandWords.has(stemSearchToken(tok)))
      ) {
        brandHit = true;
      }
      const nameHit = scoreTokenAgainstWordSet(tok, item.nameWords, item.nameWordList);
      if (nameHit > 0) {
        tokenHits++;
        const firstWord = item.nameWordList[0];
        if (firstWord === tok && tok.length >= 4) {
          exactWordInName = true;
        }
      }
    }

    if (brandHit) {
      score += 0.38;
      reasons.push(`Brand text matched (${item.brand})`);
    }
    if (exactWordInName) {
      score += 0.28;
      reasons.push('Primary product name matched');
    }
    if (tokenHits > 0) {
      const tokRatio = Math.min(0.42, tokenHits * 0.16);
      score += tokRatio;
      reasons.push(`${tokenHits} label keyword match(es)`);
    }

    if (score >= 0.42 && (brandHit || exactWordInName || tokenHits >= 2)) {
      ranked.push({
        id: item.id,
        confidence: Math.min(0.95, Math.round(score * 100) / 100),
        matchReason: reasons.join(' · '),
      });
    }
  }

  ranked.sort((a, b) => b.confidence - a.confidence);
  const top = ranked.slice(0, limit);
  const products = await getProductsByIds(top.map((t) => t.id));
  const productMap = new Map(products.map((p) => [p.id, p]));

  return top
    .map((entry) => {
      const product = productMap.get(entry.id);
      return product ? { product, confidence: entry.confidence, matchReason: entry.matchReason } : null;
    })
    .filter((x): x is { product: CatalogProduct; confidence: number; matchReason: string } => x !== null);
}

/**
 * Add or update a product record in the local IndexedDB catalog (supports unknown barcode contribution & dataset import).
 */
export async function upsertCatalogProduct(
  rawInput: Omit<Partial<CatalogProduct>, 'nutrition'> & {
    barcode: string;
    productName: string;
    nutrition?: Partial<ProductNutrition>;
  },
  queueForSync = true
): Promise<CatalogProduct> {
  const normalized = normalizeCatalogProduct({
    ...rawInput,
    verificationStatus: rawInput.verificationStatus || 'user_submitted',
    source: rawInput.source || 'User Contributed (Local)',
    lastUpdated: new Date().toISOString().split('T')[0],
  });

  if (!isIndexedDbAvailable()) {
    memoryProducts.set(normalized.id, normalized);
    if (queueForSync) {
      memorySyncQueue.push({ queueId: `sync_${normalized.id}`, type: 'upsert_product', payload: normalized });
    }
    return normalized;
  }

  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_PRODUCTS, 'readwrite');
    tx.objectStore(STORE_PRODUCTS).put(normalized);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  if (searchIndexCache) {
    const idx = searchIndexCache.findIndex((e) => e.id === normalized.id);
    const entry = toSearchIndexEntry(normalized);
    if (idx >= 0) searchIndexCache[idx] = entry;
    else searchIndexCache.unshift(entry);
  }

  if (queueForSync) {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_SYNC_QUEUE, 'readwrite');
      tx.objectStore(STORE_SYNC_QUEUE).put({
        queueId: `sync_${normalized.id}`,
        type: 'upsert_product',
        payload: normalized,
        createdAt: new Date().toISOString(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  }

  return normalized;
}

/**
 * Bulk import & deduplicate an additional JSON product dataset into IndexedDB.
 */
export async function importAdditionalDataset(
  rawRecords: Array<
    Omit<Partial<CatalogProduct>, 'nutrition'> & {
      barcode?: string;
      productName?: string;
      nutrition?: Partial<ProductNutrition>;
    }
  >
): Promise<{ imported: number; duplicatesSkipped: number; invalidSkipped: number }> {
  let invalidSkipped = 0;
  const normalizedList: CatalogProduct[] = [];

  for (const r of rawRecords) {
    const code = cleanBarcodeDigits(r.barcode || '');
    const name = String(r.productName || '').trim();
    if (!code || code.length < 8 || !name) {
      invalidSkipped++;
      continue;
    }
    normalizedList.push(
      normalizeCatalogProduct({
        ...r,
        barcode: code,
        productName: name,
        source: r.source || 'Imported Dataset Pack',
        verificationStatus: r.verificationStatus || 'community',
      })
    );
  }

  const { deduplicated, duplicatesRemoved } = deduplicateCatalogProducts(normalizedList);

  if (!isIndexedDbAvailable()) {
    for (const p of deduplicated) memoryProducts.set(p.id, p);
    return { imported: deduplicated.length, duplicatesSkipped: duplicatesRemoved, invalidSkipped };
  }

  const db = await openDatabase();
  await putProductsInBatches(db, deduplicated, 1500);
  searchIndexCache = null; // refresh lazily on next search

  await setMeta('last_synced_at', new Date().toISOString());
  return { imported: deduplicated.length, duplicatesSkipped: duplicatesRemoved, invalidSkipped };
}

export async function getPendingSyncItems(): Promise<any[]> {
  if (!isIndexedDbAvailable()) return [...memorySyncQueue];
  const db = await openDatabase();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_SYNC_QUEUE, 'readonly');
    const req = tx.objectStore(STORE_SYNC_QUEUE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => resolve([]);
  });
}

export async function clearPendingSyncItem(queueId: string): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  const db = await openDatabase();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_SYNC_QUEUE, 'readwrite');
    tx.objectStore(STORE_SYNC_QUEUE).delete(queueId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function getLocalDbStats(): Promise<LocalDbStats> {
  await ensureCatalogSeeded();
  const entries = await getSearchIndex();
  const version = (await getMeta('catalog_version')) || '2026.12.2';
  const lastSyncedAt = await getMeta('last_synced_at');
  const pending = await getPendingSyncItems();

  const categories: Record<string, number> = {};
  const countries: Record<string, number> = {};
  let verifiedCount = 0;
  let userSubmittedCount = 0;

  for (const p of entries) {
    categories[p.category] = (categories[p.category] || 0) + 1;
    countries[p.country] = (countries[p.country] || 0) + 1;
    if (p.verificationStatus === 'verified') verifiedCount++;
    if (p.verificationStatus === 'user_submitted') userSubmittedCount++;
  }

  return {
    version,
    totalProducts: entries.length,
    verifiedCount,
    userSubmittedCount,
    categories,
    countries,
    lastSyncedAt,
    pendingSyncCount: pending.length,
    storageEngine: 'IndexedDB (PWA Offline)',
  };
}
