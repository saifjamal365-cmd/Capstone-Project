"""Engine evaluation: does the mentor engine find people from the right field? Compares the methods.

Test ("hide the current job"):
  For every graduate or intern whose current job or internship belongs to one of the 13 target roles
  (app/insights.ROLES), we hide that job and their headline (which usually names it), turn them into a
  "student" with what is left (skills, earlier jobs, projects, major) and ask the engine for mentors.
  A suggested person counts as relevant if they have worked in the same role. Nobody is told the answer.

Measures (averaged over all test people):
  precision@10  share of the top 10 suggestions that are relevant
  hit@10        share of test people with at least one relevant person in their top 10
  MRR           1 / rank of the first relevant person (1.0 = first place)
95% confidence intervals for precision@10 come from bootstrap resampling of the test people.

Run (needs the local database and the downloaded model):
  backend/ai-service/.venv/Scripts/python -m app.evaluate
It writes docs/engine-evaluation.md and docs/engine-evaluation.svg (aggregate numbers only, no names).
"""
from __future__ import annotations

import time
from dataclasses import dataclass, replace
from datetime import date
from pathlib import Path

import numpy as np

from .embeddings import CachedEmbedder
from .insights import ROLES, WORK, is_student_activity, role_of
from .matching import EMBED_WEIGHT, Experience, Person, public_view, suggest_mentors, text_of

K = 10
DOCS = Path(__file__).resolve().parents[3] / "docs"
ROLE_NAMES = {rid: name for rid, name, _ in ROLES}


@dataclass
class Query:
    person: Person          # the hidden-job version, asked as a student
    source_id: str          # the real profile (left out of the pool)
    roles: set[str]         # the hidden job's roles: the "right answer"


def _roles_of(p: Person) -> set[str]:
    return {r for e in p.experiences if e.type in WORK and not is_student_activity(e.company) for r in role_of(e.title)}


def _current(p: Person) -> Experience | None:
    now = [e for e in p.experiences if e.type in WORK and e.end is None and not is_student_activity(e.company)]
    return max(now, key=lambda e: (e.type == "job", e.start or date.min)) if now else None


def make_queries(people: list[Person]) -> list[Query]:
    out = []
    for p in people:
        if p.restricted or p.stage not in ("graduate", "intern"):
            continue
        job = _current(p)
        roles = set(role_of(job.title)) if job else set()
        if not roles:
            continue
        hidden = replace(p, stage="student", headline=None, career_goal=None, target_roles=[],
                         open_to_mentor=False, seeking_mentor=False,
                         experiences=[e for e in p.experiences if e is not job])
        if not text_of(hidden, with_goals=True).strip():
            continue           # nothing left to match on
        out.append(Query(hidden, p.id, roles))
    return out


# name -> options for suggest_mentors ("embed" is filled in at run time)
METHODS: dict[str, dict] = {
    "Rules only": {"use_text": False},
    "TF-IDF only": {"use_rules": False},
    "Embeddings only": {"use_rules": False, "embed": True, "embed_weight": 1.0},
    "Rules + TF-IDF (before)": {},
    "Rules + embeddings": {"embed": True, "embed_weight": 1.0},
    "Rules + TF-IDF + embeddings (now)": {"embed": True, "embed_weight": EMBED_WEIGHT},
}
BEFORE, NOW = "Rules + TF-IDF (before)", "Rules + TF-IDF + embeddings (now)"
WEIGHTS = [0.0, 0.25, 0.5, 0.75, 1.0]


def _rank(q: Query, pool: list[Person], options: dict, embed: CachedEmbedder | None, today: date) -> list[str]:
    opts = dict(options)
    if opts.pop("embed", False):
        opts["embed"] = embed
    return [m.id for m in suggest_mentors(q.person, pool, limit=len(pool), today=today, min_score=0, **opts)]


