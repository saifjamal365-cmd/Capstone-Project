"""Reads profiles from the database and saves suggestions back (the service uses a direct database connection)."""
from __future__ import annotations

import json

import psycopg

from .matching import Experience, Match, Person
from .questions import Question

# Every active profile with its skills, jobs and projects, in one query.
PEOPLE_SQL = """
select p.id::text, p.full_name, p.stage::text, p.major, p.headline, p.graduation_year,
       p.open_to_mentor, p.seeking_mentor, p.mentor_topics, p.career_goal, p.target_roles,
       p.restricted, p.auth_user_id is not null as joined,
       coalesce((select array_agg(s.name order by s.name) from profile_skills ps
                   join skills s on s.id = ps.skill_id where ps.profile_id = p.id), '{}') as skills,
       coalesce((select json_agg(json_build_object('title', e.title, 'type', e.type, 'start', e.start_date,
                                                   'end', e.end_date, 'company', c.name))
                   from experiences e left join companies c on c.id = e.company_id
                  where e.profile_id = p.id), '[]') as experiences,
       coalesce((select array_agg(pr.title) from projects pr where pr.profile_id = p.id), '{}') as projects
  from profiles p
 where p.is_active
"""


def _date(v):
    from datetime import date
    return date.fromisoformat(v) if v else None


# Career insights count members only (admin accounts are staff, not HTU outcomes).
MEMBERS_SQL = PEOPLE_SQL + "   and p.role = 'member'\n"


def load_people(dsn: str) -> list[Person]:
    return _load(dsn, PEOPLE_SQL)


def load_members(dsn: str) -> list[Person]:
    return _load(dsn, MEMBERS_SQL)


def _load(dsn: str, sql: str) -> list[Person]:
    with psycopg.connect(dsn, connect_timeout=5) as conn:
        rows = conn.execute(sql).fetchall()
    people = []
    for r in rows:
        exps = r[14] if isinstance(r[14], list) else json.loads(r[14] or "[]")
        people.append(Person(
            id=r[0], full_name=r[1], stage=r[2], major=r[3], headline=r[4], graduation_year=r[5],
            open_to_mentor=r[6], seeking_mentor=r[7], mentor_topics=list(r[8] or []), career_goal=r[9],
            target_roles=list(r[10] or []), restricted=r[11], joined=r[12], skills=list(r[13] or []),
            experiences=[Experience(title=e["title"], type=e["type"], start=_date(e["start"]), end=_date(e["end"]),
                                    company=e["company"]) for e in exps],
            projects=list(r[15] or []),
        ))
    return people


def save_suggestions(dsn: str, profile_id: str, matches: list[Match]) -> None:
    """Keeps the latest list in mentor_suggestions (the member can read their own rows)."""
    with psycopg.connect(dsn, connect_timeout=5) as conn, conn.transaction():
        conn.execute("delete from mentor_suggestions where profile_id = %s", (profile_id,))
        if matches:
            with conn.cursor() as cur:
                cur.executemany(
                    "insert into mentor_suggestions (profile_id, suggested_profile_id, score, reasons) values (%s, %s, %s, %s)",
                    [(profile_id, m.id, m.score, json.dumps(m.reasons)) for m in matches],
                )


def _vector(v) -> str:
    return "[" + ",".join(f"{x:.6f}" for x in v) + "]"


def load_embeddings(dsn: str) -> dict[str, tuple[str, "np.ndarray"]]:
    """Saved vectors: {profile id: (text hash, vector)}."""
    import numpy as np
    with psycopg.connect(dsn, connect_timeout=5) as conn:
        rows = conn.execute(
            "select profile_id::text, text_hash, embedding::text from profile_embeddings where text_hash is not null"
        ).fetchall()
    return {pid: (h, np.array(json.loads(v), dtype=np.float32)) for pid, h, v in rows}


def save_embeddings(dsn: str, rows: list[tuple[str, str, "np.ndarray"]]) -> None:
    if not rows:
        return
    with psycopg.connect(dsn, connect_timeout=5) as conn, conn.transaction(), conn.cursor() as cur:
        cur.executemany(
            """insert into profile_embeddings (profile_id, embedding, text_hash, updated_at) values (%s, %s::vector, %s, now())
               on conflict (profile_id) do update
                 set embedding = excluded.embedding, text_hash = excluded.text_hash, updated_at = now()""",
            [(pid, _vector(v), h) for pid, h, v in rows],
        )


