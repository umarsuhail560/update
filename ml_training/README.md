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

## Mobile package classifier

Run from the repository root with Node 24, TensorFlow.js, jpeg-js, @tensorflow/tfjs-backend-wasm and Python with NumPy. Keep the local .tools feature cache and package-photos directory. The source is Open Food Facts contributors. The app ships vectors and weights. The training photos stay local.

1. Set FULL_CATALOG=1 and USE_WASM=1 and run node ml_training/train_package_neighbors.cjs. This resumes extraction from available catalog image URLs.
2. Run node ml_training/augment.cjs to generate cropped, dimmed and padded views from cached front photos.
3. Run node ml_training/fit_catalog.cjs to rebuild the quantized nearest-neighbor index and linear baseline.
4. Run python ml_training/train_network.py to evaluate three hidden-layer classifiers and combine them into one mobile network. The original comparison assumes the first 36,423 deduplicated rows retain their order. Keep the feature cache append-only. The split hashes feature vectors. Augmentations of held-out barcodes are excluded. The final network is refit after scoring.
5. Run the TypeScript checks, Vitest and scripts/android-release.ps1. Check the reporting metrics before distribution. The data split cannot exclude similar package designs across different products.

## Extra training data experiments

- Run node ml_training/extra_packages.cjs with the same WASM and jpeg-js dependencies as the catalog trainer. It collects first submitted package images for previously unseen barcodes from Open Food Facts contributors (CC BY-SA), with source URLs saved alongside the vectors in .tools/extra-packages.jsonl. Categories are weak labels inferred from UK, US, French and German product titles. First submitted photos may show the back or side. Keep the local cache to reproduce this run.
- Set ANGLES=1 and run node ml_training/augment.cjs for two rotated lighting variants per available cached front photo. Unset ANGLES afterwards.
- Run python ml_training/train_expanded.py for the expanded experiment and add --photos-only for the comparison without the new rotations. Both retain the original augmentations. Evaluation uses the same catalog split as train_network.py and excludes extra photos with matching barcodes or identical feature vectors. Scores refer to the pre-refit weights. The refitted candidates go to .tools/more-network.json and .tools/photo-network.json. Compare expanded-evaluation.json and photo-evaluation.json with network-evaluation.json.
- Run node ml_training/extend_labels.cjs to compare the original text model, the combined dataset and a separate fallback on a product-name split. The report uses accepted and correct counts, with correct a subset of accepted. These are clean catalog strings, not OCR photos. The script does not replace the live model.

## Combined visual classifier

Use the same cache and dependencies as above. Run `python ml_training/train_expanded.py --photos-only --hybrid` with NumPy available. The gallery must be in exactly the same barcode order as the exported data. The first evaluation fits the transform and neural network without test images. The last fit uses the full data for distribution. Training photos from the additional database vote on categories only.

After checking ml_training/hybrid-evaluation.json, install .tools/hybrid-network.json as src/ml/visualNetwork.json and .tools/category-kernel.bin as public/models/category-kernel.bin together. Update ml_training/network-evaluation.json from the hybrid report. Run Vitest and TypeScript checks. The app uses a 70% similarity and 30% neural probability blend with a 0.65 cutoff. Without the gallery it uses neural predictions alone with a 0.7 cutoff. The existing evaluation split has informed model selection. Validate on independent phone photos before making public accuracy claims.


The expanded trainer enforces a 75% minimum training share using distinct photos before augmentation. The report records train_unique before evaluation and refit_unique for the full fit. The 41,477-photo run used 33,581 training photos plus 1,760 augmentations, with 7,896 benchmark photos. The 0.65 cutoff accepted 869 predictions with 749 correct. Top-1 category accuracy was 3,811/7,896. These scores exclude barcode and OCR fallback. The benchmark influenced weight and cutoff selection. To repeat the similarity weight comparison, run node ml_training/fit_catalog.cjs --export then python ml_training/tune_similarity.py. It reserves 4,000 examples within the training partition. An initial weight of 15 improved the inner split but regressed on the catalog benchmark. The shipped weight of 6 adds regularized category directions to the covariance transform. Both the category directions and covariance are recomputed for each fit.

## Additional package photo trials

The extra_packages.cjs collector added 1,136 distinct Open Food Facts product codes from France and Germany. Filtering retained 1,094 new images. Title-based labels can be noisy. The cache now contains 250 candidate records per category before filtering. Use the cache hash in the trial reports to check the input. The cache is local.

Run train_expanded.py with --hybrid --photos-only for expanded-photo-trial.json and --hybrid for expanded-angle-trial.json. Both used 34,675 distinct training examples and 7,896 separate benchmark examples. The first achieved 3,802 correct and the second 3,779 versus the prior 3,811. Neither was refitted for distribution. These measure first-choice category predictions from images alone. The benchmark has been used for model selection.

## Training label and similarity experiments

Run node ml_training/label_review.test.cjs and python ml_training/test_metric.py to check the label rules and holdout isolation. Use python ml_training/train_expanded.py --photos-only --hybrid --review to generate the reviewed training cache. The rules changed 359 training titles' categories without changing the 7,896 benchmark targets. The review-only run scored 3,785 correct.

On the reviewed cache, python ml_training/learn_metric.py --local tested zero, one, three and six epochs on 4,000 internal validation photos. Correct counts were 1,855, 1,843, 1,881 and 1,862 respectively. Adding --local to the reviewed training command used three epochs, scoring 3,729 on the full benchmark. Neither run replaced the shipped weights. The training images use inferred categories. Measuring field performance requires independently verified photos and labels.
