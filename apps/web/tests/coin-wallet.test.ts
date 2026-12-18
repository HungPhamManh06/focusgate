import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { after, before, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { applyLocalMigrations } from "../lib/db/migrations.ts";

const REPO_ROOT = path.resolve(process.cwd(), "../..");
const MIGRATIONS_DIR = path.join(REPO_ROOT, "supabase", "migrations");
const BOOTSTRAP_SQL = path.join(process.cwd(), "lib", "db", "local", "bootstrap.sql");

const U_A = "63000000-0000-4000-8000-000000000001";
const U_B = "63000000-0000-4000-8000-000000000002";

let db: PGlite;

async function asUser<T>(userId: string, fn: (tx: PGlite) => Promise<T>): Promise<T> {
  await db.exec("begin");
  try {
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
    await db.exec("set local role authenticated");
    const result = await fn(db);
    await db.exec("commit");
    return result;
  } catch (error) {
    await db.exec("rollback").catch(() => undefined);
    throw error;
  }
}

async function asWriter<T>(fn: () => Promise<T>): Promise<T> {
  await db.exec("reset role");
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
  }
}

before(async () => {
  db = new PGlite();
  await db.exec(await readFile(BOOTSTRAP_SQL, "utf8"));
  await applyLocalMigrations(db, MIGRATIONS_DIR);
  await db.exec("reset role");
  for (const id of [U_A, U_B]) {
    await db.query(
      `insert into auth.users (id, email, raw_user_meta_data)
       values ($1, $2, '{"display_name":"Coin Tester"}'::jsonb)`,
      [id, `${id}@focusgate.local`],
    );
  }
});

after(async () => {
  await db.close();
});

test("coin wallet: default 25, migrate once, dice round settles on the server", async () => {
  const initial = await asUser(U_A, async (tx) => {
    const res = await tx.query<{ r: { balance: number; version: number } }>(
      "select public.rpc_coin_wallet_get() as r",
    );
    return res.rows[0]!.r;
  });
  assert.equal(initial.balance, 25);

  const migrated = await asUser(U_A, async (tx) => {
    const res = await tx.query<{ r: { balance: number; applied: boolean } }>(
      "select public.rpc_coin_migrate_local(120, 'test-migration-0001') as r",
    );
    return res.rows[0]!.r;
  });
  assert.equal(migrated.balance, 120);
  assert.equal(migrated.applied, true);

  // A second migration with a larger local value is ignored.
  const again = await asUser(U_A, async (tx) => {
    const res = await tx.query<{ r: { balance: number; applied: boolean } }>(
      "select public.rpc_coin_migrate_local(99999, 'test-migration-0002') as r",
    );
    return res.rows[0]!.r;
  });
  assert.equal(again.balance, 120);
  assert.equal(again.applied, false);

  const started = await asUser(U_A, async (tx) => {
    const res = await tx.query<{ r: { roundId: string } }>(
      "select public.rpc_tai_xiu_start() as r",
    );
    return res.rows[0]!.r;
  });
  assert.ok(started.roundId);

  // Betting before the 15-second window fails.
  await assert.rejects(
    () =>
      asUser(U_A, (tx) =>
        tx.query("select public.rpc_tai_xiu_bet($1, 'tai', 10, 'bet-0001')", [started.roundId]),
      ),
    (error: unknown) => /round_locked/i.test(String((error as Error).message)),
  );

  // Another account cannot bet on this round.
  await asWriter(() =>
    db.query("update public.tai_xiu_rounds set opens_at = now() - interval '1 second' where id = $1", [
      started.roundId,
    ]),
  );
  await assert.rejects(
    () =>
      asUser(U_B, (tx) =>
        tx.query("select public.rpc_tai_xiu_bet($1, 'tai', 10, 'bet-0002')", [started.roundId]),
      ),
    (error: unknown) => /round_not_found/i.test(String((error as Error).message)),
  );

  const bet = await asUser(U_A, async (tx) => {
    const res = await tx.query<{
      r: { won: boolean; payout: number; net: number; balance: number; dice: number[]; total: number };
    }>("select public.rpc_tai_xiu_bet($1, 'tai', 10, 'bet-0001') as r", [started.roundId]);
    return res.rows[0]!.r;
  });
  assert.equal(bet.dice.length, 3);
  assert.equal(bet.payout, bet.won ? 20 : 0);
  assert.equal(bet.net, bet.won ? 10 : -10);
  assert.equal(bet.balance, 120 + bet.net);

  // The same round cannot be settled twice.
  await assert.rejects(
    () =>
      asUser(U_A, (tx) =>
        tx.query("select public.rpc_tai_xiu_bet($1, 'tai', 10, 'bet-0003')", [started.roundId]),
      ),
    (error: unknown) => /round_already_settled/i.test(String((error as Error).message)),
  );

  // Insufficient coins is rejected without changing the wallet.
  const next = await asUser(U_A, async (tx) => {
    const res = await tx.query<{ r: { roundId: string } }>("select public.rpc_tai_xiu_start() as r");
    return res.rows[0]!.r;
  });
  await asWriter(() =>
    db.query("update public.tai_xiu_rounds set opens_at = now() - interval '1 second' where id = $1", [
      next.roundId,
    ]),
  );
  await assert.rejects(
    () =>
      asUser(U_A, (tx) =>
        tx.query("select public.rpc_tai_xiu_bet($1, 'tai', 9999, 'bet-0004')", [next.roundId]),
      ),
    (error: unknown) => /insufficient_coins/i.test(String((error as Error).message)),
  );
});

