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
    ├── reset_demo.sql      puts the four "Demo …" accounts back to a clean state before a demo
    └── demo_questions.sql  example Q&A questions and answers written by the demo accounts
```

Before a demo or the defense (local only, real members are not touched):

```bash
docker exec -i supabase_db_nextstep psql -U postgres -v ON_ERROR_STOP=1 < backend/supabase/demo/reset_demo.sql
docker exec -i supabase_db_nextstep psql -U postgres -v ON_ERROR_STOP=1 < backend/supabase/demo/demo_questions.sql
```

`demo_questions.sql` adds 26 example questions (and some answers) from the demo accounts, so Q&A and
"Similar questions" have something to show. Running it again adds nothing twice.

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

The **Smart Mentor Suggestion Engine** (Capstone 1: "a simple profile-matching and ranking script") and
**Career insights** (Capstone 1: "useful information about student progress and job outcomes").

```
ai-service/
├── app/
│   ├── main.py        the API: /health, POST /suggestions/{profile_id}, POST /search, POST /questions/similar,
│   │                  POST /assistant/chat, POST /insights/refresh
│   ├── matching.py    the engine: point rules + TF-IDF + embeddings (no database code, easy to test)
│   ├── embeddings.py  sentence embeddings (fastembed, all-MiniLM-L6-v2) with a cache
│   ├── evaluate.py    offline evaluation of the engine → docs/engine-evaluation.md
│   ├── questions.py   similar questions in Q&A (same embeddings, cosine similarity)
│   ├── assistant.py   the Admin Assistant agent: its tools and the tool-calling loop (GPT-OSS 120B on Groq)
│   ├── insights.py    career insights: job fields, time to first job, top skills, internship to job
│   └── db.py          reads profiles, saves results in mentor_suggestions, profile_embeddings, career_insights,
│                      assistant_log
├── tests/             pytest: ranking, reasons, embeddings, evaluation, insights, assistant, privacy, API key
├── requirements.txt   Python packages
├── .models/           the downloaded model (git-ignored, about 90 MB, made on first start)
└── .env.example       copy to .env: DATABASE_URL, SERVICE_KEY and GROQ_API_KEY
```

How it works:

1. The website server calls `POST /suggestions/{profile_id}` with a secret key (`X-Service-Key`).
   Members never call the service themselves, so nobody can ask for someone else's list.
2. The service reads every active profile with skills, jobs and projects (one SQL query).
3. Students and interns get **mentors** (graduates and interns); graduates get **people to help**.
4. Points: works in your target role +3, same major +3, shared skills +1 each (max 5), similar background
   up to +4, open to mentoring +2, works at a company +1, graduated in the last 4 years +1, active member +1.
   For graduates: looking for a mentor +3, wants help with your mentoring topics +1.
5. "Similar background" mixes two measures: TF-IDF + cosine similarity (scikit-learn), where rare, specific
   words count more than common ones, and **sentence embeddings** (below), which match texts close in meaning
   even with different words. 75% embeddings, 25% TF-IDF. The shared words are shown as the reason, or
   "close in meaning" when only the embeddings matched, so every point is explained.
6. Only people with 3 points or more are shown. A restricted profile is matched only on its basics
   (stage, major, headline), the same things every member can already see.

If the service is off, the Mentors page uses a simpler copy of the rules (`frontend/src/lib/data.ts`)
and says so under the list.

```bash
cd ai-service
python -m venv .venv && .venv/Scripts/pip install -r requirements.txt
.venv/Scripts/uvicorn app.main:app --port 8100 --reload   # → http://127.0.0.1:8100/docs
.venv/Scripts/python -m pytest -q tests                    # engine tests
.venv/Scripts/python -m app.evaluate                       # engine evaluation → docs/engine-evaluation.md
```

### Embeddings and search by meaning

- **Model**: all-MiniLM-L6-v2 (384 numbers per text) run locally with fastembed (ONNX, no GPU, no paid API).
  It is downloaded once into `ai-service/.models/` on the first start.
- **When the service starts**, a background thread loads the model, reads the vectors saved in
  `profile_embeddings` and makes vectors only for new or edited profiles (each vector is saved with a hash of
  its text). Until it is ready, `/health` says `"embeddings": "off"`, suggestions use TF-IDF only and `/search`
  answers 503. `EMBEDDINGS=false` in `.env` turns embeddings off.
- **Search by meaning** (People page → Search by: Meaning): the website server calls `POST /search?q=...`
  with the secret key. The service turns the sentence into a vector and asks Postgres (pgvector, HNSW index)
  for the closest profiles. The website then reads those cards with the member's own access rules and the other
  filters, and shows the 20 closest. If the service is off, normal search is shown with a note.
  Restricted profiles are matched only on their basics, as in suggestions.

### Admin Assistant (agent)

Admin → **Assistant** is a chat where admins ask about HTU students, interns and graduates in plain words
("Where is Abdullah now?", "How many 2024 graduates have a job?"). It is an **agent**: the model
(**GPT-OSS 120B on Groq**, `openai/gpt-oss-120b`) decides which tools to call, reads the results, may call more,
asks the admin a question back when something is unclear, and then answers.

```
Admin (browser) → Next.js server action (admin only) → POST /assistant/chat (service key; checks the admin again)
    → loop: Groq chat completion with the tools → the model asks for a tool → our Python runs it on the member
      profiles → the result goes back to the model → … → final answer (max 8 tool calls)
    → the question and the tools used are saved in assistant_log (admins can read it)
