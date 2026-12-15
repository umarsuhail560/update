# NutriScan-AI: Comprehensive Academic & Engineering Project Report

> **Project**: Transformation of NutriScan-AI into an Installable, Offline-First, Machine-Learning-Powered Packaged-Food Intelligence Mobile Application  
> **Repository**: `NutriScan-AI` (`umarsuhail560/NutriScan-AI`)  
> **Stack**: React 19, TypeScript, Vite 6, Tailwind CSS 4, Express, Firebase Auth/Firestore, IndexedDB, Workbox PWA, TensorFlow.js MobileNetV2, Tesseract.js OCR, Capacitor

---

## 1. Abstract & Problem Statement

Standard packaged-food scanner apps frequently fail in two ways: (1) they rely heavily on cloud LLM calls for every barcode or label scan, creating latency, API costs, and complete failure inside supermarkets with weak cellular signal; and (2) black-box AI scores neither explain *why* a score was assigned nor separate personal allergies from generic product nutrition.

**NutriScan-AI** solves these challenges by adopting a **preloaded, offline-first database + on-device ML/OCR + deterministic scoring architecture**. All 318 verified packaged-food products are cleaned ahead of time (`scripts/build-food-catalog.ts`), stored outside the main JavaScript bundle, and indexed in browser **IndexedDB** (`NutriScanLocalDB`). When a user scans a barcode, searches products, compares two items, or photographs a food label offline, NutriScan-AI performs $O(1)$ local lookups, on-device TensorFlow.js classification, Tesseract.js OCR parsing, and explainable FSA/NOVA-inspired health scoring without invoking external paid LLM APIs.

---

## 2. Core Objectives Achieved

1. **Installable Mobile App (PWA + Capacitor)**: Valid PWA manifest, regenerated RGBA PNG icons, Workbox offline caching (`vite-plugin-pwa`), Android/iOS install banners and buttons, offline status banner (`OfflineIndicator`), and `capacitor.config.ts`.
2. **Secure Auth & Offline Continuity**: Registration with Full Name, Email, Password, and **Confirm Password**; login with offline fallback for previously registered local users; password hashing; cached profile continuity offline; personal allergy and dietary preferences synced across Settings, Profile, Dashboard, Result, and Firestore rules.
3. **Preloaded Multi-Country Packaged-Food Database**: **318 cleaned & deduplicated products** across 12 canonical categories and 10+ countries with GS1 Modulo-10 check-digit verification and bidirectional UPC-A/EAN-13 alias indexing.
4. **Offline-First Barcode & Image Intelligence**: Zero-LLM standard scan pipeline (`analyzeBarcodeOfflineFirst`, `analyzeImageOfflineFirst`) combining IndexedDB lookup, MobileNetV2 (`alpha=0.5`) category prediction, and Tesseract.js OCR label parsing—with honest "unknown product" UX (`AddProductModal`) instead of hallucinated numbers.
5. **Explainable Nutrition & Allergy Engine**: Transparent 0–100 score formula (`NutriScan-FSA-NOVA v1.0`), 40+ curated ingredient/E-number reference rules, conservative `'unclassified'` status for unfamiliar ingredients, and distinct personal allergy alert banners.

---

## 3. System Architecture

```text
+-------------------------------------------------------------------+
|                   React 19 + Vite PWA Frontend                    |
|  ScannerPage | BarcodeModal | SearchPage | ResultPage | Compare   |
+------+-------------+---------------+---------------+--------------+
       |             |               |               |
       v             v               v               v
+--------------+ +------------+ +-----------+ +---------------------+
| On-Device ML | | Tesseract  | | IndexedDB | | Deterministic Core  |
| MobileNetV2  | | Offline    | | LocalDB   | | - HealthScoreEngine |
| (TF.js 0.5)  | | OCR Parser | | (318 SKUs)| | - IngredientAnalyzer|
+--------------+ +------------+ +-----+-----+ +---------------------+
                                      |
                        Online Only (Sync / Fallback)
                                      v
+-------------------------------------------------------------------+
|  Express API (/api/*)  |  Firebase Auth & Firestore | OpenFoodFacts|
+-------------------------------------------------------------------+
```

