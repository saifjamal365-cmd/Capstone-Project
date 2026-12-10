-- Fields that imported LinkedIn data cannot give us.
-- Each person fills these in when they claim their profile (first sign-in).
-- Needed for Smart Mentor Suggestions (UC-15) and career analysis.

alter table profiles
  add column career_goal     text,                                  -- e.g. "Become a data scientist in fintech"
  add column target_roles    text[] not null default '{}',          -- e.g. {"Data Scientist","ML Engineer"}
  add column open_to_mentor  boolean not null default false,        -- willing to mentor others
  add column seeking_mentor  boolean not null default false,        -- looking for a mentor
  add column mentor_topics   text[] not null default '{}';          -- e.g. {"internships","career advice","interview prep"}

-- Mentor engine looks up willing mentors often.
create index profiles_open_to_mentor on profiles (open_to_mentor) where open_to_mentor;
