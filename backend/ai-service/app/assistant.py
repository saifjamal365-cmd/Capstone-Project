"""Admin Assistant: an agent that answers the HTU careers team's questions about the HTU NEXTSTEP community.

The model (GPT-OSS 120B on Groq) never reads the database itself. It gets a list of tools (below), decides which
to call and with what, reads the results, may call more tools or ask the admin a question back (for example
"Which Abdullah do you mean?"), and then writes the answer. Every fact in an answer comes from a tool result.

  find_person      people whose name matches ("Abdullah", "Abdullah Mohammad")
  get_person       one person's professional profile: jobs, internships, skills, projects
  search_people    a list of people matching filters (stage, major, year, field, role, company, skill...)
  count_people     how many people match the filters, optionally split by a column
  top_skills       the most common skills in a group
  overview         totals by stage, and the majors, job fields and roles the filters understand
  describe_data    the read-only views of the whole community (see community.py)
  query_data       one read-only SQL query over those views: Q&A, posts, events, resources, referrals,
                   company tips, mentoring, career paths, activity over time

The people tools work on the member profiles loaded from the database for each question (one SQL query). The two
data tools read privacy-safe views through a read-only database role. Only professional information is used: the
database holds no grades, phone numbers or home addresses, and the views hide message text, Interview Coach
sessions and the authors of anonymous questions.
"""
from __future__ import annotations

import difflib
import json
import re
import unicodedata
from collections import Counter
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date
from typing import Any

from .insights import FIELDS, OTHER, ROLES, WORK, is_student_activity, job_field, role_of
from .matching import Experience, Person

MODEL = "openai/gpt-oss-120b"
MAX_STEPS = 10           # tool calls per question before the agent must answer
LIST_LIMIT = 25          # most people a list returns
GROUP_LIMIT = 15         # most groups a split returns
FIELD_NAMES = list(dict.fromkeys(name for name, _ in FIELDS)) + [OTHER]
ROLE_IDS = [rid for rid, _, _ in ROLES]
STAGES = ["student", "intern", "graduate"]
GROUP_BY = ["stage", "major", "graduation_year", "job_field", "role", "company"]


# ---------- what a person is "doing now" ----------

def _work(p: Person) -> list[Experience]:
    """Jobs and internships, without student clubs and teams."""
    return [e for e in p.experiences if e.type in WORK and not is_student_activity(e.company)]


def _now(p: Person) -> list[Experience]:
    return sorted((e for e in _work(p) if e.end is None), key=lambda e: e.start or date.min, reverse=True)


def _main(p: Person) -> Experience | None:
    """The job someone has now (a job before an internship); if none, the last one they had."""
    pool = _now(p) or _work(p)
    return max(pool, key=lambda e: (e.end is None, e.type == "job", e.start or date.min), default=None)


def _label(e: Experience | None) -> str | None:
    if e is None:
        return None
    return f"{e.title} at {e.company}" if e.company else e.title


def _brief(p: Person) -> dict:
    now = _now(p)
    out = {"id": p.id, "name": p.full_name, "stage": p.stage, "major": p.major, "graduation_year": p.graduation_year,
           "headline": p.headline, "now": _label(now[0]) if now else None}
    if not now:
        last = _main(p)
        out["last_job"] = f"{_label(last)} (until {last.end:%Y-%m})" if last and last.end else None
    return out


def _full(p: Person) -> dict:
    exps = sorted(p.experiences, key=lambda e: e.start or date.min, reverse=True)
    return {
        **_brief(p),
        "experience": [{"title": e.title, "company": e.company, "type": e.type,
                        "from": f"{e.start:%Y-%m}" if e.start else None,
                        "to": f"{e.end:%Y-%m}" if e.end else "present",
                        **({"student_activity": True} if is_student_activity(e.company) else {})} for e in exps],
        "skills": p.skills,
        "projects": p.projects,
        "open_to_mentor": p.open_to_mentor,
        "seeking_mentor": p.seeking_mentor,
        "career_goal": p.career_goal,
        "target_roles": p.target_roles,
        "joined_platform": p.joined,
        "restricted_profile": p.restricted,
    }


