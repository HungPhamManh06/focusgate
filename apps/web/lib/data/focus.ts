import "server-only";

import { LOCAL_USER_ID, withUser, type Db } from "@/lib/db";
import {
  assertSupabaseOk,
  getSupabaseContext,
  getSupabaseUserTimezone,
  localDateInTimezone,
  unwrapSupabase,
} from "@/lib/supabase/data-client";
import {
  aggregateFocusSessionsForLocalDay,
  localDateKeyInTimezone,
  sanitizeFocusSessionType,
  type FocusDailySummary,
  type FocusSessionType,
  type FocusTrackingRecord,
  type TrackingFocusStatus,
} from "@/lib/domain/focus-tracking";
import { validateAnyShortFocusPlannedMinutes } from "@/lib/domain/momentum-system";
import type {
  FocusRelayState,
  FocusRelayTaskInfo,
} from "@/lib/domain/focus-relay";
import { toIso } from "./format";
import type { FocusMode, FocusSession } from "./types";

export type TaskPriority = "low" | "medium" | "high" | "urgent";

export interface FocusCandidate {
  id: string;
  title: string;
  kind: "must_do" | "should_do" | "bonus";
  requiredFocusMinutes: number;
  inTodayPlan: boolean;
  priority: TaskPriority;
  dueDate: string | null;
  status: "todo" | "in_progress" | "done" | "cancelled";
}

export interface FocusSummary extends FocusDailySummary {}

interface SessionRow {
  id: string;
  task_id: string | null;
  task_title: string | null;
  daily_plan_id: string | null;
  mode: FocusMode;
  session_type: string | null;
  planned_minutes: number;
  min_valid_minutes: number;
  actual_minutes: number;
  active_seconds: number | null;
  credited_minutes: number;
  status: FocusSession["status"];
  started_at: string | Date;
  ended_at: string | Date | null;
  paused_at: string | Date | null;
  paused_seconds: number | null;
  interruption_count: number | null;
  is_valid: boolean;
}

function mapSession(row: SessionRow): FocusSession {
  // Project the exact freeze even before an alarm client has woken to persist it.
  if (row.mode !== "open_ended" && (row.status === "running" || row.status === "paused")) {
    const due = new Date(row.started_at).getTime() + (row.planned_minutes * 60 + (row.paused_seconds ?? 0)) * 1000;
    if ((row.paused_at ? new Date(row.paused_at).getTime() : Date.now()) >= due) {
      row = { ...row, status: "paused", paused_at: new Date(due).toISOString() };
    }
  }
  return {
    id: row.id,
    taskId: row.task_id,
    taskTitle: row.task_title,
    planId: row.daily_plan_id,
    mode: row.mode,
    sessionType: sanitizeFocusSessionType(row.session_type),
    plannedMinutes: row.planned_minutes,
    minValidMinutes: Math.max(1, row.min_valid_minutes ?? 1),
    actualMinutes: row.actual_minutes,
    activeSeconds: Math.max(
      0,
      row.active_seconds ?? (row.status === "completed" ? row.actual_minutes * 60 : 0),
    ),
    creditedMinutes: row.credited_minutes ?? (row.is_valid ? Math.min(row.actual_minutes, row.planned_minutes * 2) : 0),
    status: row.status,
    startedAt: toIso(row.started_at) ?? new Date().toISOString(),
    endedAt: toIso(row.ended_at),
    pausedAt: toIso(row.paused_at),
    pausedSeconds: Math.max(0, row.paused_seconds ?? 0),
    interruptionCount: Math.max(0, row.interruption_count ?? 0),
    isValid: row.is_valid,
  };
}

const SESSION_SELECT = `
  select fs.id, fs.task_id, t.title as task_title, fs.daily_plan_id, fs.mode,
         fs.session_type, fs.planned_minutes, fs.min_valid_minutes, fs.actual_minutes,
         fs.active_seconds, fs.credited_minutes,
         fs.status, fs.started_at, fs.ended_at, fs.paused_at, fs.paused_seconds,
         fs.interruption_count, fs.is_valid
  from public.focus_sessions fs
  left join public.tasks t on t.id = fs.task_id
`;

const SUPABASE_SESSION_SELECT =
  "id, task_id, daily_plan_id, mode, session_type, planned_minutes, min_valid_minutes, actual_minutes, active_seconds, credited_minutes, status, started_at, ended_at, paused_at, paused_seconds, interruption_count, is_valid, tasks(title)";

