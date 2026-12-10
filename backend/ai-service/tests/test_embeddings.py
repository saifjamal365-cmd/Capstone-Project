"""Embeddings: caching, the meaning match in the engine, and (when the model is downloaded) the real model.
Run: backend/ai-service/.venv/Scripts/python -m pytest -q backend/ai-service/tests"""
import re
import zlib
from datetime import date

import numpy as np
import pytest

from app.embeddings import MODELS_DIR, CachedEmbedder
from app.matching import Experience, Person, suggest_mentors

TODAY = date(2026, 11, 28)
# A tiny fake "model": words with the same meaning share one dimension, so "image recognition" ~ "computer vision".
SAME = {"image": "vision", "recognition": "vision", "computer": "vision", "visual": "vision",
        "chatbot": "language", "chatbots": "language", "nlp": "language", "conversational": "language"}


def fake_encode(texts):
    calls.append(len(texts))
    out = np.zeros((len(texts), 64), dtype=np.float32)
    for i, t in enumerate(texts):
        for w in re.findall(r"[a-z]+", t.lower()):
            out[i, zlib.crc32(SAME.get(w, w).encode()) % 64] += 1     # crc32: the same on every run, unlike hash()
    return out


calls: list[int] = []


def test_vectors_are_cached_by_text_and_saved_once():
    calls.clear()
    e = CachedEmbedder(encode=fake_encode)
    v1 = e([("p1", "computer vision"), ("p2", "accounting"), (None, "image recognition")])
    v2 = e([("p1", "computer vision")])
    assert calls == [3]                                     # the second call needed no new vectors
    assert np.allclose(np.linalg.norm(v1, axis=1), 1)       # unit length, so dot product = cosine
    assert np.allclose(v1[0], v2[0])
    assert v1[0] @ v1[2] > v1[0] @ v1[1]                    # same meaning is closer than a different field
    rows = e.take_pending(saved={"p2": next(h for h, _ in [e.pending["p2"]])})
    assert [pid for pid, _, _ in rows] == ["p1"]            # p2 is already in the database; None is never saved
    assert e.take_pending() == []


def test_meaning_match_finds_a_mentor_with_different_words():
    student = Person(id="s", full_name="Sara", stage="student", skills=["Python"],
                     career_goal="Work on computer vision")
    mentor = Person(id="g", full_name="Ali", stage="graduate", skills=["OpenCV"], headline="Image recognition engineer",
                    experiences=[Experience("Image Recognition Engineer", "job", date(2024, 1, 1), None, "Vision Co")])
    without = suggest_mentors(student, [student, mentor], today=TODAY, min_score=0)
    with_e = suggest_mentors(student, [student, mentor], today=TODAY, min_score=0, embed=CachedEmbedder(encode=fake_encode))
    assert with_e[0].score > without[0].score
    assert "Similar background (close in meaning)" in with_e[0].reasons
    assert not any(r.startswith("Similar background") for r in without[0].reasons)   # no shared words


def test_weight_zero_is_the_old_engine():
    from tests.test_matching import PEOPLE, student
    old = suggest_mentors(student, PEOPLE, today=TODAY)
    zero = suggest_mentors(student, PEOPLE, today=TODAY, embed=CachedEmbedder(encode=fake_encode), embed_weight=0)
    assert [(m.id, m.score, m.reasons) for m in old] == [(m.id, m.score, m.reasons) for m in zero]


def test_text_only_and_rules_only_options():
    from tests.test_matching import PEOPLE, student
    rules = suggest_mentors(student, PEOPLE, today=TODAY, use_text=False, min_score=0)
    text = suggest_mentors(student, PEOPLE, today=TODAY, use_rules=False, min_score=0)
    assert not any(r.startswith("Similar") for m in rules for r in m.reasons)
    assert all(r.startswith("Similar") for m in text for r in m.reasons)


@pytest.mark.skipif(not MODELS_DIR.exists(), reason="the embedding model is not downloaded")
def test_real_model_understands_meaning():
    e = CachedEmbedder()
    v = e([(None, "computer vision"), (None, "image recognition"), (None, "accounting and auditing")])
    assert v.shape == (3, 384)
    assert v[0] @ v[1] > 0.5 > v[0] @ v[2]
