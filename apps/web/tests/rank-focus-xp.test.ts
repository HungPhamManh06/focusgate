import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { after, before, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { applyLocalMigrations } from "../lib/db/migrations.ts";
import {
  RANK_FOCUS_XP_BLOCK_MINUTES,
  RANK_FOCUS_XP_PER_BLOCK,
  rankFocusXp,
} from "../lib/domain/rank-focus-xp.ts";

/**
 * Focus XP display mirror (migration 0022).
 *
 * The focus screen shows what a verified session is worth, and why a short one
 * is worth nothing. That label must never promise XP the trigger would not pay,
 * so this suite compares the helper with the exact SQL expression and with a
 * real ledger row written by `fn_rank_award_focus_session`.
 */

const REPO_ROOT = path.resolve(process.cwd(), "../..");
const MIGRATIONS_DIR = path.join(REPO_ROOT, "supabase", "migrations");
const BOOTSTRAP_SQL = path.join(process.cwd(), "lib", "db", "local", "bootstrap.sql");

const user = (suffix: string) => `53000000-0000-4000-8000-0000000000${suffix}`;
const U_SESSION = user("01");

let db: PGlite;
let clientCounter = 0;

async function asWriter<T>(fn: () => Promise<T>): Promise<T> {
  await db.exec("reset role");
  await db.query("select set_config('focusgate.rank', 'on', false)");
  try {
    return await fn();
  } finally {
    await db.query("select set_config('focusgate.rank', '', false)");
    await db.exec("reset role");
  }
}

before(async () => {
  db = new PGlite();
  await db.exec(await readFile(BOOTSTRAP_SQL, "utf8"));
  await applyLocalMigrations(db, MIGRATIONS_DIR);

  await db.exec("reset role");
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data)
     values ($1, $2, '{"display_name":"Focus XP"}'::jsonb)`,
    [U_SESSION, `${U_SESSION}@focusgate.local`],
  );
  await db.query("update public.profiles set timezone = 'UTC' where id = $1", [U_SESSION]);
});

after(async () => {
  await db.close();
});

test("the mirror matches the SQL expression for every block boundary", async () => {
  const values = [0, 1, 10, 24, 25, 49, 50, 74, 75, 600, 1200];

  for (const minutes of values) {
    const res = await db.query<{ xp: number }>(
      `select (($1::integer / $2::integer) * $3::integer) as xp`,
      [minutes, RANK_FOCUS_XP_BLOCK_MINUTES, RANK_FOCUS_XP_PER_BLOCK],
    );
    assert.equal(
      rankFocusXp(minutes),
      res.rows[0]!.xp,
      `preview drifted from migration 0022 at ${minutes} credited minutes`,
    );
  }
});

test("the preview never promises XP below the first block", () => {
  assert.equal(rankFocusXp(0), 0);
  assert.equal(rankFocusXp(24), 0);
  assert.equal(rankFocusXp(25), 5);
  assert.equal(rankFocusXp(49), 5);
  assert.equal(rankFocusXp(50), 10);
});

test("a real verified session pays exactly the previewed amount", async () => {
  const plannedMinutes = 50;

  const seeded = await asWriter(async () => {
    const task = await db.query<{ id: string }>(
      `insert into public.tasks
         (user_id, title, category, kind, priority, estimated_minutes,
          required_focus_minutes, rank_domain)
       values ($1, 'Focus XP task', 'other', 'must_do', 'medium', 50, 0, 'english')
       returning id`,
      [U_SESSION],
    );
    const taskId = task.rows[0]!.id;

    const plan = await db.query<{ id: string }>(
      `insert into public.daily_plans (user_id, plan_date, status)
       values ($1, current_date, 'draft') returning id`,
      [U_SESSION],
    );

    await db.query(
      `insert into public.daily_plan_tasks (plan_id, task_id, user_id, kind)
       values ($1, $2, $3, 'must_do')`,
      [plan.rows[0]!.id, taskId, U_SESSION],
    );

    const device = await db.query<{ id: string }>(
      `insert into public.devices (user_id, name, platform)
       values ($1, 'focus-xp-device', 'windows')
       on conflict (user_id, name) do update set platform = 'windows'
       returning id`,
      [U_SESSION],
    );

    clientCounter += 1;
    const session = await db.query<{ id: string }>(
      `insert into public.focus_sessions
         (user_id, task_id, device_id, client_id, mode, planned_minutes,
          actual_minutes, status, started_at)
       values ($1, $2, $3, $4, 'custom', $5, $5, 'running',
               now() - make_interval(mins => $5 + 10))
       returning id`,
      [U_SESSION, taskId, device.rows[0]!.id, `focus-xp-client-${clientCounter}`, plannedMinutes],
    );
    return session.rows[0]!.id;
  });

  await asWriter(() =>
    db.query(
      `update public.focus_sessions
          set status = 'completed',
              ended_at = started_at + make_interval(mins => $2)
        where id = $1`,
      [seeded, plannedMinutes],
    ),
  );

  const ledger = await db.query<{ xp: number; domain: string }>(
    `select xp, domain from public.rank_xp_ledger
      where user_id = $1 and source = 'focus_session' and source_id = $2`,
    [U_SESSION, seeded],
  );

  assert.equal(ledger.rows.length, 1, "the trigger wrote one focus XP row");
  assert.equal(ledger.rows[0]!.domain, "english", "the linked task decides the domain");
  assert.equal(ledger.rows[0]!.xp, rankFocusXp(plannedMinutes));
  assert.equal(ledger.rows[0]!.xp, 10);
});

test("an unlinked verified session pays personal-domain XP", async () => {
  const sessionId = await asWriter(async () => {
    const device = await db.query<{ id: string }>(
      `insert into public.devices (user_id, name, platform)
       values ($1, 'focus-xp-unlinked-device', 'windows')
       on conflict (user_id, name) do update set platform = 'windows'
       returning id`,
      [U_SESSION],
    );
    const session = await db.query<{ id: string }>(
      `insert into public.focus_sessions
         (user_id, task_id, device_id, client_id, mode, planned_minutes,
          actual_minutes, status, started_at)
       values ($1, null, $2, 'focus-xp-unlinked', 'custom', 30, 30, 'running',
               now() - interval '40 minutes')
       returning id`,
      [U_SESSION, device.rows[0]!.id],
    );
    return session.rows[0]!.id;
  });

  await asWriter(() =>
    db.query(
      `update public.focus_sessions
          set status = 'completed',
              ended_at = started_at + interval '30 minutes'
        where id = $1`,
      [sessionId],
    ),
  );

  const ledger = await db.query<{ xp: number; domain: string }>(
    `select xp, domain from public.rank_xp_ledger
      where user_id = $1 and source = 'focus_session' and source_id = $2`,
    [U_SESSION, sessionId],
  );
  assert.equal(ledger.rows.length, 1);
  assert.equal(ledger.rows[0]!.domain, "personal");
  assert.equal(ledger.rows[0]!.xp, rankFocusXp(30));
});

test("mood recovery XP is server-priced and paid once per challenge per day", async () => {
  const claim = async () => {
    await db.exec("begin");
    try {
      await db.query("select set_config('request.jwt.claim.sub', $1, true)", [U_SESSION]);
      await db.exec("set local role authenticated");
      const res = await db.query<{ res: Record<string, unknown> }>(
        "select public.rpc_claim_mood_recovery_xp('desk-reset') as res",
      );
      await db.exec("commit");
      return res.rows[0]!.res;
    } catch (error) {
      await db.exec("rollback").catch(() => undefined);
      throw error;
    }
  };

  const first = await claim();
  assert.equal(first.xp, 10);
  assert.equal(first.duplicate, false);

  const second = await claim();
  assert.equal(second.duplicate, true);
  assert.equal(second.xp, 0);

  const ledger = await db.query<{ n: number }>(
    `select count(*)::int as n from public.rank_xp_ledger
      where user_id = $1 and source = 'mood_recovery'`,
    [U_SESSION],
  );
  assert.equal(ledger.rows[0]!.n, 1);
});
