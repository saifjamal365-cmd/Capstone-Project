"""Final clean-up before records go into the database (run by load_db.py).

Fixes problems found when reviewing the imported data:
- places and dates stuck to titles ("Careem | Amman, Jordan", "Dashboard | Jun 2023")
- job title and company swapped ("Careem | Amman, Jordan" / "Delivery Driver —")
- junk certificates and projects (a school name, "2023, Amman, HTU", "Achievments &")
- the same skill written in different ways ("Cyber-security" / "Cybersecurity", Arabic names,
  "Natural Language Processing (NLP)"), so mentor matching sees them as one skill
- a city written in a headline or "about" text (home city is private data)
"""
from __future__ import annotations

import re
from collections import Counter

from normalize import _ALIASES, normalize_skill

MONTH = (r"\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?"
         r"|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b")
CITIES = r"(?:amman|irbid|zarqa|madaba|aqaba|salt|jerash|karak|mafraq|ajloun)"

# "| Remote – Amman, Jordan …", "Madaba,Jordan", "Amman _Jordan", "HTU, Amman, Jordan"
_PLACE = re.compile(
    rf"\s*[|,–—-]?\s*(?:remote\s*[–—-]\s*)?(?:middle east\s*[–—-]\s*)?\b{CITIES}\s*[,_ ]\s*jordan\b.*$", re.I)
# a date at the end only counts after a separator ("Dashboard | Jun 2023", "Ieee, 2024") or as a cut "Nov/"
_TRAIL_DATE = re.compile(rf"(?:\s*[|,–—-]\s*(?:{MONTH}\.?\s*)?(?:19|20)\d\d|\s+{MONTH}\s*/)\s*$", re.I)
_LEAD_DATE = re.compile(rf"^\s*{MONTH}\s+(?:19|20)\d\d\s+", re.I)
_TRAIL_JUNK = re.compile(r"[\s|,–—&/-]+$")

UNIVERSITY = re.compile(r"^(?:al[\s-]*)?hussein technical university(?:\s*\(htu\))?$|^htu$", re.I)
SCHOOL = re.compile(r"\bschools?\b|high school|secondary school|^completed .*school", re.I)


def tidy(text: str | None) -> str | None:
    """Remove places and trailing dates from a short title; None if nothing useful is left."""
    if not text:
        return None
    s = re.sub(r"\s+", " ", text).strip()
    s = _PLACE.sub("", s)
    s = re.sub(r"\s*[—–-]\s*issued\b.*$", "", s, flags=re.I)
    s = _LEAD_DATE.sub("", s)
    for _ in range(2):
        s = _TRAIL_DATE.sub("", s)
        s = _TRAIL_JUNK.sub("", s)
    s = re.sub(r"\s+(completed|ongoing)$", "", s, flags=re.I).strip(" |,–—-")
    if s.count(")") > s.count("("):          # "Stanford University)" — a cut-off fragment
        return None
    return s or None


SECTION = re.compile(r"^(?:general|technical|soft|other)?\s*(?:skills|projects?|certificates?|certifications|"
                     r"languages|achievements?|activities|experience|education)$", re.I)


def _is_junk_title(t: str | None) -> bool:
    if not t or len(t) < 3:
        return True
    if not re.search(r"[A-Za-z؀-ۿ]{2}", t):  # only numbers or symbols
        return True
    # only dates and places, e.g. "Present – 2024" or "2023, Amman, HTU"
    if re.fullmatch(rf"(?:\s|[-–—,|/]|present|current|{MONTH}|(?:19|20)\d\d|\b{CITIES}\b|jordan|htu)+", t, re.I):
        return True
    if SECTION.match(re.sub(r"(?<=\w) (?=\w\b)", "", t)):  # a heading such as "P R O J E C T S"
        return True
    return bool(UNIVERSITY.match(t.replace("Al-", "Al ").strip()))


def clean_experience(e: dict) -> dict | None:
    title, company = e.get("title") or "", e.get("company") or ""
    # swapped: company field holds the job ("Delivery Driver —"), title holds "Careem | Amman, Jordan"
    if re.search(r"—\s*$", company) and _PLACE.search(title):
        title, company = company, title
    e = {**e, "title": tidy(title), "company": tidy(company)}
    return e if e["title"] else None


def clean_certificate(c: dict) -> dict | None:
    t = tidy(c.get("title"))
    if _is_junk_title(t) or SCHOOL.search(t or "") or re.search(r"diploma$", t or "", re.I):
        return None
    return {**c, "title": t}


def clean_project(p: dict) -> dict | None:
    raw = (p.get("title") or "").strip()
    t = tidy(raw)
    if _is_junk_title(t) or raw.endswith("&") or re.search(r"\bstudent\s*—", t or "", re.I):
        return None
    return {**p, "title": t}