def _scores(ranked: list[str], relevant: set[str]) -> tuple[float, float, float]:
    top = ranked[:K]
    hits = [i for i, pid in enumerate(ranked) if pid in relevant]
    p_at_k = sum(pid in relevant for pid in top) / K
    return p_at_k, float(any(pid in relevant for pid in top)), (1 / (hits[0] + 1) if hits else 0.0)


def _ci(values: np.ndarray, rounds: int = 2000, seed: int = 7) -> tuple[float, float]:
    rng = np.random.default_rng(seed)
    means = rng.choice(values, size=(rounds, len(values)), replace=True).mean(axis=1)
    return float(np.percentile(means, 2.5)), float(np.percentile(means, 97.5))


def evaluate(people: list[Person], embed: CachedEmbedder | None, today: date | None = None,
             methods: dict[str, dict] | None = None, weights: list[float] | None = None) -> dict:
    today = today or date.today()
    methods = methods if methods is not None else METHODS
    weights = weights if weights is not None else WEIGHTS
    queries = make_queries(people)
    mentors = [p for p in people if p.stage in ("graduate", "intern")]
    roles_of = {p.id: _roles_of(public_view(p)) for p in mentors}

    per_query: dict[str, list[tuple[float, float, float]]] = {}
    seconds: dict[str, float] = {}
    baseline = []
    runs = {**methods, **{f"weight {w}": {"embed": True, "embed_weight": w} for w in weights}}
    for name, options in runs.items():
        if options.get("embed") and embed is None:
            continue
        started = time.perf_counter()
        rows = []
        for q in queries:
            pool = [p for p in people if p.id != q.source_id]
            relevant = {pid for pid, rs in roles_of.items() if pid != q.source_id and rs & q.roles}
            rows.append(_scores(_rank(q, pool, options, embed, today), relevant))
            if name == next(iter(runs)):   # random order: expected relevant people in the top 10, divided by 10
                n = sum(1 for p in mentors if p.id != q.source_id)
                baseline.append(min(K, n) * len(relevant) / n / K if n else 0.0)
        per_query[name] = rows
        seconds[name] = (time.perf_counter() - started) / max(1, len(queries))

    results = []
    for name, rows in per_query.items():
        arr = np.array(rows) if rows else np.zeros((0, 3))
        lo, hi = _ci(arr[:, 0]) if len(arr) else (0.0, 0.0)
        results.append({"method": name, "precision": float(arr[:, 0].mean()) if len(arr) else 0.0,
                        "ci": (lo, hi), "hit": float(arr[:, 1].mean()) if len(arr) else 0.0,
                        "mrr": float(arr[:, 2].mean()) if len(arr) else 0.0, "ms": seconds[name] * 1000})
    by_role: dict[str, dict[str, list[float]]] = {}
    paired = None
    if per_query.get(BEFORE) and per_query.get(NOW):
        diff = np.array(per_query[NOW])[:, 0] - np.array(per_query[BEFORE])[:, 0]
        lo, hi = _ci(diff)
        paired = {"mean": float(diff.mean()), "ci": (lo, hi), "better": int((diff > 0).sum()),
                  "same": int((diff == 0).sum()), "worse": int((diff < 0).sum())}
    for name in (BEFORE, NOW):
        for q, row in zip(queries, per_query.get(name, [])):
            for r in q.roles:
                by_role.setdefault(r, {}).setdefault(name, []).append(row[0])
    return {
        "queries": len(queries), "profiles": len(people), "mentor_pool": len(mentors),
        "baseline": float(np.mean(baseline)) if baseline else 0.0, "results": results, "paired": paired,
        "weight": EMBED_WEIGHT,
        "by_role": {ROLE_NAMES[r]: {m: float(np.mean(v)) for m, v in d.items()} | {"n": len(next(iter(d.values())))}
                    for r, d in sorted(by_role.items(), key=lambda kv: -len(next(iter(kv[1].values()))))},
    }


# ---------- report ----------

