"""Smart Mentor Suggestion Engine: the matching logic (no database here, so it is easy to test).

How a match is scored (every point comes with a reason the member can read):

  Students and interns looking for mentors      Graduates looking for people to help
  ------------------------------------------    --------------------------------------
  works in the role you aim for     +3          looking for a mentor          +3
  same major                        +3          same major                    +3
  shared skills                     +1 each, max 5   (both directions)
  similar background (text match)   up to +4    (both directions)
  open to mentoring                 +2          wants help with your topics   +1
  works at a company now            +1
  graduated in the last 4 years     +1
  active on HTU NEXTSTEP            +1          (both directions)

"Similar background" is the data-science part. Each person becomes a short text (skills, headline, job and
project titles, and for the person asking: career goal and target roles). Two measures are mixed:

  - TF-IDF + cosine similarity: rare, specific words such as "computer vision" count more than common ones
    such as "developer". The words that add most are shown as the reason.
  - Sentence embeddings (all-MiniLM-L6-v2, see embeddings.py): texts close in meaning match even with
    different words ("chatbot" and "NLP"). The reason then says "close in meaning".

text points = SIMILARITY_POINTS x ((1 - EMBED_WEIGHT) x TF-IDF part + EMBED_WEIGHT x embedding part).
EMBED_WEIGHT = 0.75 was chosen with the evaluation in evaluate.py (docs/engine-evaluation.md). Without the
model (still loading, or EMBEDDINGS=false) the engine uses TF-IDF only, as before.
Only people with 3 points or more are suggested.

Privacy: for a restricted profile only the basics (stage, major, headline) are used, the same things any
member can already see.
"""
from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import dataclass, field, replace
from datetime import date

import numpy as np
from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS, TfidfVectorizer

MIN_SCORE = 3.0
SIMILARITY_POINTS = 4.0      # most points the text match can add
FULL_SIMILARITY = 0.5        # cosine similarity that earns all of them
SHOW_SIMILARITY = 0.12       # below this the text match is too weak to name as a reason

# words that say nothing about what someone does (every profile here has them)
EXTRA_STOP = {
    "htu", "al", "hussein", "technical", "university", "jordan", "amman", "student", "students", "intern",
    "internship", "trainee", "graduate", "fresh", "bachelor", "degree", "year", "level", "team", "member",
    "seeking", "looking", "opportunities", "opportunity", "passionate", "aspiring", "enthusiast", "become",
    "want", "work", "working", "job", "role", "career", "company", "field", "jr", "sr", "junior", "senior",
}
STOP_WORDS = list(ENGLISH_STOP_WORDS | EXTRA_STOP)
GOAL_STOP = {"become", "want", "work", "working", "with", "the", "and", "for", "job", "role", "career", "company", "field"}


@dataclass
class Experience:
    title: str
    type: str = "job"
    start: date | None = None
    end: date | None = None
    company: str | None = None


@dataclass
class Person:
    id: str
    full_name: str
    stage: str
    major: str | None = None
    headline: str | None = None
    graduation_year: int | None = None
    open_to_mentor: bool = False
    seeking_mentor: bool = False
    mentor_topics: list[str] = field(default_factory=list)
    career_goal: str | None = None
    target_roles: list[str] = field(default_factory=list)
    restricted: bool = False
    joined: bool = False            # has a sign-in (not only an imported profile)
    skills: list[str] = field(default_factory=list)
    experiences: list[Experience] = field(default_factory=list)
    projects: list[str] = field(default_factory=list)


@dataclass
class Match:
    id: str
    full_name: str
    score: float
    reasons: list[str]


def public_view(p: Person) -> Person:
    """What any member may see of a restricted profile: only the basics."""
    if not p.restricted:
        return p
    return replace(p, skills=[], experiences=[], projects=[], mentor_topics=[], career_goal=None, target_roles=[])


def current_role(p: Person) -> Experience | None:
    """The newest job or internship that has not ended (volunteering does not count)."""
    now = [e for e in p.experiences if e.end is None and e.type != "volunteer"]
    now.sort(key=lambda e: e.start or date.min, reverse=True)
    return now[0] if now else None


