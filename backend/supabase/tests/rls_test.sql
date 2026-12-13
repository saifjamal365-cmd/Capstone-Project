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
  if (select verification from profiles where id = my_profile_id()) = 'verified' then raise exception 'FAIL: self-verify'; end if;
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

-- ───── Platform features ─────
set role authenticated;
-- B got a notification for A's message; C cannot see B's notifications
set test.uid = '00000000-0000-0000-0000-00000000000b';
do $$ begin if not exists (select 1 from notifications where type = 'message') then raise exception 'FAIL: message notification'; end if; end $$;
set test.uid = '00000000-0000-0000-0000-00000000000c';
do $$ begin if exists (select 1 from notifications) then raise exception 'FAIL: read other notifications'; end if; end $$;
-- members cannot call notify() directly
do $$ begin
  begin perform notify('10000000-0000-0000-0000-00000000000a', 'x', 'spam', null); raise exception 'FAIL: notify callable';
  exception when insufficient_privilege then null; end;
end $$;
-- a member who already has a profile cannot claim an imported one
do $$ begin
  begin perform claim_profile((select id from profiles where full_name = 'Imported D')); raise exception 'FAIL: double claim';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
-- members cannot read admin statistics
do $$ begin
  begin perform admin_stats(); raise exception 'FAIL: stats open to members';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
reset role;
-- a brand-new user claims Imported D: the profile is theirs but waits for admin review
insert into auth.users values ('00000000-0000-0000-0000-00000000000d', 'd@example.com');
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000d';
select claim_profile((select id from profiles where full_name = 'Imported D')) \g /dev/null
do $$ begin
  if (select verification from profiles where id = my_profile_id()) <> 'flagged' then raise exception 'FAIL: claim not flagged'; end if;
end $$;
reset role;
-- a suspended member cannot reactivate themself
update profiles set is_active = false where id = '10000000-0000-0000-0000-00000000000c';
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000c';
-- (now refused outright, since a suspended member can no longer write at all; before, the change was ignored)
do $$ begin
  update profiles set is_active = true where id = '10000000-0000-0000-0000-00000000000c';
exception when insufficient_privilege then null; end $$;
reset role;
do $$ begin if (select is_active from profiles where id = '10000000-0000-0000-0000-00000000000c') then raise exception 'FAIL: self-reactivation'; end if; end $$;
-- while suspended, C is locked out of the database (not only the website): no reading, no writing
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000c';
do $$ begin
  if exists (select 1 from posts) or exists (select 1 from questions_public) then raise exception 'FAIL: suspended member reads content'; end if;
  if exists (select 1 from profiles where id <> '10000000-0000-0000-0000-00000000000c') then raise exception 'FAIL: suspended member reads profiles'; end if;
  if not exists (select 1 from profiles where id = '10000000-0000-0000-0000-00000000000c') then raise exception 'FAIL: suspended member cannot see own profile (needed for the notice)'; end if;
end $$;
do $$ begin
  insert into posts (author_id, body) values ('10000000-0000-0000-0000-00000000000c', 'posting while suspended');
  raise exception 'FAIL: suspended member posted';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform start_conversation('10000000-0000-0000-0000-00000000000a');
  raise exception 'FAIL: suspended member started a chat';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end $$;
reset role;
-- an admin lifts the suspension (the later tests use C as a normal member)
update profiles set is_active = true where id = '10000000-0000-0000-0000-00000000000c';

-- UC-05: B restricts their profile. A (who has a chat with B) still sees it in full; C (no chat) does not.
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000b';
update profiles set restricted = true where id = my_profile_id();
set test.uid = '00000000-0000-0000-0000-00000000000a';
do $$ begin if not can_see_full_profile('10000000-0000-0000-0000-00000000000b') then raise exception 'FAIL: chat partner blocked'; end if; end $$;
set test.uid = '00000000-0000-0000-0000-00000000000c';
do $$ begin if can_see_full_profile('10000000-0000-0000-0000-00000000000b') then raise exception 'FAIL: restricted profile shown'; end if; end $$;
set test.uid = '00000000-0000-0000-0000-00000000000b';
do $$ begin if not can_see_full_profile(my_profile_id()) then raise exception 'FAIL: owner blocked'; end if; end $$;
reset role;