test("coin wallet: clients cannot write tables or call the internal apply RPC", async () => {
  await assert.rejects(
    () =>
      asUser(U_A, (tx) =>
        tx.query("update public.coin_wallets set balance = 999999 where user_id = $1", [U_A]),
      ),
    (error: unknown) => /permission denied|row-level security/i.test(String((error as Error).message)),
  );
  await assert.rejects(
    () =>
      asUser(U_A, (tx) =>
        tx.query("select public.rpc_coin_apply(5000, 'task_reward', 'forged', 'forged-0001')"),
      ),
    (error: unknown) => /permission denied/i.test(String((error as Error).message)),
  );
  const foreign = await asUser(U_B, async (tx) => {
    const res = await tx.query<{ n: number }>(
      "select count(*)::int as n from public.coin_wallets where user_id = $1",
      [U_A],
    );
    return res.rows[0]!.n;
  });
  assert.equal(foreign, 0, "another account cannot read the wallet");
});

test("coin wallet 0035: verified task, focus, plan & activity rewards credit wallet idempotently", async () => {
  // User U_A currently has wallet from test 1; read starting balance
  const start = await asUser(U_A, async (tx) => {
    const res = await tx.query<{ r: { balance: number } }>("select public.rpc_coin_wallet_get() as r");
    return res.rows[0]!.r.balance;
  });

  // Seed a completed task & completed focus session & completed plan for U_A
  const seeded = await asWriter(async () => {
    const devRes = await db.query<{ id: string }>(
      "insert into public.devices (user_id, name, platform) values ($1, 'Coin Phone', 'android') returning id",
      [U_A],
    );
    const taskRes = await db.query<{ id: string }>(
      `insert into public.tasks (user_id, title, kind, priority, estimated_minutes, required_focus_minutes, status, completed_at)
       values ($1, 'Finish report', 'must_do', 'high', 50, 0, 'completed', now())
       returning id`,
      [U_A],
    );
    const focusRes = await db.query<{ id: string }>(
      `insert into public.focus_sessions (user_id, device_id, client_id, mode, planned_minutes, min_valid_minutes, actual_minutes, status, is_valid, started_at, ended_at)
       values ($1, $2, 'coin-focus-1', 'pomodoro_25_5', 25, 1, 25, 'completed', true, now() - interval '25 minutes', now())
       returning id`,
      [U_A, devRes.rows[0]!.id],
    );
    const planRes = await db.query<{ id: string }>(
      `insert into public.daily_plans (user_id, plan_date, status)
       values ($1, current_date, 'completed')
       returning id`,
      [U_A],
    );
    return {
      taskId: taskRes.rows[0]!.id,
      sessionId: focusRes.rows[0]!.id,
      planId: planRes.rows[0]!.id,
    };
  });

  // Task reward: must_do (18) + high priority (3) + >=45m (4) = 25 coins
  const taskClaim = await asUser(U_A, async (tx) => {
    const res = await tx.query<{ r: { coinsEarned: number; balance: number; applied: boolean } }>(
      "select public.rpc_coin_claim_task_reward($1, 1.0, 0, '2026-12-18') as r",
      [seeded.taskId],
    );
    return res.rows[0]!.r;
  });
  assert.equal(taskClaim.applied, true);
  assert.equal(taskClaim.coinsEarned, 25);
  assert.equal(taskClaim.balance, start + 25);

  // Focus reward: 25 valid minutes * 2 = 50 coins
  const focusClaim = await asUser(U_A, async (tx) => {
    const res = await tx.query<{ r: { coinsEarned: number; balance: number; applied: boolean } }>(
      "select public.rpc_coin_claim_focus_reward($1) as r",
      [seeded.sessionId],
    );
    return res.rows[0]!.r;
  });
  assert.equal(focusClaim.applied, true);
  assert.equal(focusClaim.coinsEarned, 50);
  assert.equal(focusClaim.balance, start + 75);

  // Plan reward: +40 coins
  const planClaim = await asUser(U_A, async (tx) => {
    const res = await tx.query<{ r: { coinsEarned: number; balance: number; applied: boolean } }>(
      "select public.rpc_coin_claim_plan_reward($1) as r",
      [seeded.planId],
    );
    return res.rows[0]!.r;
  });
  assert.equal(planClaim.applied, true);
  assert.equal(planClaim.coinsEarned, 40);
  assert.equal(planClaim.balance, start + 115);

  // Activity reward: distraction_resist (+12) and decor_purchase (-30)
  const resist = await asUser(U_A, async (tx) => {
    const res = await tx.query<{ r: { coinsEarned: number; balance: number; applied: boolean } }>(
      "select public.rpc_coin_claim_activity('distraction_resist', 'tiktok', 'resist-001', null) as r",
    );
    return res.rows[0]!.r;
  });
  assert.equal(resist.coinsEarned, 12);
  assert.equal(resist.balance, start + 127);

  const buyBonsai = await asUser(U_A, async (tx) => {
    const res = await tx.query<{ r: { coinsEarned: number; balance: number; applied: boolean } }>(
      "select public.rpc_coin_claim_activity('decor_purchase', 'bonsai', 'decor-bonsai-001', null) as r",
    );
    return res.rows[0]!.r;
  });
  assert.equal(buyBonsai.applied, true);
  assert.equal(buyBonsai.coinsEarned, -30);
  assert.equal(buyBonsai.balance, start + 97);

  // Cannot claim task reward for another user's task
  await assert.rejects(
    () =>
      asUser(U_B, (tx) =>
        tx.query("select public.rpc_coin_claim_task_reward($1, 1.0, 0, '2026-12-18')", [seeded.taskId]),
      ),
    (error: unknown) => /task_not_found/i.test(String((error as Error).message)),
  );
});
