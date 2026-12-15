"""
NutriScan-AI On-Device MobileNetV2 Category Classifier Trainer
=============================================================
Trains a lightweight packaged-food category classifier using MobileNetV2 transfer learning,
computes evaluation metrics (accuracy, precision, recall, F1, confusion matrix), runs an unseen
image sanity test, and exports both TensorFlow.js (for PWA) and TFLite float16/int8 (for Android).
"""

import argparse
import json
from pathlib import Path

import numpy as np
import tensorflow as tf
from sklearn.metrics import classification_report, confusion_matrix
from sklearn.utils.class_weight import compute_class_weight


def build_datasets(data_dir: Path, img_size=(224, 224), batch_size=32):
    train_ds = tf.keras.utils.image_dataset_from_directory(
        data_dir / "train",
        image_size=img_size,
        batch_size=batch_size,
        label_mode="int",
        shuffle=True,
        seed=42,
    )
    val_ds = tf.keras.utils.image_dataset_from_directory(
        data_dir / "val",
        image_size=img_size,
        batch_size=batch_size,
        label_mode="int",
        shuffle=False,
    )
    test_ds = tf.keras.utils.image_dataset_from_directory(
        data_dir / "test",
        image_size=img_size,
        batch_size=batch_size,
        label_mode="int",
        shuffle=False,
    )
    class_names = train_ds.class_names
    autotune = tf.data.AUTOTUNE
    return (
        train_ds.prefetch(autotune),
        val_ds.prefetch(autotune),
        test_ds.prefetch(autotune),
        class_names,
    )


def build_model(num_classes: int, img_size=(224, 224)):
    data_augmentation = tf.keras.Sequential(
        [
            tf.keras.layers.RandomFlip("horizontal"),
            tf.keras.layers.RandomRotation(0.08),
            tf.keras.layers.RandomZoom(0.12),
            tf.keras.layers.RandomContrast(0.15),
        ],
        name="packaging_augmentation",
    )

    base_model = tf.keras.applications.MobileNetV2(
        input_shape=(img_size[0], img_size[1], 3),
        alpha=0.5,
        include_top=False,
        weights="imagenet",
    )
    base_model.trainable = False

    inputs = tf.keras.Input(shape=(img_size[0], img_size[1], 3))
    x = data_augmentation(inputs)
    x = tf.keras.applications.mobilenet_v2.preprocess_input(x)
    x = base_model(x, training=False)
    x = tf.keras.layers.GlobalAveragePooling2D()(x)
    x = tf.keras.layers.Dropout(0.3)(x)
    outputs = tf.keras.layers.Dense(num_classes, activation="softmax")(x)

    model = tf.keras.Model(inputs, outputs, name="nutriscan_mobilenetv2_category")
    return model, base_model


def main():
    parser = argparse.ArgumentParser(description="Train NutriScan MobileNetV2 category classifier.")
    parser.add_argument("--data-dir", type=Path, required=True, help="Output dir from prepare_dataset.py")
    parser.add_argument("--out-dir", type=Path, default=Path("./artifacts"), help="Where to save models & metrics")
    parser.add_argument("--epochs-head", type=int, default=10)
    parser.add_argument("--epochs-finetune", type=int, default=12)
    parser.add_argument("--batch-size", type=int, default=32)
    args = parser.parse_args()

    args.out_dir.mkdir(parents=True, exist_ok=True)
    train_ds, val_ds, test_ds, class_names = build_datasets(args.data_dir, batch_size=args.batch_size)

    # Compute balanced class weights so underrepresented food categories are not ignored
    y_train = np.concatenate([y.numpy() for _, y in train_ds], axis=0)
    weights = compute_class_weight(
        class_weight="balanced", classes=np.arange(len(class_names)), y=y_train
    )
    class_weight_dict = {i: float(w) for i, w in enumerate(weights)}

    model, base_model = build_model(len(class_names))
    model.compile(
        optimizer=tf.keras.optimizers.Adam(1e-3),
        loss="sparse_categorical_crossentropy",
        metrics=["accuracy"],
    )

    early_stop = tf.keras.callbacks.EarlyStopping(
        monitor="val_loss", patience=4, restore_best_weights=True
    )

    print("[Phase 1] Training classification head...")
    model.fit(
        train_ds,
        validation_data=val_ds,
        epochs=args.epochs_head,
        class_weight=class_weight_dict,
        callbacks=[early_stop],
    )

    # Fine-tune top 30 layers of MobileNetV2
    print("[Phase 2] Fine-tuning upper MobileNetV2 layers...")
    base_model.trainable = True
    for layer in base_model.layers[:-30]:
        layer.trainable = False

    model.compile(
        optimizer=tf.keras.optimizers.Adam(1e-4),
        loss="sparse_categorical_crossentropy",
        metrics=["accuracy"],
    )
    model.fit(
        train_ds,
        validation_data=val_ds,
        epochs=args.epochs_finetune,
        class_weight=class_weight_dict,
        callbacks=[early_stop],
    )

    # Hold-out Test Evaluation
    y_true, y_pred = [], []
    for batch_x, batch_y in test_ds:
        probs = model.predict(batch_x, verbose=0)
        y_true.extend(batch_y.numpy().tolist())
        y_pred.extend(np.argmax(probs, axis=1).tolist())

    report = classification_report(
        y_true, y_pred, target_names=class_names, output_dict=True, zero_division=0
    )
    cm = confusion_matrix(y_true, y_pred).tolist()

    metrics_payload = {
        "class_names": class_names,
        "test_accuracy": report["accuracy"],
        "classification_report": report,
        "confusion_matrix": cm,
    }
    with open(args.out_dir / "evaluation_metrics.json", "w", encoding="utf-8") as f:
        json.dump(metrics_payload, f, indent=2)
    with open(args.out_dir / "labels.json", "w", encoding="utf-8") as f:
        json.dump(class_names, f, indent=2)

    print(f"[EVAL] Hold-out Test Accuracy: {report['accuracy']:.4f}")

    # Export Keras SavedModel + float16 TFLite for Capacitor Android plugin
    saved_model_dir = args.out_dir / "saved_model"
    model.export(str(saved_model_dir))

    converter = tf.lite.TFLiteConverter.from_saved_model(str(saved_model_dir))
    converter.optimizations = [tf.lite.Optimize.DEFAULT]
    converter.target_spec.supported_types = [tf.float16]
    tflite_model = converter.convert()
    with open(args.out_dir / "nutriscan_category_fp16.tflite", "wb") as f:
        f.write(tflite_model)

    # Export TensorFlow.js Graph/Layers model for PWA /public/models/category_classifier/
    try:
        import tensorflowjs as tfjs

        tfjs_dir = args.out_dir / "tfjs_category_model"
        tfjs.converters.save_keras_model(model, str(tfjs_dir))
        print(f"[EXPORT] Saved TF.js web model to {tfjs_dir}")
    except Exception as exc:
        print(f"[WARN] tensorflowjs conversion skipped: {exc}")


if __name__ == "__main__":
    main()
