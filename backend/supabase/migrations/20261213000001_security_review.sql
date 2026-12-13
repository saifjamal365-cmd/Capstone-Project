-- Security review fixes, part 1 of 2 (13 December 2026). See docs/security.md.
-- Each part closes a gap that a member could reach by calling the database API directly (with their own
-- sign-in token), skipping the website's pages.
-- Part 1 only adds rules and functions, so the website keeps working before and after it; part 2
-- (20261213000002) takes away direct access once the website reads private fields through profile_private().

-- ───────────── 1. Suspended members lose database access, not only the website pages ─────────────
-- my_profile_id() is used by every "my own rows" rule and by the helper functions, so a suspended member
-- can no longer write anything or act through those functions.
create or replace function my_profile_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from profiles where auth_user_id = auth.uid() and is_active
$$;

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where auth_user_id = auth.uid() and role = 'admin' and is_active)
$$;

create or replace function am_suspended() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where auth_user_id = auth.uid() and not is_active)
$$;

-- A suspended member has a profile, even though my_profile_id() is now empty for them.
create or replace function claim_profile(target uuid) returns uuid
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if exists (select 1 from profiles where auth_user_id = auth.uid()) then raise exception 'you already have a profile'; end if;
  update profiles
     set auth_user_id = auth.uid(), verification = 'flagged', sources = array_append(sources, 'self')
   where id = target and auth_user_id is null;
  if not found then raise exception 'this profile is not available to claim'; end if;
  return target;
end $$;

-- Reading too: one "restrictive" rule on every table (it is added to the normal rules with AND).
-- On profiles a suspended member still reads their own row, so the website can show the "suspended" page.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and rowsecurity loop
    if t = 'profiles' then
      execute 'create policy "suspended members are locked out" on profiles as restrictive for all to authenticated
               using (auth_user_id = auth.uid() or not (select am_suspended()))
               with check (not (select am_suspended()))';
    else
      execute format('create policy "suspended members are locked out" on %I as restrictive for all to authenticated
                      using (not (select am_suspended())) with check (not (select am_suspended()))', t);
    end if;
  end loop;
end $$;

-- The public question view runs with its owner's rights (so it can hide anonymous askers),
-- which skips the rules above: it checks for suspension itself.
create or replace view questions_public as
select id,
       case when is_anonymous then null::uuid else author_id end as author_id,
       title, body, tags, is_anonymous, created_at, edited_at
from questions
where not (select am_suspended());

-- ───────────── 2. Private profile fields: the function the website reads them through ─────────────
-- (part 2 then hides these columns from direct reads)
create or replace function profile_private(targets uuid[] default null)
returns table (id uuid, bio text, location text, linkedin_url text, career_goal text, target_roles text[],
               university_email text, verified_alt_email text)
language sql stable security definer set search_path = public as $$
  select p.id, p.bio, p.location, p.linkedin_url, p.career_goal, p.target_roles,
         case when p.id = my_profile_id() or is_admin() then p.university_email end,
         case when p.id = my_profile_id() or is_admin() then p.verified_alt_email end
    from profiles p
   where p.id = any(coalesce(targets, array[my_profile_id()]))
     and my_profile_id() is not null
     and (p.is_active or is_admin())
     and can_see_full_profile(p.id)
$$;

-- Members cannot change their university email after sign-up (admins see it when reviewing accounts).
create or replace function protect_profile_fields() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user = 'authenticated' and not is_admin() then
    new.role := old.role;
    new.verification := old.verification;
    new.auth_user_id := old.auth_user_id;
    new.is_active := old.is_active;
    new.university_email := old.university_email;
  end if;
  return new;
end $$;

-- ───────────── 3. Restricted profiles: experience, projects, timeline and skills ─────────────
-- Before, only the profile page hid them; search and people cards could still show them.
drop policy if exists "read experiences" on experiences;
drop policy if exists "read projects" on projects;
drop policy if exists "read milestones" on milestones;
drop policy if exists "read profile_skills" on profile_skills;
create policy "read experiences" on experiences for select to authenticated using (can_see_full_profile(profile_id));
create policy "read projects" on projects for select to authenticated using (can_see_full_profile(profile_id));
create policy "read milestones" on milestones for select to authenticated using (can_see_full_profile(profile_id));
create policy "read profile_skills" on profile_skills for select to authenticated using (can_see_full_profile(profile_id));

-- ───────────── 4. Updates may change only what the feature needs ─────────────
-- The update rules say who may update a row; these triggers say which columns.
create or replace function keep_fixed_columns() returns trigger
language plpgsql set search_path = public as $$
declare
  status_now text;
  read_at timestamptz;
  read_flag boolean;
begin
  if current_user <> 'authenticated' then return new; end if;   -- the database owner and helper functions
  if tg_table_name = 'connections' then
    -- the person asked answers; nobody can swap who sent or received the request
    status_now := new.status::text; new := old; new.status := status_now::connection_status;
  elsif tg_table_name = 'referrals' then
    status_now := new.status::text; new := old; new.status := status_now::referral_status;
    if new.status is distinct from old.status and not (
         new.status in ('accepted', 'declined')
         and ((old.status = 'requested' and old.referrer_id = my_profile_id())
           or (old.status = 'offered' and old.requester_id = my_profile_id()))) then
      raise exception 'Only the person who was asked can accept or decline this referral';
    end if;
  elsif tg_table_name = 'conversation_members' then
    read_at := new.last_read_at; new := old; new.last_read_at := read_at;
  elsif tg_table_name = 'notifications' then
    read_flag := new.is_read; new := old; new.is_read := read_flag;
  end if;
  return new;
end $$;

create trigger connections_fixed before update on connections for each row execute function keep_fixed_columns();
create trigger referrals_fixed before update on referrals for each row execute function keep_fixed_columns();
create trigger conversation_members_fixed before update on conversation_members for each row execute function keep_fixed_columns();
create trigger notifications_fixed before update on notifications for each row execute function keep_fixed_columns();

-- ───────────── 5. Members read shared resource files (part 2 makes the bucket private) ─────────────
do $$ begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    execute $p$create policy "members read resource files" on storage.objects for select to authenticated
      using (bucket_id = 'resources' and not (select public.am_suspended()))$p$;
  end if;
end $$;