def _background(p: Person) -> list[str]:
    parts = list(p.skills) * 2  # skills are the strongest signal, so they count twice
    parts += [p.headline or ""]
    parts += [e.title for e in p.experiences] + [e.company or "" for e in p.experiences]
    parts += p.projects
    return parts


def _goals(p: Person) -> list[str]:
    return [p.career_goal or ""] + list(p.target_roles) * 2


def text_of(p: Person, with_goals: bool) -> str:
    """One text per person for the similarity step. The major is left out: it is its own rule."""
    parts = _background(p) + (_goals(p) if with_goals else [])
    return "\n".join(x for x in parts if x).lower()


# A text is cut into phrases (one skill, one job title, one part of a headline such as "Data Analyst | Zain"),
# so two-word terms never join the end of one skill to the start of the next ("statistics tableau").
_PHRASE_BREAK = re.compile(r"[\n|,;•·–—/()]+|\s-\s|\s\.\s")
_TOKEN = re.compile(r"[a-z0-9][a-z0-9+#]*(?:\.[a-z0-9]+)*")
_STOP = frozenset(STOP_WORDS)


def terms_of(text: str) -> list[str]:
    """Words and two-word terms for TF-IDF. A two-word term needs two neighbouring words in the same phrase
    with no stop word between them ("data analyst at zain" gives "data analyst", not "analyst zain")."""
    out: list[str] = []
    for phrase in _PHRASE_BREAK.split(text.lower()):
        words = _TOKEN.findall(phrase)
        for i, w in enumerate(words):
            if w in _STOP:
                continue
            out.append(w)
            if i + 1 < len(words) and words[i + 1] not in _STOP:
                out.append(f"{w} {words[i + 1]}")
    return out


def similarity(me_text: str, texts: list[str]) -> tuple[np.ndarray, list[list[str]]]:
    """Cosine similarity of `me_text` to each text, plus the words that add most to each match."""
    if not texts:
        return np.zeros(0), []
    vec = TfidfVectorizer(analyzer=terms_of, sublinear_tf=True)
    try:
        m = vec.fit_transform([me_text, *texts])     # rows are already unit length, so dot = cosine
    except ValueError:                               # nobody has any useful words yet
        return np.zeros(len(texts)), [[] for _ in texts]
    me, others = m[0], m[1:]
    sims = (others @ me.T).toarray().ravel()
    vocab = vec.get_feature_names_out()
    prod = others.multiply(me).tocsr()               # each word's share of each match, in one step
    top: list[list[str]] = []
    for i in range(prod.shape[0]):
        a, b = prod.indptr[i], prod.indptr[i + 1]
        order = np.argsort(-prod.data[a:b])[:6]
        top.append([vocab[prod.indices[a + j]] for j in order])
    return sims, top


def _readable_terms(terms: list[str], skip: set[str], n: int = 2) -> list[str]:
    """Keep the clearest words: prefer two-word phrases, drop words already named as shared skills."""
    out: list[str] = []
    skip_words = {w for s in skip for w in s.split()}
    for t in sorted(terms, key=lambda t: -len(t.split())):
        if len(t) < 3 or t in skip or set(t.split()) <= skip_words or any(t in o or o in t for o in out):
            continue
        out.append(t)
        if len(out) == n:
            break
    return out


def _shared_skills(me: Person, other: Person) -> list[str]:
    mine = {s.lower() for s in me.skills}
    return [s for s in other.skills if s.lower() in mine]


def _role_match(me: Person, role_text: str) -> bool:
    """A whole target role ("data scientist") or 2+ meaningful words from the career goal."""
    role_text = role_text.lower()
    # "Data Scientist / AI Engineer" (a Path to your goal role) counts as two roles
    phrases = [a.strip() for t in me.target_roles for a in t.lower().split("/")]
    if any(a and a in role_text for a in phrases):
        return True
    words = {w for w in re.split(r"[^a-z0-9+#]+", (me.career_goal or "").lower()) if len(w) > 2 and w not in GOAL_STOP}
    hits = [w for w in words if re.search(rf"\b{re.escape(w)}\b", role_text)]
    return len(hits) >= 2


