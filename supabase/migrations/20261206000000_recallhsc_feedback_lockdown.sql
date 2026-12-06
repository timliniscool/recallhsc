-- RecallHSC · feedback lockdown (6 Dec 2026)
-- ---------------------------------------------------------------------------------------------------
-- Handwriting samples are no longer collected (the ones sent were exported and deleted), so the API may
-- only add marking reports now. New rows also get a smaller picture limit and a rate limit, so nobody can
-- fill the database by posting in a loop with the public key:
--   per signed-in account  30 reports an hour
--   all signed-out reports 60 an hour together
--   everything             500 a day together
-- Existing rows are untouched (the new size check is NOT VALID: it applies to new rows only).
-- ---------------------------------------------------------------------------------------------------

-- only marking reports
drop policy if exists feedback_insert_anon on public.feedback;
create policy feedback_insert_anon on public.feedback for insert to anon
  with check (user_id is null and kind = 'marking');
drop policy if exists feedback_insert_own on public.feedback;
create policy feedback_insert_own on public.feedback for insert to authenticated
  with check ((user_id is null or user_id = auth.uid()) and kind = 'marking');

-- pictures of the written lines: up to ~1.5 MB a report (was 3 MB)
alter table public.feedback drop constraint if exists feedback_images_size_v2;
alter table public.feedback add constraint feedback_images_size_v2
  check (images is null or (jsonb_typeof(images) = 'array' and octet_length(images::text) <= 1500000)) not valid;

-- rate limit
create or replace function public.feedback_rate_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if new.user_id is not null then
    select count(*) into n from public.feedback where user_id = new.user_id and created_at > now() - interval '1 hour';
    if n >= 30 then raise exception 'Too many reports from this account. Try again later.' using errcode = 'P0001'; end if;
  else
    select count(*) into n from public.feedback where user_id is null and created_at > now() - interval '1 hour';
    if n >= 60 then raise exception 'Too many reports right now. Try again later.' using errcode = 'P0001'; end if;
  end if;
  select count(*) into n from public.feedback where created_at > now() - interval '1 day';
  if n >= 500 then raise exception 'Too many reports today. Try again tomorrow.' using errcode = 'P0001'; end if;
  return new;
end $$;
revoke all on function public.feedback_rate_limit() from public, anon, authenticated;
drop trigger if exists feedback_rate_limit on public.feedback;
create trigger feedback_rate_limit before insert on public.feedback
  for each row execute function public.feedback_rate_limit();
create index if not exists feedback_created_idx on public.feedback (created_at desc);
create index if not exists feedback_user_created_idx on public.feedback (user_id, created_at desc) where user_id is not null;
