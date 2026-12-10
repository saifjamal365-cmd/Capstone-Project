-- Example Q&A content for demos and the defense, so "Similar questions" has questions to compare.
-- Every question and answer is written by the demo accounts ("Demo Student", "Demo Intern", "Demo Graduate").
-- LOCAL database only. Real members are never touched. Safe to run again: a question that already exists is skipped.
--
-- Run (Docker + local Supabase running):
--   docker exec -i supabase_db_nextstep psql -U postgres -v ON_ERROR_STOP=1 < backend/supabase/demo/demo_questions.sql
begin;

create temp table demo on commit drop as
  select id, full_name from profiles where full_name like 'Demo %' and auth_user_id is not null;

-- asker, days ago, anonymous, title, details, tags
create temp table demo_q (asker text, days int, anon boolean, title text, body text, tags text[]) on commit drop;
insert into demo_q values
  ('Demo Student', 30, false, 'When should I start applying for summer internships?',
   'I am in my third year. Is January too early or too late?', '{internships}'),
  ('Demo Student', 28, true,  'Do companies in Jordan pay interns?', null, '{internships}'),
  ('Demo Intern',  27, false, 'What technical questions are asked in a junior data analyst interview?',
   'I have an interview next week for a data analyst role.', '{interviews,data science}'),
  ('Demo Student', 25, false, 'How do I prepare for my first software engineering interview?', null, '{interviews,software}'),
  ('Demo Student', 24, false, 'Should I learn Power BI or Tableau first?', null, '{data science,skills}'),
  ('Demo Intern',  22, false, 'Which certificates help a cyber security graduate get hired?', null, '{cyber security,skills}'),
  ('Demo Student', 21, false, 'Is it worth learning cloud (AWS or Azure) while still studying?', null, '{cloud,skills}'),
  ('Demo Intern',  19, true,  'What salary can a fresh graduate expect in Jordan?', null, '{career}'),
  ('Demo Student', 18, false, 'Is it better to work at a startup or a big company for the first job?', null, '{career}'),
  ('Demo Student', 16, false, 'How can I move from civil engineering to data analysis?',
   'I like my major but I enjoy working with data more.', '{career,data science}'),
  ('Demo Intern',  15, false, 'Can I work remotely for companies outside Jordan after graduating?', null, '{career,remote}'),
  ('Demo Student', 13, false, 'What kind of graduation project impresses employers?', null, '{projects}'),
  ('Demo Student', 12, false, 'How do I build a portfolio on GitHub with no work experience?', null, '{projects,portfolio}'),
  ('Demo Intern',  10, false, 'Should I do a master''s degree right after graduation?', null, '{further study}'),
  ('Demo Student',  9, false, 'How do I write a good LinkedIn headline as a student?', null, '{linkedin}'),
  ('Demo Student',  7, true,  'How do I balance a part-time job with my studies?', null, '{student life}'),
  ('Demo Student',  6, false, 'Which programming language should a first-year student learn?', null, '{skills,software}'),
  ('Demo Intern',   4, false, 'How can I find a mentor in the AI field?', null, '{mentoring,data science}'),
  ('Demo Student',  2, false, 'What do recruiters look for in a fresh graduate''s profile?', null, '{career}'),
  -- Close to earlier questions on purpose, as happens in real forums: these show "Related questions"
  ('Demo Intern',  26, false, 'How can I get my first internship with no experience?', null, '{internships}'),
  ('Demo Student', 20, false, 'What skills do I need to become a data analyst?', null, '{data science,skills}'),
  ('Demo Student', 17, false, 'How do I get ready for a technical interview?', null, '{interviews}'),
  ('Demo Intern',  11, false, 'Is a master''s degree abroad worth it for AI students?', null, '{further study,data science}'),
  ('Demo Student',  8, false, 'Which skills should I learn for a job in cyber security?', null, '{cyber security,skills}'),
  ('Demo Student',  5, false, 'How do I contact a graduate to be my mentor?', null, '{mentoring}');

insert into questions (author_id, title, body, tags, is_anonymous, created_at)
select d.id, q.title, q.body, q.tags, q.anon, now() - make_interval(days => q.days)
  from demo_q q join demo d on d.full_name = q.asker
 where not exists (select 1 from questions x where x.title = q.title);

-- Answers from the demo graduate and intern (some questions stay unanswered on purpose)
create temp table demo_a (title text, who text, body text, accepted boolean) on commit drop;
insert into demo_a values
  ('When should I start applying for summer internships?', 'Demo Graduate',
   'Start in January or February. Many companies fill summer places by April.', true),
  ('Do companies in Jordan pay interns?', 'Demo Intern',
   'Some do and some do not. Ask in the interview, it is a normal question.', false),
  ('What technical questions are asked in a junior data analyst interview?', 'Demo Graduate',
   'Mostly SQL (joins, group by), a small Excel or Power BI task, and explaining one of your projects.', true),
  ('How do I prepare for my first software engineering interview?', 'Demo Graduate',
   'Practise easy coding problems every day and be ready to explain your graduation project clearly.', false),
  ('Should I learn Power BI or Tableau first?', 'Demo Graduate',
   'Power BI. Most job posts in Jordan ask for it, and the ideas carry over to Tableau.', true),
  ('Which certificates help a cyber security graduate get hired?', 'Demo Graduate',
   'Security+ is a good start. CCNA helps for network roles.', false),
  ('Is it better to work at a startup or a big company for the first job?', 'Demo Intern',
   'At a startup you learn many things fast; a big company gives more structure. Both are fine for a first job.', false),
  ('What kind of graduation project impresses employers?', 'Demo Graduate',
   'One that solves a real problem and that you can demo in two minutes.', true),
  ('How do I build a portfolio on GitHub with no work experience?', 'Demo Intern',
   'Put your course projects there with a clear README and screenshots. Two good projects are better than ten small ones.', false),
  ('Which programming language should a first-year student learn?', 'Demo Graduate',
   'Python. It is easy to start with and used in data, AI and automation.', false),
  ('How can I find a mentor in the AI field?', 'Demo Graduate',
   'Open the Mentors page and look at the suggestions, then send a short, specific message.', false),
  ('How can I get my first internship with no experience?', 'Demo Graduate',
   'Show two small projects and apply early. Many first internships come from people you meet at HTU events.', true),
  ('What skills do I need to become a data analyst?', 'Demo Intern',
   'SQL, Excel and Power BI first, then Python. The Path to your goal page shows what HTU analysts list.', false),
  ('Which skills should I learn for a job in cyber security?', 'Demo Graduate',
   'Networking and Linux basics, then security tools. Practice labs help a lot.', false);

insert into answers (question_id, author_id, body, is_accepted)
select q.id, d.id, a.body, a.accepted
  from demo_a a
  join questions q on q.title = a.title
  join demo d on d.full_name = a.who
 where q.author_id in (select id from demo)
   and not exists (select 1 from answers x where x.question_id = q.id and x.body = a.body);

-- The answers above send "new answer" alerts to the demo accounts; start the demo with none
delete from notifications where profile_id in (select id from demo);

commit;

select count(*) as demo_questions from questions where author_id in
  (select id from profiles where full_name like 'Demo %' and auth_user_id is not null);
