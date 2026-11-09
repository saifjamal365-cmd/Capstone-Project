-- UC-13: notifications for mentor suggestions and event updates.

-- Mentor suggestions: when someone becomes open to mentoring, tell the members who are looking for a mentor,
-- are at an earlier stage, and study the same major (at most 25 people, so nobody gets spammed).
create or replace function on_open_to_mentor() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if new.open_to_mentor and not coalesce(old.open_to_mentor, false) and new.auth_user_id is not null and new.is_active then
    for r in
      select p.id
        from profiles p
       where p.id <> new.id
         and p.auth_user_id is not null
         and p.is_active
         and p.seeking_mentor
         and p.major is not distinct from new.major
         and (case new.stage when 'graduate' then p.stage in ('student', 'intern')
                             when 'intern' then p.stage = 'student'
                             else false end)
       limit 25
    loop
      perform notify(r.id, 'mentor',
        name_of(new.id) || ' is now open to mentoring and matches your profile. See your mentor suggestions.',
        '/mentors');
    end loop;
  end if;
  return new;
end $$;

create trigger profiles_open_to_mentor after update of open_to_mentor on profiles
  for each row execute function on_open_to_mentor();

-- Event updates: tell everyone who is going when an event moves, changes place, or is cancelled.
create or replace function on_event_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if tg_op = 'DELETE' then
    for r in select profile_id from event_rsvps where event_id = old.id loop
      perform notify(r.profile_id, 'event', '"' || left(old.title, 80) || '" was cancelled.', '/events');
    end loop;
    return old;
  end if;

  if new.starts_at is distinct from old.starts_at or new.location is distinct from old.location or new.title is distinct from old.title then
    for r in select profile_id from event_rsvps where event_id = new.id loop
      perform notify(r.profile_id, 'event', '"' || left(new.title, 80) || '" was updated. Check the new time and place.',
        '/events/' || new.id);
    end loop;
  end if;
  return new;
end $$;

-- BEFORE DELETE so the RSVPs still exist when we read them.
create trigger events_cancelled before delete on events for each row execute function on_event_change();
create trigger events_updated after update on events for each row execute function on_event_change();
