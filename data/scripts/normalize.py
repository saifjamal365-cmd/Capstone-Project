"""Shared clean-up rules: majors, dates, skills and the student / intern / graduate stage."""
from __future__ import annotations

import re
from datetime import date

from skills_dictionary import SOFT_SKILLS, TECH_SKILLS

TODAY = date(2026, 11, 7)

# HTU majors, in matching order (first match wins).
MAJORS: list[tuple[str, str]] = [
    ("Data Science and Artificial Intelligence",
     r"data science|artificial intelligence|\bai\b|\bds\b|machine learning|data analy"),
    ("Cyber Security", r"cyber|information security|network security|ethical hacking"),
    ("Software Engineering", r"software engineering"),
    ("Computer Engineering", r"computer engineering"),
    ("Computer Science", r"computer science|computing|information technology|\bit\b|web dev|programming"),
    ("Game Design and Development", r"game (design|development)"),
    ("Mechatronics Engineering", r"mechatronic"),
    ("Industrial Engineering", r"industrial"),
    ("Electrical Engineering", r"electrical|electronics|electric power"),
    ("Energy Engineering", r"energy|renewable|power engineering"),
    ("Mechanical Engineering", r"mechanical"),
    ("Civil Engineering", r"civil"),
    ("Architecture", r"architect"),
    ("Business", r"business|management|marketing|accounting|finance"),
]
NOT_A_MAJOR = re.compile(r"\b(ccna|ccnp|certificate|certification|course|bootcamp|diploma in)\b", re.I)


def normalize_major(text: str | None) -> str | None:
    if not text or NOT_A_MAJOR.search(text):
        return None
    for name, rx in MAJORS:
        if re.search(rx, text, re.I):
            return name
    return None


MONTHS = {m: i for i, m in enumerate(
    ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)}


def parse_date(value, default_month: int = 1) -> date | None:
    """'Jul 2026' / '2026' / '2024-06' -> date (first of month). 'Present' / None -> None.
    A year without a month uses default_month (June suits graduation dates)."""
    if value is None:
        return None
    s = str(value).strip().lower()
    if not s or s in ("present", "current", "now"):
        return None
    y = re.search(r"(19|20)\d{2}", s)
    if not y:
        return None
    m = re.search(r"\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)", s)
    if m:
        month = MONTHS[m.group(1)]
    else:
        n = re.search(r"-(\d{1,2})\b", s)
        month = int(n.group(1)) if n and 1 <= int(n.group(1)) <= 12 else default_month
    return date(int(y.group(0)), month, 1)


INTERN_RX = re.compile(r"\b(intern|internship|trainee|apprentice|apprenticeship|co-?op)\b", re.I)


def experience_type(position: str | None, employment_type: str | None) -> str:
    et = (employment_type or "").lower()
    if "apprentice" in et:
        return "apprenticeship"
    if "intern" in et or INTERN_RX.search(position or ""):
        return "internship"
    if "volunteer" in et:
        return "volunteer"
    return "job"


STILL_STUDENT = re.compile(r"\bstudent\b", re.I)
POSTGRAD = re.compile(r"\b(msc|m\.sc|master'?s?|phd|ph\.d|postgraduate|mba)\b", re.I)


def decide_stage(graduation: date | None, experiences: list[dict], headline: str | None = None) -> str:
    """student -> intern -> graduate, from real dates (as of TODAY).
    If the HTU end date is this year and the headline still says "Student" (not a master's),
    the person has most likely not finished yet."""
    current = [e for e in experiences if e.get("is_current")]
    if any(e["type"] in ("internship", "apprenticeship") for e in current):
        return "intern"
    if graduation:
        if graduation.year == TODAY.year and headline and STILL_STUDENT.search(headline) \
                and not POSTGRAD.search(headline):
            return "student"
        return "graduate" if graduation <= TODAY else "student"
    # no HTU end date: a current job held for 6+ months most likely means graduated
    if any(e["type"] == "job" and (e.get("months") or 0) >= 6 for e in current):
        return "graduate"
    return "student"


# Skill names: map LinkedIn spellings ("C (Programming Language)") to one canonical name.
_ALIASES = {}
for table in (TECH_SKILLS, SOFT_SKILLS):
    for canon, aliases in table.items():
        for a in [canon, *aliases]:
            _ALIASES[a.lower()] = canon


def normalize_skill(name: str) -> str | None:
    s = re.sub(r"\s*\((programming language|software|computer science)\)\s*$", "", name.strip(), flags=re.I)
    s = re.sub(r"\s+", " ", s).strip(" .,-")
    if not s or len(s) > 60:
        return None
    return _ALIASES.get(s.lower(), s)


def normalize_skills(names: list[str], limit: int = 40) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for n in names:
        s = normalize_skill(n)
        if s and s.lower() not in seen:
            seen.add(s.lower())
            out.append(s)
    return out[:limit]
