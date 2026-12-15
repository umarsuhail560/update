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
  brand: string;
  brandLower: string;
  category: FoodCategory;
  categoryLower: string;
  country: string;
  verificationStatus: CatalogProduct['verificationStatus'];
  dataQualityScore: number;
  ingredientsPreviewLower: string;
}

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

// In-memory fallback for environments without IndexedDB (e.g., unit tests / SSR)
const memoryProducts = new Map<string, CatalogProduct>();
const memoryMeta = new Map<string, any>();
const memorySyncQueue: any[] = [];

// Lightweight in-memory search index for <15ms search across 24,000+ products
let searchIndexCache: SearchIndexEntry[] | null = null;
let searchIndexPromise: Promise<SearchIndexEntry[]> | null = null;

function toSearchIndexEntry(p: CatalogProduct): SearchIndexEntry {
  return {
    id: p.id,
    barcode: p.barcode,
    barcodeAliases: p.barcodeAliases || [p.barcode],
    productName: p.productName,
    productNameLower: p.productName.toLowerCase(),
    brand: p.brand,
    brandLower: p.brand.toLowerCase(),
    category: p.category,
    categoryLower: p.category.toLowerCase(),
    country: p.country,
    verificationStatus: p.verificationStatus,
    dataQualityScore: p.dataQualityScore,
    ingredientsPreviewLower: (p.ingredientsText || '').slice(0, 180).toLowerCase(),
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
 * Ensures the preloaded packaged-food catalog (24,000+ products via sharded chunks)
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

/**
 * Fast offline keyword & category search across 24,000+ products using the lightweight in-memory index.
 */
export async function searchProductsOffline(
  queryText: string,
  categoryFilter?: string,
  limit = 40
): Promise<CatalogProduct[]> {
  await ensureCatalogSeeded();
  const index = await getSearchIndex();
  const q = queryText.trim().toLowerCase();
  const digits = cleanBarcodeDigits(queryText);

  const scored: Array<{ id: string; rank: number }> = [];

  for (const item of index) {
    if (categoryFilter && categoryFilter !== 'All' && item.category !== categoryFilter) {
      continue;
    }
    if (!q) {
      scored.push({
        id: item.id,
        rank:
          item.dataQualityScore +
          (item.verificationStatus === 'verified' ? 10 : 0) +
          (item.verificationStatus === 'user_submitted' ? 20 : 0),
      });
      continue;
    }

    let rank = 0;

    if (digits && (item.barcode === digits || item.barcodeAliases.includes(digits))) {
      rank += 200;
    }
    if (item.productNameLower === q) rank += 150;
    else if (item.productNameLower.startsWith(q)) rank += 100;
    else if (item.productNameLower.includes(q)) rank += 75;

    if (item.brandLower.includes(q)) rank += 50;
    if (item.categoryLower.includes(q)) rank += 25;
    if (item.ingredientsPreviewLower.includes(q)) rank += 15;

    // Multi-word partial match
    const tokens = q.split(/\s+/).filter((t) => t.length >= 2);
    if (tokens.length > 1) {
      const hay = `${item.productNameLower} ${item.brandLower} ${item.categoryLower}`;
      const hits = tokens.filter((t) => hay.includes(t)).length;
      if (hits === tokens.length) rank += 65;
      else if (hits > 0) rank += hits * 15;
    }

    if (rank > 0) {
      scored.push({ id: item.id, rank: rank + item.dataQualityScore * 0.05 });
    }
  }

  scored.sort((a, b) => b.rank - a.rank);
  const topIds = scored.slice(0, limit).map((s) => s.id);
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

    for (const tok of cleanTokens) {
      if (
        item.brandLower.length >= 3 &&
        item.brandLower !== 'unknown brand' &&
        (item.brandLower === tok || item.brandLower.includes(tok) || tok.includes(item.brandLower))
      ) {
        brandHit = true;
      }
      if (item.productNameLower.includes(tok)) {
        tokenHits++;
        const firstWord = item.productNameLower.split(/\s+/)[0];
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
