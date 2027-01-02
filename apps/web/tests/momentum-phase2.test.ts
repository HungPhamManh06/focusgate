import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { applyLocalMigrations } from "../lib/db/migrations.ts";
import {
  FOCUS_SESSION_ANALYTICS_EVENTS,
} from "../lib/domain/focus-session-analytics.ts";
import {
  aggregateFocusSessionsForLocalDay,
  localDateKeyInTimezone,
  type FocusTrackingRecord,
} from "../lib/domain/focus-tracking.ts";
import {
  MOMENTUM_LADDER_MINUTES,
  defaultPlannedMinutesForSessionType,
  formatCountdownClock,
  normalizeAgentFocusStart,
  nextMomentumStageMinutes,
  nextRecoveryStage,
  restoreShortFocusFromActiveSession,
  sessionTypeForShortMinutes,
  validateShortFocusPlannedMinutes,
} from "../lib/domain/momentum-system.ts";
import {
  focusStartSchema,
  shortFocusStartSchema,
} from "../lib/validation.ts";

const REPO_ROOT = path.resolve(process.cwd(), "../..");
const MIGRATIONS_DIR = path.join(REPO_ROOT, "supabase", "migrations");
const BOOTSTRAP_SQL = path.join(process.cwd(), "lib", "db", "local", "bootstrap.sql");

const USER_ID = "f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1";
const DEVICE_ID = "f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2";

interface RpcPayload {
  sessionId: string;
  sessionType?: string;
  plannedMinutes?: number;
  activeSeconds?: number;
  actualMinutes?: number;
  creditedMinutes?: number;
  isValid?: boolean;
  idempotent?: boolean;
  status?: string;
  startedAt?: string;
}

async function asUser<T>(db: PGlite, fn: () => Promise<T>): Promise<T> {
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [USER_ID]);
  await db.exec("set role authenticated");
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
  }
}

async function startSession(
  db: PGlite,
  sessionType: string,
  plannedMinutes: number,
  clientId: string,
  taskId: string | null = null,
): Promise<RpcPayload> {
  const res = await asUser(db, () =>
    db.query<{ res: RpcPayload }>(
      `select public.rpc_start_focus_session(
         $1, $2, $3, 'custom'::public.focus_mode, $4, null, $5
       ) as res`,
      [DEVICE_ID, clientId, plannedMinutes, taskId, sessionType],
    ),
  );
  return res.rows[0]!.res;
}

const completeSession = (db: PGlite, sessionId: string) =>
  asUser(db, async () => {
    const res = await db.query<{ res: RpcPayload }>(
      "select public.rpc_complete_focus_session($1) as res",
      [sessionId],
    );
    return res.rows[0]!.res;
  });

const pauseSession = (db: PGlite, sessionId: string) =>
  asUser(db, async () => {
    await db.query("select public.rpc_pause_focus_session($1)", [sessionId]);
  });

const cancelSession = (db: PGlite, sessionId: string) =>
  asUser(db, async () => {
    await db.query("select public.rpc_cancel_focus_session($1)", [sessionId]);
  });

async function backdateStart(db: PGlite, sessionId: string, seconds: number): Promise<void> {
  await db.query(
    "update public.focus_sessions set started_at = now() - make_interval(secs => $2) where id = $1",
    [sessionId, seconds],
  );
}

const near = (actual: number | undefined, expected: number, tolerance = 5) => {
  assert.ok(
    typeof actual === "number" && Math.abs(actual - expected) <= tolerance,
    `expected ~${expected}s (±${tolerance}), got ${actual}`,
  );
};

test("only the recovery ladder advances after an alarm, up to 25 minutes", () => {
  const advance = (sessionType: string, plannedMinutes: number) =>
    nextRecoveryStage({ sessionType, plannedMinutes });
  assert.equal(advance("micro_focus_1m", 1), 5);
  assert.deepEqual([5, 10, 15, 25].map(m => advance("momentum_focus_5m", m)), [10, 15, 25, null]);
  assert.equal(advance("standard_focus", 5), null);
  assert.equal(advance("quick_focus_2m", 2), null);
});