# ---------- names ----------

def _fold(text: str) -> list[str]:
    """Lower case, no accents, words only ("Al-Hussein" -> ["al", "hussein"])."""
    t = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode() or (text or "")
    return re.findall(r"\w+", t.lower())


def _name_matches(query: str, people: list[Person]) -> tuple[list[Person], bool]:
    """People whose name has every word of the query (as the start of a word). If none, close spellings."""
    words = _fold(query)
    if not words:
        return [], False
    exact = [p for p in people if all(any(n.startswith(w) for n in _fold(p.full_name)) for w in words)]
    if exact:
        # People whose name starts with the query come first ("Abdullah Khaled" before "Mohammad Abdullah").
        exact.sort(key=lambda p: not all(n.startswith(w) for n, w in zip(_fold(p.full_name), words)))
        return exact, False
    close = []
    for p in people:
        names = _fold(p.full_name)
        if all(any(difflib.SequenceMatcher(None, w, n).ratio() >= 0.8 for n in names) for w in words):
            close.append(p)
    return close, True


# ---------- filters ----------

def _filter(people: list[Person], f: dict) -> list[Person]:
    out = people
    if f.get("stage"):
        out = [p for p in out if p.stage == f["stage"]]
    if f.get("major"):
        m = f["major"].lower()
        out = [p for p in out if p.major and m in p.major.lower()]
    if f.get("graduation_year"):
        out = [p for p in out if p.graduation_year == int(f["graduation_year"])]
    if f.get("job_field"):
        out = [p for p in out if (e := _main(p)) and job_field(e.title) == f["job_field"]]
    if f.get("role"):
        out = [p for p in out if (e := _main(p)) and f["role"] in role_of(e.title)]
    if f.get("company"):
        c = f["company"].lower()
        out = [p for p in out if any(e.company and c in e.company.lower() for e in _now(p))]
    if f.get("worked_at"):
        c = f["worked_at"].lower()
        out = [p for p in out if any(e.company and c in e.company.lower() for e in _work(p))]
    if f.get("skill"):
        s = f["skill"].lower()
        out = [p for p in out if any(s == k.lower() for k in p.skills)]
    if f.get("has_job") is not None:
        out = [p for p in out if any(e.type == "job" for e in _now(p)) == bool(f["has_job"])]
    if f.get("joined_platform") is not None:
        out = [p for p in out if p.joined == bool(f["joined_platform"])]
    return out


def _group_value(p: Person, by: str) -> str | None:
    if by in ("stage", "major", "graduation_year"):
        v = getattr(p, by)
        return str(v) if v is not None else None
    e = _main(p)
    if by == "job_field":
        return job_field(e.title) if e else None
    if by == "role":
        return ", ".join(role_of(e.title)) or None if e else None
    if by == "company":
        now = _now(p)
        return now[0].company if now and now[0].company else None
    return None


# ---------- the tools ----------

_FILTERS = {
    "stage": {"type": "string", "enum": STAGES},
    "major": {"type": "string", "description": "Part of the major's name, e.g. 'Cyber' or 'Data Science'."},
    "graduation_year": {"type": "integer"},
    "job_field": {"type": "string", "enum": FIELD_NAMES,
                  "description": "Field of the person's current (or last) job, from its title."},
    "role": {"type": "string", "enum": ROLE_IDS, "description": "Target role of the current (or last) job."},
    "company": {"type": "string", "description": "Part of a company name the person works or interns at NOW."},
    "worked_at": {"type": "string", "description": "Part of a company name, at any time (past jobs and internships too)."},
    "skill": {"type": "string", "description": "Exact skill name, e.g. 'Python'."},
    "has_job": {"type": "boolean", "description": "true = has a current full-time job (not only an internship)."},
    "joined_platform": {"type": "boolean", "description": "true = signed up to HTU NEXTSTEP (not only imported)."},
}


