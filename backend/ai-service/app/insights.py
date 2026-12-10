"""Career insights: what HTU people go on to do, worked out from the profiles (no database here, so it is easy to test).

Questions answered (for members and the admin):
  1. Job fields by major: where people from each major work now (Data & AI, Software, Cyber security...)
     and the companies that hire them (and the ones that take their interns).
  2. Time to first job: months from graduation to the first full-time job.
  3. Top skills per job field: the skills most common in each field, and their "lift" (how many times more
     common the skill is in that field than across everyone). Skills with a lift below 1.2 are left out.
  4. Internship to job: how many people who finished an internship later got a job, and how many at the same company.
  5. Path to your goal: for 13 target roles, the skills most common among HTU people who work(ed) in that role.
     The website compares them with a student's own skills (the skill gap).
For the admin only: outcomes by graduation year and a data quality summary.

Privacy rules (checked by the tests):
  * Every number shown is about a group of at least MIN_GROUP (5) people. Smaller groups are merged into
    "Other" or left out, so no single person can be picked out.
  * Company names are listed without counts (any member can already search people by company).
  * Restricted profiles only add their basics (stage, major, graduation year), never their jobs or skills.
  * Inactive profiles and admin accounts are left out.
"""
from __future__ import annotations

import re
from collections import Counter, defaultdict
from dataclasses import dataclass, replace
from datetime import date
from statistics import median

from .matching import Experience, Person, public_view

MIN_GROUP = 5            # smallest group any number is shown for
MIN_SKILL = 3            # people needed before a skill is listed in a field
MIN_LIFT = 1.2           # a skill must be at least 1.2x more common in the field than overall to be listed
GRADUATION_MONTH = 7     # HTU graduations are in the summer: a graduation year counts from 1 July
STUDY_JOB_MONTHS = 6     # a job that started more than 6 months before graduation is a job while studying
WORK = ("job", "internship", "apprenticeship")
TRAINING = ("internship", "apprenticeship")
OTHER = "Other fields"
ALL = "All majors"

# Job fields, checked in this order: the first match wins ("Data Engineer" is Data & AI, not Software).
FIELDS: list[tuple[str, re.Pattern[str]]] = [(name, re.compile(rf"\b(?:{words})\b")) for name, words in [
    ("Founders & startups", r"founder|co-?founder|co founder|ceo|cto|chief \w+ officer|entrepreneur"),
    ("Teaching & research", r"teaching|teacher|lecturer|instructor|tutor|professor|demonstrator"),
    ("Cyber security", r"security|cyber|cybersecurity|soc|penetration|pentest\w*|grc|forensics?|threat"),
    ("Data & AI", r"data|database|machine learning|ml|ai|artificial intelligence|deep learning|analytics|bi|business intelligence|"
                  r"nlp|computer vision|scientist|mlops|llm|generative|prompt"),
    ("Software", r"software|developer|programmer|frontend|front[- ]end|backend|back[- ]end|full[- ]?stack|web|mobile|"
                 r"android|ios|flutter|react|devops|qa|quality assurance|tester|testing|game|"
                 r"\.net|java|python|node(?:\.js)?|php|sre"),
    ("IT, networks & cloud", r"network\w*|it|information technology|cloud|infrastructure|system administrator|sysadmin|systems?|support|"
                             r"help ?desk|technician|ict"),
    ("Engineering & energy", r"engineer\w*|mep|bim|architect|energy|electrical|mechanical|industrial|renewable|solar|power|maintenance|"
                             r"production|manufacturing|process|civil|hvac|automation|plc|scada|mechatronics|robotics"),
    ("Teaching & research", r"research|researcher"),   # after the tech fields: an "AI researcher" is Data & AI
    ("Business & management", r"business|marketing|sales|manager|management|product|operations?|hr|human resources|"
                              r"recruit\w*|account\w*|finance|financial|consultant|consulting|coordinator|"
                              r"officer|administrator|admin|specialist|executive|customer|account manager"),
    ("Design & media", r"design\w*|ux|ui|graphic|content|media|creative|video|photograph\w*|animator|3d"),
]]


