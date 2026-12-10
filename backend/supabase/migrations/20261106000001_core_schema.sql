-- NEXTSTEP core schema
-- Based on the Capstone 1 logical ERD, extended for Capstone 2 (see docs/tech-stack.md).

create extension if not exists vector;
create extension if not exists pg_trgm;   -- fast "contains" search on names / skills

-- ───────────── Types ─────────────
create type user_stage          as enum ('student', 'intern', 'graduate');
create type user_role           as enum ('member', 'admin');
create type verification_status as enum ('unverified', 'pending', 'verified', 'flagged', 'rejected');
create type data_source         as enum ('linkedin', 'self', 'other');
create type experience_type     as enum ('internship', 'apprenticeship', 'job', 'volunteer', 'other');
create type milestone_type      as enum ('stage_change', 'achievement', 'competition', 'certificate', 'internship_start', 'job_start', 'project');
create type post_type           as enum ('general', 'achievement', 'tip', 'story', 'teammate_request');
create type connection_status   as enum ('pending', 'accepted', 'declined');
create type report_target       as enum ('profile', 'post', 'comment', 'question', 'answer', 'message');
create type report_status       as enum ('open', 'dismissed', 'actioned');
create type referral_status     as enum ('requested', 'offered', 'accepted', 'declined');

-- ───────────── People ─────────────
create table profiles (
  id                  uuid primary key default gen_random_uuid(),
  auth_user_id        uuid unique references auth.users (id) on delete set null, -- null = imported, not claimed yet
  full_name           text not null,
  headline            text,                       -- e.g. "Data Analyst at Zain | HTU AI & DS"
  bio                 text,
  avatar_url          text,
  location            text,                       -- only from the public LinkedIn profile
  stage               user_stage not null default 'student',
  role                user_role  not null default 'member',
  university_email    text unique,
  verified_alt_email  text,                       -- graduates whose university email was closed
  verification        verification_status not null default 'unverified',
  major               text,
  graduation_year     int check (graduation_year between 2015 and 2035),
  linkedin_url        text unique,
  sources             data_source[] not null default '{self}',
  privacy             jsonb not null default '{"show_experience": true, "allow_messages": true}',
  is_active           boolean not null default true,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index profiles_name_trgm on profiles using gin (full_name gin_trgm_ops);
create index profiles_stage on profiles (stage);

create table companies (
  id            uuid primary key default gen_random_uuid(),
  name          text not null unique,
  industry      text,
  linkedin_url  text,
  logo_url      text
);
create index companies_name_trgm on companies using gin (name gin_trgm_ops);

create table experiences (
  id           uuid primary key default gen_random_uuid(),
  profile_id   uuid not null references profiles (id) on delete cascade,
  company_id   uuid references companies (id) on delete set null,
  title        text not null,
  type         experience_type not null default 'job',
  start_date   date,
  end_date     date,                  -- null = still there
  description  text,
  source       data_source not null default 'self',
  created_at   timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date)
);
create index experiences_profile on experiences (profile_id);
create index experiences_company on experiences (company_id);

create table skills (
  id    uuid primary key default gen_random_uuid(),
  name  text not null unique
);
create index skills_name_trgm on skills using gin (name gin_trgm_ops);

create table profile_skills (
  profile_id  uuid references profiles (id) on delete cascade,
  skill_id    uuid references skills (id) on delete cascade,
  primary key (profile_id, skill_id)
);
create index profile_skills_skill on profile_skills (skill_id);

create table projects (
  id            uuid primary key default gen_random_uuid(),
  profile_id    uuid not null references profiles (id) on delete cascade,
  title         text not null,
  description   text,
  url           text,
  technologies  text[] not null default '{}',
  source        data_source not null default 'self',
  created_at    timestamptz not null default now()
);

-- Progress timeline (UC-16)
create table milestones (
  id           uuid primary key default gen_random_uuid(),
  profile_id   uuid not null references profiles (id) on delete cascade,
  type         milestone_type not null,
  title        text not null,
  description  text,
  happened_on  date not null default current_date,
  created_at   timestamptz not null default now()
);
create index milestones_profile on milestones (profile_id, happened_on desc);

create table connections (
  requester_id  uuid references profiles (id) on delete cascade,
  addressee_id  uuid references profiles (id) on delete cascade,
  status        connection_status not null default 'pending',
  created_at    timestamptz not null default now(),
  primary key (requester_id, addressee_id),
  check (requester_id <> addressee_id)
);

-- ───────────── Feed (LinkedIn-style) ─────────────
create table posts (
  id          uuid primary key default gen_random_uuid(),
  author_id   uuid not null references profiles (id) on delete cascade,
  type        post_type not null default 'general',
  body        text not null check (length(trim(body)) > 0),
  company_id  uuid references companies (id) on delete set null,   -- for tips about one company
  created_at  timestamptz not null default now()
);
create index posts_created on posts (created_at desc);

create table post_likes (
  post_id     uuid references posts (id) on delete cascade,
  profile_id  uuid references profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (post_id, profile_id)
);

create table post_comments (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references posts (id) on delete cascade,
  author_id   uuid not null references profiles (id) on delete cascade,
  body        text not null check (length(trim(body)) > 0),
  created_at  timestamptz not null default now()
);

-- ───────────── Messaging ─────────────
create table conversations (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now()
);

