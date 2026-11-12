"""Load clean profile records into the NEXTSTEP database.

Run:  data/.venv/Scripts/python -I -X utf8 data/scripts/load_db.py [records.json] [--dsn URL]
Default input: data/processed/all_profiles.json, or linkedin_profiles.json if that is missing.
Default database: local Supabase (postgresql://postgres:postgres@127.0.0.1:54322/postgres).

Imported profiles have no login (auth_user_id is null) until the person claims them.
Every record goes through clean_records.clean_all() first (tidy titles, drop junk, one name per skill).
Running again replaces all imported, unclaimed profiles; claimed profiles are never touched.
"""
from __future__ import annotations

import argparse
import json
import sys
import uuid
from datetime import date
from pathlib import Path

import psycopg

sys.path.insert(0, str(Path(__file__).resolve().parent))
from clean_records import clean_all  # noqa: E402
from normalize import parse_date  # noqa: E402
from privacy_filter import find_private  # noqa: E402

DATA = Path(__file__).resolve().parents[1]
NS = uuid.UUID("6f1d3c2a-5b7e-4c1a-9d2e-1a2b3c4d5e6f")  # fixed: same person -> same id every run
LOCAL_DSN = "postgresql://postgres:postgres@127.0.0.1:54322/postgres"


def profile_id(p: dict) -> uuid.UUID:
    key = p.get("linkedin_url") or f"name:{p['full_name'].lower()}|{p.get('major') or ''}"
    return uuid.uuid5(NS, key)


def d(value: str | None) -> date | None:
    """'2024-06-01' / '2024-06' / '2024' / 'Jun 2024' -> date."""
    if not value:
        return None
    try:
        return date.fromisoformat(value[:10])
    except ValueError:
        return parse_date(value)


def milestones_for(p: dict, companies: dict) -> list[tuple]:
    """Timeline entries (type, title, description, date) built from the record."""
    out = []
    year = p.get("graduation_year")
    if p.get("stage") == "graduate" and year and date(year, 6, 1) <= date.today():
        out.append(("education", "Graduated from HTU", p.get("major"), date(year, 6, 1)))
    for e in p.get("experiences") or []:
        if e["type"] not in ("internship", "apprenticeship", "job"):
            continue
        kind = "job_start" if e["type"] == "job" else "internship_start"
        verb = "Started as" if e["type"] == "job" else "Started internship:"
        at = f" at {e['company']}" if e.get("company") else ""
        out.append((kind, f"{verb} {e['title']}{at}", None, d(e.get("start"))))
    for c in p.get("certificates") or []:
        out.append(("certificate", f"Earned certificate: {c['title']}", c.get("issuer"), d(c.get("date"))))
    for a in p.get("achievements") or []:
        out.append((a.get("type") or "achievement", a["title"], a.get("issuer"), d(a.get("date"))))
    for pr in p.get("projects") or []:
        if pr.get("start"):
            out.append(("project", f"Built project: {pr['title']}", None, d(pr["start"])))
    return out


def load(records: list[dict], dsn: str) -> None:
    records = clean_all(records)
    leaks = [(p["full_name"], h) for p in records for h in find_private(p)]
    if leaks:
        raise SystemExit(f"privacy check failed, nothing loaded: {leaks[:5]}")

    with psycopg.connect(dsn) as conn, conn.cursor() as cur:
        cur.execute("delete from profiles where auth_user_id is null")
        removed = cur.rowcount
        cur.execute("select linkedin_url from profiles where linkedin_url is not null")
        claimed = {r[0] for r in cur.fetchall()}

        company_names = {e["company"] for p in records for e in p.get("experiences") or [] if e.get("company")}
        cur.executemany("insert into companies (name) values (%s) on conflict (name) do nothing",
                        [(n,) for n in sorted(company_names)])
        cur.execute("select name, id from companies")
        companies = dict(cur.fetchall())

        skill_names = {s for p in records for s in (p.get("skills") or []) + (p.get("soft_skills") or [])}
        cur.executemany("insert into skills (name) values (%s) on conflict (name) do nothing",
                        [(n,) for n in sorted(skill_names)])
        cur.execute("select name, id from skills")
        skills = dict(cur.fetchall())

        n = {"profiles": 0, "experiences": 0, "projects": 0, "skills": 0, "milestones": 0}
        for p in records:
            if p.get("linkedin_url") in claimed:
                continue  # the person already claimed this profile: keep their own version
            pid = profile_id(p)
            cur.execute(
                """insert into profiles (id, full_name, headline, bio, stage, major, graduation_year,
                                         linkedin_url, sources)
                   values (%s, %s, %s, %s, %s, %s, %s, %s, %s::data_source[])""",
                (pid, p["full_name"], p.get("headline"), p.get("bio"), p.get("stage", "student"),
                 p.get("major"), p.get("graduation_year"), p.get("linkedin_url"), p.get("sources") or ["other"]))
            n["profiles"] += 1

            for e in p.get("experiences") or []:
                start, end = d(e.get("start")), None if e.get("is_current") else d(e.get("end"))
                if start and end and end < start:
                    end = None
                cur.execute(
                    """insert into experiences (profile_id, company_id, title, type, start_date, end_date,
                                                description, source)
                       values (%s, %s, %s, %s, %s, %s, %s, %s)""",
                    (pid, companies.get(e.get("company")), e["title"], e["type"], start, end,
                     e.get("description"), e.get("source", "other")))
                n["experiences"] += 1

            for pr in p.get("projects") or []:
                cur.execute(
                    """insert into projects (profile_id, title, description, technologies, source)
                       values (%s, %s, %s, %s, %s)""",
                    (pid, pr["title"], pr.get("description"), pr.get("technologies") or [],
                     pr.get("source", "other")))
                n["projects"] += 1

            names = dict.fromkeys((p.get("skills") or []) + (p.get("soft_skills") or []))
            cur.executemany("insert into profile_skills (profile_id, skill_id) values (%s, %s) on conflict do nothing",
                            [(pid, skills[s]) for s in names])
            n["skills"] += len(names)

            ms = milestones_for(p, companies)
            cur.executemany(
                "insert into milestones (profile_id, type, title, description, happened_on) values (%s, %s, %s, %s, %s)",
                [(pid, *m) for m in ms])
            n["milestones"] += len(ms)

        # companies / skills left over from earlier runs that nothing uses any more
        cur.execute("""delete from companies c where not exists (select 1 from experiences e where e.company_id = c.id)
                         and not exists (select 1 from posts p where p.company_id = c.id)
                         and not exists (select 1 from referrals r where r.company_id = c.id)
                         and not exists (select 1 from company_insights i where i.company_id = c.id)""")
        cur.execute("delete from skills s where not exists (select 1 from profile_skills ps where ps.skill_id = s.id)")
        conn.commit()
        cur.execute("select (select count(*) from companies), (select count(*) from skills)")
        n_companies, n_skills = cur.fetchone()

    print(f"removed {removed} old imported profiles")
    print("loaded:", n, f"| companies {n_companies} | distinct skills {n_skills}")


def main() -> None:
    ap = argparse.ArgumentParser()
    default = DATA / "processed" / "all_profiles.json"
    if not default.exists():
        default = DATA / "processed" / "linkedin_profiles.json"
    ap.add_argument("records", nargs="?", default=str(default))
    ap.add_argument("--dsn", default=LOCAL_DSN)
    args = ap.parse_args()
    records = json.loads(Path(args.records).read_text(encoding="utf-8"))
    print(f"{len(records)} records from {Path(args.records).name}")
    load(records, args.dsn)


if __name__ == "__main__":
    main()
