#!/usr/bin/env node
/**
 * FocusGate database verification.
 *
 * Runs the actual Supabase migrations against PGlite (PostgreSQL compiled to
 * WASM) with a minimal Supabase-compatible auth stub, then exercises the RLS
 * policies and RPCs with multiple users.
 *
 * This is a development check, not a production environment: it does not
 * replace `supabase db reset` against the real Supabase stack, but it proves
 * the SQL parses, the functions work and the security invariants hold.
 *
 * Usage: node scripts/verify-db.mjs
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

import {
  RANK_GUARDED_TABLES,
  RANK_TABLES,
  rankExecuteGrantProblems,
  rankGuardProblems,
  rankInventoryProblems,
} from "./rank-schema-contract.mjs";

const ROOT = process.cwd();
const MIGRATIONS = [
  "supabase/migrations/20260101000001_init.sql",
  "supabase/migrations/20260101000002_plan_and_reward.sql",
  "supabase/migrations/20260101000003_backend_hardening.sql",
  "supabase/migrations/20260101000004_focus_session_integrity.sql",
  "supabase/migrations/20260101000005_focus_validity_snapshot.sql",
  "supabase/migrations/20260101000006_legacy_snapshot_and_insert_hardening.sql",
  "supabase/migrations/20260101000007_focus_snapshot_backfill_safety.sql",
  "supabase/migrations/20260101000008_focus_migration_compatibility.sql",
  "supabase/migrations/20260101000009_focus_pause_resume.sql",
  "supabase/migrations/20260101000010_optional_task_focus_requirement.sql",
  "supabase/migrations/20260101000011_daily_habits_and_sleep.sql",
  "supabase/migrations/20260101000012_v2_expansion.sql",
  "supabase/migrations/20260101000013_health_metrics.sql",
  "supabase/migrations/20260101000014_health_weight.sql",
  "supabase/migrations/20260101000015_web_v3_features.sql",
  "supabase/migrations/20260101000016_rpc_update_user_preferences.sql",
  "supabase/migrations/20260101000017_allow_add_tasks_to_active_plan.sql",
  "supabase/migrations/20260101000018_v4_ecosystem_expansion.sql",
  "supabase/migrations/20260101000019_v5_expansion.sql",
  "supabase/migrations/20260101000020_auto_repeat_daily_habits.sql",
  "supabase/migrations/20260101000021_device_commands.sql",
  "supabase/migrations/20260101000022_rank_system.sql",
  "supabase/migrations/20260101000023_rank_read_api.sql",
  "supabase/migrations/20260101000024_rank_challenges.sql",
  "supabase/migrations/20260101000025_rank_challenge_integrity.sql",
  "supabase/migrations/20260101000026_rank_achievements.sql",
  "supabase/migrations/20260101000027_rank_release_integrity.sql",
  "supabase/migrations/20260101000028_rank_native_reads.sql",
  "supabase/migrations/20260101000029_rank_pure_native_read.sql",
  "supabase/migrations/20260101000030_rank_tft_10_tiers.sql",
  "supabase/migrations/20260101000031_rank_boss_universal_damage.sql",
  "supabase/migrations/20260101000032_rank_unlimited_xp_and_boss_target.sql",
  "supabase/migrations/20260101000033_season_recap_avatar_frames.sql",
  "supabase/migrations/20260101000034_coin_wallet.sql",
  "supabase/migrations/20260101000035_coin_wallet_rewards_sync.sql",
  "supabase/migrations/20260101000036_tai_xiu_dice_integrity.sql",
  "supabase/migrations/20260101000037_reward_shop.sql",
  "supabase/migrations/20260101000038_unified_focus_tracking.sql",
  "supabase/migrations/20260101000039_momentum_achievements.sql",
  "supabase/migrations/20260101000040_momentum_achievement_eligibility.sql",
  "supabase/migrations/20260101000041_coin_admin_topup.sql",
  "supabase/migrations/20260101000042_energy_checkins.sql",
  "supabase/migrations/20260101000043_coin_admin_topup_revoke.sql",
  "supabase/migrations/20260101000044_energy_checkin_date_validation.sql",
  "supabase/migrations/20260101000045_energy_checkin_security_and_reward.sql",
  "supabase/migrations/20260101000046_guard_integrity.sql",
  "supabase/migrations/20260101000047_time_capsules.sql",
  "supabase/migrations/20260101000048_victory_jar.sql",
  "supabase/migrations/20260101000049_rank_challenger_6000_focus_mood_xp.sql",
  "supabase/migrations/20260101000050_victory_jar_draw_monotonic.sql",
  "supabase/migrations/20260101000051_rank_even_ladder_thresholds.sql",
  "supabase/migrations/20260101000052_motivation_station.sql",
  "supabase/migrations/20260101000053_rank_boss_unlinked_focus_damage.sql",
  "supabase/migrations/20260101000054_rank_boss_short_focus_damage.sql",
  "supabase/migrations/20260101000055_victory_jar_completed_tasks.sql",
  "supabase/migrations/20260101000056_grant_web_table_privileges.sql",
  "supabase/migrations/20260101000057_task_priority.sql",
  "supabase/migrations/20260101000058_focus_alarms.sql",
  "supabase/migrations/20260101000059_roadmap.sql",
  "supabase/migrations/20260101000060_gatebot.sql",
];

const USER_A = "11111111-1111-4111-8111-111111111111";
const USER_B = "22222222-2222-4222-8222-222222222222";

let failures = 0;
let passes = 0;

function check(name, ok, detail = "") {
  if (ok) passes += 1;
  else failures += 1;
  const suffix = detail ? ` — ${String(detail).split("\n")[0]}` : "";
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${suffix}`);
}

async function expectError(name, fn, needle) {
  try {
    await fn();
    check(name, false, "expected an error, but the call succeeded");
  } catch (error) {
    const message = String(error?.message ?? error);
    check(name, needle ? message.toLowerCase().includes(needle.toLowerCase()) : true, message);
  }
}

// Guard: every versioned migration in supabase/migrations must be applied by
// this verification script, in the same order as the registry.
const registryFiles = MIGRATIONS.map((file) => path.basename(file));
const diskFiles = readdirSync(path.join(ROOT, "supabase", "migrations"))
  .filter((name) => /^\d+_.*\.sql$/.test(name))
  .sort();
const missingFromRegistry = diskFiles.filter((name) => !registryFiles.includes(name));
const extraInRegistry = registryFiles.filter((name) => !diskFiles.includes(name));
check(
  "migration registry matches supabase/migrations",
  missingFromRegistry.length === 0 && extraInRegistry.length === 0,
  [
    missingFromRegistry.length ? `missing: ${missingFromRegistry.join(", ")}` : "",
    extraInRegistry.length ? `extra: ${extraInRegistry.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("; "),
);
check(
  "migration registry order matches version order",
  registryFiles.every((name, index) => index === 0 || name > registryFiles[index - 1]),
);
if (missingFromRegistry.length > 0 || extraInRegistry.length > 0) {
  console.error("\nMigration registry is out of date; aborting.");
  process.exit(1);
}

const db = new PGlite();

async function asUser(userId, fn) {
  await db.exec("reset role; set role authenticated;");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [userId]);
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
  }
}

async function asSuperuser(fn) {
  await db.exec("reset role");
  return fn();
}

console.log("FocusGate database verification (PGlite)\n");

// ---------------------------------------------------------------------------
// Supabase-compatible harness: roles, auth.users and auth.uid().
// ---------------------------------------------------------------------------
await db.exec(`
  create schema auth;

  create table auth.users (
    id uuid primary key,
    email text,
    raw_user_meta_data jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
  );

  create or replace function auth.uid()
  returns uuid
  language sql
  stable
  as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;

  do $$
  begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then
      create role anon nologin;
    end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then
      create role authenticated nologin;
    end if;
    if not exists (select 1 from pg_roles where rolname = 'service_role') then
      create role service_role nologin;
    end if;
  end $$;

  grant usage on schema auth to authenticated, anon;
  grant select on auth.users to authenticated;
`);

for (const file of MIGRATIONS) {
  const sql = readFileSync(path.join(ROOT, file), "utf8");
  try {
    await db.exec(sql);
    check(`migration applied: ${path.basename(file)}`, true);
  } catch (error) {
    check(`migration applied: ${path.basename(file)}`, false, error.message);
    console.error("\nMigration failed; aborting.");
    process.exit(1);
  }
}

// ---------------------------------------------------------------------------
// Authentication trigger: safe names, profile validation.
// ---------------------------------------------------------------------------
await db.query(
  `insert into auth.users (id, email, raw_user_meta_data)
   values ($1, $2, $3::jsonb), ($4, $5, $6::jsonb)`,
  [USER_A, "alice@example.com", '{"display_name":"Alice"}',
   USER_B, "bob@example.com", '{"display_name":"Bob"}'],
);

const profileRows = await db.query("select count(*)::int as n from public.profiles");
const gatebot = async (p) => (await db.query("select public.gatebot($1::jsonb) as result", [JSON.stringify(p)])).rows[0].result;
let thread;
await asUser(USER_A, async () => {
  const first = await gatebot({op:"state"});
  const stats = await gatebot({op:"stats"});
  check("GateBot avoids cold start advice", stats.best===null && stats.minutes===0);
  check("GateBot defaults keep history, cloud and lock details off", !first.prefs.sync && !first.prefs.cloud && !first.prefs.showTask);
  await expectError("GateBot disabled history refuses append", () => gatebot({op:"append",epoch:1}),"sync disabled");
  const {epoch} = await gatebot({op:"prefs",epoch:1,prefs:{sync:true,quietStart:0,quietEnd:0}});
  const msg = {op:"append",epoch,message:"IELTS",reply:"Luyện nghe"};
  thread = (await gatebot(msg)).conversationId;
  await gatebot({...msg,threadId:thread});
  const {messages} = await gatebot({op:"messages",id:thread,epoch});
  check("GateBot ordered history", messages.length===4 && messages[0].role==="user" && messages[3].at>messages[2].at);
  check("GateBot history search", (await gatebot({op:"search",query:"nghe",epoch})).threads.length===1);
  const saved = await gatebot({op:"memory",threadId:thread,text:"Học sáng",epoch});
  const off = await gatebot({op:"prefs",prefs:{sync:false},epoch:saved.epoch});
  check("GateBot hides retained history", off.threads.length===0);
  const on = await gatebot({op:"prefs",prefs:{sync:true},epoch:off.epoch});
  check("GateBot restores opted-in history", on.threads.length===1);
  const cleared = await gatebot({op:"thread",id:thread,remove:true,epoch:on.epoch});
  check("GateBot unlink retained memory", !cleared.threads.length && cleared.memories[0].threadId===null);
  await expectError("GateBot rejects stale offline chat",()=>gatebot(msg),"stale");
  const next = await gatebot({...msg,epoch:cleared.epoch});
  const remembered = await gatebot({op:"memory",threadId:next.conversationId,text:"Xóa",epoch:cleared.epoch});
  const erased = await gatebot({op:"prefs",prefs:{sync:false},epoch:remembered.epoch,deleteHistory:true,deleteMemories:true});
  check("GateBot deletes only associated memories", erased.memories.length===1 && erased.memories[0].text==="Học sáng");
  const muted = await gatebot({op:"prefs",epoch:erased.epoch,prefs:{learning:false}});
  const noMemory = await gatebot({op:"begin",epoch:muted.epoch,id:crypto.randomUUID()});
  check("GateBot disabling learning keeps saved preferences out of replies", !noMemory.memories.length && muted.memories.length===1);
  await gatebot({op:"prefs",epoch:muted.epoch,prefs:{learning:true}});
  const {confirmationId} = await gatebot({op:"ask",binding:"a",confirmKey:"switch"});
  const command = {op:"begin",privateMode:true,id:crypto.randomUUID(),confirmationId,binding:"a"};
  await expectError("GateBot wrong command binding",()=>gatebot({...command,binding:"b"}),"stale");
  const approved = await gatebot(command);
  check("GateBot private confirmation", approved.confirmed==="switch" && approved.memories.length===0);
  await expectError("GateBot rejects replay",()=>gatebot(command),"duplicate");
  await expectError("GateBot single use token",()=>gatebot({...command,id:crypto.randomUUID()}),"stale");
  const pulse = {op:"pulse",clientId:"desktop",platform:"web",activeAt:Date.now()};
  await gatebot(pulse);
  const mobile = await gatebot({...pulse,platform:"android",clientId:"mobile",activeAt:0});
  check("GateBot background phone cannot steal reminder", !mobile.id);
});
await asUser(USER_B, async () => {
  const other = await gatebot({op:"state"});
  check("GateBot accounts isolated", !other.memories.length && !other.threads.length);
  await expectError("GateBot direct reads denied",()=>db.query("select * from public.gatebot_messages"),"permission denied");
});
check("profile trigger created both profiles", profileRows.rows[0].n === 2, `count=${profileRows.rows[0].n}`);

const settingsRows = await db.query(
  "select base_minutes, daily_cap_minutes, max_bonus_minutes from public.user_settings limit 1",
);
check(
  "default reward settings (30 base / 60 cap / 30 bonus limit)",
  settingsRows.rows[0]?.base_minutes === 30 &&
    settingsRows.rows[0]?.daily_cap_minutes === 60 &&
    settingsRows.rows[0]?.max_bonus_minutes === 30,
  JSON.stringify(settingsRows.rows[0] ?? {}),
);

const LONG_USER = "33333333-3333-4333-8333-333333333333";
await db.query(
  "insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)",
  [LONG_USER, "long@example.com", JSON.stringify({ display_name: "x".repeat(200) })],
);
const longName = await db.query("select char_length(display_name)::int as n from public.profiles where id = $1", [LONG_USER]);
check("auth trigger truncates an oversized display name to 80", longName.rows[0]?.n === 80, `length=${longName.rows[0]?.n}`);

const BLANK_USER = "44444444-4444-4444-8444-444444444444";
await db.query(
  "insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)",
  [BLANK_USER, "noname@example.com", '{"display_name":"   "}'],
);
const blankName = await db.query("select display_name from public.profiles where id = $1", [BLANK_USER]);
check("auth trigger falls back to the email local part", blankName.rows[0]?.display_name === "noname", blankName.rows[0]?.display_name);

await expectError(
  "profile validation rejects an unknown timezone",
  () => asUser(USER_A, () => db.query("update public.profiles set timezone = 'Mars/Olympus' where id = $1", [USER_A])),
  "timezone",
);
await expectError(
  "profile validation rejects a blank display name",
  () => asUser(USER_A, () => db.query("update public.profiles set display_name = '   ' where id = $1", [USER_A])),
  "display name",
);

// ---------------------------------------------------------------------------
// Setup: two users, devices and tasks.
// ---------------------------------------------------------------------------
let deviceA;
let deviceB;
let mustDoTask;
let bonusTask;
let bobTask;

await asUser(USER_A, async () => {
  const device = await db.query(
    `insert into public.devices (user_id, name, platform)
     values ($1, 'Alice PC', 'windows') returning id`,
    [USER_A],
  );
  deviceA = device.rows[0].id;

  const mustDo = await db.query(
    `insert into public.tasks (user_id, title, kind, required_focus_minutes, estimated_minutes)
     values ($1, 'Write the report', 'must_do', 25, 30) returning id`,
    [USER_A],
  );
  mustDoTask = mustDo.rows[0].id;

  const bonus = await db.query(
    `insert into public.tasks (user_id, title, kind, required_focus_minutes, estimated_minutes)
     values ($1, 'Read one chapter', 'bonus', 10, 10) returning id`,
    [USER_A],
  );
  bonusTask = bonus.rows[0].id;
});

await asUser(USER_B, async () => {
  const device = await db.query(
    `insert into public.devices (user_id, name, platform)
     values ($1, 'Bob PC', 'windows') returning id`,
    [USER_B],
  );
  deviceB = device.rows[0].id;
  const task = await db.query(
    `insert into public.tasks (user_id, title, kind, required_focus_minutes, estimated_minutes)
     values ($1, 'Bob task', 'must_do', 5, 5) returning id`,
    [USER_B],
  );
  bobTask = task.rows[0].id;
});

check("user A created device and tasks", Boolean(deviceA && mustDoTask && bonusTask));
check("user B created device and task", Boolean(deviceB && bobTask));

await asUser(USER_B, async () => {
  const tasks = await db.query("select count(*)::int as n from public.tasks where user_id = $1", [USER_A]);
  const focus = await db.query("select count(*)::int as n from public.focus_sessions where user_id = $1", [USER_A]);
  check("RLS: user B cannot read user A tasks", tasks.rows[0].n === 0, `visible=${tasks.rows[0].n}`);
  check("RLS: user B cannot read user A focus sessions", focus.rows[0].n === 0, `visible=${focus.rows[0].n}`);
});

await asUser(USER_B, async () => {
  const rows = await db.query(
    "update public.tasks set title = 'hijacked' where id = $1 returning id",
    [mustDoTask],
  );
  check("RLS: user B cannot update user A tasks", rows.rows.length === 0);
});

// ---------------------------------------------------------------------------
// Plan lifecycle. Draft edits are allowed; commits are RPC-only.
// ---------------------------------------------------------------------------
let planId;
let mustDoPlanTask;
let bonusPlanTask;

await asUser(USER_A, async () => {
  const created = await db.query("select public.rpc_create_daily_plan(current_date) as res");
  planId = created.rows[0].res.planId;
  const again = await db.query("select public.rpc_create_daily_plan(current_date) as res");
  check("rpc_create_daily_plan is idempotent per date", again.rows[0].res.planId === planId);
});

await asUser(USER_A, async () => {
  const mustDo = await db.query(
    "select public.rpc_add_plan_task($1, $2, 'must_do'::public.task_kind) as res",
    [planId, mustDoTask],
  );
  mustDoPlanTask = mustDo.rows[0].res.planTaskId;

  const bonus = await db.query(
    "select public.rpc_add_plan_task($1, $2, 'bonus'::public.task_kind) as res",
    [planId, bonusTask],
  );
  bonusPlanTask = bonus.rows[0].res.planTaskId;
  check("plan tasks added with kind snapshots", Boolean(mustDoPlanTask && bonusPlanTask));
});

await expectError(
  "guard: direct plan status change is refused",
  () => asUser(USER_A, () => db.query(
    "update public.daily_plans set status = 'confirmed' where id = $1",
    [planId],
  )),
  "rpc",
);

await expectError(
  "guard: direct plan event insert is refused",
  () => asUser(USER_A, () => db.query(
    `insert into public.daily_plan_events (plan_id, user_id, event_type)
     values ($1, $2, 'created')`,
    [planId, USER_A],
  )),
  "permission denied",
);

await asUser(USER_A, async () => {
  const confirmed = await db.query("select public.rpc_confirm_plan($1) as res", [planId]);
  const activated = await db.query("select public.rpc_activate_plan($1) as res", [planId]);
  check(
    "plan reaches active through RPCs",
    confirmed.rows[0].res.status === "confirmed" && activated.rows[0].res.status === "active",
  );
});

await asUser(USER_A, async () => {
  await db.query("delete from public.daily_plan_tasks where id = $1", [mustDoPlanTask]);
});
const mustDoStillThere = await asUser(USER_A, async () => {
  const rows = await db.query(
    "select count(*)::int as n from public.daily_plan_tasks where id = $1",
    [mustDoPlanTask],
  );
  return rows.rows[0].n;
});
check("committed Must Do task cannot be deleted by the client", mustDoStillThere === 1);

await expectError(
  "committed Must Do cannot be downgraded without a reason",
  () => asUser(USER_A, () => db.query(
    "select public.rpc_amend_plan_task($1, 'should_do'::public.task_kind, null)",
    [mustDoPlanTask],
  )),
  "reason",
);

await asUser(USER_A, async () => {
  const amended = await db.query(
    "select public.rpc_amend_plan_task($1, 'must_do'::public.task_kind, null) as res",
    [mustDoPlanTask],
  );
  check("no-op amendment is reported as unchanged", amended.rows[0].res.changed === false);
});

await expectError(
  "task cannot be completed without focus time",
  () => asUser(USER_A, () => db.query("select public.rpc_complete_plan_task($1)", [mustDoPlanTask])),
  "focus",
);

// ---------------------------------------------------------------------------
// Focus sessions are server-owned.
// ---------------------------------------------------------------------------
let focusSessionId;

await asUser(USER_A, async () => {
  const started = await db.query(
    `select public.rpc_start_focus_session(
       $1, 'client-session-0001', 25, 'custom'::public.focus_mode, $2, $3
     ) as res`,
    [deviceA, mustDoTask, planId],
  );
  focusSessionId = started.rows[0].res.sessionId;
  check(
    "rpc_start_focus_session creates a running session with a server timestamp",
    started.rows[0].res.status === "running" && Boolean(started.rows[0].res.startedAt),
    JSON.stringify(started.rows[0].res),
  );

  const replay = await db.query(
    `select public.rpc_start_focus_session(
       $1, 'client-session-0001', 25, 'custom'::public.focus_mode, $2, $3
     ) as res`,
    [deviceA, mustDoTask, planId],
  );
  check(
    "focus start replay returns the same session",
    replay.rows[0].res.sessionId === focusSessionId && replay.rows[0].res.idempotent === true,
    JSON.stringify(replay.rows[0].res),
  );
});

await expectError(
  "a second open session is refused",
  () => asUser(USER_A, () => db.query(
    `select public.rpc_start_focus_session(
       $1, 'client-session-duplicate', 25, 'custom'::public.focus_mode, $2, $3
     )`,
    [deviceA, bonusTask, planId],
  )),
  "focus_session_active",
);

await expectError(
  "user B cannot start a session on user A's device",
  () => asUser(USER_B, () => db.query(
    `select public.rpc_start_focus_session(
       $1, 'bob-client-session-1', 5, 'custom'::public.focus_mode, $2, null
     )`,
    [deviceA, bobTask],
  )),
  "forbidden",
);

await expectError(
  "user B cannot start a session on user A's task",
  () => asUser(USER_B, () => db.query(
    `select public.rpc_start_focus_session(
       $1, 'bob-client-session-2', 5, 'custom'::public.focus_mode, $2, null
     )`,
    [deviceB, mustDoTask],
  )),
  "forbidden",
);

await expectError(
  "user B cannot complete user A's session",
  () => asUser(USER_B, () => db.query("select public.rpc_complete_focus_session($1)", [focusSessionId])),
  "forbidden",
);

await expectError(
  "user B cannot cancel user A's session",
  () => asUser(USER_B, () => db.query("select public.rpc_cancel_focus_session($1)", [focusSessionId])),
  "forbidden",
);

await expectError(
  "direct focus session inserts are revoked",
  () => asUser(USER_A, () => db.query(
    `insert into public.focus_sessions
       (user_id, task_id, daily_plan_id, device_id, client_id, mode,
        planned_minutes, actual_minutes, status, started_at)
     values ($1, $2, $3, $4, 'forged-client-0001', 'custom', 25, 25, 'running', now())`,
    [USER_A, mustDoTask, planId, deviceA],
  )),
  "permission denied",
);

await expectError(
  "direct focus session updates are revoked",
  () => asUser(USER_A, () => db.query(
    "update public.focus_sessions set actual_minutes = 500 where id = $1",
    [focusSessionId],
  )),
  "permission denied",
);

await expectError(
  "reward settings are read-only to clients",
  () => asUser(USER_A, () => db.query(
    "update public.user_settings set daily_cap_minutes = 999 where user_id = $1",
    [USER_A],
  )),
  "permission denied",
);

// Move the server clock back so the session has real elapsed time.
await asSuperuser(() => db.query(
  "update public.focus_sessions set started_at = now() - interval '26 minutes' where id = $1",
  [focusSessionId],
));

await asUser(USER_A, async () => {
  const completed = await db.query(
    "select public.rpc_complete_focus_session($1) as res",
    [focusSessionId],
  );
  const res = completed.rows[0].res;
  check(
    "elapsed focus is derived from the server clock",
    res.actualMinutes >= 26 && res.isValid === true,
    JSON.stringify(res),
  );

  const replay = await db.query(
    "select public.rpc_complete_focus_session($1) as res",
    [focusSessionId],
  );
  check("focus completion replay is idempotent", replay.rows[0].res.idempotent === true);
});

// A second, shorter focus session for the bonus task.
let bonusSessionId;
await asUser(USER_A, async () => {
  const started = await db.query(
    `select public.rpc_start_focus_session(
       $1, 'client-session-0002', 10, 'custom'::public.focus_mode, $2, $3
     ) as res`,
    [deviceA, bonusTask, planId],
  );
  bonusSessionId = started.rows[0].res.sessionId;
});
await asSuperuser(() => db.query(
  "update public.focus_sessions set started_at = now() - interval '11 minutes' where id = $1",
  [bonusSessionId],
));
await asUser(USER_A, async () => {
  const completed = await db.query(
    "select public.rpc_complete_focus_session($1) as res",
    [bonusSessionId],
  );
  check(
    "bonus session records 11 valid minutes",
    completed.rows[0].res.actualMinutes >= 11 && completed.rows[0].res.isValid === true,
    JSON.stringify(completed.rows[0].res),
  );
});

// Cancelling clears the open session and records nothing.
let cancelledSessionId;
await asUser(USER_A, async () => {
  const started = await db.query(
    `select public.rpc_start_focus_session(
       $1, 'client-session-cancel', 5, 'custom'::public.focus_mode, null, null
     ) as res`,
    [deviceA],
  );
  cancelledSessionId = started.rows[0].res.sessionId;
  const cancelled = await db.query(
    "select public.rpc_cancel_focus_session($1) as res",
    [cancelledSessionId],
  );
  check("cancel marks the session cancelled", cancelled.rows[0].res.cancelled === true);
  const row = await db.query(
    "select status, actual_minutes, is_valid from public.focus_sessions where id = $1",
    [cancelledSessionId],
  );
  check(
    "cancelled session records no minutes",
    row.rows[0]?.status === "cancelled" && row.rows[0]?.actual_minutes === 0 && row.rows[0]?.is_valid === false,
    JSON.stringify(row.rows[0] ?? {}),
  );
});

// A session ended immediately is saved but invalid.
await asUser(USER_A, async () => {
  const started = await db.query(
    `select public.rpc_start_focus_session(
       $1, 'client-session-short', 5, 'custom'::public.focus_mode, null, null
     ) as res`,
    [deviceA],
  );
  const completed = await db.query(
    "select public.rpc_complete_focus_session($1) as res",
    [started.rows[0].res.sessionId],
  );
  check("a zero-minute session is stored but invalid", completed.rows[0].res.isValid === false);
});

await asUser(USER_A, async () => {
  const completed = await db.query(
    "select public.rpc_complete_plan_task($1) as res",
    [mustDoPlanTask],
  );
  check(
    "Must Do task completed after valid focus exists",
    completed.rows[0].res.completed === true && completed.rows[0].res.focusMinutes >= 25,
    JSON.stringify(completed.rows[0].res),
  );
  const bonus = await db.query(
    "select public.rpc_complete_plan_task($1) as res",
    [bonusPlanTask],
  );
  check("bonus task completed after its own focus exists", bonus.rows[0].res.completed === true);
});

// ---------------------------------------------------------------------------
// Grant requires a completed plan and is idempotent.
// ---------------------------------------------------------------------------
await expectError(
  "an active plan cannot be rewarded",
  () => asUser(USER_A, () => db.query(
    "select public.rpc_evaluate_unlock($1, $2, 'eval-key-00000001')",
    [planId, deviceA],
  )),
  "plan_not_active",
);

let grantId;
let grantMinutes;

await asUser(USER_A, async () => {
  const completed = await db.query("select public.rpc_complete_plan($1) as res", [planId]);
  check("plan completes once all Must Do tasks are done", completed.rows[0].res.status === "completed");
});

await expectError(
  "completed plan refuses adding new tasks",
  () => asUser(USER_A, async () => {
    const extraTask = await db.query(
      `insert into public.tasks (user_id, title, kind, required_focus_minutes, estimated_minutes)
       values ($1, 'Too late task', 'should_do', 0, 10) returning id`,
      [USER_A],
    );
    return db.query(
      "select public.rpc_add_plan_task($1, $2, 'should_do'::public.task_kind)",
      [planId, extraTask.rows[0].id],
    );
  }),
  "plan_not_active",
);

await asUser(USER_A, async () => {
  const result = await db.query(
    "select public.rpc_evaluate_unlock($1, $2, 'eval-key-00000001') as res",
    [planId, deviceA],
  );
  const res = result.rows[0].res;
  grantId = res.grantId;
  grantMinutes = res.grantedMinutes;
  check(
    "grant is 30 base + 5 bonus = 35 minutes",
    res.grantedMinutes === 35 && res.breakdown.base === 30 && res.breakdown.bonus === 5,
    JSON.stringify(res),
  );
  check("first grant is not a replay", res.idempotent === false);
});

function checkReplay(label, res, expectedGrantId) {
  check(label, res.idempotent === true && res.grantId === expectedGrantId, JSON.stringify(res));
}

await asUser(USER_A, async () => {
  const replay = await db.query(
    "select public.rpc_evaluate_unlock($1, $2, 'eval-key-00000001') as res",
    [planId, deviceA],
  );
  checkReplay("same idempotency key returns the same grant", replay.rows[0].res, grantId);

  const otherKey = await db.query(
    "select public.rpc_evaluate_unlock($1, $2, 'eval-key-00000002') as res",
    [planId, deviceA],
  );
  checkReplay("different key still cannot grant the plan twice", otherKey.rows[0].res, grantId);
});

// A second completed plan proves an idempotency key is bound to its plan.
let plan2Id;
await asUser(USER_A, async () => {
  const task2 = await db.query(
    `insert into public.tasks (user_id, title, kind, required_focus_minutes, estimated_minutes)
     values ($1, 'Second plan task', 'must_do', 2, 5) returning id`,
    [USER_A],
  );
  const created = await db.query("select public.rpc_create_daily_plan(current_date - 1) as res");
  plan2Id = created.rows[0].res.planId;
  await db.query("select public.rpc_add_plan_task($1, $2, 'must_do'::public.task_kind)", [plan2Id, task2.rows[0].id]);
  await db.query("select public.rpc_confirm_plan($1)", [plan2Id]);
  await db.query("select public.rpc_activate_plan($1)", [plan2Id]);
  const midDayTask = await db.query(
    `insert into public.tasks (user_id, title, kind, required_focus_minutes, estimated_minutes)
     values ($1, 'Unplanned mid-day task', 'should_do', 0, 10) returning id`,
    [USER_A],
  );
  const addedMidDay = await db.query(
    "select public.rpc_add_plan_task($1, $2, 'should_do'::public.task_kind) as res",
    [plan2Id, midDayTask.rows[0].id],
  );
  check(
    "active plan allows adding an unplanned task from backlog",
    addedMidDay.rows[0].res.created === true && Boolean(addedMidDay.rows[0].res.planTaskId),
  );
  const started = await db.query(
    `select public.rpc_start_focus_session(
       $1, 'client-session-plan2', 4, 'custom'::public.focus_mode, $2, $3
     ) as res`,
    [deviceA, task2.rows[0].id, plan2Id],
  );
  await asSuperuser(() => db.query(
    "update public.focus_sessions set started_at = now() - interval '3 minutes' where id = $1",
    [started.rows[0].res.sessionId],
  ));
  await db.query("select public.rpc_complete_focus_session($1)", [started.rows[0].res.sessionId]);
  const pt = await db.query(
    "select id from public.daily_plan_tasks where plan_id = $1 and task_id = $2",
    [plan2Id, task2.rows[0].id],
  );
  await db.query("select public.rpc_complete_plan_task($1)", [pt.rows[0].id]);
  await db.query("select public.rpc_complete_plan($1)", [plan2Id]);
});

await expectError(
  "an idempotency key cannot be reused for another plan",
  () => asUser(USER_A, () => db.query(
    "select public.rpc_evaluate_unlock($1, $2, 'eval-key-00000001')",
    [plan2Id, deviceA],
  )),
  "idempotency_conflict",
);

const ledgerAfterGrant = await asUser(USER_A, async () => {
  const rows = await db.query("select count(*)::int as n from public.reward_ledger");
  return rows.rows[0].n;
});
check("only one grant ledger row exists", ledgerAfterGrant === 1, `rows=${ledgerAfterGrant}`);

await expectError(
  "client cannot insert unlock grants directly",
  () => asUser(USER_A, () => db.query(
    `insert into public.unlock_grants
       (user_id, daily_plan_id, granted_minutes, idempotency_key, expires_at)
     values ($1, $2, 999, 'forged-key-0001', now() + interval '1 day')`,
    [USER_A, planId],
  )),
  "permission denied",
);

// ---------------------------------------------------------------------------
// Consumption: serialized, capped, bound to the original request.
// ---------------------------------------------------------------------------
await asUser(USER_A, async () => {
  const first = await db.query(
    "select public.rpc_consume_unlock_minutes($1, $2, 10, 'consume-key-0001') as res",
    [grantId, deviceA],
  );
  check(
    "consume 10 of 35 minutes",
    first.rows[0].res.remainingMinutes === 25 && first.rows[0].res.idempotent === false,
    JSON.stringify(first.rows[0].res),
  );

  const replay = await db.query(
    "select public.rpc_consume_unlock_minutes($1, $2, 10, 'consume-key-0001') as res",
    [grantId, deviceA],
  );
  check(
    "consumption replay does not spend twice",
    replay.rows[0].res.remainingMinutes === 25 && replay.rows[0].res.idempotent === true,
    JSON.stringify(replay.rows[0].res),
  );
});

await expectError(
  "a consume key cannot be replayed with different minutes",
  () => asUser(USER_A, () => db.query(
    "select public.rpc_consume_unlock_minutes($1, $2, 5, 'consume-key-0001')",
    [grantId, deviceA],
  )),
  "idempotency_conflict",
);

await expectError(
  "cannot spend more than the remaining balance",
  () => asUser(USER_A, () => db.query(
    "select public.rpc_consume_unlock_minutes($1, $2, 30, 'consume-key-0002')",
    [grantId, deviceA],
  )),
  "exhausted",
);

await asUser(USER_A, async () => {
  const wallet = await db.query("select * from public.v_reward_wallet");
  const row = wallet.rows[0];
  check(
    "wallet shows 35 earned / 10 consumed / 25 remaining",
    row.earned_minutes === 35 && row.consumed_minutes === 10 && row.remaining_minutes === 25,
    JSON.stringify(row),
  );
});

// Multi-device scenario: a second active device for USER_A shares the same
// grant balance, cannot claim a second grant, and cannot replay device A's key.
let deviceA_mobile;
await asUser(USER_A, async () => {
  const dev = await db.query(
    `insert into public.devices (user_id, name, platform)
     values ($1, 'Alice Android', 'android') returning id`,
    [USER_A],
  );
  deviceA_mobile = dev.rows[0].id;

  const secondGrantAttempt = await db.query(
    "select public.rpc_evaluate_unlock($1, $2, 'eval-key-dev2-0001') as res",
    [planId, deviceA_mobile],
  );
  checkReplay(
    "second device cannot claim a duplicate grant for the same plan",
    secondGrantAttempt.rows[0].res,
    grantId,
  );
});

await expectError(
  "second device cannot replay first device's consume idempotency key",
  () => asUser(USER_A, () => db.query(
    "select public.rpc_consume_unlock_minutes($1, $2, 10, 'consume-key-0001')",
    [grantId, deviceA_mobile],
  )),
  "idempotency_conflict",
);

await asUser(USER_A, async () => {
  const dev2Spend = await db.query(
    "select public.rpc_consume_unlock_minutes($1, $2, 5, 'consume-key-dev2-0001') as res",
    [grantId, deviceA_mobile],
  );
  check(
    "second device consumes 5 minutes from shared grant (25 -> 20)",
    dev2Spend.rows[0].res.remainingMinutes === 20 && dev2Spend.rows[0].res.idempotent === false,
    JSON.stringify(dev2Spend.rows[0].res),
  );
});

await expectError(
  "first device cannot overspend after second device consumed 5 minutes",
  () => asUser(USER_A, () => db.query(
    "select public.rpc_consume_unlock_minutes($1, $2, 21, 'consume-key-dev1-over')",
    [grantId, deviceA],
  )),
  "exhausted",
);

await asUser(USER_B, async () => {
  const grants = await db.query("select count(*)::int as n from public.unlock_grants");
  const ledger = await db.query("select count(*)::int as n from public.reward_ledger");
  check(
    "RLS: user B cannot read user A rewards",
    grants.rows[0].n === 0 && ledger.rows[0].n === 0,
    `grants=${grants.rows[0].n}, ledger=${ledger.rows[0].n}`,
  );
});

await expectError(
  "user B cannot evaluate user A plan",
  () => asUser(USER_B, () => db.query(
    "select public.rpc_evaluate_unlock($1, $2, 'eval-key-b-0001')",
    [planId, deviceA],
  )),
  "plan_not_found",
);

await expectError(
  "user B cannot consume user A grant",
  () => asUser(USER_B, () => db.query(
    "select public.rpc_consume_unlock_minutes($1, $2, 5, 'consume-key-b-0001')",
    [grantId, deviceA],
  )),
  "forbidden",
);

// ---------------------------------------------------------------------------
// Expiry and device revocation.
// ---------------------------------------------------------------------------
await asSuperuser(async () => {
  await db.query("select set_config('focusgate.rpc', 'on', false)");
  await db.query(
    `update public.unlock_grants
     set valid_from = now() - interval '2 days', expires_at = now() - interval '1 hour'
     where id = $1`,
    [grantId],
  );
  await db.query("select set_config('focusgate.rpc', '', false)");
});

await expectError(
  "expired grant cannot be spent",
  () => asUser(USER_A, () => db.query(
    "select public.rpc_consume_unlock_minutes($1, $2, 5, 'consume-key-expired')",
    [grantId, deviceA],
  )),
  "expired",
);

let deviceA2;
let revokedSessionId;
await asUser(USER_A, async () => {
  const device = await db.query(
    `insert into public.devices (user_id, name, platform)
     values ($1, 'Alice laptop', 'web') returning id`,
    [USER_A],
  );
  deviceA2 = device.rows[0].id;
  const started = await db.query(
    `select public.rpc_start_focus_session(
       $1, 'client-session-revoked', 5, 'custom'::public.focus_mode, null, null
     ) as res`,
    [deviceA2],
  );
  revokedSessionId = started.rows[0].res.sessionId;
  const revoked = await db.query("select public.rpc_revoke_device($1) as res", [deviceA2]);
  check("device revocation succeeds", revoked.rows[0].res.revoked === true);

  const session = await db.query(
    "select status from public.focus_sessions where id = $1",
    [revokedSessionId],
  );
  check("revoking a device cancels its open session", session.rows[0]?.status === "cancelled");
});

await expectError(
  "a revoked device cannot start a session",
  () => asUser(USER_A, () => db.query(
    `select public.rpc_start_focus_session(
       $1, 'client-session-revoked-2', 5, 'custom'::public.focus_mode, null, null
     )`,
    [deviceA2],
  )),
  "forbidden",
);

await expectError(
  "a revoked device cannot spend minutes",
  () => asUser(USER_A, () => db.query(
    "select public.rpc_consume_unlock_minutes($1, $2, 1, 'consume-key-revoked')",
    [grantId, deviceA2],
  )),
  "forbidden",
);

await expectError(
  "user B cannot revoke user A's device",
  () => asUser(USER_B, () => db.query("select public.rpc_revoke_device($1)", [deviceA2])),
  "forbidden",
);

// ---------------------------------------------------------------------------
// Cross-tenant constraints at the storage layer.
// ---------------------------------------------------------------------------
await asSuperuser(async () => {
  // The plan-composition guard requires the audited RPC flag; bypass it so the
  // composite foreign key itself is what rejects the cross-tenant row.
  await db.query("select set_config('focusgate.rpc', 'on', false)");
  try {
    await expectError(
      "a plan task cannot mix plans and tasks from different users",
      () => db.query(
        `insert into public.daily_plan_tasks (plan_id, task_id, user_id, kind)
         values ($1, $2, $3, 'must_do')`,
        [planId, bobTask, USER_A],
      ),
      "foreign key",
    );
  } finally {
    await db.query("select set_config('focusgate.rpc', '', false)");
  }
});

await expectError(
  "a focus session cannot reference another user's task",
  () => asSuperuser(() => db.query(
    `insert into public.focus_sessions
       (user_id, task_id, device_id, client_id, mode, planned_minutes, status, started_at)
     values ($1, $2, $3, 'cross-tenant-focus', 'custom', 5, 'running', now())`,
    [USER_A, bobTask, deviceA],
  )),
  "foreign key",
);

// A forged usage event cannot attach another user's grant.
let bobGrantId;
await asSuperuser(async () => {
  await db.query("select set_config('focusgate.rpc', 'on', false)");
  const plan = await db.query(
    `insert into public.daily_plans (user_id, plan_date, status, completed_at)
     values ($1, current_date - 3, 'completed', now()) returning id`,
    [USER_B],
  );
  const grant = await db.query(
    `insert into public.unlock_grants
       (user_id, daily_plan_id, granted_minutes, idempotency_key, expires_at)
     values ($1, $2, 10, 'bob-grant-0001', now() + interval '1 day') returning id`,
    [USER_B, plan.rows[0].id],
  );
  bobGrantId = grant.rows[0].id;
  await db.query("select set_config('focusgate.rpc', '', false)");
});

await expectError(
  "a usage event cannot reference another user's grant",
  () => asUser(USER_A, () => db.query(
    `insert into public.usage_events
       (user_id, device_id, grant_id, client_event_id, identifier, started_at)
     values ($1, $2, $3, 'forged-usage-0001', 'Discord', now())`,
    [USER_A, deviceA, bobGrantId],
  )),
  "forbidden",
);

// ---------------------------------------------------------------------------
// Structural checks.
// ---------------------------------------------------------------------------
const policyCount = await asSuperuser(async () => {
  const rows = await db.query(
    "select count(*)::int as n from pg_policies where schemaname = 'public'",
  );
  return rows.rows[0].n;
});
check("RLS policies are installed", policyCount >= 20, `policies=${policyCount}`);

const tablesWithoutRls = await asSuperuser(async () => {
  const rows = await db.query(
    `select c.relname
     from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity = false
     order by c.relname`,
  );
  return rows.rows.map((r) => r.relname);
});
check(
  "every public table has RLS enabled",
  tablesWithoutRls.length === 0,
  tablesWithoutRls.join(", "),
);

const openIndex = await asSuperuser(async () => {
  const rows = await db.query(
    "select 1 from pg_indexes where schemaname = 'public' and indexname = 'ux_focus_sessions_one_open'",
  );
  return rows.rows.length;
});
check("one open session per user is enforced by a unique index", openIndex === 1);

// ---------------------------------------------------------------------------
// Milestone A1: Focus Session Integrity & Overtime Crediting Regression Suite
// (Tests A1 - A12)
// ---------------------------------------------------------------------------
const USER_FOCUS = "55555555-5555-4555-8555-555555555555";
let focusDevice;
let overtimeTask;
let overtimePlan;
let overtimePlanTask;

await asSuperuser(async () => {
  await db.query(
    "insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)",
    [USER_FOCUS, "focus-a1@example.com", '{"display_name":"Focus Tester"}'],
  );
  // Set min_valid_focus_minutes = 5 so below-minimum vs at-minimum tests are crystal clear
  await db.query(
    "update public.user_settings set min_valid_focus_minutes = 5, extra_focus_block_minutes = 50, extra_focus_reward_minutes = 5 where user_id = $1",
    [USER_FOCUS],
  );
});

await asUser(USER_FOCUS, async () => {
  const dev = await db.query(
    "insert into public.devices (user_id, name, platform) values ($1, 'Focus Workstation', 'web') returning id",
    [USER_FOCUS],
  );
  focusDevice = dev.rows[0].id;

  const t = await db.query(
    `insert into public.tasks (user_id, title, kind, required_focus_minutes, estimated_minutes)
     values ($1, 'Deep architecture spec', 'must_do', 50, 50) returning id`,
    [USER_FOCUS],
  );
  overtimeTask = t.rows[0].id;

  const p = await db.query("select public.rpc_create_daily_plan(current_date) as res");
  overtimePlan = p.rows[0].res.planId;
  const pt = await db.query(
    "select public.rpc_add_plan_task($1, $2, 'must_do'::public.task_kind) as res",
    [overtimePlan, overtimeTask],
  );
  overtimePlanTask = pt.rows[0].res.planTaskId;
  await db.query("select public.rpc_confirm_plan($1)", [overtimePlan]);
  await db.query("select public.rpc_activate_plan($1)", [overtimePlan]);
});

async function runTimedSession(clientId, plannedMinutes, elapsedMinutes, linkToTask = false) {
  let sid;
  await asUser(USER_FOCUS, async () => {
    const started = await db.query(
      `select public.rpc_start_focus_session(
         $1, $2, $3, 'pomodoro_25_5'::public.focus_mode, $4, $5
       ) as res`,
      [
        focusDevice,
        clientId,
        plannedMinutes,
        linkToTask ? overtimeTask : null,
        linkToTask ? overtimePlan : null,
      ],
    );
    sid = started.rows[0].res.sessionId;
  });

  await asSuperuser(() =>
    db.query(
      `update public.focus_sessions
       set started_at = now() - ($2::text || ' minutes')::interval - interval '5 seconds'
       where id = $1`,
      [sid, elapsedMinutes],
    ),
  );

  let completionRes;
  await asUser(USER_FOCUS, async () => {
    const completed = await db.query(
      "select public.rpc_complete_focus_session($1) as res",
      [sid],
    );
    completionRes = completed.rows[0].res;
  });
  return { sessionId: sid, ...completionRes };
}

// A1. Session below minimum duration (3m < 5m min_valid): invalid, 0 credited.
const resA1 = await runTimedSession("a1-below-min-001", 25, 3, true);
check(
  "A1: session below minimum duration (3m < 5m) is invalid and credits 0m",
  resA1.isValid === false && resA1.actualMinutes === 3 && resA1.creditedMinutes === 0,
  JSON.stringify(resA1),
);

// A2. Session at exact minimum duration (5m == 5m min_valid): valid, 5m credited.
const resA2 = await runTimedSession("a2-exact-min-001", 25, 5, false);
check(
  "A2: session at exact minimum duration (5m) is valid and credits 5m",
  resA2.isValid === true && resA2.actualMinutes === 5 && resA2.creditedMinutes === 5,
  JSON.stringify(resA2),
);

// A3. Session at exact planned duration (25m / 25m): valid, 25m credited.
const resA3 = await runTimedSession("a3-exact-planned-001", 25, 25, false);
check(
  "A3: session at exact planned duration (25m) is valid and credits 25m",
  resA3.isValid === true && resA3.actualMinutes === 25 && resA3.creditedMinutes === 25,
  JSON.stringify(resA3),
);

// A4. Session over planned duration but under 2x (40m / 25m): valid, 40m credited.
const resA4 = await runTimedSession("a4-overtime-under-2x", 25, 40, false);
check(
  "A4: session over planned duration but under 2x (40m / 25m) is valid and credits 40m",
  resA4.isValid === true && resA4.actualMinutes === 40 && resA4.creditedMinutes === 40,
  JSON.stringify(resA4),
);

// A5. Session at exact 2x planned duration (50m / 25m): valid, 50m credited.
const resA5 = await runTimedSession("a5-exact-2x-001", 25, 50, false);
check(
  "A5: session at exact 2x planned duration (50m / 25m) is valid and credits 50m",
  resA5.isValid === true && resA5.actualMinutes === 50 && resA5.creditedMinutes === 50,
  JSON.stringify(resA5),
);

// A6 & A7. Session exceeding 2x planned duration (56m on a 25m Pomodoro, and 90m on a 25m Pomodoro):
// MUST NOT be invalidated; raw actual_minutes is preserved (56m / 90m) and credited_minutes is capped at 50m!
const resA7 = await runTimedSession("a7-overtime-56m-pomodoro", 25, 56, true);
check(
  "A6/A7: 56m actual on 25m planned session stays VALID, preserves actualMinutes=56, and caps creditedMinutes=50",
  resA7.isValid === true && resA7.actualMinutes === 56 && resA7.creditedMinutes === 50,
  JSON.stringify(resA7),
);

const resA6_90 = await runTimedSession("a6-overtime-90m-pomodoro", 25, 90, true);
check(
  "A6: 90m actual on 25m planned session stays VALID, preserves actualMinutes=90, and caps creditedMinutes=50",
  resA6_90.isValid === true && resA6_90.actualMinutes === 90 && resA6_90.creditedMinutes === 50,
  JSON.stringify(resA6_90),
);

// A8. Session without valid planned duration (<= 0 or > 600) is rejected by validation rules.
await expectError(
  "A8: starting a session with planned_minutes = 0 is rejected",
  () =>
    asUser(USER_FOCUS, () =>
      db.query(
        "select public.rpc_start_focus_session($1, 'a8-zero-planned', 0, 'custom'::public.focus_mode, null, null)",
        [focusDevice],
      ),
    ),
  "planned minutes",
);
await expectError(
  "A8: starting a session with planned_minutes = 601 is rejected",
  () =>
    asUser(USER_FOCUS, () =>
      db.query(
        "select public.rpc_start_focus_session($1, 'a8-over-planned', 601, 'custom'::public.focus_mode, null, null)",
        [focusDevice],
      ),
    ),
  "planned minutes",
);

// A9. Duplicate completion request is idempotent and does not add progress twice.
await asUser(USER_FOCUS, async () => {
  const replay1 = await db.query(
    "select public.rpc_complete_focus_session($1) as res",
    [resA7.sessionId],
  );
  const replay2 = await db.query(
    "select public.rpc_complete_focus_session($1) as res",
    [resA7.sessionId],
  );
  check(
    "A9: duplicate completion request returns idempotent=true with identical creditedMinutes=50",
    replay1.rows[0].res.idempotent === true &&
      replay2.rows[0].res.idempotent === true &&
      replay1.rows[0].res.creditedMinutes === 50,
    JSON.stringify(replay1.rows[0].res),
  );

  // Verify v_plan_progress sums credited_minutes (50 + 50 = 100), NOT actual_minutes (56 + 90 = 146)
  // and ignores the invalid 3m session (resA1).
  const prog = await db.query(
    "select must_do_focus_done, must_do_focus_required from public.v_plan_progress where plan_id = $1",
    [overtimePlan],
  );
  check(
    "A9/A10: plan progress sums credited_minutes (50 + 50 = 100), not raw actual_minutes (56 + 90 = 146)",
    prog.rows[0]?.must_do_focus_done === 100 && prog.rows[0]?.must_do_focus_required === 50,
    JSON.stringify(prog.rows[0]),
  );
});

// A10 & A12. Reward calculation uses verified credited focus minutes (100m done - 50m required = 50m extra -> +5m extraFocus reward, NOT 146m - 50m = 96m)
// and two submissions of the same evaluation do not create two ledger entries.
await asUser(USER_FOCUS, async () => {
  const taskComp = await db.query(
    "select public.rpc_complete_plan_task($1) as res",
    [overtimePlanTask],
  );
  check(
    "A10: rpc_complete_plan_task verifies credited_minutes (100m)",
    taskComp.rows[0].res.completed === true && taskComp.rows[0].res.focusMinutes === 100,
    JSON.stringify(taskComp.rows[0].res),
  );

  await db.query("select public.rpc_complete_plan($1)", [overtimePlan]);

  const eval1 = await db.query(
    "select public.rpc_evaluate_unlock($1, $2, 'a10-eval-key-0001') as res",
    [overtimePlan, focusDevice],
  );
  const eval2 = await db.query(
    "select public.rpc_evaluate_unlock($1, $2, 'a10-eval-key-0001') as res",
    [overtimePlan, focusDevice],
  );

  // 100m credited - 50m required = 50m extra focus = 1 block of 50m = +5m extraFocus (30 base + 5 extra = 35m).
  check(
    "A10: reward calculation uses credited_minutes (30 base + 5 extra = 35m)",
    eval1.rows[0].res.grantedMinutes === 35 &&
      eval1.rows[0].res.breakdown.extraFocus === 5,
    JSON.stringify(eval1.rows[0].res),
  );

  const ledgerCount = await db.query(
    "select count(*)::int as n from public.reward_ledger where user_id = $1",
    [USER_FOCUS],
  );
  check(
    "A12: duplicate reward submission does not create two ledger entries",
    eval2.rows[0].res.idempotent === true && ledgerCount.rows[0].n === 1,
    `ledgerCount=${ledgerCount.rows[0].n}`,
  );
});

// A11. Historical invalid sessions are NOT retroactively turned valid by migration backfill logic.
await asSuperuser(async () => {
  // Check the earlier short/invalid session from USER_A and USER_FOCUS
  const invalidRows = await db.query(
    `select count(*)::int as bad
     from public.focus_sessions
     where is_valid = false and credited_minutes <> 0`,
  );
  check(
    "A11: invalid sessions always have credited_minutes = 0 and historical invalid rows remain invalid",
    invalidRows.rows[0].bad === 0 && resA1.isValid === false,
    `badRows=${invalidRows.rows[0].bad}`,
  );
});

// ---------------------------------------------------------------------------
// Milestone A1.1: Minimum-Valid-Duration Snapshot & Credit-Cap Guard Suite
// (Tests B.1 - B.10 in PostgreSQL/PGlite)
// ---------------------------------------------------------------------------
const USER_A11 = "66666666-6666-4666-8666-666666666666";
let deviceA11;

await asSuperuser(async () => {
  await db.query(
    "insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)",
    [USER_A11, "focus-a1-1@example.com", '{"display_name":"Snapshot Tester"}'],
  );
});

await asUser(USER_A11, async () => {
  const dev = await db.query(
    "insert into public.devices (user_id, name, platform) values ($1, 'Snapshot PC', 'web') returning id",
    [USER_A11],
  );
  deviceA11 = dev.rows[0].id;
});

async function setMinValidSetting(userId, minValid) {
  await asSuperuser(() =>
    db.query("update public.user_settings set min_valid_focus_minutes = $2 where user_id = $1", [
      userId,
      minValid,
    ]),
  );
}

// 1. plannedMinutes = 25, minValidMinutes = 5 -> accepted (max credit 50 >= 5)
await setMinValidSetting(USER_A11, 5);
await asUser(USER_A11, async () => {
  const started = await db.query(
    "select public.rpc_start_focus_session($1, 'a11-case-1-25-5', 25, 'pomodoro_25_5'::public.focus_mode, null, null) as res",
    [deviceA11],
  );
  const res = started.rows[0].res;
  check(
    "A1.1-B1: plannedMinutes=25, minValidMinutes=5 is accepted and snapshots minValidMinutes=5",
    res.status === "running" && res.plannedMinutes === 25 && res.minValidMinutes === 5,
    JSON.stringify(res),
  );
  await db.query("select public.rpc_cancel_focus_session($1)", [res.sessionId]);
});

// 2. plannedMinutes = 25, minValidMinutes = 50 -> accepted (max credit 50 >= 50)
await setMinValidSetting(USER_A11, 50);
await asUser(USER_A11, async () => {
  const started = await db.query(
    "select public.rpc_start_focus_session($1, 'a11-case-2-25-50', 25, 'pomodoro_25_5'::public.focus_mode, null, null) as res",
    [deviceA11],
  );
  const res = started.rows[0].res;
  check(
    "A1.1-B2: plannedMinutes=25, minValidMinutes=50 is accepted (boundary 2*25 == 50) and snapshots minValidMinutes=50",
    res.status === "running" && res.plannedMinutes === 25 && res.minValidMinutes === 50,
    JSON.stringify(res),
  );
  await db.query("select public.rpc_cancel_focus_session($1)", [res.sessionId]);
});

// 3. plannedMinutes = 25, minValidMinutes = 51 -> rejected (max credit 50 < 51)
await setMinValidSetting(USER_A11, 51);
await expectError(
  "A1.1-B3: plannedMinutes=25, minValidMinutes=51 is rejected with invalid_input",
  () =>
    asUser(USER_A11, () =>
      db.query(
        "select public.rpc_start_focus_session($1, 'a11-case-3-25-51', 25, 'pomodoro_25_5'::public.focus_mode, null, null)",
        [deviceA11],
      ),
    ),
  "invalid_input",
);

// 4. plannedMinutes = 30, minValidMinutes = 60 -> accepted (max credit 60 >= 60)
await setMinValidSetting(USER_A11, 60);
await asUser(USER_A11, async () => {
  const started = await db.query(
    "select public.rpc_start_focus_session($1, 'a11-case-4-30-60', 30, 'custom'::public.focus_mode, null, null) as res",
    [deviceA11],
  );
  const res = started.rows[0].res;
  check(
    "A1.1-B4: plannedMinutes=30, minValidMinutes=60 is accepted and snapshots minValidMinutes=60",
    res.status === "running" && res.plannedMinutes === 30 && res.minValidMinutes === 60,
    JSON.stringify(res),
  );
  await db.query("select public.rpc_cancel_focus_session($1)", [res.sessionId]);
});

// 5. plannedMinutes = 50, minValidMinutes = 120 -> rejected (max credit 100 < 120)
await setMinValidSetting(USER_A11, 120);
await expectError(
  "A1.1-B5: plannedMinutes=50, minValidMinutes=120 is rejected with invalid_input",
  () =>
    asUser(USER_A11, () =>
      db.query(
        "select public.rpc_start_focus_session($1, 'a11-case-5-50-120', 50, 'pomodoro_50_10'::public.focus_mode, null, null)",
        [deviceA11],
      ),
    ),
  "invalid_input",
);

// 6. Active session retains its original minimum threshold after user_settings.min_valid_focus_minutes changes!
await setMinValidSetting(USER_A11, 15);
let snapSessionId;
await asUser(USER_A11, async () => {
  const started = await db.query(
    "select public.rpc_start_focus_session($1, 'a11-case-6-snapshot', 25, 'pomodoro_25_5'::public.focus_mode, null, null) as res",
    [deviceA11],
  );
  snapSessionId = started.rows[0].res.sessionId;
});

// While session is running, user settings change to 60 minutes!
await setMinValidSetting(USER_A11, 60);

// Move session clock to 20 minutes (which satisfies the snapshotted 15m threshold, even though current setting is 60m)
await asSuperuser(() =>
  db.query(
    "update public.focus_sessions set started_at = now() - interval '20 minutes 10 seconds' where id = $1",
    [snapSessionId],
  ),
);

await asUser(USER_A11, async () => {
  const completed = await db.query(
    "select public.rpc_complete_focus_session($1) as res",
    [snapSessionId],
  );
  const res = completed.rows[0].res;
  check(
    "A1.1-B6: active session validates against its snapshotted minValidMinutes=15 (not the mid-session 60m setting change)",
    res.isValid === true &&
      res.minValidMinutes === 15 &&
      res.actualMinutes === 20 &&
      res.creditedMinutes === 20,
    JSON.stringify(res),
  );
});

// 7. A session below its stored minimum receives 0 credit even if user_settings is lowered mid-session.
await setMinValidSetting(USER_A11, 20);
let belowSnapSessionId;
await asUser(USER_A11, async () => {
  const started = await db.query(
    "select public.rpc_start_focus_session($1, 'a11-case-7-below-snap', 25, 'pomodoro_25_5'::public.focus_mode, null, null) as res",
    [deviceA11],
  );
  belowSnapSessionId = started.rows[0].res.sessionId;
});

// Lower user setting to 5m mid-session; session must STILL require its snapshotted 20m!
await setMinValidSetting(USER_A11, 5);
await asSuperuser(() =>
  db.query(
    "update public.focus_sessions set started_at = now() - interval '12 minutes 10 seconds' where id = $1",
    [belowSnapSessionId],
  ),
);

await asUser(USER_A11, async () => {
  const completed = await db.query(
    "select public.rpc_complete_focus_session($1) as res",
    [belowSnapSessionId],
  );
  const res = completed.rows[0].res;
  check(
    "A1.1-B7: session at 12m below its snapshotted 20m threshold is invalid and receives 0 credit despite setting lowered to 5m",
    res.isValid === false &&
      res.minValidMinutes === 20 &&
      res.actualMinutes === 12 &&
      res.creditedMinutes === 0,
    JSON.stringify(res),
  );
});

// 10. Legacy session with impossible min_valid_minutes > planned_minutes * 2 cannot be marked valid on completion.
let legacyImpossibleId;
await asSuperuser(async () => {
  const inserted = await db.query(
    `insert into public.focus_sessions
       (user_id, device_id, client_id, mode, planned_minutes, min_valid_minutes, status, started_at)
     values ($1, $2, 'a11-case-10-legacy-impossible', 'custom', 25, 60, 'running', now() - interval '65 minutes')
     returning id`,
    [USER_A11, deviceA11],
  );
  legacyImpossibleId = inserted.rows[0].id;
});

await asUser(USER_A11, async () => {
  const completed = await db.query(
    "select public.rpc_complete_focus_session($1) as res",
    [legacyImpossibleId],
  );
  const res = completed.rows[0].res;
  check(
    "A1.1-B10: legacy session with min_valid_minutes (60) > 2*planned_minutes (50) is safely marked invalid with 0 credit",
    res.isValid === false && res.creditedMinutes === 0 && res.actualMinutes === 65,
    JSON.stringify(res),
  );
});

// ---------------------------------------------------------------------------
// Milestone A1.1.1: Legacy Snapshot Preservation & INSERT Default Hardening
// ---------------------------------------------------------------------------
// 1. Direct INSERT omitting `min_valid_minutes` MUST snapshot `user_settings.min_valid_focus_minutes`
//    instead of silently defaulting to 1!
await setMinValidSetting(USER_A11, 35);
let omittedInsertId;
await asSuperuser(async () => {
  const inserted = await db.query(
    `insert into public.focus_sessions
       (user_id, device_id, client_id, mode, planned_minutes, status, started_at)
     values ($1, $2, 'a111-insert-omitted-min-valid', 'custom', 30, 'running', now())
     returning id, min_valid_minutes`,
    [USER_A11, deviceA11],
  );
  omittedInsertId = inserted.rows[0].id;
  check(
    "A1.1.1-4: INSERT omitting min_valid_minutes snapshots user_settings.min_valid_focus_minutes (35), not 1",
    inserted.rows[0].min_valid_minutes === 35,
    JSON.stringify(inserted.rows[0]),
  );
});

// 2. UPDATE cannot alter an existing session's snapshotted min_valid_minutes (immutability rule)
await asSuperuser(async () => {
  const updated = await db.query(
    `update public.focus_sessions
     set min_valid_minutes = 1
     where id = $1
     returning min_valid_minutes`,
    [omittedInsertId],
  );
  check(
    "A1.1.1-6: UPDATE cannot mutate an existing session's snapshotted min_valid_minutes (stays 35)",
    updated.rows[0].min_valid_minutes === 35,
    JSON.stringify(updated.rows[0]),
  );
});
await asUser(USER_A11, () =>
  db.query("select public.rpc_cancel_focus_session($1)", [omittedInsertId]),
);

// 3. INSERT with explicit valid threshold (e.g. 45) preserves the explicit threshold
let explicitInsertId;
await asSuperuser(async () => {
  const inserted = await db.query(
    `insert into public.focus_sessions
       (user_id, device_id, client_id, mode, planned_minutes, min_valid_minutes, status, started_at)
     values ($1, $2, 'a111-insert-explicit-min-valid', 'custom', 30, 45, 'running', now())
     returning id, min_valid_minutes`,
    [USER_A11, deviceA11],
  );
  explicitInsertId = inserted.rows[0].id;
  check(
    "A1.1.1-5: INSERT with explicit valid min_valid_minutes (45) preserves the supplied threshold",
    inserted.rows[0].min_valid_minutes === 45,
    JSON.stringify(inserted.rows[0]),
  );
});
await asUser(USER_A11, () =>
  db.query("select public.rpc_cancel_focus_session($1)", [explicitInsertId]),
);

// 4. Verify column_default on public.focus_sessions.min_valid_minutes is NULL and is_nullable is NO
await asSuperuser(async () => {
  const colMeta = await db.query(
    `select column_default, is_nullable
     from information_schema.columns
     where table_schema = 'public'
       and table_name = 'focus_sessions'
       and column_name = 'min_valid_minutes'`,
  );
  check(
    "A1.1.1-schema: focus_sessions.min_valid_minutes has NO default (NULL) and is NOT NULL",
    colMeta.rows[0]?.column_default === null && colMeta.rows[0]?.is_nullable === "NO",
    JSON.stringify(colMeta.rows[0]),
  );
});

// ---------------------------------------------------------------------------
// Milestone A1.1.2: Snapshot Backfill Safety (Cases A, B, C, D, E, F)
// ---------------------------------------------------------------------------
const migration0007Sql = readFileSync(
  path.join(ROOT, "supabase/migrations/20260101000007_focus_snapshot_backfill_safety.sql"),
  "utf8",
);

// Case A: Legitimate snapshot (min_valid_minutes = 1) must NOT change when user updates
// settings to 60 after session started (`user_settings.updated_at > focus_sessions.started_at`).
await setMinValidSetting(USER_A11, 1);
let caseASessionId;
await asUser(USER_A11, async () => {
  const started = await db.query(
    "select public.rpc_start_focus_session($1, 'a112-case-a-legit-1', 25, 'pomodoro_25_5'::public.focus_mode, null, null) as res",
    [deviceA11],
  );
  caseASessionId = started.rows[0].res.sessionId;
  check(
    "A1.1.2-CaseA: RPC snapshots min_valid_minutes = 1 when setting is 1",
    started.rows[0].res.minValidMinutes === 1,
    JSON.stringify(started.rows[0].res),
  );
});

// User changes setting to 60 after the session started
await asSuperuser(async () => {
  await db.query(
    `update public.focus_sessions
     set started_at = now() - interval '10 minutes'
     where id = $1`,
    [caseASessionId],
  );
  await db.query(
    `update public.user_settings
     set min_valid_focus_minutes = 60, updated_at = now()
     where user_id = $1`,
    [USER_A11],
  );
  await db.exec(migration0007Sql);
  const afterA = await db.query(
    "select min_valid_minutes from public.focus_sessions where id = $1",
    [caseASessionId],
  );
  check(
    "A1.1.2-CaseA: running migration 0007 preserves legitimate snapshot min_valid_minutes = 1 (not overwritten to 60)",
    afterA.rows[0]?.min_valid_minutes === 1,
    JSON.stringify(afterA.rows[0]),
  );
});
await asUser(USER_A11, () =>
  db.query("select public.rpc_cancel_focus_session($1)", [caseASessionId]),
);

async function setUserSettingsHistory(userId, minValid, updatedAtExpr) {
  return asSuperuser(async () => {
    await db.exec("alter table public.user_settings disable trigger trg_user_settings_touch");
    try {
      await db.query(
        `update public.user_settings
         set min_valid_focus_minutes = $2,
             updated_at = ${updatedAtExpr}
         where user_id = $1`,
        [userId, minValid],
      );
      const verify = await db.query(
        `select min_valid_focus_minutes, updated_at,
                updated_at <= now() - interval '1 minute' as is_historical
         from public.user_settings
         where user_id = $1`,
        [userId],
      );
      return verify.rows[0];
    } finally {
      await db.exec("alter table public.user_settings enable trigger trg_user_settings_touch");
    }
  });
}

// Case B: Legacy session (planned=25, stored=50, current=60) with settings.updated_at <= started_at
// CAN be safely repaired to 60.
let caseBSessionId;
await asSuperuser(async () => {
  const histSettings = await setUserSettingsHistory(
    USER_A11,
    60,
    "now() - interval '2 hours'",
  );
  check(
    "A1.1.2-CaseB fixture: user_settings.updated_at preserved in the past (2h ago)",
    histSettings.min_valid_focus_minutes === 60 && histSettings.is_historical === true,
    JSON.stringify(histSettings),
  );
  const inserted = await db.query(
    `insert into public.focus_sessions
       (user_id, device_id, client_id, mode, planned_minutes, min_valid_minutes, status, started_at)
     values ($1, $2, 'a112-case-b-safe-repair', 'pomodoro_25_5', 25, 50, 'running', now() - interval '30 minutes')
     returning id, (select updated_at <= started_at from public.user_settings where user_id = $1) as settings_before_start`,
    [USER_A11, deviceA11],
  );
  caseBSessionId = inserted.rows[0].id;
  check(
    "A1.1.2-CaseB fixture: verified settings.updated_at <= started_at before migration",
    inserted.rows[0].settings_before_start === true,
    JSON.stringify(inserted.rows[0]),
  );
  await db.exec(migration0007Sql);
  const afterB = await db.query(
    "select min_valid_minutes from public.focus_sessions where id = $1",
    [caseBSessionId],
  );
  check(
    "A1.1.2-CaseB: legacy clamped snapshot (50) is safely repaired to 60 when settings.updated_at <= started_at",
    afterB.rows[0]?.min_valid_minutes === 60,
    JSON.stringify(afterB.rows[0]),
  );
});
await asUser(USER_A11, () =>
  db.query("select public.rpc_cancel_focus_session($1)", [caseBSessionId]),
);

// Case C: Legacy/ambiguous session (planned=25, stored=50, current=60) with settings.updated_at > started_at
// MUST NOT be overwritten (remains 50).
let caseCSessionId;
await asSuperuser(async () => {
  await db.query(
    `update public.user_settings
     set min_valid_focus_minutes = 60
     where user_id = $1`,
    [USER_A11],
  );
  const inserted = await db.query(
    `insert into public.focus_sessions
       (user_id, device_id, client_id, mode, planned_minutes, min_valid_minutes, status, started_at)
     values ($1, $2, 'a112-case-c-ambiguous', 'pomodoro_25_5', 25, 50, 'running', now() - interval '30 minutes')
     returning id, (select updated_at > started_at from public.user_settings where user_id = $1) as settings_after_start`,
    [USER_A11, deviceA11],
  );
  caseCSessionId = inserted.rows[0].id;
  check(
    "A1.1.2-CaseC fixture: verified settings.updated_at > started_at before migration",
    inserted.rows[0].settings_after_start === true,
    JSON.stringify(inserted.rows[0]),
  );
  await db.exec(migration0007Sql);
  const afterC = await db.query(
    "select min_valid_minutes from public.focus_sessions where id = $1",
    [caseCSessionId],
  );
  check(
    "A1.1.2-CaseC: ambiguous snapshot (50) is preserved untouched when settings.updated_at > started_at",
    afterC.rows[0]?.min_valid_minutes === 50,
    JSON.stringify(afterC.rows[0]),
  );
});
await asUser(USER_A11, () =>
  db.query("select public.rpc_cancel_focus_session($1)", [caseCSessionId]),
);

// Case D: Higher threshold boundary (planned=50, stored=100, current=120, updated_at <= started_at)
// Safely repairs to 120 without clamping to 100.
let caseDSessionId;
await asSuperuser(async () => {
  const histSettingsD = await setUserSettingsHistory(
    USER_A11,
    120,
    "now() - interval '3 hours'",
  );
  check(
    "A1.1.2-CaseD fixture: user_settings.updated_at preserved in the past (3h ago)",
    histSettingsD.min_valid_focus_minutes === 120 && histSettingsD.is_historical === true,
    JSON.stringify(histSettingsD),
  );
  const inserted = await db.query(
    `insert into public.focus_sessions
       (user_id, device_id, client_id, mode, planned_minutes, min_valid_minutes, status, started_at)
     values ($1, $2, 'a112-case-d-50-120', 'pomodoro_50_10', 50, 100, 'running', now() - interval '20 minutes')
     returning id, (select updated_at <= started_at from public.user_settings where user_id = $1) as settings_before_start`,
    [USER_A11, deviceA11],
  );
  caseDSessionId = inserted.rows[0].id;
  check(
    "A1.1.2-CaseD fixture: verified settings.updated_at <= started_at before migration",
    inserted.rows[0].settings_before_start === true,
    JSON.stringify(inserted.rows[0]),
  );
  await db.exec(migration0007Sql);
  const afterD = await db.query(
    "select min_valid_minutes from public.focus_sessions where id = $1",
    [caseDSessionId],
  );
  check(
    "A1.1.2-CaseD: planned=50, current=120 safely repairs 100 -> 120 (not clamped to 100)",
    afterD.rows[0]?.min_valid_minutes === 120,
    JSON.stringify(afterD.rows[0]),
  );
});
await asUser(USER_A11, () =>
  db.query("select public.rpc_cancel_focus_session($1)", [caseDSessionId]),
);

// ---------------------------------------------------------------------------
// UX-008: Pause / Resume excludes paused duration from verified focus time
// ---------------------------------------------------------------------------
await db.query("update public.user_settings set min_valid_focus_minutes = 5 where user_id = $1", [
  USER_A11,
]);
let ux008SessionId;
await asUser(USER_A11, async () => {
  const started = await db.query(
    "select public.rpc_start_focus_session($1, 'ux008-pause-resume-01', 25, 'pomodoro_25_5', null, null) as res",
    [deviceA11],
  );
  ux008SessionId = started.rows[0].res.sessionId;
  const paused = await db.query("select public.rpc_pause_focus_session($1) as res", [ux008SessionId]);
  check(
    "UX-008: rpc_pause_focus_session transitions running -> paused and increments interruption_count",
    paused.rows[0].res.status === "paused" && paused.rows[0].res.interruptionCount === 1,
    JSON.stringify(paused.rows[0].res),
  );
  const pausedReplay = await db.query("select public.rpc_pause_focus_session($1) as res", [
    ux008SessionId,
  ]);
  check(
    "UX-008: rpc_pause_focus_session is idempotent while already paused",
    pausedReplay.rows[0].res.idempotent === true && pausedReplay.rows[0].res.interruptionCount === 1,
    JSON.stringify(pausedReplay.rows[0].res),
  );
  const resumed = await db.query("select public.rpc_resume_focus_session($1) as res", [
    ux008SessionId,
  ]);
  check(
    "UX-008: rpc_resume_focus_session transitions paused -> running",
    resumed.rows[0].res.status === "running",
    JSON.stringify(resumed.rows[0].res),
  );
});
// Simulate a 30m wall-clock session with 20m (1200s) paused -> 10m active focus
await db.query(
  "update public.focus_sessions set started_at = now() - interval '30 minutes', paused_seconds = 1200 where id = $1",
  [ux008SessionId],
);
await asUser(USER_A11, async () => {
  const completed = await db.query("select public.rpc_complete_focus_session($1) as res", [
    ux008SessionId,
  ]);
  check(
    "UX-008: rpc_complete_focus_session excludes paused_seconds (30m wall - 20m paused = 10m credited)",
    completed.rows[0].res.isValid === true &&
      completed.rows[0].res.actualMinutes === 10 &&
      completed.rows[0].res.creditedMinutes === 10,
    JSON.stringify(completed.rows[0].res),
  );
});

// ---------------------------------------------------------------------------
// Phase 2 – LIFE RANK: seasons, XP awards, cap, idempotency and RLS
// ---------------------------------------------------------------------------
const USER_RANK = "77777777-7777-4777-8777-777777777777";
const USER_RANK_DST = "88888888-8888-4888-8888-888888888888";
const USER_RANK_CAP = "99999999-9999-4999-8999-999999999999";
const USER_RANK_OTHER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

await asSuperuser(async () => {
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data) values
       ($1, 'rank@example.com', '{"display_name":"Rank Tester"}'::jsonb),
       ($2, 'rank-dst@example.com', '{"display_name":"Rank DST"}'::jsonb),
       ($3, 'rank-cap@example.com', '{"display_name":"Rank Cap"}'::jsonb),
       ($4, 'rank-other@example.com', '{"display_name":"Rank Other"}'::jsonb)`,
    [USER_RANK, USER_RANK_DST, USER_RANK_CAP, USER_RANK_OTHER],
  );
  await db.query("update public.profiles set timezone = 'Asia/Ho_Chi_Minh' where id = $1", [USER_RANK]);
  await db.query("update public.profiles set timezone = 'America/New_York' where id = $1", [USER_RANK_DST]);
  await db.query("update public.profiles set timezone = 'UTC' where id = $1", [USER_RANK_CAP]);
});

async function asRankWriter(fn) {
  await db.exec("reset role");
  await db.query("select set_config('focusgate.rank', 'on', false)");
  try {
    return await fn();
  } finally {
    await db.query("select set_config('focusgate.rank', '', false)");
    await db.exec("reset role");
  }
}

async function rankSeason(userId) {
  return asUser(userId, async () => {
    const res = await db.query("select public.rpc_ensure_current_rank_season() as res");
    return res.rows[0].res;
  });
}

async function rankLedger(userId) {
  return asUser(userId, async () => {
    const res = await db.query(
      `select domain, xp, source, source_id, season_id, earned_on
       from public.rank_xp_ledger order by created_at asc`,
    );
    return res.rows;
  });
}

// --- Season initialisation, reuse and timezone boundaries ------------------
const rankSeason1 = await rankSeason(USER_RANK);
check(
  "rank: first season is created active with a 30-day length",
  rankSeason1.status === "active" && rankSeason1.seasonNumber === 1 && rankSeason1.lengthDays === 30,
  JSON.stringify(rankSeason1),
);

const rankSeason1Again = await rankSeason(USER_RANK);
check(
  "rank: an active season is reused instead of duplicated",
  rankSeason1Again.seasonId === rankSeason1.seasonId,
  JSON.stringify(rankSeason1Again),
);

const oneActiveSeason = await asSuperuser(async () => {
  const res = await db.query(
    "select count(*)::int as n from public.rank_seasons where user_id = $1 and status = 'active'",
    [USER_RANK],
  );
  return res.rows[0].n;
});
check("rank: exactly one active season per user", oneActiveSeason === 1, `active=${oneActiveSeason}`);

const rankBoundary = await asSuperuser(async () => {
  const res = await db.query(
    `select (starts_at at time zone 'Asia/Ho_Chi_Minh')::time::text as local_start,
            (ends_at at time zone 'Asia/Ho_Chi_Minh')::time::text as local_end,
            ((ends_at at time zone 'Asia/Ho_Chi_Minh')::date
              - (starts_at at time zone 'Asia/Ho_Chi_Minh')::date) as local_days
     from public.rank_seasons where id = $1`,
    [rankSeason1.seasonId],
  );
  return res.rows[0];
});
check(
  "rank: season starts and ends at local midnight and spans 30 calendar days",
  rankBoundary?.local_start === "00:00:00" &&
    rankBoundary?.local_end === "00:00:00" &&
    rankBoundary?.local_days === 30,
  JSON.stringify(rankBoundary),
);

const dstSeason = await rankSeason(USER_RANK_DST);
const dstBoundary = await asSuperuser(async () => {
  const res = await db.query(
    `select (starts_at at time zone 'America/New_York')::time::text as local_start,
            ((ends_at at time zone 'America/New_York')::date
              - (starts_at at time zone 'America/New_York')::date) as local_days
     from public.rank_seasons where id = $1`,
    [dstSeason.seasonId],
  );
  return res.rows[0];
});
check(
  "rank: a DST timezone still yields 30 local calendar days starting at local midnight",
  dstBoundary?.local_start === "00:00:00" && dstBoundary?.local_days === 30,
  JSON.stringify(dstBoundary),
);

// --- Task XP per kind, category mapping and explicit domain override -------
let rankDevice;
let rankPlan;
const rankPlanTasks = {};

await asUser(USER_RANK, async () => {
  const dev = await db.query(
    "insert into public.devices (user_id, name, platform) values ($1, 'Rank PC', 'windows') returning id",
    [USER_RANK],
  );
  rankDevice = dev.rows[0].id;

  const created = await db.query("select public.rpc_create_daily_plan(current_date) as res");
  rankPlan = created.rows[0].res.planId;

  const specs = [
    ["studyTask", "Study chapter", "study", "must_do", null, 15, "knowledge"],
    ["workTask", "Ship the report", "work", "should_do", null, 10, "career"],
    ["bonusTask", "Budget review", "finance", "bonus", null, 5, "personal"],
    ["englishTask", "English drill", "study", "should_do", "english", 10, "english"],
  ];

  for (const [key, title, category, kind, domain, expectedXp, expectedDomain] of specs) {
    const task = await db.query(
      `insert into public.tasks
         (user_id, title, category, kind, required_focus_minutes, estimated_minutes, rank_domain)
       values ($1, $2, $3::public.task_category, $4::public.task_kind, 0, 5, $5)
       returning id`,
      [USER_RANK, title, category, kind, domain],
    );
    const planTask = await db.query(
      "select public.rpc_add_plan_task($1, $2, $3::public.task_kind) as res",
      [rankPlan, task.rows[0].id, kind],
    );
    rankPlanTasks[key] = {
      planTaskId: planTask.rows[0].res.planTaskId,
      taskId: task.rows[0].id,
      expectedXp,
      expectedDomain,
    };
  }

  await db.query("select public.rpc_confirm_plan($1)", [rankPlan]);
  await db.query("select public.rpc_activate_plan($1)", [rankPlan]);
});

for (const key of Object.keys(rankPlanTasks)) {
  await asUser(USER_RANK, async () => {
    await db.query("select public.rpc_complete_plan_task_direct($1)", [rankPlanTasks[key].planTaskId]);
  });
}

// Phase 6 adds achievement XP to the same ledger; these task checks look at the
// verified task rows only.
const taskLedger = (await rankLedger(USER_RANK)).filter((row) => row.source !== "achievement");
const ledgerByPlanTask = new Map(taskLedger.map((row) => [row.source_id, row]));
const taskKindsOk = Object.keys(rankPlanTasks).every((key) => {
  const expected = rankPlanTasks[key];
  const row = ledgerByPlanTask.get(expected.planTaskId);
  return row && row.xp === expected.expectedXp && row.domain === expected.expectedDomain;
});
check(
  "rank: completion awards 15/10/5 XP for must-do/should-do/bonus",
  taskKindsOk && taskLedger.length === 4,
  JSON.stringify(taskLedger),
);
check(
  "rank: category mapping resolves study→knowledge, work→career and finance→personal",
  ledgerByPlanTask.get(rankPlanTasks.studyTask.planTaskId)?.domain === "knowledge" &&
    ledgerByPlanTask.get(rankPlanTasks.workTask.planTaskId)?.domain === "career" &&
    ledgerByPlanTask.get(rankPlanTasks.bonusTask.planTaskId)?.domain === "personal",
  JSON.stringify(taskLedger),
);
check(
  "rank: an explicit task rank_domain overrides the category mapping (english)",
  ledgerByPlanTask.get(rankPlanTasks.englishTask.planTaskId)?.domain === "english",
  JSON.stringify(ledgerByPlanTask.get(rankPlanTasks.englishTask.planTaskId) ?? {}),
);

await asUser(USER_RANK, async () => {
  await db.query("select public.rpc_complete_plan_task_direct($1)", [rankPlanTasks.studyTask.planTaskId]);
});
const afterTaskReplay = (await rankLedger(USER_RANK)).filter(
  (row) => row.source !== "achievement",
);
check(
  "rank: replaying a completed task does not award XP twice",
  afterTaskReplay.length === 4,
  `rows=${afterTaskReplay.length}`,
);

// --- Focus XP from credited minutes ---------------------------------------
let rankFocusTaskId;
let rankFocusSessionId;

await asUser(USER_RANK, async () => {
  const task = await db.query(
    `insert into public.tasks
       (user_id, title, category, kind, required_focus_minutes, estimated_minutes)
     values ($1, 'Health walk', 'health', 'must_do', 0, 30) returning id`,
    [USER_RANK],
  );
  rankFocusTaskId = task.rows[0].id;
  await db.query(
    "select public.rpc_add_plan_task($1, $2, 'must_do'::public.task_kind)",
    [rankPlan, rankFocusTaskId],
  );
});

await asUser(USER_RANK, async () => {
  const started = await db.query(
    `select public.rpc_start_focus_session(
       $1, 'rank-focus-0001', 25, 'custom'::public.focus_mode, $2, $3
     ) as res`,
    [rankDevice, rankFocusTaskId, rankPlan],
  );
  rankFocusSessionId = started.rows[0].res.sessionId;
});
await asSuperuser(() =>
  db.query(
    "update public.focus_sessions set started_at = now() - interval '51 minutes' where id = $1",
    [rankFocusSessionId],
  ),
);
await asUser(USER_RANK, async () => {
  const completed = await db.query(
    "select public.rpc_complete_focus_session($1) as res",
    [rankFocusSessionId],
  );
  check(
    "rank: a 51-minute session on a 25-minute plan credits 50 minutes",
    completed.rows[0].res.creditedMinutes === 50 && completed.rows[0].res.isValid === true,
    JSON.stringify(completed.rows[0].res),
  );
});

const focusLedger = await rankLedger(USER_RANK);
const focusLedgerRow = focusLedger.find((row) => row.source === "focus_session");
check(
  "rank: 50 credited minutes award floor(50/25)*5 = 10 XP in the linked task's domain",
  focusLedgerRow?.xp === 10 &&
    focusLedgerRow?.domain === "health" &&
    focusLedgerRow?.source_id === rankFocusSessionId,
  JSON.stringify(focusLedgerRow ?? {}),
);

// Invalid and cancelled sessions never award XP.
await asUser(USER_RANK, async () => {
  const short = await db.query(
    `select public.rpc_start_focus_session(
       $1, 'rank-focus-short', 5, 'custom'::public.focus_mode, $2, $3
     ) as res`,
    [rankDevice, rankFocusTaskId, rankPlan],
  );
  await db.query("select public.rpc_complete_focus_session($1)", [short.rows[0].res.sessionId]);

  const cancelled = await db.query(
    `select public.rpc_start_focus_session(
       $1, 'rank-focus-cancel', 5, 'custom'::public.focus_mode, $2, $3
     ) as res`,
    [rankDevice, rankFocusTaskId, rankPlan],
  );
  await db.query("select public.rpc_cancel_focus_session($1)", [cancelled.rows[0].res.sessionId]);
});

const afterInvalidSessions = await rankLedger(USER_RANK);
check(
  "rank: invalid and cancelled focus sessions award no XP",
  afterInvalidSessions.filter((row) => row.source === "focus_session").length === 1,
  `focusRows=${afterInvalidSessions.filter((row) => row.source === "focus_session").length}`,
);

// A focus session without a linked task is not rewarded in Phase 2.
let unlinkedSessionId;
await asUser(USER_RANK, async () => {
  const started = await db.query(
    `select public.rpc_start_focus_session(
       $1, 'rank-focus-unlinked', 25, 'custom'::public.focus_mode, null, null
     ) as res`,
    [rankDevice],
  );
  unlinkedSessionId = started.rows[0].res.sessionId;
});
await asSuperuser(() =>
  db.query(
    "update public.focus_sessions set started_at = now() - interval '30 minutes' where id = $1",
    [unlinkedSessionId],
  ),
);
await asUser(USER_RANK, async () => {
  await db.query("select public.rpc_complete_focus_session($1)", [unlinkedSessionId]);
});
const afterUnlinked = await rankLedger(USER_RANK);
const unlinkedFocusRow = afterUnlinked.find(
  (row) => row.source === "focus_session" && row.source_id === unlinkedSessionId,
);
check(
  "rank: a valid focus session without a linked task awards XP in the personal domain",
  afterUnlinked.filter((row) => row.source === "focus_session").length === 2 &&
    unlinkedFocusRow?.domain === "personal" &&
    unlinkedFocusRow?.xp > 0,
  JSON.stringify(unlinkedFocusRow ?? {}),
);

// --- Season XP vs lifetime XP --------------------------------------------
const seasonTotals = await asUser(USER_RANK, async () => {
  const res = await db.query(
    `select coalesce(sum(xp) filter (where season_id = $1), 0)::integer as season_xp,
            coalesce(sum(xp), 0)::integer as lifetime_xp
     from public.rank_xp_ledger
     where user_id = $2 and source <> 'achievement'`,
    [rankSeason1.seasonId, USER_RANK],
  );
  return res.rows[0];
});
// The daily quest batch is rotated deterministically per (user, period key), so
// its XP reward changes with the calendar date. The invariant under test is that
// this account's season and lifetime sums agree before any rollover; the task and
// focus events contribute a known 50 XP on their own and are checked separately.
check(
  "rank: season XP and lifetime XP are the same filtered/full SUM before a rollover",
  seasonTotals.season_xp === seasonTotals.lifetime_xp &&
    seasonTotals.lifetime_xp >= 50,
  `${JSON.stringify(seasonTotals)} (task/focus XP alone is 50)`,
);

// --- Rollover: close the expired season, open the next with no gap --------
await asRankWriter(() =>
  db.query(
    `update public.rank_seasons
     set starts_at = now() - interval '31 days', ends_at = now() - interval '1 day'
     where id = $1`,
    [rankSeason1.seasonId],
  ),
);

const rankSeason2 = await rankSeason(USER_RANK);
const closedSeason = await asSuperuser(async () => {
  const res = await db.query(
    "select status, completed_at, ends_at from public.rank_seasons where id = $1",
    [rankSeason1.seasonId],
  );
  return res.rows[0];
});
check(
  "rank: an expired season is closed as completed",
  closedSeason?.status === "completed" && closedSeason?.completed_at !== null,
  JSON.stringify(closedSeason),
);
check(
  "rank: the next season starts exactly at the previous ends_at (no XP gap)",
  rankSeason2.seasonNumber === 2 &&
    new Date(rankSeason2.startsAt).getTime() === new Date(closedSeason?.ends_at).getTime(),
  `${rankSeason2.startsAt} vs ${closedSeason?.ends_at}`,
);

const afterRollover = await asUser(USER_RANK, async () => {
  const res = await db.query(
    `select coalesce(sum(xp) filter (where season_id = $1), 0)::integer as season_xp,
            coalesce(sum(xp), 0)::integer as lifetime_xp
     from public.rank_xp_ledger
     where user_id = $2 and source <> 'achievement'`,
    [rankSeason2.seasonId, USER_RANK],
  );
  return res.rows[0];
});
check(
  "rank: a new season resets season XP to 0 while lifetime XP is preserved",
  afterRollover.season_xp === 0 &&
    afterRollover.lifetime_xp === seasonTotals.lifetime_xp &&
    afterRollover.lifetime_xp > 0,
  `${JSON.stringify(afterRollover)} vs before=${JSON.stringify(seasonTotals)}`,
);

const postRolloverAward = await asUser(USER_RANK, async () => {
  const task = await db.query(
    `insert into public.tasks
       (user_id, title, category, kind, required_focus_minutes, estimated_minutes)
     values ($1, 'New season task', 'work', 'must_do', 0, 5) returning id`,
    [USER_RANK],
  );
  const planTask = await db.query(
    "select public.rpc_add_plan_task($1, $2, 'must_do'::public.task_kind) as res",
    [rankPlan, task.rows[0].id],
  );
  await db.query("select public.rpc_complete_plan_task_direct($1)", [planTask.rows[0].res.planTaskId]);

  const res = await db.query(
    `select coalesce(sum(xp) filter (where season_id = $1), 0)::integer as season_xp,
            coalesce(sum(xp), 0)::integer as lifetime_xp
     from public.rank_xp_ledger
     where user_id = $2 and source <> 'achievement'`,
    [rankSeason2.seasonId, USER_RANK],
  );
  return res.rows[0];
});
check(
  "rank: XP earned after a rollover lands in the new season and lifetime grows",
  postRolloverAward.season_xp === 15 &&
    postRolloverAward.lifetime_xp === afterRollover.lifetime_xp + 15,
  `${JSON.stringify(postRolloverAward)} expected lifetime ${afterRollover.lifetime_xp + 15}`,
);

// --- Daily cap (120 XP per user per local day) ----------------------------
const capSeason = await rankSeason(USER_RANK_CAP);
await asRankWriter(() =>
  db.query(
    `insert into public.rank_xp_ledger
       (user_id, season_id, domain, xp, source, source_id, idempotency_key,
        earned_on, timezone_snapshot)
     values ($1, $2, 'personal', 110, 'adjustment', null,
             'cap-seed-adjustment-0001', (now() at time zone 'UTC')::date, 'UTC')`,
    [USER_RANK_CAP, capSeason.seasonId],
  ),
);

let capDevice;
let capPlan;
let capMustDoPlanTask;
let capShouldDoPlanTask;

await asUser(USER_RANK_CAP, async () => {
  const dev = await db.query(
    "insert into public.devices (user_id, name, platform) values ($1, 'Cap PC', 'web') returning id",
    [USER_RANK_CAP],
  );
  capDevice = dev.rows[0].id;
  const plan = await db.query("select public.rpc_create_daily_plan(current_date) as res");
  capPlan = plan.rows[0].res.planId;

  async function addTask(title, kind) {
    const task = await db.query(
      `insert into public.tasks
         (user_id, title, category, kind, required_focus_minutes, estimated_minutes)
       values ($1, $2, 'personal', $3::public.task_kind, 0, 5) returning id`,
      [USER_RANK_CAP, title, kind],
    );
    const planTask = await db.query(
      "select public.rpc_add_plan_task($1, $2, $3::public.task_kind) as res",
      [capPlan, task.rows[0].id, kind],
    );
    return planTask.rows[0].res.planTaskId;
  }

  capMustDoPlanTask = await addTask("Cap must do", "must_do");
  capShouldDoPlanTask = await addTask("Cap should do", "should_do");

  await db.query("select public.rpc_confirm_plan($1)", [capPlan]);
  await db.query("select public.rpc_activate_plan($1)", [capPlan]);
});

await asUser(USER_RANK_CAP, async () => {
  await db.query("select public.rpc_complete_plan_task_direct($1)", [capMustDoPlanTask]);
});

const cappedLedger = await rankLedger(USER_RANK_CAP);
const cappedRow = cappedLedger.find((row) => row.source_id === capMustDoPlanTask);
check(
  "rank: unlimited daily XP awards the full 15 XP even past 120 XP in one day",
  cappedRow?.xp === 15,
  JSON.stringify(cappedRow ?? {}),
);

await asUser(USER_RANK_CAP, async () => {
  await db.query("select public.rpc_complete_plan_task_direct($1)", [capShouldDoPlanTask]);
});
const capReachedLedger = await rankLedger(USER_RANK_CAP);
const capReachedTotal = capReachedLedger.reduce((sum, row) => sum + Math.max(row.xp, 0), 0);
check(
  "rank: subsequent tasks continue awarding full XP with no daily cap",
  capReachedTotal >= 135 &&
    capReachedLedger.filter((row) => row.source === "task_completion").length === 2,
  `total=${capReachedTotal}, rows=${capReachedLedger.length}`,
);

// Concurrent-style completion attempts.
//
// LIMITATION: PGlite runs this whole script on ONE connection, so these two
// statements are serialized by the embedded engine. This proves that the cap
// and idempotency checks are re-evaluated per award (not read once and reused)
// but it does NOT prove real multi-connection concurrency. The atomicity claim
// for two devices rests on the `pg_advisory_xact_lock` + re-check inside
// `fn_rank_award_xp`; verifying it needs a PostgreSQL server with independent
// sessions (or `supabase db reset` plus parallel HTTP clients), which is not
// available in this environment.
await asUser(USER_RANK_CAP, async () => {
  async function addTask(title) {
    const task = await db.query(
      `insert into public.tasks
         (user_id, title, category, kind, required_focus_minutes, estimated_minutes)
       values ($1, $2, 'personal', 'must_do', 0, 5) returning id`,
      [USER_RANK_CAP, title],
    );
    const planTask = await db.query(
      "select public.rpc_add_plan_task($1, $2, 'must_do'::public.task_kind) as res",
      [capPlan, task.rows[0].id],
    );
    return planTask.rows[0].res.planTaskId;
  }

  const planTaskA = await addTask("Concurrent A");
  const planTaskB = await addTask("Concurrent B");

  await Promise.all([
    db.query("select public.rpc_complete_plan_task_direct($1) as res", [planTaskA]),
    db.query("select public.rpc_complete_plan_task_direct($1) as res", [planTaskB]),
  ]);
});
const afterConcurrent = await rankLedger(USER_RANK_CAP);
const concurrentTotal = afterConcurrent.reduce((sum, row) => sum + Math.max(row.xp, 0), 0);
check(
  "rank: concurrent completion attempts award each distinct task once without double-awarding",
  concurrentTotal >= 165 &&
    afterConcurrent.filter((row) => row.source === "task_completion").length === 4,
  `total=${concurrentTotal}, taskRows=${afterConcurrent.filter((row) => row.source === "task_completion").length}`,
);

// --- Timezone changes between seasons, DST and cap scoping (migration 0023) -
const USER_RANK_TZ = "e1000000-0000-4000-8000-000000000001";
const USER_RANK_DST_SPAN = "e1000000-0000-4000-8000-000000000002";
const USER_RANK_CAP_TZ = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

await asSuperuser(async () => {
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data) values
       ($1, 'rank-tz@example.com', '{"display_name":"Rank TZ"}'::jsonb),
       ($2, 'rank-dst-span@example.com', '{"display_name":"Rank DST Span"}'::jsonb),
       ($3, 'rank-cap-tz@example.com', '{"display_name":"Rank Cap TZ"}'::jsonb)`,
    [USER_RANK_TZ, USER_RANK_DST_SPAN, USER_RANK_CAP_TZ],
  );
  await db.query("update public.profiles set timezone = 'Asia/Ho_Chi_Minh' where id = $1", [USER_RANK_TZ]);
  await db.query("update public.profiles set timezone = 'America/New_York' where id = $1", [USER_RANK_DST_SPAN]);
  await db.query("update public.profiles set timezone = 'UTC' where id = $1", [USER_RANK_CAP_TZ]);
});

const tzSeason1 = await rankSeason(USER_RANK_TZ);
const tzAward = await asSuperuser(async () => {
  const award = await db.query(
    "select public.fn_rank_award_xp($1, 'knowledge', 15, 'adjustment', null, 'tz-change-award-0001') as res",
    [USER_RANK_TZ],
  );
  const row = await db.query(
    `select l.timezone_snapshot,
            to_char(l.earned_on, 'YYYY-MM-DD') as earned_on,
            to_char((now() at time zone 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD') as season_today
       from public.rank_xp_ledger l
      where l.user_id = $1
      order by l.created_at desc, l.id desc
      limit 1`,
    [USER_RANK_TZ],
  );
  return { award: award.rows[0].res, ...row.rows[0] };
});
check(
  "rank timezone: XP is stamped with the season's timezone snapshot and its local date",
  tzAward.award.awarded === true &&
    tzAward.timezone_snapshot === "Asia/Ho_Chi_Minh" &&
    tzAward.earned_on === tzAward.season_today,
  JSON.stringify(tzAward),
);

await asSuperuser(() =>
  db.query("update public.profiles set timezone = 'America/New_York' where id = $1", [USER_RANK_TZ]),
);
const tzSeasonAfterChange = await rankSeason(USER_RANK_TZ);
check(
  "rank timezone: changing the profile timezone never rewrites the running season",
  tzSeasonAfterChange.seasonId === tzSeason1.seasonId &&
    tzSeasonAfterChange.startsAt === tzSeason1.startsAt &&
    tzSeasonAfterChange.endsAt === tzSeason1.endsAt &&
    tzSeasonAfterChange.timezone === "Asia/Ho_Chi_Minh",
  JSON.stringify(tzSeasonAfterChange),
);

await asRankWriter(() =>
  db.query(
    `update public.rank_seasons
     set starts_at = now() - interval '31 days', ends_at = now() - interval '1 day'
     where id = $1`,
    [tzSeason1.seasonId],
  ),
);
const tzSeason2 = await rankSeason(USER_RANK_TZ);
const tzClosed = await asSuperuser(async () => {
  const res = await db.query(
    `select status, ends_at, (ends_at at time zone 'America/New_York')::time::text as local_end
     from public.rank_seasons where id = $1`,
    [tzSeason1.seasonId],
  );
  return res.rows[0];
});
check(
  "rank timezone: the next season is built from the new timezone and starts at the previous ends_at",
  tzSeason2.seasonNumber === 2 &&
    tzSeason2.timezone === "America/New_York" &&
    tzClosed?.status === "completed" &&
    new Date(tzSeason2.startsAt).getTime() === new Date(tzClosed?.ends_at).getTime(),
  `${JSON.stringify(tzSeason2)} vs ${JSON.stringify(tzClosed)}`,
);

const tzSeason2Boundary = await asSuperuser(async () => {
  const res = await db.query(
    `select (ends_at at time zone 'America/New_York')::time::text as local_end,
            ((ends_at at time zone 'America/New_York')::date
              - (starts_at at time zone 'America/New_York')::date) as local_days
     from public.rank_seasons where id = $1`,
    [tzSeason2.seasonId],
  );
  return res.rows[0];
});
check(
  "rank timezone: an inherited boundary still ends at local midnight 30 local dates later",
  tzSeason2Boundary?.local_end === "00:00:00" && tzSeason2Boundary?.local_days === 30,
  JSON.stringify(tzSeason2Boundary),
);

// A real DST transition inside a 30-day window: US spring-forward is 2026-03-08.
await asRankWriter(() =>
  db.query(
    `insert into public.rank_seasons
       (user_id, season_number, label, starts_at, ends_at, timezone_snapshot, status, completed_at)
     values ($1, 1, 'Season 1', '2026-01-30T05:00:00Z'::timestamptz, '2026-03-01T05:00:00Z'::timestamptz,
             'America/New_York', 'completed', '2026-03-01T05:00:00Z'::timestamptz)`,
    [USER_RANK_DST_SPAN],
  ),
);
await rankSeason(USER_RANK_DST_SPAN);
const dstSpan = await asSuperuser(async () => {
  const res = await db.query(
    `select season_number,
            (ends_at at time zone 'America/New_York')::time::text as local_end,
            ((ends_at at time zone 'America/New_York')::date
              - (starts_at at time zone 'America/New_York')::date) as local_days,
            (extract(epoch from (ends_at - starts_at)) / 3600)::int as wall_hours
       from public.rank_seasons
      where user_id = $1 and season_number = 2`,
    [USER_RANK_DST_SPAN],
  );
  return res.rows[0];
});
check(
  "rank DST: a season crossing spring-forward spans 30 local dates and 719 wall-clock hours",
  dstSpan?.local_end === "00:00:00" &&
    dstSpan?.local_days === 30 &&
    dstSpan?.wall_hours === 719,
  JSON.stringify(dstSpan),
);

// Daily cap scoping: `earned_on` is a local date, so rows written under another
// timezone snapshot must not consume this day's allowance.
const capTzSeason = await rankSeason(USER_RANK_CAP_TZ);
await asRankWriter(() =>
  db.query(
    `insert into public.rank_xp_ledger
       (user_id, season_id, domain, xp, source, idempotency_key, earned_on, timezone_snapshot)
     values ($1, $2, 'personal', 110, 'adjustment', 'cap-tz-foreign-0001',
             (now() at time zone 'UTC')::date, 'Asia/Ho_Chi_Minh')`,
    [USER_RANK_CAP_TZ, capTzSeason.seasonId],
  ),
);

let capTzPlan;
let capTzFirstTask;
let capTzSecondTask;
await asUser(USER_RANK_CAP_TZ, async () => {
  await db.query(
    "insert into public.devices (user_id, name, platform) values ($1, 'Cap TZ PC', 'web')",
    [USER_RANK_CAP_TZ],
  );
  const plan = await db.query("select public.rpc_create_daily_plan(current_date) as res");
  capTzPlan = plan.rows[0].res.planId;

  async function addTask(title) {
    const task = await db.query(
      `insert into public.tasks
         (user_id, title, category, kind, required_focus_minutes, estimated_minutes)
       values ($1, $2, 'personal', 'must_do', 0, 5) returning id`,
      [USER_RANK_CAP_TZ, title],
    );
    const planTask = await db.query(
      "select public.rpc_add_plan_task($1, $2, 'must_do'::public.task_kind) as res",
      [capTzPlan, task.rows[0].id],
    );
    return planTask.rows[0].res.planTaskId;
  }

  capTzFirstTask = await addTask("Cap TZ first");
  capTzSecondTask = await addTask("Cap TZ second");
  await db.query("select public.rpc_confirm_plan($1)", [capTzPlan]);
  await db.query("select public.rpc_activate_plan($1)", [capTzPlan]);
});

await asUser(USER_RANK_CAP_TZ, async () => {
  await db.query("select public.rpc_complete_plan_task_direct($1)", [capTzFirstTask]);
});
const capTzLedger = await rankLedger(USER_RANK_CAP_TZ);
const capTzFirst = capTzLedger.find((row) => row.source_id === capTzFirstTask);
check(
  "rank cap: rows from another timezone snapshot do not consume today's 120 XP cap",
  capTzFirst?.xp === 15,
  JSON.stringify(capTzLedger),
);

await asRankWriter(() =>
  db.query(
    `insert into public.rank_xp_ledger
       (user_id, season_id, domain, xp, source, idempotency_key, earned_on, timezone_snapshot)
     values ($1, $2, 'personal', 100, 'adjustment', 'cap-tz-same-0001',
             (now() at time zone 'UTC')::date, 'UTC')`,
    [USER_RANK_CAP_TZ, capTzSeason.seasonId],
  ),
);
await asUser(USER_RANK_CAP_TZ, async () => {
  await db.query("select public.rpc_complete_plan_task_direct($1)", [capTzSecondTask]);
});
const capTzAfter = await rankLedger(USER_RANK_CAP_TZ);
const capTzSecond = capTzAfter.find((row) => row.source_id === capTzSecondTask);
const capTzUtcTotal = capTzAfter
  .filter((row) => row.source_id === capTzFirstTask || row.source_id === capTzSecondTask)
  .reduce((sum, row) => sum + row.xp, 0);
check(
  "rank cap: unlimited daily XP awards full 15 XP for the second task as well",
  capTzSecond?.xp === 15 && capTzUtcTotal === 30,
  JSON.stringify(capTzAfter),
);

// The internal helper itself is idempotent for a repeated source event.
const DUPLICATE_SOURCE_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const duplicateAward = await asSuperuser(async () => {
  const first = await db.query(
    `select public.fn_rank_award_xp(
       $1, 'knowledge', 7, 'adjustment', $2, 'dup-source-event-key-1', '{}'::jsonb
     ) as res`,
    [USER_RANK_OTHER, DUPLICATE_SOURCE_ID],
  );
  const second = await db.query(
    `select public.fn_rank_award_xp(
       $1, 'knowledge', 7, 'adjustment', $2, 'dup-source-event-key-2', '{}'::jsonb
     ) as res`,
    [USER_RANK_OTHER, DUPLICATE_SOURCE_ID],
  );
  return { first: first.rows[0].res, second: second.rows[0].res };
});
check(
  "rank: the XP engine refuses to award the same source event twice even with a new key",
  duplicateAward.first.awarded === true && duplicateAward.second.duplicate === true,
  JSON.stringify(duplicateAward),
);

// ---------------------------------------------------------------------------
// Phase 3 – rpc_get_rank_overview: payload, ordering, RLS and read-only-ness
// ---------------------------------------------------------------------------
const USER_RANK_READ = "ffffffff-ffff-4fff-8fff-ffffffffffff";
await asSuperuser(async () => {
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data)
     values ($1, 'rank-read@example.com', '{"display_name":"Rank Read"}'::jsonb)`,
    [USER_RANK_READ],
  );
  await db.query("update public.profiles set timezone = 'UTC' where id = $1", [USER_RANK_READ]);
});

async function rankOverview(userId) {
  return asUser(userId, async () => {
    const res = await db.query("select public.rpc_get_rank_overview() as res");
    return res.rows[0].res;
  });
}

const emptyOverview = await rankOverview(USER_RANK_READ);
check(
  "rank overview: a new account gets the active season with zero XP",
  emptyOverview.seasonXp === 0 &&
    emptyOverview.lifetimeXp === 0 &&
    emptyOverview.season?.status === "active" &&
    emptyOverview.season?.seasonNumber === 1 &&
    typeof emptyOverview.season?.id === "string" &&
    typeof emptyOverview.updatedAt === "string",
  JSON.stringify(emptyOverview).slice(0, 320),
);
check(
  "rank overview: all five domains are always present, in canonical order, with zero XP",
  Array.isArray(emptyOverview.domains) &&
    emptyOverview.domains.length === 5 &&
    emptyOverview.domains.map((d) => d.domain).join(",") ===
      "knowledge,english,career,health,personal" &&
    emptyOverview.domains.every((d) => d.xp === 0 && d.eventCount === 0),
  JSON.stringify(emptyOverview.domains),
);
check(
  "rank overview: an empty ledger returns no recent events",
  Array.isArray(emptyOverview.recentEvents) && emptyOverview.recentEvents.length === 0,
  JSON.stringify(emptyOverview.recentEvents),
);

const READ_SEED = [
  ["knowledge", 15],
  ["english", 10],
  ["career", 15],
  ["health", 10],
  ["personal", 5],
  ["knowledge", 15],
  ["english", 10],
  ["career", 5],
  ["health", 15],
  ["personal", 10],
  ["knowledge", -20],
  ["english", 5],
  ["career", 15],
];
const readSeedTotal = READ_SEED.reduce((sum, [, xp]) => sum + xp, 0);
const readSeedByDomain = new Map();
const readSeedCount = new Map();
for (const [domain, xp] of READ_SEED) {
  readSeedByDomain.set(domain, (readSeedByDomain.get(domain) ?? 0) + xp);
  if (xp > 0) readSeedCount.set(domain, (readSeedCount.get(domain) ?? 0) + 1);
}

await asRankWriter(async () => {
  for (let i = 0; i < READ_SEED.length; i += 1) {
    const [domain, xp] = READ_SEED[i];
    await db.query(
      `insert into public.rank_xp_ledger
         (user_id, season_id, domain, xp, source, source_id, idempotency_key,
          earned_on, timezone_snapshot, metadata, created_at)
       values ($1, $2, $3, $4, 'adjustment', null, $5,
               (now() at time zone 'UTC')::date, 'UTC', $6::jsonb,
               now() - make_interval(hours => $7))`,
      [
        USER_RANK_READ,
        emptyOverview.season.id,
        domain,
        xp,
        `read-seed-key-${String(i).padStart(4, "0")}`,
        i === 0 ? JSON.stringify({ note: "first seeded event" }) : "{}",
        i + 1,
      ],
    );
  }
});

const seededOverview = await rankOverview(USER_RANK_READ);
check(
  "rank overview: season XP is the ledger SUM and equals lifetime XP in a single season",
  seededOverview.seasonXp === readSeedTotal && seededOverview.lifetimeXp === readSeedTotal,
  `seasonXp=${seededOverview.seasonXp}, lifetimeXp=${seededOverview.lifetimeXp}, expected=${readSeedTotal}`,
);
check(
  "rank overview: domain stats aggregate the current season in canonical order",
  seededOverview.domains.length === 5 &&
    seededOverview.domains.every(
      (d) =>
        d.xp === (readSeedByDomain.get(d.domain) ?? 0) &&
        d.eventCount === (readSeedCount.get(d.domain) ?? 0),
    ),
  JSON.stringify(seededOverview.domains),
);
check(
  "rank overview: signed adjustments reduce the domain total instead of being ignored",
  seededOverview.domains.find((d) => d.domain === "knowledge")?.xp === 10 &&
    seededOverview.domains.find((d) => d.domain === "knowledge")?.eventCount === 2,
  JSON.stringify(seededOverview.domains.find((d) => d.domain === "knowledge")),
);
check(
  "rank overview: at most ten recent events, newest first and stable",
  seededOverview.recentEvents.length === 10 &&
    seededOverview.recentEvents.every(
      (event, index) =>
        event.domain === READ_SEED[index][0] && event.xp === READ_SEED[index][1],
    ),
  JSON.stringify(seededOverview.recentEvents.map((e) => `${e.domain}:${e.xp}`)),
);
check(
  "rank overview: recent events expose only public fields (no idempotency key)",
  !Object.prototype.hasOwnProperty.call(seededOverview.recentEvents[0], "idempotency_key") &&
    typeof seededOverview.recentEvents[0].id === "string" &&
    seededOverview.recentEvents[0].source === "adjustment" &&
    seededOverview.recentEvents[0].sourceId === null &&
    seededOverview.recentEvents[0].note === "first seeded event" &&
    typeof seededOverview.recentEvents[0].occurredAt === "string",
  JSON.stringify(seededOverview.recentEvents[0]),
);

const seasonOnly = await rankOverview(USER_RANK);
// The overview sums the whole ledger, which also carries achievement rewards
// written outside this fixture, so the invariant is the season/lifetime split:
// the 15 XP task from season 2 counts, the pre-rollover history does not.
check(
  "rank overview: season XP and lifetime XP differ after a rollover",
  seasonOnly.season.seasonNumber === 2 &&
    seasonOnly.seasonXp >= 15 &&
    seasonOnly.lifetimeXp > seasonOnly.seasonXp,
  JSON.stringify({ seasonXp: seasonOnly.seasonXp, lifetimeXp: seasonOnly.lifetimeXp }),
);
check(
  "rank overview: domain stats are scoped to the current season, not lifetime",
  seasonOnly.domains.reduce((sum, d) => sum + d.xp, 0) === 15,
  JSON.stringify(seasonOnly.domains),
);

const otherOverview = await rankOverview(USER_RANK_OTHER);
check(
  "rank overview: a user never sees another user's XP",
  otherOverview.lifetimeXp === 7 &&
    otherOverview.seasonXp === 7 &&
    otherOverview.recentEvents.length === 1 &&
    otherOverview.domains.reduce((sum, d) => sum + d.xp, 0) === 7,
  JSON.stringify({ lifetimeXp: otherOverview.lifetimeXp, events: otherOverview.recentEvents.length }),
);

const ledgerCountBefore = await asSuperuser(async () => {
  const res = await db.query("select count(*)::int as n from public.rank_xp_ledger");
  return res.rows[0].n;
});
const rewardBefore = await asSuperuser(async () => {
  const res = await db.query("select count(*)::int as n from public.reward_ledger");
  return res.rows[0].n;
});
await rankOverview(USER_RANK_READ);
await rankOverview(USER_RANK_READ);
const readOnlyState = await asSuperuser(async () => {
  const ledger = await db.query("select count(*)::int as n from public.rank_xp_ledger");
  const reward = await db.query("select count(*)::int as n from public.reward_ledger");
  return { ledger: ledger.rows[0].n, reward: reward.rows[0].n };
});
check(
  "rank overview: the read RPC never writes XP and never touches the reward wallet",
  readOnlyState.ledger === ledgerCountBefore && readOnlyState.reward === rewardBefore,
  JSON.stringify({ before: { ledgerCountBefore, rewardBefore }, after: readOnlyState }),
);

await expectError(
  "rank overview: the RPC takes no user id (no cross-user argument surface)",
  () => asUser(USER_RANK_READ, () => db.query("select public.rpc_get_rank_overview($1)", [USER_RANK])),
  "does not exist",
);

await db.exec("reset role; set role anon;");
await expectError(
  "rank overview: anon cannot read the overview",
  () => db.query("select public.rpc_get_rank_overview()"),
  "permission denied",
);
await db.exec("reset role");

await asUser(USER_RANK_OTHER, async () => {
  const res = await db.query(
    `select count(*)::int as n from public.rank_xp_ledger where user_id = $1`,
    [USER_RANK_READ],
  );
  check(
    "rank overview: RLS hides another user's ledger rows from history paging",
    res.rows[0].n === 0,
    `rows=${res.rows[0].n}`,
  );
});

// --- RLS, privileges and constraints -------------------------------------
await asUser(USER_RANK_OTHER, async () => {
  const seasons = await db.query("select count(*)::int as n from public.rank_seasons");
  const ledger = await db.query("select count(*)::int as n from public.rank_xp_ledger");
  check(
    "rank RLS: a user sees only their own season and XP rows",
    seasons.rows[0].n === 1 && ledger.rows[0].n === 1,
    `seasons=${seasons.rows[0].n}, ledger=${ledger.rows[0].n}`,
  );
});

await expectError(
  "rank RLS: clients cannot insert XP ledger rows",
  () => asUser(USER_RANK, () => db.query(
    `insert into public.rank_xp_ledger
       (user_id, season_id, domain, xp, source, idempotency_key, earned_on, timezone_snapshot)
     values ($1, $2, 'knowledge', 500, 'adjustment', 'forged-ledger-key-01', current_date, 'UTC')`,
    [USER_RANK, rankSeason2.seasonId],
  )),
  "permission denied",
);

await expectError(
  "rank RLS: clients cannot update XP ledger rows",
  () => asUser(USER_RANK, () => db.query(
    "update public.rank_xp_ledger set xp = 9999 where user_id = $1",
    [USER_RANK],
  )),
  "permission denied",
);

await expectError(
  "rank RLS: clients cannot delete XP ledger rows",
  () => asUser(USER_RANK, () => db.query(
    "delete from public.rank_xp_ledger where user_id = $1",
    [USER_RANK],
  )),
  "permission denied",
);

await expectError(
  "rank RLS: clients cannot create their own season",
  () => asUser(USER_RANK, () => db.query(
    `insert into public.rank_seasons
       (user_id, season_number, label, starts_at, ends_at, timezone_snapshot)
     values ($1, 99, 'Forged season', now(), now() + interval '30 days', 'UTC')`,
    [USER_RANK],
  )),
  "permission denied",
);

await expectError(
  "rank RLS: clients cannot modify their season",
  () => asUser(USER_RANK, () => db.query(
    "update public.rank_seasons set status = 'completed' where user_id = $1",
    [USER_RANK],
  )),
  "permission denied",
);

await expectError(
  "rank security: authenticated clients cannot call the internal XP helper",
  () => asUser(USER_RANK, () => db.query(
    "select public.fn_rank_award_xp($1, 'knowledge', 500, 'adjustment', null, 'forged-xp-key-0001')",
    [USER_RANK],
  )),
  "permission denied",
);

await expectError(
  "rank security: authenticated clients cannot call the season factory directly",
  () => asUser(USER_RANK, () => db.query(
    "select public.fn_rank_ensure_season($1)",
    [USER_RANK],
  )),
  "permission denied",
);

await db.exec("reset role; set role anon;");
await expectError(
  "rank security: anon cannot call rpc_ensure_current_rank_season",
  () => db.query("select public.rpc_ensure_current_rank_season()"),
  "permission denied",
);
await db.exec("reset role");

await expectError(
  "rank security: even a privileged writer must go through the rank engine",
  () => asSuperuser(() => db.query(
    `insert into public.rank_seasons
       (user_id, season_number, label, starts_at, ends_at, timezone_snapshot)
     values ($1, 101, 'Bypass season', now(), now() + interval '30 days', 'UTC')`,
    [USER_RANK],
  )),
  "backend only",
);

await expectError(
  "rank schema: an unknown rank domain is rejected",
  () => asRankWriter(() => db.query(
    `insert into public.rank_xp_ledger
       (user_id, season_id, domain, xp, source, idempotency_key, earned_on, timezone_snapshot)
     values ($1, $2, 'gaming', 5, 'adjustment', 'bad-domain-key-0001', current_date, 'UTC')`,
    [USER_RANK, rankSeason2.seasonId],
  )),
  "check constraint",
);

await expectError(
  "rank schema: an unknown XP source is rejected",
  () => asRankWriter(() => db.query(
    `insert into public.rank_xp_ledger
       (user_id, season_id, domain, xp, source, idempotency_key, earned_on, timezone_snapshot)
     values ($1, $2, 'knowledge', 5, 'made_up_source', 'bad-source-key-0001', current_date, 'UTC')`,
    [USER_RANK, rankSeason2.seasonId],
  )),
  "check constraint",
);

await expectError(
  "rank schema: a zero XP ledger row is rejected",
  () => asRankWriter(() => db.query(
    `insert into public.rank_xp_ledger
       (user_id, season_id, domain, xp, source, idempotency_key, earned_on, timezone_snapshot)
     values ($1, $2, 'knowledge', 0, 'adjustment', 'zero-xp-key-000001', current_date, 'UTC')`,
    [USER_RANK, rankSeason2.seasonId],
  )),
  "check constraint",
);

await expectError(
  "rank schema: a season must end after it starts",
  () => asRankWriter(() => db.query(
    `insert into public.rank_seasons
       (user_id, season_number, label, starts_at, ends_at, timezone_snapshot, status, completed_at)
     values ($1, 100, 'Inverted season', now(), now() - interval '1 day', 'UTC', 'completed', now())`,
    [USER_RANK],
  )),
  "check constraint",
);

await expectError(
  "rank schema: a ledger row cannot reference another user's season",
  () => asRankWriter(() => db.query(
    `insert into public.rank_xp_ledger
       (user_id, season_id, domain, xp, source, idempotency_key, earned_on, timezone_snapshot)
     values ($1, $2, 'knowledge', 5, 'adjustment', 'cross-tenant-key-01', current_date, 'UTC')`,
    [USER_RANK_OTHER, rankSeason2.seasonId],
  )),
  "foreign key",
);

const rankActiveIndex = await asSuperuser(async () => {
  const res = await db.query(
    "select 1 from pg_indexes where schemaname = 'public' and indexname = 'ux_rank_seasons_one_active'",
  );
  return res.rows.length;
});
check(
  "rank schema: one active season is enforced by a unique index",
  rankActiveIndex === 1,
  `indexes=${rankActiveIndex}`,
);

// ---------------------------------------------------------------------------
// LIFE RANK quests and bosses (migration 0024)
// ---------------------------------------------------------------------------
// A read-only snapshot of the challenge sections for one signed-in user.
async function rankChallenges(userId) {
  return asUser(userId, async () => {
    const res = await db.query("select public.rpc_get_rank_challenges() as res");
    return res.rows[0].res;
  });
}

const challengeUser = USER_RANK_READ;
const challenges = await rankChallenges(challengeUser);
check(
  "rank challenges: a new account gets three daily quests, two weekly and a boss",
  challenges.daily.length === 3 &&
    challenges.weekly.length === 2 &&
    challenges.boss &&
    challenges.boss.status === "active" &&
    challenges.boss.progress === 0,
  JSON.stringify({
    daily: challenges.daily?.length,
    weekly: challenges.weekly?.length,
    boss: challenges.boss?.status,
  }),
);
check(
  "rank challenges: quest windows are local-day and Monday-based",
  challenges.daily.every(
    (q) =>
      q.period === "daily" &&
      Date.parse(q.startsAt) < Date.parse(q.expiresAt) &&
      new Date(`${challenges.weekly[0].periodKey}T00:00:00Z`).getUTCDay() === 1,
  ),
  JSON.stringify(challenges.weekly.map((q) => q.periodKey)),
);
check(
  "rank challenges: internal keys and raw columns are not exposed",
  !Object.prototype.hasOwnProperty.call(challenges.daily[0], "idempotency_key") &&
    !Object.prototype.hasOwnProperty.call(challenges.daily[0], "idempotencyKey") &&
    typeof challenges.daily[0].xpGranted === "number" &&
    typeof challenges.daily[0].progress === "number" &&
    typeof challenges.boss.xpGranted === "number",
  JSON.stringify(Object.keys(challenges.daily[0])),
);

const challengeReplay = await rankChallenges(challengeUser);
check(
  "rank challenges: a repeated read never creates a new assignment",
  JSON.stringify(challengeReplay.daily.map((q) => q.id)) ===
    JSON.stringify(challenges.daily.map((q) => q.id)) &&
    challengeReplay.boss.id === challenges.boss.id,
  JSON.stringify(challengeReplay.daily.map((q) => q.id)),
);

const challengeRewardBefore = await asSuperuser(async () => {
  const res = await db.query("select count(*)::int as n from public.reward_ledger");
  return res.rows[0].n;
});
await rankChallenges(challengeUser);
const challengeRewardAfter = await asSuperuser(async () => {
  const res = await db.query("select count(*)::int as n from public.reward_ledger");
  return res.rows[0].n;
});
check(
  "rank challenges: the read never writes XP or the reward wallet",
  challengeRewardAfter === challengeRewardBefore,
  JSON.stringify({ before: challengeRewardBefore, after: challengeRewardAfter }),
);

await expectError(
  "rank challenges: the RPC takes no user id (no cross-user argument surface)",
  () => asUser(challengeUser, () => db.query("select public.rpc_get_rank_challenges($1)", [USER_RANK])),
  "does not exist",
);

await expectError(
  "rank challenges: clients cannot insert quests directly",
  () => asUser(challengeUser, () => db.query(
    `insert into public.rank_quests
       (user_id, template_id, season_id, title_en, title_vi, description_en, description_vi,
        domain, difficulty, metric, target, xp_reward, period, period_key,
        starts_at, expires_at, timezone_snapshot)
     select $1, id, (select id from public.rank_seasons where user_id = $1 limit 1),
            'forged', 'forged', 'forged', 'forged', 'knowledge', 'easy',
            'focus_minutes', 10, 20, 'daily', 'forged-key-0001',
            now(), now() + interval '1 day', 'UTC'
       from public.rank_quest_templates limit 1`,
    [challengeUser],
  )),
  "permission denied",
);

await expectError(
  "rank challenges: clients cannot update their quests",
  () => asUser(challengeUser, () => db.query(
    "update public.rank_quests set xp_granted = 9999 where user_id = $1",
    [challengeUser],
  )),
  "permission denied",
);

await expectError(
  "rank challenges: clients cannot modify their boss",
  () => asUser(challengeUser, () => db.query(
    "update public.rank_bosses set status = 'defeated' where user_id = $1",
    [challengeUser],
  )),
  "permission denied",
);

await expectError(
  "rank challenges: the assignment helper is internal",
  () => asUser(challengeUser, () => db.query(
    "select public.fn_rank_ensure_quests($1, (select id from public.rank_seasons where user_id = $1 limit 1), 'daily')",
    [challengeUser],
  )),
  "permission denied",
);

await expectError(
  "rank challenges: the progress helper is internal",
  () => asUser(challengeUser, () => db.query(
    "select public.fn_rank_quest_contribute($1, $1, 'forged-source-key', 999)",
    [challengeUser],
  )),
  "permission denied",
);

await expectError(
  "rank challenges: even a privileged writer must go through the challenge engine",
  () => asSuperuser(() => db.query(
    "update public.rank_bosses set progress = 600 where user_id = $1",
    [challengeUser],
  )),
  "backend only",
);

await asUser(USER_RANK_OTHER, async () => {
  const quests = await db.query(
    "select count(*)::int as n from public.rank_quests where user_id = $1",
    [challengeUser],
  );
  const bosses = await db.query(
    "select count(*)::int as n from public.rank_bosses where user_id = $1",
    [challengeUser],
  );
  check(
    "rank challenges: RLS hides another user's quests and boss",
    quests.rows[0].n === 0 && bosses.rows[0].n === 0,
    `quests=${quests.rows[0].n}, bosses=${bosses.rows[0].n}`,
  );
});

await db.exec("reset role; set role anon;");
await expectError(
  "rank challenges: anon cannot read the challenge overview",
  () => db.query("select public.rpc_get_rank_challenges()"),
  "permission denied",
);
await db.exec("reset role");

const challengeIndexes = await asSuperuser(async () => {
  const res = await db.query(
    `select count(*)::int as n from pg_indexes
      where schemaname = 'public'
        and indexname in ('rank_bosses_one_per_season', 'rank_quests_season_period_unique')`,
  );
  return res.rows[0].n;
});
check(
  "rank challenges: one boss per season and one quest batch are enforced by unique indexes",
  challengeIndexes === 2,
  `indexes=${challengeIndexes}`,
);
// ---------------------------------------------------------------------------
// LIFE RANK achievements, cosmetics and Phase 5 integrity (migrations 0025–0026)
// ---------------------------------------------------------------------------
const USER_RANK_ACHIEVE = "e2000000-0000-4000-8000-000000000001";
const USER_RANK_ACHIEVE_OTHER = "e2000000-0000-4000-8000-000000000002";

await asSuperuser(async () => {
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data)
     values ($1, 'achiever@focusgate.local', '{"display_name":"Achiever"}'::jsonb)`,
    [USER_RANK_ACHIEVE],
  );
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data)
     values ($1, 'achiever-other@focusgate.local', '{"display_name":"Other"}'::jsonb)`,
    [USER_RANK_ACHIEVE_OTHER],
  );
  await db.query("update public.profiles set timezone = 'UTC' where id in ($1, $2)", [
    USER_RANK_ACHIEVE,
    USER_RANK_ACHIEVE_OTHER,
  ]);
});

async function rankAchievements(userId) {
  return asUser(userId, async () => {
    const res = await db.query("select public.rpc_get_rank_achievements() as res");
    return res.rows[0].res;
  });
}

const achievementOverview = await rankAchievements(USER_RANK_ACHIEVE);
check(
  "rank achievements: nineteen definitions, an empty identity and no invented progress",
  achievementOverview.achievements.length === 19 &&
    achievementOverview.totalCount === 19 &&
    achievementOverview.unlockedCount === 0 &&
    achievementOverview.recent.length === 0 &&
    achievementOverview.unlocks.length === 0 &&
    achievementOverview.equipped.badgeId === null &&
    achievementOverview.achievements.every((entry) => entry.progress.status === "locked"),
  JSON.stringify({
    total: achievementOverview.totalCount,
    unlocked: achievementOverview.unlockedCount,
    unlocks: achievementOverview.unlocks?.length,
  }),
);

// The very first completed task, with no rank read before it: migration 0025
// must materialise the challenges and migration 0026 must unlock First Step.
await asUser(USER_RANK_ACHIEVE, async () => {
  const task = await db.query(
    `insert into public.tasks
       (user_id, title, category, kind, priority, estimated_minutes,
        required_focus_minutes, rank_domain)
     values ($1, 'First achievement task', 'other', 'must_do', 'medium', 30, 0, 'knowledge')
     returning id`,
    [USER_RANK_ACHIEVE],
  );
  const plan = await db.query(
    `insert into public.daily_plans (user_id, plan_date, status)
     values ($1, current_date, 'draft') returning id`,
    [USER_RANK_ACHIEVE],
  );
  const planTask = await db.query(
    `insert into public.daily_plan_tasks (plan_id, task_id, user_id, kind)
     values ($1, $2, $3, 'must_do') returning id`,
    [plan.rows[0].id, task.rows[0].id, USER_RANK_ACHIEVE],
  );
  await db.query("update public.daily_plan_tasks set completed_at = now() where id = $1", [
    planTask.rows[0].id,
  ]);
});

const preEventCounts = await asSuperuser(async () => {
  const quests = await db.query(
    "select count(*)::int as n from public.rank_quests where user_id = $1",
    [USER_RANK_ACHIEVE],
  );
  const achievements = await db.query(
    "select count(*)::int as n from public.rank_user_achievements where user_id = $1",
    [USER_RANK_ACHIEVE],
  );
  const unlocks = await db.query(
    "select count(*)::int as n from public.rank_user_unlocks where user_id = $1",
    [USER_RANK_ACHIEVE],
  );
  return {
    quests: quests.rows[0].n,
    achievements: achievements.rows[0].n,
    unlocks: unlocks.rows[0].n,
  };
});
check(
  "rank achievements: the first task before any rank read assigns quests and unlocks First Step",
  preEventCounts.quests === 5 && preEventCounts.achievements === 1 && preEventCounts.unlocks === 1,
  JSON.stringify(preEventCounts),
);

const unlockedOverview = await rankAchievements(USER_RANK_ACHIEVE);
const firstStep = unlockedOverview.achievements.find(
  (entry) => entry.definition.key === "first-step",
);
check(
  "rank achievements: the unlock carries the actual XP granted and its badge",
  unlockedOverview.unlockedCount === 1 &&
    firstStep?.progress.status === "unlocked" &&
    firstStep?.progress.xpGranted === 20 &&
    firstStep?.unlock?.type === "badge" &&
    unlockedOverview.recent.length === 1,
  JSON.stringify({
    unlocked: unlockedOverview.unlockedCount,
    xpGranted: firstStep?.progress?.xpGranted,
    unlock: firstStep?.unlock?.key,
  }),
);

const replayOverview = await rankAchievements(USER_RANK_ACHIEVE);
const achievementLedger = await asSuperuser(async () => {
  const res = await db.query(
    "select count(*)::int as n from public.rank_xp_ledger where user_id = $1 and source = 'achievement'",
    [USER_RANK_ACHIEVE],
  );
  return res.rows[0].n;
});
check(
  "rank achievements: a replayed read neither duplicates the unlock nor pays twice",
  replayOverview.unlockedCount === 1 &&
    replayOverview.unlocks.length === 1 &&
    achievementLedger === 1,
  JSON.stringify({ unlocked: replayOverview.unlockedCount, ledger: achievementLedger }),
);

const achieveUnlockId = await asSuperuser(async () => {
  const res = await db.query(
    "select id from public.rank_user_unlocks where user_id = $1 limit 1",
    [USER_RANK_ACHIEVE],
  );
  return res.rows[0].id;
});

await asUser(USER_RANK_ACHIEVE, () =>
  db.query("select public.rpc_equip_rank_unlock($1, 'badge')", [achieveUnlockId]),
);
const equippedIdentity = await asUser(USER_RANK_ACHIEVE, async () => {
  const res = await db.query(
    "select equipped_badge_id, equipped_title_id from public.rank_profile_cosmetics where user_id = $1",
    [USER_RANK_ACHIEVE],
  );
  return res.rows[0];
});
check(
  "rank cosmetics: a user equips their own badge",
  equippedIdentity?.equipped_badge_id === achieveUnlockId,
  JSON.stringify(equippedIdentity),
);

await asUser(USER_RANK_ACHIEVE, () =>
  db.query("select public.rpc_equip_rank_unlock(null, 'badge')"),
);
const unequippedIdentity = await asSuperuser(async () => {
  const res = await db.query(
    "select equipped_badge_id, equipped_title_id from public.rank_profile_cosmetics where user_id = $1",
    [USER_RANK_ACHIEVE],
  );
  return res.rows[0];
});
check(
  "rank cosmetics: unequipping clears only the chosen slot",
  unequippedIdentity?.equipped_badge_id === null &&
    unequippedIdentity?.equipped_title_id === null,
  JSON.stringify(unequippedIdentity),
);

await expectError(
  "rank cosmetics: a user cannot equip another user's unlock",
  () => asUser(USER_RANK_ACHIEVE_OTHER, () =>
    db.query("select public.rpc_equip_rank_unlock($1, 'badge')", [achieveUnlockId]),
  ),
  "unlock_not_owned",
);

await expectError(
  "rank cosmetics: a badge cannot be equipped in the title slot",
  () => asUser(USER_RANK_ACHIEVE, () =>
    db.query("select public.rpc_equip_rank_unlock($1, 'title')", [achieveUnlockId]),
  ),
  "unlock_not_owned",
);

await expectError(
  "rank achievements: clients cannot forge an achievement",
  () => asUser(USER_RANK_ACHIEVE, () =>
    db.query(
      `insert into public.rank_user_achievements
         (user_id, definition_id, scope, scope_key, title_en, title_vi,
          description_en, description_vi, progress, target, xp_reward)
       select $1, id, 'lifetime', 'lifetime', 'Forged', 'Forged', 'Forged', 'Forged', 999, 1, 500
         from public.rank_achievement_definitions limit 1`,
      [USER_RANK_ACHIEVE],
    ),
  ),
  "permission denied",
);

const achieveAchievementId = await asSuperuser(async () => {
  const res = await db.query(
    "select id from public.rank_user_achievements where user_id = $1 limit 1",
    [USER_RANK_ACHIEVE],
  );
  return res.rows[0].id;
});

await expectError(
  "rank achievements: clients cannot mint an unlock",
  () =>
    asUser(USER_RANK_ACHIEVE, () =>
      db.query(
        `insert into public.rank_user_unlocks (user_id, definition_id, achievement_id, unlock_type)
         select $1, d.id, $2, d.type
           from public.rank_unlock_definitions d limit 1`,
        [USER_RANK_ACHIEVE, achieveAchievementId],
      ),
    ),
  "permission denied",
);

await expectError(
  "rank achievements: the evaluator is internal",
  () => asUser(USER_RANK_ACHIEVE, () =>
    db.query("select public.fn_rank_evaluate_achievements($1)", [USER_RANK_ACHIEVE]),
  ),
  "permission denied",
);

await db.exec("reset role; set role anon;");
await expectError(
  "rank achievements: anon cannot read the achievement overview",
  () => db.query("select public.rpc_get_rank_achievements()"),
  "permission denied",
);
await expectError(
  "rank achievements: anon cannot equip cosmetics",
  () => db.query("select public.rpc_equip_rank_unlock(null, 'badge')"),
  "permission denied",
);
await db.exec("reset role");

const achievementExchange = await asSuperuser(async () => {
  const res = await db.query(
    `select count(*)::int as n from pg_indexes
      where schemaname = 'public'
        and indexname in (
            'rank_quests_season_period_unique',
            'rank_user_achievements_once',
            'rank_user_unlocks_once'
        )`,
  );
  return res.rows[0].n;
});
check(
  "rank achievements: season-aware quests, one achievement and one unlock are enforced by unique indexes",
  achievementExchange === 3,
  `indexes=${achievementExchange}`,
);

const walletBeforeAchievements = await db.query(
  "select count(*)::int as n from public.reward_ledger",
);
await rankAchievements(USER_RANK_ACHIEVE);
const walletAfterAchievements = await db.query(
  "select count(*)::int as n from public.reward_ledger",
);
check(
  "rank achievements: the reward wallet is never touched",
  walletBeforeAchievements.rows[0].n === walletAfterAchievements.rows[0].n,
  `${walletBeforeAchievements.rows[0].n} -> ${walletAfterAchievements.rows[0].n}`,
);

// ---------------------------------------------------------------------------
// Phase 7 – release integrity (migration 0027)
// ---------------------------------------------------------------------------
// A1: achievement XP conditions use net ledger XP, exactly like the ladder.
const evaluatorSource = await asSuperuser(async () => {
  const res = await db.query(
    "select prosrc from pg_proc where proname = 'fn_rank_evaluate_achievements'",
  );
  return res.rows[0]?.prosrc ?? "";
});
check(
  "rank net XP: the evaluator no longer filters gross positive XP",
  !evaluatorSource.includes("l.xp > 0") && evaluatorSource.includes("fn_rank_net_xp"),
  evaluatorSource.includes("l.xp > 0") ? "l.xp > 0 still present" : "net sum in use",
);

const USER_RANK_NET = "e3000000-0000-4000-8000-000000000001";
const USER_RANK_NET_GAIN = "e3000000-0000-4000-8000-000000000002";
const USER_RANK_NET_DOMAIN = "e3000000-0000-4000-8000-000000000003";
const USER_RANK_NET_LIFETIME = "e3000000-0000-4000-8000-000000000004";

await asSuperuser(async () => {
  for (const [id, email] of [
    [USER_RANK_NET, "net@focusgate.local"],
    [USER_RANK_NET_GAIN, "net-gain@focusgate.local"],
    [USER_RANK_NET_DOMAIN, "net-domain@focusgate.local"],
    [USER_RANK_NET_LIFETIME, "net-lifetime@focusgate.local"],
  ]) {
    await db.query(
      `insert into auth.users (id, email, raw_user_meta_data)
       values ($1, $2, '{"display_name":"Net XP"}'::jsonb)`,
      [id, email],
    );
    await db.query("update public.profiles set timezone = 'UTC' where id = $1", [id]);
  }
});

/** Seeds one ledger row dated yesterday so it never consumes today's XP cap. */
async function seedNetXp(userId, seasonId, xp, domain = "personal", daysAgo = 1) {
  await asRankWriter(() =>
    db.query(
      `insert into public.rank_xp_ledger
         (user_id, season_id, domain, xp, source, idempotency_key,
          earned_on, timezone_snapshot, metadata)
       values ($1, $2, $3, $4, 'adjustment', $5,
               (now() at time zone 'UTC')::date - $6::integer, 'UTC', '{}'::jsonb)`,
      [userId, seasonId, domain, xp, `net-seed-${userId.slice(-4)}-${Math.abs(xp)}-${daysAgo}`, daysAgo],
    ),
  );
}

