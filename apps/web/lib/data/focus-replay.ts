import "server-only";

import { LOCAL_USER_ID, withUser, type Db } from "@/lib/db";
import {
  getSupabaseContext,
  getSupabaseUserTimezone,
  localDateInTimezone,
} from "@/lib/supabase/data-client";
import { classifyLoadError } from "@/lib/domain/load-error";
import {
  buildReplaySummary,
  getReplayDateWindow,
  normalizeReplayPeriod,
  type ReplayBlockedAttemptRecord,
  type ReplayCoinRecord,
  type ReplayFocusRecord,
  type ReplayGuardDayRecord,
  type ReplayPeriodDays,
  type ReplaySummary,
  type ReplayTaskRecord,
  type ReplayXpRecord,
} from "@/lib/domain/focus-replay";
import {
  classifyGuardDay,
  type GuardEventInput,
  type GuardEventType,
  type GuardPlanDayInput,
} from "@/lib/domain/guard-integrity";

export interface FocusReplayResult {
  summary: ReplaySummary;
  today: string;
  timezone: string;
}

const GUARD_EVENT_TYPES: ReadonlyArray<GuardEventType> = [
  "monitoring_disabled",
  "monitoring_rearmed",
  "bounded_break_started",
];

function isMissingSchema(error: unknown): boolean {
  return classifyLoadError(error).category === "schema_mismatch";
}

function isoString(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (value === null || value === undefined) return "";
  return String(value);
}

function dateKey(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value ?? "").slice(0, 10);
}

function mapGuardEvents(
  rows: ReadonlyArray<{
    event_type: string;
    occurred_at: unknown;
    local_date: unknown;
    plan_id: string | null;
  }>,
): GuardEventInput[] {
  return rows.map((row) => ({
    eventType: GUARD_EVENT_TYPES.includes(row.event_type as GuardEventType)
      ? (row.event_type as GuardEventType)
      : "bounded_break_started",
    occurredAt: isoString(row.occurred_at),
    localDate: dateKey(row.local_date),
    planId: row.plan_id ?? null,
  }));
}

function buildGuardDays(
  dates: ReadonlyArray<string>,
  plans: ReadonlyArray<{ date: string; status: GuardPlanDayInput["status"] }>,
  events: ReadonlyArray<GuardEventInput>,
): ReplayGuardDayRecord[] {
  const planByDate = new Map(plans.map((plan) => [plan.date, plan.status]));
  return dates.map((date) => ({
    date,
    status: classifyGuardDay(date, planByDate.get(date) ?? null, events).status,
  }));
}

function supabaseRows<T>(
  result: { data: T[] | null; error: unknown },
  optional = false,
): T[] {
  if (result.error) {
    if (optional && isMissingSchema(result.error)) return [];
    throw result.error;
  }
  return result.data ?? [];
}

async function optionalLocalQuery<T>(
  db: Db,
  sql: string,
  params: unknown[],
): Promise<T[]> {
  try {
    const result = await db.query<T>(sql, params);
    return result.rows;
  } catch (error) {
    if (isMissingSchema(error)) return [];
    throw error;
  }
}

