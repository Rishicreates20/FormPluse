#!/usr/bin/env python3
"""Train an EfficientNetB3 exercise classifier by transfer learning.

    python classifier/train.py --frames frames/ --out models/exercise/

Stage 1 trains a new classification head on a frozen ImageNet backbone.
Stage 2 unfreezes the top of the backbone (BatchNorm stays frozen) and
fine-tunes at a low learning rate. The best weights by validation loss are
kept. Strong augmentation (flip, crop/zoom, rotation, colour) in the input
pipeline pushes the model to look at the body rather than the room.

Outputs in --out:
    exercise_effnetb3.keras   float model (input: 300x300 RGB, pixels 0-255)
    classes.txt               class names in output order
    train_report.json         per-split accuracy and confusion matrix

Then quantize:
    python classifier/quantize_int8.py --model <out>/exercise_effnetb3.keras \
        --calib-dir frames/train --eval-dir frames/test \
        --class-names <out>/classes.txt --out-dir <out> --name exercise_effnetb3
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path

import numpy as np

os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
import tensorflow as tf  # noqa: E402

IMG = 300  # EfficientNetB3 native resolution


def augmenter():
    return tf.keras.Sequential([
        tf.keras.layers.RandomFlip("horizontal"),
        tf.keras.layers.RandomRotation(0.06),
        tf.keras.layers.RandomZoom((-0.25, 0.1)),
        tf.keras.layers.RandomTranslation(0.1, 0.1),
        tf.keras.layers.RandomBrightness(0.25, value_range=(0, 255)),
        tf.keras.layers.RandomContrast(0.3),
    ], name="augment")


def datasets(frames: Path, batch: int, seed: int):
    kw = dict(image_size=(IMG, IMG), batch_size=batch, label_mode="int", crop_to_aspect_ratio=True)
    train = tf.keras.utils.image_dataset_from_directory(frames / "train", shuffle=True, seed=seed, **kw)
    classes = train.class_names
    val = tf.keras.utils.image_dataset_from_directory(frames / "val", shuffle=False, class_names=classes, **kw)
    test = None
    if (frames / "test").exists() and any((frames / "test").rglob("*.jpg")):
        test = tf.keras.utils.image_dataset_from_directory(frames / "test", shuffle=False,
                                                           class_names=classes, **kw)
    auto = tf.data.AUTOTUNE
    aug = augmenter()
    train = train.cache().map(lambda x, y: (tf.clip_by_value(aug(x, training=True), 0, 255), y),
                              num_parallel_calls=auto)
    return (train.prefetch(auto), val.cache().prefetch(auto),
            test.cache().prefetch(auto) if test else None, classes)


def build_model(n_classes: int, dropout: float):
    base = tf.keras.applications.EfficientNetB3(include_top=False, weights="imagenet",
                                                input_shape=(IMG, IMG, 3))
    base.trainable = False
    inp = tf.keras.Input((IMG, IMG, 3), name="image")
    x = base(inp, training=False)  # keep BatchNorm in inference mode, also when unfrozen
    x = tf.keras.layers.GlobalAveragePooling2D()(x)
    x = tf.keras.layers.Dropout(dropout)(x)
    out = tf.keras.layers.Dense(n_classes, activation="softmax", name="probs")(x)
    return tf.keras.Model(inp, out, name="exercise_effnetb3"), base


def class_weights(frames: Path, classes: list[str]) -> dict[int, float]:
    n = np.array([len(list((frames / "train" / c).glob("*.jpg"))) for c in classes], dtype=float)
    w = n.sum() / (len(classes) * np.maximum(n, 1))
    return {i: float(v) for i, v in enumerate(w)}


def evaluate(model, ds, n_classes):
    y_true, y_pred = [], []
    for x, y in ds:
        y_true.append(y.numpy())
        y_pred.append(model.predict_on_batch(x).argmax(1))
    y_true, y_pred = np.concatenate(y_true), np.concatenate(y_pred)
    cm = np.zeros((n_classes, n_classes), int)
    for t, p in zip(y_true, y_pred):
        cm[t, p] += 1
    return {"n": int(len(y_true)), "accuracy": round(float((y_true == y_pred).mean()), 4),
            "confusion_matrix": cm.tolist()}


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--frames", type=Path, required=True, help="output of build_dataset.py")
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--batch", type=int, default=16)
    ap.add_argument("--head-epochs", type=int, default=8)
    ap.add_argument("--finetune-epochs", type=int, default=8)
    ap.add_argument("--finetune-layers", type=int, default=60, help="backbone layers unfrozen in stage 2")
    ap.add_argument("--dropout", type=float, default=0.3)
    ap.add_argument("--seed", type=int, default=0)
    args = ap.parse_args(argv)

    tf.keras.utils.set_random_seed(args.seed)
    args.out.mkdir(parents=True, exist_ok=True)
    train, val, test, classes = datasets(args.frames, args.batch, args.seed)
    print("classes:", classes)
    model, base = build_model(len(classes), args.dropout)
    cw = class_weights(args.frames, classes)
    ckpt = args.out / "exercise_effnetb3.keras"
    cbs = lambda: [  # noqa: E731
        tf.keras.callbacks.ModelCheckpoint(str(ckpt), monitor="val_loss", save_best_only=True),
        tf.keras.callbacks.EarlyStopping(monitor="val_loss", patience=4, restore_best_weights=True),
    ]

    print("\nStage 1: train head on frozen backbone")
    model.compile(optimizer=tf.keras.optimizers.Adam(1e-3), loss="sparse_categorical_crossentropy",
                      metrics=["accuracy"])
    h1 = model.fit(train, validation_data=val, epochs=args.head_epochs, class_weight=cw, callbacks=cbs())

    h2 = None
    if args.finetune_epochs > 0:
        print(f"\nStage 2: fine-tune top {args.finetune_layers} backbone layers")
        base.trainable = True
        for layer in base.layers[:-args.finetune_layers]:
            layer.trainable = False
        for layer in base.layers:
            if isinstance(layer, tf.keras.layers.BatchNormalization):
                layer.trainable = False
        model.compile(optimizer=tf.keras.optimizers.Adam(1e-5), loss="sparse_categorical_crossentropy",
                      metrics=["accuracy"])
        h2 = model.fit(train, validation_data=val, epochs=args.finetune_epochs, class_weight=cw,
                       callbacks=cbs())

    # Augmentation runs in the tf.data pipeline, so the saved model is
    # deployment-ready as is. Reload the best checkpoint.
    deploy = tf.keras.models.load_model(str(ckpt), compile=False)
    (args.out / "classes.txt").write_text("\n".join(classes) + "\n")

    report = {"classes": classes, "image_size": IMG,
              "history": {"head": h1.history, "finetune": h2.history if h2 else None},
              "val": evaluate(deploy, val, len(classes))}
    if test is not None:
        report["test"] = evaluate(deploy, test, len(classes))
    ds_info = args.frames / "dataset.json"
    if ds_info.exists():
        report["dataset"] = json.loads(ds_info.read_text())
    (args.out / "train_report.json").write_text(json.dumps(report, indent=2, default=float))
    print("\nval accuracy:", report["val"]["accuracy"],
          "| test accuracy:", report.get("test", {}).get("accuracy"))
    print("saved", ckpt)


if __name__ == "__main__":
    main()