create table conversation_members (
  conversation_id  uuid references conversations (id) on delete cascade,
  profile_id       uuid references profiles (id) on delete cascade,
  last_read_at     timestamptz,
  primary key (conversation_id, profile_id)
);
create index conversation_members_profile on conversation_members (profile_id);

create table messages (
  id               uuid primary key default gen_random_uuid(),
  conversation_id  uuid not null references conversations (id) on delete cascade,
  sender_id        uuid not null references profiles (id) on delete cascade,
  body             text not null check (length(trim(body)) > 0),
  created_at       timestamptz not null default now()
);
create index messages_conversation on messages (conversation_id, created_at);

-- ───────────── Public Q&A ─────────────
create table questions (
  id            uuid primary key default gen_random_uuid(),
  author_id     uuid not null references profiles (id) on delete cascade,  -- kept even when anonymous, so admins can act on misuse
  title         text not null check (length(trim(title)) > 0),
  body          text,
  tags          text[] not null default '{}',
  is_anonymous  boolean not null default false,
  created_at    timestamptz not null default now()
);
create index questions_created on questions (created_at desc);

create table answers (
  id           uuid primary key default gen_random_uuid(),
  question_id  uuid not null references questions (id) on delete cascade,
  author_id    uuid not null references profiles (id) on delete cascade,
  body         text not null check (length(trim(body)) > 0),
  is_accepted  boolean not null default false,
  created_at   timestamptz not null default now()
);
create index answers_question on answers (question_id);

-- ───────────── Mentoring & careers ─────────────
create table mentor_suggestions (
  profile_id            uuid references profiles (id) on delete cascade,
  suggested_profile_id  uuid references profiles (id) on delete cascade,
  score                 real not null,
  reasons               jsonb not null default '[]',   -- e.g. ["3 shared skills", "interned at Aspire"]
  created_at            timestamptz not null default now(),
  primary key (profile_id, suggested_profile_id),
  check (profile_id <> suggested_profile_id)
);

create table profile_embeddings (
  profile_id  uuid primary key references profiles (id) on delete cascade,
  embedding   vector(384) not null,          -- all-MiniLM-L6-v2 size
  updated_at  timestamptz not null default now()
);

create table referrals (
  id            uuid primary key default gen_random_uuid(),
  requester_id  uuid not null references profiles (id) on delete cascade,  -- student / intern
  referrer_id   uuid not null references profiles (id) on delete cascade,  -- graduate
  company_id    uuid references companies (id) on delete set null,
  position      text,
  note          text,
  status        referral_status not null default 'requested',
  created_at    timestamptz not null default now()
);

create table company_insights (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references companies (id) on delete cascade,
  posted_by   uuid not null references profiles (id) on delete cascade,
  tip_text    text not null,
  created_at  timestamptz not null default now()
);

-- ───────────── Events & resources ─────────────
create table events (
  id           uuid primary key default gen_random_uuid(),
  created_by   uuid not null references profiles (id) on delete cascade,
  title        text not null,
  description  text,
  starts_at    timestamptz not null,
  location     text,
  capacity     int check (capacity is null or capacity > 0),
  created_at   timestamptz not null default now()
);

create table event_rsvps (
  event_id    uuid references events (id) on delete cascade,
  profile_id  uuid references profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (event_id, profile_id)
);

create table resources (
  id           uuid primary key default gen_random_uuid(),
  uploaded_by  uuid not null references profiles (id) on delete cascade,
  title        text not null,
  category     text not null,
  link         text,
  file_path    text,                -- Supabase Storage path
  created_at   timestamptz not null default now(),
  check (link is not null or file_path is not null)
);

-- ───────────── Notifications & moderation ─────────────
create table notifications (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null references profiles (id) on delete cascade,
  type        text not null,          -- 'message', 'answer', 'connection', 'referral', 'event'
  content     text not null,
  link        text,
  is_read     boolean not null default false,
  created_at  timestamptz not null default now()
);
create index notifications_profile on notifications (profile_id, is_read, created_at desc);

create table reports (
  id           uuid primary key default gen_random_uuid(),
  reporter_id  uuid not null references profiles (id) on delete cascade,
  target_type  report_target not null,
  target_id    uuid not null,
  reason       text not null,
  status       report_status not null default 'open',
  reviewed_by  uuid references profiles (id) on delete set null,
  created_at   timestamptz not null default now()
);
create index reports_status on reports (status, created_at);

-- ───────────── Helpers ─────────────
create or replace function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create trigger profiles_updated_at before update on profiles
  for each row execute function set_updated_at();

-- Every stage change is saved on the progress timeline automatically (the "journey")
create or replace function log_stage_change() returns trigger language plpgsql as $$
begin
  if new.stage is distinct from old.stage then
    insert into milestones (profile_id, type, title)
    values (new.id, 'stage_change', 'Became ' || case new.stage when 'intern' then 'an intern' else 'a ' || new.stage::text end);
  end if;
  return new;
end $$;

create trigger profiles_stage_change after update of stage on profiles
  for each row execute function log_stage_change();

-- Q&A view that hides the author of anonymous questions.
-- It runs with the owner's rights on purpose: normal users cannot read the base
-- "questions" table (see RLS), so this view is the only way they see questions.
create view questions_public as
select id,
       case when is_anonymous then null else author_id end as author_id,
       title, body, tags, is_anonymous, created_at
from questions;
