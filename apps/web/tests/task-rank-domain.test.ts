import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { after, before, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { applyLocalMigrations } from "../lib/db/migrations.ts";
import { effectiveRankDomain, rankDomainFromCategory } from "../lib/domain/rank-task-domain.ts";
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

// ---------------------------------------------------------------------------
// "Counts toward" preview: the form mirrors the database mapping, so the badge
// can never promise a domain the XP trigger would not use.
// ---------------------------------------------------------------------------

test("the form preview matches the database category mapping", async () => {
  for (const category of ["work", "study", "health", "personal", "finance", "other"]) {
    assert.equal(
      rankDomainFromCategory(category as Parameters<typeof rankDomainFromCategory>[0]),
      await categoryDomain(category),
      `preview drifted for ${category}`,
    );
  }
});

test("the form preview resolves an override exactly like the database", async () => {
  assert.equal(effectiveRankDomain(null, "work"), await effectiveDomain(null, "work"));
  assert.equal(effectiveRankDomain("english", "study"), await effectiveDomain("english", "study"));
  assert.equal(effectiveRankDomain("health", "work"), await effectiveDomain("health", "work"));
});

// ---------------------------------------------------------------------------
// The LIFE RANK domain selector used to live inside the collapsed "More
// details" block, so a new task was always saved as Automatic (study →
// knowledge, work → career) and an English task could never reach English XP.
// Regression coverage: the selector and its "Counts toward" badge are rendered
// outside the details element.
// ---------------------------------------------------------------------------

test("the task form shows the domain selector and its preview outside More details", async () => {
  const source = await readFile(
    path.join(process.cwd(), "app", "(app)", "tasks", "task-form-dialog.tsx"),
    "utf8",
  );

  const detailsStart = source.indexOf("<details");
  const detailsEnd = source.indexOf("</details>");
  assert.ok(detailsStart > 0 && detailsEnd > detailsStart, "the form still has a details block");

  const domainSelect = source.indexOf('name="rankDomain"');
  assert.ok(domainSelect > 0, "the form has a rankDomain select");
  assert.ok(
    domainSelect < detailsStart,
    "the rankDomain select must be visible without expanding More details",
  );
  assert.equal(
    source.slice(detailsStart, detailsEnd).includes('name="rankDomain"'),
    false,
    "the rankDomain select must not be duplicated inside More details",
  );
  assert.equal(source.includes("Sẽ cộng vào"), true, "the effective-domain preview is missing");
  assert.equal(source.includes("effectiveRankDomain"), true, "the preview must use the shared mapping");
});

// ---------------------------------------------------------------------------
// The inspector had its own copy of the six domain options and no preview, so
// it could show a different word for the same database decision. It now reads
// the shared list and the shared mapping.
// ---------------------------------------------------------------------------

test("the task inspector uses the shared domain options and previews the effective domain", async () => {
  const source = await readFile(
    path.join(process.cwd(), "components", "domain", "task-inspector-drawer.tsx"),
    "utf8",
  );

  assert.equal(source.includes("RANK_DOMAIN_OPTIONS"), true, "the inspector must use the shared list");
  assert.equal(source.includes("effectiveRankDomain"), true, "the inspector must preview the mapping");
  assert.equal(source.includes("Sẽ cộng vào"), true, "the inspector preview is missing");
  assert.equal(
    source.includes('option value="english"'),
    false,
    "the inspector must not hardcode a second copy of the domain options",
  );
});

// ---------------------------------------------------------------------------
// Phase 5 pre-flight: the inspector's Kind select had an `optional` value that
// is not a TaskKind, so opening a Bonus task and saving silently corrupted (or
// was rejected for) its kind. Regression coverage:
//   * the canonical vocabulary is still must_do | should_do | bonus;
//   * the inspector offers exactly those values;
//   * a Bonus task survives an edit round-trip in the database.
// ---------------------------------------------------------------------------

test("the task form accepts every canonical kind and rejects `optional`", () => {
  for (const kind of ["must_do", "should_do", "bonus"]) {
    const parsed = taskFormSchema.safeParse(taskForm({ kind }));
    assert.equal(parsed.success, true, `expected ${kind} to be accepted`);
    assert.equal(parsed.success ? parsed.data.kind : null, kind);
  }

  const legacy = taskFormSchema.safeParse(taskForm({ kind: "optional" }));
  assert.equal(legacy.success, false, "`optional` is not a TaskKind");
});

test("the task inspector Kind select only offers canonical TaskKind values", async () => {
  const source = await readFile(
    path.join(process.cwd(), "components", "domain", "task-inspector-drawer.tsx"),
    "utf8",
  );
  const kindSelect = source.slice(source.indexOf('<Select name="kind"'));
  const options = [...kindSelect.slice(0, 600).matchAll(/<option value="([^"]+)"/g)].map(
    (match) => match[1],
  );

  assert.deepEqual(options, ["must_do", "should_do", "bonus"]);
  assert.equal(source.includes('value="optional"'), false, "`optional` must not appear as a value");
});

test("a Bonus task keeps its kind through an edit and save", async () => {
  await db.exec("begin");
  let taskId: string;
  try {
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [USER_ID]);
    await db.exec("set local role authenticated");
    const created = await db.query<{ id: string; kind: string }>(
      `insert into public.tasks
         (user_id, title, category, kind, priority, estimated_minutes,
          required_focus_minutes, rank_domain)
       values ($1, 'Bonus task', 'other', 'bonus', 'low', 20, 0, 'personal')
       returning id, kind::text as kind`,
      [USER_ID],
    );
    assert.equal(created.rows[0]!.kind, "bonus");
    taskId = created.rows[0]!.id;

    // Exactly what the inspector submits: the same kind plus a new title.
    const updated = await db.query<{ kind: string; title: string }>(
      `update public.tasks set title = 'Bonus task (edited)', kind = 'bonus'
        where id = $1 returning kind::text as kind, title`,
      [taskId],
    );
    await db.exec("commit");
    assert.equal(updated.rows[0]!.kind, "bonus");
    assert.equal(updated.rows[0]!.title, "Bonus task (edited)");
  } catch (error) {
    await db.exec("rollback").catch(() => undefined);
    throw error;
  }

  const stored = await db.query<{ kind: string }>(
    "select kind::text as kind from public.tasks where id = $1",
    [taskId],
  );
  assert.equal(stored.rows[0]!.kind, "bonus");
});
