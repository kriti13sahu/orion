// Database rules, tested against the real migrations in an in-memory Postgres (PGlite).
// Supabase's auth schema is stubbed: auth.uid() reads a session setting we set per test.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const ROOT = process.cwd();
const ALUM = "00000000-0000-0000-0000-00000000000a"; // class of 2019
const STUDENT = "00000000-0000-0000-0000-00000000000b"; // class of 2099, a student for decades

async function freshDatabase() {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  await db.exec(`
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    create role authenticated;
    grant usage on schema auth to authenticated;
  `);
  const dir = join(ROOT, "supabase", "migrations");
  for (const file of readdirSync(dir).sort()) {
    // PGlite has no pgcrypto; gen_random_uuid() is built into Postgres 13+.
    await db.exec(readFileSync(join(dir, file), "utf8").replace(/create extension[^;]*;/gi, ""));
  }
  await db.exec(`
    grant usage on schema public to authenticated;
    grant select, insert, update, delete on all tables in schema public to authenticated;
    insert into auth.users values ('${ALUM}', 'alum@darden.virginia.edu'), ('${STUDENT}', 'student@virginia.edu');
    insert into public.profiles (id, email, full_name, graduation_year) values
      ('${ALUM}', 'alum@darden.virginia.edu', 'Alum', 2019),
      ('${STUDENT}', 'student@virginia.edu', 'Student', 2099);
    insert into public.chat_requests (id, from_user_id, to_user_id, message) values
      ('10000000-0000-0000-0000-000000000001', '${STUDENT}', '${ALUM}', 'Could we talk?'),
      ('10000000-0000-0000-0000-000000000002', '${STUDENT}', '${ALUM}', 'Another question');
  `);
  // Run one statement as a signed-in member, with row-level security applied.
  const as = async (uid: string, sql: string) => {
    await db.exec(`set role authenticated; set app.uid = '${uid}';`);
    try {
      return await db.query<Record<string, unknown>>(sql);
    } finally {
      await db.exec(`reset role; reset app.uid;`);
    }
  };
  return { db, as };
}

test("a recipient's answer is timestamped, and an answered request is locked", async () => {
  const { as } = await freshDatabase();
  const accepted = await as(ALUM, `update public.chat_requests set status = 'accepted'
    where id = '10000000-0000-0000-0000-000000000001' and status = 'pending' returning responded_at`);
  assert.equal(accepted.rows.length, 1);
  assert.ok(accepted.rows[0].responded_at, "responded_at is set when the status changes");

  // The Requests page only updates pending rows, so a second answer matches nothing...
  const again = await as(ALUM, `update public.chat_requests set status = 'declined'
    where id = '10000000-0000-0000-0000-000000000001' and status = 'pending' returning id`);
  assert.equal(again.rows.length, 0);
  // ...and a direct API call that skips that filter is rejected by the database.
  await assert.rejects(
    as(ALUM, `update public.chat_requests set status = 'declined' where id = '10000000-0000-0000-0000-000000000001'`),
    /Request already answered/
  );
});

test("a recipient can change only the status of a request", async () => {
  const { as } = await freshDatabase();
  await assert.rejects(
    as(ALUM, `update public.chat_requests set message = 'edited' where id = '10000000-0000-0000-0000-000000000002'`),
    /Only the status of a request can change/
  );
});

test("the sender cannot answer their own request", async () => {
  const { as } = await freshDatabase();
  const result = await as(STUDENT, `update public.chat_requests set status = 'accepted'
    where id = '10000000-0000-0000-0000-000000000002' returning id`);
  assert.equal(result.rows.length, 0);
});

test("students can post a co-founder search but not a job", async () => {
  const { as } = await freshDatabase();
  await as(STUDENT, `insert into public.opportunities (posted_by, type, title, company, description)
    values ('${STUDENT}', 'cofounder', 'Co-founder', 'Startup', 'Building something')`);
  await assert.rejects(
    as(STUDENT, `insert into public.opportunities (posted_by, type, title, company, description)
      values ('${STUDENT}', 'job', 'Analyst', 'Acme', 'A job')`),
    /row-level security/
  );
});

test("alumni can post a job, but nobody can post as someone else", async () => {
  const { as } = await freshDatabase();
  await as(ALUM, `insert into public.opportunities (posted_by, type, title, company, description)
    values ('${ALUM}', 'job', 'Director', 'Acme', 'A job')`);
  await assert.rejects(
    as(STUDENT, `insert into public.opportunities (posted_by, type, title, company, description)
      values ('${ALUM}', 'cofounder', 'x', 'x', 'x')`),
    /row-level security/
  );
});

test("interest in a closed role is rejected", async () => {
  const { db, as } = await freshDatabase();
  await db.exec(`insert into public.opportunities (id, posted_by, type, title, company, description, is_active)
    values ('20000000-0000-0000-0000-000000000001', '${ALUM}', 'job', 'Director', 'Acme', 'A job', false)`);
  await assert.rejects(
    as(STUDENT, `insert into public.opportunity_applications (opportunity_id, applicant_id)
      values ('20000000-0000-0000-0000-000000000001', '${STUDENT}')`),
    /Opportunity is closed/
  );
});

test("every OEC query runs against the current schema", async () => {
  const { db } = await freshDatabase();
  const statements = readFileSync(join(ROOT, "supabase", "queries", "oec.sql"), "utf8")
    .split(/;\s*\n/)
    .map((s) => s.trim())
    .filter((s) => /\bselect\b/i.test(s));
  assert.ok(statements.length >= 8, "found the OEC queries");
  for (const sql of statements) {
    const result = await db.query(sql);
    assert.equal(result.rows.length, 1);
  }
});
