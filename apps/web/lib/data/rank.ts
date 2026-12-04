import "server-only";

import type {
  RankDomainStat,
  RankOverview,
  RankSeason,
} from "@focusgate/shared-contracts";
import { LOCAL_USER_ID, withUser } from "@/lib/db";
import { getSupabaseContext } from "@/lib/supabase/data-client";
import {
  loadRankOverviewLocal,
  loadRankSeasonLocal,
  mapRankOverviewPayload,
  mapRankSeasonPayload,
} from "./rank-local";

/**
 * Server-side LIFE RANK read layer (Phase 3).
 *
 * Read-only by design: there is no function here that awards, adjusts or
 * deletes XP, and none accepts a user id. Every read is scoped to the
 * authenticated session - `auth.uid()` on Supabase, `LOCAL_USER_ID` inside an
 * `authenticated` transaction on the local PGlite workspace.
 *
 * Two backends, one contract:
 *   - Supabase: RPC `rpc_get_rank_overview` / `rpc_ensure_current_rank_season`
 *     through the session client (anon key + user JWT, never service-role).
 *   - Local: the same RPCs against PGlite in `withUser()`, which binds
 *     `request.jwt.claim.sub` and `role = authenticated`.
 *
 * Rank is derived from `seasonXp` by the shared domain engine; `lifetimeXp` is
 * returned for display only. A query error throws - it never degrades to zero
 * or to invented numbers.
 */

/** The season currently open for the signed-in user, if any. */
export async function getCurrentRankSeason(): Promise<RankSeason | null> {
  const ctx = await getSupabaseContext();
  if (ctx) {
    const { data, error } = await ctx.supabase.rpc("rpc_ensure_current_rank_season");
    if (error) throw new Error(error.message);
    if (data === null || data === undefined) return null;
    return mapRankSeasonPayload(data);
  }

  return withUser((db) => loadRankSeasonLocal(db));
}

/**
 * Everything a rank screen needs in one read: the active season, season XP,
 * lifetime XP, the five domain stats of the current season, the ten newest XP
 * events and the timestamp of the latest XP.
 */
export async function getRankOverview(): Promise<RankOverview> {
  const ctx = await getSupabaseContext();
  if (ctx) {
    const { data, error } = await ctx.supabase.rpc("rpc_get_rank_overview");
    if (error) throw new Error(error.message);
    if (data === null || data === undefined) {
      throw new Error("Rank overview query returned no data.");
    }
    return mapRankOverviewPayload(data, ctx.userId);
  }

  return withUser((db) => loadRankOverviewLocal(db, LOCAL_USER_ID));
}

/**
 * XP earned inside the current season - the competitive ladder input.
 *
 * Convenience wrapper: a page that needs several values should call
 * `getRankOverview()` once instead of calling these individually.
 */
export async function getSeasonXp(): Promise<number> {
  return (await getRankOverview()).seasonXp;
}

/** XP earned across every season. Never resets; never feeds the ladder. */
export async function getLifetimeXp(): Promise<number> {
  return (await getRankOverview()).lifetimeXp;
}

/** Per-domain XP for the current season, always all five domains in order. */
export async function getRankDomainStats(): Promise<RankDomainStat[]> {
  return (await getRankOverview()).domains;
}