-- The database itself keeps restricted details and private emails hidden (not only the profile page).
insert into skills (name) values ('Restricted skill') on conflict do nothing;
insert into experiences (profile_id, title, type) values ('10000000-0000-0000-0000-00000000000b', 'Hidden job', 'job');
insert into profile_skills (profile_id, skill_id) select '10000000-0000-0000-0000-00000000000b', id from skills where name = 'Restricted skill';
update profiles set bio = 'Hidden about', verified_alt_email = 'b.personal@example.com', university_email = 'b@htu.edu.jo'
 where id = '10000000-0000-0000-0000-00000000000b';
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000c';
do $$ begin
  if exists (select 1 from experiences where profile_id = '10000000-0000-0000-0000-00000000000b') then raise exception 'FAIL: restricted experience readable'; end if;
  if exists (select 1 from profile_skills where profile_id = '10000000-0000-0000-0000-00000000000b') then raise exception 'FAIL: restricted skills readable'; end if;
  if exists (select 1 from profile_private(array['10000000-0000-0000-0000-00000000000b']::uuid[])) then raise exception 'FAIL: restricted details readable'; end if;
end $$;
do $$ begin
  perform verified_alt_email from profiles where id = '10000000-0000-0000-0000-00000000000b';
  raise exception 'FAIL: member reads another member''s personal email';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform bio from profiles limit 1;
  raise exception 'FAIL: member reads profile details straight from the table';
exception when insufficient_privilege then null; end $$;
set test.uid = '00000000-0000-0000-0000-00000000000a';
do $$ begin
  if not exists (select 1 from experiences where profile_id = '10000000-0000-0000-0000-00000000000b') then raise exception 'FAIL: chat partner misses experience'; end if;
  if (select bio from profile_private(array['10000000-0000-0000-0000-00000000000b']::uuid[])) is distinct from 'Hidden about' then raise exception 'FAIL: chat partner misses details'; end if;
  if (select coalesce(university_email, verified_alt_email) from profile_private(array['10000000-0000-0000-0000-00000000000b']::uuid[])) is not null then raise exception 'FAIL: emails shown to another member'; end if;
end $$;
set test.uid = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  if (select verified_alt_email from profile_private()) is distinct from 'b.personal@example.com' then raise exception 'FAIL: owner cannot read own email'; end if;
  update profiles set university_email = 'fake@htu.edu.jo' where id = my_profile_id();
  if (select university_email from profile_private()) <> 'b@htu.edu.jo' then raise exception 'FAIL: member changed university email'; end if;
end $$;
reset role;

-- Updates change only what the feature needs: no swapping who sent a connection request,
-- and only the person asked can accept a referral.
insert into connections (requester_id, addressee_id) values ('10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000c');
insert into referrals (id, requester_id, referrer_id, position, note) values
  ('40000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000b', 'Data analyst', 'Please refer me');
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000c';
update connections set requester_id = '10000000-0000-0000-0000-00000000000b', status = 'accepted' where addressee_id = my_profile_id();
reset role;
do $$ begin
  if not exists (select 1 from connections where requester_id = '10000000-0000-0000-0000-00000000000a' and addressee_id = '10000000-0000-0000-0000-00000000000c' and status = 'accepted')
    then raise exception 'FAIL: connection answer lost'; end if;
  if exists (select 1 from connections where requester_id = '10000000-0000-0000-0000-00000000000b') then raise exception 'FAIL: connection sender swapped'; end if;
end $$;
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000a';
do $$ begin
  update referrals set status = 'accepted' where id = '40000000-0000-0000-0000-00000000000a';
  raise exception 'FAIL: asker accepted own referral request';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end $$;
