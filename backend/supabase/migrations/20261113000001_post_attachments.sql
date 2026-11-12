-- Posts can carry pictures, videos and files (up to 4 per post).
-- The files live in the private "post-media" storage bucket, inside a folder named after the uploader's profile id.
-- Only signed-in members can see them (the website makes short-lived links).

-- A post may be only pictures or a file, so the text can now be empty (the website still checks the length).
alter table posts drop constraint if exists posts_body_check;
alter table posts add constraint posts_body_length check (length(body) <= 3000);

create table post_attachments (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references posts (id) on delete cascade,
  path        text not null unique,               -- "<profile id>/<random>-<file name>" in the post-media bucket
  kind        text not null check (kind in ('image', 'video', 'file')),
  mime        text not null,
  name        text not null check (length(name) between 1 and 200),
  size        bigint not null,
  position    smallint not null default 0,
  created_at  timestamptz not null default now(),
  check ((kind = 'image' and mime like 'image/%') or (kind = 'video' and mime like 'video/%') or kind = 'file'),
  -- pictures up to 10 MB, videos up to 50 MB, other files up to 20 MB
  check (size > 0 and size <= case kind when 'image' then 10485760 when 'video' then 52428800 else 20971520 end)
);
create index post_attachments_post on post_attachments (post_id, position);

-- At most 4 attachments on one post.
create or replace function check_attachment_count() returns trigger
language plpgsql as $$
begin
  if (select count(*) from post_attachments where post_id = new.post_id) >= 4 then
    raise exception 'A post can have up to 4 attachments';
  end if;
  return new;
end $$;
create trigger post_attachments_max before insert on post_attachments
  for each row execute function check_attachment_count();

alter table post_attachments enable row level security;

create policy "read attachments" on post_attachments for select to authenticated using (true);
-- Only on your own post, and only files from your own folder.
create policy "add attachments" on post_attachments for insert to authenticated
  with check (
    split_part(path, '/', 1) = my_profile_id()::text
    and exists (select 1 from posts p where p.id = post_id and p.author_id = my_profile_id()));
create policy "delete attachments" on post_attachments for delete to authenticated
  using (is_admin() or exists (select 1 from posts p where p.id = post_id and p.author_id = my_profile_id()));

-- ───────────── Storage bucket ─────────────
-- Allowed file types and the largest size are enforced by Storage itself.
do $$ begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('post-media', 'post-media', false, 52428800, array[
      'image/jpeg', 'image/png', 'image/webp', 'image/gif',
      'video/mp4', 'video/webm', 'video/quicktime',
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/plain', 'text/csv'])
    on conflict (id) do nothing;

    execute $p$create policy "members upload post media" on storage.objects for insert to authenticated
      with check (bucket_id = 'post-media' and (storage.foldername(name))[1] = public.my_profile_id()::text)$p$;
    -- A file can be seen by its uploader, or by any member once it is attached to a post.
    execute $p$create policy "members see post media" on storage.objects for select to authenticated
      using (bucket_id = 'post-media' and ((storage.foldername(name))[1] = public.my_profile_id()::text
             or exists (select 1 from public.post_attachments a where a.path = objects.name)))$p$;
    execute $p$create policy "owners delete post media" on storage.objects for delete to authenticated
      using (bucket_id = 'post-media' and ((storage.foldername(name))[1] = public.my_profile_id()::text or public.is_admin()))$p$;
  end if;
end $$;