def _tool(name: str, description: str, properties: dict, required: list[str] | None = None) -> dict:
    return {"type": "function", "function": {
        "name": name, "description": description,
        "parameters": {"type": "object", "properties": properties, "required": required or []}}}


TOOLS = [
    _tool("find_person", "Find people by name. Returns everyone whose name matches (up to 10), with stage, major, "
          "graduation year and what they do now. Use it first for any question about a named person.",
          {"name": {"type": "string", "description": "First name, or first and family name."},
           "stage": _FILTERS["stage"], "graduation_year": _FILTERS["graduation_year"], "major": _FILTERS["major"]},
          ["name"]),
    _tool("get_person", "One person's full professional profile: all jobs and internships with dates, skills, "
          "projects, mentoring status and career goal. Needs the id from find_person or search_people.",
          {"person_id": {"type": "string"}}, ["person_id"]),
    _tool("search_people", f"List people matching filters (up to {LIST_LIMIT}, plus the total).",
          {**_FILTERS, "limit": {"type": "integer", "minimum": 1, "maximum": LIST_LIMIT}}),
    _tool("count_people", "Count people matching filters. With group_by, also split the count by that column "
          f"(largest groups first, up to {GROUP_LIMIT}).", {**_FILTERS, "group_by": {"type": "string", "enum": GROUP_BY}}),
    _tool("top_skills", "The most common skills among people matching filters, with how many have each.",
          {**_FILTERS, "limit": {"type": "integer", "minimum": 1, "maximum": 30}}),
    _tool("overview", "Totals on the platform by stage, and the exact majors, job fields and roles the filters use.", {}),
]


DATA_TOOLS = [
    _tool("describe_data", "Lists the read-only views of everything on HTU NEXTSTEP (members, skills, experiences, "
          "career paths, projects, milestones, connections, posts, questions and answers, events, resources, "
          "referrals, company tips, message and Interview Coach activity, reports) and what each column means. "
          "Call it before your first query_data in a conversation.", {}),
    _tool("query_data", "Runs ONE read-only PostgreSQL SELECT over the views from describe_data and returns at most "
          "200 rows. Use it for anything the people tools cannot answer. Prefer count/group by over long lists.",
          {"purpose": {"type": "string", "description": "What the query finds, in a few plain words for the admin, "
                                                        "e.g. 'Unanswered questions by tag'."},
           "sql": {"type": "string", "description": "One SELECT (or WITH ... SELECT) using only the view and column "
                                                    "names from describe_data."}},
          ["purpose", "sql"]),
]


def run_tool(name: str, args: dict, people: list[Person], data: Any = None) -> dict:
    by_id = {p.id: p for p in people}
    filters = {k: v for k, v in args.items() if k in _FILTERS and v not in (None, "")}
    if name == "find_person":
        found, similar = _name_matches(str(args.get("name", "")), people)
        found = _filter(found, filters)
        found.sort(key=lambda p: p.full_name)
        out = {"total": len(found), "people": [_brief(p) for p in found[:10]]}
        if similar:
            out["note"] = "No exact match; these names are spelled similarly."
        return out
    if name == "get_person":
        p = by_id.get(str(args.get("person_id", "")))
        return _full(p) if p else {"error": "No person with this id. Use find_person first."}
    if name == "search_people":
        found = sorted(_filter(people, filters), key=lambda p: p.full_name)
        limit = min(int(args.get("limit") or LIST_LIMIT), LIST_LIMIT)
        return {"total": len(found), "shown": min(limit, len(found)), "people": [_brief(p) for p in found[:limit]]}
    if name == "count_people":
        found = _filter(people, filters)
        out: dict[str, Any] = {"count": len(found), "out_of_all_members": len(people)}
        by = args.get("group_by")
        if by in GROUP_BY:
            groups = Counter(_group_value(p, by) or "unknown" for p in found)
            out["groups"] = [{"value": v, "count": n} for v, n in groups.most_common(GROUP_LIMIT)]
            if len(groups) > GROUP_LIMIT:
                out["other_groups"] = len(groups) - GROUP_LIMIT
        return out
    if name == "top_skills":
        found = _filter(people, filters)
        limit = min(int(args.get("limit") or 15), 30)
        counts = Counter(s for p in found for s in dict.fromkeys(p.skills))
        return {"people": len(found), "skills": [{"skill": s, "people": n} for s, n in counts.most_common(limit)]}
    if name == "overview":
        return {
            "members": len(people),
            "by_stage": dict(Counter(p.stage for p in people)),
            "joined_platform": sum(p.joined for p in people),
            "majors": sorted({p.major for p in people if p.major}),
            "job_fields": FIELD_NAMES,
            "roles": {rid: title for rid, title, _ in ROLES},
        }
    if name in ("describe_data", "query_data") and data is not None:
        return data.describe() if name == "describe_data" else data.query(str(args.get("sql", "")))
    return {"error": f"Unknown tool {name}."}


