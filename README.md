# NEXTSTEP

One platform where HTU students, interns and graduates share one growing profile, ask each other questions, and message directly.

Capstone 2 — Al-Hussein Technical University, B.Sc. AI and DS.
Team: Saif Aldeen Jamal, Mohamed Younes, Suhib Madi, Faisal Alrashed · Supervisor: Dr. Malak Fraihat

## Folders

| Folder | What it is |
|---|---|
| `web/` | Website — Next.js 16 + TypeScript + Tailwind |
| `supabase/` | Database tables + security rules (`migrations/`) and tests (`tests/`) |
| `ai-service/` | Python FastAPI — Smart Mentor Suggestion Engine |
| `data/` | Data pipeline: LinkedIn alumni import + privacy filter |
| `docs/` | Decisions and notes for the report |

## Run it locally

```bash
# website  → http://localhost:3000
cd web && npm install && npm run dev

# AI service → http://localhost:8000/docs
cd ai-service && python -m venv .venv && .venv/Scripts/pip install -r requirements.txt && .venv/Scripts/uvicorn app.main:app --reload
```

Copy `web/.env.example` → `web/.env.local` and `ai-service/.env.example` → `ai-service/.env` and fill in the Supabase keys.

## Test the database

```bash
docker run -d --name nextstep-pgtest -e POSTGRES_PASSWORD=test pgvector/pgvector:pg17
cat supabase/tests/stub_supabase.sql supabase/migrations/*.sql supabase/tests/rls_test.sql | docker exec -i nextstep-pgtest psql -U postgres -v ON_ERROR_STOP=1 -q
# last line should be: ALL SECURITY TESTS PASSED
```
