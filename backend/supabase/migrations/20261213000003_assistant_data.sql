-- Admin Assistant: read-only, privacy-safe views of the community (13 December 2026). See docs/security.md.
--
-- The Admin Assistant can answer general questions about the community by writing one read-only SQL query
-- (its query_data tool). It never touches the real tables: it signs in as "assistant_reader", a role that can
-- only read the views in the "assistant" schema below. The views leave out what admins should not get from it:
--   members        no emails, location, photo or sign-in ids
--   questions      no author for anonymous questions
--   referrals      no private note
--   messages       counts per day only: no text, and not who talks to whom
--   coach          counts only: not who practised, no transcripts, scores or reports
-- The views run with their owner's rights, so they read the tables without the members' row rules (RLS);
-- that is why the assistant_reader role gets nothing but these views.

create schema if not exists assistant;
comment on schema assistant is 'Read-only, privacy-safe views of HTU NEXTSTEP for the Admin Assistant.';

-- ───────────── Members and their careers ─────────────
create or replace view assistant.members as
select p.id as member_id, p.full_name, p.stage::text as stage, p.major, p.graduation_year, p.headline,
       p.bio as about, p.career_goal, p.target_roles, p.open_to_mentor, p.seeking_mentor, p.mentor_topics,
       p.verification::text as verification, p.auth_user_id is not null as joined_platform,
       p.sources::text[] as sources, p.linkedin_url, p.restricted, p.created_at as added_at
  from profiles p
 where p.is_active and p.role = 'member';
comment on view assistant.members is 'One row per active member (HTU students, interns and graduates; staff accounts are not included).';
comment on column assistant.members.stage is 'student, intern or graduate';
comment on column assistant.members.graduation_year is 'Year they graduated or will graduate (may be empty).';
comment on column assistant.members.joined_platform is 'true = signed up to HTU NEXTSTEP; false = imported from a public LinkedIn profile only.';
comment on column assistant.members.verification is 'unverified, pending, verified, flagged or rejected (HTU email check).';
comment on column assistant.members.open_to_mentor is 'true = willing to mentor other members.';
comment on column assistant.members.seeking_mentor is 'true = looking for a mentor.';
comment on column assistant.members.mentor_topics is 'Topics they mentor on or want help with (text array).';
comment on column assistant.members.target_roles is 'Jobs they are aiming for (text array).';
comment on column assistant.members.sources is 'Where the profile data came from: linkedin, self, other.';
comment on column assistant.members.added_at is 'When the profile was added: sign-up time, or import time for imported profiles. For sign-ups only, add joined_platform = true.';

create or replace view assistant.member_skills as
select ps.profile_id as member_id, s.name as skill
  from profile_skills ps join skills s on s.id = ps.skill_id
 where ps.profile_id in (select member_id from assistant.members);
comment on view assistant.member_skills is 'One row per member and skill (skill names as people wrote them, e.g. Python).';

create or replace view assistant.experiences as
select e.id as experience_id, e.profile_id as member_id, e.title, e.type::text as type, c.name as company,
       c.industry as company_industry, e.start_date, e.end_date, e.end_date is null as is_current,
       e.type in ('job', 'internship', 'apprenticeship')
         and not coalesce(c.name ~* '\y(clubs?|society|chapter|racing|students?|aiesec|ieee|acm|enactus|model united nations|mun|scouts?|student council|hackathons?|gdg|on campus|space apps|challenge|competitions?|olympiads?)\y', false)
         as is_work,
       e.source::text as source
  from experiences e left join companies c on c.id = e.company_id
 where e.profile_id in (select member_id from assistant.members);
comment on view assistant.experiences is 'Jobs, internships and other experience that members listed.';
comment on column assistant.experiences.type is 'internship, apprenticeship, job, volunteer or other';
comment on column assistant.experiences.is_current is 'true = no end date (they are still there).';
comment on column assistant.experiences.is_work is 'true = a real job, internship or apprenticeship (not a student club, team or competition). Use it for employment questions.';
comment on column assistant.experiences.start_date is 'Month precision (the day is usually the 1st).';

