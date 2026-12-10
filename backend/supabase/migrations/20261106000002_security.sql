-- NEXTSTEP security: Row Level Security (RLS).
-- Rule of thumb: logged-in members can read community content,
-- but can only change their own rows. Admins can moderate everything.
-- The AI service and import scripts use the service-role key, which skips RLS.

-- ───────────── Helper functions ─────────────
create or replace function my_profile_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from profiles where auth_user_id = auth.uid()
$$;

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where auth_user_id = auth.uid() and role = 'admin')
$$;

create or replace function is_conversation_member(conv uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from conversation_members
                 where conversation_id = conv and profile_id = my_profile_id())
$$;

-- Start (or reuse) a one-to-one conversation with another person.
create or replace function start_conversation(other uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me   uuid := my_profile_id();
  conv uuid;
begin
  if me is null then raise exception 'not signed in'; end if;
  if other = me then raise exception 'cannot message yourself'; end if;

  select a.conversation_id into conv
  from conversation_members a
  join conversation_members b on b.conversation_id = a.conversation_id
  where a.profile_id = me and b.profile_id = other
  limit 1;

  if conv is null then
    insert into conversations default values returning id into conv;
    insert into conversation_members (conversation_id, profile_id) values (conv, me), (conv, other);
  end if;
  return conv;
end $$;

-- ───────────── Turn RLS on everywhere ─────────────
do $$
declare t text;
begin
  foreach t in array array[
    'profiles','companies','experiences','skills','profile_skills','projects','milestones',
    'connections','posts','post_likes','post_comments','conversations','conversation_members',
    'messages','questions','answers','mentor_suggestions','profile_embeddings','referrals',
    'company_insights','events','event_rsvps','resources','notifications','reports']
  loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

-- ───────────── Profiles ─────────────
create policy "members read active profiles" on profiles for select to authenticated
  using (is_active or auth_user_id = auth.uid() or is_admin());
create policy "create own profile" on profiles for insert to authenticated
  with check (auth_user_id = auth.uid() and role = 'member');
create policy "update own profile" on profiles for update to authenticated
  using (auth_user_id = auth.uid())
  with check (auth_user_id = auth.uid());

-- Members cannot make themselves admin or mark themselves verified.
-- (Runs as the caller on purpose, so current_user tells us who is editing.)
create or replace function protect_profile_fields() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user = 'authenticated' and not is_admin() then
    new.role := old.role;
    new.verification := old.verification;
    new.auth_user_id := old.auth_user_id;
  end if;
  return new;
end $$;

create trigger profiles_protect before update on profiles
  for each row execute function protect_profile_fields();
create policy "admins manage profiles" on profiles for all to authenticated
  using (is_admin()) with check (is_admin());

-- ───────────── Shared lookup tables ─────────────
create policy "read companies" on companies for select to authenticated using (true);
create policy "add companies"  on companies for insert to authenticated with check (true);
create policy "read skills"    on skills    for select to authenticated using (true);
create policy "add skills"     on skills    for insert to authenticated with check (true);

-- ───────────── Things a person owns on their profile ─────────────
do $$
declare t text;
begin
  foreach t in array array['experiences','profile_skills','projects','milestones'] loop
    execute format('create policy "read %1$s" on %1$I for select to authenticated using (true)', t);
    execute format('create policy "write own %1$s" on %1$I for all to authenticated
                    using (profile_id = my_profile_id() or is_admin())
                    with check (profile_id = my_profile_id() or is_admin())', t);
  end loop;
end $$;

-- ───────────── Connections ─────────────
create policy "see my connections" on connections for select to authenticated
  using (requester_id = my_profile_id() or addressee_id = my_profile_id() or status = 'accepted');
create policy "send connection request" on connections for insert to authenticated
  with check (requester_id = my_profile_id() and status = 'pending');
create policy "answer connection request" on connections for update to authenticated
  using (addressee_id = my_profile_id());
create policy "remove connection" on connections for delete to authenticated
  using (requester_id = my_profile_id() or addressee_id = my_profile_id());

-- ───────────── Feed ─────────────
create policy "read posts"   on posts for select to authenticated using (true);
create policy "write posts"  on posts for insert to authenticated with check (author_id = my_profile_id());
create policy "edit posts"   on posts for update to authenticated using (author_id = my_profile_id());
create policy "delete posts" on posts for delete to authenticated using (author_id = my_profile_id() or is_admin());

create policy "read likes"   on post_likes for select to authenticated using (true);
create policy "like"         on post_likes for insert to authenticated with check (profile_id = my_profile_id());
create policy "unlike"       on post_likes for delete to authenticated using (profile_id = my_profile_id());

create policy "read comments"   on post_comments for select to authenticated using (true);
create policy "write comments"  on post_comments for insert to authenticated with check (author_id = my_profile_id());
create policy "delete comments" on post_comments for delete to authenticated using (author_id = my_profile_id() or is_admin());

-- ───────────── Messaging (only the people in the chat) ─────────────
create policy "see my conversations" on conversations for select to authenticated
  using (is_conversation_member(id));
create policy "see members of my conversations" on conversation_members for select to authenticated
  using (is_conversation_member(conversation_id));
create policy "mark as read" on conversation_members for update to authenticated
  using (profile_id = my_profile_id());
create policy "read my messages" on messages for select to authenticated
  using (is_conversation_member(conversation_id));
create policy "send messages" on messages for insert to authenticated
  with check (sender_id = my_profile_id() and is_conversation_member(conversation_id));

-- ───────────── Q&A ─────────────
-- Base table: only the author and admins (so anonymous authors stay hidden).
-- Everyone else reads through the "questions_public" view.
create policy "author or admin reads question row" on questions for select to authenticated
  using (author_id = my_profile_id() or is_admin());
create policy "ask questions" on questions for insert to authenticated
  with check (author_id = my_profile_id());
create policy "delete questions" on questions for delete to authenticated
  using (author_id = my_profile_id() or is_admin());

create policy "read answers"   on answers for select to authenticated using (true);
create policy "write answers"  on answers for insert to authenticated with check (author_id = my_profile_id());
create policy "edit answers"   on answers for update to authenticated using (author_id = my_profile_id());
create policy "delete answers" on answers for delete to authenticated using (author_id = my_profile_id() or is_admin());

-- ───────────── Mentoring & careers ─────────────
create policy "see my suggestions" on mentor_suggestions for select to authenticated
  using (profile_id = my_profile_id());
-- profile_embeddings: no policies = only the AI service (service role) can touch it.

create policy "see my referrals" on referrals for select to authenticated
  using (requester_id = my_profile_id() or referrer_id = my_profile_id() or is_admin());
create policy "create referral" on referrals for insert to authenticated
  with check (requester_id = my_profile_id() or referrer_id = my_profile_id());
create policy "update my referral" on referrals for update to authenticated
  using (requester_id = my_profile_id() or referrer_id = my_profile_id());

create policy "read insights"  on company_insights for select to authenticated using (true);
create policy "write insights" on company_insights for insert to authenticated with check (posted_by = my_profile_id());

-- ───────────── Events & resources ─────────────
create policy "read events"   on events for select to authenticated using (true);
create policy "create events" on events for insert to authenticated with check (created_by = my_profile_id());
create policy "manage events" on events for update to authenticated using (created_by = my_profile_id() or is_admin());
create policy "delete events" on events for delete to authenticated using (created_by = my_profile_id() or is_admin());

create policy "read rsvps"   on event_rsvps for select to authenticated using (true);
create policy "rsvp"         on event_rsvps for insert to authenticated with check (profile_id = my_profile_id());
create policy "cancel rsvp"  on event_rsvps for delete to authenticated using (profile_id = my_profile_id());

create policy "read resources"   on resources for select to authenticated using (true);
create policy "upload resources" on resources for insert to authenticated with check (uploaded_by = my_profile_id());
create policy "delete resources" on resources for delete to authenticated using (uploaded_by = my_profile_id() or is_admin());

-- ───────────── Notifications & moderation ─────────────
create policy "read my notifications" on notifications for select to authenticated
  using (profile_id = my_profile_id());
create policy "mark notification read" on notifications for update to authenticated
  using (profile_id = my_profile_id());

create policy "report content" on reports for insert to authenticated
  with check (reporter_id = my_profile_id() and status = 'open');
create policy "admins read reports"   on reports for select to authenticated using (is_admin());
create policy "admins handle reports" on reports for update to authenticated using (is_admin());

-- ───────────── Grants for the Q&A view ─────────────
grant select on questions_public to authenticated;
