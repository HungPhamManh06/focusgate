import type { RankDeviceAccess } from "../data/rank-device-access-local.ts";
import { isRankDeviceId } from "../data/rank-device-access-local.ts";

/**
 * HTTP guard for `GET /api/agent/rank` (Phase 8).
 *
 * Kept as a pure function so the auth/device matrix is testable without a Next
 * server: the route resolves *inputs* (is the token valid, did the session
 * resolve, does this device belong to the caller) and this decides the status.
 *
 * Order matters and is deliberate:
 *   1. authentication — a signed-out caller learns nothing about devices or data;
 *   2. malformed device id — a client bug is a 400, not a 403;
 *   3. device ownership / revocation — both are 403 and never reveal whether a
 *      foreign device exists;
 *   4. otherwise the read proceeds.
 */
export type RankApiGuardCode =
  | "ok"
  | "not_authenticated"
  | "invalid_request"
  | "device_revoked"
  | "device_not_found";

export interface RankApiGuard {
  status: 200 | 400 | 401 | 403;
  code: RankApiGuardCode;
}

export type RankApiAuthMode = "bearer" | "cookie";

export function parseAuthorizationHeader(request: Request): {
  present: boolean;
  token: string | null;
} {
  const authHeader = request.headers.get("authorization");
  if (authHeader === null) {
    return { present: false, token: null };
  }
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  const token = match?.[1]?.trim() || null;
  return { present: true, token };
}

export const RANK_API_GUARD_MESSAGES: Record<RankApiGuardCode, string> = {
  ok: "OK",
  not_authenticated: "Missing or invalid access token.",
  invalid_request: "Invalid or missing deviceId.",
  device_revoked: "This device has been revoked.",
  device_not_found: "Unknown device for this account.",
};

export function resolveRankApiGuard(input: {
  authorized: boolean;
  sessionResolved: boolean;
  authMode: RankApiAuthMode;
  deviceId: string | null;
  deviceAccess: RankDeviceAccess;
}): RankApiGuard {
  if (!input.authorized || !input.sessionResolved) {
    return { status: 401, code: "not_authenticated" };
  }
  if (input.authMode === "bearer") {
    if (!input.deviceId || !isRankDeviceId(input.deviceId)) {
      return { status: 400, code: "invalid_request" };
    }
  } else if (input.deviceId !== null && !isRankDeviceId(input.deviceId)) {
    return { status: 400, code: "invalid_request" };
  }
  if (input.deviceAccess === "revoked") {
    return { status: 403, code: "device_revoked" };
  }
  if (input.deviceAccess === "not_found") {
    return { status: 403, code: "device_not_found" };
  }
  return { status: 200, code: "ok" };
}