create or replace view assistant.career_paths as
with w as (select * from assistant.experiences where is_work)
select m.member_id, m.stage, m.major, m.graduation_year,
       fi.company as first_internship_company, fi.start_date as first_internship_start,
       fj.company as first_job_company, fj.title as first_job_title, fj.start_date as first_job_start,
       cj.company as current_company, cj.title as current_title, cj.type as current_type,
       (fj.company is not null and exists (
          select 1 from w i where i.member_id = m.member_id and i.type in ('internship', 'apprenticeship')
             and lower(i.company) = lower(fj.company) and i.start_date <= fj.start_date)) as first_job_at_internship_company,
       gj.company as graduate_job_company, gj.title as graduate_job_title, gj.start_date as graduate_job_start,
       case when gj.start_date is not null
            then ((extract(year from gj.start_date)::int - m.graduation_year) * 12 + extract(month from gj.start_date)::int - 6)
       end as months_to_graduate_job
  from assistant.members m
  left join lateral (select company, start_date from w where w.member_id = m.member_id
                        and type in ('internship', 'apprenticeship') order by start_date nulls last limit 1) fi on true
  left join lateral (select company, title, start_date from w where w.member_id = m.member_id
                        and type = 'job' order by start_date nulls last limit 1) fj on true
  left join lateral (select company, title, start_date from w where w.member_id = m.member_id and type = 'job'
                        and m.graduation_year is not null and start_date >= make_date(m.graduation_year, 1, 1)
                      order by start_date limit 1) gj on true
  left join lateral (select company, title, type from w where w.member_id = m.member_id and is_current
                      order by (type = 'job') desc, start_date desc nulls last limit 1) cj on true;
comment on view assistant.career_paths is 'One row per member: first internship, first job, and what they do now (real work only).';
comment on column assistant.career_paths.current_type is 'job, internship or apprenticeship; empty = no current work listed (unknown, not unemployed).';
comment on column assistant.career_paths.first_job_at_internship_company is 'true = their first job is at a company where they interned before.';
comment on column assistant.career_paths.first_job_company is 'The first job ever, including part-time jobs while studying. For "time to a job after graduating" use graduate_job_* instead.';
comment on column assistant.career_paths.graduate_job_start is 'Start of the first job that began in or after January of the graduation year (the first job as a graduate).';
comment on column assistant.career_paths.months_to_graduate_job is 'Months from June of the graduation year to graduate_job_start (negative = a few months before graduating). Use the median for "how long to get a job".';

create or replace view assistant.projects as
select pr.profile_id as member_id, pr.title, pr.description, pr.technologies, pr.created_at
  from projects pr where pr.profile_id in (select member_id from assistant.members);
comment on view assistant.projects is 'Projects members listed.';

create or replace view assistant.milestones as
select ms.profile_id as member_id, ms.type::text as type, ms.title, ms.happened_on
  from milestones ms where ms.profile_id in (select member_id from assistant.members);
comment on view assistant.milestones is 'Career timeline events: stage_change, achievement, competition, certificate, internship_start, job_start, project.';

create or replace view assistant.companies as
select c.id as company_id, c.name, c.industry from companies c;
comment on view assistant.companies is 'Companies on the platform.';

create or replace view assistant.member_connections as
select m.member_id,
       (select count(*) from connections c
         where c.status = 'accepted' and m.member_id in (c.requester_id, c.addressee_id)) as accepted_connections
  from assistant.members m;
comment on view assistant.member_connections is 'How many accepted connections each member has (not who with).';

create or replace view assistant.connection_requests as
select c.status::text as status, c.created_at from connections c;
comment on view assistant.connection_requests is 'Every connection request: pending, accepted or declined, and when (not who).';

-- ───────────── Posts and Q&A ─────────────
create or replace view assistant.posts as
select po.id as post_id, po.author_id, (select role = 'admin' from profiles where id = po.author_id) as by_staff,
       po.type::text as type, po.body, c.name as company, po.created_at, po.edited_at is not null as edited,
       (select count(*) from post_likes l where l.post_id = po.id) as likes,
       (select count(*) from post_comments pc where pc.post_id = po.id) as comments
  from posts po left join companies c on c.id = po.company_id;
comment on view assistant.posts is 'Feed posts. author_id joins assistant.members.member_id (staff posts have by_staff = true).';
comment on column assistant.posts.type is 'general, achievement, tip, story or teammate_request';

