import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { applyLocalMigrations } from "../lib/db/migrations.ts";
import {
  aggregateFocusSessionsForLocalDay,
  computeActiveFocusSeconds,
  formatFocusDuration,
  localDateKeyInTimezone,
  summarizeFocusSessions,
  type FocusTrackingRecord,
} from "../lib/domain/focus-tracking.ts";

const REPO_ROOT = path.resolve(process.cwd(), "../..");
const MIGRATIONS_DIR = path.join(REPO_ROOT, "supabase", "migrations");
const BOOTSTRAP_SQL = path.join(process.cwd(), "lib", "db", "local", "bootstrap.sql");

const USER_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const DEVICE_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

interface RpcPayload {
  sessionId: string;
  sessionType?: string;
  activeSeconds?: number;
  actualMinutes?: number;
  creditedMinutes?: number;
  isValid?: boolean;
  idempotent?: boolean;
  status?: string;
}

async function createMigratedDb(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(await readFile(BOOTSTRAP_SQL, "utf8"));
  const applied = await applyLocalMigrations(db, MIGRATIONS_DIR);
  assert.equal(applied.applied.length, 56);
  return db;
}

async function asAuthenticated<T>(
  db: PGlite,
  fn: () => Promise<T>,
): Promise<T> {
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
): Promise<RpcPayload> {
  const res = await asAuthenticated(db, () =>
    db.query<{ res: RpcPayload }>(
      `select public.rpc_start_focus_session(
         $1, $2, $3, 'custom'::public.focus_mode, null, null, $4
       ) as res`,
      [DEVICE_ID, clientId, plannedMinutes, sessionType],
    ),
  );
  return res.rows[0]!.res;
}

async function completeSession(db: PGlite, sessionId: string): Promise<RpcPayload> {
  const res = await asAuthenticated(db, () =>
    db.query<{ res: RpcPayload }>(
      "select public.rpc_complete_focus_session($1) as res",
      [sessionId],
    ),
  );
  return res.rows[0]!.res;
}

test("unified tracking domain: active seconds, pause exclusion, timezone grouping, formatting", () => {
  assert.equal(
    computeActiveFocusSeconds(
      {
        status: "running",
        startedAt: "2026-12-20T10:00:00.000Z",
        pausedSeconds: 120,
      },
      new Date("2026-12-20T10:05:00.000Z").getTime(),
    ),
    180,
  );
  assert.equal(
    computeActiveFocusSeconds(
      {
        status: "paused",
        startedAt: "2026-12-20T10:00:00.000Z",
        pausedAt: "2026-12-20T10:02:00.000Z",
        pausedSeconds: 0,
      },
      new Date("2026-12-20T10:30:00.000Z").getTime(),
    ),
    120,
  );
  assert.equal(
    computeActiveFocusSeconds({
      status: "completed",
      startedAt: "2026-12-20T10:00:00.000Z",
      endedAt: "2026-12-20T10:02:00.000Z",
      activeSeconds: 117,
      actualMinutes: 2,
    }),
    117,
  );
  assert.equal(
    computeActiveFocusSeconds(
      {
        status: "cancelled",
        startedAt: "2026-12-20T10:00:00.000Z",
        pausedSeconds: 0,
      },
      new Date("2026-12-20T10:05:00.000Z").getTime(),
    ),
    0,
  );

  assert.equal(formatFocusDuration(0), "0m");
  assert.equal(formatFocusDuration(45), "45s");
  assert.equal(formatFocusDuration(60), "1m");
  assert.equal(formatFocusDuration(120), "2m");
  assert.equal(formatFocusDuration(300), "5m");
  assert.equal(formatFocusDuration(3600), "1h");
  assert.equal(formatFocusDuration(3660), "1h 01m");

  const nowMs = new Date("2026-12-20T12:00:00.000Z").getTime();
  const records: FocusTrackingRecord[] = [
    {
      sessionType: "quick_focus_2m",
      status: "completed",
      startedAt: "2026-12-20T10:00:00.000Z",
      activeSeconds: 120,
      actualMinutes: 2,
      isValid: false,
    },
    {
      sessionType: "micro_focus_1m",
      status: "completed",
      startedAt: "2026-12-20T10:10:00.000Z",
      activeSeconds: 60,
      actualMinutes: 1,
      isValid: false,
    },
    {
      sessionType: "momentum_focus_5m",
      status: "completed",
      startedAt: "2026-12-20T10:20:00.000Z",
      activeSeconds: 300,
      actualMinutes: 5,
      isValid: false,
    },
    {
      sessionType: "standard_focus",
      status: "completed",
      startedAt: "2026-12-20T10:30:00.000Z",
      activeSeconds: 600,
      actualMinutes: 10,
      isValid: true,
    },
    {
      sessionType: "quick_focus_2m",
      status: "running",
      startedAt: "2026-12-20T11:58:30.000Z",
      pausedSeconds: 0,
    },
  ];
  const summary = summarizeFocusSessions(records, nowMs);
  assert.equal(summary.completedSeconds, 1080);
  assert.equal(summary.activeSeconds, 90);
  assert.equal(summary.seconds, 1170);
  assert.equal(summary.minutes, 19);
  assert.equal(summary.sessions, 4);
  assert.equal(summary.validSessions, 4);

  // 18:00 UTC on Dec 20 is already Dec 21 in Asia/Ho_Chi_Minh (UTC+7).
  assert.equal(localDateKeyInTimezone("UTC", Date.parse("2026-12-20T18:00:00.000Z")), "2026-12-20");
  assert.equal(
    localDateKeyInTimezone("Asia/Ho_Chi_Minh", Date.parse("2026-12-20T18:00:00.000Z")),
    "2026-12-21",
  );
  const tzRecords: FocusTrackingRecord[] = [
    {
      sessionType: "quick_focus_2m",
      status: "completed",
      startedAt: "2026-12-20T18:00:00.000Z",
      activeSeconds: 120,
      actualMinutes: 2,
      isValid: false,
    },
  ];
  assert.equal(
    aggregateFocusSessionsForLocalDay(tzRecords, {
      dayKey: "2026-12-20",
      timezone: "UTC",
      nowMs,
    }).seconds,
    120,
  );
  assert.equal(
    aggregateFocusSessionsForLocalDay(tzRecords, {
      dayKey: "2026-12-21",
      timezone: "Asia/Ho_Chi_Minh",
      nowMs,
    }).seconds,
    120,
  );
  assert.equal(
    aggregateFocusSessionsForLocalDay(tzRecords, {
      dayKey: "2026-12-20",
      timezone: "Asia/Ho_Chi_Minh",
      nowMs,
    }).seconds,
    0,
  );
});

