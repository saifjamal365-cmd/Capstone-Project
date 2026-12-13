# NEXTSTEP

One platform where HTU students, interns and graduates share one growing profile, ask each other questions, find mentors and message directly.

Capstone 2 — Al-Hussein Technical University, B.Sc. AI and DS.
Team: Saif Aldeen Jamal, Mohamed Younes, Suhib Madi, Faisal Alrashed · Supervisor: Dr. Malak Fraihat

## The project at a glance

```
nextstep/
├── frontend/              FRONT END — the website people see and use (Next.js + TypeScript + Tailwind)
│
├── backend/               BACK END — everything behind the website
│   ├── supabase/            database: tables, security rules, sign-in settings, tests (PostgreSQL via Supabase)
│   └── ai-service/          AI: mentor suggestions, search by meaning, similar questions, career insights, Admin Assistant, Interview Coach, Import from LinkedIn (Python + FastAPI)
│
├── data/                  DATA PIPELINE — one-time import of HTU alumni from LinkedIn (Python)
└── docs/                  decisions and notes for the report
```

Each folder has its own `README.md` that explains what is inside.

## How the parts talk to each other

```
 Browser (student / intern / graduate / admin)
        │
        ▼
 frontend/  (Next.js website)
        │  reads and saves data             ┌────────────────────────────────────────┐
        ├─────────────────────────────────► │ backend/supabase/                      │
        │                                   │ PostgreSQL + sign-in + live updates    │
        │  "suggest mentors for me"         │ + file storage + security rules        │
        ▼                                   └────────────────────────────────────────┘
 backend/ai-service/  (FastAPI)  ── reads profiles, writes suggestions ──►  ▲
                                                                           │
 data/  (one-time import)  LinkedIn export ─► clean ─► privacy filter ─────┘
```

| Part | Folder | Main tools | Runs at |
|---|---|---|---|
| Front end | `frontend/` | Next.js 16, React 19, TypeScript, Tailwind CSS 4 | http://localhost:3000 |
| Database (back end) | `backend/supabase/` | PostgreSQL, Supabase Auth, Realtime, Storage, Row Level Security | http://localhost:54321 (Studio: :54323) |
| AI service (back end) | `backend/ai-service/` | Python 3.12, FastAPI, scikit-learn, fastembed | http://127.0.0.1:8100/docs |
| Data pipeline | `data/` | Python scripts | run once, by hand |

> **Note:** the website also has a thin server layer (files named `actions.ts`). It runs on the server, not in
> the browser, and only passes requests to the database. All the security checks live in the database itself
> (`backend/supabase/migrations/`), so nobody can skip them.

## Run it locally

You need: Node.js 20+, Python 3.12, Docker Desktop (running).

```bash
# 1) database  (first time downloads the Supabase images)
cd backend && npx supabase start

# 2) website  → http://localhost:3000
cd frontend && npm install && npm run dev

# 3) AI service → http://127.0.0.1:8100/docs
cd backend/ai-service && python -m venv .venv && .venv/Scripts/pip install -r requirements.txt && .venv/Scripts/uvicorn app.main:app --port 8100 --reload
```

Copy `frontend/.env.example` → `frontend/.env.local` and `backend/ai-service/.env.example` → `backend/ai-service/.env`,
then fill in the keys that `npx supabase status` prints.

Stop the database with `cd backend && npx supabase stop` (your data is kept).

## Live version

**Website: https://htu-nextstep.vercel.app**

| Part | Runs on | Address | Updates |
|---|---|---|---|
| Website | Vercel (Frankfurt) | https://htu-nextstep.vercel.app | by itself on every push to `main` |
| AI service | Render, free plan (Frankfurt) | https://htu-nextstep-ai.onrender.com/health | by itself on every push to `main` |
| Database, sign-in, files | Supabase Cloud (Frankfurt) | project `wrwlostoeeyuqnmnkzyg` | database changes: see below |
| Sign-in emails | Brevo (free, 300 emails a day) | sender name "HTU NEXTSTEP" | — |

Settings each host needs (names only; the values are kept outside the repo):

- **Vercel:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `AI_SERVICE_URL`, `AI_SERVICE_PUBLIC_URL`, `AI_SERVICE_KEY`
- **Render:** `DATABASE_URL` (the Supabase *session pooler* address, port 5432), `SERVICE_KEY` (the same value as `AI_SERVICE_KEY`),
  `GROQ_API_KEY`, `COACH_ORIGINS=https://htu-nextstep.vercel.app`, `PYTHON_VERSION=3.12.8`
- **Supabase Auth:** site URL `https://htu-nextstep.vercel.app`; allowed redirect URLs `https://htu-nextstep.vercel.app/**`
  and the local addresses; email confirmation on; passwords of 8+ characters; Brevo SMTP (`smtp-relay.brevo.com`, port 587).

Good to know:

- **The free AI service sleeps** after 15 minutes without visitors. The first request after that takes about a minute,
  and meanwhile the website falls back to its normal search and suggestions. Before a demo, open
  `https://htu-nextstep-ai.onrender.com/health` once and wait for `"embeddings":"ready"`.
- **Memory:** the free plan has 512 MB. Building meaning vectors for many profiles at once goes over that, so vectors
  are kept in the `profile_embeddings` table and the service only builds the few that changed. If many profiles change
  at once (a new import, or a change to how profile text is built), build the vectors on your own computer first: run
  the AI service locally with `DATABASE_URL` set to the online database and wait for "Embeddings ready" in the log.
- **Database changes:** add a new file in `backend/supabase/migrations/`, then run
  `npx supabase db push --db-url "<session pooler address>"` from `backend/`.
- **Demo accounts online** have their own passwords, different from the local ones in `frontend/.env.example`.

## Automatic checks (CI)

Every pull request and every change on `main` runs four checks on GitHub Actions (`.github/workflows/ci.yml`):

| Check | What it proves |
|---|---|
| Website (lint + types) | the website code has no lint or TypeScript errors |
| AI service (pytest) | the matching, search, insights, assistant and Interview Coach logic (database and Groq replaced by stubs); set `ASSISTANT_TEST_DATABASE_URL` to also try escape attempts against the real read-only role |
| Database security rules | every Row Level Security rule, on a fresh database with all migrations |
| Website tests (Playwright) | a real Chrome browser signs in and does the main tasks on a fresh local Supabase filled with made-up data (`backend/supabase/tests/e2e_seed.sql`) |

### Run the website tests on your computer

The tests use the local test accounts, never the live site. With the local database and the website running:

```bash
cd frontend
npx playwright install chromium        # first time only
E2E_SERVICE_ROLE_KEY=<SERVICE_ROLE_KEY from `npx supabase status -o env`> npm run test:e2e
```

Everything the tests write starts with `[e2e]` and is removed at the end (that is what the service key is for), so
your local data stays as it was. The tests are in `frontend/e2e/`: visitor (welcome page, sign-in, sign-up), member
(profile, search, mentors, posts, Q&A, messages, Interview Coach, no admin access) and admin.

## Test the database security rules

```bash
docker run -d --name nextstep-pgtest -e POSTGRES_PASSWORD=test pgvector/pgvector:pg17
cd backend/supabase
cat tests/stub_supabase.sql migrations/*.sql tests/rls_test.sql | docker exec -i nextstep-pgtest psql -U postgres -v ON_ERROR_STOP=1 -q
# last line should be: ALL SECURITY TESTS PASSED
```
