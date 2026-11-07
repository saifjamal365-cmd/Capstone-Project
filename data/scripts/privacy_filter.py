"""Privacy filter: removes private data before anything is saved.

Two layers of protection:
1. Whitelist: only fields in ALLOWED_FIELDS survive. Any other key is dropped.
2. Text scrub: every string is cleaned of emails, phone numbers, GPA, birth date,
   nationality / residency and address text, in case they were mixed into a
   description line.

`find_private(record)` is used by the tests and the pipeline to prove nothing slipped through.
"""
from __future__ import annotations

import re
from typing import Any

ALLOWED_FIELDS = {
    "full_name", "headline", "bio", "major", "graduation_year", "stage", "linkedin_url", "github_url",
    "skills", "soft_skills", "projects", "experiences", "certificates",
    "achievements", "activities", "languages", "sources", "stage_hint", "source_files",
}

# Nested objects are whitelisted too.
ALLOWED_NESTED = {
    "projects": {"title", "description", "technologies", "start", "source"},
    "experiences": {"title", "company", "type", "start", "end", "is_current", "months", "description", "source"},
    "languages": {"language", "level"},
    "achievements": {"title", "type", "issuer", "date"},
    "certificates": {"title", "issuer", "date"},
    "activities": {"title", "organization", "start", "end"},
}
# Long free text: scrub sentence by sentence so one private sentence does not wipe the rest.
PARAGRAPH_FIELDS = {"bio", "description"}

_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
# Jordan mobiles (07x...), +962 / 00962 and other international numbers with 8+ digits.
_PHONE = re.compile(r"(?:\+|00)?\d[\d\s().-]{7,}\d")
_GPA = re.compile(
    r"\b(?:c?gpa|cumulative\s+(?:gpa|average)|grade\s+point\s+average|average|grade|rank)\b"
    r"\s*[:\-–]?\s*(?:of\s*)?\d+(?:\.\d+)?\s*(?:%|/\s*\d+(?:\.\d+)?)?(?:\s*\([^)]*\))?",
    re.IGNORECASE,
)
# Number first or in brackets: "3.8/4 GPA", "(3.8/4 GPA)", "Gpa(3.86)", "a 4.0 GPA"
_GPA_NEAR = re.compile(
    r"\(?\s*\d(?:\.\d+)?\s*(?:/\s*\d+(?:\.\d+)?)?\s*c?gpa\b\s*\)?"
    r"|\bc?gpa\s*[:(\-–]?\s*(?:of\s*)?\d(?:\.\d+)?\s*(?:/\s*\d+(?:\.\d+)?)?\s*\)?",
    re.IGNORECASE,
)
_PRIVATE_LINE = re.compile(
    r"\b(?:date\s+of\s+birth|d\.?o\.?b|birth\s*date|born\s+(?:on|in)|nationality|citizenship|citizen"
    r"|green\s*card|permanent\s+resident|residency|visa\s+status|passport|marital\s+status|religion"
    r"|gender|address|home\s+town|national\s+id)\b",
    re.IGNORECASE,
)
_URL = re.compile(r"https?://\S+|www\.\S+", re.IGNORECASE)


def scrub_text(text: str) -> str:
    """Remove private bits from a piece of free text. Returns '' if the whole line is private."""
    if _PRIVATE_LINE.search(text):
        return ""
    text = _EMAIL.sub("", text)
    text = _URL.sub("", text)
    text = _GPA.sub("", text)
    text = _GPA_NEAR.sub("", text)
    text = _PHONE.sub(lambda m: m.group(0) if _looks_like_years(m.group(0)) else "", text)
    text = re.sub(r"\s{2,}", " ", text)
    return text.strip(" ,;|-–\t")


def scrub_paragraph(text: str) -> str:
    """Scrub each sentence / line on its own and keep the clean ones."""
    parts = re.split(r"(?<=[.!?])\s+|\n+", text)
    kept = [p for p in (scrub_text(x) for x in parts) if p]
    return " ".join(kept)


def _looks_like_years(s: str) -> bool:
    """'2021 - 2025' or '2024-06-01' looks like a phone pattern but is a date: keep it."""
    if re.fullmatch(r"\s*(19|20)\d{2}-\d{2}(-\d{2})?\s*", s):
        return True
    digits = re.findall(r"\d+", s)
    return all(len(d) == 4 and d.startswith(("19", "20")) for d in digits)


def _clean(value: Any, field: str | None = None, key: str | None = None) -> Any:
    if isinstance(value, str):
        if (key or field) in PARAGRAPH_FIELDS:
            return scrub_paragraph(value) or None
        return scrub_text(value) or None
    if isinstance(value, list):
        cleaned = [_clean(v, field) for v in value]
        return [v for v in cleaned if v not in (None, "", {}, [])]
    if isinstance(value, dict):
        allowed = ALLOWED_NESTED.get(field or "", set(value))
        out = {k: _clean(v, field, k) for k, v in value.items() if k in allowed}
        out = {k: v for k, v in out.items() if v not in (None, "", [], {})} | {
            k: v for k, v in value.items() if k in allowed and isinstance(v, bool)}
        # an entry without its main text is useless
        if field in ("projects", "achievements", "experiences", "certificates", "activities") \
                and not out.get("title"):
            return None
        if field == "languages" and not out.get("language"):
            return None
        return out
    return value


def filter_record(record: dict) -> dict:
    """Return a copy of a profile record with only allowed, scrubbed data."""
    out: dict = {}
    for key, value in record.items():
        if key not in ALLOWED_FIELDS:
            continue
        if key in ("linkedin_url", "github_url"):  # public profile links are allowed as-is
            out[key] = value
            continue
        if key == "full_name":
            out[key] = value  # names never contain the patterns above; keep exact
            continue
        cleaned = _clean(value, key)
        if cleaned not in (None, "", [], {}):
            out[key] = cleaned
    return out


def find_private(obj: Any, path: str = "") -> list[str]:
    """List every place where something private still appears (should be empty)."""
    hits: list[str] = []
    if isinstance(obj, dict):
        for k, v in obj.items():
            if not path and k not in ALLOWED_FIELDS:
                hits.append(f"{k}: field not allowed")
            if k in ("linkedin_url", "github_url"):
                continue
            hits += find_private(v, f"{path}.{k}" if path else k)
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            hits += find_private(v, f"{path}[{i}]")
    elif isinstance(obj, str):
        for name, rx in (("email", _EMAIL), ("gpa", _GPA), ("gpa", _GPA_NEAR), ("private", _PRIVATE_LINE)):
            if rx.search(obj):
                hits.append(f"{path}: {name}")
        if any(not _looks_like_years(m.group(0)) for m in _PHONE.finditer(obj)):
            hits.append(f"{path}: phone")
    return hits