type SupabaseSessionRow = Omit<SessionRow, "task_title"> & {
  tasks?: { title: string } | Array<{ title: string }> | null;
};

function mapSupabaseSession(row: SupabaseSessionRow): FocusSession {
  const taskTitle = Array.isArray(row.tasks)
    ? (row.tasks[0]?.title ?? null)
    : (row.tasks?.title ?? null);
  return mapSession({ ...row, task_title: taskTitle });
}

export async function getActiveSession(request?: Request): Promise<FocusSession | null> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const rows = unwrapSupabase(
      await ctx.supabase
        .from("focus_sessions")
        .select(SUPABASE_SESSION_SELECT)
        .eq("user_id", ctx.userId)
        .in("status", ["running", "paused"])
        .order("started_at", { ascending: false })
        .limit(1),
    ) as SupabaseSessionRow[];
    return rows[0] ? mapSupabaseSession(rows[0]) : null;
  }

  return withUser(async (db) => {
    const result = await db.query<SessionRow>(
      `${SESSION_SELECT}
       where fs.user_id = $1 and fs.status in ('running', 'paused')
       order by fs.started_at desc limit 1`,
      [LOCAL_USER_ID],
    );
    return result.rows[0] ? mapSession(result.rows[0]) : null;
  });
}

export interface AdaptiveFocusHistoryEntry {
  sessionId: string;
  status: FocusSession["status"];
  sessionType: string;
  startedAt: string;
  endedAt: string | null;
  plannedMinutes: number;
  actualMinutes: number;
  activeSeconds: number;
  pausedSeconds: number;
  interruptionCount: number;
  isValid: boolean;
}

export async function getAdaptiveFocusHistory(
  input?: {
    days?: number;
  },
  request?: Request,
): Promise<AdaptiveFocusHistoryEntry[]> {
  const days = Math.max(1, Math.min(90, input?.days ?? 30));
  const cutoffIso = new Date(Date.now() - days * 24 * 3600_000).toISOString();
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const rows = unwrapSupabase(
      await ctx.supabase
        .from("focus_sessions")
        .select(
          "id, status, session_type, planned_minutes, actual_minutes, active_seconds, paused_seconds, interruption_count, is_valid, started_at, ended_at",
        )
        .eq("user_id", ctx.userId)
        .gte("started_at", cutoffIso)
        .order("started_at", { ascending: false }),
    ) as Array<{
      id: string;
      status: FocusSession["status"];
      session_type: string | null;
      planned_minutes: number;
      actual_minutes: number;
      active_seconds: number | null;
      paused_seconds: number | null;
      interruption_count: number | null;
      is_valid: boolean;
      started_at: string;
      ended_at: string | null;
    }>;
    return rows.map((row) => ({
      sessionId: row.id,
      status: row.status,
      sessionType: sanitizeFocusSessionType(row.session_type),
      startedAt: toIso(row.started_at) ?? new Date().toISOString(),
      endedAt: toIso(row.ended_at),
      plannedMinutes: row.planned_minutes,
      actualMinutes: row.actual_minutes,
      activeSeconds: Math.max(0, row.active_seconds ?? 0),
      pausedSeconds: Math.max(0, row.paused_seconds ?? 0),
      interruptionCount: Math.max(0, row.interruption_count ?? 0),
      isValid: row.is_valid,
    }));
  }

  return withUser(async (db) => {
    const result = await db.query<{
      id: string;
      status: FocusSession["status"];
      session_type: string | null;
      planned_minutes: number;
      actual_minutes: number;
      active_seconds: number | null;
      paused_seconds: number | null;
      interruption_count: number | null;
      is_valid: boolean;
      started_at: string | Date;
      ended_at: string | Date | null;
    }>(
      `select id, status, session_type, planned_minutes, actual_minutes, active_seconds,
              paused_seconds, interruption_count, is_valid, started_at, ended_at
       from public.focus_sessions
       where user_id = $1 and started_at >= now() - ($2 || ' days')::interval
       order by started_at desc`,
      [LOCAL_USER_ID, String(days)],
    );
    return result.rows.map((row) => ({
      sessionId: row.id,
      status: row.status,
      sessionType: sanitizeFocusSessionType(row.session_type),
      startedAt: toIso(row.started_at) ?? new Date().toISOString(),
      endedAt: toIso(row.ended_at),
      plannedMinutes: row.planned_minutes,
      actualMinutes: row.actual_minutes,
      activeSeconds: Math.max(0, row.active_seconds ?? 0),
      pausedSeconds: Math.max(0, row.paused_seconds ?? 0),
      interruptionCount: Math.max(0, row.interruption_count ?? 0),
      isValid: row.is_valid,
    }));
  });
}

