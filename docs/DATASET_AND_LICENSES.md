# Packaged-Food Dataset Pipeline & Licensing Attribution

## 1. Overview

NutriScan-AI avoids querying paid LLMs on every scan by building an **offline-first packaged-food catalog** stored outside the JavaScript bundle (`/public/data/products-catalog.json`, 386 KB) and indexed inside **IndexedDB (`NutriScanLocalDB`)** on startup.

The offline pipeline is implemented in `scripts/build-food-catalog.ts` using deterministic cleaning utilities (`src/utils/catalogUtils.ts`).

---

## 2. Data Sources & Licenses

| Source | License | Usage & Attribution |
| :--- | :--- | :--- |
| **Open Food Facts API v2** (`world.openfoodfacts.org`) | **Open Database License (ODbL-1.0)** | Primary multi-country packaged-food barcode, ingredient, additive, and nutrient records across India, USA, France, Germany, Italy, UK, and UAE. Attribution is preserved per record (`source` and `license` fields). |
| **Curated Reference Seed Catalog** | **CC0 / Public Product Label Reference** | 25 staple global & regional packaged foods (dairy, biscuits, noodles, spreads, oats, beverages) verified against standard packaging labels to guarantee offline resilience even during offline pipeline runs. |
| **User-Contributed Products** (`AddProductModal`) | **Community Contribution** | Users can add unrecognized barcodes directly to `NutriScanLocalDB` offline; additions are queued in `sync_queue` and synced to `/api/catalog/contribute` when online. |

---

## 3. Pipeline Cleaning & Deduplication Statistics

Exact metrics recorded in `docs/DATASET_PIPELINE_REPORT.json`:
- **Curated Seed Products**: `25`
- **Raw Open Food Facts Records Fetched**: `300` (across India, USA, UK, Italy, France, Germany, UAE)
- **Rejected Records**:
  - Invalid GS1 checksum: `3`
  - Missing product name: `2`
  - Insufficient metadata: `1`
- **Duplicates Removed (canonical barcode deduplication keeping highest quality score)**: `1`
- **Final Clean Catalog Size**: **`318` packaged-food products**
- **Verified High-Quality Records**: **`309` products**
- **Average Data Quality Score**: **`97 / 100`**

### Category Coverage (12 Canonical Categories)

- Noodles & Pasta (`71`)
- Milk & Dairy (`65`)
- Chips & Snacks (`56`)
- Bread & Bakery (`35`)
- Chocolates & Confectionery (`18`)
- Condiments & Spices (`18`)
- Sauces & Spreads (`16`)
- Pantry Staples (`14`)
- Juices & Beverages (`11`)
- Breakfast Cereals (`7`)
- Biscuits & Cookies (`5`)
- Protein & Bars (`2`)

---

## 4. Barcode Validation & Variant Normalization

Every barcode undergoes:
1. Digit normalization (`cleanBarcodeDigits`).
2. **GS1 Modulo-10 check-digit verification** (`isValidGS1Barcode`) for EAN-8, UPC-A (12), EAN-13, and GTIN-14.
3. Bidirectional **UPC-A ↔ EAN-13** alias indexing (`barcodeAliases` multi-entry index in IndexedDB) so a 12-digit UPC-A scanner hit matches a 13-digit leading-zero EAN-13 database record in $O(1)$ time.
4. Salt/Sodium unit harmonization (`saltG = sodiumMg * 2.5 / 1000` when one is absent) and missing-field transparency (`missingFields[]`).
