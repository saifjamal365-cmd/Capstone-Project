-- Admin Assistant chat history: each admin's conversations with the assistant, so they can come back to them.
-- Private to the admin who had the chat (other admins cannot read it). Members cannot see or write anything here.
-- "notes" is how an answer was found (tools and queries). The website sends it back to the assistant with the
-- next question, so the assistant can continue from it, but never shows it on the page.
create table assistant_chats (
  id          uuid primary key default gen_random_uuid(),
  admin_id    uuid not null default my_profile_id() references profiles (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 120),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index assistant_chats_admin on assistant_chats (admin_id, updated_at desc);

create table assistant_chat_messages (
  id          bigint generated always as identity primary key,
  chat_id     uuid not null references assistant_chats (id) on delete cascade,
  role        text not null check (role in ('user', 'assistant')),
  content     text not null check (char_length(content) between 1 and 8000),
  people      jsonb not null default '[]' check (jsonb_typeof(people) = 'array'),
  notes       text not null default '' check (char_length(notes) <= 4000),
  created_at  timestamptz not null default now()
);
create index assistant_chat_messages_chat on assistant_chat_messages (chat_id, id);

create trigger assistant_chats_updated_at before update on assistant_chats
  for each row execute function set_updated_at();

-- A new message moves its chat to the top of the list. Runs as the table owner because admins may only change
-- a chat's title; it touches only the chat the new message (already checked by the policies below) belongs to.
create or replace function assistant_chat_touched() returns trigger language plpgsql security definer
set search_path = public as $$
begin
  update assistant_chats set updated_at = now() where id = new.chat_id;
  return null;
end $$;
revoke execute on function assistant_chat_touched() from public, anon, authenticated;
create trigger assistant_chat_messages_touch after insert on assistant_chat_messages
  for each row execute function assistant_chat_touched();

alter table assistant_chats enable row level security;
alter table assistant_chat_messages enable row level security;

create policy "admins manage their own assistant chats" on assistant_chats for all to authenticated
  using (is_admin() and admin_id = my_profile_id())
  with check (is_admin() and admin_id = my_profile_id());

create policy "admins manage messages in their own assistant chats" on assistant_chat_messages for all
  to authenticated
  using (is_admin() and exists (select 1 from assistant_chats c where c.id = chat_id and c.admin_id = my_profile_id()))
  with check (is_admin() and exists (select 1 from assistant_chats c where c.id = chat_id and c.admin_id = my_profile_id()));

-- Messages are written once: no editing. Chats can be renamed and deleted (deleting removes their messages).
revoke all on assistant_chats, assistant_chat_messages from anon;
revoke update, truncate on assistant_chat_messages from authenticated;
revoke truncate on assistant_chats from authenticated;
-- A chat cannot be handed to another admin.
revoke update on assistant_chats from authenticated;
grant update (title) on assistant_chats to authenticated;