export async function getTodaySessions(
  limit = 12,
  request?: Request,
): Promise<FocusSession[]> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const timezone = await getSupabaseUserTimezone(ctx.supabase, ctx.userId);
    const today = localDateInTimezone(timezone);
    const cutoffIso = new Date(Date.now() - 48 * 3600_000).toISOString();
    const rows = unwrapSupabase(
      await ctx.supabase
        .from("focus_sessions")
        .select(SUPABASE_SESSION_SELECT)
        .eq("user_id", ctx.userId)
        .gte("started_at", cutoffIso)
        .order("started_at", { ascending: false }),
    ) as SupabaseSessionRow[];

    return rows
      .filter((row) => localDateInTimezone(timezone, new Date(row.started_at)) === today)
      .slice(0, limit)
      .map(mapSupabaseSession);
  }

  return withUser(async (db) => {
    const result = await db.query<SessionRow>(
      `${SESSION_SELECT}
       where fs.user_id = $1
         and (fs.started_at at time zone (select timezone from public.profiles where id = $1))::date
             = (now() at time zone (select timezone from public.profiles where id = $1))::date
       order by fs.started_at desc
       limit $2`,
      [LOCAL_USER_ID, limit],
    );
    return result.rows.map(mapSession);
  });
}

export async function getRecentSessions(
  limit = 6,
  request?: Request,
): Promise<FocusSession[]> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const rows = unwrapSupabase(
      await ctx.supabase
        .from("focus_sessions")
        .select(SUPABASE_SESSION_SELECT)
        .eq("user_id", ctx.userId)
        .eq("status", "completed")
        .order("started_at", { ascending: false })
        .limit(limit),
    ) as SupabaseSessionRow[];
    return rows.map(mapSupabaseSession);
  }

  return withUser(async (db) => {
    const result = await db.query<SessionRow>(
      `${SESSION_SELECT}
       where fs.user_id = $1 and fs.status = 'completed'
       order by fs.started_at desc limit $2`,
      [LOCAL_USER_ID, limit],
    );
    return result.rows.map(mapSession);
  });
}

interface FocusSummaryRow {
  status: TrackingFocusStatus;
  session_type: string | null;
  started_at: string;
  ended_at: string | null;
  paused_at: string | null;
  paused_seconds: number | null;
  active_seconds: number | null;
  actual_minutes: number | null;
  is_valid: boolean;
}

function mapFocusSummaryRow(row: FocusSummaryRow): FocusTrackingRecord {
  return {
    sessionType: sanitizeFocusSessionType(row.session_type),
    status: row.status,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    pausedAt: row.paused_at,
    pausedSeconds: Math.max(0, row.paused_seconds ?? 0),
    activeSeconds: Math.max(0, row.active_seconds ?? 0),
    actualMinutes: Math.max(0, row.actual_minutes ?? 0),
    isValid: Boolean(row.is_valid),
  };
}

export async function getTodayFocusSummary(
  request?: Request,
): Promise<FocusSummary> {
  const nowMs = Date.now();
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const timezone = await getSupabaseUserTimezone(ctx.supabase, ctx.userId);
    const today = localDateKeyInTimezone(timezone, nowMs);
    const cutoffIso = new Date(nowMs - 48 * 3600_000).toISOString();
    const rows = unwrapSupabase(
      await ctx.supabase
        .from("focus_sessions")
        .select(
          "status, session_type, started_at, ended_at, paused_at, paused_seconds, active_seconds, actual_minutes, is_valid",
        )
        .eq("user_id", ctx.userId)
        .in("status", ["completed", "running", "paused"])
        .gte("started_at", cutoffIso),
    ) as FocusSummaryRow[];
    return aggregateFocusSessionsForLocalDay(rows.map(mapFocusSummaryRow), {
      dayKey: today,
      timezone,
      nowMs,
    });
  }

  return withUser(async (db) => {
    const timezoneResult = await db.query<{ timezone: string }>(
      "select timezone from public.profiles where id = $1",
      [LOCAL_USER_ID],
    );
    const timezone = timezoneResult.rows[0]?.timezone ?? "UTC";
    const today = localDateKeyInTimezone(timezone, nowMs);
    const result = await db.query<FocusSummaryRow>(
      `select status, session_type, started_at, ended_at, paused_at, paused_seconds,
              active_seconds, actual_minutes, is_valid
       from public.focus_sessions
       where user_id = $1
         and status in ('completed', 'running', 'paused')
         and started_at >= now() - interval '48 hours'`,
      [LOCAL_USER_ID],
    );
    return aggregateFocusSessionsForLocalDay(result.rows.map(mapFocusSummaryRow), {
      dayKey: today,
      timezone,
      nowMs,
    });
  });
}