export async function getFocusReplay(
  periodDays: ReplayPeriodDays,
  request?: Request,
): Promise<FocusReplayResult> {
  const period = normalizeReplayPeriod(periodDays);
  const ctx = await getSupabaseContext(request);

  if (ctx) {
    const timezone = await getSupabaseUserTimezone(ctx.supabase, ctx.userId);
    const today = localDateInTimezone(timezone);
    const window = getReplayDateWindow(period, today);
    const cutoffIso = new Date(
      new Date(`${window.previousStartDate}T00:00:00Z`).getTime() - 86_400_000,
    ).toISOString();

    const [focusRes, taskRes, planRes, blockedRes, guardRes, coinRes, xpRes] = await Promise.all([
      ctx.supabase
        .from("focus_sessions")
        .select("started_at, credited_minutes, is_valid, status")
        .eq("user_id", ctx.userId)
        .eq("status", "completed")
        .gte("started_at", cutoffIso),
      ctx.supabase
        .from("tasks")
        .select("completed_at, category")
        .eq("user_id", ctx.userId)
        .eq("status", "completed")
        .not("completed_at", "is", null)
        .gte("completed_at", cutoffIso),
      ctx.supabase
        .from("daily_plans")
        .select("plan_date, status")
        .eq("user_id", ctx.userId)
        .gte("plan_date", window.startDate)
        .lte("plan_date", window.endDate),
      ctx.supabase
        .from("usage_events")
        .select("started_at")
        .eq("user_id", ctx.userId)
        .eq("was_blocked", true)
        .gte("started_at", cutoffIso),
      ctx.supabase
        .from("protection_events")
        .select("event_type, occurred_at, local_date, plan_id")
        .eq("user_id", ctx.userId)
        .gte("local_date", window.startDate)
        .lte("local_date", window.endDate)
        .order("occurred_at", { ascending: true }),
      ctx.supabase
        .from("coin_ledger")
        .select("delta, created_at")
        .eq("user_id", ctx.userId)
        .gte("created_at", cutoffIso)
        .gt("delta", 0),
      ctx.supabase
        .from("rank_xp_ledger")
        .select("xp, created_at")
        .eq("user_id", ctx.userId)
        .gte("created_at", cutoffIso)
        .gt("xp", 0),
    ]);

    const focusRows = supabaseRows<{
      started_at: unknown;
      credited_minutes: unknown;
      is_valid: unknown;
      status: string;
    }>(focusRes);
    const taskRows = supabaseRows<{ completed_at: unknown; category: string | null }>(taskRes);
    const planRows = supabaseRows<{ plan_date: unknown; status: GuardPlanDayInput["status"] }>(
      planRes,
    );
    const blockedRows = supabaseRows<{ started_at: unknown }>(blockedRes);
    const guardRows = supabaseRows<{
      event_type: string;
      occurred_at: unknown;
      local_date: unknown;
      plan_id: string | null;
    }>(guardRes, true);
    const coinRows = supabaseRows<{ delta: unknown; created_at: unknown }>(coinRes, true);
    const xpRows = supabaseRows<{ xp: unknown; created_at: unknown }>(xpRes, true);

    const focusSessions: ReplayFocusRecord[] = focusRows.map((row) => ({
      startedAt: isoString(row.started_at),
      creditedMinutes: Number(row.credited_minutes ?? 0) || 0,
      isValid: row.is_valid === true,
      status: String(row.status ?? ""),
    }));
    const completedTasks: ReplayTaskRecord[] = taskRows.map((row) => ({
      completedAt: isoString(row.completed_at),
      category: row.category,
    }));
    const guardDays = buildGuardDays(
      window.currentDates,
      planRows.map((row) => ({
        date: dateKey(row.plan_date),
        status: row.status,
      })),
      mapGuardEvents(guardRows),
    );
    const blockedAttempts: ReplayBlockedAttemptRecord[] = blockedRows.map((row) => ({
      occurredAt: isoString(row.started_at),
    }));
    const coinEntries: ReplayCoinRecord[] = coinRows.map((row) => ({
      createdAt: isoString(row.created_at),
      delta: Number(row.delta ?? 0) || 0,
    }));
    const xpEntries: ReplayXpRecord[] = xpRows.map((row) => ({
      createdAt: isoString(row.created_at),
      xp: Number(row.xp ?? 0) || 0,
    }));

    const summary = buildReplaySummary({
      periodDays: period,
      today,
      timezone,
      focusSessions,
      completedTasks,
      guardDays,
      coinEntries,
      xpEntries,
      blockedAttempts,
    });
    return { summary, today, timezone };
  }

  return withUser(async (db) => {
    const tzResult = await db.query<{ timezone: string }>(
      "select timezone from public.profiles where id = $1 limit 1",
      [LOCAL_USER_ID],
    );
    const timezone = tzResult.rows[0]?.timezone || "UTC";
    const today = localDateInTimezone(timezone);
    const window = getReplayDateWindow(period, today);
    const cutoffIso = new Date(
      new Date(`${window.previousStartDate}T00:00:00Z`).getTime() - 86_400_000,
    ).toISOString();

    const [focusRes, taskRes, planRes, blockedRes, guardRows, coinRows, xpRows] =
      await Promise.all([
        db.query<{
          started_at: unknown;
          credited_minutes: unknown;
          is_valid: unknown;
          status: string;
        }>(
          `select started_at, credited_minutes, is_valid, status
             from public.focus_sessions
            where user_id = $1 and status = 'completed' and started_at >= $2::timestamptz`,
          [LOCAL_USER_ID, cutoffIso],
        ),
        db.query<{ completed_at: unknown; category: string | null }>(
          `select completed_at, category
             from public.tasks
            where user_id = $1 and status = 'completed'
              and completed_at is not null and completed_at >= $2::timestamptz`,
          [LOCAL_USER_ID, cutoffIso],
        ),
        db.query<{ plan_date: unknown; status: GuardPlanDayInput["status"] }>(
          `select to_char(plan_date, 'YYYY-MM-DD') as plan_date, status
             from public.daily_plans
            where user_id = $1 and plan_date >= $2::date and plan_date <= $3::date`,
          [LOCAL_USER_ID, window.startDate, window.endDate],
        ),
        db.query<{ started_at: unknown }>(
          `select started_at
             from public.usage_events
            where user_id = $1 and was_blocked = true and started_at >= $2::timestamptz`,
          [LOCAL_USER_ID, cutoffIso],
        ),
        optionalLocalQuery<{
          event_type: string;
          occurred_at: unknown;
          local_date: unknown;
          plan_id: string | null;
        }>(
          db,
          `select event_type, occurred_at, to_char(local_date, 'YYYY-MM-DD') as local_date, plan_id
             from public.protection_events
            where user_id = $1 and local_date >= $2::date and local_date <= $3::date
            order by occurred_at asc`,
          [LOCAL_USER_ID, window.startDate, window.endDate],
        ),
        optionalLocalQuery<{ delta: unknown; created_at: unknown }>(
          db,
          `select delta, created_at
             from public.coin_ledger
            where user_id = $1 and created_at >= $2::timestamptz and delta > 0`,
          [LOCAL_USER_ID, cutoffIso],
        ),
        optionalLocalQuery<{ xp: unknown; created_at: unknown }>(
          db,
          `select xp, created_at
             from public.rank_xp_ledger
            where user_id = $1 and created_at >= $2::timestamptz and xp > 0`,
          [LOCAL_USER_ID, cutoffIso],
        ),
      ]);

    const focusSessions: ReplayFocusRecord[] = focusRes.rows.map((row) => ({
      startedAt: isoString(row.started_at),
      creditedMinutes: Number(row.credited_minutes ?? 0) || 0,
      isValid: row.is_valid === true,
      status: String(row.status ?? ""),
    }));
    const completedTasks: ReplayTaskRecord[] = taskRes.rows.map((row) => ({
      completedAt: isoString(row.completed_at),
      category: row.category,
    }));
    const guardDays = buildGuardDays(
      window.currentDates,
      planRes.rows.map((row) => ({
        date: dateKey(row.plan_date),
        status: row.status,
      })),
      mapGuardEvents(guardRows),
    );
    const blockedAttempts: ReplayBlockedAttemptRecord[] = blockedRes.rows.map((row) => ({
      occurredAt: isoString(row.started_at),
    }));
    const coinEntries: ReplayCoinRecord[] = coinRows.map((row) => ({
      createdAt: isoString(row.created_at),
      delta: Number(row.delta ?? 0) || 0,
    }));
    const xpEntries: ReplayXpRecord[] = xpRows.map((row) => ({
      createdAt: isoString(row.created_at),
      xp: Number(row.xp ?? 0) || 0,
    }));

    const summary = buildReplaySummary({
      periodDays: period,
      today,
      timezone,
      focusSessions,
      completedTasks,
      guardDays,
      coinEntries,
      xpEntries,
      blockedAttempts,
    });
    return { summary, today, timezone };
  });
}
