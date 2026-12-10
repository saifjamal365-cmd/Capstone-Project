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
│   └── ai-service/          AI: mentor suggestions, search by meaning, similar questions, career insights, Admin Assistant, Interview Coach (Python + FastAPI)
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

## Test the database security rules

```bash
docker run -d --name nextstep-pgtest -e POSTGRES_PASSWORD=test pgvector/pgvector:pg17
cd backend/supabase
cat tests/stub_supabase.sql migrations/*.sql tests/rls_test.sql | docker exec -i nextstep-pgtest psql -U postgres -v ON_ERROR_STOP=1 -q
# last line should be: ALL SECURITY TESTS PASSED
```