const PRIORITY_ORDER: Record<string, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
};

export async function getFocusCandidates(
  request?: Request,
): Promise<FocusCandidate[]> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const timezone = await getSupabaseUserTimezone(ctx.supabase, ctx.userId);
    const today = localDateInTimezone(timezone);
    const [taskRes, todayPlanRes] = await Promise.all([
      ctx.supabase
        .from("tasks")
        .select("id, title, kind, priority, required_focus_minutes, due_date, status, created_at")
        .eq("user_id", ctx.userId)
        .in("status", ["todo", "in_progress"]),
      ctx.supabase
        .from("daily_plan_tasks")
        .select("task_id, daily_plans!inner(plan_date)")
        .eq("user_id", ctx.userId)
        .eq("daily_plans.plan_date", today),
    ]);
    const taskRows = unwrapSupabase(taskRes) as Array<{
      id: string;
      title: string;
      kind: FocusCandidate["kind"];
      priority: string;
      required_focus_minutes: number;
      due_date: string | null;
      status: string;
      created_at: string;
    }>;
    const todayPlanRows = unwrapSupabase(todayPlanRes) as Array<{ task_id: string }>;

    const todayTaskIds = new Set(todayPlanRows.map((row) => row.task_id));
    return taskRows
      .map((row) => ({
        id: row.id,
        title: row.title,
        kind: row.kind,
        requiredFocusMinutes: row.required_focus_minutes,
        inTodayPlan: todayTaskIds.has(row.id),
        priority: (PRIORITY_ORDER[row.priority] !== undefined ? row.priority : "medium") as FocusCandidate["priority"],
        dueDate: row.due_date,
        status: (row.status === "in_progress" ? "in_progress" : "todo") as FocusCandidate["status"],
        _priority: PRIORITY_ORDER[row.priority] ?? 3,
        _createdAt: row.created_at,
      }))
      .sort((a, b) => {
        if (a.inTodayPlan !== b.inTodayPlan) return a.inTodayPlan ? -1 : 1;
        if (a._priority !== b._priority) return a._priority - b._priority;
        return b._createdAt.localeCompare(a._createdAt);
      })
      .slice(0, 30)
      .map(({ id, title, kind, requiredFocusMinutes, inTodayPlan, priority, dueDate, status }) => ({
        id,
        title,
        kind,
        requiredFocusMinutes,
        inTodayPlan,
        priority,
        dueDate,
        status,
      }));
  }

  return withUser(async (db) => {
        const result = await db.query<{
      id: string;
      title: string;
      kind: FocusCandidate["kind"];
      priority: string;
      required_focus_minutes: number;
      due_date: string | null;
      status: string;
      in_today_plan: boolean;
    }>(`select t.id, t.title, t.kind, t.priority, t.required_focus_minutes, t.due_date, t.status,
              exists (
                select 1
                from public.daily_plan_tasks pt
                join public.daily_plans p on p.id = pt.plan_id
                join public.profiles pr on pr.id = p.user_id
                where pt.task_id = t.id and pt.user_id = $1
                  and p.plan_date = (now() at time zone pr.timezone)::date
              ) as in_today_plan
       from public.tasks t
       where t.user_id = $1 and t.status in ('todo', 'in_progress')
       order by in_today_plan desc,
                case t.priority when 'urgent' then 0 when 'high' then 1 when 'medium' then 2 else 3 end,
                t.created_at desc
       limit 30`,
      [LOCAL_USER_ID],
    );

    return result.rows.map((row) => ({
      id: row.id,
      title: row.title,
      kind: row.kind,
      requiredFocusMinutes: row.required_focus_minutes,
      inTodayPlan: row.in_today_plan,
      priority: row.priority as FocusCandidate["priority"],
      dueDate: row.due_date ? new Date(row.due_date).toISOString() : null,
      status: row.status as FocusCandidate["status"],
    }));
  });
}

export interface StartedFocusSession {
  id: string;
  startedAt: string;
  minValidMinutes: number;
  sessionType: FocusSessionType;
}

