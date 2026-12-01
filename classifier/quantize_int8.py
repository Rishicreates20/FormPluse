#!/usr/bin/env python3
"""Full-integer INT8 TFLite quantization for a Keras image classifier
(built and tested on EfficientNetB3), with a float-vs-INT8 comparison.

What it does
  1. Loads a Keras model (.keras / .h5) or a SavedModel directory.
  2. Converts it twice: a float32 .tflite baseline and a full-integer INT8
     .tflite (int8 weights and activations, integer input/output tensors).
     Calibration uses real images from --calib-dir.
  3. Evaluates Keras, float TFLite and INT8 TFLite on --eval-dir and reports
     top-1 / top-5 accuracy (if the folder has one subfolder per class),
     INT8-vs-float top-1 agreement, file size and CPU latency.
  4. Writes report.json next to the models.

Preprocessing
  Keras' EfficientNetB0-B7 include their own Rescaling/Normalization layers
  and expect raw pixels in [0, 255]. That is the default (--preprocess raw),
  and it pairs well with --io-type uint8: the camera frame goes straight into
  the model with no float math on the device.
  If your model expects [0, 1] or [-1, 1] inputs, pass --preprocess unit or
  --preprocess tf. The script folds that scaling into the input quantization
  parameters, so callers always feed the quantized tensor the script reports.

Example
  python quantize_int8.py --model effnetb3.keras \
      --calib-dir data/train --eval-dir data/val --out-dir out/

Labels for --eval-dir follow tf.keras.utils.image_dataset_from_directory:
class index = position of the subfolder name in sorted order. Pass
--class-names classes.txt (one per line, in model output order) to override.
"""
from __future__ import annotations

import argparse
import json
import os
import random
import sys
import time
from pathlib import Path

import numpy as np

os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
import tensorflow as tf  # noqa: E402

IMG_EXTS = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}


# --------------------------------------------------------------------------- data
def list_images(root: Path) -> list[Path]:
    return sorted(p for p in root.rglob("*") if p.suffix.lower() in IMG_EXTS)


def load_image(path: Path, size: tuple[int, int]) -> np.ndarray:
    """Decode, convert to RGB, resize to (h, w). Returns float32 in [0, 255]."""
    raw = tf.io.read_file(str(path))
    img = tf.io.decode_image(raw, channels=3, expand_animations=False)
    img = tf.image.resize(img, size, method="bilinear", antialias=True)
    return img.numpy().astype(np.float32)


def preprocess(img255: np.ndarray, mode: str) -> np.ndarray:
    if mode == "raw":
        return img255
    if mode == "unit":
        return img255 / 255.0
    if mode == "tf":
        return img255 / 127.5 - 1.0
    raise ValueError(mode)


def labeled_eval_set(root: Path, class_names: list[str] | None):
    """Returns (paths, labels or None, class_names or None)."""
    subdirs = sorted(d.name for d in root.iterdir() if d.is_dir())
    if subdirs:
        names = class_names or subdirs
        index = {n: i for i, n in enumerate(names)}
        paths, labels = [], []
        for d in subdirs:
            if d not in index:
                print(f"  warning: eval folder '{d}' is not in class names, skipped")
                continue
            for p in list_images(root / d):
                paths.append(p)
                labels.append(index[d])
        return paths, np.array(labels), names
    return list_images(root), None, class_names


# ------------------------------------------------------------------------ model
def load_model(path: Path) -> tf.keras.Model:
    if path.is_dir():
        return tf.keras.layers.TFSMLayer(str(path), call_endpoint="serving_default")
    return tf.keras.models.load_model(str(path), compile=False)


def model_input_hw(model, override: int | None) -> tuple[int, int]:
    if override:
        return override, override
    shape = getattr(model, "input_shape", None)
    if shape and shape[1] and shape[2]:
        return int(shape[1]), int(shape[2])
    raise SystemExit("Cannot infer input size from the model; pass --img-size.")


def concrete_fn(model, hw: tuple[int, int]):
    """Batch-1 concrete function, so the TFLite graph has static shapes."""
    spec = tf.TensorSpec([1, hw[0], hw[1], 3], tf.float32, name="image")

    @tf.function(input_signature=[spec])
    def serve(x):
        y = model(x, training=False)
        if isinstance(y, dict):  # TFSMLayer returns a dict
            y = next(iter(y.values()))
        return y

    return serve.get_concrete_function()


