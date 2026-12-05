"""Similar questions in Q&A: ranking, the threshold, leaving out the question itself, the API, and the real model."""
import pytest
from fastapi.testclient import TestClient

from app import main
from app.embeddings import MODELS_DIR, CachedEmbedder
from app.questions import Question, question_text, similar
from tests.test_embeddings import fake_encode

QUESTIONS = [
    Question("q1", "How do I build a chatbot for my graduation project?"),
    Question("q2", "Which companies in Amman hire data analysts?", "I know Python and Power BI."),
    Question("q3", "Is computer vision a good field for a first job?"),
    Question("q4", "What should I wear to an interview?"),
]


def embed():
    return CachedEmbedder(encode=fake_encode)


def test_question_text_uses_the_title_and_the_start_of_the_details():
    assert question_text("  Which   companies hire? ") == "which companies hire?"
    assert question_text("Title", "x" * 500) == "title. " + "x" * 200


def test_same_meaning_comes_first_even_with_other_words():
    # "nlp" and "conversational" mean the same as "chatbot" in the fake model; "image recognition" as "computer vision"
    hits = similar("conversational nlp project", QUESTIONS, embed(), min_similarity=0.0)
    assert hits[0][0] == "q1"
    hits = similar("image recognition first job", QUESTIONS, embed(), min_similarity=0.0)
    assert hits[0][0] == "q3"


def test_the_viewed_question_is_left_out_and_weak_matches_are_dropped():
    hits = similar(question_text(QUESTIONS[0].title), QUESTIONS, embed(), exclude="q1", min_similarity=0.0)
    assert "q1" not in [h[0] for h in hits]
    assert similar("zzz unrelated words only", QUESTIONS, embed(), min_similarity=0.45) == []
    assert similar("anything", [], embed()) == []


def test_limit_and_order():
    hits = similar("which companies hire data analysts", QUESTIONS, embed(), limit=2, min_similarity=0.0)
    assert len(hits) == 2 and hits[0][0] == "q2" and hits[0][1] >= hits[1][1]


client = TestClient(main.app)


def test_api_needs_the_key_and_the_model(monkeypatch):
    monkeypatch.setattr(main.settings, "service_key", "secret")
    monkeypatch.setattr(main.settings, "database_url", "postgresql://stub")
    monkeypatch.setattr(main.db, "load_questions", lambda dsn: QUESTIONS)
    body = {"title": "How can I make a chatbot?", "exclude": "00000000-0000-0000-0000-000000000001"}
    assert client.post("/questions/similar", json=body).status_code == 401
    monkeypatch.setattr(main.meaning, "ready", False)
    assert client.post("/questions/similar", json=body, headers={"X-Service-Key": "secret"}).status_code == 503
    monkeypatch.setattr(main.meaning, "embedder", embed())
    monkeypatch.setattr(main.meaning, "ready", True)
    r = client.post("/questions/similar", json={**body, "limit": 3}, headers={"X-Service-Key": "secret"})
    assert r.status_code == 200 and r.json()["compared"] == 4
    assert all(set(x) == {"id", "similarity"} for x in r.json()["results"])
    short = client.post("/questions/similar", json={"title": "chatbot"}, headers={"X-Service-Key": "secret"})
    assert short.status_code == 422                                   # too short to mean anything


@pytest.mark.skipif(not MODELS_DIR.exists(), reason="the model is not downloaded")
def test_real_model_matches_questions_by_meaning():
    pool = [
        Question("intern", "Tips for finding an internship as a second-year student"),
        Question("laptop", "What is the best laptop for programming?"),
        Question("salary", "What salary should a fresh graduate expect in Jordan?"),
    ]
    hits = similar(question_text("How did you get your first internship?"), pool, CachedEmbedder(), min_similarity=0.0)
    assert hits[0][0] == "intern"
    hits = similar(question_text("How much do new graduates earn?"), pool, CachedEmbedder(), min_similarity=0.0)
    assert hits[0][0] == "salary"