export async function startFocusSession(input: {
  clientId?: string;
  taskId: string | null;
  mode: FocusMode;
  plannedMinutes: number;
  sessionType?: FocusSessionType;
}, request?: Request): Promise<StartedFocusSession> {
  const sessionType = input.sessionType ?? "standard_focus";
  const shortDurationError = validateAnyShortFocusPlannedMinutes(
    sessionType,
    input.plannedMinutes,
  );
  if (shortDurationError) {
    throw new Error(shortDurationError);
  }
  const origin = input.clientId ?? null;
  if (origin !== null && (typeof origin !== "string" || origin.length < 8 || origin.length > 128)) {
    throw new Error("Invalid focus client.");
  }
  const platform = request?.headers.has("authorization") ? "android" : "web";
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    let planId: string | null = null;
    if (input.taskId) {
      const timezone = await getSupabaseUserTimezone(ctx.supabase, ctx.userId);
      const today = localDateInTimezone(timezone);
      const planTasks = unwrapSupabase(
        await ctx.supabase
          .from("daily_plan_tasks")
          .select("plan_id, daily_plans!inner(status, plan_date)")
          .eq("user_id", ctx.userId)
          .eq("task_id", input.taskId)
          .in("daily_plans.status", ["draft", "confirmed", "active"])
          .eq("daily_plans.plan_date", today)
          .limit(1),
      ) as Array<{ plan_id: string }>;
      planId = planTasks[0]?.plan_id ?? null;
    }

    const args = {
      p_client_id: `${platform}-${crypto.randomUUID()}`,
      p_planned_minutes: input.plannedMinutes,
      p_mode: input.mode,
      p_task_id: input.taskId,
      p_daily_plan_id: planId,
      p_session_type: sessionType,
    };
    let started = await ctx.supabase.rpc("rpc_start_timed_focus", {
      ...args, p_origin: origin, p_platform: platform,
    });
    // Only a missing function permits fallback. Never retry an ambiguous write.
    if (started.error?.code === "PGRST202") {
      const devices = unwrapSupabase(
        await ctx.supabase.from("devices").select("id")
          .eq("user_id", ctx.userId).eq("status", "active").order("updated_at", { ascending: false }).limit(1),
      );
      if (!devices[0]) throw new Error("Register an active device before starting a focus session.");
      started = await ctx.supabase.rpc("rpc_start_focus_session", { ...args, p_device_id: devices[0].id });
    }
    const payload = unwrapSupabase(
      started,
      "Could not start the focus session.",
    ) as {
      sessionId: string;
      startedAt?: string;
      minValidMinutes?: number;
      sessionType?: string;
    };

    return {
      id: payload.sessionId,
      startedAt: payload.startedAt ?? new Date().toISOString(),
      minValidMinutes: Math.max(1, payload.minValidMinutes ?? 1),
      sessionType: sanitizeFocusSessionType(payload.sessionType ?? sessionType),
    };
  }

  return withUser(async (db) => {
    let planId: string | null = null;
    if (input.taskId) {
      const planTask = await db.query<{ plan_id: string }>(
        `select pt.plan_id
         from public.daily_plan_tasks pt
         join public.daily_plans p on p.id = pt.plan_id
         join public.profiles pr on pr.id = p.user_id
         where pt.user_id = $1 and pt.task_id = $2
           and p.status in ('draft', 'confirmed', 'active')
           and p.plan_date = (now() at time zone pr.timezone)::date
         limit 1`,
        [LOCAL_USER_ID, input.taskId],
      );
      planId = planTask.rows[0]?.plan_id ?? null;
    }

    // The server sets started_at and derives active_seconds/actual_minutes at completion.
    const result = await db.query<{
      result: {
        sessionId: string;
        startedAt?: string;
        minValidMinutes?: number;
        sessionType?: string;
      };
    }>(
      `select public.rpc_start_timed_focus(
         $1, $2, $3::public.focus_mode, $4, $5, $6, $7, $8
       ) as result`,
      [
        `${platform}-${crypto.randomUUID()}`,
        input.plannedMinutes,
        input.mode,
        input.taskId,
        planId,
        sessionType,
        origin,
        platform,
      ],
    );
    const payload = result.rows[0]?.result;
    if (!payload) throw new Error("Could not start the focus session.");
    return {
      id: payload.sessionId,
      startedAt: payload.startedAt ?? new Date().toISOString(),
      minValidMinutes: Math.max(1, payload.minValidMinutes ?? 1),
      sessionType: sanitizeFocusSessionType(payload.sessionType ?? sessionType),
    };
  });
}

