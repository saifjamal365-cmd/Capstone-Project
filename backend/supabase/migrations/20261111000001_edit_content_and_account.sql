-- Members can fix their own posts, comments, questions and answers, and can delete their own account.

-- ───────────── Edit your own content ─────────────
alter table posts         add column edited_at timestamptz;
alter table post_comments add column edited_at timestamptz;
alter table questions     add column edited_at timestamptz;
alter table answers       add column edited_at timestamptz;

-- Edits go through this one function, so only the text changes (never the author, type or date).
-- Direct updates stay closed for comments and questions; the old update rules on posts and answers are replaced too.
drop policy if exists "edit posts" on posts;
drop policy if exists "edit answers" on answers;

create or replace function edit_my_content(kind text, target uuid, new_body text, new_title text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := my_profile_id();
  n int;
begin
  if me is null then raise exception 'Sign in first'; end if;
  new_body := nullif(trim(coalesce(new_body, '')), '');
  new_title := nullif(trim(coalesce(new_title, '')), '');

  case kind
    when 'post' then
      if new_body is null or length(new_body) > 3000 then raise exception 'Posts must be 1 to 3000 characters'; end if;
      update posts set body = new_body, edited_at = now() where id = target and author_id = me;
    when 'comment' then
      if new_body is null or length(new_body) > 1000 then raise exception 'Comments must be 1 to 1000 characters'; end if;
      update post_comments set body = new_body, edited_at = now() where id = target and author_id = me;
    when 'question' then
      if new_title is null or length(new_title) > 200 then raise exception 'Questions need a title under 200 characters'; end if;
      if length(coalesce(new_body, '')) > 4000 then raise exception 'Details can be up to 4000 characters'; end if;
      update questions set title = new_title, body = new_body, edited_at = now() where id = target and author_id = me;
    when 'answer' then
      if new_body is null or length(new_body) > 4000 then raise exception 'Answers must be 1 to 4000 characters'; end if;
      update answers set body = new_body, edited_at = now() where id = target and author_id = me;
    else
      raise exception 'Unknown content type';
  end case;

  get diagnostics n = row_count;
  if n = 0 then raise exception 'You can only edit your own content'; end if;
end $$;

-- The public question view shows the edit mark too.
create or replace view questions_public as
select id,
       case when is_anonymous then null::uuid else author_id end as author_id,
       title, body, tags, is_anonymous, created_at, edited_at
from questions;

-- ───────────── Delete your own account ─────────────
-- Removes the profile and everything that belongs to it (posts, answers, messages, timeline...),
-- the chats the person was in, and the sign-in itself. Admins cannot do this here, so the team is never left without one.
create or replace function delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := my_profile_id();
  uid uuid := auth.uid();
begin
  if me is null or uid is null then raise exception 'Sign in first'; end if;
  if is_admin() then raise exception 'Admins cannot delete their own account. Ask another admin.'; end if;
  delete from conversations where id in (select conversation_id from conversation_members where profile_id = me);
  delete from profiles where id = me;
  delete from auth.users where id = uid;
end $$;

revoke all on function delete_my_account() from public;
grant execute on function delete_my_account() to authenticated;
revoke all on function edit_my_content(text, uuid, text, text) from public;
grant execute on function edit_my_content(text, uuid, text, text) to authenticated;
