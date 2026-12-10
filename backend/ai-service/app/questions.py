"""Similar questions in Q&A: finds questions already asked that mean the same thing as a new one.

Each question becomes one text (its title, plus the start of its details) and then a vector with the same
sentence-embedding model as the mentor engine (embeddings.py). Cosine similarity between vectors measures how
close two questions are in meaning, so "How did you find your first internship?" matches "Tips for getting an
internship as a student" even though they share few words.

Questions are few compared with profiles, so their vectors are kept in memory (cached by text hash) instead of
in a table. Only question ids and scores leave the service; the website reads the questions itself through the
questions_public view, so the names of anonymous askers stay hidden.
"""
from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field

import numpy as np

Embedder = Callable[[list[tuple[str | None, str]]], np.ndarray]

MIN_SIMILARITY = 0.45    # below this two questions are about different things (checked by hand on our questions)
BODY_CHARS = 200         # how much of the details is used: the title carries most of the meaning


@dataclass
class Question:
    id: str
    title: str
    body: str | None = None
    tags: list[str] = field(default_factory=list)


def question_text(title: str, body: str | None = None) -> str:
    title = " ".join(title.split())
    body = " ".join((body or "").split())[:BODY_CHARS]
    return (f"{title}. {body}" if body else title).lower()


def similar(
    text: str,
    questions: list[Question],
    embed: Embedder,
    *,
    exclude: str | None = None,
    limit: int = 5,
    min_similarity: float = MIN_SIMILARITY,
) -> list[tuple[str, float]]:
    """Questions closest in meaning to `text`, most similar first: [(question id, similarity)]."""
    pool = [q for q in questions if q.id != exclude]
    if not pool or not text.strip():
        return []
    vecs = embed([(None, question_text(q.title, q.body)) for q in pool] + [(None, text.lower())])
    scores = vecs[:-1] @ vecs[-1]
    order = np.argsort(-scores, kind="stable")
    return [(pool[i].id, round(float(scores[i]), 3)) for i in order[:limit] if scores[i] >= min_similarity]
