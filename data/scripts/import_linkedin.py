"""Turn raw LinkedIn exports (data/raw/linkedin/*.json) into clean NEXTSTEP profile records.

Run:  data/.venv/Scripts/python -I -X utf8 data/scripts/import_linkedin.py
Out:  data/processed/linkedin_profiles.json   (git-ignored)

Only public, career-related fields are kept. Photo, city, follower counts and
anything private are dropped, and every text goes through the privacy filter.
"""
from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from normalize import (TODAY, decide_stage, experience_type, normalize_major,  # noqa: E402
                       normalize_skills, parse_date)
from privacy_filter import filter_record, find_private  # noqa: E402
from skills_dictionary import SOFT_SKILLS  # noqa: E402

DATA = Path(__file__).resolve().parents[1]
RAW_DIR = DATA / "raw" / "linkedin"
OUT = DATA / "processed" / "linkedin_profiles.json"

HTU = re.compile(r"hussein technical|\bhtu\b", re.I)
SOFT = {s.lower() for s in SOFT_SKILLS}
COMPETITION = re.compile(r"hackathon|competition|challenge|olympiad|\bctf\b|contest|\b(1st|2nd|3rd|first|second|third) place|winner|finalist", re.I)


def canonical_url(url: str) -> str | None:
    m = re.search(r"linkedin\.com/in/([^/?#]+)", url or "", re.I)
    return f"https://www.linkedin.com/in/{m.group(1).strip('/').lower()}" if m else None


def iso(d) -> str | None:
    return d.isoformat() if d else None


def text(v, limit: int | None = None) -> str | None:
    if not v or not isinstance(v, str):
        return None
    v = re.sub(r"[ \t]+", " ", v).strip()
    if limit and len(v) > limit:
        v = v[:limit].rsplit(" ", 1)[0] + "…"
    return v or None


def convert(r: dict) -> dict | None:
    url = canonical_url(r.get("profileUrl"))
    name = " ".join(filter(None, [text(r.get("firstName")), text(r.get("lastName"))]))
    if not url or not name:
        return None

    # HTU education -> major and graduation
    htu = [e for e in r.get("education") or [] if HTU.search(e.get("schoolName") or "")]
    major = None
    for e in htu:
        major = major or normalize_major(f"{e.get('fieldOfStudy') or ''} {e.get('degree') or ''}")
    major = major or normalize_major(r.get("headline"))
    grad_dates = [d for e in htu for d in [parse_date(e.get("endDate"), default_month=6)] if d]
    graduation = max(grad_dates) if grad_dates else None
    grad_year = graduation.year if graduation and 2015 <= graduation.year <= 2035 else None
    if graduation and grad_year is None:
        graduation = None

    experiences = []
    for e in r.get("experience") or []:
        title = text(e.get("position"))
        if not title:
            continue
        end_raw = str(e.get("endDate") or "").strip()
        is_current = not end_raw or end_raw.lower() == "present"
        start, end = parse_date(e.get("startDate")), None if is_current else parse_date(end_raw)
        if start and end and end < start:
            end = None
        experiences.append({
            "title": title,
            "company": text(e.get("companyName")),
            "type": experience_type(title, e.get("employmentType")),
            "start": iso(start), "end": iso(end), "is_current": is_current,
            "months": e.get("durationMonths"),
            "description": text(e.get("description"), 500),
            "source": "linkedin",
        })
    for v in r.get("volunteering") or []:
        title = text(v.get("role"))
        if not title:
            continue
        end_raw = str(v.get("endDate") or "").strip()
        is_current = not end_raw or end_raw.lower() == "present"
        experiences.append({
            "title": title, "company": text(v.get("organizationName")), "type": "volunteer",
            "start": iso(parse_date(v.get("startDate"))),
            "end": None if is_current else iso(parse_date(end_raw)),
            "is_current": is_current, "description": text(v.get("description"), 500), "source": "linkedin",
        })

    names = [s.get("name") if isinstance(s, dict) else s for s in r.get("skills") or []]
    all_skills = normalize_skills([n for n in names if n])
    skills = [s for s in all_skills if s.lower() not in SOFT]
    soft = [s for s in all_skills if s.lower() in SOFT]

    projects = [{"title": text(p.get("title"), 150), "description": text(p.get("description"), 500),
                 "start": iso(parse_date(p.get("startDate"))), "source": "linkedin"}
                for p in r.get("projects") or []]
    certificates = [{"title": text(c.get("title"), 200), "issuer": text(c.get("issuedBy")),
                     "date": iso(parse_date(c.get("issuedAt")))} for c in r.get("certifications") or []]
    achievements = [{"title": text(a.get("title"), 200), "issuer": text(a.get("issuedBy")),
                     "date": iso(parse_date(a.get("issuedAt"))),
                     "type": "competition" if COMPETITION.search(f"{a.get('title')} {a.get('description')}") else "achievement"}
                    for a in r.get("honorsAndAwards") or []]
    languages = [{"language": text(l.get("name")), "level": text(l.get("proficiency"))}
                 for l in r.get("languages") or []]

    record = {
        "full_name": name,
        "headline": text(r.get("headline"), 220),
        "bio": text(r.get("about"), 1500),
        "major": major,
        "graduation_year": grad_year,
        "stage": decide_stage(graduation, experiences, r.get("headline")),
        "linkedin_url": url,
        "skills": skills,
        "soft_skills": soft,
        "experiences": experiences,
        "projects": projects,
        "certificates": certificates,
        "achievements": achievements,
        "languages": languages,
        "sources": ["linkedin"],
    }
    return filter_record(record)


def main() -> None:
    rows: dict[str, dict] = {}
    files = sorted(RAW_DIR.glob("*.json"))
    for f in files:
        for r in json.loads(f.read_text(encoding="utf-8")):
            url = canonical_url(r.get("profileUrl"))
            if url:
                rows[url] = r  # later files win (newer scrape)
    people = [p for p in (convert(r) for r in rows.values()) if p]

    leaks = [(p["full_name"], h) for p in people for h in find_private(p)]
    if leaks:
        raise SystemExit(f"privacy check failed: {leaks[:10]}")

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(people, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"{len(files)} files, {len(rows)} unique people -> {OUT.name} (as of {TODAY})")
    print("stage:", dict(Counter(p["stage"] for p in people)))
    print("major:", dict(Counter(p.get("major") or "unknown" for p in people).most_common()))
    print("with graduation year:", sum(1 for p in people if p.get("graduation_year")))


if __name__ == "__main__":
    main()