set test.uid = '00000000-0000-0000-0000-00000000000b';
update referrals set status = 'accepted', position = 'CEO' where id = '40000000-0000-0000-0000-00000000000a';
reset role;
do $$ begin
  if (select status::text || '/' || position from referrals where id = '40000000-0000-0000-0000-00000000000a') <> 'accepted/Data analyst'
    then raise exception 'FAIL: referral answer wrong (or position changed)'; end if;
end $$;

-- Signed-out visitors (the public key) read nothing and call nothing.
set role anon;
do $$ begin
  perform 1 from questions_public;
  raise exception 'FAIL: signed-out visitor reads questions';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform name_of('10000000-0000-0000-0000-00000000000b');
  raise exception 'FAIL: signed-out visitor looks up names';
exception when insufficient_privilege then null; end $$;
reset role;

-- Messages: B reacts to A's message; only A can edit or delete it; outsider C can neither react nor see reactions.
select id as amsg from messages where body = 'Hi, how did you get your job?' \gset
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000b';
select toggle_reaction(:'amsg', '👍') \g /dev/null
do $$ begin
  if (select count(*) from message_reactions) <> 1 then raise exception 'FAIL: reaction not saved'; end if;
end $$;
do $$ begin
  perform edit_message((select id from messages where body = 'Hi, how did you get your job?'), 'hacked');
  raise exception 'FAIL: edited someone else''s message';
exception when others then
  if sqlerrm like 'FAIL%' then raise; end if;
end $$;
set test.uid = '00000000-0000-0000-0000-00000000000c';
do $$ begin
  if (select count(*) from message_reactions) <> 0 then raise exception 'FAIL: outsider sees reactions'; end if;
  begin
    perform toggle_reaction((select id from messages limit 1), '👍');
    raise exception 'FAIL: outsider reacted';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
end $$;
set test.uid = '00000000-0000-0000-0000-00000000000a';
select edit_message(:'amsg', 'Hi! How did you get your job?') \g /dev/null
select delete_message(:'amsg') \g /dev/null
do $$ begin
  if (select body from messages where deleted_at is not null limit 1) <> '' then raise exception 'FAIL: deleted text kept'; end if;
  if (select count(*) from message_reactions) <> 0 then raise exception 'FAIL: reactions kept on deleted message'; end if;
end $$;
reset role;

-- Editing: only the author can fix their post, only the text changes, and direct updates are closed.
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000a';
insert into posts (author_id, body) values (my_profile_id(), 'Original post');
set test.uid = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  perform edit_my_content('post', (select id from posts where body = 'Original post'), 'hacked');
  raise exception 'FAIL: edited someone else''s post';
exception when others then
  if sqlerrm like 'FAIL%' then raise; end if;
end $$;
set test.uid = '00000000-0000-0000-0000-00000000000a';
update posts set body = 'direct change' where body = 'Original post';
do $$ begin if exists (select 1 from posts where body = 'direct change') then raise exception 'FAIL: direct post update allowed'; end if; end $$;
select edit_my_content('post', (select id from posts where body = 'Original post'), 'Fixed post') \g /dev/null
do $$ begin
  if not exists (select 1 from posts where body = 'Fixed post' and edited_at is not null) then raise exception 'FAIL: own post edit'; end if;
end $$;
reset role;

-- Post attachments: only on your own post, only files from your own folder, size and type rules, at most 4.
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000a';
insert into post_attachments (post_id, path, kind, mime, name, size, position)
  select id, '10000000-0000-0000-0000-00000000000a/p' || n || '.png', 'image', 'image/png', 'photo.png', 1000, n
  from posts, generate_series(1, 4) n where body = 'Fixed post';
do $$ begin
  insert into post_attachments (post_id, path, kind, mime, name, size)
    select id, '10000000-0000-0000-0000-00000000000a/p5.png', 'image', 'image/png', 'p5.png', 10 from posts where body = 'Fixed post';
  raise exception 'FAIL: fifth attachment';
