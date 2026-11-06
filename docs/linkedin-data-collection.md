# LinkedIn Alumni Data Collection — Plan

Main data source: the HTU page on LinkedIn → **Alumni** tab (`linkedin.com/school/<htu-page>/people/`).
That tab lists people who studied at HTU and lets you filter by start/end year, where they work, what they do and what they studied.

## Tool shortlist (to try in Week 1–2)

| Tool | What it does | Notes |
|---|---|---|
| **TexAu — LinkedIn Alumni Search Export** | Exports the alumni list of a school page to CSV / Google Sheets | Built exactly for the alumni tab. Has a free trial. |
| **PhantomBuster** (LinkedIn search export + profile scraper) | Step 1 exports the list, step 2 visits each profile for experience/skills | Popular, step-by-step. Free plan has a small daily limit. |
| **A Chrome extension profile scraper** | Exports profiles you open, to CSV | Cheapest; slower, more manual. |

**Avoid** tools that advertise CAPTCHA solving or proxy rotation to get around LinkedIn's blocks.

## Safe way to run it

1. Use a **spare LinkedIn account**, not your main one.
2. Collect **slowly**: small batches per day (the tool's default limits, or lower).
3. First test with **10 profiles** and check the columns before collecting everything.
4. Save the export only in `data/raw/linkedin/` (never on GitHub, never shared).

## Columns we need from the export

| Needed | Nice to have |
|---|---|
| full name | profile photo URL (we may not show it) |
| LinkedIn profile URL | location (public) |
| headline | about / summary |
| current company + title | certifications |
| experience list (company, title, start, end) | languages |
| education (HTU major, start/end year) | |
| skills | |

## How we decide the stage (student / intern / graduate)

- **graduate**: HTU end year is in the past **and** has a current full-time job.
- **intern**: current experience title or type contains "intern", "trainee", "apprentice", "co-op".
- **student**: HTU end year is now or in the future and no current internship.
- Unclear → `student`; the person can fix it after claiming the profile.

## In the report

Explain that LinkedIn is used **only for a one-time import of seed data**. After the import, NEXTSTEP runs fully on its own database, login and messaging. It does not depend on LinkedIn while running.

Sources: [TexAu alumni search export](https://www.texau.com/automations/linkedin/linkedin-alumni-search-export), [TexAu school scraper](https://www.texau.com/automations/linkedin/linkedin-school-scraper), [PhantomBuster blog](https://blogv2.phantombuster.com/blog/?p=4470)
