-- UC-05 alternate flow: a member can restrict their profile.
-- Other members then see only the basics (name, stage, major, headline) until the two of them have a conversation.
alter table profiles
  add column restricted boolean not null default false;

comment on column profiles.restricted is
  'When true, only the owner, admins and people who share a conversation with them see the full profile.';

-- True when the signed-in member may see the full profile of `target`.
create or replace function can_see_full_profile(target uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select
    not coalesce((select restricted from profiles where id = target), false)
    or target = my_profile_id()
    or is_admin()
    or exists (
      select 1
        from conversation_members a
        join conversation_members b on b.conversation_id = a.conversation_id
       where a.profile_id = my_profile_id() and b.profile_id = target
    );
$$;

grant execute on function can_see_full_profile(uuid) to authenticated;