def search_by_meaning(dsn: str, vector, limit: int, min_similarity: float) -> list[tuple[str, float]]:
    """Active profiles closest in meaning to `vector` (pgvector cosine distance), most similar first."""
    with psycopg.connect(dsn, connect_timeout=5) as conn:
        rows = conn.execute(
            """select e.profile_id::text, 1 - (e.embedding <=> %s::vector) as similarity
                 from profile_embeddings e join profiles p on p.id = e.profile_id
                where p.is_active
                order by e.embedding <=> %s::vector
                limit %s""",
            (_vector(vector), _vector(vector), limit),
        ).fetchall()
    return [(pid, round(float(s), 3)) for pid, s in rows if s >= min_similarity]


def load_questions(dsn: str) -> list[Question]:
    """Every Q&A question (newest first). The author is not read: only the text is needed."""
    with psycopg.connect(dsn, connect_timeout=5) as conn:
        rows = conn.execute(
            "select id::text, title, body, tags from questions order by created_at desc limit 5000"
        ).fetchall()
    return [Question(id=r[0], title=r[1], body=r[2], tags=list(r[3] or [])) for r in rows]


def is_admin(dsn: str, profile_id: str) -> bool:
    with psycopg.connect(dsn, connect_timeout=5) as conn:
        row = conn.execute("select role = 'admin' from profiles where id = %s and is_active", (profile_id,)).fetchone()
    return bool(row and row[0])


def save_assistant_log(dsn: str, admin_id: str, question: str, steps: list[dict]) -> None:
    """Who asked the Admin Assistant what, and which tools it used (e.g. which person it looked up)."""
    with psycopg.connect(dsn, connect_timeout=5) as conn, conn.transaction():
        conn.execute("insert into assistant_log (admin_id, question, tools) values (%s, %s, %s)",
                     (admin_id, question[:2000], json.dumps(steps, default=str)))


def save_insights(dsn: str, members: dict, admin: dict) -> None:
    """Keeps one members view (any member can read it) and one admin view (admins only) in career_insights."""
    sql = """insert into career_insights (audience, data, computed_at) values (%s, %s, now())
             on conflict (audience) do update set data = excluded.data, computed_at = excluded.computed_at"""
    with psycopg.connect(dsn, connect_timeout=5) as conn, conn.transaction():
        conn.execute(sql, ("members", json.dumps(members)))
        conn.execute(sql, ("admin", json.dumps(admin)))


# ---------- Interview Coach ----------

def coach_sessions_today(dsn: str, profile_id: str) -> int:
    with psycopg.connect(dsn, connect_timeout=5) as conn:
        return conn.execute("select count(*) from coach_sessions where profile_id = %s "
                            "and created_at > now() - interval '1 day'", (profile_id,)).fetchone()[0]


def create_coach_session(dsn: str, profile_id: str, coach: str, language: str, role: str, minutes: int) -> str:
    with psycopg.connect(dsn, connect_timeout=5) as conn, conn.transaction():
        row = conn.execute("insert into coach_sessions (profile_id, coach, language, target_role, minutes) "
                           "values (%s, %s, %s, %s, %s) returning id", (profile_id, coach, language, role, minutes))
        return str(row.fetchone()[0])


def save_coach_session(dsn: str, session_id: str, status: str, transcript: list, notes: list, speech: list,
                       report: dict | None) -> None:
    """Only text is saved: what was said, the notes, speaking measures and the report (never the audio)."""
    with psycopg.connect(dsn, connect_timeout=5) as conn, conn.transaction():
        conn.execute("update coach_sessions set status = %s, transcript = %s, notes = %s, speech = %s, report = %s, "
                     "ended_at = now() where id = %s",
                     (status, json.dumps(transcript, ensure_ascii=False), json.dumps(notes, ensure_ascii=False),
                      json.dumps(speech, ensure_ascii=False),
                      json.dumps(report, ensure_ascii=False) if report is not None else None, session_id))
