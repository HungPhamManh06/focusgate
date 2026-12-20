import "server-only";

import { LOCAL_USER_ID, withUser } from "@/lib/db";
import {
  assertSupabaseOk,
  getSupabaseContext,
  getSupabaseUserTimezone,
  localDateInTimezone,
  unwrapSupabase,
} from "@/lib/supabase/data-client";

export type EnergyLevelValue = "high" | "medium" | "low";

export interface EnergyCheckin {
  localDate: string;
  energyLevel: EnergyLevelValue;
  updatedAtMs?: number;
  rewardApplied?: boolean;
  coinsEarned?: number;
  balance?: number;
  version?: number;
  walletUpdatedAtMs?: number;
}

export async function getTodayEnergyCheckin(
  request?: Request,
): Promise<EnergyCheckin | null> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const timezone = await getSupabaseUserTimezone(ctx.supabase, ctx.userId);
    const today = localDateInTimezone(timezone);
    const data = unwrapSupabase(
      await ctx.supabase.rpc("rpc_energy_checkin_get", { p_local_date: today }),
    ) as { localDate: string; energyLevel: string } | null;
    if (!data) return null;
    return { localDate: data.localDate, energyLevel: data.energyLevel as EnergyLevelValue };
  }

  return withUser(async (db) => {
    const tzRes = await db.query<{ timezone: string }>(
      "select timezone from public.profiles where id = $1",
      [LOCAL_USER_ID],
    );
    const timezone = tzRes.rows[0]?.timezone ?? "UTC";
    const today = localDateInTimezone(timezone);
    const result = await db.query<{ energy_level: string }>(
      "select energy_level from public.energy_checkins where user_id = $1 and local_date = $2",
      [LOCAL_USER_ID, today],
    );
    if (!result.rows[0]) return null;
    return { localDate: today, energyLevel: result.rows[0].energy_level as EnergyLevelValue };
  });
}

export async function getEnergyHistory(
  days: number = 7,
  request?: Request,
): Promise<Array<{ localDate: string; energyLevel: EnergyLevelValue }>> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const data = unwrapSupabase(
      await ctx.supabase.rpc("rpc_energy_checkin_history", { p_days: days }),
    ) as Array<{ localDate: string; energyLevel: string }> | null;
    if (!Array.isArray(data)) return [];
    return data.map((row) => ({
      localDate: row.localDate,
      energyLevel: row.energyLevel as EnergyLevelValue,
    }));
  }
  return withUser(async (db) => {
    const tzRes = await db.query<{ timezone: string }>(
      "select timezone from public.profiles where id = $1",
      [LOCAL_USER_ID],
    );
    const timezone = tzRes.rows[0]?.timezone ?? "UTC";
    const safeDays = Number.isFinite(days)
      ? Math.max(1, Math.min(30, Math.trunc(days)))
      : 7;
    const cutoffRes = await db.query<{ cutoff: string }>(
      "select ((now() at time zone $1)::date - ($2 - 1))::text as cutoff",
      [timezone, safeDays],
    );
    const cutoff = cutoffRes.rows[0]?.cutoff ?? localDateInTimezone(timezone);
    const today = localDateInTimezone(timezone);
    const result = await db.query<{ local_date: string; energy_level: string }>(
      "select local_date, energy_level from public.energy_checkins where user_id = $1 and local_date >= $2 and local_date <= $3 order by local_date desc",
      [LOCAL_USER_ID, cutoff, today],
    );
    return result.rows.map((r) => ({
      localDate: r.local_date,
      energyLevel: r.energy_level as EnergyLevelValue,
    }));
  });
}

export async function setTodayEnergyCheckin(
  energyLevel: EnergyLevelValue,
  request?: Request,
): Promise<EnergyCheckin> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const timezone = await getSupabaseUserTimezone(ctx.supabase, ctx.userId);
    const today = localDateInTimezone(timezone);
    const data = unwrapSupabase(
      await ctx.supabase.rpc("rpc_energy_checkin_set_and_reward", {
        p_local_date: today,
        p_energy_level: energyLevel,
      }),
    ) as {
      localDate: string;
      energyLevel: string;
      updatedAtMs?: number;
      rewardApplied?: boolean;
      coinsEarned?: number;
      balance?: number;
      version?: number;
      walletUpdatedAtMs?: number;
    };
    return {
      localDate: data.localDate,
      energyLevel: data.energyLevel as EnergyLevelValue,
      updatedAtMs: data.updatedAtMs,
      rewardApplied: data.rewardApplied,
      coinsEarned: data.coinsEarned,
      balance: data.balance,
      version: data.version,
      walletUpdatedAtMs: data.walletUpdatedAtMs,
    };
  }

  return withUser(async (db) => {
    const tzRes = await db.query<{ timezone: string }>(
      "select timezone from public.profiles where id = $1",
      [LOCAL_USER_ID],
    );
    const timezone = tzRes.rows[0]?.timezone ?? "UTC";
    const today = localDateInTimezone(timezone);
    const result = await db.query<{ result: unknown }>(
      "select public.rpc_energy_checkin_set_and_reward($1, $2) as result",
      [today, energyLevel],
    );
    const data = result.rows[0]?.result as {
      localDate: string;
      energyLevel: string;
      updatedAtMs?: number;
      rewardApplied?: boolean;
      coinsEarned?: number;
      balance?: number;
      version?: number;
      walletUpdatedAtMs?: number;
    };
    return {
      localDate: data.localDate,
      energyLevel: data.energyLevel as EnergyLevelValue,
      updatedAtMs: data.updatedAtMs,
      rewardApplied: data.rewardApplied,
      coinsEarned: data.coinsEarned,
      balance: data.balance,
      version: data.version,
      walletUpdatedAtMs: data.walletUpdatedAtMs,
    };
  });
}