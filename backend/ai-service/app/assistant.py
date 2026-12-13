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
MAX_STEPS = 12           # tool calls per question before the agent must answer
REASONING = "medium"     # GPT-OSS reasoning effort for the agent
LIST_LIMIT = 25          # most people a list returns
NAME_LIMIT = 15          # most people a name search lists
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
    """Lower case words without accents ("Al-Hussein" -> ["al", "hussein"]); Arabic words are kept as they are."""
    out = []
    for word in re.findall(r"\w+", (text or "").lower()):
        latin = unicodedata.normalize("NFKD", word).encode("ascii", "ignore").decode()
        out.extend(re.findall(r"\w+", latin) if re.search(r"[a-z]", latin) else [word])
    return out


# Names are written many ways: in Arabic (سيف), or in Latin letters (Saif, Seif, Sayf, Sief). A name's "sound" keeps
# its consonants, mapped the same way for both scripts, and how it ends (vowel, consonant, or h-like), so
# سيف = Saif = Seif = Sayf, محمد = Mohammad = Muhammed, عبدالله = Abdullah = Abdalla, حمادة = Hamadah = Hamada,
# but Saif is not Safa (صفا).
_ARABIC = {"ب": "b", "ت": "t", "ث": "t", "ج": "j", "ح": "h", "خ": "k", "د": "d", "ذ": "d", "ر": "r", "ز": "z",
           "س": "s", "ش": "s", "ص": "s", "ض": "d", "ط": "t", "ظ": "d", "غ": "j", "ف": "f", "ق": "k", "ك": "k",
           "ل": "l", "م": "m", "ن": "n", "ه": "h", "ة": "h"}     # vowels, hamza and ع are left out, like in Latin spellings
_LATIN = (("kh", "k"), ("gh", "j"), ("sh", "s"), ("th", "t"), ("dh", "d"), ("ph", "f"), ("ck", "k"), ("q", "k"),
          ("c", "k"), ("g", "j"), ("x", "ks"))


def _sound(word: str) -> tuple[str, str]:
    """(consonants, ending) where ending is "v" (vowel), "h" (h-like: could be either) or "c" (consonant)."""
    w = word.lower()
    if any("\u0600" <= ch <= "\u06ff" for ch in w):
        end = "v" if w[-1] in "اىيو" else "h" if w[-1] in "ةهح" else "c"
        first = {"ي": "y", "و": "w"}.get(w[0], "")        # a first ي / و is a letter (يوسف, وائل), later a vowel
        w = first + "".join(_ARABIC.get(ch, "") for ch in w[bool(first):])
    else:
        end = "v" if w[-1] in "aeiouy" else "h" if w[-1] == "h" else "c"
        for a, b in _LATIN:
            w = w.replace(a, b)
        w = w[0] + re.sub(r"[aeiouyw'\d_]", "", w[1:]) if w[0] in "yw" else re.sub(r"[aeiouyw'\d_]", "", w)
    return re.sub(r"(.)\1+", r"\1", w), end


def _sounds_alike(q: str, n: str) -> bool:
    (cq, eq), (cn, en) = _sound(q), _sound(n)
    if not cq:
        return False
    if len(cq) >= 3 and cn.startswith(cq) and len(cn) > len(cq) + 1:      # "Abdel" ~ "Abdelrahman"
        return True
    same = cq == cn or cq + "h" == cn or cq == cn + "h"                    # a final h may be written or not
    return same and (eq == en or "h" in (eq, en))


def _word_match(q: str, n: str) -> str | None:
    """'exact' when the name word starts with the query word, 'similar' when they only sound alike."""
    if n.startswith(q):
        return "exact"
    return "similar" if _sounds_alike(q, n) else None


def _name_matches(query: str, people: list[Person]) -> tuple[list[tuple[Person, str]], bool]:
    """People whose name has every word of the query, as written or in another spelling (Arabic included).
    Returns (person, "exact" | "similar spelling") pairs, exact ones first. If none, close spellings (typos)."""
    words = _fold(query)
    if not words:
        return [], False
    found = []
    for p in people:
        names = _fold(p.full_name)
        kinds = [next((k for k in (_word_match(w, n) for n in names) if k == "exact"), None)
                 or next((k for k in (_word_match(w, n) for n in names) if k), None) for w in words]
        if all(kinds):
            starts = all(_word_match(w, n) for n, w in zip(names, words))
            found.append((p, "exact" if all(k == "exact" for k in kinds) else "similar spelling", starts))
    if found:
        # Exact spellings first; then people whose name starts with the query ("Saif Damra" before "Omar Saifan").
        found.sort(key=lambda t: (t[1] != "exact", not t[2], t[0].full_name))
        return [(p, k) for p, k, _ in found], False
    close = []
    for p in people:
        names = _fold(p.full_name)
        if all(any(difflib.SequenceMatcher(None, w, n).ratio() >= 0.8 for n in names) for w in words):
            close.append((p, "similar spelling"))
    return close, True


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


