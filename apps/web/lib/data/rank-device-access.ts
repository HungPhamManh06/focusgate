import "server-only";

import type { SupabaseSessionContext } from "@/lib/supabase/data-client";
import { LOCAL_USER_ID, withUser } from "@/lib/db";
import {
  checkRankDeviceAccessLocal,
  isRankDeviceId,
  type RankDeviceAccess,
} from "./rank-device-access-local";

/**
 * Resolves whether the calling device may read the user's Rank state.
 *
 * Two backends, one answer: Supabase queries the session-scoped `devices` table
 * (never service-role), local PGlite runs the identical query inside an
 * `authenticated` transaction. The user id is always the authenticated one —
 * neither branch accepts an identity from the request body or query string.
 */
export async function resolveRankDeviceAccess(
  ctx: SupabaseSessionContext | null,
  deviceId: string | null,
): Promise<RankDeviceAccess> {
  if (!deviceId) return "ok";
  if (!isRankDeviceId(deviceId)) return "not_found";

  if (ctx) {
    const { data, error } = await ctx.supabase
      .from("devices")
      .select("status")
      .eq("id", deviceId)
      .eq("user_id", ctx.userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    const row = data as { status?: string } | null;
    if (!row) return "not_found";
    return row.status === "active" ? "ok" : "revoked";
  }

  return withUser((db) => checkRankDeviceAccessLocal(db, LOCAL_USER_ID, deviceId));
}