function achievementStatus(overview, key) {
  return overview.achievements.find((entry) => entry.definition.key === key)?.progress.status;
}

// Test 1 — net season XP below the Diamond threshold.
const netSeason = await rankSeason(USER_RANK_NET);
await seedNetXp(USER_RANK_NET, netSeason.seasonId, 2200);
await seedNetXp(USER_RANK_NET, netSeason.seasonId, -300);
// Measured before any read: the evaluator may pay a season/lifetime reward on
// the way through, and that payout is real XP too.
const netSeasonXp = await asSuperuser(async () => {
  const res = await db.query("select public.fn_rank_net_xp($1, $2) as xp", [
    USER_RANK_NET,
    netSeason.seasonId,
  ]);
  return res.rows[0].xp;
});
const netOverview = await rankAchievements(USER_RANK_NET);
check(
  "rank net XP: +2,200 with a -300 adjustment is 1,900 season XP",
  netSeasonXp === 1900,
  `net=${netSeasonXp}`,
);
check(
  "rank net XP: Diamond stays locked at 1,900 net season XP",
  achievementStatus(netOverview, "diamond-path") === "locked",
  `${achievementStatus(netOverview, "diamond-path")}`,
);

// Test 2 — net season XP exactly at the Diamond threshold (4,000 XP).
const gainSeason = await rankSeason(USER_RANK_NET_GAIN);
await seedNetXp(USER_RANK_NET_GAIN, gainSeason.seasonId, 4200);
await seedNetXp(USER_RANK_NET_GAIN, gainSeason.seasonId, -200);
const gainOverview = await rankAchievements(USER_RANK_NET_GAIN);
check(
  "rank net XP: +4,200 with a -200 adjustment unlocks Diamond at 4,000 net",
  achievementStatus(gainOverview, "diamond-path") === "unlocked",
  `${achievementStatus(gainOverview, "diamond-path")}`,
);
check(
  "rank net XP: Grandmaster stays locked at 4,000 net season XP",
  achievementStatus(gainOverview, "grandmaster") === "locked",
  `${achievementStatus(gainOverview, "grandmaster")}`,
);

