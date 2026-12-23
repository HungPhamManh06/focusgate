import "server-only";

import { LOCAL_USER_ID, withUser } from "@/lib/db";
import {
  getSupabaseContext,
  getSupabaseUserTimezone,
  localDateInTimezone,
  unwrapSupabase,
} from "@/lib/supabase/data-client";
import {
  buildGuardOverview,
  recentLocalDates,
  type GuardEventInput,
  type GuardEventType,
  type GuardOverview,
  type GuardPlanDayInput,
} from "@/lib/domain/guard-integrity";

const GUARD_EVENT_TYPES: ReadonlyArray<GuardEventType> = [
  "monitoring_disabled",
  "monitoring_rearmed",
  "bounded_break_started",
];

export interface ProtectionEventInput {
  deviceId: string | null;
  eventType: GuardEventType;
  reasonCode?: string | null;
  pendingMustDo?: number;
  remainingFocusMinutes?: number;
  occurredAt: string;
  clientKey: string;
  notifyPartner?: boolean;
}

export interface ProtectionEventResult {
  recorded: boolean;
  duplicate: boolean;
  partnerNotified: number;
}

export interface GuardShieldBonusResult {
  applied: boolean;
  coinsEarned: number;
  balance?: number;
  reason?: string;
}

function toEventInput(row: {
  event_type: string;
  occurred_at: string | Date;
  local_date: string | Date;
  plan_id: string | null;
}): GuardEventInput {
  const type = GUARD_EVENT_TYPES.includes(row.event_type as GuardEventType)
    ? (row.event_type as GuardEventType)
    : "bounded_break_started";
  const occurredAt =
    row.occurred_at instanceof Date ? row.occurred_at.toISOString() : String(row.occurred_at);
  const localDate = String(row.local_date).slice(0, 10);
  return { eventType: type, occurredAt, localDate, planId: row.plan_id };
}

export async function getGuardOverview(request?: Request): Promise<GuardOverview> {
  const dates = (timezone: string) => recentLocalDates(timezone, 7);
  const ctx = await getSupabaseContext(request);

  if (ctx) {
    const timezone = await getSupabaseUserTimezone(ctx.supabase, ctx.userId);
    const today = localDateInTimezone(timezone);
    const allDates = dates(timezone);
    const start = allDates[0]!;
    const [eventsRes, plansRes] = await Promise.all([
      ctx.supabase
        .from("protection_events")
        .select("event_type, occurred_at, local_date, plan_id")
        .eq("user_id", ctx.userId)
        .gte("local_date", start)
        .lte("local_date", today)
        .order("occurred_at", { ascending: true }),
      ctx.supabase
        .from("daily_plans")
        .select("id, plan_date, status")
        .eq("user_id", ctx.userId)
        .gte("plan_date", start)
        .lte("plan_date", today),
    ]);
    const eventRows = unwrapSupabase(eventsRes) as Array<{
      event_type: string;
      occurred_at: string | Date;
      local_date: string | Date;
      plan_id: string | null;
    }>;
    const planRows = unwrapSupabase(plansRes) as Array<{
      id: string;
      plan_date: string | Date;
      status: GuardPlanDayInput["status"];
    }>;
    return buildGuardOverview({
      today,
      timezone,
      dates: allDates,
      events: eventRows.map(toEventInput),
      plans: planRows.map((row) => ({
        date: String(row.plan_date).slice(0, 10),
        planId: row.id,
        status: row.status,
      })),
    });
  }

  return withUser(async (db) => {
    const tzRes = await db.query<{ timezone: string }>(
      `select timezone from public.profiles where id = $1 limit 1`,
      [LOCAL_USER_ID],
    );
    const timezone = tzRes.rows[0]?.timezone || "UTC";
    const today = localDateInTimezone(timezone);
    const allDates = dates(timezone);
    const start = allDates[0]!;
    const [eventsRes, plansRes] = await Promise.all([
      db.query<{
        event_type: string;
        occurred_at: string | Date;
        local_date: string | Date;
        plan_id: string | null;
      }>(
        `select event_type, occurred_at, local_date, plan_id
         from public.protection_events
         where user_id = $1 and local_date >= $2::date and local_date <= $3::date
         order by occurred_at asc`,
        [LOCAL_USER_ID, start, today],
      ),
      db.query<{ id: string; plan_date: string | Date; status: GuardPlanDayInput["status"] }>(
        `select id, plan_date, status
         from public.daily_plans
         where user_id = $1 and plan_date >= $2::date and plan_date <= $3::date`,
        [LOCAL_USER_ID, start, today],
      ),
    ]);
    return buildGuardOverview({
      today,
      timezone,
      dates: allDates,
      events: eventsRes.rows.map(toEventInput),
      plans: plansRes.rows.map((row) => ({
        date: String(row.plan_date).slice(0, 10),
        planId: row.id,
        status: row.status,
      })),
    });
  });
}

