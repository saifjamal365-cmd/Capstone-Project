-- Made-up data for the website tests (frontend/e2e). It is loaded into a FRESH local database only: the GitHub
-- Actions run (.github/workflows/ci.yml) starts an empty Supabase, applies the migrations, then this file.
-- Every person here is invented; no imported data is used in tests.
--
-- Sign-ins (the same local-only test passwords as in frontend/.env.example):
--   demo.student@nextstep.test, demo.intern@nextstep.test, demo.graduate@nextstep.test  /  LocalDemo-2026
--   demo.admin@nextstep.test                                                            /  LocalAdmin-2026
begin;

-- ───────────── Sign-in accounts ─────────────
create temp table seed_users (id uuid, email text, password text) on commit drop;
insert into seed_users values
  ('a0000000-0000-4000-8000-000000000001', 'demo.student@nextstep.test',  'LocalDemo-2026'),
  ('a0000000-0000-4000-8000-000000000002', 'demo.intern@nextstep.test',   'LocalDemo-2026'),
  ('a0000000-0000-4000-8000-000000000003', 'demo.graduate@nextstep.test', 'LocalDemo-2026'),
  ('a0000000-0000-4000-8000-000000000004', 'demo.admin@nextstep.test',    'LocalAdmin-2026');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                        confirmation_token, email_change, email_change_token_new, recovery_token)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email,
       extensions.crypt(password, extensions.gen_salt('bf')), now(),
       '{"provider": "email", "providers": ["email"]}', '{}', now(), now(), '', '', '', ''
  from seed_users;

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), id, id::text, jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true),
       'email', now(), now(), now()
  from seed_users;

-- ───────────── Profiles: the four demo accounts and eight invented members ─────────────
insert into profiles (id, auth_user_id, full_name, headline, bio, stage, major, graduation_year, career_goal,
                      target_roles, open_to_mentor, seeking_mentor, mentor_topics, verification)
values
  ('b0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Demo Student',
   'Data Science & AI student at HTU | Python, SQL', 'Second-year student who likes data projects.', 'student',
   'Data Science and Artificial Intelligence', 2028, 'Become a data scientist in fintech', '{"Data Scientist"}',
   false, true, '{}', 'verified'),
  ('b0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000002', 'Demo Intern',
   'Software engineering intern', null, 'intern', 'Computer Science', 2027, 'Work as a backend developer',
   '{"Software Engineer"}', false, true, '{}', 'verified'),
  ('b0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000003', 'Demo Graduate',
   'Data Analyst | HTU graduate', 'Happy to help students with their first internship.', 'graduate',
   'Data Science and Artificial Intelligence', 2024, null, '{}', true, false, '{"internships","career advice"}',
   'verified'),
  ('b0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000004', 'Demo Admin',
   'HTU NEXTSTEP team', null, 'graduate', null, null, null, '{}', false, false, '{}', 'verified');
update profiles set role = 'admin' where id = 'b0000000-0000-4000-8000-000000000004';
-- the insert rule sets new sign-ins to "pending" unless they use an HTU email; the demo accounts are verified
update profiles set verification = 'verified' where id::text like 'b0000000-%';

insert into profiles (id, full_name, headline, stage, major, graduation_year, open_to_mentor, mentor_topics, sources)
values
  ('c0000000-0000-4000-8000-000000000001', 'Lina Sample',  'Data Scientist at Sample Bank', 'graduate',
   'Data Science and Artificial Intelligence', 2023, true, '{"internships","data science"}', '{other}'),
  ('c0000000-0000-4000-8000-000000000002', 'Omar Sample',  'Machine Learning Engineer at Sample AI', 'graduate',
   'Data Science and Artificial Intelligence', 2022, true, '{"career advice"}', '{other}'),
  ('c0000000-0000-4000-8000-000000000003', 'Rania Sample', 'Software Engineer at Sample Soft', 'graduate',
   'Computer Science', 2021, true, '{"interviews"}', '{other}'),
  ('c0000000-0000-4000-8000-000000000004', 'Yazan Sample', 'Cybersecurity Analyst at Sample Telecom', 'graduate',
   'Cyber Security', 2023, false, '{}', '{other}'),
  ('c0000000-0000-4000-8000-000000000005', 'Dana Sample',  'Electrical Engineer at Sample Energy', 'graduate',
   'Electrical Engineering', 2020, true, '{"internships"}', '{other}'),
  ('c0000000-0000-4000-8000-000000000006', 'Fadi Sample',  'Data Analyst intern', 'intern',
   'Data Science and Artificial Intelligence', 2026, false, '{}', '{other}'),
  ('c0000000-0000-4000-8000-000000000007', 'Hala Sample',  'Computer Science student', 'student',
   'Computer Science', 2027, false, '{}', '{other}'),
  ('c0000000-0000-4000-8000-000000000008', 'Samer Sample', 'Game developer', 'graduate',
   'Game Design and Development', 2022, false, '{}', '{other}');

