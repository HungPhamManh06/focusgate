import "server-only";

import type { RankChallengeOverview } from "@focusgate/shared-contracts";
import { LOCAL_USER_ID, withUser } from "@/lib/db";
import { getSupabaseContext } from "@/lib/supabase/data-client";
import { createRankRpcError } from "./rank-diagnostics";
import {
  loadRankChallengesLocal,
  loadRankChallengesReadOnlyLocal,
  mapRankChallengeOverview,
} from "./rank-challenges-local";

export { mapRankChallengeOverview } from "./rank-challenges-local";

/**
 * Server-side LIFE RANK challenge read layer (Phase 5).
 *
 * Read-only: there is no function here that advances a quest, damages a boss or
 * awards XP, and none accepts a user id. Progress is produced exclusively by the
 * database triggers in migration 0024, from the same verified events that award
 * rank XP.
 *
 * `rpc_get_rank_challenges()` materialises the caller's current daily/weekly
 * assignments and season boss if they are missing (idempotently, behind an
 * advisory lock), then returns them. Repeated calls therefore never create new
 * challenges. A query error throws: it never degrades to "no quests".
 */
export async function getRankChallengeOverview(
  request?: Request,
): Promise<RankChallengeOverview> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const { data, error } = await ctx.supabase.rpc("rpc_get_rank_challenges");
    if (error) throw createRankRpcError(error);
    if (data === null || data === undefined) {
      throw new Error("Rank challenge query returned no data.");
    }
    return mapRankChallengeOverview(data, ctx.userId);
  }

  return withUser((db) => loadRankChallengesLocal(db, LOCAL_USER_ID));
}

/**
 * Pure write-free challenge read for native clients (`GET /api/agent/rank`).
 * Never creates seasons, daily/weekly quests, or boss rows.
 */
export async function getRankChallengeOverviewReadOnly(
  request?: Request,
): Promise<RankChallengeOverview> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const { data, error } = await ctx.supabase.rpc("rpc_get_rank_challenges_readonly");
    if (error) throw createRankRpcError(error);
    if (data === null || data === undefined) {
      throw new Error("Rank challenge read-only query returned no data.");
    }
    return mapRankChallengeOverview(data, ctx.userId);
  }

  return withUser((db) => loadRankChallengesReadOnlyLocal(db, LOCAL_USER_ID));
}
