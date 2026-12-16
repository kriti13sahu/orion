# Orion

A private, verified professional network for the UVA Darden MBA community: students and alumni only. Members see who is open to a coffee chat right now, request one, and answer requests; alumni post jobs and anyone can post a co-founder search.

The question this pilot answers: **does showing who is willing and available right now turn requests into conversations more reliably than cold outreach?** The product charter and design notes (hypotheses, personas, stories, OECs) are linked in our final submission.

---

## Reviewer guide

### The core loop, story by story

| Story | What the member does | View | Controller | Model | Tests |
|---|---|---|---|---|---|
| S2 Signal availability | Alum turns on "Open to coffee chats", optional end date | `src/app/profile/availability-section.tsx` | `save` (upsert) | `availability_status` | `tests/directory-filter.test.ts` (expiry) |
| S1 Find someone | Student searches and filters the directory | `src/app/directory/directory-list.tsx` | `src/app/directory/page.tsx`, `directory-filter.ts` | `profiles` + active statuses | `tests/directory-filter.test.ts` |
| S1 Ask | Student sends a coffee chat request | `src/app/directory/[id]/chat-request-button.tsx` | `handleSubmit` | `chat_requests` (pending) | — |
| S3 Answer | Alum sees the nav count, accepts or declines | `src/app/requests/requests-inbox.tsx`, `src/components/nav.tsx` | `src/app/requests/page.tsx`, `respond` | `chat_requests` status + `responded_at` (005) | `tests/database.test.ts` |
| S4 Share a role | Alum posts a job; members express interest | `src/app/opportunities/new/post-opportunity-form.tsx`, `opportunities-board.tsx` | `handleSubmit`, `handleApply` | `opportunities`, `opportunity_applications` | `tests/database.test.ts` (alumni-only jobs) |
| S5 Close a role | Poster closes a filled role | `src/app/opportunities/opportunities-board.tsx` | `handleClose` | trigger `require_open_opportunity` (003) | `tests/database.test.ts` |
| S6 Keep profile current | Member edits their profile | `src/app/profile/profile-card.tsx` | `save` | `profiles` | — |

Rules that must hold even if someone bypasses the UI live in the database: row-level security on every table, the closed-role trigger (003), the answered-request lock (005) and alumni-only job posts (006). `tests/database.test.ts` runs every migration in an in-memory Postgres and checks those rules.

### How a change ships

1. Branch from `master`, open a pull request with a story, Given-When-Then scenarios, and hand-run scenario results (see PRs #1 to #4; `docs/close-opportunity-pr.md` is an example).
2. **CI** (`.github/workflows/ci.yml`) runs on every PR and push to `master`: install, type check, unit and database tests, production build. Don't merge on red.
3. A teammate reviews and approves; the author merges.
4. Database changes ship as a numbered file in `supabase/migrations/`, applied by hand in the Supabase SQL Editor, in order, before the code that needs them.
5. Hosting: Vercel deploys every merge to `master` to production at https://orion-nu-one.vercel.app (testers sign in at `/dev-login`). Vercel's per-PR preview builds currently fail, so CI is the check that matters before merge.

### How we'd know it broke

`supabase/queries/oec.sql` computes each OEC (requests answered within 7 days, accepted within 14 days, alumni open now, roles with interest, and more) plus a weekly health check. If requests sent or answered drop to zero in a normal week, sign-in, the directory or the Requests page is likely broken. The directory shows a load error instead of an empty list, and every save shows a retry message when it fails. The Requests and Opportunities pages don't yet tell a load error from an empty list.

---

## Tech stack

| Layer | Technology |
|---|---|
| Framework | Next.js 14 (App Router), TypeScript |
| Database + auth | Supabase (Postgres, row-level security, email sign-in) |
| Styling | Tailwind CSS |
| Tests | Node's test runner via `tsx`; PGlite (in-memory Postgres) for database rules |
| Hosting | Vercel (production: https://orion-nu-one.vercel.app) |

---

## Sign-in and roles

- **@virginia.edu and @darden.virginia.edu emails only**, checked in the login form and by a database constraint on `profiles.email`.
- **Email one-time sign-in**, no passwords. First-time users go to `/onboarding`, returning users to `/directory`.
- Known issue: the login page asks for a 6-digit code, but Supabase's default email sends a link. Fix by adding `{{ .Token }}` to the Supabase email template. Until then, testers use `/dev-login` (below).
- There is **no stored role**. `getRole` in `src/lib/role.ts` derives student or alum from `graduation_year`: a student until May 1 (UTC) of the graduation year, an alum from then on.

---

## Pages

| Route | Description |
|---|---|
| `/` | Login with UVA/Darden email validation |
| `/onboarding` | 3-step profile setup; students skip the professional step |
| `/directory` | Search, Student/Alumni and "Open to" filters, live availability badges |
| `/directory/[id]` | Profile with "Request a chat" |
| `/requests` | Coffee chat requests: accept or decline received, track sent |
| `/profile` | Your profile, inline edit, availability toggles |
| `/opportunities` | Jobs, internships, contracts and co-founder searches; express interest; close your own |
| `/opportunities/new` | Post an opportunity (jobs, internships and contracts are alumni only) |
| `/dev-login` | Test-account password login; only when `NEXT_PUBLIC_ENABLE_TEST_LOGIN=true`. Remove before launch. |

---

## Data model

The source of truth is `supabase/migrations/` (run in order).

| Table | Holds | Key rules |
|---|---|---|
| `profiles` | One row per member; alumni-only fields are null for students | Any signed-in member can read; you edit only your own |
| `availability_status` | One row per member per type (`coffee_chats`, `cofounder`, `hiring`, `mentorship`) | Active if on and not past `expires_at` |
| `chat_requests` | Sender, recipient, message, status, `responded_at` | Only the two parties read it; only the recipient answers, once (005) |
| `opportunities` | Posted roles and co-founder searches | Jobs, internships and contracts: alumni only (006); only the poster closes |
| `opportunity_applications` | Expressions of interest, one per member per role | Rejected once the role is closed (003) |

---

## Local setup

**Prerequisites:** Node.js 20+, a Supabase project.

1. `npm ci`
2. `cp .env.local.example .env.local` and fill in `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Optional: `NEXT_PUBLIC_ENABLE_TEST_LOGIN=true` for `/dev-login`; `NEXT_PUBLIC_DEV_MODE=true` skips the email-domain check in the login form.
3. In the Supabase SQL Editor, run `supabase/migrations/001` to `006` in order.
4. `npm run dev`, then open http://localhost:3000.
5. `npm test` runs the unit and database tests; no Supabase project needed.
6. To try the Requests page, `supabase/test-data/chat_requests_seed.sql` creates four pending requests to your account.

---

## Build status

- [x] Sign-in, onboarding, role derived from graduation year
- [x] Directory: search, filters, live availability badges
- [x] Profile: availability toggles with expiry and notes; inline edit
- [x] Coffee chat requests: send, accept or decline, email shared only after acceptance
- [x] Opportunities: post, express interest, close
- [x] CI: type check, tests, build on every PR
- [ ] Notification email when a request arrives or is answered
- [ ] Phone navigation (the top nav is hidden below tablet width)
- [ ] Hide `profiles.email` at the database level (today any signed-in member can read it)
- [ ] Community feed, direct messaging, admin dashboard

---

## Project context

Orion is a v1 pilot for UVA Darden only, sold to the school as a community tool. Scope is intentionally tight: no public profiles, résumé upload, video calls or native mobile app.