def clean_about(text: str | None) -> str | None:
    """Drop a "Contact Information: … Amman, Jordan" part and any city name from a headline or bio."""
    if not text:
        return None
    s = re.sub(r"contact information:[^•|\n]*[•|]?\s*", "", text, flags=re.I)
    s = re.sub(rf"\s*[-–|]\s*{CITIES}\s*(?=\|)", " ", s, flags=re.I)      # "Tech - Amman | Industrial"
    s = re.sub(rf"(?:middle east\s*[–—-]\s*)?{CITIES}\s*[,_ ]\s*jordan", "", s, flags=re.I)
    s = re.sub(r"\s{2,}", " ", s).strip(" •|,–-")
    return s or None


def _dedupe(items: list[dict]) -> list[dict]:
    seen, out = set(), []
    for i in items:
        k = re.sub(r"[\W_]+", "", i["title"].lower())
        if k not in seen:
            seen.add(k)
            out.append(i)
    return out


# Arabic skill names -> the English name used everywhere else
ARABIC_SKILLS = {
    "مطور ويب": "Web Development", "تطوير الويب": "Web Development",
    "امن سيبراني": "Cybersecurity", "أمن المعلومات": "Information Security",
    "تطوير تطبيقات الجوال": "Mobile Development", "إدارة المشروعات": "Project Management",
    "المهارات التحليلية": "Analytical Skills", "حل المشاكل": "Problem Solving", "القيادة": "Leadership",
    "العروض التقديمية": "Presentation Skills", "إدارة الشبكات": "Network Administration",
    "أمان الشبكات": "Network Security", "الحوسبة السحابية": "Cloud Computing",
    "شبكات الكمبيوتر": "Computer Networking", "إجادة الكمبيوتر": "Computer Literacy",
    "العمل الجماعي": "Teamwork", "هندسة الكهرباء": "Electrical Engineering",
    "إقامة الشبكات": "Networking", "التحسين": "Optimization", "المستشعرات": "Sensors",
}
_CANON = set(_ALIASES.values())


def _key(s: str) -> str:
    """Compare skills without case, spaces or dashes, but keep + and # (C, C++ and C# are different)."""
    return re.sub(r"[^\w+#]|_", "", s.lower())


def skill_map(records: list[dict]) -> dict[str, str]:
    """One spelling per skill across all records: the dictionary name if we know it, else the most used one."""
    names = Counter(s for p in records for s in (p.get("skills") or []) + (p.get("soft_skills") or []))

    def first_pass(s: str) -> str:
        s = ARABIC_SKILLS.get(s.strip(), s)
        m = re.match(r"^(.+?)\s*\(([^()]+)\)$", s)       # "Natural Language Processing (NLP)"
        if m:
            for part in (m.group(1), m.group(2)):
                n = normalize_skill(part)
                if n in _CANON:
                    return n
            if names.get(m.group(1)) or names.get(m.group(2)):
                return m.group(1) if names.get(m.group(1), 0) >= names.get(m.group(2), 0) else m.group(2)
        return normalize_skill(s) or s

    step = {s: first_pass(s) for s in names}
    votes: dict[str, Counter] = {}
    for original, new in step.items():
        votes.setdefault(_key(new), Counter())[new] += names[original]
    # pick: a dictionary name, then the most used, then normal case, then fewer symbols, then Title Case
    best = {k: max(v, key=lambda n: (n in _CANON, v[n], n != n.lower(), n != n.upper(),
                                     -len(re.findall(r"[^\w\s+#]", n)), sum(ch.isupper() for ch in n)))
            for k, v in votes.items()}
    return {s: best[_key(n)] for s, n in step.items()}


def clean_all(records: list[dict]) -> list[dict]:
    smap = skill_map(records)
    out = []
    for p in records:
        p = dict(p)
        p["headline"] = clean_about(p.get("headline"))
        p["bio"] = clean_about(p.get("bio"))
        p["experiences"] = [e for e in map(clean_experience, p.get("experiences") or []) if e]
        p["certificates"] = _dedupe([c for c in map(clean_certificate, p.get("certificates") or []) if c])
        p["projects"] = _dedupe([x for x in map(clean_project, p.get("projects") or []) if x])
        if p.get("achievements"):
            p["achievements"] = _dedupe([a for a in map(clean_certificate, p["achievements"]) if a])
        for field in ("skills", "soft_skills"):
            if p.get(field):
                p[field] = list(dict.fromkeys(smap.get(s, s) for s in p[field]))
        if p.get("soft_skills"):  # a skill listed in both lists counts once
            p["soft_skills"] = [s for s in p["soft_skills"] if s not in set(p.get("skills") or [])]
        out.append(p)
    return out