def job_field(title: str) -> str:
    t = (title or "").lower()
    for name, pattern in FIELDS:
        if pattern.search(t):
            return name
    return OTHER


# ---------- cleaning helpers ----------

_HTU = re.compile(r"hus+[ae]i?n\s+(?:bin\s+abdullah\s+)?technical\s+university|^htu$|^htu\b")
_COMPANY_NOISE = {"jordan", "ltd", "llc", "inc", "co", "company", "group", "plc", "the", "limited", "corp", "corporation"}
# Student clubs, teams and societies people list as "jobs" on LinkedIn: real experience, but not an employer.
_STUDENT_ACTIVITY = re.compile(
    r"\b(?:clubs?|society|chapter|racing|students?|aiesec|ieee|acm|enactus|model united nations|mun|scouts?|"
    r"student council|hackathons?|gdg|on campus|space apps|challenge|competitions?|olympiads?)\b")


def is_student_activity(company: str | None) -> bool:
    return bool(company and _STUDENT_ACTIVITY.search(company.lower()))


def company_key(name: str | None) -> str | None:
    """One key per company, so "Zain Jordan" and "Zain" (or "HTU" and "Al Hussein Technical University") are counted together."""
    if not name or not name.strip():
        return None
    low = name.lower().strip()
    if _HTU.search(low):
        return "htu"
    low = low.split("|")[0].split(" - ")[0]          # "RIFAD | رفاد" -> "rifad"
    words = [w for w in re.findall(r"[a-z0-9&]+", low) if w not in _COMPANY_NOISE]
    return " ".join(words) or low


def _first_of_month(d: date) -> date:
    return date(d.year, d.month, 1)


def _months_between(a: date, b: date) -> int:
    return (b.year - a.year) * 12 + (b.month - a.month)


def graduation_date(p: Person) -> date | None:
    return date(p.graduation_year, GRADUATION_MONTH, 1) if p.graduation_year else None


def work(p: Person) -> list[Experience]:
    return [e for e in p.experiences if e.type in WORK]


def main_role(p: Person) -> Experience | None:
    """The job or internship someone has now; if none, the one they had last."""
    ws = work(p)
    if not ws:
        return None
    current = [e for e in ws if e.end is None]
    pool = current or ws
    return max(pool, key=lambda e: (e.type == "job", e.start or date.min))


def _share(k: int, n: int) -> float:
    return round(k / n, 3) if n else 0.0


@dataclass
class _Names:
    """Keeps the most common spelling of each company or skill for display."""
    seen: dict[str, Counter]

    def __init__(self) -> None:
        self.seen = defaultdict(Counter)

    def add(self, key: str, name: str) -> None:
        self.seen[key][name.strip()] += 1

    def __getitem__(self, key: str) -> str:
        if key == "htu":
            return "Al Hussein Technical University (HTU)"
        return self.seen[key].most_common(1)[0][0]


# ---------- the four insights ----------

def _last_internship(p: Person) -> Experience | None:
    ts = [e for e in p.experiences if e.type in TRAINING]
    return max(ts, key=lambda e: e.start or date.min) if ts else None


def _fields(people: list[Person], internships: bool = False) -> dict:
    """Which job fields people work in now (or last), counting each person once.
    With internships=True: the field of each person's latest internship instead."""
    roles = [r for r in ((_last_internship if internships else main_role)(p) for p in people) if r]
    counts = Counter(job_field(r.title) for r in roles)
    shown = [(f, n) for f, n in counts.most_common() if f != OTHER and n >= MIN_GROUP]
    other = len(roles) - sum(n for _, n in shown)
    rows = [{"field": f, "n": n, "share": _share(n, len(roles))} for f, n in shown]
    if other >= MIN_GROUP:
        rows.append({"field": OTHER, "n": other, "share": _share(other, len(roles))})
    return {"n": len(roles), "rows": rows} if len(roles) >= MIN_GROUP else {"n": len(roles), "rows": []}