def export_saved_model(model, hw, out_dir: Path) -> Path:
    """Write a batch-1 SavedModel for the converter. Keras 3 models must go
    through model.export(): a hand-built tf.function keeps the weights as
    resource variables, which breaks INT8 calibration (READ_VARIABLE error)."""
    path = out_dir / "_serving_savedmodel"
    spec = [tf.TensorSpec([1, hw[0], hw[1], 3], tf.float32, name="image")]
    if hasattr(model, "export"):
        model.export(str(path), format="tf_saved_model", input_signature=spec, verbose=False)
    else:  # TFSMLayer from an existing SavedModel
        module = tf.Module()
        module.model = model
        module.serve = concrete_fn(model, hw)
        tf.saved_model.save(module, str(path), signatures={"serving_default": module.serve})
    return path


def convert(saved_model: Path, hw, rep_paths, mode, io_type, int8: bool) -> bytes:
    conv = tf.lite.TFLiteConverter.from_saved_model(str(saved_model))
    if int8:
        conv.optimizations = [tf.lite.Optimize.DEFAULT]

        def rep_data():
            for p in rep_paths:
                yield [preprocess(load_image(p, hw), mode)[None]]

        conv.representative_dataset = rep_data
        # Fail loudly if any op cannot run in int8, rather than silently
        # falling back to float.
        conv.target_spec.supported_ops = [tf.lite.OpsSet.TFLITE_BUILTINS_INT8]
        conv.inference_input_type = {"uint8": tf.uint8, "int8": tf.int8}[io_type]
        conv.inference_output_type = {"uint8": tf.uint8, "int8": tf.int8}[io_type]
    return conv.convert()


# ------------------------------------------------------------------- inference
class TFLiteRunner:
    def __init__(self, model_bytes: bytes, threads: int):
        self.it = tf.lite.Interpreter(model_content=model_bytes, num_threads=threads)
        self.it.allocate_tensors()
        self.inp = self.it.get_input_details()[0]
        self.out = self.it.get_output_details()[0]

    def __call__(self, x_float: np.ndarray) -> np.ndarray:
        x = x_float
        if self.inp["dtype"] != np.float32:
            scale, zp = self.inp["quantization"]
            info = np.iinfo(self.inp["dtype"])
            x = np.clip(np.round(x / scale + zp), info.min, info.max).astype(self.inp["dtype"])
        self.it.set_tensor(self.inp["index"], x)
        self.it.invoke()
        y = self.it.get_tensor(self.out["index"])
        if self.out["dtype"] != np.float32:
            scale, zp = self.out["quantization"]
            y = (y.astype(np.float32) - zp) * scale
        return y


def evaluate(name, predict, paths, hw, mode, labels, warmup=3):
    preds, times = [], []
    for i, p in enumerate(paths):
        x = preprocess(load_image(p, hw), mode)[None]
        t0 = time.perf_counter()
        y = predict(x)
        if i >= warmup:
            times.append(time.perf_counter() - t0)
        preds.append(np.asarray(y).reshape(-1))
    preds = np.stack(preds)
    res = {"n_images": len(paths),
           "latency_ms_mean": round(1000 * float(np.mean(times)), 2) if times else None}
    if labels is not None:
        top5 = np.argsort(-preds, axis=1)[:, :5]
        res["top1"] = round(float(np.mean(top5[:, 0] == labels)), 4)
        res["top5"] = round(float(np.mean([l in t for l, t in zip(labels, top5)])), 4)
    print(f"  {name:12s} " + ", ".join(f"{k}={v}" for k, v in res.items()))
    return preds, res


