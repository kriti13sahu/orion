-- 005: Record when a coffee chat request is answered, and lock it once answered.
-- Run after 004 in the Supabase SQL Editor.
--
-- Why: the time-to-answer OEC (hypothesis H1) needs to know when a request was
-- answered, and migration 001's update policy lets a recipient change any column
-- of a request, or change an answer later, through the API (a risk noted in PR #3).
-- The Requests page only ever sends `status` on a pending request, so this
-- trigger changes nothing for the app; it makes the database enforce the same rule.

alter table public.chat_requests add column if not exists responded_at timestamptz;

create or replace function public.guard_chat_request_answer()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status <> 'pending' then
    raise exception 'Request already answered' using errcode = 'P0001';
  end if;
  if new.from_user_id is distinct from old.from_user_id
     or new.to_user_id is distinct from old.to_user_id
     or new.message is distinct from old.message
     or new.created_at is distinct from old.created_at then
    raise exception 'Only the status of a request can change' using errcode = 'P0001';
  end if;
  new.responded_at := case when new.status <> old.status then now() else old.responded_at end;
  return new;
end;
$$;

drop trigger if exists chat_requests_guard_answer on public.chat_requests;
create trigger chat_requests_guard_answer
  before update on public.chat_requests
  for each row execute function public.guard_chat_request_answer();