# ---------- embeddings (meaning match) ----------
# An embedder turns texts into unit-length vectors (app/embeddings.py, all-MiniLM-L6-v2). Each item is
# (profile id or None, text); the id lets the embedder keep the vector in profile_embeddings.
Embedder = Callable[[list[tuple[str | None, str]]], np.ndarray]

EMBED_WEIGHT = 0.75     # share of the text points from embeddings (the rest from TF-IDF); chosen by app/evaluate.py
EMBED_FLOOR = 0.30      # cosine below this: unrelated profiles (the median pair of HTU profiles is about 0.27)
EMBED_FULL = 0.65       # cosine that earns the full embedding part


def _tfidf_part(sim: float, has_words: bool) -> float:
    """0..1 from the TF-IDF match; counts only when its words can be shown as the reason."""
    return min(1.0, sim / FULL_SIMILARITY) if sim >= SHOW_SIMILARITY and has_words else 0.0


def _embed_part(sim: float) -> float:
    return max(0.0, min(1.0, (sim - EMBED_FLOOR) / (EMBED_FULL - EMBED_FLOOR)))


def _meaning(me_text: str, texts: list[str], ids: list[str | None], embed: Embedder | None) -> np.ndarray:
    """Cosine similarity in meaning between `me_text` and each text (zeros when there is no embedder)."""
    if embed is None or not texts:
        return np.zeros(len(texts))
    vecs = embed([(None, me_text), *zip(ids, texts)])
    return vecs[1:] @ vecs[0]


def _text_points(tf_sim: float, words: list[str], em_sim: float, w: float, label: str,
                 reasons: list[tuple[int, str]]) -> float:
    """Up to SIMILARITY_POINTS for "similar background", from TF-IDF (share 1 - w) and embeddings (share w)."""
    tf = _tfidf_part(tf_sim, bool(words)) if w < 1 else 0.0
    em = _embed_part(em_sim) if w > 0 else 0.0
    part = (1 - w) * tf + w * em
    if part <= 0:
        return 0.0
    if tf > 0:
        reasons.append((2, f"{label}: {', '.join(words)}"))
    else:   # only the embedding found the match ("computer vision" ~ "image recognition"): no shared words to show
        reasons.append((2, f"{label} (close in meaning)"))
    return round(SIMILARITY_POINTS * part, 2)


def suggest_mentors(me: Person, people: list[Person], limit: int = 20, today: date | None = None, *,
                    embed: Embedder | None = None, embed_weight: float = EMBED_WEIGHT,
                    use_rules: bool = True, use_text: bool = True, min_score: float = MIN_SCORE) -> list[Match]:
    """For a student or intern: graduates and interns who can help with the next step.
    The keyword options exist for the evaluation (app/evaluate.py), which compares the methods."""
    this_year = (today or date.today()).year
    w = embed_weight if embed is not None else 0.0
    candidates = [public_view(p) for p in people if p.id != me.id and p.stage in ("graduate", "intern")]
    me_text, texts = text_of(me, with_goals=True), [text_of(c, with_goals=False) for c in candidates]
    no_terms: list[list[str]] = [[] for _ in texts]
    sims, terms = similarity(me_text, texts) if use_text and w < 1 else (np.zeros(len(texts)), no_terms)
    meaning = _meaning(me_text, texts, [c.id for c in candidates], embed) if use_text and w > 0 else np.zeros(len(texts))

    matches = []
    for c, sim, words, em in zip(candidates, sims, terms, meaning):
        reasons: list[tuple[int, str]] = []   # (order on screen, text)
        score = 0.0
        role = current_role(c)
        shared = _shared_skills(me, c)
        if use_text:
            # shared skills are already a reason of their own, so their words are not repeated (unless rules are off)
            skip = {s.lower() for s in shared} if use_rules else set()
            words = _readable_terms(words, skip) if sim >= SHOW_SIMILARITY else []
            score += _text_points(sim, words, float(em), w, "Similar background", reasons)
        if use_rules:
            role_text = f"{role.title if role else ''} {c.headline or ''}"
            if _role_match(me, role_text):
                score += 3
                reasons.append((0, "Works in the role you are aiming for"))
            if shared:
                score += min(len(shared), 5)
                reasons.append((1, f"{len(shared)} shared skill{'s' if len(shared) > 1 else ''}: {', '.join(shared[:3])}"))
            if c.open_to_mentor:
                score += 2
                reasons.append((3, "Open to mentoring"))
            if role and role.type == "job":
                score += 1
                reasons.append((4, f"Works at {role.company}" if role.company else f"Works as {role.title}"))
            if me.major and c.major == me.major:
                score += 3
                reasons.append((5, f"Same major: {c.major}"))
            if c.graduation_year and 0 <= this_year - c.graduation_year <= 4:
                score += 1
                reasons.append((7, f"Graduated recently ({c.graduation_year})"))
            if c.joined:
                score += 1
                reasons.append((6, "Active on HTU NEXTSTEP"))
        matches.append(Match(c.id, c.full_name, round(score, 2), [r for _, r in sorted(reasons)]))
    return _top(matches, limit, min_score)


