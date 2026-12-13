"""Import from LinkedIn: turns the PDF that LinkedIn makes ("More → Save to PDF" on your own profile) into profile
fields the member can check before saving.

  1. pdf_text()       reads the text out of the PDF (pypdf). The PDF itself is never stored.
  2. linkedin_link()  finds the member's own linkedin.com/in/... link in it.
  3. strip_private()  removes emails, phone numbers and the contact lines before anything is sent to the model.
  4. extract()        asks the model (GPT-OSS 120B on Groq) for the fields as JSON.
  5. clean()          checks every field (types, dates, lengths) and drops anything that looks private.

Nothing is saved here: the website shows the result as a preview, and the member chooses what to keep.
"""
from __future__ import annotations

import io
import json
import re
from typing import Any, Callable

MAX_PDF_BYTES = 3 * 1024 * 1024
MAX_PAGES = 12
MAX_TEXT = 24_000
EXP_TYPES = ("internship", "apprenticeship", "job", "volunteer", "other")

_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
_PHONE = re.compile(r"(?:\+|00)\d[\d\s\-().]{6,}\d|\b0\d[\d\s\-]{7,}\d\b|\b\d{9,}\b")
_CONTACT_LINE = re.compile(r"\((?:Mobile|Home|Work|Other|Personal|Company|LinkedIn)\)\s*$", re.I)
_LINK = re.compile(r"linkedin\.com/in/([A-Za-z0-9\-_%]+)", re.I)
_MONTH = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")


class NotReadable(ValueError):
    """The file is not a PDF we can read, or it has no text."""


def pdf_text(data: bytes) -> str:
    if len(data) > MAX_PDF_BYTES:
        raise NotReadable("The file is too big (the limit is 3 MB).")
    if not data.startswith(b"%PDF"):
        raise NotReadable("This is not a PDF file.")
    from pypdf import PdfReader
    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted:
            raise NotReadable("This PDF is protected with a password.")
        text = "\n".join((page.extract_text() or "") for page in reader.pages[:MAX_PAGES])
    except NotReadable:
        raise
    except Exception as e:   # a broken or unusual file
        raise NotReadable("This PDF could not be read.") from e
    text = re.sub(r"[ \t]+", " ", text).strip()
    if len(text) < 40:
        raise NotReadable("This PDF has no text in it (it may be a scanned picture).")
    return text[:MAX_TEXT]


def linkedin_link(text: str) -> str | None:
    """The member's own profile link. LinkedIn puts it under Contact, sometimes broken over two lines,
    and ends it with "(LinkedIn)"."""
    if "(LinkedIn)" in text:
        found = _LINK.findall(re.sub(r"\s+", "", text.split("(LinkedIn)")[0][-300:]))
    else:
        found = _LINK.findall(text)[:1]
    slug = found[-1].strip("-") if found else ""
    return f"https://www.linkedin.com/in/{slug}" if len(slug) >= 3 else None


def strip_private(text: str) -> str:
    """Remove emails, phone numbers and the contact lines (only work and skills go to the model)."""
    text = re.sub(r"[^\n]*linkedin\.com/in/.*?\(LinkedIn\)[^\n]*", "", text, flags=re.S | re.I)
    lines = [ln for ln in text.splitlines() if not _CONTACT_LINE.search(ln) and "linkedin.com/in/" not in ln.lower()]
    return _drop_private("\n".join(lines))


def _drop_private(text: str) -> str:
    """Remove each sentence that has an email or a phone number in it ("Contact me at ...")."""
    for pattern in (_EMAIL, _PHONE):
        text = re.sub(rf"[^.!?\n]*(?:{pattern.pattern})[^.!?\n]*[.!?]?", "", text)
    return text


SYSTEM = """You read the text of a LinkedIn profile PDF (made with "Save to PDF") and return the person's profile as JSON.
The text comes from a two-column page, so the order of the lines can be mixed up: use the section names
(Summary, Experience, Education, Top Skills, Languages, Certifications...) to tell the parts apart.

Return exactly this JSON object and nothing else:
{
  "headline": string or null,          // the line under the person's name, as written
  "about": string or null,             // the Summary section, as written (keep the wording)
  "experiences": [                     // every position in Experience (and Volunteer Experience), newest first
    {"title": string, "company": string or null,
     "type": "internship" | "apprenticeship" | "job" | "volunteer" | "other",
     "start": "YYYY-MM" or null, "end": "YYYY-MM" or null,   // end null = "Present"; a year only = "YYYY-01"
     "current": true or false,
     "description": string or null}    // the text under the position, as written
  ],
  "skills": [string]                   // the Top Skills, plus tools and skills named in the text (max 15, short names)
}

Rules:
- Use only what the text says. Never invent a company, a date or a skill.
- type: "internship" when the title or text says intern / internship / trainee; "volunteer" for volunteer work;
  "apprenticeship" for apprenticeships; otherwise "job".
- One company with several positions under it: one entry per position, each with that company.
- Leave out the person's name, location, email, phone and any other contact details.
- Leave out Education, Languages, Certifications and Honors (they are not imported)."""


def extract(text: str, create: Callable[..., Any], *, model: str) -> dict:
    """Ask the model for the profile fields; `create` is the chat-completions call (Groq's, or a fake in tests)."""
    msg = create(
        model=model,
        messages=[{"role": "system", "content": SYSTEM}, {"role": "user", "content": strip_private(text)}],
        response_format={"type": "json_object"},
        reasoning_effort="low", include_reasoning=False, max_completion_tokens=4096, temperature=0,
    ).choices[0].message
    try:
        raw = json.loads(msg.content or "{}")
    except json.JSONDecodeError as e:
        raise ValueError("The model did not answer with JSON.") from e
    return clean(raw if isinstance(raw, dict) else {})


def _text(value: Any, limit: int) -> str | None:
    if not isinstance(value, str):
        return None
    value = re.sub(r"[ \t]+", " ", value).strip()
    value = re.sub(r" {2,}", " ", _drop_private(value)).strip()
    return value[:limit] or None


def _month(value: Any) -> str | None:
    if isinstance(value, str) and re.fullmatch(r"\d{4}", value.strip()):
        value = value.strip() + "-01"
    return value if isinstance(value, str) and _MONTH.match(value) and "1950" < value < "2100" else None


def clean(raw: dict) -> dict:
    """Keep only well-formed fields, with the same limits as the Edit profile forms."""
    exps = []
    for e in raw.get("experiences") or []:
        if not isinstance(e, dict) or not (title := _text(e.get("title"), 150)):
            continue
        start, end = _month(e.get("start")), _month(e.get("end"))
        current = e.get("current") is True or (end is None and start is not None and e.get("current") is not False)
        if current:
            end = None
        if start and end and end < start:
            start, end = end, start
        exps.append({
            "title": title,
            "company": _text(e.get("company"), 120),
            "type": e.get("type") if e.get("type") in EXP_TYPES else "job",
            "start": start,
            "end": end,
            "current": bool(current),
            "description": _text(e.get("description"), 1500),
        })
        if len(exps) == 20:
            break
    skills: list[str] = []
    for s in raw.get("skills") or []:
        s = _text(s, 200)
        if s and 1 < len(s) <= 60 and s.lower() not in {k.lower() for k in skills}:
            skills.append(s)
    return {
        "headline": _text(raw.get("headline"), 220),
        "about": _text(raw.get("about"), 2000),
        "experiences": exps,
        "skills": skills[:15],
    }
