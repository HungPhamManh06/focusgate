import "server-only";

import type {
  RankDomainStat,
  RankOverview,
  RankSeason,
  RankXpEvent,
} from "@focusgate/shared-contracts";
import { LOCAL_USER_ID, withUser } from "@/lib/db";
import {
  getSupabaseContext,
  unwrapSupabase,
  type SupabaseSessionContext,
} from "@/lib/supabase/data-client";
import { createRankRpcError } from "./rank-diagnostics";
import {
  decodeRankHistoryCursor,
  encodeRankHistoryCursor,
  loadRankOverviewLocal,
  loadRankOverviewReadOnlyLocal,
  loadRankSeasonLocal,
  loadRankXpHistoryLocal,
  mapRankOverviewPayload,
  mapRankSeasonPayload,
  mapRankXpEvent,
  normalizeRankHistoryLimit,
  noteFromMetadata,
  type RankXpHistoryPage,
} from "./rank-local";

export type { RankXpHistoryPage } from "./rank-local";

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
export async function getCurrentRankSeason(request?: Request): Promise<RankSeason | null> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const { data, error } = await ctx.supabase.rpc("rpc_ensure_current_rank_season");
    if (error) throw createRankRpcError(error);
    if (data === null || data === undefined) return null;
    return mapRankSeasonPayload(data);
  }

  return withUser((db) => loadRankSeasonLocal(db));
}

function extractJoinedTaskTitle(tasksRelation: unknown): string | null {
  if (!tasksRelation) return null;
  if (Array.isArray(tasksRelation)) {
    const first = tasksRelation[0] as { title?: unknown } | undefined;
    return typeof first?.title === "string" && first.title.trim().length > 0
      ? first.title.trim()
      : null;
  }
  if (typeof tasksRelation === "object") {
    const title = (tasksRelation as { title?: unknown }).title;
    return typeof title === "string" && title.trim().length > 0 ? title.trim() : null;
  }
  return null;
}

/**
 * Enriches `task_completion` and `focus_session` events with their linked task
 * titles via RLS-scoped SELECTs on `daily_plan_tasks` and `focus_sessions`.
 * Non-fatal: if an auxiliary lookup fails, the original events are returned.
 */
async function enrichRankXpEventsSupabase(
  ctx: SupabaseSessionContext,
  events: RankXpEvent[],
): Promise<RankXpEvent[]> {
  const planTaskIds = Array.from(
    new Set(
      events
        .filter((e) => e.source === "task_completion" && !e.note && e.sourceId)
        .map((e) => e.sourceId as string),
    ),
  );
  const focusSessionIds = Array.from(
    new Set(
      events
        .filter((e) => e.source === "focus_session" && !e.note && e.sourceId)
        .map((e) => e.sourceId as string),
    ),
  );

  if (planTaskIds.length === 0 && focusSessionIds.length === 0) {
    return events;
  }

  const planTaskTitles = new Map<string, string>();
  const focusSessionLabels = new Map<string, string>();

  try {
    const [planTasksRes, focusSessionsRes] = await Promise.all([
      planTaskIds.length > 0
        ? ctx.supabase
            .from("daily_plan_tasks")
            .select("id, tasks(title)")
            .eq("user_id", ctx.userId)
            .in("id", planTaskIds)
        : Promise.resolve({ data: null, error: null }),
      focusSessionIds.length > 0
        ? ctx.supabase
            .from("focus_sessions")
            .select("id, credited_minutes, tasks(title)")
            .eq("user_id", ctx.userId)
            .in("id", focusSessionIds)
        : Promise.resolve({ data: null, error: null }),
    ]);

    if (!planTasksRes.error && Array.isArray(planTasksRes.data)) {
      for (const row of planTasksRes.data as Array<{ id: string; tasks: unknown }>) {
        const title = extractJoinedTaskTitle(row.tasks);
        if (title) planTaskTitles.set(row.id, title);
      }
    }

    if (!focusSessionsRes.error && Array.isArray(focusSessionsRes.data)) {
      for (const row of focusSessionsRes.data as Array<{
        id: string;
        credited_minutes: number | null;
        tasks: unknown;
      }>) {
        const title = extractJoinedTaskTitle(row.tasks);
        if (!title) continue;
        const mins =
          typeof row.credited_minutes === "number" && row.credited_minutes > 0
            ? row.credited_minutes
            : null;
        focusSessionLabels.set(row.id, mins ? `${title} · ${mins}m` : title);
      }
    }
  } catch {
    return events;
  }

  return events.map((event) => {
    if (event.note || !event.sourceId) return event;
    if (event.source === "task_completion") {
      const title = planTaskTitles.get(event.sourceId);
      return title ? { ...event, note: title } : event;
    }
    if (event.source === "focus_session") {
      const label = focusSessionLabels.get(event.sourceId);
      return label ? { ...event, note: label } : event;
    }
    return event;
  });
}

