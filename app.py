"""
Flask backend for the Sign Language web app.

Browser (MediaPipe JS) finds the hand landmarks from the webcam and sends the
63 numbers here; the RandomForest model turns them into one of the 15 words.
"""
import csv
import threading
from pathlib import Path

import joblib
import numpy as np
from flask import Flask, jsonify, render_template, request, send_from_directory

import train_model
from features import CSV_HEADER, NUM_FEATURES, WORDS, clean_label, normalize_landmarks

BASE = Path(__file__).resolve().parent
DATA_CSV = train_model.DATA_CSV
MODEL_PATH = train_model.MODEL_PATH

app = Flask(__name__)
csv_lock = threading.Lock()
_model_cache = {"mtime": None, "bundle": None}


def get_model():
    """Load the model, reloading automatically after it is re-trained."""
    if not MODEL_PATH.exists():
        _model_cache.update(mtime=None, bundle=None)
        return None
    mtime = MODEL_PATH.stat().st_mtime
    if _model_cache["mtime"] != mtime:
        _model_cache["bundle"] = joblib.load(MODEL_PATH)
        _model_cache["mtime"] = mtime
    return _model_cache["bundle"]


def error(message, status=400, **extra):
    return jsonify({"error": message, **extra}), status


def parse_landmarks(values):
    if not isinstance(values, list) or len(values) != NUM_FEATURES:
        raise ValueError(f"Expected {NUM_FEATURES} landmark numbers.")
    arr = np.asarray(values, dtype=np.float64)
    if not np.all(np.isfinite(arr)):
        raise ValueError("Landmarks contain invalid numbers.")
    return arr


def read_counts():
    counts = {w: 0 for w in WORDS}
    if DATA_CSV.exists():
        with open(DATA_CSV, newline="", encoding="utf-8") as f:
            for row in csv.reader(f):
                if row:
                    label = clean_label(row[0])
                    if label in counts:
                        counts[label] += 1
    return counts


# ---------- pages ----------
@app.get("/")
def index():
    return render_template("index.html", words=WORDS)


@app.get("/collect")
def collect_page():
    return render_template("collect.html", words=WORDS)


# ---------- API ----------
@app.get("/api/health")
def health():
    bundle = get_model()
    return jsonify({"model_ready": bundle is not None, "words": WORDS})


@app.post("/api/predict")
def predict():
    bundle = get_model()
    if bundle is None:
        return error("The model is not trained yet.", 503, code="model_not_trained")
    payload = request.get_json(silent=True) or {}
    try:
        landmarks = parse_landmarks(payload.get("landmarks"))
    except (ValueError, TypeError) as err:
        return error(str(err))
    features = normalize_landmarks(landmarks).reshape(1, -1)
    model = bundle["model"]
    probs = model.predict_proba(features)[0]
    order = np.argsort(probs)[::-1][:3]
    top = [{"word": str(model.classes_[i]), "confidence": round(float(probs[i]), 4)} for i in order]
    return jsonify({"word": top[0]["word"], "confidence": top[0]["confidence"], "top": top})


@app.get("/api/stats")
def stats():
    return jsonify({"counts": read_counts(), "model_ready": get_model() is not None})


@app.post("/api/collect")
def collect():
    payload = request.get_json(silent=True) or {}
    label = clean_label(payload.get("label", ""))
    if label not in WORDS:
        return error("Unknown word.")
    samples = payload.get("samples")
    if not isinstance(samples, list) or not 1 <= len(samples) <= 600:
        return error("Send between 1 and 600 samples.")
    rows = []
    try:
        for s in samples:
            rows.append([label] + [round(float(v), 6) for v in parse_landmarks(s)])
    except (ValueError, TypeError) as err:
        return error(str(err))
    with csv_lock:
        DATA_CSV.parent.mkdir(parents=True, exist_ok=True)
        is_new = not DATA_CSV.exists() or DATA_CSV.stat().st_size == 0
        with open(DATA_CSV, "a", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            if is_new:
                writer.writerow(CSV_HEADER)
            writer.writerows(rows)
    return jsonify({"saved": len(rows), "counts": read_counts()})


@app.post("/api/clear")
def clear_word():
    label = clean_label((request.get_json(silent=True) or {}).get("label", ""))
    if label not in WORDS:
        return error("Unknown word.")
    with csv_lock:
        if DATA_CSV.exists():
            with open(DATA_CSV, newline="", encoding="utf-8") as f:
                kept = [r for r in csv.reader(f) if r and clean_label(r[0]) != label]
            with open(DATA_CSV, "w", newline="", encoding="utf-8") as f:
                csv.writer(f).writerows(kept)
    return jsonify({"counts": read_counts()})


@app.post("/api/train")
def train_endpoint():
    with csv_lock:
        try:
            info = train_model.train()
        except ValueError as err:
            return error(str(err), 422)
    return jsonify(info)

@app.route("/service-worker.js")
def service_worker():
    response = send_from_directory("static", "service-worker.js")
    response.headers["Service-Worker-Allowed"] = "/"
    return response
if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=True)
