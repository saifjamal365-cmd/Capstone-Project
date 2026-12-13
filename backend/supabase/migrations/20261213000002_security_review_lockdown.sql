-- Security review fixes, part 2 of 2 (13 December 2026). See docs/security.md.
-- Takes away direct access that part 1 made unnecessary. Apply it after the website version that reads
-- private profile fields through profile_private() and resource files through signed links is live.

-- ───────────── 1. Private profile fields ─────────────
-- Members read only the public columns of other profiles. Emails go to the owner and admins only;
-- the details (about, LinkedIn, location, career goal, target jobs) follow the "restricted profile" choice.
revoke select on profiles from anon, authenticated;
grant select (id, auth_user_id, full_name, headline, avatar_url, stage, role, verification, major, graduation_year,
              sources, privacy, is_active, created_at, updated_at, open_to_mentor, seeking_mentor, mentor_topics,
              restricted)
  on profiles to authenticated;

-- ───────────── 2. Signed-out visitors (the public "anon" key) get nothing from the database ─────────────
-- Every page except welcome and sign-in needs a sign-in; sign-in itself goes through Supabase Auth, not these tables.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
do $$
declare f regprocedure;
begin
  -- our own functions only: functions that belong to an extension (pg_trgm, pgvector) keep their own grants
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.prokind = 'f'
              and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('revoke execute on function %s from public, anon', f);
    continue when f::text like 'notify(%';                 -- internal: only the notification triggers call it
    execute format('grant execute on function %s to authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', f);
    end if;
  end loop;
end $$;
-- the same for anything created later by this role
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from public, anon;
alter default privileges in schema public grant execute on functions to authenticated;

-- ───────────── 3. Shared resource files are for signed-in members ─────────────
-- The bucket was public (anyone with a file's address could download it). Now the website gives
-- members short-lived signed links.
do $$ begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    update storage.buckets set public = false where id = 'resources';
  end if;
end $$;
