import "server-only";

import { cache } from "react";
import type {
  RankAchievementOverview,
  RankClientAchievementActivity,
  RankEquippedIdentity,
  RankEquipSlot,
} from "@focusgate/shared-contracts";
import { RANK_CLIENT_MAX_RECENT_ACHIEVEMENTS } from "@focusgate/shared-contracts";
import { LOCAL_USER_ID, withUser } from "@/lib/db";
import { getSupabaseContext } from "@/lib/supabase/data-client";
import { createRankRpcError } from "./rank-diagnostics";
import {
  loadRankRecentAchievementsLocal,
  mapRankRecentAchievements,
} from "./rank-client-local";
import {
  equipRankUnlockLocal,
  loadRankAchievementsLocal,
  loadRankEquippedIdentityLocal,
  mapRankAchievementOverview,
  mapRankEquipResult,
  mapRankEquippedIdentity,
  type RankEquipResult,
} from "./rank-achievements-local";

export {
  mapRankAchievementOverview,
  mapRankEquipResult,
} from "./rank-achievements-local";
export type { RankEquipResult } from "./rank-achievements-local";

/**
 * Server-side LIFE RANK achievement and cosmetic layer (Phase 6).
 *
 * Neither function accepts a user id: identity comes from the authenticated
 * session (Supabase) or `withUser()` (local PGlite). No function here decides
 * progress, unlocks an achievement or supplies an XP amount — the database
 * evaluator owns all three.
 *
 * `rpc_get_rank_achievements()` also reconciles achievements for users who
 * accumulated verified progress before Phase 6 existed, so opening the screen
 * (or the dashboard summary) can never be the *only* thing that unlocks them.
 * A query error throws instead of degrading to an empty catalog.
 */
export async function getRankAchievementOverview(
  request?: Request,
): Promise<RankAchievementOverview> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const { data, error } = await ctx.supabase.rpc("rpc_get_rank_achievements");
    if (error) throw createRankRpcError(error);
    if (data === null || data === undefined) {
      throw new Error("Rank achievement query returned no data.");
    }
    return mapRankAchievementOverview(data, ctx.userId);
  }

  return withUser((db) => loadRankAchievementsLocal(db, LOCAL_USER_ID));
}

/**
 * Equips (or unequips, with `null`) one cosmetic slot.
 *
 * The slot and the unlock id are validated here as well as in SQL: the RPC
 * re-derives `auth.uid()`, checks ownership and rejects a title in the badge
 * slot. This call never awards XP.
 */
export async function equipRankUnlock(
  unlockId: string | null,
  slot: RankEquipSlot,
  request?: Request,
): Promise<RankEquipResult> {
  if (slot !== "badge" && slot !== "title") {
    throw new Error("Invalid cosmetic slot.");
  }
  if (unlockId !== null && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(unlockId)) {
    throw new Error("Invalid unlock id.");
  }

  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const { data, error } = await ctx.supabase.rpc("rpc_equip_rank_unlock", {
      p_unlock_id: unlockId,
      p_slot: slot,
    });
    if (error) throw new Error(error.message);
    if (data === null || data === undefined) {
      throw new Error("Equip request returned no data.");
    }
    return mapRankEquipResult(data);
  }

  return withUser((db) => equipRankUnlockLocal(db, unlockId, slot));
}

/**
 * The equipped title/badge the app shell shows. Deliberately read-only and
 * cheap: it does not run the achievement evaluator, so rendering the sidebar
 * never writes anything.
 */
async function getRankEquippedIdentityImpl(request?: Request): Promise<RankEquippedIdentity> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    // One round trip: `rpc_get_rank_equipped_identity()` (migration 0028) does
    // the cosmetics → inventory → definition join server-side, derives the user
    // from `auth.uid()` and returns only display data. The former three-query
    // sequence made the sidebar cost more requests than the local backend.
    const { data, error } = await ctx.supabase.rpc("rpc_get_rank_equipped_identity");
    if (error) throw new Error(error.message);
    if (data === null || data === undefined) {
      throw new Error("Equipped identity query returned no data.");
    }
    return mapRankEquippedIdentity(data);
  }

  return withUser((db) => loadRankEquippedIdentityLocal(db, LOCAL_USER_ID));
}

/**
 * The newest achievement unlocks, for the compact native summary (Phase 8).
 *
 * Unlike `getRankAchievementOverview()` this never reconciles state: it is a
 * bounded projection (1..5 rows) of unlocks that already exist, so a phone
 * refreshing its rank card cannot trigger an unlock or an XP award. It also
 * avoids shipping the whole 16-entry catalog to a client that only shows a few
 * lines.
 */
export async function getRankRecentAchievements(
  request?: Request,
  limit: number = RANK_CLIENT_MAX_RECENT_ACHIEVEMENTS,
): Promise<RankClientAchievementActivity[]> {
  const bounded = Math.min(
    Math.max(Math.trunc(Number.isFinite(limit) ? limit : 0) || RANK_CLIENT_MAX_RECENT_ACHIEVEMENTS, 1),
    RANK_CLIENT_MAX_RECENT_ACHIEVEMENTS,
  );

  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const { data, error } = await ctx.supabase.rpc("rpc_get_rank_recent_achievements", {
      p_limit: bounded,
    });
    if (error) throw new Error(error.message);
    return mapRankRecentAchievements(data);
  }

  return withUser((db) => loadRankRecentAchievementsLocal(db, bounded));
}

/** Memoized per request: the shell reads the equipped title/badge once. */
export const getRankEquippedIdentity = cache(getRankEquippedIdentityImpl);
