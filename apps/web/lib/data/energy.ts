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
    const today = localDateInTimezone(timezone);
    const cutoff = new Date();
    // approximate; server path is authoritative
    const result = await db.query<{ local_date: string; energy_level: string }>(
      "select local_date, energy_level from public.energy_checkins where user_id = $1 and local_date >= $2 order by local_date desc",
      [LOCAL_USER_ID, today],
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
      await ctx.supabase.rpc("rpc_energy_checkin_set", {
        p_local_date: today,
        p_energy_level: energyLevel,
      }),
    ) as { localDate: string; energyLevel: string };
    return { localDate: data.localDate, energyLevel: data.energyLevel as EnergyLevelValue };
  }

  return withUser(async (db) => {
    const tzRes = await db.query<{ timezone: string }>(
      "select timezone from public.profiles where id = $1",
      [LOCAL_USER_ID],
    );
    const timezone = tzRes.rows[0]?.timezone ?? "UTC";
    const today = localDateInTimezone(timezone);
    await db.query(
      `insert into public.energy_checkins (user_id, local_date, energy_level)
       values ($1, $2, $3)
       on conflict (user_id, local_date) do update
         set energy_level = excluded.energy_level, updated_at = now()`,
      [LOCAL_USER_ID, today, energyLevel],
    );
    return { localDate: today, energyLevel };
  });
}