create or replace view assistant.post_comments as
select pc.id as comment_id, pc.post_id, pc.author_id, pc.body, pc.created_at from post_comments pc;
comment on view assistant.post_comments is 'Comments on feed posts.';

create or replace view assistant.questions as
select q.id as question_id, case when q.is_anonymous then null else q.author_id end as author_id, q.is_anonymous,
       q.title, q.body, q.tags, q.created_at,
       (select count(*) from answers a where a.question_id = q.id) as answers,
       exists (select 1 from answers a where a.question_id = q.id and a.is_accepted) as has_accepted_answer,
       (select min(a.created_at) from answers a where a.question_id = q.id) as first_answer_at
  from questions q;
comment on view assistant.questions is 'Community questions. author_id is empty for anonymous questions: never try to find out who asked them.';

create or replace view assistant.answers as
select a.id as answer_id, a.question_id, a.author_id, a.body, a.is_accepted, a.created_at from answers a;
comment on view assistant.answers is 'Answers to community questions.';

-- ───────────── Events, resources, referrals, company tips ─────────────
create or replace view assistant.events as
select ev.id as event_id, ev.title, ev.description, ev.starts_at, ev.location, ev.capacity, ev.created_at,
       (select count(*) from event_rsvps r where r.event_id = ev.id) as going
  from events ev;
comment on view assistant.events is 'Events. going = how many members said they will come.';

create or replace view assistant.event_rsvps as
select r.event_id, r.profile_id as member_id, r.created_at from event_rsvps r;
comment on view assistant.event_rsvps is 'Who said they will come to which event.';

create or replace view assistant.resources as
select rs.id as resource_id, rs.title, rs.category, rs.link, rs.file_path is not null as has_file,
       rs.uploaded_by, rs.created_at
  from resources rs;
comment on view assistant.resources is 'Shared resources (links and files).';

create or replace view assistant.referrals as
select rf.id as referral_id, rf.requester_id, rf.referrer_id, c.name as company, rf.position, rf.status::text as status,
       rf.created_at
  from referrals rf left join companies c on c.id = rf.company_id;
comment on view assistant.referrals is 'Referral requests: requester_id asked referrer_id. Status: requested, offered, accepted, declined.';

create or replace view assistant.company_tips as
select ci.id as tip_id, c.name as company, ci.posted_by, ci.tip_text, ci.created_at
  from company_insights ci left join companies c on c.id = ci.company_id;
comment on view assistant.company_tips is 'Tips members shared about companies (interviews, culture).';

-- ───────────── Activity counts only ─────────────
create or replace view assistant.message_activity as
select m.created_at::date as day, count(*) as messages, count(distinct m.conversation_id) as active_conversations,
       count(distinct m.sender_id) as active_senders
  from messages m group by 1;
comment on view assistant.message_activity is 'Private messages, counted per day only (no text, not who talks to whom).';

create or replace view assistant.coach_usage as
select cs.created_at, cs.coach, cs.language, cs.target_role, cs.minutes, cs.status
  from coach_sessions cs;
comment on view assistant.coach_usage is 'Interview Coach practice sessions, one row each, without who practised (sessions are private).';
comment on column assistant.coach_usage.status is 'active, finished or abandoned';

create or replace view assistant.reports as
select rp.id as report_id, rp.target_type::text as target_type, rp.reason, rp.status::text as status,
       rp.reviewed_by is not null as reviewed, rp.created_at
  from reports rp;
comment on view assistant.reports is 'Content reports for moderation: open, dismissed or actioned.';

-- ───────────── The read-only role ─────────────
-- No password here: the deployment gives it one (ASSISTANT_DATABASE_URL in the AI service), outside git.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'assistant_reader') then
    create role assistant_reader nologin noinherit connection limit 3;
  end if;
end $$;
alter role assistant_reader set default_transaction_read_only = on;
alter role assistant_reader set statement_timeout = '3s';
alter role assistant_reader set idle_in_transaction_session_timeout = '10s';
alter role assistant_reader set search_path = assistant;

revoke all on schema assistant from public;
revoke all on all tables in schema assistant from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on all tables in schema assistant from anon, authenticated';
  end if;
end $$;
grant usage on schema assistant to assistant_reader;
grant select on all tables in schema assistant to assistant_reader;
