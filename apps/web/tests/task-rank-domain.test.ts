import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { after, before, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { applyLocalMigrations } from "../lib/db/migrations.ts";
import { taskFormSchema } from "../lib/validation.ts";

/**
 * Task → LIFE RANK domain selection (Phase 4).
 *
 * The authoritative mapping lives in the database (`fn_rank_domain_from_category`
 * / `fn_rank_effective_domain`, migration 0022); these tests exercise those
 * functions and the `tasks.rank_domain` column against the real migrations, so
 * the UI selector cannot drift from the XP trigger.
 */

const REPO_ROOT = path.resolve(process.cwd(), "../..");
const MIGRATIONS_DIR = path.join(REPO_ROOT, "supabase", "migrations");
const BOOTSTRAP_SQL = path.join(process.cwd(), "lib", "db", "local", "bootstrap.sql");

const USER_ID = "20000000-0000-4000-8000-000000000001";

let db: PGlite;

before(async () => {
  db = new PGlite();
  await db.exec(await readFile(BOOTSTRAP_SQL, "utf8"));
  await applyLocalMigrations(db, MIGRATIONS_DIR);
  await db.exec("reset role");
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data)
     values ($1, $2, '{"display_name":"Domain Selector"}'::jsonb)`,
    [USER_ID, `${USER_ID}@focusgate.local`],
  );
});

after(async () => {
  await db.close();
});

async function categoryDomain(category: string): Promise<string> {
  const res = await db.query<{ domain: string }>(
    "select public.fn_rank_domain_from_category($1::public.task_category) as domain",
    [category],
  );
  return res.rows[0]!.domain;
}

async function effectiveDomain(
  rankDomain: string | null,
  category: string,
): Promise<string> {
  const res = await db.query<{ domain: string }>(
    "select public.fn_rank_effective_domain($1::text, $2::public.task_category) as domain",
    [rankDomain, category],
  );
  return res.rows[0]!.domain;
}

async function insertTask(category: string, rankDomain: string | null) {
  await db.exec("begin");
  try {
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [USER_ID]);
    await db.exec("set local role authenticated");
    const res = await db.query<{ id: string; rank_domain: string | null }>(
      `insert into public.tasks
         (user_id, title, category, kind, priority, estimated_minutes,
          required_focus_minutes, rank_domain)
       values ($1, 'Domain selector task', $2::public.task_category, 'must_do',
               'medium', 30, 0, $3)
       returning id, rank_domain`,
      [USER_ID, category, rankDomain],
    );
    await db.exec("commit");
    return res.rows[0]!;
  } catch (error) {
    await db.exec("rollback").catch(() => undefined);
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Automatic mapping (rank_domain is NULL)
// ---------------------------------------------------------------------------

test("automatic mapping follows the category", async () => {
  assert.equal(await categoryDomain("study"), "knowledge");
  assert.equal(await categoryDomain("work"), "career");
  assert.equal(await categoryDomain("health"), "health");
  assert.equal(await categoryDomain("personal"), "personal");
  assert.equal(await categoryDomain("finance"), "personal");
  assert.equal(await categoryDomain("other"), "personal");
});

test("a null override resolves to the category mapping", async () => {
  assert.equal(await effectiveDomain(null, "study"), "knowledge");
  assert.equal(await effectiveDomain(null, "work"), "career");
  assert.equal(await effectiveDomain(null, "health"), "health");
  assert.equal(await effectiveDomain(null, "other"), "personal");
});

// ---------------------------------------------------------------------------
// Explicit overrides
// ---------------------------------------------------------------------------

test("an English override wins over a study category", async () => {
  assert.equal(await effectiveDomain("english", "study"), "english");
});

test("every domain can be set as an override", async () => {
  for (const domain of ["knowledge", "english", "career", "health", "personal"]) {
    assert.equal(await effectiveDomain(domain, "work"), domain);
  }
});

test("older tasks without a domain keep rank_domain null", async () => {
  const task = await insertTask("study", null);

  assert.equal(task.rank_domain, null);
  const stored = await db.query<{ rank_domain: string | null }>(
    "select rank_domain from public.tasks where id = $1",
    [task.id],
  );
  assert.equal(stored.rows[0]!.rank_domain, null);
  assert.equal(await effectiveDomain(stored.rows[0]!.rank_domain, "study"), "knowledge");
});

test("an explicit domain is stored on the task", async () => {
  const task = await insertTask("study", "english");
  assert.equal(task.rank_domain, "english");

  const stored = await db.query<{ rank_domain: string | null }>(
    "select rank_domain from public.tasks where id = $1",
    [task.id],
  );
  assert.equal(stored.rows[0]!.rank_domain, "english");
});

test("the database rejects an unknown domain", async () => {
  await assert.rejects(
    () => insertTask("study", "gaming"),
    (error: unknown) => (error as { code?: string }).code === "23514",
  );
});

// ---------------------------------------------------------------------------
// Server-side form validation
// ---------------------------------------------------------------------------

function taskForm(overrides: Record<string, unknown> = {}) {
  return {
    title: "Practice English listening",
    description: "",
    category: "study",
    kind: "must_do",
    priority: "medium",
    estimatedMinutes: 30,
    requiredFocusMinutes: 0,
    dueDate: "",
    isDailyHabit: false,
    ...overrides,
  };
}

test("the task form defaults the domain selector to Automatic", () => {
  const parsed = taskFormSchema.safeParse(taskForm());
  assert.equal(parsed.success, true);
  assert.equal(parsed.success ? parsed.data.rankDomain : null, "auto");
});

test("the task form accepts Automatic and every domain", () => {
  for (const value of ["auto", "knowledge", "english", "career", "health", "personal"]) {
    const parsed = taskFormSchema.safeParse(taskForm({ rankDomain: value }));
    assert.equal(parsed.success, true, `expected ${value} to be accepted`);
  }
});

test("the task form rejects domains outside the canonical five", () => {
  for (const value of ["gaming", "STUDY", "Knowledge", "", "english "]) {
    const parsed = taskFormSchema.safeParse(taskForm({ rankDomain: value }));
    assert.equal(parsed.success, false, `expected ${JSON.stringify(value)} to be rejected`);
  }
});