def _companies(people: list[Person], names: _Names) -> dict[str, list[str]]:
    """Companies where these people had a job, and where they did an internship. Names only, no counts:
    the most common first (then A-Z), so the companies that hire HTU people most come at the top."""
    out = {}
    for kind, types in (("jobs", ("job",)), ("internships", TRAINING)):
        per_company: Counter = Counter()
        for p in people:
            per_company.update({company_key(e.company) for e in p.experiences if e.type in types} - {None})
        ranked = sorted(per_company.items(), key=lambda kv: (-kv[1], names[kv[0]].lower()))
        out[kind] = [names[k] for k, _ in ranked]
    return out


def _time_to_job(graduates: list[Person], today: date) -> dict | None:
    """Months from graduation to the first full-time job, for graduates who list one."""
    months: list[int] = []
    finished = 0
    for p in graduates:
        grad = graduation_date(p)
        if not grad or grad > today:
            continue
        finished += 1
        jobs = [e.start for e in p.experiences
                if e.type == "job" and e.start and _months_between(_first_of_month(e.start), grad) <= STUDY_JOB_MONTHS]
        if jobs:
            months.append(max(0, _months_between(grad, _first_of_month(min(jobs)))))
    if len(months) < MIN_GROUP:
        return None
    return {
        "graduates": finished,                         # graduates whose graduation date has passed
        "n": len(months),                              # of them, how many list a job after graduation
        "median_months": median(months),
        "by_graduation": _share(sum(m == 0 for m in months), len(months)),
        "within_6": _share(sum(m <= 6 for m in months), len(months)),
        "within_12": _share(sum(m <= 12 for m in months), len(months)),
    }


def _skills_by_field(people: list[Person], names: _Names) -> list[dict]:
    """Top skills in each job field (people with listed skills only), with their share and lift."""
    with_skills = [p for p in people if p.skills]
    if len(with_skills) < MIN_GROUP:
        return []
    keys_of = {p.id: {s.lower().strip() for s in p.skills if s.strip()} for p in with_skills}
    overall = Counter(k for ks in keys_of.values() for k in ks)
    by_field: dict[str, list[Person]] = defaultdict(list)
    for p in with_skills:
        r = main_role(p)
        if r:
            by_field[job_field(r.title)].append(p)
    out = []
    for field, group in sorted(by_field.items(), key=lambda kv: -len(kv[1])):
        if field == OTHER or len(group) < MIN_GROUP:
            continue
        here = Counter(k for p in group for k in keys_of[p.id])
        lift = {k: (c / len(group)) / (overall[k] / len(with_skills)) for k, c in here.items()}
        # most common first, but only skills that stand out in this field: "Teamwork" is everywhere, so it says nothing
        top = [(k, c) for k, c in sorted(here.items(), key=lambda kc: (-kc[1], kc[0])) if c >= MIN_SKILL and lift[k] >= MIN_LIFT][:8]
        if not top:
            continue
        out.append({
            "field": field,
            "n": len(group),
            "skills": [{"skill": names["skill:" + k], "share": _share(c, len(group)), "lift": round(lift[k], 2)} for k, c in top],
        })
    return out


# ---------- Path to your goal: the skills of HTU people in each target role ----------

# Target roles a student can pick. Exact job titles are too rare (almost none have 5 HTU people), so similar
# titles are grouped. The patterns are also used by the website (JavaScript), so they use plain regex only.
ROLES: list[tuple[str, str, str]] = [
    ("data-scientist", "Data Scientist / AI Engineer",
     r"data scien|machine learning|\bml\b|\bai\b|artificial intelligence|deep learning|computer vision|\bnlp\b|\bllm"),
    ("data-analyst", "Data Analyst / BI", r"data analy|\bbi\b|business intelligence|analytics|reporting analyst"),
    ("data-engineer", "Data Engineer", r"data engineer|\betl\b|big data|database"),
    ("software-engineer", "Software Engineer / Developer",
     r"software|developer|full ?stack|front ?end|back ?end|\bweb\b|mobile|programmer|\.net\b|\bjava\b"),
    ("cybersecurity", "Cybersecurity Specialist", r"secur|cyber|\bsoc\b|penetration|pentest|\bgrc\b|forensic"),
    ("network-it-cloud", "Network / IT / Cloud Engineer",
     r"network|\bit\b|information technology|infrastructure|cloud|system admin|technical support|help ?desk|devops"),
    ("energy-engineer", "Energy / Renewable Engineer", r"energy|renewable|solar|\bpower\b|electrical"),
    ("industrial-engineer", "Industrial / Mechanical Engineer",
     r"industrial|mechanical|production|manufacturing|maintenance|quality|process engineer|mechatronic"),
    ("project-manager", "Project / Product Manager", r"project manag|product manag|product owner|program manag|scrum|\bpmo\b"),
    ("business", "Business / Marketing / Sales", r"business develop|marketing|sales|account manag|customer success"),
    ("founder", "Founder / Entrepreneur", r"founder|\bceo\b|entrepreneur"),
    ("teaching-research", "Teaching / Research", r"teaching|lecturer|instructor|research"),
    ("designer", "UI/UX / Designer", r"\bux\b|\bui\b|graphic|product design|visual design|designer"),
]
_ROLE_RE = {rid: re.compile(pat, re.I) for rid, _, pat in ROLES}