export async function cancelFocusSession(sessionId: string, request?: Request): Promise<void> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    assertSupabaseOk(
      await ctx.supabase.rpc("rpc_cancel_focus_session", { p_session_id: sessionId }),
    );
    return;
  }

  await withUser(async (db) => {
    await db.query("select public.rpc_cancel_focus_session($1)", [sessionId]);
  });
}

export async function pauseFocusSession(sessionId: string, request?: Request): Promise<{
  pausedAt: string;
  pausedSeconds: number;
}> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const payload = (
      await ctx.supabase.rpc("rpc_pause_focus_session", { p_session_id: sessionId })
    );
    assertSupabaseOk(payload);
    const data = payload.data as { pausedAt?: string; pausedSeconds?: number } | null;
    return {
      pausedAt: data?.pausedAt ?? new Date().toISOString(),
      pausedSeconds: Math.max(0, data?.pausedSeconds ?? 0),
    };
  }

  return withUser(async (db) => {
    const result = await db.query<{
      result: { pausedAt?: string; pausedSeconds?: number };
    }>("select public.rpc_pause_focus_session($1) as result", [sessionId]);
    const payload = result.rows[0]?.result;
    return {
      pausedAt: payload?.pausedAt ?? new Date().toISOString(),
      pausedSeconds: Math.max(0, payload?.pausedSeconds ?? 0),
    };
  });
}

export async function resumeFocusSession(sessionId: string, request?: Request): Promise<{
  pausedSeconds: number;
}> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const payload = await ctx.supabase.rpc("rpc_resume_focus_session", {
      p_session_id: sessionId,
    });
    assertSupabaseOk(payload);
    const data = payload.data as { pausedSeconds?: number } | null;
    return { pausedSeconds: Math.max(0, data?.pausedSeconds ?? 0) };
  }

  return withUser(async (db) => {
    const result = await db.query<{
      result: { pausedSeconds?: number };
    }>("select public.rpc_resume_focus_session($1) as result", [sessionId]);
    const payload = result.rows[0]?.result;
    return {
      pausedSeconds: Math.max(0, payload?.pausedSeconds ?? 0),
    };
  });
}

export interface CompletedFocusSession {
  sessionId: string;
  sessionType: FocusSessionType;
  actualMinutes: number;
  activeSeconds: number;
  creditedMinutes: number;
  plannedMinutes: number;
  minValidMinutes: number;
  isValid: boolean;
  idempotent: boolean;
}

interface RelaySessionRow {
  id: string;
  task_id: string | null;
  daily_plan_id: string | null;
  status: FocusSession["status"];
  is_valid: boolean;
  credited_minutes: number | null;
  active_seconds: number | null;
  actual_minutes: number | null;
  min_valid_minutes: number | null;
}

type RelayBaseState = Omit<FocusRelayState, "nextTask">;

