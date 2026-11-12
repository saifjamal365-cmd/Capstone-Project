-- Put the four demo accounts ("Demo Student", "Demo Intern", "Demo Graduate", "Demo Admin") back to a clean,
-- presentable state before a demo or the defense. LOCAL database only. Real members are never touched.
--
-- Run (Docker + local Supabase running):
--   docker exec -i supabase_db_nextstep psql -U postgres -v ON_ERROR_STOP=1 < backend/supabase/demo/reset_demo.sql
begin;

create temp table demo on commit drop as
  select id, full_name from profiles where full_name like 'Demo %' and auth_user_id is not null;

-- 1. Each demo account shows its own stage, active and not restricted
update profiles p set stage = case d.full_name when 'Demo Student' then 'student'::user_stage
                                               when 'Demo Intern'  then 'intern'::user_stage
                                               else 'graduate'::user_stage end,
                      is_active = true, restricted = false
  from demo d where p.id = d.id;
delete from milestones where profile_id in (select id from demo) and type = 'stage_change';

-- 2. Chats: remove the ones that only demo accounts (or imported, not-yet-joined people) are in
delete from conversations c
 where not exists (select 1 from conversation_members m join profiles p on p.id = m.profile_id
                    where m.conversation_id = c.id and p.auth_user_id is not null
                      and p.id not in (select id from demo));

-- 3. Test posts and old notifications
delete from posts where author_id in (select id from demo) and body ilike 'test%';
delete from notifications where profile_id in (select id from demo);

-- 4. One clean example chat: a student asks a graduate for advice
with s as (select id from demo where full_name = 'Demo Student'),
     g as (select id from demo where full_name = 'Demo Graduate'),
     c as (insert into conversations default values returning id),
     m as (insert into conversation_members (conversation_id, profile_id)
           select c.id, s.id from c, s union all select c.id, g.id from c, g)
insert into messages (conversation_id, sender_id, body, created_at)
select c.id, s.id, 'Hi! I am a Data Science student at HTU. How did you get your first internship?', now() - interval '20 minutes' from c, s
union all
select c.id, g.id, 'Hi! I applied in March with two small projects on GitHub. Happy to look at your portfolio, send me the link.', now() - interval '12 minutes' from c, g
union all
select c.id, s.id, 'Thank you! I will share it today.', now() - interval '5 minutes' from c, s;

commit;

select full_name, stage from profiles where id in (select id from profiles where full_name like 'Demo %') order by full_name;
