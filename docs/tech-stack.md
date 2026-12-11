# NEXTSTEP — Tech Stack Decision

This file explains which tools we use to build NEXTSTEP and why. It can be copied into the report (Chapter 1.3 "Project phases", setup phase).

## Summary

| Part | Tool | Why we chose it |
|---|---|---|
| Front end (website) | **Next.js 16 (React) + TypeScript** | The most used React framework. Pages, routing and server code in one place. TypeScript catches mistakes before running. |
| Styling | **Tailwind CSS 4** + our own small components | Fast to build a clean, LinkedIn-like look in the HTU theme. We wrote our own buttons, cards and tabs (`frontend/src/components/`) instead of adding a component library. |
| Database | **PostgreSQL (through Supabase)** | A relational database fits our ERD (users, skills, companies, messages are all linked). |
| Login + email check | **Supabase Auth** | Sign up, log in, email verification links and password reset come ready. Covers UC-01, UC-02, UC-04. |
| Real-time chat + notifications | **Supabase Realtime** | New messages and notifications appear without refreshing the page. Covers UC-08, UC-09, UC-13. |
| File uploads | **Supabase Storage** | Resource-library files. Covers UC-21. (We do not store profile photos: photos count as private data.) |
| Security | **Row Level Security (RLS) in Postgres** | The database itself checks who can read or change each row (for example, only the two people in a chat can read it). |
| AI service | **Python 3.12 + FastAPI** | Our team studies AI & DS, so Python is our strongest language. Used for the Smart Mentor Suggestion Engine and the data pipeline. |
| Mentor matching | **Point rules + scikit-learn TF-IDF + sentence embeddings (fastembed, all-MiniLM-L6-v2) + pgvector** | Each profile (skills, headline, jobs, projects, goals) becomes a text. TF-IDF + cosine similarity rewards rare, shared words; embeddings (384 numbers per text, run locally with ONNX, about 90 MB, no GPU or paid API) match texts close in meaning even with different words. Point rules (target role, shared skills, major, open to mentoring) add the rest, and every point comes with a reason the member can read. Vectors are cached in `profile_embeddings` (pgvector, HNSW index), which also powers "Search by meaning" on the People page and "Similar questions" in Q&A. The mix (75% embeddings) was chosen by an offline evaluation: `docs/engine-evaluation.md`. |
| Admin Assistant (agent) | **GPT-OSS 120B on Groq (`openai/gpt-oss-120b`) with tool calling, `groq` Python SDK** | An agent in the AI service answers admins' questions about HTU students, interns and graduates. The model never reads the database: it calls our read-only Python tools (find a person, open a profile, list, count, top skills, overview), reads the results, may ask the admin a question back ("which Abdullah?"), and answers only from tool results. Groq runs the open-weight model fast (about 500 tokens/s) and has a free tier. Each question and the tools used are logged in `assistant_log` (admins only). |
| Interview Coach (voice agent) | **Silero VAD in the browser (@ricky0123/vad-web) + WebSocket + Groq: Whisper large-v3-turbo (speech to text), GPT-OSS 120B (agent with tools), Orpheus (text to speech, English and Arabic)** | Members practise job interviews by talking. A "cascade" (speech → text → agent → speech) instead of a speech-to-speech model, because it works best with tools and every step can be checked. Streaming sentence by sentence keeps the reply delay at about 1–2 s. Each coach has one fixed voice; only the text transcript and report are stored, never audio. |
| Data pipeline | **Python scripts** (plain Python + psycopg) | Cleans LinkedIn alumni data, removes duplicates and private fields, then loads it into the database. |
| Hosting | **Vercel** (website), **Supabase Cloud** (database), **Render** (AI service), **Brevo** (sign-in emails) | All have free plans; the website and the AI service deploy straight from GitHub. All three run in Frankfurt, the closest region to Jordan, so they talk to each other quickly. Live at https://htu-nextstep.vercel.app. |
| Code + teamwork | **Git + GitHub** | Source code link for the report, history of who did what, pull requests for review. |

## How the parts talk to each other

```
 Browser (student / intern / graduate / admin)
        │
        ▼
 Next.js website            ──────────►  Supabase (Postgres + Auth + Realtime + Storage)
 frontend/                               backend/supabase/
        │                                   ▲
        │  "give me mentor suggestions"     │ reads profiles, writes suggestions
        ▼                                   │
 FastAPI AI service  ───────────────────────┘
 backend/ai-service/

 Data pipeline (one-time import):
 LinkedIn alumni export ─► clean + de-duplicate + privacy filter ─► Supabase
```

## Why not the other options

- **Plain HTML/CSS/JS** (mentioned in Capstone 1): works, but building login, routing and real-time chat by hand would take weeks we don't have before Dec 31.
- **Node.js/Express or Flask as the main back end**: Supabase already gives us the database API, login and real-time, so a separate main server would be extra work. We keep Python only where it adds value: AI.
- **MongoDB**: our data is strongly linked (users ↔ skills ↔ companies ↔ messages), which fits a relational database better.
- **A full AI chatbot**: rejected in Capstone 1. Our AI is a matching engine, not a chatbot.

## Changes from Capstone 1 design

Capstone 1 marked the tools as "[Assumed]" (HTML/CSS/JavaScript with Node.js/Express or Python/Flask, and Python for the mentor engine) and planned "choose the tech stack" as the first build task. This file records that choice. The ERD was kept, with these additions (see `backend/supabase/migrations`):

- **Experiences** table: one profile can have many internships and jobs over time (the "journey"). Replaces the single `company_id` / `job_title` on Profile.
- **Conversations**: messages are grouped into conversations so the inbox loads fast.
- **Reports**: needed for UC-14 "Report Content" and UC-32 "Moderate Reported Content".
- **Posts, likes, comments**: a LinkedIn-style feed. Achievements (UC-22), teammate requests (UC-23), application tips (UC-26) and "How I got this job" stories (UC-29) are all post types.
- **Connections**: connect with people, like LinkedIn.
- **Referrals**: UC-28 "Give Referral".
- **Milestones**: the Progress Timeline (UC-16).
- **Imported profiles can be "claimed"**: people imported from LinkedIn exist before they sign up. When they register with a matching email or LinkedIn link, they take over their profile.
- **Graduate verification**: graduates can verify with an approved personal email, then an admin reviews them (the weakness found in Capstone 1, section 1.5.1).
