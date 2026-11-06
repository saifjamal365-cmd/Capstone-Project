-- Security tests: run after the migrations. Each check raises an error if it fails.
\set ON_ERROR_STOP on
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b'), ('00000000-0000-0000-0000-00000000000c');
insert into profiles (id, auth_user_id, full_name, stage) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Student A', 'student'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Graduate B', 'graduate'),
  ('10000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000c', 'Outsider C', 'intern');
insert into profiles (full_name, linkedin_url, sources) values ('Imported D', 'https://linkedin.com/in/d', '{linkedin}');

set role authenticated;

-- A starts a chat with B and sends a message
set test.uid = '00000000-0000-0000-0000-00000000000a';
select start_conversation('10000000-0000-0000-0000-00000000000b') as conv \gset
insert into messages (conversation_id, sender_id, body) values (:'conv', my_profile_id(), 'Hi, how did you get your job?');
-- same pair reuses the same conversation
select set_config('my.conv', :'conv', false) \g /dev/null
do $$ begin if start_conversation('10000000-0000-0000-0000-00000000000b') <> current_setting('my.conv')::uuid then raise exception 'FAIL: conversation not reused'; end if; end $$;

-- A asks an anonymous question
insert into questions (author_id, title, is_anonymous) values (my_profile_id(), 'Is the Aspire internship paid?', true);
-- A tries to make themself admin + verified: must be ignored
update profiles set role = 'admin', verification = 'verified', headline = 'AI student' where id = my_profile_id();
do $$ begin
  if (select role from profiles where id = my_profile_id()) <> 'member' then raise exception 'FAIL: self-promotion to admin'; end if;
  if (select verification from profiles where id = my_profile_id()) <> 'unverified' then raise exception 'FAIL: self-verify'; end if;
  if (select headline from profiles where id = my_profile_id()) <> 'AI student' then raise exception 'FAIL: normal edit blocked'; end if;
end $$;

-- B (in the chat) can read the message; C (outsider) cannot
set test.uid = '00000000-0000-0000-0000-00000000000b';
do $$ begin if (select count(*) from messages) <> 1 then raise exception 'FAIL: member cannot read chat'; end if; end $$;
set test.uid = '00000000-0000-0000-0000-00000000000c';
do $$ begin if (select count(*) from messages) <> 0 then raise exception 'FAIL: outsider reads private chat'; end if; end $$;
-- C cannot post a message into the A/B chat (database must refuse)
do $$ begin
  insert into messages (conversation_id, sender_id, body) values (current_setting('my.conv')::uuid, my_profile_id(), 'spam');
  raise exception 'FAIL: outsider wrote to chat';
exception when insufficient_privilege then null;
end $$;
-- C sees the anonymous question without its author, and cannot read the base row
do $$ begin
  if (select count(*) from questions_public where author_id is null) <> 1 then raise exception 'FAIL: anonymous question view'; end if;
  if (select count(*) from questions) <> 0 then raise exception 'FAIL: anonymous author exposed'; end if;
end $$;
-- C cannot edit someone else's profile
update profiles set full_name = 'hacked' where id = '10000000-0000-0000-0000-00000000000a';
do $$ begin if exists (select 1 from profiles where full_name = 'hacked') then raise exception 'FAIL: edited another profile'; end if; end $$;
-- Imported (unclaimed) profiles are visible in search
do $$ begin if not exists (select 1 from profiles where full_name = 'Imported D') then raise exception 'FAIL: imported profile hidden'; end if; end $$;

reset role;
-- Stage change creates a timeline milestone
update profiles set stage = 'intern' where id = '10000000-0000-0000-0000-00000000000a';
do $$ begin if not exists (select 1 from milestones where title = 'Became an intern') then raise exception 'FAIL: stage milestone'; end if; end $$;

select 'ALL SECURITY TESTS PASSED' as result;