```

| Tool | What it does |
|---|---|
| `find_person` | Everyone whose name matches (also close spellings), with stage, year and what they do now |
| `get_person` | One person's professional profile: jobs and internships with dates, skills, projects, mentoring |
| `search_people` / `count_people` | People matching filters (stage, major, year, job field, role, company now or ever, skill, has a job, joined); counts can be split by a column |
| `top_skills` | The most common skills in a group |
| `overview` | Totals by stage, and the majors, job fields and roles the filters understand |

- The model never reads the database itself and is told to use tool results for every fact, to ask back when a
  name matches several people, and to say when nothing is found. The page shows "How I found this": every tool
  the agent called, so each answer can be checked.
- Tools use the same rules as Career insights (job fields, roles, student clubs are not jobs) and only professional
  information. Admin accounts are left out.
- Needs `GROQ_API_KEY` in `ai-service/.env` (from console.groq.com). Without it the page says the assistant is not
  set up. A free Groq account has rate limits (about 30 requests and 8,000 tokens a minute for this model); when
  they are reached the page asks to try again in a minute.

### Interview Coach (voice agent)

Coach (top menu) lets a member practise a job interview **by talking**. The member picks the language
(English or Arabic; the page recommends English), a coach (each has its own fixed voice and style) and the job.
The coach is an **agent**, not a script: it reads the member's profile and what HTU people in that job really
do, then decides every question itself, follows up on vague answers and digs into weak points.

```
Browser: microphone → Silero VAD (speech detection, runs in the page) finds where an answer starts and ends
   │  each piece of speech as a 16 kHz WAV, over a WebSocket (/coach/live, one-time ticket)
   ▼
AI service: Whisper large-v3-turbo (speech → text, on Groq)
   → interviewer agent: GPT-OSS 120B with tools → a short spoken reply (1–3 sentences)
   → Orpheus (text → speech, on Groq): the reply is cut into sentences; all are voiced at the same time,
     and the first sentence is sent alone so the coach starts talking sooner
   │  text + voice, sentence by sentence
   ▼
