-- 006: Only alumni can post jobs, internships and contracts; anyone can post a co-founder search.
-- Run after 005 in the Supabase SQL Editor.
--
-- Why: the post form already hides those types from students, but migration 001's
-- insert policy only checks posted_by, so a student could post a job through the
-- API. CLAUDE.md asks for this rule on the frontend AND server-side.
-- "Alumni" matches src/lib/role.ts: on or after May 1 (UTC) of the graduation year.

drop policy if exists "opportunities: authenticated insert" on public.opportunities;

create policy "opportunities: insert own, jobs alumni only"
  on public.opportunities for insert
  to authenticated
  with check (
    posted_by = auth.uid()
    and (
      type = 'cofounder'
      or exists (
        select 1 from public.profiles p
        where p.id = auth.uid()
          and p.graduation_year is not null
          and now() >= make_timestamptz(p.graduation_year, 5, 1, 0, 0, 0, 'UTC')
      )
    )
  );
