import "server-only";

import type { RankEquippedFrame } from "@focusgate/shared-contracts";
import { withUser } from "@/lib/db";
import { getSupabaseContext } from "@/lib/supabase/data-client";
import {
  equipRankFrameLocal,
  loadRankSeasonRecapsLocal,
  mapRankSeasonRecapOverview,
  type RankSeasonRecapOverview,
} from "./rank-recap-local";

export type { RankSeasonRecap, RankSeasonRecapOverview } from "./rank-recap-local";

/**
 * Loads all seasons (completed + active live preview) and the currently equipped
 * Season Rank Frame. Gracefully degrades to an empty recap if migration 0033
 * has not been pushed to a hosted Supabase project yet.
 */
export async function getRankSeasonRecaps(
  request?: Request,
): Promise<RankSeasonRecapOverview> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const { data, error } = await ctx.supabase.rpc("rpc_get_rank_season_recaps");
    if (error) {
      // Schema-drift resilience: if migration 0033 is not yet applied on hosted
      // Supabase, return an empty recap instead of breaking `/rank` or `/settings`.
      if (error.code === "PGRST202" || error.code === "42883") {
        return { seasons: [], equippedFrame: null };
      }
      throw new Error(error.message);
    }
    return mapRankSeasonRecapOverview(data);
  }

  return withUser((db) => loadRankSeasonRecapsLocal(db));
}

export async function equipRankFrame(
  seasonId: string | null,
  request?: Request,
): Promise<RankEquippedFrame | null> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const { data, error } = await ctx.supabase.rpc("rpc_equip_rank_frame", {
      p_season_id: seasonId,
    });
    if (error) throw new Error(error.message);
    const frame = (data as { frame?: RankEquippedFrame | null } | null)?.frame ?? null;
    return frame;
  }

  return withUser((db) => equipRankFrameLocal(db, seasonId));
}
