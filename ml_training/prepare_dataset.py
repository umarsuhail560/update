"""
NutriScan-AI Dataset Preparation & Leak-Free Split Script
=======================================================
Prepares packaged-food category images by:
1. Validating class folders against NutriScan's 12 canonical FoodCategory labels
2. Verifying readable RGB images and filtering corrupt/tiny images (< 64x64)
3. Removing exact MD5 duplicates and near-duplicate images (perceptual hash dHash <= 4)
   BEFORE train/val/test splitting so duplicates never leak across splits
4. Producing a stratified 70% train / 15% val / 15% test split + manifest JSON
"""

import argparse
import hashlib
import json
import os
import shutil
from collections import defaultdict
from pathlib import Path

from PIL import Image, UnidentifiedImageError
import imagehash
from sklearn.model_selection import train_test_split

CANONICAL_CATEGORIES = [
    "Biscuits & Cookies",
    "Chips & Snacks",
    "Chocolates & Confectionery",
    "Milk & Dairy",
    "Juices & Beverages",
    "Noodles & Pasta",
    "Breakfast Cereals",
    "Sauces & Spreads",
    "Protein & Bars",
    "Bread & Bakery",
    "Condiments & Spices",
    "Pantry Staples",
]

VALID_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}


def validate_and_deduplicate(raw_dir: Path, min_size: int = 64, dhash_threshold: int = 4):
    kept_records = []
    seen_md5 = set()
    seen_dhashes = []
    rejected = defaultdict(int)

    for class_dir in sorted(raw_dir.iterdir()):
        if not class_dir.is_dir():
            continue
        label = class_dir.name
        if label not in CANONICAL_CATEGORIES:
            print(f"[WARN] Non-canonical folder skipped: {label}")
            rejected["non_canonical_label"] += 1
            continue

        for img_path in sorted(class_dir.rglob("*")):
            if img_path.suffix.lower() not in VALID_EXTS:
                continue

            # Exact byte MD5 check
            with open(img_path, "rb") as f:
                md5 = hashlib.md5(f.read()).hexdigest()
            if md5 in seen_md5:
                rejected["exact_duplicate"] += 1
                continue

            # Corrupt / resolution check + perceptual dHash deduplication
            try:
                with Image.open(img_path) as im:
                    im.verify()
                with Image.open(img_path) as im:
                    rgb = im.convert("RGB")
                    if rgb.width < min_size or rgb.height < min_size:
                        rejected["too_small"] += 1
                        continue
                    dhash = imagehash.dhash(rgb)
            except (UnidentifiedImageError, OSError):
                rejected["corrupt_image"] += 1
                continue

            if any((dhash - prev) <= dhash_threshold for prev in seen_dhashes):
                rejected["near_duplicate"] += 1
                continue

            seen_md5.add(md5)
            seen_dhashes.append(dhash)
            kept_records.append({"path": str(img_path), "label": label, "md5": md5})

    return kept_records, dict(rejected)


def create_stratified_splits(records, output_dir: Path, seed: int = 42):
    if len(records) < 30:
        raise ValueError(
            f"Found only {len(records)} clean images. Need at least 30 images across categories to split."
        )

    labels = [r["label"] for r in records]
    train_rec, temp_rec = train_test_split(
        records, test_size=0.30, stratify=labels, random_state=seed
    )
    temp_labels = [r["label"] for r in temp_rec]
    val_rec, test_rec = train_test_split(
        temp_rec, test_size=0.50, stratify=temp_labels, random_state=seed
    )

    splits = {"train": train_rec, "val": val_rec, "test": test_rec}
    if output_dir.exists():
        shutil.rmtree(output_dir)

    summary = {"total_clean": len(records), "splits": {}}
    for split_name, items in splits.items():
        class_counts = defaultdict(int)
        for item in items:
            dest_dir = output_dir / split_name / item["label"]
            dest_dir.mkdir(parents=True, exist_ok=True)
            src = Path(item["path"])
            dest_file = dest_dir / f"{item['md5'][:10]}_{src.name}"
            shutil.copy2(src, dest_file)
            class_counts[item["label"]] += 1
        summary["splits"][split_name] = {
            "count": len(items),
            "per_class": dict(class_counts),
        }

    with open(output_dir / "dataset_split_report.json", "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)
    return summary


def main():
    parser = argparse.ArgumentParser(description="Clean & split NutriScan packaged food images.")
    parser.add_argument("--raw-dir", type=Path, required=True, help="Directory with <category>/*.jpg folders")
    parser.add_argument("--out-dir", type=Path, default=Path("./prepared_dataset"), help="Output directory")
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    records, rejected = validate_and_deduplicate(args.raw_dir)
    print(f"[INFO] Valid unique images retained: {len(records)}")
    print(f"[INFO] Rejected breakdown: {rejected}")

    summary = create_stratified_splits(records, args.out_dir, seed=args.seed)
    print("[SUCCESS] Stratified dataset created:")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
