-- Direct messages, LinkedIn style: react to a message, and edit or delete your own message within 1 hour of sending it.

-- ───────────── Edit and delete ─────────────
alter table messages
  add column edited_at  timestamptz,
  add column deleted_at timestamptz;

-- A deleted message keeps its place in the chat but loses its text.
alter table messages drop constraint messages_body_check;
alter table messages add constraint messages_body_check check (deleted_at is not null or length(trim(body)) > 0);

-- Only through these two functions: members never update messages directly.
create or replace function edit_message(msg uuid, new_body text) returns void
language plpgsql security definer set search_path = public as $$
declare m record;
begin
  select sender_id, created_at, deleted_at into m from messages where id = msg;
  if m.sender_id is null or m.sender_id <> my_profile_id() then raise exception 'You can only edit your own messages'; end if;
  if m.deleted_at is not null then raise exception 'This message was deleted'; end if;
  if m.created_at < now() - interval '1 hour' then raise exception 'Messages can be edited for 1 hour after sending'; end if;
  new_body := trim(new_body);
  if length(new_body) = 0 or length(new_body) > 4000 then raise exception 'Messages must be 1 to 4000 characters'; end if;
  update messages set body = new_body, edited_at = now() where id = msg;
end $$;

create or replace function delete_message(msg uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m record;
begin
  select sender_id, created_at, deleted_at into m from messages where id = msg;
  if m.sender_id is null or m.sender_id <> my_profile_id() then raise exception 'You can only delete your own messages'; end if;
  if m.deleted_at is not null then return; end if;
  if m.created_at < now() - interval '1 hour' then raise exception 'Messages can be deleted for 1 hour after sending'; end if;
  update messages set body = '', deleted_at = now() where id = msg;
  delete from message_reactions where message_id = msg;
end $$;

-- ───────────── Reactions ─────────────
-- A small, professional set. One reaction per person per message; picking another one replaces it.
create table message_reactions (
  message_id      uuid not null references messages (id) on delete cascade,
  conversation_id uuid not null references conversations (id) on delete cascade,
  profile_id      uuid not null references profiles (id) on delete cascade,
  emoji           text not null check (emoji in ('👍', '👏', '❤️', '💡', '😊', '🙏')),
  created_at      timestamptz not null default now(),
  primary key (message_id, profile_id)
);
create index message_reactions_conversation on message_reactions (conversation_id);

alter table message_reactions enable row level security;
create policy "see reactions in my conversations" on message_reactions for select to authenticated
  using (is_conversation_member(conversation_id));
-- No insert/update/delete policies: reactions change only through toggle_reaction().

-- Same emoji again removes it; a different emoji replaces it.
create or replace function toggle_reaction(msg uuid, pick text) returns void
language plpgsql security definer set search_path = public as $$
declare m record;
begin
  select conversation_id, deleted_at into m from messages where id = msg;
  if m.conversation_id is null or not is_conversation_member(m.conversation_id) then raise exception 'Not your conversation'; end if;
  if m.deleted_at is not null then raise exception 'This message was deleted'; end if;
  if exists (select 1 from message_reactions where message_id = msg and profile_id = my_profile_id() and emoji = pick) then
    delete from message_reactions where message_id = msg and profile_id = my_profile_id();
  else
    insert into message_reactions (message_id, conversation_id, profile_id, emoji)
    values (msg, m.conversation_id, my_profile_id(), pick)
    on conflict (message_id, profile_id) do update set emoji = excluded.emoji, created_at = now();
  end if;
end $$;

grant execute on function edit_message(uuid, text), delete_message(uuid), toggle_reaction(uuid, text) to authenticated;

-- ───────────── Inbox preview ─────────────
create or replace function my_inbox()
returns table (conversation_id uuid, other_id uuid, other_name text, other_headline text,
               last_body text, last_at timestamptz, last_sender uuid, unread boolean)
language sql stable security definer set search_path = public as $$
  select c.conversation_id, o.profile_id, p.full_name, p.headline,
         case when m.deleted_at is not null then 'Message deleted' else m.body end,
         m.created_at, m.sender_id,
         (m.created_at is not null and m.sender_id <> c.profile_id
          and (c.last_read_at is null or m.created_at > c.last_read_at))
  from conversation_members c
  join conversation_members o on o.conversation_id = c.conversation_id and o.profile_id <> c.profile_id
  join profiles p on p.id = o.profile_id
  left join lateral (select body, created_at, sender_id, deleted_at from messages
                     where conversation_id = c.conversation_id order by created_at desc limit 1) m on true
  where c.profile_id = my_profile_id()
  order by coalesce(m.created_at, now()) desc;
$$;

-- Live updates: the other person sees reactions as they happen.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table message_reactions;
  end if;
end $$;