// Test 3 — domain XP is net too.
const domainSeason = await rankSeason(USER_RANK_NET_DOMAIN);
await seedNetXp(USER_RANK_NET_DOMAIN, domainSeason.seasonId, 600, "knowledge");
await seedNetXp(USER_RANK_NET_DOMAIN, domainSeason.seasonId, -150, "knowledge");
const domainLocked = await rankAchievements(USER_RANK_NET_DOMAIN);
check(
  "rank net XP: 600 knowledge XP with -150 does not unlock the 500 XP badge",
  achievementStatus(domainLocked, "knowledge-seeker") === "locked",
  `${achievementStatus(domainLocked, "knowledge-seeker")}`,
);
await seedNetXp(USER_RANK_NET_DOMAIN, domainSeason.seasonId, 100, "knowledge");
const domainNet = await asSuperuser(async () => {
  const res = await db.query("select public.fn_rank_net_xp($1, $2, 'knowledge') as xp", [
    USER_RANK_NET_DOMAIN,
    domainSeason.seasonId,
  ]);
  return res.rows[0].xp;
});
const domainUnlocked = await rankAchievements(USER_RANK_NET_DOMAIN);
check(
  "rank net XP: the domain badge unlocks at 550 net domain XP",
  domainNet === 550 && achievementStatus(domainUnlocked, "knowledge-seeker") === "unlocked",
  `net=${domainNet} status=${achievementStatus(domainUnlocked, "knowledge-seeker")}`,
);