test("momentum domain and API validation are session-type aware", () => {
  // Shared API normalizer: session-type-aware without weakening standard focus.
  assert.deepEqual(normalizeAgentFocusStart({}), {
    ok: true,
    value: { sessionType: "standard_focus", plannedMinutes: 25 },
  });
  assert.deepEqual(normalizeAgentFocusStart({ sessionType: "standard_focus", plannedMinutes: 5 }), {
    ok: true,
    value: { sessionType: "standard_focus", plannedMinutes: 5 },
  });
  assert.equal(normalizeAgentFocusStart({ sessionType: "standard_focus", plannedMinutes: 4 }).ok, false);
  assert.equal(normalizeAgentFocusStart({ sessionType: "standard_focus", plannedMinutes: 181 }).ok, false);

  assert.deepEqual(normalizeAgentFocusStart({ sessionType: "micro_focus_1m" }), {
    ok: true,
    value: { sessionType: "micro_focus_1m", plannedMinutes: 1 },
  });
  assert.deepEqual(normalizeAgentFocusStart({ sessionType: "quick_focus_2m" }), {
    ok: true,
    value: { sessionType: "quick_focus_2m", plannedMinutes: 2 },
  });
  assert.equal(normalizeAgentFocusStart({ sessionType: "micro_focus_1m", plannedMinutes: 2 }).ok, false);
  assert.equal(normalizeAgentFocusStart({ sessionType: "quick_focus_2m", plannedMinutes: 1 }).ok, false);
  for (const minutes of [5, 10, 15, 25] as const) {
    assert.deepEqual(
      normalizeAgentFocusStart({ sessionType: "momentum_focus_5m", plannedMinutes: minutes }),
      { ok: true, value: { sessionType: "momentum_focus_5m", plannedMinutes: minutes } },
    );
  }
  assert.deepEqual(normalizeAgentFocusStart({ sessionType: "momentum_focus_5m" }), {
    ok: true,
    value: { sessionType: "momentum_focus_5m", plannedMinutes: 5 },
  });
  assert.equal(
    normalizeAgentFocusStart({ sessionType: "momentum_focus_5m", plannedMinutes: 20 }).ok,
    false,
  );
  assert.equal(
    normalizeAgentFocusStart({ sessionType: "momentum_focus_5m", plannedMinutes: 7 }).ok,
    false,
  );
  assert.equal(normalizeAgentFocusStart({ sessionType: "unknown_type", plannedMinutes: 25 }).ok, false);
  assert.equal(normalizeAgentFocusStart({ sessionType: "micro_focus_1m", plannedMinutes: 1.5 }).ok, false);

  // Server-action schemas used by Mood Recovery / Momentum UI.
  assert.equal(
    focusStartSchema.safeParse({ taskId: null, mode: "custom", minutes: 5 }).success,
    true,
  );
  assert.equal(
    focusStartSchema.safeParse({ taskId: null, mode: "custom", minutes: 1 }).success,
    false,
  );
  assert.equal(
    focusStartSchema.safeParse({
      taskId: null,
      mode: "custom",
      minutes: 1,
      sessionType: "micro_focus_1m",
    }).success,
    true,
  );
  assert.equal(
    shortFocusStartSchema.safeParse({
      taskId: null,
      minutes: 1,
      sessionType: "micro_focus_1m",
    }).success,
    true,
  );
  assert.equal(
    shortFocusStartSchema.safeParse({
      taskId: null,
      minutes: 2,
      sessionType: "micro_focus_1m",
    }).success,
    false,
  );
  assert.equal(
    shortFocusStartSchema.safeParse({
      taskId: null,
      minutes: 2,
      sessionType: "quick_focus_2m",
    }).success,
    true,
  );
  assert.equal(
    shortFocusStartSchema.safeParse({
      taskId: null,
      minutes: 1,
      sessionType: "quick_focus_2m",
    }).success,
    false,
  );
  for (const minutes of [5, 10, 15, 25]) {
    assert.equal(
      shortFocusStartSchema.safeParse({
        taskId: null,
        minutes,
        sessionType: "momentum_focus_5m",
      }).success,
      true,
      `momentum ${minutes}m is accepted`,
    );
  }
  assert.equal(
    shortFocusStartSchema.safeParse({
      taskId: null,
      minutes: 20,
      sessionType: "momentum_focus_5m",
    }).success,
    false,
  );

  // Planned duration mapping and validation helper.
  assert.equal(defaultPlannedMinutesForSessionType("micro_focus_1m"), 1);
  assert.equal(defaultPlannedMinutesForSessionType("quick_focus_2m"), 2);
  assert.equal(defaultPlannedMinutesForSessionType("momentum_focus_5m"), 5);
  assert.equal(defaultPlannedMinutesForSessionType("standard_focus"), 25);
  assert.equal(sessionTypeForShortMinutes(1), "micro_focus_1m");
  assert.equal(sessionTypeForShortMinutes(2), "quick_focus_2m");
  for (const minutes of [5, 10, 15, 25] as const) {
    assert.equal(sessionTypeForShortMinutes(minutes), "momentum_focus_5m");
  }
  assert.equal(sessionTypeForShortMinutes(7), null);
  assert.equal(validateShortFocusPlannedMinutes("momentum_focus_5m", 10), null);
  assert.ok(validateShortFocusPlannedMinutes("momentum_focus_5m", 12));

  // Momentum ladder helpers.
  assert.deepEqual([...MOMENTUM_LADDER_MINUTES], [1, 5, 10, 15, 25]);
  assert.equal(nextMomentumStageMinutes(1), 5);
  assert.equal(nextMomentumStageMinutes(5), 10);
  assert.equal(nextMomentumStageMinutes(10), 15);
  assert.equal(nextMomentumStageMinutes(15), 25);
  assert.equal(nextMomentumStageMinutes(25), null);
  assert.equal(formatCountdownClock(60), "01:00");
  assert.equal(formatCountdownClock(59.2), "01:00");
  assert.equal(formatCountdownClock(0), "00:00");
  assert.equal(formatCountdownClock(-5), "00:00");

  // Restore only short sessions; standard Focus Mode is never adopted.
  const restored = restoreShortFocusFromActiveSession({
    id: "session-1",
    sessionType: "micro_focus_1m",
    plannedMinutes: 1,
    status: "running",
    startedAt: "2026-12-20T10:00:00.000Z",
    pausedAt: null,
    pausedSeconds: 0,
    taskId: "task-1",
    taskTitle: "Write the outline",
  });
  assert.ok(restored);
  assert.equal(restored.sessionType, "micro_focus_1m");
  assert.equal(restored.taskTitle, "Write the outline");
  assert.equal(
    restoreShortFocusFromActiveSession({
      id: "session-2",
      sessionType: "standard_focus",
      plannedMinutes: 25,
      status: "running",
      startedAt: "2026-12-20T10:00:00.000Z",
    }),
    null,
  );
  assert.equal(
    restoreShortFocusFromActiveSession({
      id: "session-3",
      sessionType: "momentum_focus_5m",
      plannedMinutes: 10,
      status: "completed",
      startedAt: "2026-12-20T10:00:00.000Z",
    }),
    null,
  );

  // All required Phase 2 analytics events exist in the shared adapter.
  for (const name of [
    "micro_focus_started",
    "micro_focus_completed",
    "micro_focus_abandoned",
    "momentum_session_started",
    "momentum_session_completed",
    "momentum_level_up",
    "momentum_chain_finished",
    "momentum_chain_stopped",
    "mood_recovery_to_micro_focus",
  ]) {
    assert.ok(
      (FOCUS_SESSION_ANALYTICS_EVENTS as readonly string[]).includes(name),
      `analytics event ${name} is registered`,
    );
  }
});

