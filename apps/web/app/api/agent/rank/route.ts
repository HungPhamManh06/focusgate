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
import {
  RANK_NO_STORE_HEADERS,
  handleRankGetRequest,
} from "@/lib/domain/rank-native-api";
import { getSupabaseContext } from "@/lib/supabase/data-client";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

/**
 * `GET /api/agent/rank` — read-only LIFE RANK summary for native clients.
 *
 * Phase 8/9. Android and the Windows agent render progression; they never decide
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

export async function GET(request: Request) {
  let cachedCtx: SupabaseSessionContext | null = null;

  const response = await handleRankGetRequest(request, {
    isAuthorized: isAuthorizedApiRequest,
    resolveSession: async (req) => {
      try {
        cachedCtx = await getSupabaseContext(req);
        return { resolved: true, userId: cachedCtx?.userId ?? null };
      } catch {
        // A configured deployment with no resolvable session is an auth failure,
        // not a backend failure.
        return { resolved: false, userId: null };
      }
    },
    checkDeviceAccess: (_req, _userId, deviceId) =>
      resolveRankDeviceAccess(cachedCtx, deviceId),
    loadSummaryInputs: async (req) => {
      const [overview, challenges, recentAchievements, identity] = await Promise.all([
        getRankOverviewReadOnly(req),
        getRankChallengeOverviewReadOnly(req),
        getRankRecentAchievements(req),
        getRankEquippedIdentity(req),
      ]);
      return { overview, challenges, recentAchievements, identity };
    },
    formatDbError: friendlyDbError,
  });

  return NextResponse.json(response.body, {
    status: response.status,
    headers: response.headers,
  });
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
    { status: 405, headers: { ...RANK_NO_STORE_HEADERS, Allow: "GET" } },
  );
}

export const POST = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