def _svg(results: list[dict], baseline: float) -> str:
    """Horizontal bars of precision@10 with 95% intervals (one hue; the chosen method is highlighted)."""
    rows = [r for r in results if not r["method"].startswith("weight")]
    w, left, bar_h, gap, top = 640, 210, 18, 14, 28
    h = top + len(rows) * (bar_h + gap) + 30
    scale = (w - left - 60) / max(0.01, max(r["ci"][1] for r in rows) * 1.1)
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" font-family="Segoe UI, Arial, sans-serif" font-size="12">',
           '<rect width="100%" height="100%" fill="#ffffff"/>',
           f'<text x="{left}" y="16" fill="#555">Precision@10 (share of the top 10 suggestions from the right field), 95% interval</text>']
    bx = left + baseline * scale
    out.append(f'<line x1="{bx:.1f}" y1="{top - 6}" x2="{bx:.1f}" y2="{h - 26}" stroke="#999" stroke-dasharray="4 3"/>')
    out.append(f'<text x="{bx + 4:.1f}" y="{h - 12}" fill="#777">random order {baseline:.2f}</text>')
    best = max(rows, key=lambda r: r["precision"])["method"]
    for i, r in enumerate(rows):
        y = top + i * (bar_h + gap)
        colour = "#c8102e" if r["method"] == best else "#2a62c4"
        out.append(f'<text x="{left - 8}" y="{y + 13}" text-anchor="end" fill="#222">{r["method"]}</text>')
        out.append(f'<rect x="{left}" y="{y}" width="{r["precision"] * scale:.1f}" height="{bar_h}" rx="2" fill="{colour}"/>')
        lo, hi = r["ci"]
        out.append(f'<line x1="{left + lo * scale:.1f}" y1="{y + bar_h / 2}" x2="{left + hi * scale:.1f}" y2="{y + bar_h / 2}" stroke="#222"/>')
        out.append(f'<text x="{left + hi * scale + 6:.1f}" y="{y + 13}" fill="#222">{r["precision"]:.3f}</text>')
    out.append("</svg>")
    return "\n".join(out)