# Skills everyone lists; they say nothing about one role, so the skill gap leaves them out.
SOFT_SKILLS = {
    "teamwork", "team work", "communication", "communication skills", "problem solving", "leadership",
    "time management", "critical thinking", "adaptability", "public speaking", "presentation skills", "presentations",
    "english", "arabic", "microsoft office", "ms office", "collaboration", "management", "organization skills",
    "creativity", "teamwork & collaboration", "interpersonal skills", "team leadership", "self-motivation",
}
ROLE_SKILL_SHARE = 0.4    # a skill that 40%+ of the role list is kept even if it is common everywhere (e.g. Python)


def role_of(title: str) -> list[str]:
    """Every target role a job title belongs to ("Data Scientist and AI Engineer" -> data-scientist)."""
    return [rid for rid, rx in _ROLE_RE.items() if rx.search(title or "")]


def _roles(people: list[Person], names: _Names) -> list[dict]:
    """For each target role: how many HTU people had a job or internship in it, and their most common skills."""
    with_skills = [p for p in people if p.skills]
    keys_of = {p.id: {s.lower().strip() for s in p.skills if s.strip()} for p in with_skills}
    overall = Counter(k for ks in keys_of.values() for k in ks)
    members: dict[str, list[Person]] = defaultdict(list)
    for p in people:
        for rid in {r for e in work(p) for r in role_of(e.title)}:
            members[rid].append(p)
    out = []
    for rid, name, pattern in ROLES:
        group = [p for p in members[rid] if p.skills]
        role = {"id": rid, "name": name, "pattern": pattern, "n": None, "skills": []}
        if len(group) >= MIN_GROUP:
            here = Counter(k for p in group for k in keys_of[p.id])
            lift = {k: (c / len(group)) / (overall[k] / len(with_skills)) for k, c in here.items()}
            top = [(k, c) for k, c in sorted(here.items(), key=lambda kc: (-kc[1], kc[0]))
                   if c >= MIN_SKILL and k not in SOFT_SKILLS and (lift[k] >= MIN_LIFT or c / len(group) >= ROLE_SKILL_SHARE)][:12]
            role["n"] = len(group)
            role["skills"] = [{"skill": names["skill:" + k], "share": _share(c, len(group)), "lift": round(lift[k], 2)}
                              for k, c in top]
        out.append(role)
    return out


def _internship_to_job(people: list[Person]) -> dict | None:
    """Of the people who finished an internship, how many later started a job, and how many at the same company."""
    finished = got_job = same_company = 0
    for p in people:
        trainings = [e for e in p.experiences if e.type in TRAINING and e.end and e.start]
        if not trainings:
            continue
        finished += 1
        first = min(e.start for e in trainings)
        jobs = [e for e in p.experiences if e.type == "job" and e.start and e.start >= first]
        if jobs:
            got_job += 1
            where = {(company_key(e.company), e.start) for e in trainings}
            if any(company_key(j.company) and any(company_key(j.company) == k and j.start >= s for k, s in where) for j in jobs):
                same_company += 1
    if finished < MIN_GROUP:
        return None
    result = {"interns": finished, "got_job": _share(got_job, finished)}
    # the same-company share is shown only if it rests on enough people
    result["same_company"] = _share(same_company, finished) if same_company >= MIN_GROUP else None
    return result