---

## 4. Database Schema & Storage Design

- **IndexedDB (`NutriScanLocalDB` v2)**:
  - `products`: Keyed by `id`, indexed by `barcode`, multi-entry `barcodeAliases`, `category`, and `verificationStatus`.
  - `meta`: Stores `catalog_version`, `catalog_manifest`, and `last_synced_at`.
  - `sync_queue`: Queues offline user product additions (`upsert_product`) until online sync to `/api/catalog/contribute`.
- **Cloud Firestore (`firestore.rules` + `firebase-blueprint.json`)**:
  - `users/{userId}`: Profile stats plus bounded `dietaryPreferences`, `allergyPreferences`, and `achievements`.
  - `scans/{scanId}`: Per-user scan records protected by strict owner-only read/write rules (`request.auth.uid == resource.data.userId`). Large `data:image` camera blobs (>48 KB) are stripped from cloud writes to stay well under Firestore's 1 MB document ceiling while staying cached locally.

---

## 5. Offline Barcode, Search, Comparison & Q&A Pipelines

1. **Barcode (`analyzeBarcodeOfflineFirst`)**:
   - Normalizes digits and checks `barcodeAliases` in IndexedDB first ($O(1)$).
   - Only if missing locally *and* `navigator.onLine === true`, queries Open Food Facts v2 API (`world.openfoodfacts.org/api/v2/product/{code}.json`), normalizes, caches in IndexedDB, and returns a deterministic `FoodScan`.
   - If not found, presents the **Product Not Found Locally** dialog offering **Add Product to Local Database** or **Scan Label via Offline OCR**.
2. **Search (`searchProductsOfflineFirst`)**:
   - Supports offline keyword search + 12 category filter chips immediately on load.
3. **Comparison (`compareProductsOfflineFirst`) & Q&A (`askProductQuestionOfflineFirst`)**:
   - Compute nutrient deltas, winner headlines, allergy conflict notices, and grounded answers for kids/diabetics/weight/additives/alternatives completely offline.

---

## 6. On-Device ML & Offline OCR Pipeline

Detailed in `docs/ML_TRAINING_AND_EVALUATION.md`, NutriScan-AI separates **12-class packaging category prediction** from **exact SKU identification**. Reproducible training scripts (`ml_training/prepare_dataset.py` and `ml_training/train_category_classifier.py`) deduplicate datasets via perceptual dHash prior to stratified splitting and export both TensorFlow.js and float16 TFLite models.

---

## 7. Security, Privacy & Integrity

- Passwords are never stored as plaintext (Firebase Auth on cloud; salted cryptographic hashing in local auth).
- Firestore Security Rules block cross-user read/write access on private `users` and `scans` collections and validate bounded preference arrays.
- API keys remain strictly server-side (`process.env`) and `.env.example` contains zero secrets.
- Unknown products and unfamiliar ingredients never receive fabricated nutritional data or false toxicity claims.

---

## 8. Limitations & Future Work

1. **Pre-trained vs. Custom Packaging Weights**: While `ml_training/` provides the full transfer-learning pipeline, live web inference currently uses pre-trained MobileNetV2 (`alpha=0.5`) mapped to food categories plus Tesseract.js OCR until a user supplies a domain-specific training folder to fine-tune custom weights.
2. **Native Android Binary Compilation**: `capacitor.config.ts` is ready; building the final signed `.apk`/`.aab` requires running `npx cap add android` inside an environment with Android Studio SDK tools installed.
3. **Multilingual OCR Packs**: Offline Tesseract defaults to `eng`; regional packs (`hin`, `fra`, `deu`, `spa`, `ara`) can be preloaded alongside the app assets for non-English ingredient labels.
