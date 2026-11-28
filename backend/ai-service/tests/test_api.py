"""The API refuses callers without the service key and returns ranked suggestions (database replaced by a stub)."""
from fastapi.testclient import TestClient

from app import main
from tests.test_matching import PEOPLE

client = TestClient(main.app)
SID = "00000000-0000-0000-0000-000000000001"


def setup(monkeypatch):
    monkeypatch.setattr(main.settings, "service_key", "secret")
    monkeypatch.setattr(main.settings, "database_url", "postgresql://stub")
    people = [p.__class__(**{**p.__dict__, "id": SID}) if p.id == "s" else p for p in PEOPLE]
    saved = {}
    monkeypatch.setattr(main.db, "load_people", lambda dsn: people)
    monkeypatch.setattr(main.db, "save_suggestions", lambda dsn, pid, m: saved.update({pid: m}))
    return saved


def test_health():
    assert client.get("/health").json()["status"] == "ok"


def test_key_is_required(monkeypatch):
    setup(monkeypatch)
    assert client.post(f"/suggestions/{SID}").status_code == 401
    assert client.post(f"/suggestions/{SID}", headers={"X-Service-Key": "wrong"}).status_code == 401


def test_not_set_up_means_closed(monkeypatch):
    monkeypatch.setattr(main.settings, "service_key", "")
    assert client.post(f"/suggestions/{SID}", headers={"X-Service-Key": ""}).status_code == 503


def test_suggestions_are_returned_and_saved(monkeypatch):
    saved = setup(monkeypatch)
    r = client.post(f"/suggestions/{SID}?limit=5", headers={"X-Service-Key": "secret"})
    body = r.json()
    assert r.status_code == 200 and body["direction"] == "mentors"
    assert body["suggestions"][0]["id"] == "g1" and body["suggestions"][0]["reasons"]
    assert SID in saved


def test_insights_refresh_needs_the_key_and_saves_both_views(monkeypatch):
    setup(monkeypatch)
    saved = {}
    monkeypatch.setattr(main.db, "load_members", lambda dsn: PEOPLE)
    monkeypatch.setattr(main.db, "save_insights", lambda dsn, m, a: saved.update(members=m, admin=a))
    assert client.post("/insights/refresh").status_code == 401
    r = client.post("/insights/refresh", headers={"X-Service-Key": "secret"})
    assert r.status_code == 200 and r.json()["profiles"] == len(PEOPLE)
    assert "quality" in saved["admin"] and "quality" not in saved["members"]


def test_search_waits_for_the_model_then_returns_people(monkeypatch):
    setup(monkeypatch)
    from tests.test_embeddings import fake_encode
    from app.embeddings import CachedEmbedder
    monkeypatch.setattr(main.meaning, "ready", False)
    r = client.post("/search?q=people who built chatbots", headers={"X-Service-Key": "secret"})
    assert r.status_code == 503
    monkeypatch.setattr(main.meaning, "embedder", CachedEmbedder(encode=fake_encode))
    monkeypatch.setattr(main.meaning, "ready", True)
    saved = []
    monkeypatch.setattr(main.db, "save_embeddings", lambda dsn, rows: saved.extend(rows))
    monkeypatch.setattr(main.db, "search_by_meaning", lambda dsn, v, limit, m: [("g1", 0.61)])
    r = client.post("/search?q=people who built chatbots", headers={"X-Service-Key": "secret"})
    assert r.status_code == 200 and r.json()["results"] == [{"id": "g1", "similarity": 0.61}]
    assert len(saved) == len(PEOPLE)               # every profile got a vector before searching
    assert client.post("/search?q=ab", headers={"X-Service-Key": "secret"}).status_code == 422   # too short
    assert client.post("/search?q=people who built chatbots").status_code == 401


def test_suggestions_say_which_method_was_used(monkeypatch):
    setup(monkeypatch)
    monkeypatch.setattr(main.meaning, "ready", False)
    r = client.post(f"/suggestions/{SID}", headers={"X-Service-Key": "secret"})
    assert r.json()["method"] == "rules + TF-IDF"


def test_unknown_profile_and_bad_id(monkeypatch):
    setup(monkeypatch)
    assert client.post("/suggestions/00000000-0000-0000-0000-0000000000ff", headers={"X-Service-Key": "secret"}).status_code == 404
    assert client.post("/suggestions/not-a-uuid", headers={"X-Service-Key": "secret"}).status_code == 422
