-- Interview Coach: one row per practice interview (voice agent in backend/ai-service/app/coach.py).
-- Only text is kept: what was said, the evaluator's notes, speaking measures and the report. Never the audio.
create table coach_sessions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles (id) on delete cascade,
  coach text not null,
  language text not null check (language in ('en', 'ar')),
  target_role text not null check (char_length(target_role) between 2 and 80),
  minutes int not null check (minutes in (5, 10, 15)),
  status text not null default 'active' check (status in ('active', 'finished', 'abandoned')),
  transcript jsonb not null default '[]',
  notes jsonb not null default '[]',
  speech jsonb not null default '[]',
  report jsonb,
  created_at timestamptz not null default now(),
  ended_at timestamptz
);
create index coach_sessions_mine on coach_sessions (profile_id, created_at desc);

alter table coach_sessions enable row level security;
-- A member sees and can delete only their own practice interviews. Nobody else (not even admins) reads them.
create policy "see my coach sessions" on coach_sessions for select to authenticated
  using (profile_id = my_profile_id());
create policy "delete my coach sessions" on coach_sessions for delete to authenticated
  using (profile_id = my_profile_id());
-- Only the AI service (database owner) writes them.
revoke insert, update, truncate on coach_sessions from anon, authenticated;