exception when others then if sqlerrm like 'FAIL%' then raise; end if; end $$;
delete from post_attachments where path like '%/p4.png';
do $$ begin
  insert into post_attachments (post_id, path, kind, mime, name, size)
    select id, '10000000-0000-0000-0000-00000000000b/stolen.png', 'image', 'image/png', 's.png', 10 from posts where body = 'Fixed post';
  raise exception 'FAIL: attached a file from another member''s folder';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into post_attachments (post_id, path, kind, mime, name, size)
    select id, '10000000-0000-0000-0000-00000000000a/big.png', 'image', 'image/png', 'big.png', 20000000 from posts where body = 'Fixed post';
  raise exception 'FAIL: picture over 10 MB';
exception when check_violation then null; end $$;
do $$ begin
  insert into post_attachments (post_id, path, kind, mime, name, size)
    select id, '10000000-0000-0000-0000-00000000000a/fake.png', 'image', 'video/mp4', 'fake.png', 10 from posts where body = 'Fixed post';
  raise exception 'FAIL: video saved as a picture';
exception when check_violation then null; end $$;
-- a post can be only pictures (empty text), but not longer than 3000 characters
insert into posts (author_id, body) values ('10000000-0000-0000-0000-00000000000a', '');
do $$ begin
  insert into posts (author_id, body) values ('10000000-0000-0000-0000-00000000000a', repeat('x', 3001));
  raise exception 'FAIL: post over 3000 characters';
exception when check_violation then null; end $$;
set test.uid = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  insert into post_attachments (post_id, path, kind, mime, name, size)
    select id, '10000000-0000-0000-0000-00000000000b/mine.png', 'image', 'image/png', 'm.png', 10 from posts where body = 'Fixed post';
  raise exception 'FAIL: attached a file to someone else''s post';
exception when insufficient_privilege then null; end $$;
delete from post_attachments;
reset role;
do $$ begin
  if (select count(*) from post_attachments) <> 3 then raise exception 'FAIL: attachments wrong (other member deleted, or limit broken)'; end if;
end $$;

-- Career insights: members read the members view only; admins read both; nobody writes from the website.
insert into career_insights (audience, data) values ('members', '{"v": 1}'), ('admin', '{"v": 1, "quality": {}}');
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000c';
do $$ begin
  if (select count(*) from career_insights) <> 1 then raise exception 'FAIL: member does not see exactly the members view'; end if;
  if exists (select 1 from career_insights where audience = 'admin') then raise exception 'FAIL: member reads admin insights'; end if;
end $$;
do $$ begin
  update career_insights set data = '{"fake": true}' where audience = 'members';
  raise exception 'FAIL: member changed insights';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into career_insights (audience, data) values ('admin', '{}');
  raise exception 'FAIL: member wrote insights';
exception when insufficient_privilege then null; end $$;
reset role;
update profiles set role = 'admin' where id = '10000000-0000-0000-0000-00000000000b';
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  if (select count(*) from career_insights) <> 2 then raise exception 'FAIL: admin cannot read admin insights'; end if;
end $$;
reset role;
update profiles set role = 'member' where id = '10000000-0000-0000-0000-00000000000b';

-- Admin Assistant log: only admins read it; nobody writes it from the website.
insert into assistant_log (admin_id, question, tools) values (null, 'Where is someone now?', '[{"tool": "find_person"}]');
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000c';
do $$ begin
  if exists (select 1 from assistant_log) then raise exception 'FAIL: member reads the assistant log'; end if;
end $$;
do $$ begin
  insert into assistant_log (question) values ('fake');
  raise exception 'FAIL: member wrote the assistant log';
exception when insufficient_privilege then null; end $$;
reset role;
update profiles set role = 'admin' where id = '10000000-0000-0000-0000-00000000000b';
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  if (select count(*) from assistant_log) <> 1 then raise exception 'FAIL: admin cannot read the assistant log'; end if;
end $$;
do $$ begin
  delete from assistant_log;
  raise exception 'FAIL: admin deleted the assistant log';
exception when insufficient_privilege then null; end $$;
reset role;
update profiles set role = 'member' where id = '10000000-0000-0000-0000-00000000000b';