// Test 4 — lifetime XP spans seasons and is net, not gross positive.
const lifetimeSeason1 = await rankSeason(USER_RANK_NET_LIFETIME);
await seedNetXp(USER_RANK_NET_LIFETIME, lifetimeSeason1.seasonId, 600, "knowledge");
await asRankWriter(() =>
  db.query("update public.rank_seasons set ends_at = now() - interval '1 second' where id = $1", [
    lifetimeSeason1.seasonId,
  ]),
);
const lifetimeSeason2 = await rankSeason(USER_RANK_NET_LIFETIME);
await seedNetXp(USER_RANK_NET_LIFETIME, lifetimeSeason2.seasonId, -400, "knowledge");
const lifetimeOverview = await rankAchievements(USER_RANK_NET_LIFETIME);
const lifetimeNet = await asSuperuser(async () => {
  const res = await db.query("select public.fn_rank_net_xp($1) as xp", [USER_RANK_NET_LIFETIME]);
  return res.rows[0].xp;
});
check(
  "rank net XP: lifetime XP across seasons is 200 net, not the 600 gross",
  lifetimeNet === 200 && lifetimeSeason2.seasonId !== lifetimeSeason1.seasonId,
  `net=${lifetimeNet}`,
);
check(
  "rank net XP: a lifetime domain badge needs 500 net XP across seasons",
  achievementStatus(lifetimeOverview, "knowledge-seeker") === "locked",
  `${achievementStatus(lifetimeOverview, "knowledge-seeker")}`,
);

