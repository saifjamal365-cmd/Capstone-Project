"""Sentence embeddings for the mentor engine and smart search.

Model: all-MiniLM-L6-v2 (384 numbers per text), run on our own server with ONNX through fastembed, so profile
text never leaves HTU NEXTSTEP and no PyTorch is needed. The model files (~90 MB) are downloaded once into
backend/ai-service/.models/.

Embedding every profile takes about 30 s on a laptop, so each profile's vector is kept in profile_embeddings with
a hash of the text it came from. A vector is only made again when that text changes.
"""
from __future__ import annotations

import hashlib
import threading
from pathlib import Path

import numpy as np

MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"
DIMENSIONS = 384
MODELS_DIR = Path(__file__).resolve().parents[1] / ".models"


def text_hash(text: str) -> str:
    return hashlib.sha1(f"{MODEL_NAME}\n{text}".encode()).hexdigest()


def normalize(vecs: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(vecs, axis=1, keepdims=True)
    return vecs / np.where(norms == 0, 1, norms)


class CachedEmbedder:
    """Callable used by the engine: items are (profile id or None, text) and the result is unit vectors.

    `encode` turns new texts into vectors (the real model, or a small fake one in the tests). Vectors are cached
    by text hash in memory; vectors that belong to a profile are also listed in `pending` so the service can save
    them in profile_embeddings.
    """

    def __init__(self, encode=None):
        self._encode = encode
        self._model = None
        self._lock = threading.Lock()
        self.by_hash: dict[str, np.ndarray] = {}
        self.pending: dict[str, tuple[str, np.ndarray]] = {}   # profile id -> (hash, vector) not saved yet

    def _model_encode(self, texts: list[str]) -> np.ndarray:
        if self._model is None:
            from fastembed import TextEmbedding   # imported here so tests and the API start without the model
            self._model = TextEmbedding(MODEL_NAME, cache_dir=str(MODELS_DIR))
        return np.array(list(self._model.embed(texts)), dtype=np.float32)

    def load(self, rows: dict[str, tuple[str, np.ndarray]]) -> None:
        """Vectors already saved in the database: {profile id: (hash, vector)}."""
        for h, v in rows.values():
            self.by_hash[h] = v

    def __call__(self, items: list[tuple[str | None, str]]) -> np.ndarray:
        hashes = [text_hash(t) for _, t in items]
        with self._lock:
            new = {h: t for h, (_, t) in zip(hashes, items) if h not in self.by_hash}
            if new:
                encode = self._encode or self._model_encode
                vecs = normalize(encode(list(new.values())))
                self.by_hash.update(zip(new.keys(), vecs))
            for (pid, _), h in zip(items, hashes):
                if pid is not None:
                    self.pending[pid] = (h, self.by_hash[h])
            return np.array([self.by_hash[h] for h in hashes], dtype=np.float32).reshape(len(items), -1)

    def take_pending(self, saved: dict[str, str] | None = None) -> list[tuple[str, str, np.ndarray]]:
        """Vectors to save: (profile id, hash, vector), skipping ones the database already has (`saved`: id -> hash)."""
        with self._lock:
            out = [(pid, h, v) for pid, (h, v) in self.pending.items() if not saved or saved.get(pid) != h]
            self.pending.clear()
        return out