test("unified tracking SQL: short session types, pause exclusion, idempotent completion, standard focus intact", async () => {
  const db = await createMigratedDb();
  try {
    await db.query(
      `insert into auth.users (id, email, raw_user_meta_data)
       values ($1, 'tracking@focusgate.local', '{"display_name":"Tracking User"}'::jsonb)`,
      [USER_ID],
    );
    await db.query(
      "update public.profiles set timezone = 'Asia/Ho_Chi_Minh' where id = $1",
      [USER_ID],
    );
    await db.query(
      "update public.user_settings set min_valid_focus_minutes = 5 where user_id = $1",
      [USER_ID],
    );
    await db.query(
      "insert into public.devices (id, user_id, name, platform) values ($1, $2, 'Tracking PC', 'web')",
      [DEVICE_ID, USER_ID],
    );

    // 1-minute future session: ~60 active seconds.
    const micro = await startSession(db, "micro_focus_1m", 1, "tracking-micro-1m");
    assert.equal(micro.sessionType, "micro_focus_1m");
    await db.query(
      "update public.focus_sessions set started_at = now() - interval '60 seconds' where id = $1",
      [micro.sessionId],
    );
    const microDone = await completeSession(db, micro.sessionId);
    assert.equal(microDone.sessionType, "micro_focus_1m");
    assert.ok((microDone.activeSeconds ?? 0) >= 59 && (microDone.activeSeconds ?? 0) <= 62);
    assert.equal(microDone.isValid, false);
    assert.equal(microDone.creditedMinutes, 0);

    // 2-minute quick session: ~120 active seconds, no legacy credit.
    const quick = await startSession(db, "quick_focus_2m", 2, "tracking-quick-2m");
    await db.query(
      "update public.focus_sessions set started_at = now() - interval '120 seconds' where id = $1",
      [quick.sessionId],
    );
    const quickDone = await completeSession(db, quick.sessionId);
    assert.equal(quickDone.sessionType, "quick_focus_2m");
    assert.ok((quickDone.activeSeconds ?? 0) >= 119 && (quickDone.activeSeconds ?? 0) <= 122);
    assert.equal(quickDone.actualMinutes, 2);
    assert.equal(quickDone.isValid, false);
    assert.equal(quickDone.creditedMinutes, 0);

    // 5-minute future momentum session: ~300 active seconds.
    const momentum = await startSession(db, "momentum_focus_5m", 5, "tracking-momentum-5m");
    await db.query(
      "update public.focus_sessions set started_at = now() - interval '300 seconds' where id = $1",
      [momentum.sessionId],
    );
    const momentumDone = await completeSession(db, momentum.sessionId);
    assert.equal(momentumDone.sessionType, "momentum_focus_5m");
    assert.ok(
      (momentumDone.activeSeconds ?? 0) >= 299 && (momentumDone.activeSeconds ?? 0) <= 302,
    );
    assert.equal(momentumDone.actualMinutes, 5);
    assert.equal(momentumDone.isValid, false);
    assert.equal(momentumDone.creditedMinutes, 0);

    // Pause stops accumulation: 300s elapsed minus 120s paused = ~180s active.
    const paused = await startSession(db, "quick_focus_2m", 2, "tracking-paused-2m");
    await db.query(
      "update public.focus_sessions set started_at = now() - interval '300 seconds' where id = $1",
      [paused.sessionId],
    );
    await asAuthenticated(db, () =>
      db.query("select public.rpc_pause_focus_session($1)", [paused.sessionId]),
    );
    await db.query(
      "update public.focus_sessions set paused_at = now() - interval '120 seconds' where id = $1",
      [paused.sessionId],
    );
    const pausedDone = await completeSession(db, paused.sessionId);
    assert.ok(
      (pausedDone.activeSeconds ?? 0) >= 178 && (pausedDone.activeSeconds ?? 0) <= 183,
      `expected ~180s active after pause, got ${pausedDone.activeSeconds}`,
    );

    // Duplicate completion request is idempotent and does not change stored active seconds.
    const duplicate = await completeSession(db, paused.sessionId);
    assert.equal(duplicate.idempotent, true);
    assert.equal(duplicate.activeSeconds, pausedDone.activeSeconds);
    const pausedRows = await db.query<{ n: number; active_seconds: number }>(
      "select count(*)::int as n, min(active_seconds)::int as active_seconds from public.focus_sessions where id = $1",
      [paused.sessionId],
    );
    assert.equal(pausedRows.rows[0]?.n, 1);
    assert.equal(pausedRows.rows[0]?.active_seconds, pausedDone.activeSeconds);

    // Existing standard Focus Mode still validates and credits through the same service.
    const standard = await startSession(db, "standard_focus", 10, "tracking-standard-10m");
    assert.equal(standard.sessionType, "standard_focus");
    await db.query(
      "update public.focus_sessions set started_at = now() - interval '10 minutes' where id = $1",
      [standard.sessionId],
    );
    const standardDone = await completeSession(db, standard.sessionId);
    assert.equal(standardDone.sessionType, "standard_focus");
    assert.ok(
      (standardDone.activeSeconds ?? 0) >= 598 && (standardDone.activeSeconds ?? 0) <= 603,
    );
    assert.equal(standardDone.actualMinutes, 10);
    assert.equal(standardDone.isValid, true);
    assert.equal(standardDone.creditedMinutes, 10);

    // Completed short sessions damage the Season Boss from active seconds.
    const bossRow = await db.query<{ id: string; domain: string }>(
      "select id, domain from public.rank_bosses where user_id = $1 order by created_at desc limit 1",
      [USER_ID],
    );
    assert.equal(bossRow.rows.length, 1, "a Season Boss is active for the user");
    const bossDomain = bossRow.rows[0]!.domain;
    const expectedDamage = (minutes: number) =>
      bossDomain === "personal" ? Math.max(minutes, Math.round(minutes * 1.5)) : minutes;
    const contributions = await db.query<{ source_key: string; amount: number }>(
      "select source_key, amount from public.rank_boss_contributions where boss_id = $1",
      [bossRow.rows[0]!.id],
    );
    const amountFor = (sessionId: string) =>
      contributions.rows.find((row) => row.source_key === `focus:${sessionId}`)?.amount;
    for (const done of [microDone, quickDone, momentumDone, pausedDone]) {
      const minutes = Math.max(1, Math.ceil((done.activeSeconds ?? 0) / 60));
      assert.equal(
        amountFor(done.sessionId),
        expectedDamage(minutes),
        `short session ${done.sessionType} damages the Boss`,
      );
    }
    assert.equal(
      amountFor(standardDone.sessionId),
      expectedDamage(standardDone.creditedMinutes ?? 0),
      "standard session still damages the Boss",
    );

    // One canonical daily aggregation: sum of distinct session rows equals sum of parts.
    const rows = await db.query<{
      status: string;
      session_type: string;
      active_seconds: number;
      actual_minutes: number;
      is_valid: boolean;
      credited_minutes: number;
    }>(
      `select status, session_type, active_seconds, actual_minutes, is_valid, credited_minutes
       from public.focus_sessions where user_id = $1`,
      [USER_ID],
    );
    assert.equal(rows.rows.length, 5);
    const sqlTotal = rows.rows.reduce((sum, row) => sum + row.active_seconds, 0);
    const expectedTotal =
      (microDone.activeSeconds ?? 0) +
      (quickDone.activeSeconds ?? 0) +
      (momentumDone.activeSeconds ?? 0) +
      (pausedDone.activeSeconds ?? 0) +
      (standardDone.activeSeconds ?? 0);
    assert.equal(sqlTotal, expectedTotal);

    const records: FocusTrackingRecord[] = rows.rows.map((row) => ({
      sessionType: row.session_type as FocusTrackingRecord["sessionType"],
      status: row.status as FocusTrackingRecord["status"],
      startedAt: new Date().toISOString(),
      activeSeconds: row.active_seconds,
      actualMinutes: row.actual_minutes,
      isValid: row.is_valid,
    }));
    const summary = summarizeFocusSessions(records);
    assert.equal(summary.seconds, sqlTotal);
    assert.equal(summary.sessions, 5);
    assert.equal(summary.validSessions, 5);
    assert.ok(summary.seconds >= 60 + 120 + 300 + 180 + 600 - 5);
  } finally {
    await db.close();
  }
});