/**
 * Everything a rank screen needs in one read: the active season, season XP,
 * lifetime XP, the five domain stats of the current season, the ten newest XP
 * events and the timestamp of the latest XP.
 */
export async function getRankOverview(request?: Request): Promise<RankOverview> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const { data, error } = await ctx.supabase.rpc("rpc_get_rank_overview");
    if (error) throw createRankRpcError(error);
    if (data === null || data === undefined) {
      throw new Error("Rank overview query returned no data.");
    }
    const overview = mapRankOverviewPayload(data, ctx.userId);
    return {
      ...overview,
      recentEvents: await enrichRankXpEventsSupabase(ctx, overview.recentEvents),
    };
  }

  return withUser((db) => loadRankOverviewLocal(db, LOCAL_USER_ID));
}

/**
 * Pure write-free Rank overview for native client reads (`GET /api/agent/rank`).
 * Unlike `getRankOverview()`, this never materializes a missing season row.
 */
export async function getRankOverviewReadOnly(request?: Request): Promise<RankOverview> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const { data, error } = await ctx.supabase.rpc("rpc_get_rank_overview_readonly");
    if (error) throw createRankRpcError(error);
    if (data === null || data === undefined) {
      throw new Error("Rank overview read-only query returned no data.");
    }
    const overview = mapRankOverviewPayload(data, ctx.userId);
    return {
      ...overview,
      recentEvents: await enrichRankXpEventsSupabase(ctx, overview.recentEvents),
    };
  }

  return withUser((db) => loadRankOverviewReadOnlyLocal(db, LOCAL_USER_ID));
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

interface RankHistoryRow {
  id: string;
  domain: string;
  xp: number;
  source: string;
  source_id: string | null;
  created_at: string;
  metadata: unknown;
}

/**
 * One page of the user's XP history, newest first.
 *
 * `limit` is clamped to `1..50` (default 20) and `cursor` is the opaque value
 * from the previous page. Paging is keyed on `(created_at DESC, id DESC)`, so
 * an event written between two pages cannot duplicate or skip a row. The full
 * ledger is never loaded: the overview only carries the ten newest events and
 * longer history has to come through here.
 */
export async function getRankXpHistory(
  limit?: number | null,
  cursor?: string | null,
  request?: Request,
): Promise<RankXpHistoryPage> {
  const pageSize = normalizeRankHistoryLimit(limit);
  const position = decodeRankHistoryCursor(cursor);

  const ctx = await getSupabaseContext(request);
  if (ctx) {
    let query = ctx.supabase
      .from("rank_xp_ledger")
      .select("id, domain, xp, source, source_id, created_at, metadata")
      .eq("user_id", ctx.userId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(pageSize + 1);

    if (position) {
      // Values are quoted so a timestamp's `+` offset is not read as a space.
      query = query.or(
        `created_at.lt."${position.createdAt}",and(created_at.eq."${position.createdAt}",id.lt.${position.id})`,
      );
    }

    const rows = unwrapSupabase(await query) as RankHistoryRow[];
    const page = rows.slice(0, pageSize);
    const last = page[page.length - 1];

    const mappedEvents = page.map((row) =>
      mapRankXpEvent({ ...row, note: noteFromMetadata(row.metadata) }, ctx.userId),
    );

    return {
      events: await enrichRankXpEventsSupabase(ctx, mappedEvents),
      nextCursor:
        rows.length > pageSize && last
          ? encodeRankHistoryCursor({ createdAt: last.created_at, id: last.id })
          : null,
    };
  }

  return withUser((db) => loadRankXpHistoryLocal(db, LOCAL_USER_ID, pageSize, position));
}