// A2: the cosmetics guard honours DELETE semantics and the cascade chain.
await asUser(USER_RANK_ACHIEVE, () =>
  db.query("select public.rpc_equip_rank_unlock($1, 'badge')", [achieveUnlockId]),
);
const equippedBeforeDelete = await asSuperuser(async () => {
  const res = await db.query(
    "select equipped_badge_id from public.rank_profile_cosmetics where user_id = $1",
    [USER_RANK_ACHIEVE],
  );
  return res.rows[0]?.equipped_badge_id ?? null;
});
check(
  "rank cosmetics: the badge is equipped before the delete test",
  equippedBeforeDelete === achieveUnlockId,
  String(equippedBeforeDelete),
);

await expectError(
  "rank cosmetics: a client cannot delete the equipped row",
  () =>
    asUser(USER_RANK_ACHIEVE, () =>
      db.query("delete from public.rank_profile_cosmetics where user_id = $1", [
        USER_RANK_ACHIEVE,
      ]),
    ),
  "permission denied",
);

let deleteRowResult = "failed";
try {
  await asRankWriter(() =>
    db.query("delete from public.rank_profile_cosmetics where user_id = $1", [
      USER_RANK_ACHIEVE,
    ]),
  );
  deleteRowResult = "deleted";
} catch (error) {
  deleteRowResult = String(error?.message ?? error).split("\n")[0];
}
check(
  "rank cosmetics: the backend can delete an equipped cosmetics row (DELETE returns OLD)",
  deleteRowResult === "deleted",
  deleteRowResult,
);