async function loadRelayBaseSupabase(
  ctx: NonNullable<Awaited<ReturnType<typeof getSupabaseContext>>>,
  sessionId: string,
): Promise<RelayBaseState | null> {
  const { data: sessionData, error: sessionError } = await ctx.supabase
    .from("focus_sessions")
    .select(
      "id, task_id, daily_plan_id, status, is_valid, credited_minutes, active_seconds, actual_minutes, min_valid_minutes",
    )
    .eq("id", sessionId)
    .eq("user_id", ctx.userId)
    .maybeSingle();
  if (sessionError) throw new Error(sessionError.message);
  if (!sessionData || sessionData.status !== "completed") return null;
  const row = sessionData as RelaySessionRow;

  let currentTask: FocusRelayTaskInfo | null = null;
  if (row.task_id) {
    const { data: taskData, error: taskError } = await ctx.supabase
      .from("tasks")
      .select("id, title, required_focus_minutes, status")
      .eq("id", row.task_id)
      .eq("user_id", ctx.userId)
      .maybeSingle();
    if (taskError) throw new Error(taskError.message);
    if (taskData) {
      const task = taskData as {
        id: string;
        title: string;
        required_focus_minutes: number;
        status: string;
      };
      let activePlanTaskId: string | undefined;
      let focusRequired = task.required_focus_minutes;
      let isCompleted = task.status === "completed";
      if (row.daily_plan_id) {
        const { data: planTaskData, error: planError } = await ctx.supabase
          .from("daily_plan_tasks")
          .select("id, required_focus_minutes, completed_at, daily_plans!inner(status)")
          .eq("plan_id", row.daily_plan_id)
          .eq("task_id", row.task_id)
          .eq("user_id", ctx.userId)
          .maybeSingle();
        if (planError) throw new Error(planError.message);
        const planTask = planTaskData as unknown as
          | { id: string; required_focus_minutes: number; completed_at: string | null; daily_plans: { status: string } }
          | null;
        if (planTask) {
          if (planTask.daily_plans.status === "active") activePlanTaskId = planTask.id;
          focusRequired =
            task.required_focus_minutes === 0
              ? 0
              : planTask.required_focus_minutes;
          isCompleted = isCompleted || Boolean(planTask.completed_at);
        }
      }

      let focusQuery = ctx.supabase
        .from("focus_sessions")
        .select("credited_minutes")
        .eq("user_id", ctx.userId)
        .eq("task_id", row.task_id)
        .eq("is_valid", true)
        .eq("status", "completed");
      if (row.daily_plan_id) {
        focusQuery = focusQuery.eq("daily_plan_id", row.daily_plan_id);
      }
      const { data: focusData, error: focusError } = await focusQuery;
      if (focusError) throw new Error(focusError.message);
      const focusDone = ((focusData ?? []) as Array<{ credited_minutes: number | null }>).reduce(
        (sum, entry) => sum + Math.max(0, entry.credited_minutes ?? 0),
        0,
      );

      currentTask = {
        id: task.id,
        title: task.title,
        focusDone,
        focusRequired,
        activePlanTaskId,
        isCompleted,
        inTodayPlan: Boolean(row.daily_plan_id),
      };
    }
  }

  return {
    sessionId: row.id,
    sessionIsValid: Boolean(row.is_valid),
    sessionCreditedMinutes: Math.max(0, row.credited_minutes ?? 0),
    sessionActiveSeconds: Math.max(
      0,
      row.active_seconds ?? (row.actual_minutes ?? 0) * 60,
    ),
    minValidMinutes: Math.max(1, row.min_valid_minutes ?? 1),
    currentTask,
  };
}

async function loadRelayBaseLocal(
  db: Db,
  sessionId: string,
): Promise<RelayBaseState | null> {
  const sessionResult = await db.query<RelaySessionRow>(
    `select id, task_id, daily_plan_id, status, is_valid, credited_minutes,
            active_seconds, actual_minutes, min_valid_minutes
     from public.focus_sessions
     where id = $1 and user_id = $2
     limit 1`,
    [sessionId, LOCAL_USER_ID],
  );
  const row = sessionResult.rows[0];
  if (!row || row.status !== "completed") return null;

  let currentTask: FocusRelayTaskInfo | null = null;
  if (row.task_id) {
    const taskResult = await db.query<{
      id: string;
      title: string;
      required_focus_minutes: number;
      status: string;
    }>(
      `select id, title, required_focus_minutes, status
       from public.tasks
       where id = $1 and user_id = $2
       limit 1`,
      [row.task_id, LOCAL_USER_ID],
    );
    const task = taskResult.rows[0];
    if (task) {
      let activePlanTaskId: string | undefined;
      let focusRequired = task.required_focus_minutes;
      let isCompleted = task.status === "completed";
      if (row.daily_plan_id) {
        const ptResult = await db.query<{
          id: string;
          plan_status: string;
          required_focus_minutes: number;
          completed_at: string | Date | null;
        }>(
          `select pt.id, pt.required_focus_minutes, pt.completed_at, p.status as plan_status
           from public.daily_plan_tasks pt
           join public.daily_plans p on p.id = pt.plan_id
           where pt.plan_id = $1 and pt.task_id = $2 and pt.user_id = $3
           limit 1`,
          [row.daily_plan_id, row.task_id, LOCAL_USER_ID],
        );
        const pt = ptResult.rows[0];
        if (pt) {
          if (pt.plan_status === "active") activePlanTaskId = pt.id;
          focusRequired =
            task.required_focus_minutes === 0
              ? 0
              : pt.required_focus_minutes;
          isCompleted = isCompleted || Boolean(pt.completed_at);
        }
      }

      const focusResult = row.daily_plan_id
        ? await db.query<{ total: number }>(
            `select coalesce(sum(credited_minutes), 0)::int as total
             from public.focus_sessions
             where user_id = $1 and task_id = $2 and daily_plan_id = $3
               and is_valid = true and status = 'completed'`,
            [LOCAL_USER_ID, row.task_id, row.daily_plan_id],
          )
        : await db.query<{ total: number }>(
            `select coalesce(sum(credited_minutes), 0)::int as total
             from public.focus_sessions
             where user_id = $1 and task_id = $2
               and is_valid = true and status = 'completed'`,
            [LOCAL_USER_ID, row.task_id],
          );

      currentTask = {
        id: task.id,
        title: task.title,
        focusDone: Math.max(0, focusResult.rows[0]?.total ?? 0),
        focusRequired,
        activePlanTaskId,
        isCompleted,
        inTodayPlan: Boolean(row.daily_plan_id),
      };
    }
  }

  return {
    sessionId: row.id,
    sessionIsValid: Boolean(row.is_valid),
    sessionCreditedMinutes: Math.max(0, row.credited_minutes ?? 0),
    sessionActiveSeconds: Math.max(
      0,
      row.active_seconds ?? (row.actual_minutes ?? 0) * 60,
    ),
    minValidMinutes: Math.max(1, row.min_valid_minutes ?? 1),
    currentTask,
  };
}

