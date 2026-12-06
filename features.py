"""
Shared feature code.

The SAME normalisation is used when training the model and when predicting
live, so the two can never drift apart.

A hand is 21 MediaPipe landmarks, each with x, y, z  ->  63 numbers:
    [x0, y0, z0, x1, y1, z1, ... x20, y20, z20]
"""
import numpy as np

WORDS = [
    "HELLO", "YES", "NO", "HELP", "STOP",
    "THANK YOU", "PLEASE", "SORRY", "WATER", "FOOD",
    "LOVE", "GOOD", "BAD", "WELCOME", "CALL",
]

NUM_LANDMARKS = 21
NUM_FEATURES = NUM_LANDMARKS * 3
CSV_HEADER = ["label"] + [f"{axis}{i}" for i in range(NUM_LANDMARKS) for axis in "xyz"]


def clean_label(label) -> str:
    """'thank_you', 'Thank You ' -> 'THANK YOU'."""
    return str(label).strip().replace("_", " ").upper()


def normalize_landmarks(flat) -> np.ndarray:
    """
    Make landmarks independent of where the hand is in the frame and how far
    it is from the camera:
      1. move the wrist (landmark 0) to the origin
      2. divide by the largest wrist-to-landmark distance
    Returns a float32 vector of 63 numbers.
    """
    pts = np.asarray(flat, dtype=np.float64).reshape(NUM_LANDMARKS, 3)
    pts = pts - pts[0]
    scale = np.linalg.norm(pts[:, :2], axis=1).max()
    if scale < 1e-6:
        scale = 1.0
    return (pts / scale).astype(np.float32).reshape(-1)


def mirror(features) -> np.ndarray:
    """Flip a normalised hand left<->right (used to train for both hands)."""
    pts = np.asarray(features, dtype=np.float32).reshape(NUM_LANDMARKS, 3).copy()
    pts[:, 0] *= -1.0
    return pts.reshape(-1)