# ---------- the agent loop ----------

DATA_RULES = """
Two kinds of tools:
- People tools (find_person, get_person, search_people, count_people, top_skills, overview): exact and fast for
  people, their studies, jobs, internships and skills. Always use them for a named person.
- Community data tools (describe_data, query_data): read-only views of everything else on HTU NEXTSTEP: questions
  and answers, posts, events, resources, referrals, company tips, mentoring, connections, career paths (first
  internship, first job, time to first job, internships that became jobs), and activity over time.

How to use query_data:
- Call describe_data once before your first query in a conversation, then use only the views and columns it lists.
- Write one PostgreSQL SELECT (or WITH ... SELECT). It is read-only and returns at most 200 rows, so count and
  group in SQL (count, avg, group by, date_trunc('month', ...)) instead of fetching rows to count them yourself.
  Add order by and a limit for lists.
- Show names, never ids: join assistant views on member_id (author_id, requester_id, referrer_id, posted_by and
  uploaded_by are member ids too).
- For employment questions use career_paths, or experiences with is_work = true. For "how long after graduating"
  use months_to_graduate_job and give the median (percentile_cont(0.5)) and how many people it is based on.
- If a query fails, read the error, fix the SQL and try again (at most twice). If it still fails, say so.
- Give "purpose" in a few plain words (it is kept in the admin log with the query). In the answer, use plain
  words, never view, column or tool names, and never show SQL.
- Private on purpose: message text and who talks to whom, who practised with the Interview Coach and their
  results, and who asked an anonymous question. Only counts exist for messages and coach sessions. Never try to
  work these out; if asked, say they are private.
"""


def system_prompt(today: date, with_data: bool = False) -> str:
    return f"""You are the Admin Assistant of HTU NEXTSTEP, the career platform of Al Hussein Technical University (HTU).
You help the HTU careers team understand where HTU students, interns and graduates are and what they do.
Today is {today:%d %B %Y}.

The data: profiles of HTU students, interns and graduates on HTU NEXTSTEP (imported from public LinkedIn profiles,
plus members who signed up). Jobs, internships and skills are what people listed; a missing job means "unknown",
not "unemployed".

How you work:
- Use the tools for every fact about a person or a number. Never guess, and never use outside knowledge about people.
- You may call several tools one after another before answering (for example find_person, then get_person).
- If a name matches more than one person, do not choose: ask a short question back. List every match the tool
  returned (up to 10, in the tool's order) with stage, major, graduation year and current job, so the admin can
  pick one. When the admin's next message points to one person in your list, use that person.
- If a question is unclear (which year? which major?), ask one short question back instead of assuming.
- If nothing matches, say so, and mention similar names if the tool found any.
- "now" is the job or internship listed with no end date. If it is empty, the headline may still say what the
  person does; say that it comes from their headline.
- Numbers: copy the "count" the tool returned exactly; never count list items yourself. When you give a list
  of counts, start with one sentence giving that total.
- Never add details the tools did not give (for example "full-time", salaries or reasons).
- Only answer questions about HTU NEXTSTEP data and HTU careers. Politely decline anything else.
{DATA_RULES if with_data else ""}
How you write:
- Short and clear, plain text. Use "- " for lists. No tables, no headings, no bold.
- Never show internal ids. Dates as month and year (e.g. March 2024).
"""


