import "server-only";

import type {
  RankAchievementOverview,
  RankEquippedCosmetics,
  RankEquippedIdentity,
  RankEquipSlot,
} from "@focusgate/shared-contracts";
import { LOCAL_USER_ID, withUser } from "@/lib/db";
import { getSupabaseContext, unwrapSupabase } from "@/lib/supabase/data-client";
import {
  equipRankUnlockLocal,
  loadRankAchievementsLocal,
  loadRankEquippedIdentityLocal,
  mapRankAchievementOverview,
  mapRankEquipResult,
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
export async function getRankAchievementOverview(): Promise<RankAchievementOverview> {
  const ctx = await getSupabaseContext();
  if (ctx) {
    const { data, error } = await ctx.supabase.rpc("rpc_get_rank_achievements");
    if (error) throw new Error(error.message);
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
): Promise<RankEquipResult> {
  if (slot !== "badge" && slot !== "title") {
    throw new Error("Invalid cosmetic slot.");
  }
  if (unlockId !== null && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(unlockId)) {
    throw new Error("Invalid unlock id.");
  }

  const ctx = await getSupabaseContext();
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
export async function getRankEquippedIdentity(): Promise<RankEquippedIdentity> {
  const ctx = await getSupabaseContext();
  if (ctx) {
    const cosmetics = await ctx.supabase
      .from("rank_profile_cosmetics")
      .select("equipped_badge_id, equipped_title_id")
      .eq("user_id", ctx.userId)
      .maybeSingle();
    if (cosmetics.error) throw new Error(cosmetics.error.message);

    const row = (cosmetics.data ?? {}) as {
      equipped_badge_id?: string | null;
      equipped_title_id?: string | null;
    };
    const equipped: RankEquippedCosmetics = {
      badgeId: row.equipped_badge_id ?? null,
      titleId: row.equipped_title_id ?? null,
    };
    const ids = [equipped.badgeId, equipped.titleId].filter(
      (value): value is string => typeof value === "string",
    );
    if (ids.length === 0) return { badge: null, title: null };

    const owned = unwrapSupabase(
      await ctx.supabase
        .from("rank_user_unlocks")
        .select("id, unlock_type, definition_id")
        .eq("user_id", ctx.userId)
        .in("id", ids),
    ) as unknown as {
      id: string;
      unlock_type: string;
      definition_id: string;
    }[];

    const definitionIds = owned.map((entry) => entry.definition_id);
    const definitions =
      definitionIds.length === 0
        ? []
        : (unwrapSupabase(
            await ctx.supabase
              .from("rank_unlock_definitions")
              .select("id, title_en, title_vi, icon, color")
              .in("id", definitionIds),
          ) as unknown as {
            id: string;
            title_en: string;
            title_vi: string;
            icon: string;
            color: string;
          }[]);

    const byId = new Map(definitions.map((definition) => [definition.id, definition]));
    const item = (unlockId: string | null) => {
      if (!unlockId) return null;
      const unlock = owned.find((entry) => entry.id === unlockId);
      const definition = unlock ? byId.get(unlock.definition_id) : undefined;
      if (!unlock || !definition) return null;
      return {
        title: definition.title_en,
        titleVi: definition.title_vi,
        icon: definition.icon,
        color: definition.color,
      };
    };

    return { badge: item(equipped.badgeId), title: item(equipped.titleId) };
  }

  return withUser((db) => loadRankEquippedIdentityLocal(db, LOCAL_USER_ID));
}