// Re-equip, then delete the unlock itself: the cosmetics row must cascade away.
await asUser(USER_RANK_ACHIEVE, () =>
  db.query("select public.rpc_equip_rank_unlock($1, 'badge')", [achieveUnlockId]),
);
let cascadeResult = "failed";
try {
  await asRankWriter(() =>
    db.query("delete from public.rank_user_unlocks where id = $1", [achieveUnlockId]),
  );
  cascadeResult = "deleted";
} catch (error) {
  cascadeResult = String(error?.message ?? error).split("\n")[0];
}
const cosmeticsAfterCascade = await asSuperuser(async () => {
  const res = await db.query(
    "select count(*)::int as n from public.rank_profile_cosmetics where user_id = $1",
    [USER_RANK_ACHIEVE],
  );
  return res.rows[0].n;
});
check(
  "rank cosmetics: deleting an equipped unlock cascades the cosmetics row away",
  cascadeResult === "deleted" && cosmeticsAfterCascade === 0,
  `${cascadeResult}; rows=${cosmeticsAfterCascade}`,
);

// An equipped title slot is deleted through the same guard.
const USER_RANK_TITLE = "e3000000-0000-4000-8000-000000000005";
await asSuperuser(async () => {
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data)
     values ($1, 'title@focusgate.local', '{"display_name":"Title Holder"}'::jsonb)`,
    [USER_RANK_TITLE],
  );
  await db.query("update public.profiles set timezone = 'UTC' where id = $1", [USER_RANK_TITLE]);
});

await asUser(USER_RANK_TITLE, async () => {
  const task = await db.query(
    `insert into public.tasks
       (user_id, title, category, kind, priority, estimated_minutes,
        required_focus_minutes, rank_domain)
     values ($1, 'Cascade task', 'other', 'must_do', 'medium', 30, 0, 'personal')
     returning id`,
    [USER_RANK_TITLE],
  );
  const plan = await db.query(
    `insert into public.daily_plans (user_id, plan_date, status)
     values ($1, current_date, 'draft') returning id`,
    [USER_RANK_TITLE],
  );
  const planTask = await db.query(
    `insert into public.daily_plan_tasks (plan_id, task_id, user_id, kind)
     values ($1, $2, $3, 'must_do') returning id`,
    [plan.rows[0].id, task.rows[0].id, USER_RANK_TITLE],
  );
  await db.query("update public.daily_plan_tasks set completed_at = now() where id = $1", [
    planTask.rows[0].id,
  ]);
});
await rankAchievements(USER_RANK_TITLE);

// Force a title into the title slot as the backend, then delete the whole chain.
const titleRow = await asSuperuser(async () => {
  const res = await db.query(
    `select ua.id as achievement_id, uu.id as unlock_id
       from public.rank_user_achievements ua
       join public.rank_user_unlocks uu on uu.achievement_id = ua.id
      where ua.user_id = $1 limit 1`,
    [USER_RANK_TITLE],
  );
  return res.rows[0];
});
const titleDefinition = await asSuperuser(async () => {
  const res = await db.query(
    "select id from public.rank_unlock_definitions where type = 'title' order by sort_order limit 1",
  );
  return res.rows[0].id;
});
await asRankWriter(() =>
  db.query(
    `insert into public.rank_user_unlocks (user_id, definition_id, achievement_id, unlock_type)
     values ($1, $2, $3, 'title')`,
    [USER_RANK_TITLE, titleDefinition, titleRow.achievement_id],
  ),
);
const titleUnlockId = await asSuperuser(async () => {
  const res = await db.query(
    "select id from public.rank_user_unlocks where user_id = $1 and unlock_type = 'title'",
    [USER_RANK_TITLE],
  );
  return res.rows[0].id;
});
await asRankWriter(() =>
  db.query(
    `insert into public.rank_profile_cosmetics (user_id, equipped_badge_id, equipped_title_id)
     values ($1, $2, $3)`,
    [USER_RANK_TITLE, titleRow.unlock_id, titleUnlockId],
  ),
);
const titleEquipped = await asSuperuser(async () => {
  const res = await db.query(
    "select equipped_title_id from public.rank_profile_cosmetics where user_id = $1",
    [USER_RANK_TITLE],
  );
  return res.rows[0]?.equipped_title_id ?? null;
});
check(
  "rank cosmetics: a title can be equipped in the title slot and a badge beside it",
  titleEquipped === titleUnlockId,
  String(titleEquipped),
);

let chainResult = "failed";
try {
  await asRankWriter(() =>
    db.query("delete from public.rank_user_achievements where id = $1", [titleRow.achievement_id]),
  );
  chainResult = "deleted";
} catch (error) {
  chainResult = String(error?.message ?? error).split("\n")[0];
}
const chainLeftovers = await asSuperuser(async () => {
  const unlocks = await db.query(
    "select count(*)::int as n from public.rank_user_unlocks where user_id = $1",
    [USER_RANK_TITLE],
  );
  const cosmetics = await db.query(
    "select count(*)::int as n from public.rank_profile_cosmetics where user_id = $1",
    [USER_RANK_TITLE],
  );
  return { unlocks: unlocks.rows[0].n, cosmetics: cosmetics.rows[0].n };
});
check(
  "rank cosmetics: deleting an achievement cascades unlock and equipped title away",
  chainResult === "deleted" && chainLeftovers.unlocks === 0 && chainLeftovers.cosmetics === 0,
  `${chainResult}; ${JSON.stringify(chainLeftovers)}`,
);

// ---------------------------------------------------------------------------
// Phase 8 – native client reads (migration 0028)
// ---------------------------------------------------------------------------
// 2.3: one round trip for the equipped identity, one bounded read for recent
// unlocks, both strictly read-only and both authenticated-only.
const nativeFunctions = await asSuperuser(async () => {
  const res = await db.query(
    `select
       to_regprocedure('public.rpc_get_rank_equipped_identity()') is not null as identity_fn,
       to_regprocedure('public.rpc_get_rank_recent_achievements(integer)') is not null as recent_fn,
       (select pronargs from pg_proc where proname = 'rpc_get_rank_equipped_identity') as identity_args,
       (select prosecdef from pg_proc where proname = 'rpc_get_rank_equipped_identity') as identity_definer,
       (select proconfig::text from pg_proc where proname = 'rpc_get_rank_equipped_identity') as identity_config`,
  );
  return res.rows[0];
});
check(
  "rank native reads: migration 0028 deploys the identity and recent-unlock RPCs",
  nativeFunctions.identity_fn === true && nativeFunctions.recent_fn === true,
  JSON.stringify(nativeFunctions),
);
check(
  "rank native reads: the identity RPC takes no arguments and pins its search_path",
  nativeFunctions.identity_args === 0 &&
    nativeFunctions.identity_definer === true &&
    String(nativeFunctions.identity_config ?? "").includes("search_path=public, pg_temp"),
  `args=${nativeFunctions.identity_args}; config=${nativeFunctions.identity_config}`,
);

const nativePrivileges = await asSuperuser(async () => {
  const res = await db.query(
    `select
       has_function_privilege('authenticated', 'public.rpc_get_rank_equipped_identity()', 'execute') as auth_identity,
       has_function_privilege('anon', 'public.rpc_get_rank_equipped_identity()', 'execute') as anon_identity,
       has_function_privilege('authenticated', 'public.rpc_get_rank_recent_achievements(integer)', 'execute') as auth_recent,
       has_function_privilege('anon', 'public.rpc_get_rank_recent_achievements(integer)', 'execute') as anon_recent`,
  );
  return res.rows[0];
});
check(
  "rank native reads: authenticated may read, anon may not",
  nativePrivileges.auth_identity &&
    nativePrivileges.auth_recent &&
    !nativePrivileges.anon_identity &&
    !nativePrivileges.anon_recent,
  JSON.stringify(nativePrivileges),
);

// The Phase 6 cascade test deletes its own equipped chain, so this block owns
// an independent fixture: a real task → achievement → unlock → equip journey.
const USER_NATIVE = "e5000000-0000-4000-8000-000000000001";
await asSuperuser(async () => {
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data)
     values ($1, 'native@focusgate.local', '{"display_name":"Native Reader"}'::jsonb)`,
    [USER_NATIVE],
  );
  await db.query("update public.profiles set timezone = 'UTC' where id = $1", [USER_NATIVE]);
});

await asUser(USER_NATIVE, async () => {
  const task = await db.query(
    `insert into public.tasks
       (user_id, title, category, kind, priority, estimated_minutes,
        required_focus_minutes, rank_domain)
     values ($1, 'Native read task', 'other', 'must_do', 'medium', 30, 0, 'personal')
     returning id`,
    [USER_NATIVE],
  );
  const plan = await db.query(
    `insert into public.daily_plans (user_id, plan_date, status)
     values ($1, current_date, 'draft') returning id`,
    [USER_NATIVE],
  );
  const planTask = await db.query(
    `insert into public.daily_plan_tasks (plan_id, task_id, user_id, kind)
     values ($1, $2, $3, 'must_do') returning id`,
    [plan.rows[0].id, task.rows[0].id, USER_NATIVE],
  );
  await db.query("update public.daily_plan_tasks set completed_at = now() where id = $1", [
    planTask.rows[0].id,
  ]);
});

// The achievements read is what unlocks and grants the cosmetic.
await asUser(USER_NATIVE, async () => {
  await db.query("select public.rpc_get_rank_achievements()");
});

const nativeBadgeUnlock = await asUser(USER_NATIVE, async () => {
  const res = await db.query(
    `select id from public.rank_user_unlocks
      where user_id = $1 and unlock_type = 'badge' limit 1`,
    [USER_NATIVE],
  );
  return res.rows[0]?.id ?? null;
});
await asUser(USER_NATIVE, async () => {
  await db.query("select public.rpc_equip_rank_unlock($1::uuid, 'badge')", [nativeBadgeUnlock]);
});

const nativeEquipped = await asSuperuser(async () => {
  const res = await db.query(
    "select equipped_badge_id, equipped_title_id, updated_at from public.rank_profile_cosmetics where user_id = $1",
    [USER_NATIVE],
  );
  return res.rows[0];
});
const nativeIdentity = await asUser(USER_NATIVE, async () => {
  const res = await db.query("select public.rpc_get_rank_equipped_identity() as res");
  return res.rows[0].res;
});
const nativeTitleShapeOk =
  nativeIdentity?.title === null ||
  (typeof nativeIdentity?.title?.title === "string" && nativeIdentity.title.title.length > 0);
check(
  "rank native reads: identity returns the equipped badge from auth.uid()",
  nativeIdentity?.badge?.title?.length > 0 &&
    typeof nativeIdentity.badge.icon === "string" &&
    typeof nativeIdentity.badge.color === "string" &&
    typeof nativeIdentity.badge.titleVi === "string" &&
    nativeTitleShapeOk,
  JSON.stringify(nativeIdentity),
);

const nativeWritesBefore = await asSuperuser(async () => {
  const res = await db.query(
    `select
       (select count(*)::int from public.rank_xp_ledger) as ledger,
       (select count(*)::int from public.rank_user_achievements where user_id = $1) as achievements,
       (select updated_at from public.rank_profile_cosmetics where user_id = $1) as updated_at`,
    [USER_NATIVE],
  );
  return res.rows[0];
});
await asUser(USER_NATIVE, async () => {
  await db.query("select public.rpc_get_rank_equipped_identity()");
  await db.query("select public.rpc_get_rank_equipped_identity()");
});
const nativeWritesAfter = await asSuperuser(async () => {
  const res = await db.query(
    `select
       (select count(*)::int from public.rank_xp_ledger) as ledger,
       (select count(*)::int from public.rank_user_achievements where user_id = $1) as achievements,
       (select updated_at from public.rank_profile_cosmetics where user_id = $1) as updated_at`,
    [USER_NATIVE],
  );
  return res.rows[0];
});
check(
  "rank native reads: reading the identity twice writes nothing",
  nativeWritesBefore.ledger === nativeWritesAfter.ledger &&
    nativeWritesBefore.achievements === nativeWritesAfter.achievements &&
    String(nativeWritesBefore.updated_at) === String(nativeWritesAfter.updated_at) &&
    nativeEquipped.equipped_badge_id !== null,
  `${JSON.stringify(nativeWritesBefore)} vs ${JSON.stringify(nativeWritesAfter)}`,
);

const nativeRecent = await asUser(USER_NATIVE, async () => {
  const res = await db.query("select public.rpc_get_rank_recent_achievements(5) as res");
  return res.rows[0].res;
});
check(
  "rank native reads: recent unlocks carry the achievement plus its cosmetic",
  Array.isArray(nativeRecent) &&
    nativeRecent.length >= 1 &&
    typeof nativeRecent[0].achievementTitle === "string" &&
    typeof nativeRecent[0].unlockedAt === "string" &&
    typeof nativeRecent[0].xpGranted === "number",
  JSON.stringify(nativeRecent).slice(0, 160),
);

const nativeRecentAfter = await asSuperuser(async () => {
  const res = await db.query(
    "select count(*)::int as n from public.rank_user_achievements where user_id = $1",
    [USER_NATIVE],
  );
  return res.rows[0].n;
});
check(
  "rank native reads: recent unlocks never evaluate or create achievements",
  nativeRecentAfter === nativeWritesAfter.achievements,
  `${nativeRecentAfter}`,
);

const nativeRecentClamped = await asUser(USER_NATIVE, async () => {
  const res = await db.query("select public.rpc_get_rank_recent_achievements(99) as res");
  return res.rows[0].res;
});
check(
  "rank native reads: the recent-unlock limit is clamped to 10",
  Array.isArray(nativeRecentClamped) && nativeRecentClamped.length <= 10,
  `${Array.isArray(nativeRecentClamped) ? nativeRecentClamped.length : "not an array"}`,
);

const nativeMissing = await asUser(USER_RANK_NET, async () => {
  const res = await db.query("select public.rpc_get_rank_equipped_identity() as res");
  return res.rows[0].res;
});
check(
  "rank native reads: a user with nothing equipped gets an explicit empty identity",
  nativeMissing?.badge === null && nativeMissing?.title === null,
  JSON.stringify(nativeMissing),
);

await db.exec("reset role; set role anon;");
await expectError(
  "rank native reads: anon cannot read the equipped identity",
  () => db.query("select public.rpc_get_rank_equipped_identity()"),
  "permission denied",
);
await expectError(
  "rank native reads: anon cannot read recent unlocks",
  () => db.query("select public.rpc_get_rank_recent_achievements(5)"),
  "permission denied",
);
await expectError(
  "rank pure native reads: anon cannot read overview readonly",
  () => db.query("select public.rpc_get_rank_overview_readonly()"),
  "permission denied",
);
await expectError(
  "rank pure native reads: anon cannot read challenges readonly",
  () => db.query("select public.rpc_get_rank_challenges_readonly()"),
  "permission denied",
);
await asSuperuser(async () => undefined);