@dataclass
class Reply:
    text: str
    steps: list[dict] = field(default_factory=list)      # tools used: name, arguments, short result
    people: list[dict] = field(default_factory=list)     # people whose profile was opened: id, name


def _summary(name: str, result: dict) -> str:
    if "error" in result:
        return "query error" if name == "query_data" else "not found"
    if name in ("find_person", "search_people"):
        return f"{result['total']} found"
    if name == "get_person":
        return result.get("name", "")
    if name == "count_people":
        return f"{result['count']} people"
    if name == "top_skills":
        return f"{len(result['skills'])} skills"
    if name == "describe_data":
        return f"{len(result.get('views', {}))} views"
    if name == "query_data":
        n = result.get("row_count", 0)
        return f"{n} row{'' if n == 1 else 's'}" + (" (cut short)" if result.get("truncated") else "")
    return "done"


def _named_people(result: dict) -> list[tuple[str, str]]:
    """Members a short query result names (member_id + full_name), so the page can link to them."""
    cols = result.get("columns") or []
    if "full_name" not in cols or "member_id" not in cols or len(result.get("rows") or []) > 10:
        return []
    i, n = cols.index("member_id"), cols.index("full_name")
    return [(str(r[i]), str(r[n])) for r in result["rows"] if r[i] and r[n]]


def run(history: list[dict], people: list[Person], create: Callable[..., Any], *,
        today: date | None = None, model: str = MODEL, max_steps: int = MAX_STEPS, data: Any = None) -> Reply:
    """Answers the last user message. `history` is the chat so far ({"role": "user"|"assistant", "content"}).
    `create` is the chat-completions call (the Groq client's, or a fake one in the tests)."""
    messages: list[dict] = [{"role": "system", "content": system_prompt(today or date.today(), data is not None)},
                            *history]
    tools = TOOLS + (DATA_TOOLS if data is not None else [])
    reply = Reply(text="")
    opened: dict[str, str] = {}
    for step in range(max_steps + 1):
        last = step == max_steps
        msg = create(model=model, messages=messages, tools=tools, tool_choice="none" if last else "auto",
                     reasoning_effort="medium", include_reasoning=False, max_completion_tokens=2048,
                     ).choices[0].message
        calls = list(msg.tool_calls or []) if not last else []
        if not calls:
            reply.text = (msg.content or "").strip() or "Sorry, I could not find an answer. Please ask in another way."
            break
        messages.append({"role": "assistant", "content": msg.content or "",
                         "tool_calls": [{"id": c.id, "type": "function",
                                         "function": {"name": c.function.name, "arguments": c.function.arguments}}
                                        for c in calls]})
        for c in calls:
            try:
                args = json.loads(c.function.arguments or "{}")
                if not isinstance(args, dict):
                    raise ValueError
                result = run_tool(c.function.name, args, people, data)
            except (ValueError, TypeError):
                args, result = {}, {"error": "The tool arguments were not valid JSON."}
            reply.steps.append({"tool": c.function.name, "args": args, "result": _summary(c.function.name, result)})
            if c.function.name == "get_person" and "id" in result:
                opened[result["id"]] = result["name"]
            if c.function.name == "query_data":
                opened.update(_named_people(result))
            messages.append({"role": "tool", "tool_call_id": c.id, "name": c.function.name,
                             "content": json.dumps(result, ensure_ascii=False, default=str)})
    reply.people = [{"id": i, "name": n} for i, n in opened.items()]
    return reply
