-- Orion OEC queries: one per hypothesis or story in the design notes (A1, A3).
-- Run in the Supabase SQL Editor (it runs as the project owner, so row-level
-- security does not limit these counts). Review weekly; a sudden drop to zero in
-- the health check is how we would know the core loop broke.
-- Time-to-answer queries need migration 005 (responded_at); requests answered
-- before 005 was applied have no responded_at and are left out of H1.

-- H1: requests answered within 7 days, and median days to answer
-- (requests sent at least 7 days ago, so each has had a full week).
select
  count(*)                                                        as requests_sent,
  count(*) filter (where responded_at <= created_at + interval '7 days') as answered_within_7_days,
  round(100.0 * count(*) filter (where responded_at <= created_at + interval '7 days')
        / nullif(count(*), 0), 1)                                 as pct_answered_within_7_days,
  round((percentile_cont(0.5) within group (
          order by extract(epoch from responded_at - created_at) / 86400.0))::numeric, 1)
                                                                  as median_days_to_answer
from public.chat_requests
where created_at <= now() - interval '7 days';

-- H2: requests accepted within 14 days (our proxy for a useful connection).
select
  count(*)                                                         as requests_sent,
  count(*) filter (where status = 'accepted'
                   and (responded_at is null or responded_at <= created_at + interval '14 days'))
                                                                   as accepted_within_14_days,
  round(100.0 * count(*) filter (where status = 'accepted'
                   and (responded_at is null or responded_at <= created_at + interval '14 days'))
        / nullif(count(*), 0), 1)                                  as pct_accepted
from public.chat_requests
where created_at <= now() - interval '14 days';

-- H3: alumni with at least one active "Open to" status today.
-- (availability_status keeps no history, so this is a weekly snapshot.)
with alumni as (
  select id from public.profiles
  where graduation_year is not null
    and now() >= make_timestamptz(graduation_year, 5, 1, 0, 0, 0, 'UTC')
)
select
  count(*)                                                         as alumni,
  count(*) filter (where exists (
    select 1 from public.availability_status a
    where a.user_id = alumni.id and a.is_active
      and (a.expires_at is null or a.expires_at > now())))         as alumni_open_now,
  round(100.0 * count(*) filter (where exists (
    select 1 from public.availability_status a
    where a.user_id = alumni.id and a.is_active
      and (a.expires_at is null or a.expires_at > now())))
        / nullif(count(*), 0), 1)                                  as pct_alumni_open_now
from alumni;

-- H4: roles (job, internship, contract) with 1+ expression of interest within 14 days.
select
  count(*)                                                         as roles_posted,
  count(*) filter (where exists (
    select 1 from public.opportunity_applications i
    where i.opportunity_id = o.id
      and i.created_at <= o.created_at + interval '14 days'))      as roles_with_interest,
  round(100.0 * count(*) filter (where exists (
    select 1 from public.opportunity_applications i
    where i.opportunity_id = o.id
      and i.created_at <= o.created_at + interval '14 days'))
        / nullif(count(*), 0), 1)                                  as pct_roles_with_interest
from public.opportunities o
where o.type in ('job', 'internship', 'contract')
  and o.created_at <= now() - interval '14 days';

-- S1: members who sent 1+ chat request within 7 days of onboarding.
select
  count(*)                                                         as members_onboarded,
  count(*) filter (where exists (
    select 1 from public.chat_requests r
    where r.from_user_id = p.id
      and r.created_at <= p.created_at + interval '7 days'))       as sent_within_7_days,
  round(100.0 * count(*) filter (where exists (
    select 1 from public.chat_requests r
    where r.from_user_id = p.id
      and r.created_at <= p.created_at + interval '7 days'))
        / nullif(count(*), 0), 1)                                  as pct_sent_within_7_days
from public.profiles p
where p.created_at <= now() - interval '7 days';

-- S5: roles older than 60 days that their poster has closed.
-- (opportunities has no closed_at, so this counts closed roles, not time to close.)
select
  count(*)                                       as roles_older_than_60_days,
  count(*) filter (where not is_active)          as closed,
  round(100.0 * count(*) filter (where not is_active) / nullif(count(*), 0), 1) as pct_closed
from public.opportunities
where type in ('job', 'internship', 'contract')
  and created_at <= now() - interval '60 days';

-- S6: alumni profiles updated in the last 180 days.
select
  count(*)                                                         as alumni_profiles,
  count(*) filter (where updated_at >= now() - interval '180 days') as updated_last_180_days
from public.profiles
where graduation_year is not null
  and now() >= make_timestamptz(graduation_year, 5, 1, 0, 0, 0, 'UTC');

-- Weekly health check: if requests sent or answers drop to zero in a normal week,
-- something in sign-in, the directory or the Requests page is likely broken.
select
  (select count(*) from public.profiles      where created_at   >= now() - interval '7 days') as new_members_7d,
  (select count(*) from public.chat_requests where created_at   >= now() - interval '7 days') as requests_sent_7d,
  (select count(*) from public.chat_requests where responded_at >= now() - interval '7 days') as requests_answered_7d,
  (select count(*) from public.chat_requests where status = 'pending'
                                               and created_at <  now() - interval '7 days')  as pending_over_7d,
  (select count(*) from public.opportunity_applications where created_at >= now() - interval '7 days') as interest_7d;
