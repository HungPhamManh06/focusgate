import type { PGlite } from "@electric-sql/pglite";

/**
 * Device authorization for the native Rank read endpoint (Phase 8).
 *
 * A native client may present the device id it registered with, but it can
 * never choose which account that device belongs to: the query is always scoped
 * by `user_id`, so a foreign device id is reported as `not_found` (the endpoint
 * answers 403) instead of leaking whether it exists.
 *
 * This module has no `server-only` marker and no `@/` alias so the Node test
 * runner can drive it against PGlite exactly as production drives it against
 * Supabase.
 */
export type RankDeviceAccess = "ok" | "revoked" | "not_found";

interface DeviceStatusRow {
  status: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isRankDeviceId(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

export async function checkRankDeviceAccessLocal(
  db: PGlite,
  userId: string,
  deviceId: string,
): Promise<RankDeviceAccess> {
  if (!isRankDeviceId(deviceId)) return "not_found";
  const result = await db.query<DeviceStatusRow>(
    "select status from public.devices where id = $1 and user_id = $2 limit 1",
    [deviceId, userId],
  );
  const row = result.rows[0];
  if (!row) return "not_found";
  return row.status === "active" ? "ok" : "revoked";
}
