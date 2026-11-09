-- Admin actions that also tell the member what happened (UC-30, UC-32, UC-33).

-- Approve or reject an account waiting for review.
-- Rejecting an ordinary sign-up disables it; rejecting a claim gives the imported profile back.
create or replace function admin_review_account(target uuid, approve boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  p record;
begin
  if not is_admin() then raise exception 'admins only'; end if;
  select id, auth_user_id, verification, sources into p from profiles where id = target;
  if p.id is null then raise exception 'profile not found'; end if;

  if approve then
    update profiles set verification = 'verified' where id = target;
    perform notify(target, 'account', 'Your account is verified. Welcome to NEXTSTEP!', '/profile/' || target);
  elsif p.verification = 'flagged' and 'linkedin' = any(p.sources) then
    -- a claim of an imported profile: unlink it so the real person can claim it
    update profiles set auth_user_id = null, verification = 'unverified', sources = array_remove(sources, 'self')
     where id = target;
  else
    update profiles set verification = 'rejected', is_active = false where id = target;
    perform notify(target, 'account', 'Your account could not be verified. Contact the university to appeal.', null);
  end if;
end $$;

-- Send a warning to a member (shown in their notifications).
create or replace function admin_warn(target uuid, msg text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admins only'; end if;
  if length(trim(msg)) = 0 then raise exception 'empty warning'; end if;
  perform notify(target, 'warning', 'Message from the NEXTSTEP team: ' || left(msg, 300), null);
end $$;
