"""The evaluation hides the right answer and scores rankings correctly (small made-up data, fake embeddings)."""
from datetime import date

from app.embeddings import CachedEmbedder
from app.evaluate import _scores, evaluate, make_queries
from app.matching import Experience, Person
from tests.test_embeddings import fake_encode

TODAY = date(2026, 11, 28)


def person(pid, title, skills, stage="graduate", current=True):
    return Person(id=pid, full_name=pid, stage=stage, headline=f"{title} at Co", skills=skills,
                  experiences=[Experience(title, "job", date(2024, 1, 1), None if current else date(2025, 1, 1), "Co")])


def people():
    ds = [person(f"ds{i}", "Data Scientist", ["Python", "Machine Learning", "Deep Learning"]) for i in range(4)]
    sec = [person(f"sec{i}", "SOC Analyst", ["Network Security", "Linux", "Kali Linux"]) for i in range(4)]
    return ds + sec + [person("old", "Data Scientist", ["Python"], current=False)]


def test_queries_hide_the_current_job_and_headline():
    qs = make_queries(people())
    assert len(qs) == 8                                  # "old" has no current job
    q = next(q for q in qs if q.source_id == "ds0")
    assert q.roles == {"data-scientist"} and q.person.headline is None and q.person.experiences == []
    assert q.person.stage == "student" and q.person.skills == ["Python", "Machine Learning", "Deep Learning"]


def test_scores():
    assert _scores(["a", "x", "b"], {"a", "b"}) == (0.2, 1.0, 1.0)     # 2 of the top 10, first place relevant
    assert _scores(["x", "y", "a"], {"a"}) == (0.1, 1.0, 1 / 3)
    assert _scores(["x"], {"a"}) == (0.0, 0.0, 0.0)


def test_skills_find_the_right_field_and_beat_random():
    res = evaluate(people(), CachedEmbedder(encode=fake_encode), TODAY, weights=[0.75])
    got = {r["method"]: r for r in res["results"]}
    assert res["queries"] == 8 and 0 < res["baseline"] < 0.5
    for name in ("Rules + TF-IDF (before)", "Rules + TF-IDF + embeddings (now)", "TF-IDF only"):
        assert got[name]["hit"] == 1.0 and got[name]["mrr"] == 1.0      # a same-field person always comes first
        assert got[name]["precision"] >= res["baseline"]   # pool smaller than 10: every ranking has the same top 10
    assert got["weight 0.75"]["precision"] == got["Rules + TF-IDF + embeddings (now)"]["precision"]
    assert res["paired"]["better"] + res["paired"]["same"] + res["paired"]["worse"] == 8
