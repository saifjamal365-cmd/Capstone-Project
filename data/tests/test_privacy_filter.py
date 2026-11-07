"""Proves the privacy filter removes private data. Run: data/.venv/Scripts/python -m pytest data/tests"""
import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from privacy_filter import filter_record, find_private, scrub_text  # noqa: E402

RAW = {
    "full_name": "Test Person",
    "phone": "0790000000",
    "email": "test.person@gmail.com",
    "gpa": "3.6/4",
    "address": "Amman, Jordan",
    "date_of_birth": "2002-01-01",
    "major": "Computer Science",
    "graduation_year": 2025,
    "linkedin_url": "https://www.linkedin.com/in/test-person",
    "skills": ["Python", "SQL"],
    "projects": [
        {"title": "Smart Greenhouse", "description": "IoT project, contact me at test.person@gmail.com or +962 79 000 0000",
         "secret": "should be dropped"},
        {"title": "", "description": "no title: drop the whole entry"},
    ],
    "experiences": [{"title": "Data Intern", "company": "Zain", "type": "internship",
                     "start": "2024-06", "end": None, "is_current": True}],
    "certificates": ["CCNA - Cisco (2024)", "GPA: 3.59", "Nationality: Jordanian"],
    "achievements": [{"title": "1st place, HTU Hackathon 2024 - Cumulative average 91%", "type": "competition"}],
    "languages": [{"language": "Arabic", "level": "native"}],
}


def test_only_allowed_fields_survive():
    out = filter_record(RAW)
    for key in ("phone", "email", "gpa", "address", "date_of_birth"):
        assert key not in out
    assert "secret" not in out["projects"][0]


def test_nothing_private_left():
    out = filter_record(RAW)
    assert find_private(out) == [], find_private(out)
    text = json.dumps(out)
    for bad in ("gmail", "0790000000", "962", "3.59", "Jordanian", "91%"):
        assert bad not in text


def test_useful_data_kept():
    out = filter_record(RAW)
    assert out["full_name"] == "Test Person"
    assert out["skills"] == ["Python", "SQL"]
    assert out["projects"] == [{"title": "Smart Greenhouse", "description": "IoT project, contact me at or"}]
    assert out["certificates"] == ["CCNA - Cisco (2024)"]
    assert out["experiences"][0]["is_current"] is True
    assert out["achievements"][0]["title"].startswith("1st place, HTU Hackathon 2024")


@pytest.mark.parametrize("text", ["2021 - 2025", "2024-06-01", "Sep 2022 – Jun 2026", "Built an app used by 1200 students"])
def test_dates_and_numbers_not_mistaken_for_phones(text):
    assert scrub_text(text) == text


@pytest.mark.parametrize("text", ["Pursuing my Bachelor's (3.8/4 GPA) in AI", "Intern at Gpa(3.86)",
                                  "Award for keeping a 4.0 GPA for two years", "CGPA: 3.4 out of 4"])
def test_gpa_in_any_order_is_removed(text):
    out = scrub_text(text)
    assert not any(n in out for n in ("3.8", "3.86", "4.0", "3.4")), out


def test_bio_keeps_clean_sentences():
    out = filter_record({"full_name": "X", "bio": "I love data. My nationality is Jordanian. Reach me at x@y.com"})
    assert out["bio"] == "I love data. Reach me at"


def test_processed_output_is_clean():
    """If the pipeline has produced output on this machine, check every record in it."""
    processed = Path(__file__).resolve().parents[1] / "processed"
    files = list(processed.glob("*.json")) if processed.exists() else []
    if not files:
        pytest.skip("no processed data on this machine")
    for f in files:
        records = json.loads(f.read_text(encoding="utf-8"))
        for r in records if isinstance(records, list) else [records]:
            assert find_private(r) == [], (f.name, r.get("full_name"), find_private(r))
