-- Career insights: totals worked out by the AI service (backend/ai-service/app/insights.py).
-- Two rows: 'members' (any signed-in member can read it) and 'admin' (admins only; adds outcomes by
-- graduation year and data quality). Only totals for groups of 5 or more people are stored, never individuals.
-- Only the AI service writes here (direct database connection); members and admins can only read.
create table career_insights (
  audience     text primary key check (audience in ('members', 'admin')),
  data         jsonb not null,
  computed_at  timestamptz not null default now()
);

alter table career_insights enable row level security;
create policy "read career insights" on career_insights for select to authenticated
  using (audience = 'members' or is_admin());

revoke insert, update, delete, truncate on career_insights from anon, authenticated;