const USER_PURE_READ = "77777777-8888-4999-8aaa-bbbbbbbbbbbb";
await asSuperuser(async () => {
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data)
     values ($1, 'pure-read@focusgate.local', '{"display_name":"Pure Read"}'::jsonb)
     on conflict (id) do nothing`,
    [USER_PURE_READ],
  );
});

const roBefore = await asSuperuser(async () => {
  const res = await db.query(
    `select
       (select count(*)::int from public.rank_seasons where user_id = $1) as seasons,
       (select count(*)::int from public.rank_quests where user_id = $1) as quests,
       (select count(*)::int from public.rank_bosses where user_id = $1) as bosses,
       (select count(*)::int from public.rank_xp_ledger where user_id = $1) as ledger,
       (select count(*)::int from public.rank_profile_cosmetics where user_id = $1) as cosmetics`,
    [USER_PURE_READ],
  );
  return res.rows[0];
});
const roOv = await asUser(USER_PURE_READ, async () => {
  const res = await db.query("select public.rpc_get_rank_overview_readonly() as res");
  return res.rows[0].res;
});
const roCh = await asUser(USER_PURE_READ, async () => {
  const res = await db.query("select public.rpc_get_rank_challenges_readonly() as res");
  return res.rows[0].res;
});
const roAfter = await asSuperuser(async () => {
  const res = await db.query(
    `select
       (select count(*)::int from public.rank_seasons where user_id = $1) as seasons,
       (select count(*)::int from public.rank_quests where user_id = $1) as quests,
       (select count(*)::int from public.rank_bosses where user_id = $1) as bosses,
       (select count(*)::int from public.rank_xp_ledger where user_id = $1) as ledger,
       (select count(*)::int from public.rank_profile_cosmetics where user_id = $1) as cosmetics`,
    [USER_PURE_READ],
  );
  return res.rows[0];
});
check(
  "rank pure native reads: calling readonly overview and challenges creates no season, quest, boss, ledger or cosmetic row",
  roBefore.seasons === 0 &&
    roAfter.seasons === 0 &&
    roAfter.quests === 0 &&
    roAfter.bosses === 0 &&
    roAfter.ledger === 0 &&
    roAfter.cosmetics === 0 &&
    JSON.stringify(roBefore) === JSON.stringify(roAfter) &&
    roOv?.season === null &&
    roOv?.seasonXp === 0 &&
    Array.isArray(roOv?.domains) &&
    roOv.domains.length === 5 &&
    roCh?.seasonId === "none" &&
    roCh?.boss === null &&
    roCh?.dailyCap === 0,
  `${JSON.stringify(roBefore)} vs ${JSON.stringify(roAfter)}`,
);

// ---------------------------------------------------------------------------
// Cosmetics isolation — rank_profile_cosmetics is per-profile state
// ---------------------------------------------------------------------------
// The fixture is created through the product RPC (clearing a slot still
// materialises the profile's cosmetics row) and confirmed as owner, so the
// cross-user read below is evidence and not an empty-table tautology.
const cosmeticFixture = await asSuperuser(async () => {
  await asUser(USER_A, () =>
    db.query("select public.rpc_equip_rank_unlock(null::uuid, 'badge')"),
  );
  await asUser(USER_B, () =>
    db.query("select public.rpc_equip_rank_unlock(null::uuid, 'title')"),
  );
  const res = await db.query(
    `select
       (select count(*)::int from public.rank_profile_cosmetics where user_id = $1) as user_a,
       (select count(*)::int from public.rank_profile_cosmetics where user_id = $2) as user_b`,
    [USER_A, USER_B],
  );
  return res.rows[0];
});
check(
  "rank cosmetics: both fixture users own a cosmetics row before the isolation check",
  cosmeticFixture.user_a > 0 && cosmeticFixture.user_b > 0,
  JSON.stringify(cosmeticFixture),
);

const cosmeticIsolation = await asSuperuser(() =>
  asUser(USER_A, async () => {
    const own = await db.query(
      "select count(*)::int as n from public.rank_profile_cosmetics where user_id = $1",
      [USER_A],
    );
    const foreign = await db.query(
      "select count(*)::int as n from public.rank_profile_cosmetics where user_id = $1",
      [USER_B],
    );
    const visible = await db.query(
      "select count(*)::int as n from public.rank_profile_cosmetics",
    );
    return {
      own: own.rows[0].n,
      foreign: foreign.rows[0].n,
      visible: visible.rows[0].n,
    };
  }),
);
check(
  "rank cosmetics: user A reads own cosmetics and no other user's cosmetics",
  cosmeticIsolation.own > 0 &&
    cosmeticIsolation.visible === cosmeticIsolation.own &&
    cosmeticIsolation.foreign === 0,
  JSON.stringify(cosmeticIsolation),
);

// ---------------------------------------------------------------------------
// Phase 9 – the deployed Rank security surface (shape checks)
// ---------------------------------------------------------------------------
// These inspect the schema the migrations actually produced, not the GRANT
// statements they contain: RLS on every rank table, a write guard that covers
// DELETE on every guarded table, and the grant boundary between the API roles
// and the internal reward engine.
const rankSecurity = await asSuperuser(async () => {
  const rls = await db.query(
    `select c.relname, c.relrowsecurity
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'rank\\_%'
      order by c.relname`,
  );
  // tgtype bits: 4 = INSERT, 8 = DELETE, 16 = UPDATE. Reading the bits is
  // stable across PostgreSQL versions, unlike parsing pg_get_triggerdef output.
  const guards = await db.query(
    `select c.relname, (t.tgtype & 28) as write_mask
       from pg_trigger t
       join pg_class c on c.oid = t.tgrelid
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and not t.tgisinternal
        and c.relname like 'rank\\_%'
        and position('no_direct_write' in t.tgname) > 0`,
  );
  return { rls: rls.rows, guards: guards.rows };
});

// Compared with the reviewed inventory (scripts/rank-schema-contract.mjs), never
// with a count: a new rank table, a dropped one or disabled RLS fails here.
const rankInventoryDrift = rankInventoryProblems(rankSecurity.rls);
check(
  `rank security: all ${RANK_TABLES.length} rank tables exist with row level security enabled`,
  rankInventoryDrift.length === 0,
  rankInventoryDrift.join("; ") || `${rankSecurity.rls.length} tables`,
);

// rank_quest_templates is deliberately absent: it is a system catalog that is
// already unreadable and unwritable to the API roles (RLS on, no policy, no
// grant), so it needs RLS but not a write guard.
const guardProblems = rankGuardProblems(rankSecurity.guards);
check(
  `rank security: the ${RANK_GUARDED_TABLES.length} guarded rank tables block INSERT, UPDATE and DELETE`,
  guardProblems.length === 0,
  guardProblems.join("; ") || `${rankSecurity.guards.length} guards`,
);

const clientRankRpcSignatures = [
  "public.rpc_ensure_current_rank_season()",
  "public.rpc_get_rank_overview()",
  "public.rpc_get_rank_challenges()",
  "public.rpc_get_rank_achievements()",
  "public.rpc_get_rank_equipped_identity()",
  "public.rpc_get_rank_recent_achievements(integer)",
  "public.rpc_equip_rank_unlock(uuid,text)",
  "public.rpc_get_rank_overview_readonly()",
  "public.rpc_get_rank_challenges_readonly()",
  "public.rpc_set_rank_boss_target(integer)",
  "public.rpc_get_rank_season_recaps()",
  "public.rpc_equip_rank_frame(uuid)",
];
const clientRankGrants = await asSuperuser(async () => {
  const rows = [];
  for (const signature of clientRankRpcSignatures) {
    const res = await db.query(
      `select
         has_function_privilege('authenticated'::name, $1::text, 'execute'::text) as authenticated,
         has_function_privilege('anon'::name, $1::text, 'execute'::text) as anon`,
      [signature],
    );
    rows.push({ signature, ...res.rows[0] });
  }
  return rows;
});
const clientGrantProblems = rankExecuteGrantProblems(clientRankGrants, {
  apiRoleAllowed: true,
});
check(
  "rank security: every client-facing rank RPC is authenticated-only",
  clientGrantProblems.length === 0,
  clientGrantProblems.join("; ") || `${clientRankGrants.length} signatures`,
);

const internalRankSignatures = [
  "public.fn_rank_net_xp(uuid,uuid,text)",
  "public.fn_rank_award_xp(uuid,text,integer,text,uuid,text,jsonb)",
  "public.fn_rank_ensure_season(uuid)",
  "public.fn_rank_ensure_quests(uuid,uuid,text)",
  "public.fn_rank_ensure_boss(uuid,uuid)",
  "public.fn_rank_quest_contribute(uuid,uuid,text,integer)",
  "public.fn_rank_boss_contribute(uuid,uuid,text,integer)",
  "public.fn_rank_evaluate_achievements(uuid)",
  "public.fn_rank_achievement_checkpoint()",
  "public.fn_rank_process_task_completion(uuid,text,uuid,timestamptz)",
  "public.fn_rank_process_focus_completion(uuid,text,uuid,integer,timestamptz)",
];
const internalRankProblems = await asSuperuser(async () => {
  const rows = [];
  for (const signature of internalRankSignatures) {
    const present = await db.query("select to_regprocedure($1::text) is not null as present", [
      signature,
    ]);
    if (present.rows[0].present !== true) {
      rows.push({ signature, present: false, authenticated: false, anon: false });
      continue;
    }
    const res = await db.query(
      `select
         has_function_privilege('authenticated'::name, $1::text, 'execute'::text) as authenticated,
         has_function_privilege('anon'::name, $1::text, 'execute'::text) as anon`,
      [signature],
    );
    rows.push({ signature, ...res.rows[0] });
  }
  return rankExecuteGrantProblems(rows, { apiRoleAllowed: false });
});
check(
  "rank security: the internal reward/evaluation engine is not executable by API roles",
  internalRankProblems.length === 0,
  internalRankProblems.join("; ") || `${internalRankSignatures.length} internal functions`,
);

// Coin wallet security & RPC checks (0034 + 0035)
const coinApplyBlocked = await asSuperuser(async () => {
  const res = await db.query(
    `select
       has_function_privilege('authenticated'::name, 'public.rpc_coin_apply(integer,text,text,text)'::text, 'execute'::text) as authenticated,
       has_function_privilege('anon'::name, 'public.rpc_coin_apply(integer,text,text,text)'::text, 'execute'::text) as anon`,
  );
  return !res.rows[0]?.authenticated && !res.rows[0]?.anon;
});
check("coin security: internal rpc_coin_apply is blocked for API roles", coinApplyBlocked);

await asUser(USER_A, async () => {
  const w = await db.query("select public.rpc_coin_wallet_get() as r");
  check("coin wallet: user A initializes with default 25 coins", w.rows[0]?.r?.balance === 25);

  const act1 = await db.query(
    "select public.rpc_coin_claim_activity('quick_play', 'qp-1', 'verify-qp-1', null) as r",
  );
  check("coin activity: quick_play awards +10 coins", act1.rows[0]?.r?.coinsEarned === 10 && act1.rows[0]?.r?.balance === 35);

  const actDup = await db.query(
    "select public.rpc_coin_claim_activity('quick_play', 'qp-1', 'verify-qp-1', null) as r",
  );
  check("coin activity: idempotency prevents duplicate award", actDup.rows[0]?.r?.applied === false && actDup.rows[0]?.r?.balance === 35);
});

// Tài Xỉu dice integrity (0036): the three faces are the round. The stored total, the
// side and the payout must all derive from them, or the player sees one outcome in the
// dish and is paid for another.
const diceRound = await asUser(USER_A, async () => {
  const started = await db.query("select public.rpc_tai_xiu_start() as r");
  const roundId = started.rows[0]?.r?.roundId;
  const stored = await db.query(
    "select dice, total, result from public.tai_xiu_rounds where id = $1",
    [roundId],
  );
  const row = stored.rows[0] ?? {};
  const faces = Array.isArray(row.dice) ? row.dice : [];
  const faceSum = faces.reduce((total, die) => total + die, 0);
  check("tai xiu: a round starts with three dice", typeof roundId === "string");
  check(
    "tai xiu: every stored face is a real die face",
    faces.length === 3 && faces.every((die) => die >= 1 && die <= 6),
    JSON.stringify(faces),
  );
  check(
    "tai xiu: the stored total equals the sum of the faces",
    row.total === faceSum,
    `total=${row.total} faces=${JSON.stringify(faces)}`,
  );
  check(
    "tai xiu: the stored side follows the total",
    row.result === (faceSum >= 11 ? "tai" : "xiu"),
    `${row.result} / ${faceSum}`,
  );
  return { roundId, faces, faceSum, result: row.result };
});

await asSuperuser(async () => {
  await expectError(
    "tai xiu: a stored side cannot contradict its own dice",
    () =>
      db.query(
        "update public.tai_xiu_rounds set result = case when result = 'tai' then 'xiu' else 'tai' end where id = $1",
        [diceRound.roundId],
      ),
    "check constraint",
  );
  await expectError(
    "tai xiu: a stored total cannot contradict its own dice",
    () => db.query("update public.tai_xiu_rounds set total = total + 1 where id = $1", [diceRound.roundId]),
    "check constraint",
  );
  await expectError(
    "tai xiu: an impossible face is rejected",
    () =>
      db.query(
        "update public.tai_xiu_rounds set dice = array[7,1,1]::smallint[], total = 9 where id = $1",
        [diceRound.roundId],
      ),
    "check constraint",
  );
  // Past the 15s lock so the round can be settled.
  await db.query("update public.tai_xiu_rounds set opens_at = now() - interval '1 second' where id = $1", [
    diceRound.roundId,
  ]);
});

const afterWin = await asUser(USER_A, async () => {
  const before = await db.query("select public.rpc_coin_wallet_get() as r");
  const wonBet = await db.query("select public.rpc_tai_xiu_bet($1, $2, 1, 'verify-tx-win') as r", [
    diceRound.roundId,
    diceRound.result,
  ]);
  const won = wonBet.rows[0]?.r ?? {};
  check(
    "tai xiu: the winning side is paid from the faces",
    won.total === diceRound.faceSum &&
      won.result === diceRound.result &&
      won.won === true &&
      won.payout === 2 &&
      won.net === 1,
    JSON.stringify(won),
  );
  check(
    "tai xiu: the wallet moves by the net amount",
    won.balance === before.rows[0]?.r?.balance + 1,
    `balance=${won.balance} before=${before.rows[0]?.r?.balance}`,
  );
  return won.balance;
});

const secondDice = await asUser(USER_A, async () => {
  const second = await db.query("select public.rpc_tai_xiu_start() as r");
  const id = second.rows[0]?.r?.roundId;
  const row = await db.query("select result from public.tai_xiu_rounds where id = $1", [id]);
  return { id, losingSide: row.rows[0]?.result === "tai" ? "xiu" : "tai" };
});

await asSuperuser(() =>
  db.query("update public.tai_xiu_rounds set opens_at = now() - interval '1 second' where id = $1", [
    secondDice.id,
  ]),
);

await asUser(USER_A, async () => {
  const lostBet = await db.query("select public.rpc_tai_xiu_bet($1, $2, 5, 'verify-tx-loss') as r", [
    secondDice.id,
    secondDice.losingSide,
  ]);
  const lost = lostBet.rows[0]?.r ?? {};
  check(
    "tai xiu: the wrong side loses exactly the stake",
    lost.won === false && lost.payout === 0 && lost.net === -5 && lost.balance === afterWin - 5,
    JSON.stringify(lost),
  );
});

// ---------------------------------------------------------------------------
// Reward shop: đổi xu lấy món ngoài đời (migration 0037)
// ---------------------------------------------------------------------------

const rewardInitial = await asUser(USER_A, async () => {
  const res = await db.query("select public.rpc_reward_shop_get() as r");
  const shop = res.rows[0]?.r ?? {};
  check(
    "reward shop: defaults to 1 xu = 1đ with an empty catalog",
    shop.coinsPerVnd === 1 && Array.isArray(shop.items) && shop.items.length === 0,
    JSON.stringify(shop).slice(0, 120),
  );
  check(
    "reward shop: stats start at zero",
    shop.stats?.coinsSpent === 0 && shop.stats?.vndSpent === 0 && shop.stats?.boughtCount === 0,
    JSON.stringify(shop.stats),
  );
  const added = await db.query(
    "select public.rpc_reward_shop_upsert_item(null, 'Snack Oishi', '🍿', 'snack', 5000) as r",
  );
  const item = added.rows[0]?.r ?? {};
  check(
    "reward shop: an item priced 5.000đ costs 5.000 xu",
    item.priceVnd === 5000 && item.title === "Snack Oishi" && Boolean(item.id),
    JSON.stringify(item),
  );
  return item.id;
});

await asUser(USER_A, async () => {
  await expectError(
    "reward shop: a price of 0 is rejected",
    () => db.query("select public.rpc_reward_shop_upsert_item(null, 'Free', '🎁', 'other', 0) as r"),
    "invalid_price",
  );
  await expectError(
    "reward shop: the client cannot write the catalog directly",
    () =>
      db.query(
        "insert into public.reward_shop_items (user_id, title, price_vnd) values ($1, 'Hack', 1)",
        [USER_A],
      ),
    "permission denied",
  );
  const shop = (await db.query("select public.rpc_reward_shop_get() as r")).rows[0]?.r ?? {};
  check(
    "reward shop: the catalog exposes the derived coin price",
    shop.items?.[0]?.coins === 5000 && shop.items?.[0]?.priceVnd === 5000,
    JSON.stringify(shop.items?.[0]),
  );
});

// Wallet with 100 xu cannot afford the snack.
await asSuperuser(() =>
  db.query("update public.coin_wallets set balance = 100 where user_id = $1", [USER_A]),
);
await asUser(USER_A, async () => {
  await expectError(
    "reward shop: redeeming without enough xu is refused",
    () => db.query("select public.rpc_reward_shop_redeem($1, 'verify-reward-poor') as r", [rewardInitial]),
    "insufficient_coins",
  );
});

// Give user A enough xu for the snack, then redeem it for real.
await asSuperuser(() =>
  db.query("update public.coin_wallets set balance = 10000 where user_id = $1", [USER_A]),
);

const rewardRedeem = await asUser(USER_A, async () => {
  const res = await db.query("select public.rpc_reward_shop_redeem($1, 'verify-reward-1') as r", [
    rewardInitial,
  ]);
  const out = res.rows[0]?.r ?? {};
  check(
    "reward shop: redeeming takes exactly the coin price and opens a claim",
    out.applied === true &&
      out.coinsCharged === 5000 &&
      out.balance === 5000 &&
      out.redemption?.status === "open" &&
      out.redemption?.priceVnd === 5000,
    JSON.stringify(out).slice(0, 200),
  );
  const replay = (await db.query("select public.rpc_reward_shop_redeem($1, 'verify-reward-1') as r", [
    rewardInitial,
  ])).rows[0]?.r ?? {};
  check(
    "reward shop: replaying the same key never debits twice",
    replay.applied === false &&
      replay.balance === 5000 &&
      replay.redemption?.id === out.redemption?.id,
    JSON.stringify(replay).slice(0, 160),
  );
  const ledger = await db.query(
    "select count(*)::int as n from public.coin_ledger where user_id = $1 and reason = 'reward_redeem'",
    [USER_A],
  );
  check("reward shop: the debit lands in the coin ledger", ledger.rows[0]?.n === 1, `n=${ledger.rows[0]?.n}`);
  return out.redemption?.id;
});

await asUser(USER_A, async () => {
  const bought = (await db.query("select public.rpc_reward_shop_mark_bought($1) as r", [rewardRedeem]))
    .rows[0]?.r ?? {};
  check(
    "reward shop: marking the item bought closes the claim",
    bought.applied === true &&
      bought.redemption?.status === "bought" &&
      typeof bought.redemption?.boughtAtMs === "number",
    JSON.stringify(bought).slice(0, 160),
  );
  await expectError(
    "reward shop: a bought claim cannot be cancelled for a refund",
    () => db.query("select public.rpc_reward_shop_cancel($1, 'changed mind') as r", [rewardRedeem]),
    "redemption_already_bought",
  );
});

const rewardSecond = await asUser(USER_A, async () => {
  const added = (await db.query(
    "select public.rpc_reward_shop_upsert_item(null, 'Trà sữa', '🧋', 'drink', 1000) as r",
  )).rows[0]?.r ?? {};
  const out = (await db.query("select public.rpc_reward_shop_redeem($1, 'verify-reward-2') as r", [
    added.id,
  ])).rows[0]?.r ?? {};
  const cancelled = (await db.query("select public.rpc_reward_shop_cancel($1, 'thôi') as r", [
    out.redemption?.id,
  ])).rows[0]?.r ?? {};
  check(
    "reward shop: cancelling refunds the exact amount once",
    cancelled.applied === true &&
      cancelled.refunded === 1000 &&
      cancelled.balance === out.balance + 1000 &&
      cancelled.redemption?.status === "cancelled",
    JSON.stringify(cancelled).slice(0, 200),
  );
  const again = (await db.query("select public.rpc_reward_shop_cancel($1, 'thôi') as r", [
    out.redemption?.id,
  ])).rows[0]?.r ?? {};
  check(
    "reward shop: a second cancel cannot mint extra coins",
    again.applied === false && again.refunded === 0 && again.balance === cancelled.balance,
    JSON.stringify(again).slice(0, 160),
  );
  const refunds = await db.query(
    "select count(*)::int as n from public.coin_ledger where user_id = $1 and reason = 'reward_refund'",
    [USER_A],
  );
  check("reward shop: the refund lands in the coin ledger", refunds.rows[0]?.n === 1, `n=${refunds.rows[0]?.n}`);
  return out.redemption?.id;
});

await asUser(USER_A, async () => {
  const ratio = (await db.query("select public.rpc_reward_shop_set_ratio(2) as r")).rows[0]?.r ?? {};
  check("reward shop: the exchange ratio can be tightened", ratio.coinsPerVnd === 2, JSON.stringify(ratio));
  const shop = (await db.query("select public.rpc_reward_shop_get() as r")).rows[0]?.r ?? {};
  const snack = (shop.items ?? []).find((entry) => entry.title === "Snack Oishi");
  check(
    "reward shop: 1 xu = 2đ halves the coin price (rounded up)",
    snack?.coins === 2500,
    JSON.stringify(snack),
  );
  const rounded = (await db.query(
    "select public.rpc_reward_shop_upsert_item(null, 'Kẹo', '🍬', 'snack', 5001) as r",
  )).rows[0]?.r ?? {};
  const shopAgain = (await db.query("select public.rpc_reward_shop_get() as r")).rows[0]?.r ?? {};
  const candy = (shopAgain.items ?? []).find((entry) => entry.id === rounded.id);
  check("reward shop: tiny prices round up, never to zero", candy?.coins === 2501, JSON.stringify(candy));
  await db.query("select public.rpc_reward_shop_set_ratio(1) as r");
  await db.query("select public.rpc_reward_shop_archive_item($1, true) as r", [rounded.id]);
  const hidden = (await db.query("select public.rpc_reward_shop_get() as r")).rows[0]?.r ?? {};
  check(
    "reward shop: archived items disappear from the catalog but stay in receipts",
    !(hidden.items ?? []).some((entry) => entry.id === rounded.id) && hidden.recentClaims.length >= 2,
    JSON.stringify({ items: hidden.items?.length, recent: hidden.recentClaims?.length }),
  );
});

await asUser(USER_B, async () => {
  const shop = (await db.query("select public.rpc_reward_shop_get() as r")).rows[0]?.r ?? {};
  const rows = await db.query("select count(*)::int as n from public.reward_redemptions");
  check(
    "RLS: another account sees an empty shop",
    (shop.items ?? []).length === 0 &&
      shop.stats?.coinsSpent === 0 &&
      rows.rows[0]?.n === 0,
    JSON.stringify({ items: shop.items?.length, rows: rows.rows[0]?.n }),
  );
});

// ---------------------------------------------------------------------------
// Energy check-in security and reward regression.
// ---------------------------------------------------------------------------
const ENERGY_USER = USER_B;
const energyToday = await asSuperuser(async () => {
  const rows = await db.query("select (now() at time zone 'UTC')::date::text as d");
  return rows.rows[0].d;
});

await expectError(
  "energy: direct insert is revoked",
  () => asUser(ENERGY_USER, () => db.query(
    "insert into public.energy_checkins (user_id, local_date, energy_level) values ($1, $2, 'high')",
    [ENERGY_USER, energyToday],
  )),
  "permission denied",
);
await expectError(
  "energy: direct update is revoked",
  () => asUser(ENERGY_USER, () => db.query(
    "update public.energy_checkins set energy_level = 'low' where user_id = $1",
    [ENERGY_USER],
  )),
  "permission denied",
);

await asUser(ENERGY_USER, async () => {
  const walletBeforeRows = await db.query("select balance from public.coin_wallets where user_id = $1", [ENERGY_USER]);
  const walletBefore = walletBeforeRows.rows[0]?.balance ?? 0;
  const first = await db.query(
    "select public.rpc_energy_checkin_set_and_reward($1::date, 'high') as r",
    [energyToday],
  );
  const firstResult = first.rows[0].r;
  check(
    "energy: first check-in applies 8 coins exactly once",
    firstResult.rewardApplied === true &&
      firstResult.coinsEarned === 8 &&
      firstResult.balance === walletBefore + 8,
    JSON.stringify(firstResult),
  );
  check(
    "energy: first check-in stores the server date",
    firstResult.localDate === energyToday,
    JSON.stringify(firstResult),
  );

  const levelRows = await db.query(
    "select energy_level from public.energy_checkins where user_id = $1 and local_date = $2",
    [ENERGY_USER, energyToday],
  );
  check("energy: first check-in stores the selected level", levelRows.rows[0]?.energy_level === "high", JSON.stringify(levelRows.rows[0] ?? {}));

  const ledgerRows = await db.query(
    "select count(*)::int as n from public.coin_ledger where user_id = $1 and reason = 'checkin_bonus'",
    [ENERGY_USER],
  );
  check("energy: first check-in creates exactly one ledger entry", ledgerRows.rows[0].n === 1, `rows=${ledgerRows.rows[0].n}`);

  const updated = await db.query(
    "select public.rpc_energy_checkin_set_and_reward($1::date, 'low') as r",
    [energyToday],
  );
  const updateResult = updated.rows[0].r;
  check(
    "energy: same-day update changes level without another reward",
    updateResult.rewardApplied === false &&
      updateResult.coinsEarned === 0 &&
      updateResult.balance === firstResult.balance,
    JSON.stringify(updateResult),
  );

  const updatedLevel = await db.query(
    "select energy_level from public.energy_checkins where user_id = $1 and local_date = $2",
    [ENERGY_USER, energyToday],
  );
  check("energy: same-day update persists the new level", updatedLevel.rows[0]?.energy_level === "low", JSON.stringify(updatedLevel.rows[0] ?? {}));

  const ledgerAfterUpdate = await db.query(
    "select count(*)::int as n from public.coin_ledger where user_id = $1 and reason = 'checkin_bonus'",
    [ENERGY_USER],
  );
  check("energy: retrying the same day does not create a second ledger entry", ledgerAfterUpdate.rows[0].n === 1, `rows=${ledgerAfterUpdate.rows[0].n}`);

  const history = await db.query("select public.rpc_energy_checkin_history(7) as r");
  const historyRows = history.rows[0].r ?? [];
  check(
    "energy: history returns only the owner's current-day record",
    Array.isArray(historyRows) && historyRows.length === 1 && historyRows[0].localDate === energyToday,
    JSON.stringify(historyRows),
  );
});

await expectError(
  "energy: past date is rejected",
  () => asUser(ENERGY_USER, () => db.query(
    "select public.rpc_energy_checkin_set_and_reward(($1::date - 1), 'medium')",
    [energyToday],
  )),
  "invalid_local_date",
);
await expectError(
  "energy: future date is rejected",
  () => asUser(ENERGY_USER, () => db.query(
    "select public.rpc_energy_checkin_set_and_reward(($1::date + 1), 'medium')",
    [energyToday],
  )),
  "invalid_local_date",
);

await expectError(
  "energy: generic activity claim rejects checkin_bonus",
  () => asUser(ENERGY_USER, () => db.query(
    "select public.rpc_coin_claim_activity('checkin_bonus', 'energy_checkin:test', 'energy-bypass-key', 8)",
  )),
  "checkin_bonus_requires_energy_checkin",
);

await asUser(ENERGY_USER, async () => {
  const walletBeforeRows = await db.query("select balance from public.coin_wallets where user_id = $1", [ENERGY_USER]);
  const walletBefore = walletBeforeRows.rows[0]?.balance ?? 0;
  const otherReward = await db.query(
    "select public.rpc_coin_claim_activity('health_goal', 'health:test', 'health-key-001', null) as r",
  );
  const otherResult = otherReward.rows[0].r;
  check(
    "energy: unrelated activity rewards still work",
    otherResult.applied === true && otherResult.balance === walletBefore + 20,
    JSON.stringify(otherResult),
  );
});

await asUser(USER_A, async () => {
  const rows = await db.query("select count(*)::int as n from public.energy_checkins where user_id = $1", [ENERGY_USER]);
  check("energy RLS: another user cannot read the owner's energy check-ins", rows.rows[0].n === 0, `visible=${rows.rows[0].n}`);
});

await db.exec("reset role; set role anon;");
await expectError(
  "energy: anonymous users cannot check in",
  () => db.query("select public.rpc_energy_checkin_set_and_reward($1::date, 'low')", [energyToday]),
  "permission denied",
);
await db.exec("reset role;");

// ---------------------------------------------------------------------------
// Discover Suite – Time Capsules (0047).
// Uses a fresh account so no earlier sessions can affect progress totals.
// ---------------------------------------------------------------------------
const DISCOVER_USER = "d15c0e00-0000-4000-8000-000000000047";
await asSuperuser(async () => {
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data)
     values ($1, 'discover@example.com', '{"display_name":"Discover Tester"}'::jsonb)
     on conflict (id) do nothing`,
    [DISCOVER_USER],
  );
});
const discoverDeviceRow = await asSuperuser(() =>
  db.query(
    `insert into public.devices (user_id, name, platform)
     values ($1, 'Discover PC', 'web') returning id`,
    [DISCOVER_USER],
  ),
);
const discoverDevice = discoverDeviceRow.rows[0].id;
const discoverTzRow = await db.query(
  "select timezone from public.profiles where id = $1",
  [DISCOVER_USER],
);
const discoverTz = discoverTzRow.rows[0]?.timezone ?? "UTC";
const discoverToday = (
  await db.query("select (now() at time zone $1)::date::text as d", [discoverTz])
).rows[0].d;
const addDateDays = (dateText, days) => {
  const date = new Date(`${dateText}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

await expectError(
  "time capsule: direct insert is revoked",
  () => asUser(DISCOVER_USER, () => db.query(
    `insert into public.time_capsules (user_id, body, unlock_kind, unlock_date, timezone)
     values ($1, 'A private letter that should never be inserted directly', 'date', $2::date, 'UTC')`,
    [DISCOVER_USER, addDateDays(discoverToday, 7)],
  )),
  "permission denied",
);
await expectError(
  "time capsule: direct select is revoked",
  () => asUser(DISCOVER_USER, () => db.query("select id from public.time_capsules")),
  "permission denied",
);

await asUser(DISCOVER_USER, async () => {
  const invalidSamples = [
    ["short body", "too short", "date", addDateDays(discoverToday, 7), null, "invalid_capsule_body"],
    ["today unlock", "A valid length letter for today that is not allowed", "date", discoverToday, null, "invalid_unlock_date"],
    ["past unlock", "A valid length letter for yesterday that is not allowed", "date", addDateDays(discoverToday, -1), null, "invalid_unlock_date"],
    ["too far unlock", "A valid length letter beyond the two year limit", "date", addDateDays(discoverToday, 731), null, "invalid_unlock_date"],
    ["bad focus target low", "A valid length letter with an invalid focus target", "focus_minutes", null, 29, "invalid_focus_target"],
    ["bad focus target high", "A valid length letter with an invalid focus target", "focus_minutes", null, 5001, "invalid_focus_target"],
    ["mismatched condition", "A valid length letter with two unlock conditions", "date", addDateDays(discoverToday, 7), 60, "invalid_unlock_condition"],
  ];
  for (const [label, body, kind, unlockDate, target, expected] of invalidSamples) {
    await expectError(
      `time capsule: rejects ${label}`,
      () => db.query(
        "select public.rpc_create_time_capsule($1::text, $2::text, $3::date, $4::int)",
        [body, kind, unlockDate, target],
      ),
      expected,
    );
  }
});

let dateCapsuleId;
let focusCapsuleId;
const dateCapsuleBody = "Ngày mai mình sẽ mở lá thư này và nhớ vì sao mình bắt đầu.";
const focusCapsuleBody = "Sau 60 phút tập trung hợp lệ, hãy đọc lại lá thư này thật chậm.";
const dateUnlock = addDateDays(discoverToday, 3);

await asUser(DISCOVER_USER, async () => {
  const created = await db.query(
    "select public.rpc_create_time_capsule($1::text, 'date', $2::date, null) as r",
    [dateCapsuleBody, dateUnlock],
  );
  const capsule = created.rows[0].r;
  dateCapsuleId = capsule.id;
  check(
    "time capsule: creates a sealed date capsule with snapshot timezone",
    capsule.state === "sealed" &&
      capsule.unlockKind === "date" &&
      capsule.unlockDate === dateUnlock &&
      capsule.timezone === discoverTz &&
      capsule.openedAt === null &&
      !("body" in capsule),
    JSON.stringify(capsule),
  );
});

await expectError(
  "time capsule: opening before unlock date is refused",
  () => asUser(DISCOVER_USER, () => db.query(
    "select public.rpc_open_time_capsule($1::uuid)",
    [dateCapsuleId],
  )),
  "time_capsule_locked",
);

await asUser(USER_A, async () => {
  const list = (await db.query("select public.rpc_list_time_capsules() as r")).rows[0].r ?? {};
  check(
    "time capsule RLS: another user never sees the owner's capsules",
    Array.isArray(list.capsules) && list.capsules.length === 0,
    JSON.stringify(list),
  );
  await expectError(
    "time capsule RLS: another user cannot open the owner's capsule",
    () => db.query("select public.rpc_open_time_capsule($1::uuid)", [dateCapsuleId]),
    "time_capsule_not_found",
  );
  await expectError(
    "time capsule RLS: another user cannot delete the owner's capsule",
    () => db.query("select public.rpc_delete_time_capsule($1::uuid)", [dateCapsuleId]),
    "time_capsule_not_found",
  );
});

await asSuperuser(() =>
  db.query("update public.time_capsules set unlock_date = $2::date where id = $1", [
    dateCapsuleId,
    discoverToday,
  ]),
);

let dateOpenedAt;
await asUser(DISCOVER_USER, async () => {
  const opened = await db.query("select public.rpc_open_time_capsule($1::uuid) as r", [dateCapsuleId]);
  const capsule = opened.rows[0].r;
  dateOpenedAt = capsule.openedAt;
  check(
    "time capsule: opens once the local unlock date arrives and returns the body",
    capsule.state === "opened" &&
      capsule.body === dateCapsuleBody &&
      typeof capsule.openedAt === "string",
    JSON.stringify({ state: capsule.state, openedAt: capsule.openedAt, hasBody: Boolean(capsule.body) }),
  );
  const reopened = await db.query("select public.rpc_open_time_capsule($1::uuid) as r", [dateCapsuleId]);
  check(
    "time capsule: reopening is idempotent and keeps the original openedAt",
    reopened.rows[0].r.openedAt === dateOpenedAt && reopened.rows[0].r.body === dateCapsuleBody,
    JSON.stringify({ first: dateOpenedAt, second: reopened.rows[0].r.openedAt }),
  );
});

await asUser(DISCOVER_USER, async () => {
  const created = await db.query(
    "select public.rpc_create_time_capsule($1::text, 'focus_minutes', null, 60) as r",
    [focusCapsuleBody],
  );
  focusCapsuleId = created.rows[0].r.id;
  check(
    "time capsule: creates a sealed focus-minutes capsule",
    created.rows[0].r.state === "sealed" &&
      created.rows[0].r.targetFocusMinutes === 60 &&
      created.rows[0].r.currentFocusMinutes === 0,
    JSON.stringify(created.rows[0].r),
  );
});

await expectError(
  "time capsule: focus capsule stays locked before enough minutes",
  () => asUser(DISCOVER_USER, () => db.query(
    "select public.rpc_open_time_capsule($1::uuid)",
    [focusCapsuleId],
  )),
  "time_capsule_locked",
);

// Simulate an older capsule so focus sessions can be inserted after its seal.
await asSuperuser(() =>
  db.query("update public.time_capsules set created_at = now() - interval '3 hours' where id = $1", [
    focusCapsuleId,
  ]),
);

const insertDiscoverSession = async (clientId, startedExpr, endedExpr, actualMinutes) => {
  await asSuperuser(() =>
    db.query(
      `insert into public.focus_sessions
         (user_id, device_id, client_id, mode, planned_minutes, actual_minutes,
          status, started_at, ended_at)
       values ($1, $2, $3, 'pomodoro_25_5', 60, $4, 'completed',
               now() + $5::interval, now() + $6::interval)`,
      [DISCOVER_USER, discoverDevice, clientId, actualMinutes, startedExpr, endedExpr],
    ),
  );
};

// Session sealed BEFORE the capsule started must never count.
await insertDiscoverSession("discover-before-cap", "-5 hours", "-4 hours 15 minutes", 45);
// Two valid sessions worth 55 minutes after the capsule was sealed.
await insertDiscoverSession("discover-after-30", "-2 hours", "-90 minutes", 30);
await insertDiscoverSession("discover-after-25", "-80 minutes", "-55 minutes", 25);
// Completed but invalid session (actual_minutes = 0): must not count.
await insertDiscoverSession("discover-invalid-0", "-50 minutes", "-45 minutes", 0);

await asUser(DISCOVER_USER, async () => {
  const listed = (await db.query("select public.rpc_list_time_capsules() as r")).rows[0].r ?? {};
  const focusEntry = (listed.capsules ?? []).find((entry) => entry.id === focusCapsuleId);
  check(
    "time capsule: list shows progress, excludes pre-seal/invalid sessions, and never leaks body",
    focusEntry &&
      focusEntry.state === "sealed" &&
      focusEntry.currentFocusMinutes === 55 &&
      !("body" in focusEntry) &&
      !JSON.stringify(listed).includes(focusCapsuleBody),
    JSON.stringify(focusEntry),
  );
  const dateEntry = (listed.capsules ?? []).find((entry) => entry.id === dateCapsuleId);
  check(
    "time capsule: opened entries stay listed without body",
    dateEntry && dateEntry.state === "opened" && !("body" in dateEntry),
    JSON.stringify(dateEntry),
  );
});

await expectError(
  "time capsule: 55/60 focus minutes is still locked",
  () => asUser(DISCOVER_USER, () => db.query(
    "select public.rpc_open_time_capsule($1::uuid)",
    [focusCapsuleId],
  )),
  "time_capsule_locked",
);

// One more valid session pushes past the 60-minute target.
await insertDiscoverSession("discover-after-30-more", "-30 minutes", "-5 minutes", 25);

await asUser(DISCOVER_USER, async () => {
  const listed = (await db.query("select public.rpc_list_time_capsules() as r")).rows[0].r ?? {};
  const focusEntry = (listed.capsules ?? []).find((entry) => entry.id === focusCapsuleId);
  check(
    "time capsule: reaches ready state once verified focus minutes hit the target",
    focusEntry && focusEntry.state === "ready" && focusEntry.currentFocusMinutes === 60,
    JSON.stringify(focusEntry),
  );
  const opened = await db.query("select public.rpc_open_time_capsule($1::uuid) as r", [focusCapsuleId]);
  check(
    "time capsule: opens the focus capsule and reveals the letter",
    opened.rows[0].r.state === "opened" && opened.rows[0].r.body === focusCapsuleBody,
    JSON.stringify({ state: opened.rows[0].r.state, hasBody: Boolean(opened.rows[0].r.body) }),
  );
  const deleted = await db.query("select public.rpc_delete_time_capsule($1::uuid) as r", [dateCapsuleId]);
  check("time capsule: owner can delete a capsule", deleted.rows[0].r.deleted === true);
  const remaining = (await db.query("select public.rpc_list_time_capsules() as r")).rows[0].r ?? {};
  check(
    "time capsule: deleted capsule disappears from the list",
    (remaining.capsules ?? []).every((entry) => entry.id !== dateCapsuleId),
    `remaining=${(remaining.capsules ?? []).length}`,
  );
  await expectError(
    "time capsule: deleting an already deleted capsule fails cleanly",
    () => db.query("select public.rpc_delete_time_capsule($1::uuid)", [dateCapsuleId]),
    "time_capsule_not_found",
  );
});

await db.exec("reset role; set role anon;");
await expectError(
  "time capsule: anonymous users cannot create capsules",
  () => db.query(
    "select public.rpc_create_time_capsule($1::text, 'date', $2::date, null)",
    [dateCapsuleBody, addDateDays(discoverToday, 7)],
  ),
  "permission denied",
);
await expectError(
  "time capsule: anonymous users cannot list capsules",
  () => db.query("select public.rpc_list_time_capsules()"),
  "permission denied",
);
await db.exec("reset role;");

// ---------------------------------------------------------------------------
// Discover Suite – Victory Jar (0048).
// ---------------------------------------------------------------------------
let jarNoteOneId;
let jarNoteTwoId;
let jarNoteThreeId;
let lastJarDrawnId = null;

await expectError(
  "victory jar: direct insert is revoked",
  () => asUser(USER_B, () => db.query(
    "insert into public.victory_jar_entries (user_id, body) values ($1, 'Direct note')",
    [USER_B],
  )),
  "permission denied",
);
await expectError(
  "victory jar: direct select is revoked",
  () => asUser(USER_B, () => db.query("select id from public.victory_jar_entries")),
  "permission denied",
);

// Fixtures above completed plan tasks, and migration 0055 saves every completed
// task into the jar. Reset the jar so the empty-jar checks below start clean.
await asSuperuser(() => db.query("delete from public.victory_jar_entries"));

await asUser(USER_A, async () => {
  const emptyDraw = await db.query("select public.rpc_draw_victory_note() as r");
  check("victory jar: drawing from an empty jar returns null", emptyDraw.rows[0].r === null, JSON.stringify(emptyDraw.rows[0].r));
});

await asUser(USER_B, async () => {
  await expectError(
    "victory jar: rejects empty or whitespace-only note",
    () => db.query("select public.rpc_add_victory_note($1::text)", ["   "]),
    "invalid_victory_note_body",
  );
  await expectError(
    "victory jar: rejects notes longer than 280 characters",
    () => db.query("select public.rpc_add_victory_note($1::text)", ["x".repeat(281)]),
    "invalid_victory_note_body",
  );

  const note1 = await db.query(
    "select public.rpc_add_victory_note($1::text) as r",
    ["  Hôm nay mình đã bắt đầu dù rất lười  "],
  );
  jarNoteOneId = note1.rows[0].r.id;
  check(
    "victory jar: add trims the note and returns a fresh entry",
    note1.rows[0].r.body === "Hôm nay mình đã bắt đầu dù rất lười" &&
      note1.rows[0].r.isPinned === false &&
      note1.rows[0].r.drawCount === 0 &&
      note1.rows[0].r.lastDrawnAt === null,
    JSON.stringify(note1.rows[0].r),
  );
  const note2 = await db.query(
    "select public.rpc_add_victory_note($1::text) as r",
    ["Dậy đúng giờ và không snooze"],
  );
  jarNoteTwoId = note2.rows[0].r.id;
  const note3 = await db.query(
    "select public.rpc_add_victory_note($1::text) as r",
    ["Xong báo cáo trước hạn"],
  );
  jarNoteThreeId = note3.rows[0].r.id;

  const pinned = await db.query("select public.rpc_toggle_victory_pin($1::uuid) as r", [jarNoteOneId]);
  check("victory jar: pin toggles on", pinned.rows[0].r.isPinned === true, JSON.stringify(pinned.rows[0].r));
  const listed = (await db.query("select public.rpc_list_victory_notes() as r")).rows[0].r ?? {};
  check(
    "victory jar: list returns own notes pinned first",
    (listed.notes ?? []).length === 3 &&
      listed.notes[0].id === jarNoteOneId &&
      listed.notes[0].isPinned === true,
    JSON.stringify(listed.notes?.map((n) => ({ id: n.id, pinned: n.isPinned }))),
  );

  let previousId = null;
  let avoidedRepeat = true;
  let drawIncrements = true;
  const counts = new Map();
  for (let i = 0; i < 12; i += 1) {
    const drawn = (await db.query("select public.rpc_draw_victory_note() as r")).rows[0].r;
    if (!drawn || typeof drawn.id !== "string") {
      avoidedRepeat = false;
      break;
    }
    if (previousId && drawn.id === previousId) avoidedRepeat = false;
    if (previousId) {
      const prior = (await db.query(
        "select public.rpc_list_victory_notes() as r",
      )).rows[0].r.notes.find((n) => n.id === drawn.id);
      const expected = (counts.get(drawn.id) ?? 0) + 1;
      if (!prior || prior.drawCount < expected) drawIncrements = false;
      counts.set(drawn.id, expected);
    }
    previousId = drawn.id;
  }
  check("victory jar: draw never repeats the immediately previous note", avoidedRepeat, `last=${previousId}`);
  check("victory jar: draw records lastDrawnAt and increments drawCount", drawIncrements, "see counts");
  lastJarDrawnId = previousId;

  const unpinned = await db.query("select public.rpc_toggle_victory_pin($1::uuid) as r", [jarNoteOneId]);
  check("victory jar: pin toggles back off", unpinned.rows[0].r.isPinned === false);
});

const lastDrawn = (await asSuperuser(() => db.query(
  "select last_drawn_at, draw_count from public.victory_jar_entries where id = $1",
  [lastJarDrawnId],
))).rows[0];
check(
  "victory jar: every draw selects one of the owner's notes",
  [jarNoteOneId, jarNoteTwoId, jarNoteThreeId].includes(lastJarDrawnId) &&
    lastDrawn?.last_drawn_at != null &&
    lastDrawn?.draw_count >= 1,
  JSON.stringify(lastDrawn ?? {}),
);

await asUser(USER_A, async () => {
  const listed = (await db.query("select public.rpc_list_victory_notes() as r")).rows[0].r ?? {};
  check(
    "victory jar RLS: another user sees an empty jar",
    Array.isArray(listed.notes) && listed.notes.length === 0,
    JSON.stringify(listed),
  );
  await expectError(
    "victory jar RLS: another user cannot pin the owner's note",
    () => db.query("select public.rpc_toggle_victory_pin($1::uuid)", [jarNoteTwoId]),
    "victory_note_not_found",
  );
  await expectError(
    "victory jar RLS: another user cannot delete the owner's note",
    () => db.query("select public.rpc_delete_victory_note($1::uuid)", [jarNoteTwoId]),
    "victory_note_not_found",
  );
});

await asUser(USER_B, async () => {
  const deleted = await db.query("select public.rpc_delete_victory_note($1::uuid) as r", [jarNoteThreeId]);
  check("victory jar: owner can delete a note", deleted.rows[0].r.deleted === true);
  const listed = (await db.query("select public.rpc_list_victory_notes() as r")).rows[0].r ?? {};
  check(
    "victory jar: deleted note disappears from the list",
    (listed.notes ?? []).length === 2 &&
      (listed.notes ?? []).every((note) => note.id !== jarNoteThreeId),
    JSON.stringify(listed.notes?.map((n) => n.id)),
  );
  await expectError(
    "victory jar: deleting an already deleted note fails cleanly",
    () => db.query("select public.rpc_delete_victory_note($1::uuid)", [jarNoteThreeId]),
    "victory_note_not_found",
  );
});

await db.exec("reset role; set role anon;");
await expectError(
  "victory jar: anonymous users cannot list notes",
  () => db.query("select public.rpc_list_victory_notes()"),
  "permission denied",
);
await expectError(
  "victory jar: anonymous users cannot draw notes",
  () => db.query("select public.rpc_draw_victory_note()"),
  "permission denied",
);
await db.exec("reset role;");

// ---------------------------------------------------------------- motivation
const motivationSeed = await asUser(USER_A, async () => {
  const empty = (await db.query("select public.rpc_motivation_get() as r")).rows[0]?.r ?? {};
  check(
    "motivation: an empty station reports zero stats",
    (empty.items ?? []).length === 0 && empty.stats?.total === 0 && empty.stats?.views === 0,
    JSON.stringify(empty).slice(0, 160),
  );

  const youtube = (await db.query(
    "select public.rpc_motivation_upsert_item(null, 'Bài nói truyền cảm hứng', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'video', 'youtube', 'Nghe lúc tụt mood', array['focus','startup'], false, null) as r",
  )).rows[0]?.r ?? {};
  check(
    "motivation: a YouTube link is stored as a video card",
    youtube.kind === "video" &&
      youtube.provider === "youtube" &&
      youtube.viewCount === 0 &&
      youtube.url === "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    JSON.stringify(youtube).slice(0, 200),
  );

  await expectError(
    "motivation: http:// links are refused",
    () => db.query(
      "select public.rpc_motivation_upsert_item(null, 'Không bảo mật', 'http://example.com/clip', 'link', 'other', null, '{}', false, null) as r",
    ),
    "invalid_url",
  );

  await expectError(
    "motivation: javascript: links are refused",
    () => db.query(
      "select public.rpc_motivation_upsert_item(null, 'Xấu', 'javascript:alert(1)', 'link', 'other', null, '{}', false, null) as r",
    ),
    "invalid_url",
  );

  await expectError(
    "motivation: the same link cannot be saved twice",
    () => db.query(
      "select public.rpc_motivation_upsert_item(null, 'Trùng', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'video', 'youtube', null, '{}', false, null) as r",
    ),
    "duplicate_url",
  );

  await expectError(
    "motivation: titles over 120 characters are refused",
    () => db.query(
      "select public.rpc_motivation_upsert_item(null, repeat('x', 121), 'https://example.com/long', 'link', 'other', null, '{}', false, null) as r",
    ),
    "invalid_title",
  );

  await expectError(
    "motivation: a ninth tag is refused",
    () => db.query(
      "select public.rpc_motivation_upsert_item(null, 'Nhiều tag', 'https://example.com/tags', 'link', 'other', null, array['a','b','c','d','e','f','g','h','i'], false, null) as r",
    ),
    "too_many_tags",
  );

  const upload = (await db.query(
    "select public.rpc_motivation_upsert_item(null, 'Ảnh bìa sổ tay', null, 'image', 'upload', 'Ảnh tự chụp', array['note'], false, $1) as r",
    [`${USER_A}/cover-1.png`],
  )).rows[0]?.r ?? {};
  check(
    "motivation: an uploaded image keeps its own storage path",
    upload.storagePath === `${USER_A}/cover-1.png` && upload.url === null && upload.kind === "image",
    JSON.stringify(upload).slice(0, 200),
  );

  await expectError(
    "motivation: writing into another account's media folder is refused",
    () => db.query(
      "select public.rpc_motivation_upsert_item(null, 'Trộm thư mục', null, 'image', 'upload', null, '{}', false, $1) as r",
      [`${USER_B}/stolen.png`],
    ),
    "invalid_storage_path",
  );

  await expectError(
    "motivation: clients cannot insert rows directly",
    () => db.query(
      "insert into public.motivation_items (user_id, title, url, kind) values ($1, 'Chèn tay', 'https://example.com/direct', 'link')",
      [USER_A],
    ),
    "permission denied",
  );

  const pinned = (await db.query("select public.rpc_motivation_set_pinned($1, true) as r", [upload.id]))
    .rows[0]?.r ?? {};
  const listed = (await db.query("select public.rpc_motivation_get() as r")).rows[0]?.r ?? {};
  check(
    "motivation: pinned cards come first",
    pinned.pinned === true && (listed.items ?? [])[0]?.id === upload.id,
    JSON.stringify({ first: listed.items?.[0]?.id, pinnedId: upload.id }).slice(0, 200),
  );
  check(
    "motivation: the list counts videos, images and tags",
    listed.stats?.total === 2 && listed.stats?.videos === 1 && listed.stats?.images === 1 &&
      (listed.stats?.tags ?? []).includes("focus"),
    JSON.stringify(listed.stats).slice(0, 200),
  );

  const viewed = (await db.query("select public.rpc_motivation_mark_viewed($1) as r", [youtube.id]))
    .rows[0]?.r ?? {};
  check(
    "motivation: opening a card counts exactly one view",
    viewed.viewCount === 1 && typeof viewed.lastViewedAtMs === "number",
    JSON.stringify(viewed).slice(0, 160),
  );

  const randomVideo = (await db.query("select public.rpc_motivation_random('video') as r"))
    .rows[0]?.r ?? {};
  check(
    "motivation: the random card honours the kind filter",
    randomVideo?.id === youtube.id,
    JSON.stringify(randomVideo).slice(0, 160),
  );

  const usage = (await db.query("select public.rpc_motivation_storage_usage() as r")).rows[0]?.r ?? {};
  check(
    "motivation: storage usage reports the 5 MB file and 500 MB total limits",
    usage.usedBytes === 0 && usage.maxFileBytes === 5242880 && usage.capBytes === 524288000,
    JSON.stringify(usage).slice(0, 160),
  );

  const firstNudge = (await db.query("select public.rpc_motivation_nudge() as r")).rows[0]?.r ?? {};
  const secondNudge = (await db.query("select public.rpc_motivation_nudge() as r")).rows[0]?.r ?? {};
  check(
    "motivation: the first nudge of the day picks a card",
    Boolean(firstNudge.item?.id) && firstNudge.shownToday === false && firstNudge.nudgeEnabled === true,
    JSON.stringify(firstNudge).slice(0, 200),
  );
  check(
    "motivation: a second nudge in the same day repeats that card",
    secondNudge.shownToday === true && secondNudge.item?.id === firstNudge.item?.id,
    JSON.stringify(secondNudge).slice(0, 200),
  );

  const disabled = (await db.query("select public.rpc_motivation_set_nudge(false) as r")).rows[0]?.r ?? {};
  const quietNudge = (await db.query("select public.rpc_motivation_nudge() as r")).rows[0]?.r ?? {};
  check(
    "motivation: turning the nudge off hides the card",
    disabled.nudgeEnabled === false &&
      quietNudge.item === null &&
      quietNudge.shownToday === false &&
      quietNudge.nudgeEnabled === false,
    JSON.stringify(quietNudge).slice(0, 160),
  );
  await db.query("select public.rpc_motivation_set_nudge(true) as r");

  const archived = (await db.query("select public.rpc_motivation_archive_item($1, true) as r", [youtube.id]))
    .rows[0]?.r ?? {};
  const afterArchive = (await db.query("select public.rpc_motivation_get() as r")).rows[0]?.r ?? {};
  check(
    "motivation: archived cards leave the list but keep their history",
    archived.id === youtube.id &&
      !(afterArchive.items ?? []).some((entry) => entry.id === youtube.id) &&
      afterArchive.stats?.total === 1,
    JSON.stringify({ total: afterArchive.stats?.total, archivedId: archived.id }).slice(0, 200),
  );

  return upload.id;
});

await asUser(USER_B, async () => {
  const station = (await db.query("select public.rpc_motivation_get() as r")).rows[0]?.r ?? {};
  const rows = await db.query("select count(*)::int as n from public.motivation_items");
  const nudge = (await db.query("select public.rpc_motivation_nudge() as r")).rows[0]?.r ?? {};
  check(
    "RLS: another account sees an empty motivation station",
    (station.items ?? []).length === 0 &&
      station.stats?.total === 0 &&
      rows.rows[0]?.n === 0 &&
      nudge.item === null,
    JSON.stringify({ items: station.items?.length, rows: rows.rows[0]?.n }).slice(0, 160),
  );
});
check("motivation: seeded card still exists for its owner", Boolean(motivationSeed), motivationSeed);

// Use the same RPCs used by the browser and Android. Move only fixture clocks.
await setMinValidSetting(USER_A11, 5);
const startTimer = async (key, mode = "custom") => asUser(USER_A11, async () =>
  (await db.query("select public.rpc_start_timed_focus($1,25,$2,null,null,'standard_focus','origin-tab','web') as r",
    [key, mode])).rows[0].r.sessionId);
const alarm = (id, action, client = "origin-tab", target = 25, minutes = null, user = USER_A11) =>
  asUser(user, async () => (await db.query("select public.rpc_focus_alarm($1,$2,$3,$4,$5) as r",
    [id, client, action, target, minutes])).rows[0].r);
const expireTimer = (id, seconds) => asSuperuser(() => db.query(
  "update public.focus_sessions set started_at=now()-make_interval(secs=>$2), paused_seconds=120 where id=$1",
  [id, seconds + 120]));
const timer = await startTimer("alarm-timer-01");
await expectError("alarm: foreign account denied", () => alarm(timer,"silence","stranger",25,null,USER_B), "Forbidden");
check("alarm: no early playback", (await alarm(timer,"claim")).phase === "running");
await expireTimer(timer, 1501);
check("alarm: reserve first 30s for initiating tab", !(await alarm(timer,"claim","backup-apk")).owner);
check("alarm: primary may play", (await alarm(timer,"claim")).owner);
await alarm(timer,"fail");
check("alarm: immediate handoff", (await alarm(timer,"claim","backup-apk")).owner);
await alarm(timer,"ringing","backup-apk");
await asSuperuser(() => db.query(
  "update public.focus_sessions set started_at=started_at-interval '6 minutes', paused_at=paused_at-interval '6 minutes' where id=$1",
  [timer]));
const waiting = await alarm(timer,"claim","third-tab");
check("alarm: confirmed playback excludes backup even after six minutes", waiting.ringing && !waiting.owner);
check("alarm: no reward before choice", (await db.query("select status,credited_minutes from public.focus_sessions where id=$1",[timer])).rows[0]?.credited_minutes === 0);
await alarm(timer,"silence","third-tab");
await expectError("alarm: oversized extension denied", () => alarm(timer,"extend","third-tab",25,600),"Invalid extension");
const added = await alarm(timer,"extend","third-tab",25,10);
check("alarm: adds 10 minutes to same session", added.round === 2 && added.plannedMinutes === 35 &&
  Math.abs(Date.parse(added.dueAt) - Date.parse(added.serverNow) - 600000) < 1100);
check("alarm: stale choice returns winning decision", (await alarm(timer,"break")).choice === "extend");
await expireTimer(timer, 2131);
check("alarm: backup after 30 seconds", (await alarm(timer,"claim","backup-apk",35)).owner);
check("alarm: stale silence ignored", (await alarm(timer,"silence")).phase === "alarm");
await alarm(timer,"silence","origin-tab",35);
const saved = await alarm(timer,"break","origin-tab",35);
check("alarm: completion capped and coins granted", saved.completion.activeSeconds === 2100 &&
  saved.completion.creditedMinutes === 35 && saved.coinsEarned === 70, JSON.stringify(saved));
const retry = await alarm(timer,"new","third-tab",35);
check("alarm: first decision wins, no second award", retry.choice === "break" && !retry.coinsEarned && !retry.nextSessionId);
// Save directly after the first alarm, even if the tab was waiting for sync.
const breakTimer = await startTimer("alarm-break-25", "pomodoro_25_5");
await expireTimer(breakTimer, 1625);
await alarm(breakTimer, "silence");
const directBreak = await alarm(breakTimer, "break");
const repeatedBreak = await alarm(breakTimer, "break");
check("alarm: save and rest credits 25 minutes once after delayed sync",
  directBreak.phase === "ended" && directBreak.choice === "break" &&
  directBreak.completion.creditedMinutes === 25 && directBreak.coinsEarned === 50 &&
  repeatedBreak.decidedAt === directBreak.decidedAt && !repeatedBreak.coinsEarned,
  JSON.stringify(directBreak));
const nextTimer = await startTimer("alarm-timer-02");
await expireTimer(nextTimer,1860);
await alarm(nextTimer,"silence");
const replacement = await alarm(nextTimer,"new");
check("alarm: replay new returns same session", replacement.nextSessionId &&
  replacement.nextSessionId === (await alarm(nextTimer,"new")).nextSessionId && replacement.completion.activeSeconds === 1500);
await expireTimer(replacement.nextSessionId,1860);
const manual = await asUser(USER_A11, () => db.query("select public.rpc_complete_focus_session($1) as r",[replacement.nextSessionId]));
check("alarm: manual complete without polling still capped",manual.rows[0].r.activeSeconds === 1500);
for (const [type, base] of [["micro_focus_1m", 1], ["quick_focus_2m", 2], ["momentum_focus_5m", 5]]) {
  const startShort = (minutes) => asUser(USER_A11, async () =>
    (await db.query("select public.rpc_start_timed_focus($1,$2,'custom',null,null,$3,'origin-tab','web') as r",
      [`alarm-${type}-${minutes}`, minutes, type])).rows[0].r.sessionId);
  await expectError(`alarm: ${type} rejects invalid preset`, () => startShort(base + 1),
    "focus_sessions_session_type_planned_check");
  const short = await startShort(base);
  let target = base;
  for (const minutes of [5, 3]) {
    await expireTimer(short, target * 60 + 360);
    await alarm(short, "silence", "origin-tab", target);
    const extended = await alarm(short, "extend", "origin-tab", target, minutes);
    target += minutes;
    check(`alarm: ${type} extends to ${target} minutes`, extended.phase === "running" &&
      extended.plannedMinutes === target && extended.sessionId === short);
  }
  await expireTimer(short, target * 60 + 360);
  await alarm(short, "silence", "origin-tab", target);
  const finished = await alarm(short, "new", "origin-tab", target);
  check(`alarm: ${type} tracks time without standard credit or coins`,
    finished.completion.activeSeconds === target * 60 && finished.completion.sessionType === type &&
    !finished.completion.isValid && finished.completion.creditedMinutes === 0 && !finished.coinsEarned);
  const restarted = await alarm(finished.nextSessionId, "status", "origin-tab", base);
  check(`alarm: ${type} restarts original preset`, restarted.plannedMinutes === base && restarted.round === 1);
  await asUser(USER_A11, () => db.query("select public.rpc_cancel_focus_session($1)", [finished.nextSessionId]));
}
const free = await startTimer("alarm-timer-03","open_ended");
await expectError("alarm: no open-ended alerts", () => alarm(free,"claim"),"No timer");

await db.close();

console.log(`\n${passes} passed, ${failures} failed.`);
process.exit(failures === 0 ? 0 : 1);
