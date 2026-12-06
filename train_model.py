"""
Train the RandomForest on data/landmarks.csv and save model/sign_model.joblib

Run from the command line:   python train_model.py
or press "Train model" on the /collect page of the website.

CSV format (one row per hand sample):
    label, x0, y0, z0, x1, y1, z1, ... x20, y20, z20
Your existing landmark CSV works if it follows this layout (a header row is
optional; rows whose first column is not one of the 15 words are ignored).
"""
from collections import Counter
from pathlib import Path
import csv

import joblib
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score
from sklearn.model_selection import train_test_split

from features import NUM_FEATURES, WORDS, clean_label, mirror, normalize_landmarks

BASE = Path(__file__).resolve().parent
DATA_CSV = BASE / "data" / "landmarks.csv"
MODEL_PATH = BASE / "model" / "sign_model.joblib"
MIN_PER_WORD = 10


def load_dataset(path=DATA_CSV):
    if not Path(path).exists():
        raise ValueError("No data yet. Record some signs on the Collect data page first.")
    X, y = [], []
    with open(path, newline="", encoding="utf-8") as f:
        for row in csv.reader(f):
            if len(row) < NUM_FEATURES + 1:
                continue
            label = clean_label(row[0])
            if label not in WORDS:
                continue
            try:
                values = [float(v) for v in row[1:NUM_FEATURES + 1]]
            except ValueError:
                continue  # header row or bad line
            X.append(normalize_landmarks(values))
            y.append(label)
    if not X:
        raise ValueError("The CSV has no usable rows for the 15 supported words.")
    return np.array(X), np.array(y)


def train(path=DATA_CSV, model_path=MODEL_PATH):
    X, y = load_dataset(path)
    counts = Counter(y)
    if len(counts) < 2:
        raise ValueError("Need samples for at least 2 different words.")
    thin = [w for w, n in counts.items() if n < MIN_PER_WORD]
    if thin:
        raise ValueError(
            f"Need at least {MIN_PER_WORD} samples per word. Too few for: {', '.join(sorted(thin))}."
        )

    X_tr, X_te, y_tr, y_te = train_test_split(
        X, y, test_size=0.2, stratify=y, random_state=42
    )
    # Mirror only the training half so the model works for left and right hands
    X_tr = np.vstack([X_tr, np.array([mirror(v) for v in X_tr])])
    y_tr = np.concatenate([y_tr, y_tr])

    model = RandomForestClassifier(
        n_estimators=300, class_weight="balanced", n_jobs=-1, random_state=42
    )
    model.fit(X_tr, y_tr)
    accuracy = float(accuracy_score(y_te, model.predict(X_te)))

    # Final model uses every sample
    X_all = np.vstack([X, np.array([mirror(v) for v in X])])
    y_all = np.concatenate([y, y])
    model.fit(X_all, y_all)

    Path(model_path).parent.mkdir(parents=True, exist_ok=True)
    joblib.dump({"model": model, "words": sorted(counts)}, model_path)
    return {
        "samples": int(len(y)),
        "words": {w: int(counts[w]) for w in WORDS if w in counts},
        "missing_words": [w for w in WORDS if w not in counts],
        "test_accuracy": round(accuracy, 4),
    }


if __name__ == "__main__":
    try:
        info = train()
    except ValueError as err:
        raise SystemExit(f"Training stopped: {err}")
    print(f"Trained on {info['samples']} samples. Test accuracy: {info['test_accuracy']:.1%}")
    if info["missing_words"]:
        print("No samples yet for:", ", ".join(info["missing_words"]))
    print(f"Saved model to {MODEL_PATH}")
