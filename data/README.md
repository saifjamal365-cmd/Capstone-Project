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

1. `scripts/import_linkedin.py`: read the export, normalise names, companies, dates.
2. De-duplicate people (same LinkedIn URL or same name).
3. `scripts/privacy_filter.py`: drop private fields.
4. `scripts/load_supabase.py`: insert into the database as unclaimed profiles (`auth_user_id = null`).