export async function recordProtectionEvent(
  input: ProtectionEventInput,
  request?: Request,
): Promise<ProtectionEventResult> {
  const args = {
    p_device_id: input.deviceId,
    p_event_type: input.eventType,
    p_reason_code: input.reasonCode ?? null,
    p_pending_must_do: Math.min(50, Math.max(0, Math.trunc(input.pendingMustDo ?? 0))),
    p_remaining_focus_minutes: Math.min(
      2000,
      Math.max(0, Math.trunc(input.remainingFocusMinutes ?? 0)),
    ),
    p_occurred_at: input.occurredAt,
    p_client_key: input.clientKey,
    p_notify_partner: Boolean(input.notifyPartner),
  };
  const mapResult = (raw: unknown): ProtectionEventResult => {
    const row = (raw ?? {}) as Record<string, unknown>;
    return {
      recorded: row.recorded === true,
      duplicate: row.duplicate === true,
      partnerNotified: Number(row.partnerNotified ?? 0) || 0,
    };
  };

  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const data = unwrapSupabase(await ctx.supabase.rpc("rpc_record_protection_event", args));
    return mapResult(data);
  }

  return withUser(async (db) => {
    const result = await db.query<{ result: unknown }>(
      `select public.rpc_record_protection_event(
         $1::uuid, $2::text, $3::text, $4::int, $5::int, $6::timestamptz, $7::text, $8::boolean
       ) as result`,
      [
        args.p_device_id,
        args.p_event_type,
        args.p_reason_code,
        args.p_pending_must_do,
        args.p_remaining_focus_minutes,
        args.p_occurred_at,
        args.p_client_key,
        args.p_notify_partner,
      ],
    );
    return mapResult(result.rows[0]?.result);
  });
}

export async function claimGuardShieldBonus(request?: Request): Promise<GuardShieldBonusResult> {
  const mapResult = (raw: unknown): GuardShieldBonusResult => {
    const row = (raw ?? {}) as Record<string, unknown>;
    const balance = Number(row.balance);
    return {
      applied: row.applied === true,
      coinsEarned: Number(row.coinsEarned ?? 0) || 0,
      ...(Number.isFinite(balance) ? { balance } : {}),
      ...(typeof row.reason === "string" ? { reason: row.reason } : {}),
    };
  };

  try {
    const ctx = await getSupabaseContext(request);
    if (ctx) {
      const data = unwrapSupabase(await ctx.supabase.rpc("rpc_claim_guard_shield_bonus"));
      return mapResult(data);
    }
    return await withUser(async (db) => {
      const result = await db.query<{ result: unknown }>(
        "select public.rpc_claim_guard_shield_bonus() as result",
      );
      return mapResult(result.rows[0]?.result);
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("not_authenticated")) throw error;
    return { applied: false, coinsEarned: 0, reason: "unavailable" };
  }
}