-- Interview Coach: a member sees and deletes only their own practice interviews; nobody writes them from the website.
insert into coach_sessions (id, profile_id, coach, language, target_role, minutes) values
  ('30000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'hannah', 'en', 'Data Analyst', 10),
  ('30000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000a', 'noura', 'ar', 'Data Analyst', 5);
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000c';
do $$ begin
  if exists (select 1 from coach_sessions) then raise exception 'FAIL: another member reads my coach sessions'; end if;
end $$;
delete from coach_sessions;
set test.uid = '00000000-0000-0000-0000-00000000000a';
do $$ begin
  if (select count(*) from coach_sessions) <> 2 then raise exception 'FAIL: member cannot read own coach sessions (or another delete went through)'; end if;
end $$;
do $$ begin
  update coach_sessions set report = '{"overall": 100}';
  raise exception 'FAIL: member edited a coach report';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into coach_sessions (profile_id, coach, language, target_role, minutes) values (my_profile_id(), 'troy', 'en', 'Hacker', 5);
  raise exception 'FAIL: member created a coach session';
exception when insufficient_privilege then null; end $$;
delete from coach_sessions where id = '30000000-0000-0000-0000-00000000000b';
do $$ begin
  if (select count(*) from coach_sessions) <> 1 then raise exception 'FAIL: member cannot delete own coach session'; end if;
end $$;
reset role;
update profiles set role = 'admin' where id = '10000000-0000-0000-0000-00000000000b';
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  if exists (select 1 from coach_sessions) then raise exception 'FAIL: admin reads a member''s coach sessions'; end if;
end $$;
reset role;
update profiles set role = 'member' where id = '10000000-0000-0000-0000-00000000000b';

-- Deleting an account: an admin cannot delete themself; a member's profile, sign-in and chats all go.
update profiles set role = 'admin' where id = '10000000-0000-0000-0000-00000000000b';
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  perform delete_my_account();
  raise exception 'FAIL: admin deleted own account';
exception when others then
  if sqlerrm like 'FAIL%' then raise; end if;
end $$;
reset role;
update profiles set role = 'member' where id = '10000000-0000-0000-0000-00000000000b';
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000a';
select delete_my_account() \g /dev/null
reset role;
do $$ begin
  if exists (select 1 from profiles where id = '10000000-0000-0000-0000-00000000000a') then raise exception 'FAIL: profile kept'; end if;
  if exists (select 1 from auth.users where id = '00000000-0000-0000-0000-00000000000a') then raise exception 'FAIL: sign-in kept'; end if;
  if exists (select 1 from posts where body = 'Fixed post') then raise exception 'FAIL: posts kept'; end if;
  if exists (select 1 from post_attachments) then raise exception 'FAIL: attachments kept'; end if;
  if exists (select 1 from conversations) then raise exception 'FAIL: chat kept'; end if;
  if not exists (select 1 from profiles where id = '10000000-0000-0000-0000-00000000000b') then raise exception 'FAIL: other member removed'; end if;
end $$;

-- Admin Assistant views: the reader role gets the "assistant" views only, and private parts stay hidden
insert into questions (author_id, title, is_anonymous)
  values ('10000000-0000-0000-0000-00000000000b', 'Anonymous test question', true);
set role assistant_reader;
do $$ begin
  if (select count(*) from assistant.members) < 1 then raise exception 'FAIL: reader cannot read the members view'; end if;
  if not exists (select 1 from assistant.questions where title = 'Anonymous test question') then raise exception 'FAIL: question missing'; end if;
  if exists (select 1 from assistant.questions where title = 'Anonymous test question' and author_id is not null) then
    raise exception 'FAIL: anonymous author shown'; end if;
  begin perform 1 from public.messages limit 1; raise exception 'FAIL: reader read messages';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.profiles limit 1; raise exception 'FAIL: reader read profiles';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.coach_sessions limit 1; raise exception 'FAIL: reader read coach sessions';
  exception when insufficient_privilege then null; end;
  begin perform 1 from auth.users limit 1; raise exception 'FAIL: reader read sign-ins';
  exception when insufficient_privilege then null; end;
  begin insert into assistant.companies (name) values ('Hack Co'); raise exception 'FAIL: reader wrote through a view';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  begin perform 1 from assistant.members limit 1; raise exception 'FAIL: members can read the assistant views';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'assistant'
              and column_name in ('university_email', 'verified_alt_email', 'auth_user_id', 'avatar_url', 'privacy',
                                  'note', 'transcript', 'notes', 'speech', 'report', 'sender_id', 'profile_id', 'conversation_id')) then
    raise exception 'FAIL: a private column is in the assistant views'; end if;
  if exists (select 1 from information_schema.columns where table_schema = 'assistant' and table_name = 'members'
              and column_name = 'location') then raise exception 'FAIL: member location in the assistant views'; end if;