Browser plays it. If the member starts talking, the voice stops at once (barge-in) and the agent is told
what was heard. Meanwhile a second agent (the evaluator) scores each answer in the background.
End → final report (scores, speaking speed, filler words, strengths, what to practise) → coach_sessions.
```

| Coach | Language | Voice (Orpheus) | Style |
|---|---|---|---|
| Hannah | English | hannah | friendly HR interviewer |
| Troy | English | troy | tough technical interviewer |
| Daniel | English | daniel | hiring manager, a mix |
| Noura | Arabic | noura | friendly HR interviewer |
| Fahad | Arabic | fahad | tough technical interviewer |
| Lulwa | Arabic | lulwa | hiring manager, a mix |

Agent tools: `get_candidate_profile`, `role_insights` (what HTU people with that job title list as skills),
`get_interview_notes` (the evaluator's notes so far), `end_interview`.

**Why this design (a "cascade": speech → text → LLM → speech).** We compared it with speech-to-speech models.
Speech-to-speech is a little faster, but the cascade is the common choice for agents that use tools: every step
can be checked, the transcript is exact, and each part can be swapped. To keep it fast we stream: the VAD ends a
turn after 0.8 s of silence, the system prompt stays the same all session (Groq reuses it from cache), and voicing
starts with the first sentence. In our tests the coach starts answering about **1.1–2.4 s** after the member stops.

- **Same voice all session.** The coach's voice is fixed when the session starts. If Groq's voice ever fails,
  the rest of the session uses the browser's own voice (same language and gender) instead of mixing voices.
- **Privacy.** Audio is never saved: only the text transcript, the scores and the report, in `coach_sessions`,
  which only the member can read or delete (not even admins). At most 5 sessions per member a day.
- **Arabic.** The coach speaks clear Modern Standard Arabic; the Arabic voice has a Saudi accent and is a Groq
  preview model, and speech recognition is more accurate in English. That is why the page recommends English.
- Needs `GROQ_API_KEY`. A free Groq account allows only about 100 voice requests a day (each coach reply is
  1–3 of them); for demos use Groq's Developer plan (about $0.04 per 10-minute interview). `COACH_ORIGINS` lists
  the website addresses allowed to open the live connection.

### Similar questions in Q&A

- **While a member types a new question** (Q&A page), the website waits until they stop typing and asks
  `POST /questions/similar` with the title and details. Questions already asked that mean the same are shown above
  the form ("Similar questions already asked", with their answer counts), so the member may find the answer
  without asking again.
- **On each question page**, "Related questions" lists up to 5 questions close in meaning (the question itself is
  left out). The section is hidden when there are none or when the AI service is off.
- **How**: each question becomes a text (title + the first 200 characters of the details) and a vector with the same
  all-MiniLM-L6-v2 model. Cosine similarity of 0.45 or more counts as similar: checked by hand on the demo questions,
  where "Do interns get paid?" finds "Do companies in Jordan pay interns?" (0.79) and unrelated questions ("Which
  laptop should I buy?") find nothing. Questions are few, so their vectors stay in memory (cached by text hash).
- **Privacy**: the service returns only question ids and scores; the website reads the questions through
  `questions_public`, so anonymous askers stay anonymous.

### Engine evaluation

`python -m app.evaluate` tests the engine offline with real profiles: for each graduate or intern with a current
job, the job and headline are hidden and the person is treated as a student with the same skills, major and
projects. A suggestion counts as right if that mentor works in the same target role (the 13 roles of Path to
your goal). It compares rules only, TF-IDF, embeddings and their mixes (precision@10, hit@10, MRR, 95% bootstrap
intervals, a paired before/after test and a weight sweep) and writes `docs/engine-evaluation.md` and `.svg`
(totals only, no names).

### Career insights

The admin presses **Refresh insights** (Admin → Career insights). The website server calls
`POST /insights/refresh`; the service reads all active member profiles, works out the totals (`app/insights.py`)
and saves two rows in `career_insights`: `members` (every member can read it, page `/insights`) and `admin`
(admins only: adds outcomes by graduation year and data quality). The admin can download the totals as CSV.

- **Job fields** come from job titles with keyword rules, checked in order ("Data Engineer" → Data & AI).
  "Where students intern" uses the same rules on each person's latest internship. Roles in student clubs and
  teams (club, society, racing, AIESEC, GDG...) and competitions (hackathons, Space Apps, challenges) are not
  counted as jobs or employers.
- **Time to first job**: months from 1 July of the graduation year to the first full-time job (jobs that started
  more than 6 months before graduation count as jobs while studying).
- **Top skills** per field are ranked by how many people list them, keeping only skills with a lift of 1.2 or
  more (lift = how many times more common the skill is in that field than across everyone).
- **Path to your goal** (page `/path`): 13 target roles group similar job titles ("Data Scientist / AI Engineer").
  For each role with 5+ HTU people the service saves their most common skills (soft skills such as teamwork left
  out). The website compares them with the member's own skills, lets them add a skill or save the role as their
  goal, and lists up to 3 open-profile graduates or interns in that role who have each missing skill.
- **Privacy**: every number is about a group of 5 or more people; smaller groups are joined into "Other" or left
  out. Company names (jobs and internships apart) are listed without counts, most common first. Restricted
  profiles add only their stage, major and graduation year.

The website needs the same secret: `AI_SERVICE_URL` and `AI_SERVICE_KEY` in `frontend/.env.local`.
