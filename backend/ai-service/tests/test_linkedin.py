"""Import from LinkedIn (app/linkedin.py and POST /linkedin/import). The PDF in tests/fixtures is made up."""
import base64
import json
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app import linkedin, main

PDF = (Path(__file__).parent / "fixtures" / "linkedin-demo.pdf").read_bytes()
client = TestClient(main.app)
PROFILE = "00000000-0000-0000-0000-000000000001"


def fake_create(answer: dict, seen: list):
    def create(**kw):
        seen.append(kw)
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=json.dumps(answer)))])
    return create


def test_reads_the_text_of_a_linkedin_pdf():
    text = linkedin.pdf_text(PDF)
    assert "Data Analyst Intern" in text and "Top Skills" in text


@pytest.mark.parametrize("data, message", [
    (b"hello, I am not a PDF at all", "not a PDF"),
    (b"%PDF-1.7 broken", "could not be read"),
    (b"%PDF" + b"0" * linkedin.MAX_PDF_BYTES, "too big"),
])
def test_refuses_files_it_cannot_read(data, message):
    with pytest.raises(linkedin.NotReadable, match=message):
        linkedin.pdf_text(data)


def test_finds_the_link_even_when_it_is_broken_over_lines():
    assert linkedin.linkedin_link(linkedin.pdf_text(PDF)) == "https://www.linkedin.com/in/demo-student-htu-2026"
    assert linkedin.linkedin_link("see linkedin.com/in/ab") is None
    assert linkedin.linkedin_link("no link here") is None


def test_private_details_never_reach_the_model():
    sent = linkedin.strip_private(linkedin.pdf_text(PDF))
    assert "@" not in sent and "0791234567" not in sent and "linkedin.com/in" not in sent and "htu-2026" not in sent
    assert "Contact me at" not in sent                    # the whole sentence goes, not just the email
    assert "June 2025 - September 2025" in sent and "(2022 - 2026)" in sent   # dates stay


def test_clean_keeps_only_well_formed_fields():
    out = linkedin.clean({
        "headline": "  Data   Analyst ",
        "about": "I like data. Call me on +962 79 123 4567 any time. Thanks!",
        "experiences": [
            {"title": "Intern", "company": "Zain", "type": "internship", "start": "2025-06", "end": "2025-02"},
            {"title": "Analyst", "type": "boss", "start": "2024", "end": None, "current": True},
            {"title": "", "company": "No title"},
            {"title": "Old", "start": "June 2020", "end": "2021-13", "current": False},
            "not a dict",
        ],
        "skills": ["Python", "python", " SQL ", "x", 7, "A" * 80],
    })
    assert out["headline"] == "Data Analyst"
    assert out["about"] == "I like data. Thanks!"
    a, b, c = out["experiences"]
    assert (a["start"], a["end"]) == ("2025-02", "2025-06")            # swapped into order
    assert (b["type"], b["start"], b["end"], b["current"]) == ("job", "2024-01", None, True)
    assert (c["start"], c["end"], c["current"]) == (None, None, False)
    assert out["skills"] == ["Python", "SQL"]


def test_extract_asks_for_json_and_sends_no_contact_details():
    seen: list = []
    out = linkedin.extract(linkedin.pdf_text(PDF), fake_create({"headline": "Hi", "skills": ["Python"]}, seen), model="m")
    assert out["headline"] == "Hi" and out["skills"] == ["Python"] and out["experiences"] == []
    assert seen[0]["response_format"] == {"type": "json_object"}
    assert "demo.student@example.com" not in seen[0]["messages"][1]["content"]


def setup(monkeypatch, answer=None):
    monkeypatch.setattr(main.settings, "service_key", "secret")
    monkeypatch.setattr(main.settings, "database_url", "postgresql://stub")
    monkeypatch.setattr(main.settings, "groq_api_key", "gsk_test")
    monkeypatch.setattr(main, "_linkedin_used", __import__("collections").defaultdict(int))
    monkeypatch.setattr(main, "_chat_create", lambda: fake_create(answer or {
        "headline": "Student", "experiences": [{"title": "Data Analyst Intern", "company": "Orange Jordan",
                                                "type": "internship", "start": "2025-06", "end": "2025-09"}],
        "skills": ["Python"]}, []))


def post(pdf=PDF, key="secret"):
    return client.post("/linkedin/import", headers={"X-Service-Key": key},
                       json={"profile_id": PROFILE, "pdf_base64": base64.b64encode(pdf).decode()})


def test_import_returns_the_fields_and_the_link(monkeypatch):
    setup(monkeypatch)
    r = post()
    assert r.status_code == 200
    body = r.json()
    assert body["experiences"][0]["company"] == "Orange Jordan"
    assert body["linkedin_url"] == "https://www.linkedin.com/in/demo-student-htu-2026"


def test_import_needs_the_key_and_a_readable_pdf(monkeypatch):
    setup(monkeypatch)
    assert post(key="wrong").status_code == 401
    r = post(pdf=b"not a pdf, just some text that is long enough")
    assert r.status_code == 422 and "not a PDF" in r.json()["detail"]


def test_import_says_so_when_the_pdf_is_not_a_profile(monkeypatch):
    setup(monkeypatch, answer={"headline": None})
    r = post()
    assert r.status_code == 422 and "LinkedIn" in r.json()["detail"]


def test_import_is_limited_per_day(monkeypatch):
    setup(monkeypatch)
    for _ in range(main.LINKEDIN_IMPORTS_PER_DAY):
        assert post().status_code == 200
    assert post().status_code == 429


def test_import_is_off_without_the_model_key(monkeypatch):
    setup(monkeypatch)
    monkeypatch.setattr(main.settings, "groq_api_key", "")
    assert post().status_code == 503