def suggest_mentees(me: Person, people: list[Person], limit: int = 20, *,
                    embed: Embedder | None = None, embed_weight: float = EMBED_WEIGHT) -> list[Match]:
    """For a graduate: students and interns they could help; people asking for a mentor get extra points."""
    w = embed_weight if embed is not None else 0.0
    candidates = [public_view(p) for p in people if p.id != me.id and p.stage in ("student", "intern")]
    me_text, texts = text_of(me, with_goals=False), [text_of(c, with_goals=True) for c in candidates]
    no_terms: list[list[str]] = [[] for _ in texts]
    sims, terms = similarity(me_text, texts) if w < 1 else (np.zeros(len(texts)), no_terms)
    # the meaning match uses each student's background text, the same text whose vector is stored for them
    background = [text_of(c, with_goals=False) for c in candidates]
    meaning = _meaning(me_text, background, [c.id for c in candidates], embed) if w > 0 else np.zeros(len(texts))
    my_topics = {t.lower() for t in me.mentor_topics}

    matches = []
    for c, sim, words, em in zip(candidates, sims, terms, meaning):
        reasons: list[tuple[int, str]] = []
        score = 0.0
        if c.seeking_mentor:
            score += 3
            reasons.append((0, "Looking for a mentor"))
        shared = _shared_skills(me, c)
        if shared:
            score += min(len(shared), 5)
            reasons.append((1, f"{len(shared)} shared skill{'s' if len(shared) > 1 else ''}: {', '.join(shared[:3])}"))
        words = _readable_terms(words, {s.lower() for s in shared}) if sim >= SHOW_SIMILARITY else []
        score += _text_points(sim, words, float(em), w, "Similar interests", reasons)
        topics = [t for t in c.mentor_topics if t.lower() in my_topics]
        if topics:
            score += 1
            reasons.append((3, f"Wants help with {', '.join(topics[:2]).lower()}"))
        if me.major and c.major == me.major:
            score += 3
            reasons.append((4, f"Same major: {c.major}"))
        if c.joined:
            score += 1
            reasons.append((5, "Active on HTU NEXTSTEP"))
        matches.append(Match(c.id, c.full_name, round(score, 2), [r for _, r in sorted(reasons)]))
    return _top(matches, limit)


def suggest(me: Person, people: list[Person], limit: int = 20, embed: Embedder | None = None) -> tuple[str, list[Match]]:
    """Graduates get people to help; students and interns get mentors."""
    if me.stage == "graduate":
        return "mentees", suggest_mentees(me, people, limit, embed=embed)
    return "mentors", suggest_mentors(me, people, limit, embed=embed)


def _top(matches: list[Match], limit: int, min_score: float = MIN_SCORE) -> list[Match]:
    good = [m for m in matches if m.score >= min_score]
    good.sort(key=lambda m: (-m.score, m.full_name))
    return good[:limit]
