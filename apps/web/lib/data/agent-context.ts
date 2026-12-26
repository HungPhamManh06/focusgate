import "server-only";

import { LOCAL_USER_ID, withUser } from "@/lib/db";
import { isoWeekdayFromDate } from "@/lib/domain/agent-planner";
import {
  getSupabaseContext,
  getSupabaseUserTimezone,
  localDateInTimezone,
} from "@/lib/supabase/data-client";

export interface AgentUserToday {
  /** Local calendar date for the authenticated user, `YYYY-MM-DD`. */
  today: string;
  /** ISO weekday for `today`, Monday = 1 … Sunday = 7. */
  isoDay: number;
  timezone: string;
}

/**
 * Resolves "today" in the authenticated user's profile timezone, using the
 * bearer session when present and the local PGlite profile otherwise.
 */
export async function resolveUserToday(request?: Request): Promise<AgentUserToday> {
  const ctx = await getSupabaseContext(request);
  let timezone = "UTC";
  if (ctx) {
    timezone = await getSupabaseUserTimezone(ctx.supabase, ctx.userId);
  } else {
    timezone = await withUser(async (db) => {
      const res = await db.query<{ timezone: string | null }>(
        "select timezone from public.profiles where id = $1 limit 1",
        [LOCAL_USER_ID],
      );
      return res.rows[0]?.timezone || "UTC";
    });
  }
  const today = localDateInTimezone(timezone);
  return { today, isoDay: isoWeekdayFromDate(today), timezone };
}
