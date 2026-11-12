"""Proves the final clean-up fixes messy imported records. Run: data/.venv/Scripts/python -m pytest data/tests"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from clean_records import (clean_about, clean_all, clean_certificate, clean_experience,  # noqa: E402
                           clean_project, skill_map, tidy)


def test_places_and_dates_are_removed_from_titles():
    assert tidy("Freelance Front-end Developer| Remote – Amman, Jordan") == "Freelance Front-end Developer"
    assert tidy("Store Manager Madaba,Jordan") == "Store Manager"
    assert tidy("LinkedIn Job Postings Dashboard | Jun 2023") == "LinkedIn Job Postings Dashboard"
    assert tidy("Green Light Sep/") == "Green Light"
    assert tidy("Jan 2025 University Project (NLP)") == "University Project (NLP)"


def test_real_words_and_years_stay():
    assert tidy("Digital Marketing") == "Digital Marketing"            # "Mar…" is not a month here
    assert tidy("ISMS Implementation Using COBIT 2019") == "ISMS Implementation Using COBIT 2019"
    assert tidy("Nasa Space Apps Amman Local Lead") == "Nasa Space Apps Amman Local Lead"
    assert tidy("Orange Jordan") == "Orange Jordan"


def test_swapped_job_and_company_are_fixed():
    e = clean_experience({"title": "Careem | Amman, Jordan", "company": "Delivery Driver (Part-Time) —", "type": "job"})
    assert (e["title"], e["company"]) == ("Delivery Driver (Part-Time)", "Careem")


def test_junk_certificates_and_projects_are_dropped():
    for junk in ["Amman, Jordan", "2023, Amman, HTU", "AL Hikma Schools, Amman, Jordan", "High School Diploma",
                 "Al Hussein Technical University (HTU)", "Stanford University)", "Present – 2024", "P R O J E C T S",
                 "General Skills"]:
        assert clean_certificate({"title": junk}) is None, junk
    assert clean_project({"title": "Achievments &"}) is None
    assert clean_project({"title": "HTU, Amman, Jordan"}) is None
    assert clean_certificate({"title": "CCNA – Cisco Academy"})["title"] == "CCNA – Cisco Academy"


def test_city_is_removed_from_about_text():
    assert clean_about("Amman _Jordan") is None
    bio = clean_about("Contact Information: Middle East – Amman, Jordan • Bachelor’s in Data Science")
    assert "Amman" not in bio and bio.startswith("Bachelor’s")


def test_skill_spellings_become_one_skill():
    recs = [{"skills": ["Cyber-security", "Natural Language Processing (NLP)", "MARKETING", "Web development", "القيادة"]},
            {"skills": ["Cybersecurity", "Marketing", "Marketing", "Web Development"]}]
    m = skill_map(recs)
    assert m["Cyber-security"] == "Cybersecurity"
    assert m["Natural Language Processing (NLP)"] == "Natural Language Processing"
    assert m["MARKETING"] == "Marketing"
    assert m["Web development"] == "Web Development"
    assert m["القيادة"] == "Leadership"


def test_c_cpp_and_csharp_stay_different():
    m = skill_map([{"skills": ["C", "C++", "C#"]}])
    assert len({m["C"], m["C++"], m["C#"]}) == 3


def test_duplicate_certificates_count_once():
    p = clean_all([{"full_name": "X", "certificates": [{"title": "CCNA – Cisco Academy"},
                                                       {"title": "CCNA - Cisco Academy"}]}])[0]
    assert len(p["certificates"]) == 1
