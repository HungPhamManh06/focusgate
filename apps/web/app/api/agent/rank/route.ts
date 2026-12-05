import { NextResponse } from "next/server";
import type { SupabaseSessionContext } from "@/lib/supabase/data-client";
import { friendlyDbError } from "@/lib/data/errors";
import { getRankOverviewReadOnly } from "@/lib/data/rank";
import { getRankChallengeOverviewReadOnly } from "@/lib/data/rank-challenges";
import {
  getRankEquippedIdentity,
  getRankRecentAchievements,
} from "@/lib/data/rank-achievements";
import { resolveRankDeviceAccess } from "@/lib/data/rank-device-access";
import { buildRankClientSummary } from "@/lib/data/rank-client-summary";
import {
  RANK_API_GUARD_MESSAGES,
  type RankApiAuthMode,
  resolveRankApiGuard,
} from "@/lib/domain/rank-native-api";
import { isRankDeviceId } from "@/lib/data/rank-device-access-local";
import { getSupabaseContext } from "@/lib/supabase/data-client";
import {
  isAuthorizedApiRequest,
  parseAuthorizationHeader,
} from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

/**
 * `GET /api/agent/rank` — read-only LIFE RANK summary for native clients.
 *
 * Phase 8. Android and the Windows agent render progression; they never decide
 * it. This route:
 *   * authenticates the bearer token (or the session cookie for the web shell);
 *   * verifies that a supplied `deviceId` belongs to the caller and is active;
 *   * derives the user from the authenticated request — there is no user id
 *     parameter anywhere in this file;
 *   * returns one bounded contract (`rank-client.ts`) assembled from four
 *     authoritative reads (overview, challenges, identity, recent unlocks) and
 *     validated before it is written;
 *   * exposes no mutation: there is no body, and every non-GET verb is a 405.
 *
 * Failures never degrade to zero XP: a database error is a 503 with an error
 * code, so a client keeps showing its cached snapshot instead of a fake "0 XP".
 */

function errorResponse(code: string, message: string, status: number) {
  return NextResponse.json({ error: { code, message } }, { status, headers: NO_STORE_HEADERS });
}

export async function GET(request: Request) {
  const auth = parseAuthorizationHeader(request);
  const authMode: RankApiAuthMode = auth.present ? "bearer" : "cookie";
  const authorized = await isAuthorizedApiRequest(request);

  let ctx: SupabaseSessionContext | null = null;
  let sessionResolved = authorized;
  if (authorized) {
    try {
      ctx = await getSupabaseContext(request);
    } catch {
      // A configured deployment with no resolvable session is an auth failure,
      // not a backend failure.
      sessionResolved = false;
    }
  }

  const deviceId = new URL(request.url).searchParams.get("deviceId");

  let deviceAccess = "ok" as Awaited<ReturnType<typeof resolveRankDeviceAccess>>;
  if (authorized && sessionResolved && isRankDeviceId(deviceId)) {
    try {
      deviceAccess = await resolveRankDeviceAccess(ctx, deviceId);
    } catch (error) {
      return errorResponse("rank_read_failed", friendlyDbError(error), 503);
    }
  }

  const guard = resolveRankApiGuard({
    authorized,
    sessionResolved,
    authMode,
    deviceId,
    deviceAccess,
  });
  if (guard.status !== 200) {
    return errorResponse(guard.code, RANK_API_GUARD_MESSAGES[guard.code], guard.status);
  }

  try {
    const [overview, challenges, recentAchievements, identity] = await Promise.all([
      getRankOverviewReadOnly(request),
      getRankChallengeOverviewReadOnly(request),
      getRankRecentAchievements(request),
      getRankEquippedIdentity(request),
    ]);

    const summary = buildRankClientSummary({
      overview,
      challenges,
      recentAchievements,
      identity,
    });

    return NextResponse.json(summary, { headers: NO_STORE_HEADERS });
  } catch (error) {
    return errorResponse("rank_read_failed", friendlyDbError(error), 503);
  }
}

/**
 * Any write attempt is rejected explicitly so a buggy (or hostile) client gets a
 * clear 405 instead of an accidental mutation surface. Rank state is only ever
 * written by the database engine from verified events.
 */
function methodNotAllowed() {
  return NextResponse.json(
    {
      error: {
        code: "method_not_allowed",
        message: "LIFE RANK is read-only for native clients.",
      },
    },
    { status: 405, headers: { ...NO_STORE_HEADERS, Allow: "GET" } },
  );
}

export const POST = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
