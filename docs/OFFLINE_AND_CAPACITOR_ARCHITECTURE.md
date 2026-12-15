# Offline-First PWA & Capacitor Android Architecture

## 1. Progressive Web App (PWA) Implementation

NutriScan-AI uses `vite-plugin-pwa` (`vite.config.ts`) with Workbox runtime caching to operate reliably offline and support OS-level installation on Android, iOS, and Desktop:

- **Web App Manifest (`/public/manifest.json`)**: Configured with `display: "standalone"`, valid RGBA PNG icons (`192x192`, `512x512`, `apple-touch-icon.png`, `pwa-maskable-512x512.png`), theme color `#10B981`, and shortcuts to `Scan Food` (`/scan`) and `History` (`/history`).
- **Service Worker (`registerSW` in `src/main.tsx`)**:
  - Precaches Vite JS/CSS/HTML chunks and static assets (`icon-*.png`, `manifest.json`).
  - `CacheFirst` strategy for `/data/products-catalog.json` and `/data/catalog-manifest.json` (`nutriscan-catalog-data`, 30-day expiry).
  - `CacheFirst` for Google Fonts & TensorFlow Hub / CDN model assets (`nutriscan-ml-models`) and Tesseract traineddata (`nutriscan-ocr-data`).
  - Offline navigation fallback to `/index.html`.
- **In-App Install UX**: `PWAContext`, `PWAInstallBanner`, `PWAInstallButton`, and Settings install card support Chrome/Android `beforeinstallprompt` as well as iOS Safari manual Add-to-Home-Screen instructions.

---

## 2. Offline-First Storage & Sync Architecture

| Data Layer | Storage Engine | Purpose |
| :--- | :--- | :--- |
| **Packaged-Food Catalog (318 products)** | **IndexedDB (`NutriScanLocalDB` v2)** | Stores normalized `CatalogProduct` items indexed by `barcode`, multi-entry `barcodeAliases`, `category`, and `verificationStatus`. |
| **Offline Sync Queue** | **IndexedDB `sync_queue`** | Queues user-contributed products (`AddProductModal`) added offline and flushes to `/api/catalog/contribute` automatically on browser `online` events or manual **Sync Updates Now**. |
| **User Scan History & Preferences** | **Firestore / Express + `localStorage`** | Cached locally per UID (`nutriscan_scans_${uid}`, `nutriscan_cached_profile_${uid}`, `nutriscan_dietary`, `nutriscan_allergies`) so previously authenticated users retain full scan access offline without re-login. |

---

## 3. Capacitor Android Packaging Architecture

`capacitor.config.ts` prepares the built Vite `dist/` bundle for native Android packaging via Capacitor 9 (`@capacitor/core`):

- **App ID**: `com.nutriscan.ai`
- **Web Dir**: `dist`
- **Android Build Steps**:
  1. `npm run build`
  2. `npm install @capacitor/cli @capacitor/android`
  3. `npx cap add android && npx cap sync android`
  4. Enable camera permission in `AndroidManifest.xml` and run `npx cap open android` to generate signed APK/AAB.
- **Native Upgrade Path**: `LocalDbStats` explicitly flags `IndexedDB (PWA Offline)` cleanly behind `src/db/localFoodDb.ts` so a future `@capacitor-community/sqlite` adapter can drop in without altering UI pages or scoring engines.