# ---------- admin only ----------

def _outcomes_by_year(graduates: list[Person], today: date) -> list[dict]:
    """For each graduation year: how many have a job now, had one before, had only internships, or list nothing."""
    by_year: dict[int, list[Person]] = defaultdict(list)
    for p in graduates:
        if p.graduation_year and graduation_date(p) <= today:
            by_year[p.graduation_year].append(p)

    def row(label: str, group: list[Person]) -> dict:
        c = Counter()
        for p in group:
            jobs = [e for e in p.experiences if e.type == "job"]
            if any(e.end is None for e in jobs):
                c["current_job"] += 1
            elif jobs:
                c["past_job"] += 1
            elif any(e.type in TRAINING for e in p.experiences):
                c["internship_only"] += 1
            else:
                c["none_listed"] += 1
        return {"year": label, "n": len(group), **{k: c[k] for k in ("current_job", "past_job", "internship_only", "none_listed")}}

    rows, small = [], []
    for year in sorted(by_year):
        if len(by_year[year]) >= MIN_GROUP:
            rows.append(row(str(year), by_year[year]))
        else:
            small += by_year[year]                     # too few to show alone: merged below
    if len(small) >= MIN_GROUP:
        rows.append(row("Other years", small))
    return rows


def _quality(everyone: list[Person], used: list[Person]) -> dict:
    exps = [e for p in used for e in work(p)]
    return {
        "student_activities": sum(is_student_activity(e.company) for p in everyone if not p.restricted
                                  for e in work(p)),
        "profiles": len(everyone),
        "graduates": sum(p.stage == "graduate" for p in everyone),
        "with_major": sum(bool(p.major) for p in everyone),
        "with_graduation_year": sum(bool(p.graduation_year) for p in everyone),
        "with_skills": sum(bool(p.skills) for p in used),
        "with_work": sum(bool(work(p)) for p in used),
        "restricted": sum(p.restricted for p in everyone),
        "joined": sum(p.joined for p in everyone),
        "work_entries": len(exps),
        "work_with_start": sum(bool(e.start) for e in exps),
        "titles_with_field": sum(job_field(e.title) != OTHER for e in exps),
    }


# ---------- putting it together ----------

def _block(people: list[Person], today: date, names: _Names) -> dict:
    graduates = [p for p in people if p.stage == "graduate"]
    return {
        "people": len(people),
        "graduates": len(graduates),
        "fields": _fields(graduates),
        "intern_fields": _fields(people, internships=True),   # students, interns and graduates alike
        "companies": _companies(people, names),
        "time_to_job": _time_to_job(graduates, today),
        "internship_to_job": _internship_to_job(people),
    }


def build(everyone: list[Person], today: date | None = None) -> tuple[dict, dict]:
    """Returns (members_view, admin_view). The admin view is the members view plus two admin-only sections."""
    today = today or date.today()
    # restricted profiles keep only their basics; student clubs and teams are not counted as jobs or employers
    used = [replace(v, experiences=[e for e in v.experiences if not is_student_activity(e.company)])
            for v in (public_view(p) for p in everyone)]
    names = _Names()
    for p in used:
        for e in work(p):
            k = company_key(e.company)
            if k:
                names.add(k, e.company or "")
        for s in p.skills:
            if s.strip():
                names.add("skill:" + s.lower().strip(), s)

    majors = Counter(p.major for p in used if p.major)
    by_major = {}
    for major, n in sorted(majors.items(), key=lambda kv: (-kv[1], kv[0])):
        group = [p for p in used if p.major == major]
        if sum(p.stage == "graduate" for p in group) >= MIN_GROUP:
            by_major[major] = _block(group, today, names)

    members = {
        "version": 2,
        "computed_at": today.isoformat(),
        "min_group": MIN_GROUP,
        "all": _block(used, today, names),
        "by_major": by_major,
        "skills_by_field": _skills_by_field(used, names),
        "roles": _roles(used, names),               # Path to your goal
    }
    admin = {
        **members,
        "outcomes_by_year": _outcomes_by_year([p for p in used if p.stage == "graduate"], today),
        "quality": _quality(everyone, used),
    }
    return members, admin
