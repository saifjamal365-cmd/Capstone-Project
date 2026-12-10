-- Admin Assistant log: every question an admin asks the assistant, with the tools it used (for example which
-- person it looked up). Lets the team see how the assistant is used and who was looked up, and by whom.
-- Only the AI service writes here (direct database connection); admins can read it, members cannot.
create table assistant_log (
  id          bigint generated always as identity primary key,
  admin_id    uuid references profiles (id) on delete set null,
  question    text not null,
  tools       jsonb not null default '[]',
  created_at  timestamptz not null default now()
);
create index assistant_log_created on assistant_log (created_at desc);

alter table assistant_log enable row level security;
create policy "admins read assistant log" on assistant_log for select to authenticated using (is_admin());

revoke insert, update, delete, truncate on assistant_log from anon, authenticated;
