# NutriScan-AI Machine Learning Training Pipeline

This folder contains the reproducible training and evaluation workflow for NutriScan-AI's on-device packaged-food category classifier.

## Important Architectural Boundary

NutriScan-AI strictly separates **two different computer-vision problems**:

1. **Product Category Classification (12 classes)** — Trained/evaluated using `MobileNetV2 (alpha=0.5)` on packaging photos (`Biscuits & Cookies`, `Chips & Snacks`, `Chocolates & Confectionery`, `Milk & Dairy`, `Juices & Beverages`, `Noodles & Pasta`, `Breakfast Cereals`, `Sauces & Spreads`, `Protein & Bars`, `Bread & Bakery`, `Condiments & Spices`, `Pantry Staples`).
2. **Exact SKU Identification** — Handled primarily by **GS1 Barcode lookup (IndexedDB)** and **Offline OCR label parsing (Tesseract.js)** + local catalog token matching, because visual similarity across product sizes and flavors makes pure image classification unreliable for exact SKU nutritional lookup.

## Honest Runtime Status

In the web/PWA build, `src/ml/onDeviceClassifier.ts` executes pre-trained **TensorFlow.js MobileNetV2 (`alpha=0.5`)** locally in the browser combined with **Tesseract.js offline OCR** and maps predictions into NutriScan's 12 categories without fabricating SKU identity. After training on a custom packaging photo dataset with the scripts below, copy the exported `tfjs_category_model/` directory into `public/models/category_classifier/` and load it via `tf.loadLayersModel('/models/category_classifier/model.json')`.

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