-- ───────────── Skills, companies and jobs ─────────────
insert into skills (name) values
  ('Python'), ('SQL'), ('Machine Learning'), ('Power BI'), ('Data Analysis'), ('Java'), ('React'),
  ('Network Security'), ('MATLAB'), ('Unity')
on conflict (name) do nothing;

insert into profile_skills (profile_id, skill_id)
select p.id::uuid, s.id
  from (values
    ('b0000000-0000-4000-8000-000000000001', 'Python'), ('b0000000-0000-4000-8000-000000000001', 'SQL'),
    ('b0000000-0000-4000-8000-000000000002', 'Java'),   ('b0000000-0000-4000-8000-000000000002', 'React'),
    ('b0000000-0000-4000-8000-000000000003', 'SQL'),    ('b0000000-0000-4000-8000-000000000003', 'Power BI'),
    ('b0000000-0000-4000-8000-000000000003', 'Data Analysis'),
    ('c0000000-0000-4000-8000-000000000001', 'Python'), ('c0000000-0000-4000-8000-000000000001', 'Machine Learning'),
    ('c0000000-0000-4000-8000-000000000001', 'SQL'),
    ('c0000000-0000-4000-8000-000000000002', 'Python'), ('c0000000-0000-4000-8000-000000000002', 'Machine Learning'),
    ('c0000000-0000-4000-8000-000000000003', 'Java'),   ('c0000000-0000-4000-8000-000000000003', 'React'),
    ('c0000000-0000-4000-8000-000000000004', 'Network Security'),
    ('c0000000-0000-4000-8000-000000000005', 'MATLAB'),
    ('c0000000-0000-4000-8000-000000000006', 'Power BI'), ('c0000000-0000-4000-8000-000000000006', 'Data Analysis'),
    ('c0000000-0000-4000-8000-000000000007', 'Java'),
    ('c0000000-0000-4000-8000-000000000008', 'Unity')
  ) as p (id, skill)
  join skills s on s.name = p.skill;

insert into companies (name) values ('Sample Bank'), ('Sample AI'), ('Sample Soft'), ('Sample Telecom'), ('Sample Energy')
on conflict (name) do nothing;

insert into experiences (profile_id, company_id, title, type, start_date)
select p.id::uuid, c.id, p.title, p.kind::experience_type, p.started::date
  from (values
    ('c0000000-0000-4000-8000-000000000001', 'Sample Bank',    'Data Scientist',            'job',        '2023-09-01'),
    ('c0000000-0000-4000-8000-000000000002', 'Sample AI',      'Machine Learning Engineer', 'job',        '2022-10-01'),
    ('c0000000-0000-4000-8000-000000000003', 'Sample Soft',    'Software Engineer',         'job',        '2021-08-01'),
    ('c0000000-0000-4000-8000-000000000004', 'Sample Telecom', 'Cybersecurity Analyst',     'job',        '2023-07-01'),
    ('c0000000-0000-4000-8000-000000000005', 'Sample Energy',  'Electrical Engineer',       'job',        '2020-09-01'),
    ('c0000000-0000-4000-8000-000000000006', 'Sample Bank',    'Data Analyst Intern',       'internship', '2026-06-01'),
    ('b0000000-0000-4000-8000-000000000003', 'Sample Bank',    'Data Analyst',              'job',        '2024-08-01')
  ) as p (id, company, title, kind, started)
  join companies c on c.name = p.company;

-- ───────────── Q&A, an event, a resource and one chat ─────────────
insert into questions (id, author_id, title, body, tags, created_at) values
  ('d0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001',
   'How can I get a data internship as a second-year student?', 'I know Python and SQL.', '{"internships","data science"}',
   now() - interval '3 days'),
  ('d0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002',
   'Which programming language should a first-year student learn?', null, '{"skills"}', now() - interval '2 days');
insert into answers (question_id, author_id, body) values
  ('d0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000003',
   'Build two small projects, put them on GitHub and apply early in the spring.');

insert into events (created_by, title, description, starts_at, location)
values ('b0000000-0000-4000-8000-000000000004', 'Career day at HTU', 'Meet graduates and companies.',
        now() + interval '14 days', 'HTU campus');

insert into resources (uploaded_by, title, category, link)
values ('b0000000-0000-4000-8000-000000000003', 'How to write a good LinkedIn headline', 'Career', 'https://example.com/headline');

with c as (insert into conversations default values returning id)
insert into conversation_members (conversation_id, profile_id)
select c.id, p from c, unnest(array['b0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000003']::uuid[]) p;
insert into messages (conversation_id, sender_id, body, created_at)
select m.conversation_id, 'b0000000-0000-4000-8000-000000000003',
       'Hi! Happy to look at your portfolio, send me the link.', now() - interval '10 minutes'
  from conversation_members m where m.profile_id = 'b0000000-0000-4000-8000-000000000001' limit 1;

commit;