end $$;

-- Admin Assistant chat history: each admin sees only their own chats; members see nothing; messages are not edited
update profiles set role = 'admin' where id = '10000000-0000-0000-0000-00000000000b';
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000b';
insert into assistant_chats (title) values ('Where is Saif?');
insert into assistant_chat_messages (chat_id, role, content, notes)
  select id, 'assistant', 'I found 4 people named Saif.', 'find_person(name=Saif)' from assistant_chats;
do $$ begin
  if (select admin_id from assistant_chats) <> my_profile_id() then raise exception 'FAIL: chat owner not set'; end if;
  begin
    insert into assistant_chats (admin_id, title) values ('10000000-0000-0000-0000-00000000000c', 'Fake');
    raise exception 'FAIL: admin made a chat for someone else';
  exception when insufficient_privilege then null; end;
  begin
    update assistant_chat_messages set content = 'changed'; raise exception 'FAIL: message edited';
  exception when insufficient_privilege then null; end;
  begin
    update assistant_chats set admin_id = '10000000-0000-0000-0000-00000000000c'; raise exception 'FAIL: chat handed over';
  exception when insufficient_privilege then null; end;
  update assistant_chats set title = 'Saif search';
end $$;
reset role;
update assistant_chats set updated_at = now() - interval '1 day';
set role authenticated;
insert into assistant_chat_messages (chat_id, role, content) select id, 'user', 'Anyone else?' from assistant_chats;
do $$ begin
  if (select updated_at from assistant_chats) < now() - interval '1 hour' then raise exception 'FAIL: chat date not moved'; end if;
end $$;
reset role;
-- another admin (C) cannot see or add to B's chat; as a member C cannot even start one
select set_config('test.chat', (select id::text from assistant_chats), false) \g /dev/null
update profiles set role = 'admin' where id = '10000000-0000-0000-0000-00000000000c';
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000c';
do $$ begin
  if exists (select 1 from assistant_chats) or exists (select 1 from assistant_chat_messages) then
    raise exception 'FAIL: admin reads another admin''s chats'; end if;
  begin
    insert into assistant_chat_messages (chat_id, role, content)
      values (current_setting('test.chat')::uuid, 'user', 'sneaky');
    raise exception 'FAIL: wrote into another admin''s chat';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
update profiles set role = 'member' where id = '10000000-0000-0000-0000-00000000000c';
set role authenticated;
do $$ begin
  begin
    insert into assistant_chats (title) values ('Member chat'); raise exception 'FAIL: member started an assistant chat';
  exception when insufficient_privilege then null; end;
end $$;
set test.uid = '00000000-0000-0000-0000-00000000000b';
reset role;
update profiles set role = 'member' where id = '10000000-0000-0000-0000-00000000000b';
set role authenticated;
do $$ begin
  if exists (select 1 from assistant_chats) then raise exception 'FAIL: a former admin still reads assistant chats'; end if;
end $$;
reset role;
do $$ begin
  if (select title from assistant_chats) <> 'Saif search' then raise exception 'FAIL: chat title not renamed'; end if;
  delete from assistant_chats;
  if exists (select 1 from assistant_chat_messages) then raise exception 'FAIL: messages kept after the chat was deleted'; end if;
end $$;

select 'ALL SECURITY TESTS PASSED' as result;
