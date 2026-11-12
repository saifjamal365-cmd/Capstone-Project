# Back end

Everything behind the website. Two parts:

| Folder | What it does | Language |
|---|---|---|
| `supabase/` | The **database** and the services around it: tables, security rules, sign-in, live updates, file storage | SQL (PostgreSQL) |
| `ai-service/` | The **AI**: Smart Mentor Suggestion Engine | Python (FastAPI) |

## supabase/ — the database

```
supabase/
├── config.toml        settings for the local copy (ports, sign-in, email links)
├── migrations/        the database, built step by step. Files run in date order.
│   ├── 20261106000001_core_schema.sql            tables from the ERD
│   ├── 20261106000002_security.sql               security rules (who can read / change each table)
│   ├── 20261107000001_mentorship_fields.sql      open to mentor / looking for a mentor
│   ├── 20261107000002_timeline_details.sql       progress timeline details
│   ├── 20261108000001_platform_features.sql      notifications, events, referrals, resources …
│   ├── 20261108000002_admin_actions.sql          admin dashboard: stats, verification, warnings
│   ├── 20261109000001_restricted_profile.sql     "restrict my profile" privacy option
│   ├── 20261109000002_more_notifications.sql     more notification types
│   ├── 20261110000001_message_actions.sql        edit / delete / react to messages
│   ├── 20261111000001_edit_content_and_account.sql  edit own posts, delete own account
│   ├── 20261112000001_htu_nextstep_name.sql      the HTU NEXTSTEP name in system messages
│   └── 20261113000001_post_attachments.sql       pictures, videos and files on posts (private storage)
├── tests/
│   ├── stub_supabase.sql   a fake Supabase sign-in layer, so tests run on plain PostgreSQL
│   └── rls_test.sql        security tests: who can read or change what
└── demo/
    └── reset_demo.sql      puts the four "Demo …" accounts back to a clean state before a demo
```

Before a demo or the defense (local only, real members are not touched):

```bash
docker exec -i supabase_db_nextstep psql -U postgres -v ON_ERROR_STOP=1 < backend/supabase/demo/reset_demo.sql
```

**Security lives here.** Every table has Row Level Security: the database itself checks each read and write
(for example, only the two people in a chat can read it, and only the author can edit a post).
Actions that need extra checks are database functions (`security definer`), such as `edit_my_content` or `admin_warn`.

Commands (run inside `backend/`):

```bash
npx supabase start            # start the local database (Docker must be running)
npx supabase status           # show URLs and keys
npx supabase migration up     # apply new migration files
npx supabase stop             # stop it (data is kept)
```

To change the database, **add a new migration file**. Never edit one that has already run.

## ai-service/ — the AI

```
ai-service/
├── app/main.py        the API: /health and /suggestions/{profile_id}
├── requirements.txt   Python packages
└── .env.example       copy to .env and add the Supabase keys
```

Status: the service runs, but the matching engine is not built yet. Today the Mentors page uses a simple
point system in the front end (`frontend/src/lib/data.ts`, `getMentorSuggestions`). The AI engine will replace it.

```bash
cd ai-service
python -m venv .venv && .venv/Scripts/pip install -r requirements.txt
.venv/Scripts/uvicorn app.main:app --reload     # → http://localhost:8000/docs
```
