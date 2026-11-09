-- Everything the full user portal and admin dashboard need on top of the core schema:
-- verification on sign-up, claiming imported profiles, notifications, Q&A helpers,
-- admin moderation and statistics, live messages and resource file uploads.

-- ───────────── Verification (UC-04, UC-30) ─────────────

-- Members cannot reactivate themselves after an admin suspends them.
create or replace function protect_profile_fields() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user = 'authenticated' and not is_admin() then
    new.role := old.role;
    new.verification := old.verification;
    new.auth_user_id := old.auth_user_id;
    new.is_active := old.is_active;
  end if;
  return new;
end $$;

-- New members: an HTU email is verified straight away; anyone else waits for an admin.
create or replace function set_new_profile_verification() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  email text;
begin
  if new.auth_user_id is not null and not exists (
       select 1 from profiles where auth_user_id = auth.uid() and role = 'admin') then
    select u.email into email from auth.users u where u.id = new.auth_user_id;
    new.verification := case when email ilike '%@htu.edu.jo' then 'verified' else 'pending' end;
    new.role := 'member';
    new.is_active := true;
  end if;
  return new;
end $$;

create trigger profiles_new_verification before insert on profiles
  for each row execute function set_new_profile_verification();

-- Graduates whose HTU email was closed ask for review with a personal email.
create or replace function request_verification(alt_email text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if my_profile_id() is null then raise exception 'not signed in'; end if;
  if alt_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid email'; end if;
  update profiles
     set verified_alt_email = lower(alt_email),
         verification = case when verification = 'verified' then verification else 'pending' end
   where id = my_profile_id();
end $$;

-- ───────────── Claim an imported profile ─────────────
-- A new member who finds their imported (LinkedIn) profile takes it over.
-- The claim is reviewed by an admin (status "flagged") before it counts as verified.
create or replace function claim_profile(target uuid) returns uuid
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if my_profile_id() is not null then raise exception 'you already have a profile'; end if;
  update profiles
     set auth_user_id = auth.uid(), verification = 'flagged', sources = array_append(sources, 'self')
   where id = target and auth_user_id is null;
  if not found then raise exception 'this profile is not available to claim'; end if;
  return target;
end $$;

-- Admin rejects a claim: the profile goes back to unclaimed.
create or replace function reject_claim(target uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admins only'; end if;
  update profiles set auth_user_id = null, verification = 'unverified',
                      sources = array_remove(sources, 'self')
   where id = target and 'linkedin' = any(sources);
end $$;

-- ───────────── Notifications (UC-13) ─────────────
create or replace function notify(target uuid, kind text, msg text, href text) returns void
language sql security definer set search_path = public as $$
  insert into notifications (profile_id, type, content, link)
  select target, kind, msg, href
  where target is not null and target is distinct from my_profile_id();
$$;
revoke execute on function notify(uuid, text, text, text) from public, authenticated;

create or replace function name_of(p uuid) returns text
language sql stable security definer set search_path = public as $$
  select full_name from profiles where id = p
$$;

create or replace function on_new_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare m record;
begin
  for m in select profile_id from conversation_members
           where conversation_id = new.conversation_id and profile_id <> new.sender_id loop
    perform notify(m.profile_id, 'message', name_of(new.sender_id) || ' sent you a message',
                   '/messages/' || new.conversation_id);
  end loop;
  return new;
end $$;
create trigger messages_notify after insert on messages for each row execute function on_new_message();

create or replace function on_new_answer() returns trigger
language plpgsql security definer set search_path = public as $$
declare q record;
begin
  select author_id, title into q from questions where id = new.question_id;
  perform notify(q.author_id, 'answer', 'New answer to "' || left(q.title, 80) || '"',
                 '/questions/' || new.question_id);
  return new;
end $$;
create trigger answers_notify after insert on answers for each row execute function on_new_answer();

create or replace function on_new_comment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform notify((select author_id from posts where id = new.post_id), 'comment',
                 name_of(new.author_id) || ' commented on your post', '/#post-' || new.post_id);
  return new;
end $$;
create trigger comments_notify after insert on post_comments for each row execute function on_new_comment();

create or replace function on_referral_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'offered' then
      perform notify(new.requester_id, 'referral', name_of(new.referrer_id) || ' offered you a referral', '/referrals');
    else
      perform notify(new.referrer_id, 'referral', name_of(new.requester_id) || ' asked you for a referral', '/referrals');
    end if;
  elsif new.status is distinct from old.status then
    perform notify(case when my_profile_id() = new.referrer_id then new.requester_id else new.referrer_id end,
                   'referral', 'Referral ' || new.status::text || ' by ' || name_of(my_profile_id()), '/referrals');
  end if;
  return new;
end $$;
create trigger referrals_notify after insert or update on referrals for each row execute function on_referral_change();

create or replace function on_new_rsvp() returns trigger
language plpgsql security definer set search_path = public as $$
declare e record;
begin
  select created_by, title into e from events where id = new.event_id;
  perform notify(e.created_by, 'event', name_of(new.profile_id) || ' is going to ' || e.title, '/events/' || new.event_id);
  return new;
end $$;
create trigger rsvps_notify after insert on event_rsvps for each row execute function on_new_rsvp();

-- Mark all my notifications as read.
create or replace function mark_notifications_read() returns void
language sql security definer set search_path = public as $$
  update notifications set is_read = true where profile_id = my_profile_id() and not is_read;
$$;

-- ───────────── Messaging (UC-08, UC-09) ─────────────
-- Inbox in one call: each conversation with the other person, last message and unread flag.
create or replace function my_inbox()
returns table (conversation_id uuid, other_id uuid, other_name text, other_headline text,
               last_body text, last_at timestamptz, last_sender uuid, unread boolean)
language sql stable security definer set search_path = public as $$
  select c.conversation_id, o.profile_id, p.full_name, p.headline, m.body, m.created_at, m.sender_id,
         (m.created_at is not null and m.sender_id <> c.profile_id
          and (c.last_read_at is null or m.created_at > c.last_read_at))
  from conversation_members c
  join conversation_members o on o.conversation_id = c.conversation_id and o.profile_id <> c.profile_id
  join profiles p on p.id = o.profile_id
  left join lateral (select body, created_at, sender_id from messages
                     where conversation_id = c.conversation_id order by created_at desc limit 1) m on true
  where c.profile_id = my_profile_id()
  order by coalesce(m.created_at, now()) desc;
$$;

create or replace function mark_conversation_read(conv uuid) returns void
language sql security definer set search_path = public as $$
  update conversation_members set last_read_at = now()
  where conversation_id = conv and profile_id = my_profile_id();
$$;

-- Live updates for open chats and the notification bell (Supabase Realtime keeps RLS).
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table messages, notifications;
  end if;
end $$;

-- ───────────── Q&A (UC-10, UC-11, UC-12) ─────────────
-- The question's author marks the answer that helped (answers are otherwise edited only by their author).
create or replace function accept_answer(answer uuid) returns void
language plpgsql security definer set search_path = public as $$
declare q uuid;
begin
  select a.question_id into q from answers a join questions qq on qq.id = a.question_id
   where a.id = answer and qq.author_id = my_profile_id();
  if q is null then raise exception 'only the person who asked can accept an answer'; end if;
  update answers set is_accepted = (id = answer) where question_id = q;
end $$;

-- "Did I ask this?" without revealing anonymous authors to anyone else.
create or replace function i_asked(q uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from questions where id = q and author_id = my_profile_id())
$$;

-- ───────────── Admin (UC-31, UC-32, UC-33) ─────────────
-- Admins can open messages that were reported, and remove them.
create policy "admins read reported messages" on messages for select to authenticated
  using (is_admin() and exists (select 1 from reports r where r.target_type = 'message' and r.target_id = messages.id));
create policy "admins delete reported messages" on messages for delete to authenticated
  using (is_admin());
create policy "admins delete comments" on post_comments for delete to authenticated using (is_admin());

create or replace function admin_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admins only'; end if;
  return jsonb_build_object(
    'profiles_by_stage', (select jsonb_object_agg(stage, n) from (select stage, count(*) n from profiles group by stage) s),
    'members',           (select count(*) from profiles where auth_user_id is not null),
    'imported',          (select count(*) from profiles where auth_user_id is null),
    'verified',          (select count(*) from profiles where verification = 'verified'),
    'waiting_review',    (select count(*) from profiles where verification in ('pending', 'flagged') and auth_user_id is not null),
    'suspended',         (select count(*) from profiles where not is_active),
    'posts',             (select count(*) from posts),
    'questions',         (select count(*) from questions),
    'answers',           (select count(*) from answers),
    'messages',          (select count(*) from messages),
    'events',            (select count(*) from events),
    'resources',         (select count(*) from resources),
    'referrals',         (select count(*) from referrals),
    'open_reports',      (select count(*) from reports where status = 'open'),
    'majors',            (select jsonb_agg(jsonb_build_object('major', major, 'n', n) order by n desc)
                          from (select coalesce(major, 'Unknown') major, count(*) n from profiles group by 1) m),
    'signups_by_week',   (select coalesce(jsonb_agg(jsonb_build_object('week', w, 'n', n) order by w), '[]')
                          from (select date_trunc('week', created_at)::date w, count(*) n from profiles
                                where auth_user_id is not null and created_at > now() - interval '12 weeks'
                                group by 1) x),
    'activity_by_week',  (select coalesce(jsonb_agg(jsonb_build_object('week', w, 'n', n) order by w), '[]')
                          from (select date_trunc('week', t)::date w, count(*) n from (
                                  select created_at t from posts union all select created_at from questions
                                  union all select created_at from answers union all select created_at from messages) a
                                where t > now() - interval '12 weeks' group by 1) y)
  );
end $$;

-- ───────────── Resource files (UC-21) ─────────────
-- Allowed file types and size are enforced by Storage itself.
do $$ begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('resources', 'resources', true, 10485760, array[
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'image/png', 'image/jpeg', 'text/plain'])
    on conflict (id) do nothing;

    execute $p$create policy "members upload resource files" on storage.objects for insert to authenticated
      with check (bucket_id = 'resources' and (storage.foldername(name))[1] = public.my_profile_id()::text)$p$;
    execute $p$create policy "owners delete resource files" on storage.objects for delete to authenticated
      using (bucket_id = 'resources' and ((storage.foldername(name))[1] = public.my_profile_id()::text or public.is_admin()))$p$;
  end if;
end $$;