/**
 * Reads server-authoritative relay context for a completed session: linked
 * task progress, the next open queued task, and the session's verified totals.
 */
export async function getFocusRelayState(
  sessionId: string,
  request?: Request,
): Promise<FocusRelayState | null> {
  const ctx = await getSupabaseContext(request);
  const base = ctx
    ? await loadRelayBaseSupabase(ctx, sessionId)
    : await withUser((db) => loadRelayBaseLocal(db, sessionId));
  if (!base) return null;

  const candidates = await getFocusCandidates(request).catch(() => []);
  const next = candidates.find((candidate) => candidate.id !== base.currentTask?.id) ?? null;

  return {
    ...base,
    nextTask: next
      ? {
          id: next.id,
          title: next.title,
          requiredFocusMinutes: next.requiredFocusMinutes,
          inTodayPlan: next.inTodayPlan,
        }
      : null,
  };
}

export async function completeFocusSession(
  sessionId: string,
  request?: Request,
): Promise<CompletedFocusSession> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const payload = unwrapSupabase(
      await ctx.supabase.rpc("rpc_complete_focus_session", { p_session_id: sessionId }),
      "This session is no longer active.",
    ) as {
      sessionId: string;
      sessionType?: string;
      actualMinutes: number;
      activeSeconds?: number;
      creditedMinutes?: number;
      plannedMinutes?: number;
      minValidMinutes?: number;
      isValid: boolean;
      idempotent?: boolean;
    };
    const plannedMinutes = payload.plannedMinutes ?? payload.actualMinutes;
    const minValidMinutes = Math.max(1, payload.minValidMinutes ?? 1);
    const creditedMinutes =
      payload.creditedMinutes ??
      (payload.isValid ? Math.min(payload.actualMinutes, plannedMinutes * 2) : 0);
    return {
      sessionId: payload.sessionId,
      sessionType: sanitizeFocusSessionType(payload.sessionType),
      actualMinutes: payload.actualMinutes,
      activeSeconds: Math.max(
        0,
        payload.activeSeconds ?? payload.actualMinutes * 60,
      ),
      creditedMinutes,
      plannedMinutes,
      minValidMinutes,
      isValid: payload.isValid,
      idempotent: Boolean(payload.idempotent),
    };
  }

  return withUser(async (db) => {
    const result = await db.query<{
      result: {
        sessionId: string;
        sessionType?: string;
        actualMinutes: number;
        activeSeconds?: number;
        creditedMinutes?: number;
        plannedMinutes?: number;
        minValidMinutes?: number;
        isValid: boolean;
        idempotent?: boolean;
      };
    }>("select public.rpc_complete_focus_session($1) as result", [sessionId]);
    const payload = result.rows[0]?.result;
    if (!payload) throw new Error("This session is no longer active.");
    const plannedMinutes = payload.plannedMinutes ?? payload.actualMinutes;
    const minValidMinutes = Math.max(1, payload.minValidMinutes ?? 1);
    const creditedMinutes =
      payload.creditedMinutes ??
      (payload.isValid ? Math.min(payload.actualMinutes, plannedMinutes * 2) : 0);
    return {
      sessionId: payload.sessionId,
      sessionType: sanitizeFocusSessionType(payload.sessionType),
      actualMinutes: payload.actualMinutes,
      activeSeconds: Math.max(
        0,
        payload.activeSeconds ?? payload.actualMinutes * 60,
      ),
      creditedMinutes,
      plannedMinutes,
      minValidMinutes,
      isValid: payload.isValid,
      idempotent: Boolean(payload.idempotent),
    };
  });
}
