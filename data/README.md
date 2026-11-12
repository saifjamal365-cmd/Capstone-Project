# Data pipeline

Turns real HTU people into NEXTSTEP profiles. The `raw/` and `processed/` folders are **never pushed to GitHub** (see `.gitignore`).

## Source

**LinkedIn: HTU Alumni page.** Put the export from the scraping tool in `raw/linkedin/`. See `docs/linkedin-data-collection.md`.

## Fields

| Kept | Never stored |
|---|---|
| full name, headline, major, graduation year | GPA |
| skills | phone number |
| projects | personal email |
| internships and jobs (company, title, dates) | home address |
| certificates, awards, competitions | date of birth |
| clubs and volunteering | nationality / residency |
| languages | |
| LinkedIn URL | |

`scripts/privacy_filter.py` removes the right-hand column **before** anything is saved. `tests/test_privacy_filter.py` proves it.

## Steps

1. `scripts/import_linkedin.py`: reads every export in `raw/linkedin/`, removes duplicate people (same LinkedIn URL),
   cleans majors, dates and skills (`scripts/normalize.py`), decides the stage, and runs the privacy filter.
   Output: `processed/linkedin_profiles.json`.
2. `scripts/load_db.py`: first runs `scripts/clean_records.py` (removes places and dates stuck to titles, fixes a
   swapped job title and company, drops junk certificates and projects, and gives each skill one spelling, so
   "Cyber-security" and "Cybersecurity" count as one skill; `tests/test_clean_records.py` proves it).
   Then it loads the records into the database as unclaimed profiles (`auth_user_id = null`):
   profiles, companies, skills, experiences, projects and timeline milestones.
   Running it again replaces imported profiles; profiles that people already claimed are never touched.

## Stage rule (as of the import date)

| Stage | Rule |
|---|---|
| intern | has a current internship or apprenticeship |
| graduate | HTU end date has passed (a year without a month counts as June) |
| student | everything else; also people whose end year is this year but whose headline still says "Student" |

## Run (local)

```bash
(cd backend && npx supabase start)       # local database (needs Docker)
python -m venv data/.venv && data/.venv/Scripts/pip install -r data/requirements.txt   # first time only
data/.venv/Scripts/python -I -X utf8 data/scripts/import_linkedin.py
data/.venv/Scripts/python -I -X utf8 data/scripts/load_db.py
data/.venv/Scripts/python -I -X utf8 -m pytest -q data/tests
```

`load_db.py` takes `--dsn` to load into another database (for example the cloud project).