def write_report(res: dict, today: date) -> Path:
    DOCS.mkdir(exist_ok=True)
    (DOCS / "engine-evaluation.svg").write_text(_svg(res["results"], res["baseline"]), encoding="utf8")
    main = [r for r in res["results"] if not r["method"].startswith("weight")]
    sweep = [r for r in res["results"] if r["method"].startswith("weight")]
    get = {r["method"]: r for r in res["results"]}
    before, after = get.get(BEFORE), get.get(NOW)
    lines = [
        "# Smart Mentor Engine: evaluation",
        "",
        f"Run on {today:%d %B %Y} with `python -m app.evaluate` (backend/ai-service). Numbers only, no names.",
        "",
        "## The test",
        "",
        "For every graduate or intern whose **current** job or internship belongs to one of the 13 target roles",
        "(Data Scientist / AI Engineer, Cybersecurity Specialist, …), we **hide that job and their headline** and ask the",
        "engine for mentors as if they were a student with the rest of their profile (skills, earlier jobs, projects,",
        "major). A suggested person is **relevant** if they have worked in the same role. This checks whether the engine",
        "finds people from the field a student is heading for, without being told the field.",
        "",
        f"- Profiles: **{res['profiles']}**; possible mentors (graduates and interns): **{res['mentor_pool']}**",
        f"- Test people: **{res['queries']}**",
        f"- Random order would give precision@10 = **{res['baseline']:.3f}** (the share of relevant mentors)",
        "",
        "## Results",
        "",
        "| Method | Precision@10 | 95% interval | Hit@10 | MRR | ms per person |",
        "|---|---:|---|---:|---:|---:|",
        *[f"| {r['method']} | **{r['precision']:.3f}** | {r['ci'][0]:.3f} – {r['ci'][1]:.3f} | {r['hit']:.2f} | {r['mrr']:.3f} | {r['ms']:.0f} |"
          for r in main],
        "",
        "![Precision@10 by method](engine-evaluation.svg)",
        "",
    ]
    if before and after:
        change = (after["precision"] - before["precision"]) / before["precision"] * 100 if before["precision"] else 0
        lines += [
            f"Adding embeddings changed precision@10 from **{before['precision']:.3f}** to **{after['precision']:.3f}** "
            f"({change:+.0f}%), hit@10 from {before['hit']:.2f} to {after['hit']:.2f} and MRR from {before['mrr']:.3f} to "
            f"{after['mrr']:.3f}. All methods are far above random order ({res['baseline']:.3f}).",
            "",
        ]
    if res.get("paired"):
        d = res["paired"]
        lines += [
            "### Before and after, person by person",
            "",
            "The intervals above overlap, so we also compare the two methods on the **same** test people (a paired test):",
            "",
            f"- Average change in precision@10: **{d['mean']:+.3f}** (95% interval {d['ci'][0]:+.3f} to {d['ci'][1]:+.3f})",
            f"- Better for {d['better']} test people, the same for {d['same']}, worse for {d['worse']}",
            "",
            ("The interval is above zero, so the improvement is unlikely to be chance." if d["ci"][0] > 0 else
             "The interval includes zero, so with this many test people the improvement could still be chance; "
             "more data will settle it."),
            "",
        ]
    if sweep:
        lines += [
            "## How much weight should embeddings get?",
            "",
            "The text part of the score (up to 4 points) mixes TF-IDF and embeddings. Weight 0 = TF-IDF only,",
            f"weight 1 = embeddings only; the rules are always on. The engine uses **{res['weight']}**: almost as good as",
            "the best weight, while TF-IDF can still name the shared words as the reason (\"Similar background: computer vision\").",
            "",
            "| Embedding weight | Precision@10 | Hit@10 | MRR |",
            "|---:|---:|---:|---:|",
            *[f"| {r['method'].split()[1]} | {r['precision']:.3f} | {r['hit']:.2f} | {r['mrr']:.3f} |" for r in sweep],
            "",
        ]
    if res["by_role"]:
        lines += [
            "## By role (precision@10)",
            "",
            "| Role | Test people | Before | With embeddings |",
            "|---|---:|---:|---:|",
            *[f"| {role} | {d['n']} | {d.get(BEFORE, 0):.3f} | {d.get(NOW, 0):.3f} |"
              for role, d in res["by_role"].items()],
            "",
        ]
    lines += [
        "## Limits",
        "",
        "- The \"right answer\" is the job field, so a suggestion from a related field (an AI engineer for a data",
        "  analyst) counts as wrong even when it would be a good mentor. Real usefulness also needs feedback from users.",
        "- Small sample: a few hundred profiles from public LinkedIn pages and members; small roles have only a few test",
        "  people, so their numbers move a lot. The intervals show this uncertainty.",
        "- The rule \"works in the role you are aiming for\" cannot help here, because test people have no target role;",
        "  in real use it adds 3 points, so real results should be better than this test.",
        "- Ties (same score) are ordered by name, which is unrelated to the field.",
        "",
    ]
    path = DOCS / "engine-evaluation.md"
    path.write_text("\n".join(lines), encoding="utf8")
    return path


def main() -> None:
    from . import db
    from .main import settings

    today = date.today()
    people = db.load_people(settings.database_url)
    embed = CachedEmbedder()
    embed.load(db.load_embeddings(settings.database_url))
    started = time.perf_counter()
    res = evaluate(people, embed, today)
    path = write_report(res, today)
    print(f"{res['queries']} test people, {time.perf_counter() - started:.0f} s")
    for r in res["results"]:
        print(f"{r['method']:32} P@10 {r['precision']:.3f}  [{r['ci'][0]:.3f}, {r['ci'][1]:.3f}]  hit {r['hit']:.2f}  MRR {r['mrr']:.3f}")
    print(f"random order {res['baseline']:.3f}\nreport: {path}")


if __name__ == "__main__":
    main()
