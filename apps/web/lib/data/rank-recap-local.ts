import type { PGlite } from "@electric-sql/pglite";
import type {
  RankDomain,
  RankEquippedFrame,
  RankSeasonStatus,
  RankTier,
} from "@focusgate/shared-contracts";
import { RANK_DOMAINS, RANK_TIERS } from "../domain/rank-config.ts";
import {
  getRankDivisionProgress,
  type RankDivision,
} from "../domain/rank-engine.ts";

export interface RankSeasonRecap {
  seasonId: string;
  seasonNumber: number;
  label: string;
  status: RankSeasonStatus;
  startsAt: string;
  endsAt: string;
  completedAt: string | null;
  timezone: string;
  seasonXp: number;
  tier: RankTier;
  division: RankDivision | null;
  tasksCompleted: number;
  focusSessions: number;
  focusMinutes: number;
  topDomain: RankDomain | null;
  topDomainXp: number;
  bossDefeated: boolean;
  bossTitle: string | null;
  bossTitleVi: string | null;
}

export interface RankSeasonRecapOverview {
  seasons: RankSeasonRecap[];
  equippedFrame: RankEquippedFrame | null;
}

type JsonObject = Record<string, unknown>;

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toInt(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return Math.max(0, Math.trunc(value));
  if (typeof value === "string" && /^\d+$/.test(value.trim())) return Number.parseInt(value.trim(), 10);
  return 0;
}

function toNullableString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function toDomain(value: unknown): RankDomain | null {
  return typeof value === "string" && (RANK_DOMAINS as readonly string[]).includes(value)
    ? (value as RankDomain)
    : null;
}

function toFrame(value: unknown): RankEquippedFrame | null {
  if (!isJsonObject(value)) return null;
  const tier = typeof value.tier === "string" ? value.tier : null;
  if (!tier || !RANK_TIERS.some((entry) => entry.tier === tier)) return null;
  const seasonNumber = Math.max(1, toInt(value.seasonNumber) || 1);
  return { tier: tier as RankTier, seasonNumber };
}

export function mapRankSeasonRecapOverview(payload: unknown): RankSeasonRecapOverview {
  if (!isJsonObject(payload)) {
    return { seasons: [], equippedFrame: null };
  }

  const rawSeasons = Array.isArray(payload.seasons) ? payload.seasons : [];
  const seasons: RankSeasonRecap[] = [];

  for (const item of rawSeasons) {
    if (!isJsonObject(item)) continue;
    const seasonId = toNullableString(item.seasonId);
    const label = toNullableString(item.label);
    const startsAt = toNullableString(item.startsAt);
    const endsAt = toNullableString(item.endsAt);
    if (!seasonId || !label || !startsAt || !endsAt) continue;

    const seasonXp = toInt(item.seasonXp);
    const div = getRankDivisionProgress(seasonXp);

    seasons.push({
      seasonId,
      seasonNumber: Math.max(1, toInt(item.seasonNumber) || 1),
      label,
      status: item.status === "completed" ? "completed" : "active",
      startsAt,
      endsAt,
      completedAt: toNullableString(item.completedAt),
      timezone: toNullableString(item.timezone) ?? "UTC",
      seasonXp,
      tier: div.tier,
      division: div.division,
      tasksCompleted: toInt(item.tasksCompleted),
      focusSessions: toInt(item.focusSessions),
      focusMinutes: toInt(item.focusMinutes),
      topDomain: toDomain(item.topDomain),
      topDomainXp: toInt(item.topDomainXp),
      bossDefeated: item.bossDefeated === true,
      bossTitle: toNullableString(item.bossTitle),
      bossTitleVi: toNullableString(item.bossTitleVi),
    });
  }

  return {
    seasons,
    equippedFrame: toFrame(payload.equippedFrame),
  };
}

export async function loadRankSeasonRecapsLocal(db: PGlite): Promise<RankSeasonRecapOverview> {
  const result = await db.query<{ res: unknown }>(
    "select public.rpc_get_rank_season_recaps() as res",
  );
  return mapRankSeasonRecapOverview(result.rows[0]?.res);
}

export async function equipRankFrameLocal(
  db: PGlite,
  seasonId: string | null,
): Promise<RankEquippedFrame | null> {
  const result = await db.query<{ res: { frame?: unknown } }>(
    "select public.rpc_equip_rank_frame($1::uuid) as res",
    [seasonId],
  );
  return toFrame(result.rows[0]?.res?.frame);
}
