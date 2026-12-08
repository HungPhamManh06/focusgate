import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { after, before, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { applyLocalMigrations } from "../lib/db/migrations.ts";
import {
  loadRankChallengesLocal,
  mapRankChallengeOverview,
  mapRankQuest,
} from "../lib/data/rank-challenges-local.ts";
import { createRankRpcError, loadRankWithDiagnostics } from "../lib/data/rank-diagnostics.ts";

/**
 * LIFE RANK quest and boss challenges (Phase 5, migration 0024).
 *
 * The real migrations run in PGlite and every call goes through an
 * `authenticated` transaction with `request.jwt.claim.sub` set — the same
 * context `withUser()` provides in the app.
 *
 * LIMITATION: PGlite has a single connection, so nothing here proves real
 * multi-connection concurrency. Duplicate-assignment protection is verified by
 * replaying the RPC and by the unique indexes / advisory lock in the schema,
 * not by racing two live connections.
 */

const REPO_ROOT = path.resolve(process.cwd(), "../..");
const MIGRATIONS_DIR = path.join(REPO_ROOT, "supabase", "migrations");
const BOOTSTRAP_SQL = path.join(process.cwd(), "lib", "db", "local", "bootstrap.sql");

const user = (suffix: string) => `30000000-0000-4000-8000-0000000000${suffix}`;

const USER_ASSIGN = user("01");
const USER_REPLAY = user("02");
const USER_TZ = user("03");
const USER_NEXT_PERIOD = user("04");
const USER_TASK_METRIC = user("05");
const USER_FOCUS_METRIC = user("06");
const USER_DAYS = user("07");
const USER_WRONG_DOMAIN = user("08");
const USER_INVALID_SESSION = user("09");
const USER_EXPIRED = user("0a");
const USER_COMPLETE_ONCE = user("0b");
const USER_PARTIAL_CAP = user("0c");
const USER_FULL_CAP = user("0d");
const USER_BOSS = user("0e");
const USER_BOSS_DOMAIN = user("0f");
const USER_BOSS_DEFEAT = user("10");
const USER_BOSS_CAP = user("11");
const USER_BOSS_ROLLOVER = user("12");
const USER_OTHER = user("13");
const USER_FIRST_TASK = user("14");
const USER_FIRST_FOCUS = user("15");
const USER_SEASON_KEY = user("16");

const ALL_USERS = [
  USER_ASSIGN,
  USER_REPLAY,
  USER_TZ,
  USER_NEXT_PERIOD,
  USER_TASK_METRIC,
  USER_FOCUS_METRIC,
  USER_DAYS,
  USER_WRONG_DOMAIN,
  USER_INVALID_SESSION,
  USER_EXPIRED,
  USER_COMPLETE_ONCE,
  USER_PARTIAL_CAP,
  USER_FULL_CAP,
  USER_BOSS,
  USER_BOSS_DOMAIN,
  USER_BOSS_DEFEAT,
  USER_BOSS_CAP,
  USER_BOSS_ROLLOVER,
  USER_OTHER,
  USER_FIRST_TASK,
  USER_FIRST_FOCUS,
  USER_SEASON_KEY,
];

let db: PGlite;
let clientCounter = 0;
let keyCounter = 0;

// ---------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------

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

/** Superuser bypass used only to seed rows the engine would create itself. */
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

async function readChallenges(userId: string) {
  return asUser(userId, (tx) => loadRankChallengesLocal(tx, userId));
}

async function ensureSeasonId(userId: string): Promise<string> {
  return asUser(userId, async (tx) => {
    const res = await tx.query<{ res: { seasonId: string } }>(
      "select public.rpc_ensure_current_rank_season() as res",
    );
    return res.rows[0]!.res.seasonId;
  });
}

interface SeedQuestOptions {
  domain: string;
  metric: string;
  target?: number;
  progress?: number;
  xpReward?: number;
  period?: "daily" | "weekly";
  periodKey?: string;
  startsAt?: string;
  expiresAt?: string;
  status?: "active" | "completed" | "expired";
  title?: string;
}

async function seedQuest(
  userId: string,
  seasonId: string,
  options: SeedQuestOptions,
): Promise<string> {
  keyCounter += 1;
  const period = options.period ?? "daily";
  const target = options.target ?? 100;
  const progress = options.progress ?? 0;
  const status = options.status ?? "active";

  return asWriter(async () => {
    const res = await db.query<{ id: string }>(
      `insert into public.rank_quests
         (user_id, template_id, season_id, title_en, title_vi, description_en, description_vi,
          domain, difficulty, metric, target, progress, xp_reward, period, period_key,
          starts_at, expires_at, timezone_snapshot, status, completed_at, xp_granted)
       values ($1,
               (select id from public.rank_quest_templates where metric = $2 limit 1),
               $3, $4, $4, 'seed', 'seed', $5, 'easy', $2, $6, $7, $8, $9, $10,
               coalesce($11::timestamptz, now() - interval '1 hour'),
               coalesce($12::timestamptz, now() + interval '1 day'),
               'UTC', $13,
               case when $13 = 'completed' then now() else null end, 0)
       returning id`,
      [
        userId,
        options.metric,
        seasonId,
        options.title ?? `seed quest ${keyCounter}`,
        options.domain,
        target,
        progress,
        options.xpReward ?? 20,
        period,
        options.periodKey ?? `seed-${String(keyCounter).padStart(6, "0")}`,
        options.startsAt ?? null,
        options.expiresAt ?? null,
        status,
      ],
    );
    return res.rows[0]!.id;
  });
}

async function seedAdjustmentXp(userId: string, seasonId: string, xp: number): Promise<void> {
  keyCounter += 1;
  await asWriter(async () => {
    await db.query(
      `insert into public.rank_xp_ledger
         (user_id, season_id, domain, xp, source, idempotency_key,
          earned_on, timezone_snapshot, metadata)
       values ($1, $2, 'personal', $3, 'adjustment', $4,
               (now() at time zone 'UTC')::date, 'UTC', '{}'::jsonb)`,
      [userId, seasonId, xp, `challenge-cap-${String(keyCounter).padStart(6, "0")}`],
    );
  });
}

async function createPlanTask(userId: string, rankDomain: string): Promise<string> {
  return asUser(userId, async (tx) => {
    const task = await tx.query<{ id: string }>(
      `insert into public.tasks
         (user_id, title, category, kind, priority, estimated_minutes,
          required_focus_minutes, rank_domain)
       values ($1, 'Challenge task', 'other', 'must_do', 'medium', 30, 0, $2)
       returning id`,
      [userId, rankDomain],
    );
    const taskId = task.rows[0]!.id;

    const existing = await tx.query<{ id: string }>(
      "select id from public.daily_plans where user_id = $1 and plan_date = current_date",
      [userId],
    );
    let planId = existing.rows[0]?.id;
    if (!planId) {
      const plan = await tx.query<{ id: string }>(
        `insert into public.daily_plans (user_id, plan_date, status)
         values ($1, current_date, 'draft') returning id`,
        [userId],
      );
      planId = plan.rows[0]!.id;
    }

    const planTask = await tx.query<{ id: string }>(
      `insert into public.daily_plan_tasks (plan_id, task_id, user_id, kind)
       values ($1, $2, $3, 'must_do') returning id`,
      [planId, taskId, userId],
    );
    return planTask.rows[0]!.id;
  });
}

async function completePlanTask(userId: string, planTaskId: string): Promise<void> {
  await asUser(userId, async (tx) => {
    await tx.query(
      "update public.daily_plan_tasks set completed_at = now() where id = $1",
      [planTaskId],
    );
  });
}

/**
 * Simulates the server-side focus completion: a session is started, then moves
 * to `completed` with a real elapsed window. `focus_sessions` is only writable by
 * the backend RPCs, so this seeding step runs as the writer; the validity
 * calculation and the challenge triggers are the production ones.
 */
async function completeFocusSession(
  userId: string,
  rankDomain: string,
  minutes = 30,
): Promise<string> {
  const planTaskId = await createPlanTask(userId, rankDomain);

  return asWriter(async () => {
    const task = await db.query<{ task_id: string }>(
      "select task_id from public.daily_plan_tasks where id = $1",
      [planTaskId],
    );
    const taskId = task.rows[0]!.task_id;

    const device = await db.query<{ id: string }>(
      `insert into public.devices (user_id, name, platform)
       values ($1, 'challenge-test-device', 'windows')
       on conflict (user_id, name) do update set platform = 'windows'
       returning id`,
      [userId],
    );
    const deviceId = device.rows[0]!.id;

    clientCounter += 1;
    const session = await db.query<{ id: string }>(
      `insert into public.focus_sessions
         (user_id, task_id, device_id, client_id, mode, planned_minutes,
          actual_minutes, status, started_at)
       values ($1, $2, $3, $4, 'custom', $5, $5, 'running',
               now() - make_interval(mins => $5 + 10))
       returning id`,
      [userId, taskId, deviceId, `challenge-client-${clientCounter}`, minutes],
    );
    const sessionId = session.rows[0]!.id;

    await db.query(
      `update public.focus_sessions
          set status = 'completed',
              ended_at = started_at + make_interval(mins => $2)
        where id = $1`,
      [sessionId, minutes],
    );
    return sessionId;
  });
}

async function questProgress(questId: string): Promise<number> {
  const res = await db.query<{ progress: number }>(
    "select progress from public.rank_quests where id = $1",
    [questId],
  );
  return res.rows[0]!.progress;
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

before(async () => {
  db = new PGlite();
  await db.exec(await readFile(BOOTSTRAP_SQL, "utf8"));
  await applyLocalMigrations(db, MIGRATIONS_DIR);

  await db.exec("reset role");
  for (const userId of ALL_USERS) {
    await db.query(
      `insert into auth.users (id, email, raw_user_meta_data)
       values ($1, $2, '{"display_name":"Challenge"}'::jsonb)`,
      [userId, `${userId}@focusgate.local`],
    );
    await db.query("update public.profiles set timezone = 'UTC' where id = $1", [userId]);
  }
});

after(async () => {
  await db.close();
});

// ---------------------------------------------------------------------------
// Quest assignment
// ---------------------------------------------------------------------------

test("assignment: a new account gets three daily quests, two weekly and a boss", async () => {
  const overview = await readChallenges(USER_ASSIGN);

  assert.equal(overview.daily.length, 3);
  assert.equal(overview.weekly.length, 2);
  assert.ok(overview.boss);
  assert.equal(overview.boss?.status, "active");
  assert.equal(overview.boss?.progress, 0);
  assert.equal(overview.boss?.target, 600);

  assert.ok(overview.daily.every((quest) => quest.status === "active"));
  assert.ok(overview.daily.every((quest) => quest.target > 0 && quest.progress === 0));
  assert.ok(overview.daily.every((quest) => quest.period === "daily"));
  assert.ok(overview.weekly.every((quest) => quest.period === "weekly"));
  assert.ok(overview.daily.every((quest) => Date.parse(quest.expiresAt) > Date.now()));

  // Templates are diverse: the daily batch is never three quests of one domain.
  assert.ok(new Set(overview.daily.map((quest) => quest.domain)).size >= 2);
  assert.equal(overview.dailyCap, 0);
  assert.equal(overview.dailyXp, 0);
  assert.deepEqual(overview.history, []);
});

test("boss: user can customize active boss target time with anti-cheat guardrails", async () => {
  const before = await readChallenges(USER_ASSIGN);
  assert.equal(before.boss?.status, "active");
  assert.equal(before.boss?.target, 600);

  const updated = await asUser(USER_ASSIGN, async (tx) => {
    const res = await tx.query<{ res: { target: number; remaining: number } }>(
      "select public.rpc_set_rank_boss_target(900) as res",
    );
    return res.rows[0]!.res;
  });
  assert.equal(updated.target, 900);
  assert.equal(updated.remaining, 900);

  const after = await readChallenges(USER_ASSIGN);
  assert.equal(after.boss?.target, 900);

  await assert.rejects(
    () =>
      asUser(USER_ASSIGN, (tx) =>
        tx.query("select public.rpc_set_rank_boss_target(30)"),
      ),
    /between 60 and 6000/,
  );

  // Restore to 600 so downstream tests expecting default remain clean.
  await asUser(USER_ASSIGN, (tx) =>
    tx.query("select public.rpc_set_rank_boss_target(600)"),
  );
});

test("assignment: repeated reads never create a new assignment", async () => {
  const first = await readChallenges(USER_REPLAY);
  const second = await readChallenges(USER_REPLAY);
  const third = await readChallenges(USER_REPLAY);

  assert.deepEqual(
    second.daily.map((quest) => quest.id),
    first.daily.map((quest) => quest.id),
  );
  assert.deepEqual(
    third.weekly.map((quest) => quest.id),
    first.weekly.map((quest) => quest.id),
  );
  assert.equal(third.boss?.id, first.boss?.id);
  assert.equal(third.history.length, 0);

  // One row per (user, period, period key, template), so no duplicate batch.
  const counts = await db.query<{ period: string; n: number }>(
    `select period, count(*)::int as n
       from public.rank_quests
      where user_id = $1
      group by period
      order by period`,
    [USER_REPLAY],
  );
  assert.deepEqual(
    counts.rows.map((row) => [row.period, row.n]),
    [
      ["daily", 3],
      ["weekly", 2],
    ],
  );
});

test("assignment: daily uses the local calendar day and weekly starts on Monday", async () => {
  await db.query("update public.profiles set timezone = 'Asia/Ho_Chi_Minh' where id = $1", [
    USER_TZ,
  ]);
  const overview = await readChallenges(USER_TZ);

  const localDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  assert.ok(overview.daily.every((quest) => quest.periodKey === localDate));
  assert.equal(overview.timezone, "Asia/Ho_Chi_Minh");

  const weekly = overview.weekly[0]!;
  const monday = new Date(`${weekly.periodKey}T00:00:00Z`);
  assert.equal(monday.getUTCDay(), 1, `expected a Monday, got ${weekly.periodKey}`);

  // One local date per daily window, seven per weekly window.
  for (const quest of overview.daily) {
    const days = Math.round(
      (Date.parse(quest.expiresAt) - Date.parse(quest.startsAt)) / 86_400_000,
    );
    assert.equal(days, 1);
  }
  assert.equal(
    (Date.parse(weekly.expiresAt) - Date.parse(weekly.startsAt)) / 86_400_000,
    7,
  );
});

test("assignment: changing the profile timezone does not rewrite an active assignment", async () => {
  const before = await readChallenges(USER_TZ);
  await db.query("update public.profiles set timezone = 'America/New_York' where id = $1", [
    USER_TZ,
  ]);
  const after = await readChallenges(USER_TZ);

  assert.deepEqual(
    after.daily.map((quest) => [quest.id, quest.periodKey, quest.expiresAt]),
    before.daily.map((quest) => [quest.id, quest.periodKey, quest.expiresAt]),
  );
  assert.equal(after.timezone, "Asia/Ho_Chi_Minh");
});

test("assignment: a new local period receives the next assignment", async () => {
  const before = await readChallenges(USER_NEXT_PERIOD);

  // Simulate the previous period ending without changing the clock: the whole
  // batch moves into the past, exactly as it looks the next morning.
  await asWriter(async () => {
    await db.query(
      `update public.rank_quests
          set period_key = '2000-01-01',
              starts_at = now() - interval '2 days',
              expires_at = now() - interval '1 day',
              status = 'expired'
        where user_id = $1 and period = 'daily'`,
      [USER_NEXT_PERIOD],
    );
  });

  const next = await readChallenges(USER_NEXT_PERIOD);
  assert.equal(next.daily.length, 3);
  assert.deepEqual(
    next.daily.map((quest) => quest.id).filter((id) => before.daily.some((q) => q.id === id)),
    [],
  );
  assert.ok(next.daily.every((quest) => quest.progress === 0 && quest.status === "active"));
  // The finished batch is now history, not deleted.
  assert.equal(next.history.length, 3);
});

// ---------------------------------------------------------------------------
// Quest progress
// ---------------------------------------------------------------------------

test("progress: a verified task completion advances the matching metric exactly once", async () => {
  const seasonId = await ensureSeasonId(USER_TASK_METRIC);
  const questId = await seedQuest(USER_TASK_METRIC, seasonId, {
    domain: "english",
    metric: "tasks_completed",
    target: 5,
  });

  await completePlanTask(USER_TASK_METRIC, await createPlanTask(USER_TASK_METRIC, "english"));
  assert.equal(await questProgress(questId), 1);

  // Replaying the same verified source event must not move it again.
  const planTaskId = await createPlanTask(USER_TASK_METRIC, "english");
  await completePlanTask(USER_TASK_METRIC, planTaskId);
  assert.equal(await questProgress(questId), 2);

  await asWriter(async () => {
    await db.query("select public.fn_rank_process_task_completion($1, 'english', $2, now())", [
      USER_TASK_METRIC,
      planTaskId,
    ]);
  });
  assert.equal(await questProgress(questId), 2);
});

test("progress: a valid focus session adds credited minutes and one session", async () => {
  const seasonId = await ensureSeasonId(USER_FOCUS_METRIC);
  const minutesQuest = await seedQuest(USER_FOCUS_METRIC, seasonId, {
    domain: "knowledge",
    metric: "focus_minutes",
    target: 500,
  });
  const sessionsQuest = await seedQuest(USER_FOCUS_METRIC, seasonId, {
    domain: "knowledge",
    metric: "sessions",
    target: 5,
  });

  await completeFocusSession(USER_FOCUS_METRIC, "knowledge", 30);

  assert.equal(await questProgress(minutesQuest), 30);
  assert.equal(await questProgress(sessionsQuest), 1);
});

test("progress: the days metric counts one local date, however many events it holds", async () => {
  const seasonId = await ensureSeasonId(USER_DAYS);
  const questId = await seedQuest(USER_DAYS, seasonId, {
    domain: "health",
    metric: "days",
    target: 3,
  });

  await completePlanTask(USER_DAYS, await createPlanTask(USER_DAYS, "health"));
  await completePlanTask(USER_DAYS, await createPlanTask(USER_DAYS, "health"));
  await completeFocusSession(USER_DAYS, "health", 25);

  assert.equal(await questProgress(questId), 1);
});

test("progress: a task in another domain does not contribute", async () => {
  const seasonId = await ensureSeasonId(USER_WRONG_DOMAIN);
  const questId = await seedQuest(USER_WRONG_DOMAIN, seasonId, {
    domain: "english",
    metric: "tasks_completed",
    target: 5,
  });

  await completePlanTask(USER_WRONG_DOMAIN, await createPlanTask(USER_WRONG_DOMAIN, "health"));
  assert.equal(await questProgress(questId), 0);

  // A focus session moves focus/session/day quests, never a task counter.
  await completeFocusSession(USER_WRONG_DOMAIN, "english", 25);
  assert.equal(await questProgress(questId), 0);
});

test("progress: invalid and cancelled sessions contribute nothing", async () => {
  const seasonId = await ensureSeasonId(USER_INVALID_SESSION);
  const questId = await seedQuest(USER_INVALID_SESSION, seasonId, {
    domain: "career",
    metric: "focus_minutes",
    target: 500,
  });

  // A cancelled session never reaches the completed transition.
  const planTaskId = await createPlanTask(USER_INVALID_SESSION, "career");
  await asWriter(async () => {
    const task = await db.query<{ task_id: string }>(
      "select task_id from public.daily_plan_tasks where id = $1",
      [planTaskId],
    );
    const device = await db.query<{ id: string }>(
      `insert into public.devices (user_id, name, platform)
       values ($1, 'invalid-session-device', 'windows')
       on conflict (user_id, name) do update set platform = 'windows'
       returning id`,
      [USER_INVALID_SESSION],
    );
    const session = await db.query<{ id: string }>(
      `insert into public.focus_sessions
         (user_id, task_id, device_id, client_id, mode, planned_minutes,
          actual_minutes, status, started_at)
       values ($1, $2, $3, 'invalid-client-0001', 'custom', 30, 30, 'running',
               now() - interval '40 minutes')
       returning id`,
      [USER_INVALID_SESSION, task.rows[0]!.task_id, device.rows[0]!.id],
    );
    await db.query(
      `update public.focus_sessions
          set status = 'cancelled', ended_at = started_at + interval '30 minutes'
        where id = $1`,
      [session.rows[0]!.id],
    );
  });

  assert.equal(await questProgress(questId), 0);
});

test("progress: an expired quest accepts no further progress", async () => {
  const seasonId = await ensureSeasonId(USER_EXPIRED);
  const questId = await seedQuest(USER_EXPIRED, seasonId, {
    domain: "personal",
    metric: "tasks_completed",
    target: 3,
    startsAt: "2020-01-01T00:00:00Z",
    expiresAt: "2020-01-02T00:00:00Z",
  });

  await completePlanTask(USER_EXPIRED, await createPlanTask(USER_EXPIRED, "personal"));
  assert.equal(await questProgress(questId), 0);
});

test("completion: a quest completes exactly once and writes one ledger row", async () => {
  const seasonId = await ensureSeasonId(USER_COMPLETE_ONCE);
  const questId = await seedQuest(USER_COMPLETE_ONCE, seasonId, {
    domain: "knowledge",
    metric: "tasks_completed",
    target: 1,
    xpReward: 20,
  });

  await completePlanTask(USER_COMPLETE_ONCE, await createPlanTask(USER_COMPLETE_ONCE, "knowledge"));

  const quest = await db.query<{ status: string; xp_granted: number; completed_at: string }>(
    "select status, xp_granted, completed_at from public.rank_quests where id = $1",
    [questId],
  );
  assert.equal(quest.rows[0]!.status, "completed");
  assert.equal(quest.rows[0]!.xp_granted, 20);
  assert.ok(quest.rows[0]!.completed_at);

  // More completions in the same domain cannot re-complete or re-award it.
  await completePlanTask(
    USER_COMPLETE_ONCE,
    await createPlanTask(USER_COMPLETE_ONCE, "knowledge"),
  );

  const ledger = await db.query<{ n: number; xp: number }>(
    `select count(*)::int as n, coalesce(sum(xp), 0)::int as xp
       from public.rank_xp_ledger
      where user_id = $1 and source = 'quest' and source_id = $2`,
    [USER_COMPLETE_ONCE, questId],
  );
  assert.equal(ledger.rows[0]!.n, 1);
  assert.equal(ledger.rows[0]!.xp, 20);

  const after = await db.query<{ status: string; progress: number }>(
    "select status, progress from public.rank_quests where id = $1",
    [questId],
  );
  assert.equal(after.rows[0]!.status, "completed");
  assert.equal(after.rows[0]!.progress, 1);
});

// ---------------------------------------------------------------------------
// XP reward and daily cap
// ---------------------------------------------------------------------------

test("rewards: unlimited daily XP pays the full quest reward past 120 XP", async () => {
  const seasonId = await ensureSeasonId(USER_PARTIAL_CAP);
  await seedAdjustmentXp(USER_PARTIAL_CAP, seasonId, 110);
  const questId = await seedQuest(USER_PARTIAL_CAP, seasonId, {
    domain: "knowledge",
    metric: "tasks_completed",
    target: 1,
    xpReward: 40,
  });

  await completePlanTask(USER_PARTIAL_CAP, await createPlanTask(USER_PARTIAL_CAP, "knowledge"));

  const quest = await db.query<{ status: string; xp_granted: number }>(
    "select status, xp_granted from public.rank_quests where id = $1",
    [questId],
  );
  assert.equal(quest.rows[0]!.status, "completed");
  assert.equal(quest.rows[0]!.xp_granted, 40, "full 40 XP quest reward is paid");

  const ledger = await db.query<{ xp: number }>(
    "select xp from public.rank_xp_ledger where user_id = $1 and source = 'quest' and source_id = $2",
    [USER_PARTIAL_CAP, questId],
  );
  assert.equal(ledger.rows[0]!.xp, 40);
});

test("rewards: completing a quest after 120 XP still pays its full reward", async () => {
  const seasonId = await ensureSeasonId(USER_FULL_CAP);
  await seedAdjustmentXp(USER_FULL_CAP, seasonId, 120);
  const questId = await seedQuest(USER_FULL_CAP, seasonId, {
    domain: "career",
    metric: "tasks_completed",
    target: 1,
    xpReward: 70,
  });

  await completePlanTask(USER_FULL_CAP, await createPlanTask(USER_FULL_CAP, "career"));

  const quest = await db.query<{ status: string; xp_granted: number }>(
    "select status, xp_granted from public.rank_quests where id = $1",
    [questId],
  );
  assert.equal(quest.rows[0]!.status, "completed");
  assert.equal(quest.rows[0]!.xp_granted, 70);

  const ledger = await db.query<{ xp: number }>(
    "select xp from public.rank_xp_ledger where user_id = $1 and source = 'quest' and source_id = $2",
    [USER_FULL_CAP, questId],
  );
  assert.equal(ledger.rows[0]!.xp, 70);
});

// ---------------------------------------------------------------------------
// Boss
// ---------------------------------------------------------------------------

test("boss: one per season, damaged by any verified focus session with 1.5x weakness bonus", async () => {
  const overview = await readChallenges(USER_BOSS);
  const boss = overview.boss!;
  assert.equal(boss.metric, "focus_minutes");

  // Matching weakness domain deals 1.5x damage (30 * 1.5 = 45).
  await completeFocusSession(USER_BOSS, boss.domain, 30);
  const damaged = await readChallenges(USER_BOSS);
  assert.equal(damaged.boss!.id, boss.id);
  assert.equal(damaged.boss!.progress, 45);

  // A verified session in another domain still deals 1x damage (+40 => 85).
  const otherDomain = ["knowledge", "english", "career", "health", "personal"].find(
    (domain) => domain !== boss.domain,
  )!;
  await completeFocusSession(USER_BOSS, otherDomain, 40);
  assert.equal((await readChallenges(USER_BOSS)).boss!.progress, 85);
});

test("boss: a session cannot damage it twice", async () => {
  const overview = await readChallenges(USER_BOSS_DOMAIN);
  const boss = overview.boss!;
  const sessionId = await completeFocusSession(USER_BOSS_DOMAIN, boss.domain, 25);

  // 25 minutes in weakness domain => round(25 * 1.5) = 38.
  const before = (await readChallenges(USER_BOSS_DOMAIN)).boss!.progress;
  assert.equal(before, 38);

  await asWriter(async () => {
    await db.query("select public.fn_rank_process_focus_completion($1, $2, $3, 25, now())", [
      USER_BOSS_DOMAIN,
      boss.domain,
      sessionId,
    ]);
  });
  assert.equal((await readChallenges(USER_BOSS_DOMAIN)).boss!.progress, 38);
});

test("boss: defeat happens once and the reward is idempotent", async () => {
  const overview = await readChallenges(USER_BOSS_DEFEAT);
  const boss = overview.boss!;

  // Bring the target within reach so a single verified session defeats it.
  await asWriter(async () => {
    await db.query("update public.rank_bosses set target = 20 where id = $1", [boss.id]);
  });

  await completeFocusSession(USER_BOSS_DEFEAT, boss.domain, 30);

  const defeated = await readChallenges(USER_BOSS_DEFEAT);
  assert.equal(defeated.boss!.status, "defeated");
  assert.equal(defeated.boss!.progress, 20);
  assert.ok(defeated.boss!.defeatedAt);
  assert.equal(defeated.boss!.xpGranted, defeated.boss!.xpReward);

  const xpAfterDefeat = defeated.boss!.xpGranted;

  await completeFocusSession(USER_BOSS_DEFEAT, boss.domain, 30);
  const again = await readChallenges(USER_BOSS_DEFEAT);
  assert.equal(again.boss!.status, "defeated");
  assert.equal(again.boss!.xpGranted, xpAfterDefeat);

  const ledger = await db.query<{ n: number }>(
    "select count(*)::int as n from public.rank_xp_ledger where user_id = $1 and source = 'boss'",
    [USER_BOSS_DEFEAT],
  );
  assert.equal(ledger.rows[0]!.n, 1);
});

test("boss: defeating a boss after 120 XP still pays its full reward", async () => {
  const overview = await readChallenges(USER_BOSS_CAP);
  const boss = overview.boss!;
  const seasonId = overview.seasonId;
  await seedAdjustmentXp(USER_BOSS_CAP, seasonId, 120);

  await asWriter(async () => {
    await db.query("update public.rank_bosses set target = 20 where id = $1", [boss.id]);
  });
  await completeFocusSession(USER_BOSS_CAP, boss.domain, 30);

  const defeated = await readChallenges(USER_BOSS_CAP);
  assert.equal(defeated.boss!.status, "defeated");
  assert.equal(defeated.boss!.xpGranted, defeated.boss!.xpReward);
});

test("boss: a season rollover expires the old boss and starts a fresh one", async () => {
  const before = await readChallenges(USER_BOSS_ROLLOVER);
  const oldBoss = before.boss!;
  await completeFocusSession(USER_BOSS_ROLLOVER, oldBoss.domain, 25);
  const damaged = await readChallenges(USER_BOSS_ROLLOVER);
  assert.equal(damaged.boss!.progress, 38);

  // Close the season without waiting 30 days.
  await asWriter(async () => {
    await db.query(
      "update public.rank_seasons set ends_at = now() - interval '1 second' where id = $1",
      [damaged.seasonId],
    );
  });

  const after = await readChallenges(USER_BOSS_ROLLOVER);
  assert.notEqual(after.seasonId, damaged.seasonId);
  assert.notEqual(after.boss!.id, oldBoss.id);
  assert.equal(after.boss!.status, "active");
  assert.equal(after.boss!.progress, 0, "progress never carries into the next season");

  const old = await db.query<{ status: string; progress: number }>(
    "select status, progress from public.rank_bosses where id = $1",
    [oldBoss.id],
  );
  assert.equal(old.rows[0]!.status, "expired");
  assert.equal(old.rows[0]!.progress, 38);
});

// ---------------------------------------------------------------------------
// Security
// ---------------------------------------------------------------------------

test("security: a user only sees their own challenges", async () => {
  const mine = await asUser(USER_ASSIGN, async (tx) => {
    const rows = await tx.query<{ n: number }>(
      "select count(*)::int as n from public.rank_quests where user_id = $1",
      [USER_REPLAY],
    );
    const bosses = await tx.query<{ n: number }>(
      "select count(*)::int as n from public.rank_bosses where user_id = $1",
      [USER_REPLAY],
    );
    return { quests: rows.rows[0]!.n, bosses: bosses.rows[0]!.n };
  });

  assert.equal(mine.quests, 0);
  assert.equal(mine.bosses, 0);
});

test("security: clients cannot write challenge tables directly", async () => {
  for (const statement of [
    `insert into public.rank_quests
       (user_id, template_id, season_id, title_en, title_vi, description_en, description_vi,
        domain, difficulty, metric, target, xp_reward, period, period_key,
        starts_at, expires_at, timezone_snapshot)
     select $1, id, (select id from public.rank_seasons where user_id = $1 limit 1),
            'forged', 'forged', 'forged', 'forged', 'knowledge', 'easy',
            'focus_minutes', 10, 20, 'daily', 'forged-key-01',
            now(), now() + interval '1 day', 'UTC'
       from public.rank_quest_templates limit 1`,
    "update public.rank_quests set xp_granted = 5000 where user_id = $1",
    "delete from public.rank_quests where user_id = $1",
    "update public.rank_bosses set status = 'defeated' where user_id = $1",
  ]) {
    await assert.rejects(
      () => asUser(USER_ASSIGN, (tx) => tx.query(statement, [USER_ASSIGN])),
      (error: unknown) => /permission denied|backend only/i.test(String((error as Error).message)),
      `expected ${statement.slice(0, 40)}… to be rejected`,
    );
  }
});

test("security: internal helpers are not callable by clients", async () => {
  for (const statement of [
    "select public.fn_rank_ensure_quests($1, $2, 'daily')",
    "select public.fn_rank_ensure_boss($1, $2)",
    "select public.fn_rank_quest_contribute($1, $2, 'forged-key-0001', 999)",
    "select public.fn_rank_boss_contribute($1, $2, 'forged-key-0002', 999)",
    "select public.fn_rank_process_task_completion($1, 'knowledge', $2, now())",
  ]) {
    await assert.rejects(
      () =>
        asUser(USER_ASSIGN, (tx) =>
          tx.query(statement, [USER_ASSIGN, USER_ASSIGN]),
        ),
      (error: unknown) => /permission denied/i.test(String((error as Error).message)),
    );
  }
});

test("security: the RPC has no user-id argument and is closed to anon", async () => {
  await assert.rejects(
    () =>
      asUser(USER_ASSIGN, (tx) =>
        tx.query("select public.rpc_get_rank_challenges($1)", [USER_OTHER]),
      ),
    (error: unknown) => /does not exist/i.test(String((error as Error).message)),
  );

  await db.exec("reset role; set role anon;");
  try {
    await assert.rejects(
      () => db.query("select public.rpc_get_rank_challenges()"),
      (error: unknown) => /permission denied/i.test(String((error as Error).message)),
    );
  } finally {
    await db.exec("reset role");
  }
});

test("security: the challenge read never touches the reward wallet", async () => {
  const before = await db.query<{ n: number }>(
    "select count(*)::int as n from public.reward_ledger",
  );
  await readChallenges(USER_ASSIGN);
  await readChallenges(USER_BOSS);
  const after = await db.query<{ n: number }>(
    "select count(*)::int as n from public.reward_ledger",
  );

  assert.equal(after.rows[0]!.n, before.rows[0]!.n);
});

// ---------------------------------------------------------------------------
// Contract mapping
// ---------------------------------------------------------------------------

test("mapping: a well-formed payload maps onto the contracts", () => {
  const payload = {
    seasonId: "99999999-9999-4999-8999-999999999999",
    timezone: "Asia/Ho_Chi_Minh",
    daily: [
      {
        id: "11111111-1111-4111-8111-111111111111",
        title: "Study sprint",
        titleVi: "Chặng học tập",
        description: "Complete 3 study tasks today.",
        descriptionVi: "Hoàn thành 3 nhiệm vụ học tập hôm nay.",
        domain: "knowledge",
        difficulty: "easy",
        metric: "tasks_completed",
        target: "3",
        progress: 1,
        xpReward: 20,
        period: "daily",
        periodKey: "2026-12-04",
        seasonId: "99999999-9999-4999-8999-999999999999",
        startsAt: "2026-12-03T17:00:00+00:00",
        expiresAt: "2026-12-04T17:00:00+00:00",
        status: "active",
        completedAt: null,
        xpGranted: 0,
        idempotencyKey: "must-not-leak",
      },
    ],
    weekly: [],
    boss: {
      id: "22222222-2222-4222-8222-222222222222",
      title: "The Iron Guardian",
      titleVi: "Vệ Binh Sắt",
      description: "Wear it down.",
      descriptionVi: "Bào mòn nó.",
      domain: "health",
      metric: "focus_minutes",
      target: 600,
      progress: 120,
      xpReward: 150,
      status: "active",
      startsAt: "2026-12-03T17:00:00+00:00",
      endsAt: "2027-01-02T17:00:00+00:00",
      defeatedAt: null,
      xpGranted: 0,
    },
    history: [],
    dailyXp: "35",
    dailyCap: 120,
    updatedAt: "2026-12-04T10:00:00+00:00",
    userId: "spoofed-user-id",
  };

  const overview = mapRankChallengeOverview(payload, USER_ASSIGN);
  assert.equal(overview.userId, USER_ASSIGN);
  assert.equal(overview.daily.length, 1);
  assert.equal(overview.daily[0]!.target, 3);
  assert.equal(overview.daily[0]!.progress, 1);
  assert.equal(overview.daily[0]!.titleVi, "Chặng học tập");
  assert.equal(overview.boss?.domain, "health");
  assert.equal(overview.dailyXp, 35);
  assert.equal(overview.dailyCap, 120);
});

test("mapping: malformed payloads are rejected instead of fabricated", () => {
  const base = {
    id: "11111111-1111-4111-8111-111111111111",
    title: "Quest",
    domain: "knowledge",
    difficulty: "easy",
    metric: "tasks_completed",
    target: 3,
    progress: 1,
    xpReward: 20,
    period: "daily",
    periodKey: "2026-12-04",
    startsAt: "2026-12-03T17:00:00Z",
    expiresAt: "2026-12-04T17:00:00Z",
    status: "active",
    completedAt: null,
    xpGranted: 0,
  };

  assert.throws(() => mapRankQuest({ ...base, metric: "gaming" }), /metric/);
  assert.throws(() => mapRankQuest({ ...base, domain: "gaming" }), /domain/);
  assert.throws(() => mapRankQuest({ ...base, status: "waiting" }), /status/);
  assert.throws(() => mapRankQuest({ ...base, target: 0 }), /positive/);
  assert.throws(() => mapRankQuest({ ...base, progress: "1.5" }), /not an integer/);
  assert.throws(() => mapRankQuest({ ...base, xpGranted: -5 }), /negative/);
  assert.throws(() => mapRankQuest({ ...base, expiresAt: "nope" }), /not a valid date/);
  assert.throws(
    () => mapRankQuest({ ...base, status: "completed", completedAt: null }),
    /completedAt/,
  );
  assert.throws(
    () =>
      mapRankChallengeOverview(
        { seasonId: "s", timezone: "UTC", daily: "nope", weekly: [], boss: null, history: [] },
        USER_ASSIGN,
      ),
    /daily is not an array/,
  );
  assert.throws(() => mapRankChallengeOverview(null, USER_ASSIGN), /not an object/);
});

// ---------------------------------------------------------------------------
// Phase 6 pre-flight: the first verified event must not be lost
// ---------------------------------------------------------------------------
// Before migration 0025 the task/focus triggers only scanned assignments that
// `rpc_get_rank_challenges()` had already materialised, so work done before a
// user ever opened /rank was silently dropped. These tests complete real work
// without touching any rank read first.

test("pre-event: a task completed before /rank assigns challenges and counts", async () => {
  const planTaskId = await createPlanTask(USER_FIRST_TASK, "knowledge");
  await completePlanTask(USER_FIRST_TASK, planTaskId);

  // No rank read happened: five assignments must exist from the trigger alone.
  const quests = await db.query<{
    domain: string;
    metric: string;
    progress: number;
  }>(
    `select domain, metric, progress
       from public.rank_quests
      where user_id = $1 and status = 'active'
      order by period, period_key`,
    [USER_FIRST_TASK],
  );
  assert.equal(quests.rows.length, 5, "three daily and two weekly quests");

  for (const quest of quests.rows) {
    const taskDriven = quest.metric === "tasks_completed" || quest.metric === "days";
    const expected = taskDriven && quest.domain === "knowledge" ? 1 : 0;
    assert.equal(
      quest.progress,
      expected,
      `${quest.domain}/${quest.metric} should be ${expected} for one knowledge task`,
    );
  }

  // The task path never creates a boss: only a valid focus session does.
  const bosses = await db.query<{ n: number }>(
    "select count(*)::int as n from public.rank_bosses where user_id = $1",
    [USER_FIRST_TASK],
  );
  assert.equal(bosses.rows[0]!.n, 0);
});

test("pre-event: a focus session completed before /rank creates and damages the boss", async () => {
  for (const domain of ["knowledge", "english", "career", "health", "personal"]) {
    await completeFocusSession(USER_FIRST_FOCUS, domain, 30);
  }

  const quests = await db.query<{ n: number }>(
    "select count(*)::int as n from public.rank_quests where user_id = $1",
    [USER_FIRST_FOCUS],
  );
  assert.equal(quests.rows[0]!.n, 5, "the first session also materialised the assignments");

  const bosses = await db.query<{ domain: string; progress: number; target: number; status: string }>(
    "select domain, progress, target, status from public.rank_bosses where user_id = $1",
    [USER_FIRST_FOCUS],
  );
  assert.equal(bosses.rows.length, 1);
  const boss = bosses.rows[0]!;
  assert.equal(boss.target, 600);
  assert.equal(boss.status, "active");
  // 4 off-domain sessions * 30 (1x) + 1 weakness-domain session * 45 (1.5x) = 165.
  assert.equal(boss.progress, 165, "all domains deal 1x damage and the weakness domain deals 1.5x");
});

// ---------------------------------------------------------------------------
// Phase 6 pre-flight: season-aware uniqueness
// ---------------------------------------------------------------------------

test("uniqueness: an old season's period key does not block a new season", async () => {
  const window = await db.query<{ period_key: string; starts_at: string; expires_at: string }>(
    "select period_key, starts_at, expires_at from public.fn_rank_period_window('daily', 'UTC', now())",
  );
  const periodKey = window.rows[0]!.period_key;

  const oldSeasonId = await asWriter(async () => {
    const season = await db.query<{ id: string }>(
      `insert into public.rank_seasons
         (user_id, season_number, label, starts_at, ends_at, timezone_snapshot, status, completed_at)
       values ($1, 1, 'Season 1', now() - interval '2 days', now(), 'UTC', 'completed', now())
       returning id`,
      [USER_SEASON_KEY],
    );
    const seasonId = season.rows[0]!.id;

    // A quest from the finished season that uses *today's* local period key —
    // exactly the collision the old unique constraint prevented.
    await db.query(
      `insert into public.rank_quests
         (user_id, template_id, season_id, title_en, title_vi, description_en, description_vi,
          domain, difficulty, metric, target, progress, xp_reward, period, period_key,
          starts_at, expires_at, timezone_snapshot, status)
       values ($1,
               (select id from public.rank_quest_templates where period = 'daily' order by sort_order limit 1),
               $2, 'Old season quest', 'Nhiệm vụ mùa cũ', 'old', 'cũ',
               'knowledge', 'easy', 'tasks_completed', 3, 1, 20, 'daily', $3,
               now() - interval '1 day', now() - interval '1 second', 'UTC', 'expired')`,
      [USER_SEASON_KEY, seasonId, periodKey],
    );
    return seasonId;
  });

  const overview = await readChallenges(USER_SEASON_KEY);

  assert.equal(overview.daily.length, 3, "a fresh batch for the new season");
  assert.notEqual(overview.seasonId, oldSeasonId);
  for (const quest of overview.daily) {
    assert.equal(quest.seasonId, overview.seasonId, "new quests belong to the new season");
    assert.equal(quest.periodKey, periodKey, "same local period key, different season");
    assert.equal(quest.progress, 0, "old-season progress never carries over");
  }

  // `period` is part of the count: on a Monday the daily and weekly windows
  // share the same local `period_key`, so counting by key alone reported 5
  // where this batch holds 3 daily quests. The database always matched on
  // `period`; the assertion did not, and failed every Monday.
  const counts = await db.query<{ season: string; n: number }>(
    `select season_id::text as season, count(*)::int as n
       from public.rank_quests
      where user_id = $1 and period_key = $2 and period = 'daily'
      group by season_id
      order by season_id = $3 desc`,
    [USER_SEASON_KEY, periodKey, overview.seasonId],
  );
  const bySeason = new Map(counts.rows.map((row) => [row.season, row.n]));
  assert.equal(bySeason.get(overview.seasonId), 3);
  assert.equal(bySeason.get(oldSeasonId), 1);
});

// ---------------------------------------------------------------------------
// Monday collision: daily and weekly quests share a period key on Mondays, so
// any query that groups by `period_key` alone mixes the two batches. The
// uniqueness constraint includes `period`, and `fn_rank_ensure_quests` filters
// on it; this test pins both facts without depending on today's weekday.
// ---------------------------------------------------------------------------

test("period windows: a Monday daily key equals the weekly key, a Tuesday does not", async () => {
  const monday = await db.query<{ period: string; period_key: string }>(
    `select 'daily' as period, period_key
       from public.fn_rank_period_window('daily', 'UTC', '2026-12-07T12:00:00Z'::timestamptz)
     union all
     select 'weekly', period_key
       from public.fn_rank_period_window('weekly', 'UTC', '2026-12-07T12:00:00Z'::timestamptz)`,
  );
  const mondayKeys = new Map(monday.rows.map((row) => [row.period, row.period_key]));
  assert.equal(mondayKeys.get("daily"), "2026-12-07");
  assert.equal(mondayKeys.get("daily"), mondayKeys.get("weekly"));

  const tuesday = await db.query<{ period: string; period_key: string }>(
    `select 'daily' as period, period_key
       from public.fn_rank_period_window('daily', 'UTC', '2026-12-08T12:00:00Z'::timestamptz)
     union all
     select 'weekly', period_key
       from public.fn_rank_period_window('weekly', 'UTC', '2026-12-08T12:00:00Z'::timestamptz)`,
  );
  const tuesdayKeys = new Map(tuesday.rows.map((row) => [row.period, row.period_key]));
  assert.equal(tuesdayKeys.get("daily"), "2026-12-08");
  assert.notEqual(tuesdayKeys.get("daily"), tuesdayKeys.get("weekly"));
});

// ---------------------------------------------------------------------------
// Phase 6 pre-flight: Health quest text matches what the backend verifies
// ---------------------------------------------------------------------------

test("health: quest text describes plan tasks and focus sessions, not synced metrics", async () => {
  const rows = await db.query<{ slug: string; description_en: string; description_vi: string }>(
    `select slug, description_en, description_vi
       from public.rank_quest_templates
      where slug in ('daily-move-body', 'weekly-health-consistency')`,
  );

  assert.equal(rows.rows.length, 2);
  for (const row of rows.rows) {
    assert.match(row.description_en, /plan task|focus session/i, row.slug);
    assert.doesNotMatch(row.description_en, /steps|sleep|calorie/i, row.slug);
    assert.match(row.description_vi, /nhiệm vụ|phiên tập trung/i, row.slug);
  }
});

test("diagnostics: getRankChallengeOverview failure logs step attribution without degrading to empty quests", async () => {
  const logs: string[] = [];
  const rpcError = createRankRpcError({
    message: "permission denied for function rpc_get_rank_challenges; cookie=secret-session-cookie",
    code: "42501",
    details: "refresh_token=secret-refresh-token",
  });

  await assert.rejects(
    () =>
      loadRankWithDiagnostics(
        "/rank",
        "supabase",
        {
          getRankOverview: async () => ({ seasonXp: 100 }),
          getRankChallengeOverview: async () => {
            throw rpcError;
          },
          getRankAchievementOverview: async () => ({ unlockedCount: 0 }),
          getV2Settings: async () => ({ language: "vi" }),
        },
        (line) => logs.push(line),
      ),
    (err: unknown) => err === rpcError,
  );

  assert.equal(logs.length, 1);
  const parsed = JSON.parse(logs[0]!) as Record<string, unknown>;
  assert.equal(parsed.step, "getRankChallengeOverview");
  assert.equal(parsed.errorCode, "42501");
  assert.doesNotMatch(logs[0]!, /secret-session-cookie|secret-refresh-token/);
});