# ------------------------------------------------------------------------- main
def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--model", required=True, type=Path, help=".keras, .h5 or SavedModel dir")
    ap.add_argument("--calib-dir", type=Path, help="images for INT8 calibration (searched recursively)")
    ap.add_argument("--calib-count", type=int, default=300, help="calibration images to sample (default 300)")
    ap.add_argument("--eval-dir", type=Path, help="evaluation images; class subfolders give accuracy")
    ap.add_argument("--eval-count", type=int, default=0, help="cap on eval images (0 = all)")
    ap.add_argument("--class-names", type=Path, help="text file, one class per line, model output order")
    ap.add_argument("--out-dir", type=Path, default=Path("tflite_out"))
    ap.add_argument("--name", default=None, help="output file stem (default: model file stem)")
    ap.add_argument("--img-size", type=int, help="override input size (square)")
    ap.add_argument("--preprocess", choices=["raw", "unit", "tf"], default="raw",
                    help="raw=[0,255] (Keras EfficientNet), unit=[0,1], tf=[-1,1]")
    ap.add_argument("--io-type", choices=["uint8", "int8"], default="uint8",
                    help="integer type of the INT8 model's input/output tensors")
    ap.add_argument("--threads", type=int, default=4)
    ap.add_argument("--skip-keras-eval", action="store_true", help="skip evaluating the Keras model")
    ap.add_argument("--seed", type=int, default=0)
    args = ap.parse_args(argv)

    random.seed(args.seed)
    args.out_dir.mkdir(parents=True, exist_ok=True)
    stem = args.name or args.model.stem

    print(f"Loading {args.model}")
    model = load_model(args.model)
    hw = model_input_hw(model, args.img_size)
    print(f"  input {hw[0]}x{hw[1]}x3, preprocess={args.preprocess}")

    if not args.calib_dir:
        raise SystemExit("--calib-dir is required: INT8 calibration needs real images.")
    calib = list_images(args.calib_dir)
    if not calib:
        raise SystemExit(f"No images found under {args.calib_dir}")
    random.shuffle(calib)
    calib = calib[: args.calib_count]
    print(f"  calibration images: {len(calib)}")

    print("Exporting batch-1 SavedModel")
    sm = export_saved_model(model, hw, args.out_dir)

    print("Converting float32 baseline")
    f32 = convert(sm, hw, None, args.preprocess, args.io_type, int8=False)
    f32_path = args.out_dir / f"{stem}_float32.tflite"
    f32_path.write_bytes(f32)

    print("Converting full-integer INT8 (this calibrates on every image, can take a few minutes)")
    t0 = time.time()
    q = convert(sm, hw, calib, args.preprocess, args.io_type, int8=True)
    q_path = args.out_dir / f"{stem}_int8.tflite"
    q_path.write_bytes(q)
    print(f"  done in {time.time() - t0:.0f}s")

    q_runner = TFLiteRunner(q, args.threads)
    report = {
        "model": str(args.model),
        "input_size": list(hw),
        "preprocess": args.preprocess,
        "calibration_images": len(calib),
        "files": {
            "keras_bytes": args.model.stat().st_size if args.model.is_file() else None,
            "float32_tflite": {"path": str(f32_path), "bytes": len(f32)},
            "int8_tflite": {"path": str(q_path), "bytes": len(q)},
            "int8_vs_float32_size_ratio": round(len(q) / len(f32), 3),
        },
        "int8_io": {
            "input_dtype": np.dtype(q_runner.inp["dtype"]).name,
            "input_scale_zero_point": [float(q_runner.inp["quantization"][0]), int(q_runner.inp["quantization"][1])],
            "output_dtype": np.dtype(q_runner.out["dtype"]).name,
            "output_scale_zero_point": [float(q_runner.out["quantization"][0]), int(q_runner.out["quantization"][1])],
        },
    }

    if args.eval_dir:
        names = args.class_names.read_text().split("\n") if args.class_names else None
        names = [n.strip() for n in names if n.strip()] if names else None
        paths, labels, names = labeled_eval_set(args.eval_dir, names)
        if args.eval_count and len(paths) > args.eval_count:
            idx = sorted(random.sample(range(len(paths)), args.eval_count))
            paths = [paths[i] for i in idx]
            labels = labels[idx] if labels is not None else None
        print(f"Evaluating on {len(paths)} images" + (" (labeled)" if labels is not None else " (unlabeled)"))
        ev = {}
        if not args.skip_keras_eval:
            _, ev["keras"] = evaluate("keras", lambda x: model(x, training=False), paths, hw, args.preprocess, labels)
        p_f, ev["float32_tflite"] = evaluate("float32", TFLiteRunner(f32, args.threads), paths, hw, args.preprocess, labels)
        p_q, ev["int8_tflite"] = evaluate("int8", q_runner, paths, hw, args.preprocess, labels)
        ev["int8_float32_top1_agreement"] = round(float(np.mean(p_f.argmax(1) == p_q.argmax(1))), 4)
        if labels is not None:
            ev["top1_drop_int8_vs_float32"] = round(ev["float32_tflite"]["top1"] - ev["int8_tflite"]["top1"], 4)
        report["evaluation"] = ev

    import shutil
    shutil.rmtree(sm, ignore_errors=True)

    rp = args.out_dir / f"{stem}_report.json"
    rp.write_text(json.dumps(report, indent=2))
    mb = lambda b: f"{b / 1e6:.1f} MB"  # noqa: E731
    print("\nSummary")
    print(f"  float32 tflite: {mb(len(f32))}   int8 tflite: {mb(len(q))}  ({report['files']['int8_vs_float32_size_ratio']}x)")
    if "evaluation" in report:
        e = report["evaluation"]
        if "top1_drop_int8_vs_float32" in e:
            print(f"  top-1 float32 {e['float32_tflite']['top1']}  int8 {e['int8_tflite']['top1']}  drop {e['top1_drop_int8_vs_float32']}")
        print(f"  int8 vs float32 top-1 agreement: {e['int8_float32_top1_agreement']}")
        print(f"  latency ms (float32 / int8): {e['float32_tflite']['latency_ms_mean']} / {e['int8_tflite']['latency_ms_mean']}")
    print(f"  report: {rp}")
    return report


if __name__ == "__main__":
    sys.exit(0 if main() else 1)