test("momentum SQL: all durations, pause, cancel, idempotency, task, daily total, achievements and standard regression", async () => {
  const db = new PGlite();
  try {
    await db.exec(await readFile(BOOTSTRAP_SQL, "utf8"));
    const applied = await applyLocalMigrations(db, MIGRATIONS_DIR);
    assert.equal(applied.applied.length, 59);

    await db.query(
      `insert into auth.users (id, email, raw_user_meta_data)
       values ($1, 'momentum@focusgate.local', '{"display_name":"Momentum User"}'::jsonb)`,
      [USER_ID],
    );
    await db.query("update public.profiles set timezone = 'UTC' where id = $1", [USER_ID]);
    await db.query(
      "update public.user_settings set min_valid_focus_minutes = 5 where user_id = $1",
      [USER_ID],
    );
    await db.query(
      "insert into public.devices (id, user_id, name, platform) values ($1, $2, 'Momentum PC', 'web')",
      [DEVICE_ID, USER_ID],
    );
    const task = await asUser(db, async () => {
      const res = await db.query<{ id: string }>(
        `insert into public.tasks
           (user_id, title, category, kind, priority, estimated_minutes,
            required_focus_minutes, rank_domain)
         values ($1, 'Momentum task', 'other', 'must_do', 'medium', 30, 0, 'personal')
         returning id`,
        [USER_ID],
      );
      return res.rows[0]!.id;
    });

    // Early finish before the planned active time: time is recorded, but the
    // session does not count toward Momentum achievements.
    const earlyMicro = await startSession(db, "micro_focus_1m", 1, "momentum-micro-early", task);
    await backdateStart(db, earlyMicro.sessionId, 10);
    const earlyMicroDone = await completeSession(db, earlyMicro.sessionId);
    near(earlyMicroDone.activeSeconds, 10, 6);
    assert.equal(earlyMicroDone.isValid, false);
    assert.equal(earlyMicroDone.creditedMinutes, 0);
    let achievementRows = await db.query<{ n: number }>(
      "select count(*)::int as n from public.rank_user_achievements where user_id = $1",
      [USER_ID],
    );
    assert.equal(
      achievementRows.rows[0]!.n,
      0,
      "an early stop before planned active time grants no achievement",
    );

    // 1-minute launch: starting does not award achievements or XP.
    const micro = await startSession(db, "micro_focus_1m", 1, "momentum-micro-1m", task);
    assert.equal(micro.sessionType, "micro_focus_1m");
    assert.equal(micro.plannedMinutes, 1);
    achievementRows = await db.query<{ n: number }>(
      "select count(*)::int as n from public.rank_user_achievements where user_id = $1",
      [USER_ID],
    );
    assert.equal(achievementRows.rows[0]!.n, 0, "starting a session grants no achievement");

    // Duplicate-start guard while the micro session is active.
    await assert.rejects(
      () => startSession(db, "quick_focus_2m", 2, "momentum-duplicate-start"),
      /focus_session_active/i,
    );

    await backdateStart(db, micro.sessionId, 60);
    const microDone = await completeSession(db, micro.sessionId);
    assert.equal(microDone.sessionType, "micro_focus_1m");
    near(microDone.activeSeconds, 60);
    assert.equal(microDone.isValid, false);
    assert.equal(microDone.creditedMinutes, 0);

    // First Spark unlocks from a completed 1-minute session; no legacy focus XP.
    const microRow = await db.query<{ task_id: string; active_seconds: number; is_valid: boolean }>(
      "select task_id, active_seconds, is_valid from public.focus_sessions where id = $1",
      [micro.sessionId],
    );
    assert.equal(microRow.rows[0]!.task_id, task, "task association is preserved");
    assert.equal(microRow.rows[0]!.is_valid, false);
    const focusLedger = await db.query<{ n: number }>(
      "select count(*)::int as n from public.rank_xp_ledger where user_id = $1 and source = 'focus_session'",
      [USER_ID],
    );
    assert.equal(focusLedger.rows[0]!.n, 0, "short sessions never write standard focus XP");
    const firstAchievement = await db.query<{ key: string; xp_granted: number; progress: number }>(
      `select d.key, ua.xp_granted, ua.progress
         from public.rank_user_achievements ua
         join public.rank_achievement_definitions d on d.id = ua.definition_id
        where ua.user_id = $1 and d.key = 'momentum-first-spark'`,
      [USER_ID],
    );
    assert.equal(firstAchievement.rows.length, 1);
    assert.equal(firstAchievement.rows[0]!.xp_granted, 10);
    assert.equal(firstAchievement.rows[0]!.progress, 1);

    // 2-minute quick session contributes to daily total, not standard credit.
    const quick = await startSession(db, "quick_focus_2m", 2, "momentum-quick-2m", task);
    await backdateStart(db, quick.sessionId, 120);
    const quickDone = await completeSession(db, quick.sessionId);
    assert.equal(quickDone.sessionType, "quick_focus_2m");
    near(quickDone.activeSeconds, 120);
    assert.equal(quickDone.isValid, false);
    assert.equal(quickDone.creditedMinutes, 0);

    // 5-minute momentum unlocks Getting Started and Momentum Builder (3 short sessions).
    const momentum5 = await startSession(db, "momentum_focus_5m", 5, "momentum-5m", task);
    await backdateStart(db, momentum5.sessionId, 300);
    const momentum5Done = await completeSession(db, momentum5.sessionId);
    assert.equal(momentum5Done.sessionType, "momentum_focus_5m");
    near(momentum5Done.activeSeconds, 300);
    assert.equal(momentum5Done.isValid, false);
    assert.equal(momentum5Done.creditedMinutes, 0);
    const momentum5Row = await db.query<{ task_id: string; planned_minutes: number }>(
      "select task_id, planned_minutes from public.focus_sessions where id = $1",
      [momentum5.sessionId],
    );
    assert.equal(momentum5Row.rows[0]!.task_id, task, "task stays linked across the chain");
    assert.equal(momentum5Row.rows[0]!.planned_minutes, 5);

    // 10 / 15 / 25-minute blocks share momentum_focus_5m and the same rules.
    const momentumDurations: Array<{ minutes: number; active: number }> = [];
    for (const minutes of [10, 15, 25] as const) {
      const started = await startSession(
        db,
        "momentum_focus_5m",
        minutes,
        `momentum-${minutes}m`,
        task,
      );
      assert.equal(started.sessionType, "momentum_focus_5m");
      assert.equal(started.plannedMinutes, minutes);
      await backdateStart(db, started.sessionId, minutes * 60);
      const done = await completeSession(db, started.sessionId);
      assert.equal(done.sessionType, "momentum_focus_5m");
      assert.equal(done.plannedMinutes, minutes);
      near(done.activeSeconds, minutes * 60);
      assert.equal(done.isValid, false);
      assert.equal(done.creditedMinutes, 0);
      momentumDurations.push({ minutes, active: done.activeSeconds ?? 0 });
    }

    // Replaying completion is idempotent and never duplicates XP or achievements.
    const ledgerBeforeReplay = await db.query<{ n: number }>(
      "select count(*)::int as n from public.rank_xp_ledger where user_id = $1",
      [USER_ID],
    );
    const unlocksBeforeReplay = await db.query<{ n: number }>(
      "select count(*)::int as n from public.rank_user_unlocks where user_id = $1",
      [USER_ID],
    );
    const replay = await completeSession(db, momentum5.sessionId);
    assert.equal(replay.idempotent, true);
    assert.equal(replay.activeSeconds, momentum5Done.activeSeconds);
    const ledgerAfterReplay = await db.query<{ n: number }>(
      "select count(*)::int as n from public.rank_xp_ledger where user_id = $1",
      [USER_ID],
    );
    const unlocksAfterReplay = await db.query<{ n: number }>(
      "select count(*)::int as n from public.rank_user_unlocks where user_id = $1",
      [USER_ID],
    );
    assert.equal(ledgerAfterReplay.rows[0]!.n, ledgerBeforeReplay.rows[0]!.n);
    assert.equal(unlocksAfterReplay.rows[0]!.n, unlocksBeforeReplay.rows[0]!.n);

    // Repeated 1-minute sessions cannot farm achievements beyond the one-time unlock.
    for (const suffix of ["a", "b"]) {
      const repeated = await startSession(db, "micro_focus_1m", 1, `momentum-micro-repeat-${suffix}`);
      await backdateStart(db, repeated.sessionId, 60);
      const done = await completeSession(db, repeated.sessionId);
      assert.equal(done.isValid, false);
    }
    const ledgerAfterRepeats = await db.query<{ n: number }>(
      "select count(*)::int as n from public.rank_xp_ledger where user_id = $1",
      [USER_ID],
    );
    assert.equal(
      ledgerAfterRepeats.rows[0]!.n,
      ledgerBeforeReplay.rows[0]!.n,
      "repeated 1-minute sessions add no XP",
    );

    // Pause and resume: paused time is excluded from active seconds.
    const paused = await startSession(db, "quick_focus_2m", 2, "momentum-paused-2m", task);
    await backdateStart(db, paused.sessionId, 180);
    await pauseSession(db, paused.sessionId);
    await db.query(
      "update public.focus_sessions set paused_at = now() - interval '60 seconds' where id = $1",
      [paused.sessionId],
    );
    const resumed = await asUser(db, async () => {
      const res = await db.query<{ result: { status: string; pausedSeconds: number } }>(
        "select public.rpc_resume_focus_session($1) as result",
        [paused.sessionId],
      );
      return res.rows[0]!.result;
    });
    assert.equal(resumed.status, "running");
    near(resumed.pausedSeconds, 60, 5);
    const pausedDone = await completeSession(db, paused.sessionId);
    near(pausedDone.activeSeconds, 120, 6);
    assert.equal(pausedDone.isValid, false);

    // Early finish after real elapsed work still counts active seconds.
    const early = await startSession(db, "momentum_focus_5m", 10, "momentum-early-10m", task);
    await backdateStart(db, early.sessionId, 90);
    const earlyDone = await completeSession(db, early.sessionId);
    near(earlyDone.activeSeconds, 90, 6);
    assert.equal(earlyDone.plannedMinutes, 10);
    assert.equal(earlyDone.isValid, false);

    // Cancellation discards time and never counts toward daily focus.
    const cancelled = await startSession(db, "momentum_focus_5m", 5, "momentum-cancelled-5m", task);
    await backdateStart(db, cancelled.sessionId, 45);
    await cancelSession(db, cancelled.sessionId);
    const cancelledRow = await db.query<{ status: string; active_seconds: number }>(
      "select status, active_seconds from public.focus_sessions where id = $1",
      [cancelled.sessionId],
    );
    assert.equal(cancelledRow.rows[0]!.status, "cancelled");
    assert.equal(cancelledRow.rows[0]!.active_seconds, 0);
    await assert.rejects(() => completeSession(db, cancelled.sessionId), /closed|cancelled/i);

    // Achievement catalog rows unlocked exactly once with server-side rewards.
    achievementRows = await db.query<{ n: number }>(
      "select count(*)::int as n from public.rank_user_achievements where user_id = $1",
      [USER_ID],
    );
    assert.equal(achievementRows.rows[0]!.n, 3);
    const momentumAchievements = await db.query<{
      key: string;
      target: number;
      progress: number;
      xp_granted: number;
      unlock_key: string;
    }>(
      `select d.key, ua.target, ua.progress, ua.xp_granted, ud.key as unlock_key
         from public.rank_user_achievements ua
         join public.rank_achievement_definitions d on d.id = ua.definition_id
         left join public.rank_user_unlocks uu
           on uu.achievement_id = ua.id and uu.user_id = ua.user_id
         left join public.rank_unlock_definitions ud on ud.id = uu.definition_id
        where ua.user_id = $1 and d.key like 'momentum-%'
        order by d.key`,
      [USER_ID],
    );
    assert.deepEqual(
      momentumAchievements.rows.map((row) => ({
        key: row.key,
        target: row.target,
        progress: row.progress,
        xp: row.xp_granted,
        unlock: row.unlock_key,
      })),
      [
        { key: "momentum-builder", target: 3, progress: 3, xp: 30, unlock: "momentum-builder" },
        { key: "momentum-first-spark", target: 1, progress: 1, xp: 10, unlock: "momentum-micro-spark" },
        { key: "momentum-getting-started", target: 1, progress: 1, xp: 20, unlock: "momentum-starter" },
      ],
    );
    const totalAchievementXp = await db.query<{ total: number; rows: number }>(
      `select coalesce(sum(xp), 0)::int as total, count(*)::int as rows
         from public.rank_xp_ledger
        where user_id = $1 and source = 'achievement'`,
      [USER_ID],
    );
    assert.equal(totalAchievementXp.rows[0]!.rows, 3);
    assert.equal(totalAchievementXp.rows[0]!.total, 60);

    // Database-level shape guard rejects mismatched short sessions.
    await assert.rejects(
      () => startSession(db, "micro_focus_1m", 2, "momentum-invalid-micro"),
      /focus_sessions_session_type_planned_check|check constraint/i,
    );
    await assert.rejects(
      () => startSession(db, "quick_focus_2m", 5, "momentum-invalid-quick"),
      /focus_sessions_session_type_planned_check|check constraint/i,
    );
    await assert.rejects(
      () => startSession(db, "momentum_focus_5m", 7, "momentum-invalid-7m"),
      /focus_sessions_session_type_planned_check|check constraint/i,
    );
    await assert.rejects(
      () => startSession(db, "bogus_type", 5, "momentum-invalid-type"),
      /unknown focus session type/i,
    );

    // Existing standard Focus Mode still works and still earns standard credit/XP.
    const standard = await startSession(db, "standard_focus", 25, "momentum-standard-25m", task);
    assert.equal(standard.sessionType, "standard_focus");
    await backdateStart(db, standard.sessionId, 25 * 60);
    const standardDone = await completeSession(db, standard.sessionId);
    assert.equal(standardDone.isValid, true);
    assert.equal(standardDone.creditedMinutes, 25);
    near(standardDone.activeSeconds, 25 * 60);
    const standardLedger = await db.query<{ n: number; xp: number }>(
      `select count(*)::int as n, coalesce(sum(xp), 0)::int as xp
         from public.rank_xp_ledger
        where user_id = $1 and source = 'focus_session'`,
      [USER_ID],
    );
    assert.equal(standardLedger.rows[0]!.n, 1);
    assert.ok(standardLedger.rows[0]!.xp > 0, "standard linked session still earns focus XP");

    // Daily aggregation uses canonical completed active_seconds across every session type.
    const rows = await db.query<{
      session_type: string;
      status: string;
      started_at: string;
      active_seconds: number;
      actual_minutes: number;
      is_valid: boolean;
    }>(
      `select session_type, status, started_at::text as started_at,
              active_seconds, actual_minutes, is_valid
         from public.focus_sessions
        where user_id = $1
        order by started_at`,
      [USER_ID],
    );
    const records: FocusTrackingRecord[] = rows.rows.map((row) => ({
      sessionType: row.session_type as FocusTrackingRecord["sessionType"],
      status: row.status as FocusTrackingRecord["status"],
      startedAt: new Date(row.started_at).toISOString(),
      activeSeconds: row.active_seconds,
      actualMinutes: row.actual_minutes,
      isValid: row.is_valid,
    }));
    const nowMs = Date.now();
    const dayKey = localDateKeyInTimezone("UTC", nowMs);
    const expectedToday = records
      .filter(
        (record) =>
          record.status === "completed" &&
          localDateKeyInTimezone("UTC", Date.parse(record.startedAt!)) === dayKey,
      )
      .reduce((sum, record) => sum + (record.activeSeconds ?? 0), 0);
    const summary = aggregateFocusSessionsForLocalDay(records, {
      dayKey,
      timezone: "UTC",
      nowMs,
    });
    assert.equal(summary.seconds, expectedToday);
    assert.ok(
      expectedToday >= 60 + 120 + 300 + 600 + 900 + 1500 + 120 + 90 + 1500 - 30,
      `all productive sessions are included (${expectedToday}s)`,
    );
    assert.ok(
      records.every(
        (record) => record.status !== "cancelled" || (record.activeSeconds ?? 0) === 0,
      ),
      "cancelled rows are never productive",
    );

    // Timezone boundary: 1m and momentum sessions at 18:00 UTC belong to Dec 21 in UTC+7.
    const boundary: FocusTrackingRecord[] = [
      {
        sessionType: "micro_focus_1m",
        status: "completed",
        startedAt: "2026-12-20T18:00:00.000Z",
        activeSeconds: 60,
        actualMinutes: 1,
        isValid: false,
      },
      {
        sessionType: "momentum_focus_5m",
        status: "completed",
        startedAt: "2026-12-20T18:05:00.000Z",
        activeSeconds: 300,
        actualMinutes: 5,
        isValid: false,
      },
    ];
    assert.equal(
      aggregateFocusSessionsForLocalDay(boundary, {
        dayKey: "2026-12-21",
        timezone: "Asia/Ho_Chi_Minh",
        nowMs: Date.parse("2026-12-21T02:00:00.000Z"),
      }).seconds,
      360,
    );
    assert.equal(
      aggregateFocusSessionsForLocalDay(boundary, {
        dayKey: "2026-12-20",
        timezone: "Asia/Ho_Chi_Minh",
        nowMs: Date.parse("2026-12-21T02:00:00.000Z"),
      }).seconds,
      0,
    );
  } finally {
    await db.close();
  }
});
