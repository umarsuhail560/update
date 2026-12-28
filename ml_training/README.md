# NutriScan-AI Machine Learning Training Pipeline

## Package recognition in the web scanner

The web app uses the bundled MobileNet V1 feature extractor and a nearest-neighbor model in `public/models/packages.json`. The December 18 model contains 666 reference photos for 661 barcodes across 12 categories. Matching uses cosine similarity with one score per barcode. A visual suggestion requires confirmation. The thresholds are heuristics and have no measured population accuracy.

Run these commands from the project root with Node.js and the project dependencies installed.

```sh
npm install --no-save --package-lock=false jpeg-js
node ml_training/train_package_neighbors.cjs
node ml_training/train_package_neighbors.cjs path/to/held-out-photo.jpg
node ml_training/train_labels.cjs
```

Training downloads public package images into `.tools/package-photos` and replaces the model. The second invocation prints nearest references without changing the model. The held-out French Oreo photo used for the smoke test is [available here](https://images.openfoodfacts.org/images/products/762/230/033/6738/front_fr.325.400.jpg). This checks one wrapper only.

Photos are from Open Food Facts contributors under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). Each sample records its source URL. Images were resized and converted into quantized feature vectors.

The label trainer uses Node 24, the catalog shards and the Android food database. It estimates word and phrase weights from 50,199 labeled records. Another 394,788 rows from the US, GB, DE and FR contribute to document frequencies. These sets overlap. The scanner uses the weights to interpret label text, and the web endpoint in `api/catalog.ts` supports product searches and barcode lookups. Deployments must include `android/app/src/main/assets/products.db`. The database comes from the [food data release](https://github.com/codejetnet/food-data/releases/tag/data-20261019-7) and includes Open Food Facts (ODbL) and USDA (public domain).

This folder contains the reproducible training and evaluation workflow for NutriScan-AI's on-device packaged-food category classifier.

## Important Architectural Boundary

NutriScan-AI strictly separates **two different computer-vision problems**:

1. **Product Category Classification (12 classes)** — Trained/evaluated using `MobileNetV2 (alpha=0.5)` on packaging photos (`Biscuits & Cookies`, `Chips & Snacks`, `Chocolates & Confectionery`, `Milk & Dairy`, `Juices & Beverages`, `Noodles & Pasta`, `Breakfast Cereals`, `Sauces & Spreads`, `Protein & Bars`, `Bread & Bakery`, `Condiments & Spices`, `Pantry Staples`).
2. **Exact SKU Identification** — Handled primarily by **GS1 Barcode lookup (IndexedDB)** and **Offline OCR label parsing (Tesseract.js)** + local catalog token matching, because visual similarity across product sizes and flavors makes pure image classification unreliable for exact SKU nutritional lookup.

## Separate category training experiment

The Python workflow below is a separate MobileNetV2 experiment. Its exported classifier is not loaded by the web scanner.

## Folder Structure Expected for Training

```text
data_raw/
  Biscuits & Cookies/
  Chips & Snacks/
  Chocolates & Confectionery/
  ... (remaining canonical categories)
```

## Steps to Run

```bash
pip install -r requirements.txt
python download_images_from_catalog.py --max-per-class 600
python prepare_dataset.py --raw-dir ./data_raw --out-dir ./prepared_dataset
python train_category_classifier.py --data-dir ./prepared_dataset --out-dir ./artifacts
```

Outputs generated under `./artifacts/`:
- `evaluation_metrics.json` (accuracy, precision, recall, F1-score, confusion matrix)
- `labels.json`
- `nutriscan_category_fp16.tflite` (for native Android TFLite / Capacitor integration)
- `tfjs_category_model/` (`model.json` + binary shards for offline PWA WebGL/WASM inference)
