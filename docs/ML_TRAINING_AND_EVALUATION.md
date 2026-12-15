# On-Device Machine Learning & Offline OCR Architecture

## 1. Strict Separation of Vision Tasks

In packaged-food recognition, subtle visual differences (for example *Regular* vs. *Sugar-Free* vs. *Family Pack*) make pure image-to-nutrition mapping unsafe if an exact SKU is guessed blindly. NutriScan-AI therefore separates three distinct tasks in `src/ml/onDeviceClassifier.ts`:

1. **Task A — Packaging Category Classification (12 classes)**
   - Uses **TensorFlow.js MobileNetV2 (`alpha=0.5`)** running directly inside the browser / WebView (`@tensorflow/tfjs` + `@tensorflow-models/mobilenet`), reinforced by OCR text category cues.
   - Outputs the top-3 predicted categories with confidence scores.
2. **Task B — Offline OCR Nutrition & Label Extraction**
   - Uses **Tesseract.js (`eng` worker)** in `src/ml/ocrLabelParser.ts` to read printed Nutrition Facts tables, ingredient blocks, serving sizes, and printed GS1 barcodes directly on-device.
   - Automatically converts `kJ` → `kcal` ($\div 4.184$) and `sodium (mg)` → `salt (g)` ($\times 2.5 / 1000$).
3. **Task C — Strict Exact Product Identification**
   - Exact SKU lookup triggers **only** if:
     - OCR detects a checksum-valid GS1 barcode matching `NutriScanLocalDB`, **or**
     - Local brand + label keyword matching reaches the strict corroboration threshold (`>= 0.72`).
   - Otherwise, NutriScan-AI either builds a partial scan directly from verified OCR numbers (`analysisSource: 'offline_ocr'`) or transparently renders the **On-Device ML & OCR Analysis** card with candidate suggestions and a prompt to scan the barcode—**never inventing fake nutrition numbers**.

---

## 2. Reproducible Offline Training Workflow (`/ml_training/`)

The `/ml_training/` directory provides Python/Colab scripts to fine-tune a domain-specific 12-class packaging classifier on real packaged-food photography:

| File | Responsibility |
| :--- | :--- |
| `prepare_dataset.py` | Validates category folders against NutriScan's 12 `FoodCategory` labels, filters unreadable/small (`<64px`) images, removes exact MD5 + perceptual dHash (`<=4`) duplicates **before splitting**, and builds stratified 70/15/15 train/val/test sets. |
| `train_category_classifier.py` | Fine-tunes `MobileNetV2(alpha=0.5)` with data augmentation (`RandomFlip`, `RandomRotation`, `RandomZoom`, `RandomContrast`), balanced class weights, early stopping, scikit-learn classification report + confusion matrix export, float16 `.tflite` export, and TensorFlow.js export. |
| `NutriScan_Food_Classifier_Colab.ipynb` | Ready-to-run Google Colab notebook executing the end-to-end training & export workflow. |

---

## 3. Evaluation & Honesty Guarantees

- **Perceptual Deduplication First**: Running dHash before train/test splitting prevents near-duplicate photos of the same wrapper from inflating test accuracy.
- **No Unfounded Accuracy Claims**: Because no proprietary private photo dataset is bundled inside this repository, NutriScan-AI does not report fabricated custom model accuracy figures; instead, `train_category_classifier.py` generates `evaluation_metrics.json` on the user's real dataset at training time, while the live web app honestly uses pre-trained MobileNetV2 (`alpha=0.5`) + Tesseract.js OCR + deterministic IndexedDB matching.