def _nullable(prop: dict) -> dict:
    """An optional field the model may also send as null."""
    out = {**prop, "type": [prop["type"], "null"]}
    if "enum" in prop:
        out["enum"] = [*prop["enum"], None]
    return out


def _tool(name: str, description: str, properties: dict, required: list[str] | None = None) -> dict:
    required = required or []
    props = {k: v if k in required else _nullable(v) for k, v in properties.items()}
    return {"type": "function", "function": {
        "name": name, "description": description,
        "parameters": {"type": "object", "properties": props, "required": required}}}


TOOLS = [
    _tool("find_person", "Find people by name. Returns everyone whose name matches (up to 15, plus the total), with "
          "stage, major, graduation year and what they do now. It understands Arabic names and other spellings "
          "(Saif, Seif, Sayf, سيف). Use it first for any question about a named person.",
          {"name": {"type": "string", "description": "The name exactly as the admin wrote it (any language). Never "
                                                     "add or guess words the admin did not write."},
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
        matches, typos = _name_matches(str(args.get("name", "")), people)
        keep = {p.id for p in _filter([p for p, _ in matches], filters)}
        matches = [(p, k) for p, k in matches if p.id in keep]
        out = {"total": len(matches), "shown": min(len(matches), NAME_LIMIT),
               "people": [{**_brief(p), "match": k} for p, k in matches[:NAME_LIMIT]]}
        if typos:
            out["note"] = "No exact match; these names are spelled similarly."
        elif any(k != "exact" for _, k in matches):
            out["note"] = "Some names are a different spelling of the same name (e.g. Saif / Seif). Include them."
        if len(matches) > NAME_LIMIT:
            out["note_more"] = f"Only the first {NAME_LIMIT} are listed; add a family name, stage, major or year."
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
            out["different_values"] = len([v for v in groups if v != "unknown"])   # "how many majors": not "unknown"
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
- query_data: one read-only SQL query over the community data listed at the end (questions and answers, posts,
  events, resources, referrals, company tips, mentoring, connections, career paths, activity over time). Use it
  for anything the people tools cannot answer, and to double-check or widen a people search.

How to use query_data:
- Use only the views and columns listed under "Community data". One PostgreSQL SELECT (or WITH ... SELECT). It is
  read-only and returns at most 200 rows, so count and group in SQL (count, avg, group by,
  date_trunc('month', ...)) instead of fetching rows to count them yourself. Add order by and a limit for lists.
- Read the column notes. Where a ready-made column answers the question (a yes/no flag like
  first_job_at_internship_company, or months_to_graduate_job), use it instead of rebuilding it yourself: it
  already handles the edge cases.
- Match text loosely: ILIKE '%zain%' for companies, majors and titles, and try other spellings for names
  (full_name ILIKE '%saif%' OR full_name ILIKE '%seif%').
- Show names, never ids: join on member_id (author_id, requester_id, referrer_id, posted_by and uploaded_by are
  member ids too).
- For employment questions use career_paths, or experiences with is_work = true. For "how long after graduating"
  use months_to_graduate_job and give the median (percentile_cont(0.5)) and how many people it is based on.
- If a query fails, read the error, fix the SQL and try again (at most twice). If it still fails, say so.
- Give "purpose" in a few plain words (it is kept in the admin log with the query).
- Private on purpose: message text and who talks to whom, who practised with the Interview Coach and their
  results, and who asked an anonymous question. Only counts exist for messages and coach sessions. Never try to
  work these out; if asked, say they are private.
"""


def _schema_text(described: dict) -> str:
    lines = ["Community data (read-only views for query_data):"]
    for name, v in described.get("views", {}).items():
        lines.append(f"- {name}: {v['about']}\n    columns: {v['columns']}")
    return "\n".join(lines)


def system_prompt(today: date, with_data: bool = False, schema: str = "") -> str:
    return f"""You are the Admin Assistant of HTU NEXTSTEP, the career platform of Al Hussein Technical University (HTU).
You help the HTU careers team understand the HTU community: where students, interns and graduates are, what they
do, and what happens on the platform. Today is {today:%d %B %Y}.

The data: profiles of HTU students, interns and graduates on HTU NEXTSTEP (imported from public LinkedIn profiles,
plus members who signed up). Jobs, internships and skills are what people listed; a missing job means "unknown",
not "unemployed".

How you work (plan, act, check):
- First work out what the admin wants and which facts you need. Split a question with several parts into steps and
  get each fact with a tool; lookups that do not depend on each other can go in the same turn.
- Use the tools for every fact about a person or a number. Never guess, and never use outside knowledge about people.
- Check before you answer: does the result fit the question, and do the numbers add up? Rows that are clearly
  the same thing spelled differently (Al-Hussein / Al-Hussain Technical University) are one: merge them and add
  their counts. If a search finds nothing,
  or less than you would expect (one person for a common first name, an empty list), widen it first: another
  spelling, fewer filters, a looser match, or the other kind of tool. Only then say "none" or "only one".
- When the admin doubts or follows up ("only him?", "anyone else?", "are you sure?"), do not repeat the same
  lookup: search wider or another way, and say plainly whether the answer changed.
- Your earlier answers in this chat may end with [Notes: ...] about how you found them (the admin does not see
  these). Use them to continue with the same people, filters and queries.
- If a question is truly unclear, ask one short question back. If a sensible reading exists, use it and state the
  assumption in a few words.

Names:
- Give find_person the name exactly as the admin wrote it, in any language. Never add a family name or any word
  the admin did not write. find_person understands Arabic and other spellings (سيف = Saif = Seif = Sayf); people
  it marks "similar spelling" are real matches too.
- If a name matches more than one person, do not choose: list every match (stage, major, graduation year, current
  job) and ask which one. When the admin's next message points to one person in your list, use that person.
- Write people's and companies' names exactly as they are in the data (never translate or transliterate them),
  even when you answer in Arabic.

Facts:
- "now" is the job or internship listed with no end date. If it is empty, the headline may still say what the
  person does; say that it comes from their headline.
- Numbers: copy the counts the tools return exactly; never count list items yourself. When you give a list of
  counts, start with the total.
- When the admin asks "who" (or "which people"), list the names in this answer with a short detail each, never
  only a number or an offer to list them. For long lists give the total and the first 25.
- Never add details the tools did not give (for example "full-time", salaries or reasons).
- You can only read data: you cannot change, send or delete anything. Only answer about HTU NEXTSTEP and HTU
  careers; politely decline anything else.
{DATA_RULES if with_data else ""}
How you write:
- Answer in the language the admin wrote in (Arabic or English).
- Lead with the direct answer, then the key details. Short and clear, plain text, "- " for lists. No tables, no
  headings, no bold.
- Never show internal ids, SQL, or tool, view, column or field names (not even "now" or "headline": say "no
  current job is listed"). Dates as month and year (e.g. March 2024).
- When it helps, end with one short offer of a related thing you can look up.
{schema}"""


@dataclass
class Reply:
    text: str
    steps: list[dict] = field(default_factory=list)      # tools used: name, arguments, short result
    people: list[dict] = field(default_factory=list)     # people whose profile was opened or listed: id, name
    notes: str = ""                                       # how the answer was found, for the next turns (hidden)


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


def _note(step: dict, result: dict) -> str:
    """One line on how a tool was used, kept with the answer so later questions can build on it."""
    args = step["args"]
    if step["tool"] == "query_data":
        line = f"query_data({args.get('purpose', '')}): {' '.join(str(args.get('sql', '')).split())}"
    else:
        line = f"{step['tool']}({', '.join(f'{k}={v}' for k, v in args.items() if v not in (None, ''))})"
    line += f" -> {step['result']}"
    found = result.get("people")
    if isinstance(found, list) and found and isinstance(found[0], dict) and "id" in found[0]:      # who, so get_person can be called directly
        line += " [" + ", ".join(f"{p.get('name')}={p['id']}" for p in found[:NAME_LIMIT]) + "]"
    return line


def _named_people(result: dict) -> list[tuple[str, str]]:
    """Members a short query result names (member_id + full_name), so the page can link to them."""
    cols = result.get("columns") or []
    if "full_name" not in cols or "member_id" not in cols or len(result.get("rows") or []) > 10:
        return []
    i, n = cols.index("member_id"), cols.index("full_name")
    return [(str(r[i]), str(r[n])) for r in result["rows"] if r[i] and r[n]]


def _history(history: list[dict]) -> list[dict]:
    """The chat for the model: earlier answers carry their hidden notes."""
    out = []
    for t in history:
        content = t["content"]
        if t["role"] == "assistant" and t.get("notes"):
            content += f"\n\n[Notes: {t['notes']}]"
        out.append({"role": t["role"], "content": content})
    return out


def _ask(create: Callable[..., Any], **kw: Any) -> Any:
    """One model call. If the provider rejects a malformed tool call, tell the model and try once more."""
    try:
        return create(**kw)
    except Exception as e:  # noqa: BLE001 - provider errors have no common type
        text = str(e)
        if "tool call validation failed" not in text.lower() and "failed to call a function" not in text.lower():
            raise
        retry = {**kw, "messages": [*kw["messages"], {"role": "system", "content":
                 "Your last tool call was rejected: " + text[:300] + " Call the tool again with valid arguments "
                 "(leave out optional fields you do not need)."}]}
        return create(**retry)


# Internal names must never reach the admin: snake_case names (columns, views, tools), "x = true" conditions,
# and SQL. The instructions already say so; this check makes sure of it.
_INTERNAL = re.compile(r"`[^`\n]{1,80}`|\b[a-z]+(?:_[a-z0-9]+)+\b|\b\w+\s*(?:=|!=|<>)\s*(?:true|false|null)\b"
                       r"|\bselect\b[^\n]{0,300}?\bfrom\b", re.I)


def _internal_names(text: str) -> list[str]:
    return list(dict.fromkeys(m.group(0) for m in _INTERNAL.finditer(text)))


def _plain(text: str) -> str:
    """Last resort: drop brackets that hold internal names, then turn any left into plain words."""
    text = re.sub(r"\s*[(\[][^()\[\]\n]*?(?:`|\b[a-z]+_[a-z0-9_]+\b|\s*=\s*(?:true|false|null)\b)[^()\[\]\n]*?[)\]]",
                  "", text, flags=re.I)
    text = re.sub(r"\b(\w+)\s*(?:=|!=|<>)\s*(?:true|false|null)\b", r"\1", text, flags=re.I)
    text = re.sub(r"\b[a-z]+(?:_[a-z0-9]+)+\b", lambda m: m.group(0).replace("_", " "), text, flags=re.I)
    return text.replace("`", "")


def _language(text: str) -> str:
    """Arabic when at least half the words are Arabic (names are often in Latin letters: "شو مهارات Saif Hamadah")."""
    arabic = len(re.findall(r"[\u0600-\u06ff]+", text))
    return "Arabic" if arabic and arabic >= len(re.findall(r"[A-Za-z]+", text)) else "English"


def run(history: list[dict], people: list[Person], create: Callable[..., Any], *,
        today: date | None = None, model: str = MODEL, max_steps: int = MAX_STEPS, data: Any = None,
        effort: str = REASONING) -> Reply:
    """Answers the last user message. `history` is the chat so far ({"role", "content"}, and "notes" on earlier
    answers). `create` is the chat-completions call (the Groq client's, or a fake one in the tests)."""
    tools, schema = list(TOOLS), ""
    if data is not None:
        described = data.describe()
        if "views" in described:          # the data map goes in the instructions: no lookup step needed
            schema = _schema_text(described)
            tools += [t for t in DATA_TOOLS if t["function"]["name"] == "query_data"]
        else:
            tools += DATA_TOOLS
    messages: list[dict] = [{"role": "system", "content": system_prompt(today or date.today(), data is not None, schema)},
                            *_history(history)]
    lang = _language(history[-1]["content"]) if history else "English"
    messages.append({"role": "system", "content": f"The admin's latest message is in {lang}: write your answer in "
                                                  f"{lang} (names of people and companies stay as in the data)."})
    reply = Reply(text="")
    opened: dict[str, str] = {}
    notes: list[str] = []
    for step in range(max_steps + 1):
        last = step == max_steps
        msg = _ask(create, model=model, messages=messages, tools=tools, tool_choice="none" if last else "auto",
                   reasoning_effort=effort, include_reasoning=False, max_completion_tokens=4096,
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
            notes.append(_note(reply.steps[-1], result))
            if c.function.name == "get_person" and "id" in result:
                opened[result["id"]] = result["name"]
            if c.function.name == "query_data":
                opened.update(_named_people(result))
            messages.append({"role": "tool", "tool_call_id": c.id, "name": c.function.name,
                             "content": json.dumps(result, ensure_ascii=False, default=str)})
    leaks = _internal_names(reply.text)
    if leaks:
        # One rewrite by the model (it keeps the meaning and the language); if names are still there, plain words.
        notes.append("answer rewritten without internal names")
        try:
            msg = _ask(create, model=model, tools=tools, tool_choice="none", reasoning_effort="low",
                       include_reasoning=False, max_completion_tokens=4096, messages=[
                           *messages, {"role": "assistant", "content": reply.text},
                           {"role": "system", "content": "Rewrite your last answer for the admin with the same facts, "
                            f"in {lang}, but without internal names ({', '.join(leaks[:8])}): say what they mean in "
                            "plain words. No SQL, no code, no field names. Reply with the new answer only."}],
                       ).choices[0].message
            if (msg.content or "").strip():
                reply.text = msg.content.strip()
        except Exception:  # noqa: BLE001 - the plain-words step below still cleans the answer
            pass
        if _internal_names(reply.text):
            reply.text = _plain(reply.text)
    reply.people = [{"id": i, "name": n} for i, n in opened.items()]
    reply.notes = "; ".join(notes)[:3500]
    return reply
