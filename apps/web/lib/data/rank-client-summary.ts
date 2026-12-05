import type {
  RankChallengeOverview,
  RankClientAchievementActivity,
  RankClientBoss,
  RankClientDomain,
  RankClientQuest,
  RankClientSummary,
  RankEquippedIdentity,
  RankOverview,
} from "@focusgate/shared-contracts";
import {
  RANK_CLIENT_CONTRACT_VERSION,
  RANK_CLIENT_MAX_ACTIVE_QUESTS,
  RANK_CLIENT_MAX_RECENT_ACHIEVEMENTS,
  parseRankClientSummary,
} from "@focusgate/shared-contracts";

/**
 * Assembles the compact native-client Rank summary (Phase 8).
 *
 * This module is intentionally free of `server-only` and of any database
 * access: it is a pure projection of four already-authoritative reads, so the
 * Node test runner can prove the mapping without a Next runtime. It copies
 * every tier, percentage and XP number the server produced — it never derives a
 * tier, an XP amount or a reward, and it never invents progress for a locked or
 * missing record.
 *
 * The finished payload is validated with `parseRankClientSummary()` before it
 * leaves this function, so an incoherent read fails loudly on the server instead
 * of reaching a phone or a desktop client as plausible-looking numbers.
 */

export interface RankClientSummaryInput {
  overview: RankOverview;
  challenges: RankChallengeOverview;
  /** Pre-validated unlocks from `rpc_get_rank_recent_achievements()` (max 5). */
  recentAchievements: RankClientAchievementActivity[];
  identity: RankEquippedIdentity;
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.floor(value)));
}

function mapDomain(overview: RankOverview): RankClientDomain[] {
  return overview.domains.map((domain) => ({
    domain: domain.domain,
    xp: domain.xp,
    tier: domain.tier,
    nextTier: domain.nextTier,
    xpToNextTier: domain.xpToNextTier,
    percentToNextTier: clampPercent(domain.percentToNextTier),
  }));
}

function mapQuest(quest: RankChallengeOverview["daily"][number]): RankClientQuest {
  return {
    id: quest.id,
    title: quest.title,
    titleVi: quest.titleVi ?? null,
    period: quest.period,
    domain: quest.domain,
    status: quest.status,
    progress: quest.progress,
    target: quest.target,
    xpReward: quest.xpReward,
    xpGranted: quest.xpGranted,
    expiresAt: quest.expiresAt,
  };
}

function mapBoss(overview: RankChallengeOverview): RankClientBoss | null {
  const boss = overview.boss;
  if (!boss) return null;
  return {
    title: boss.title,
    titleVi: boss.titleVi ?? null,
    domain: boss.domain,
    progress: boss.progress,
    target: boss.target,
    percent: boss.target > 0 ? clampPercent((boss.progress / boss.target) * 100) : 0,
    status: boss.status as RankClientBoss["status"],
    xpReward: boss.xpReward,
    xpGranted: boss.xpGranted,
  };
}

function latestTimestamp(values: Array<string | null | undefined>): string {
  let latest = 0;
  for (const value of values) {
    if (!value) continue;
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed) && parsed > latest) latest = parsed;
  }
  return new Date(latest > 0 ? latest : Date.now()).toISOString();
}

export function buildRankClientSummary(input: RankClientSummaryInput): RankClientSummary {
  const { overview, challenges, identity } = input;

  const active = [...challenges.daily, ...challenges.weekly]
    .filter((quest) => quest.status === "active")
    .sort((a, b) => {
      if (a.period !== b.period) return a.period === "daily" ? -1 : 1;
      return a.expiresAt.localeCompare(b.expiresAt);
    })
    .slice(0, RANK_CLIENT_MAX_ACTIVE_QUESTS)
    .map(mapQuest);

  const recentAchievements = input.recentAchievements.slice(
    0,
    RANK_CLIENT_MAX_RECENT_ACHIEVEMENTS,
  );

  const season = overview.season
    ? {
        id: overview.season.seasonId,
        label: overview.season.label,
        startsAt: overview.season.startsAt,
        endsAt: overview.season.endsAt,
        totalDays: overview.season.totalDays,
        remainingDays: overview.season.remainingDays,
        timezone: overview.season.timezone ?? challenges.timezone,
        isActive: overview.season.isActive,
      }
    : null;

  const summary: RankClientSummary = {
    contractVersion: RANK_CLIENT_CONTRACT_VERSION,
    seasonXp: overview.seasonXp,
    lifetimeXp: overview.lifetimeXp,
    tier: {
      tier: overview.rank.tier,
      tierIndex: overview.rank.tierIndex,
      nextTier: overview.rank.nextTier,
      xpToNextTier: overview.rank.xpToNextTier,
      percentToNextTier: clampPercent(overview.rank.percentToNextTier),
      isMaxTier: overview.rank.isMaxTier,
    },
    season,
    domains: mapDomain(overview),
    challenges: {
      daily: {
        total: challenges.daily.length,
        completed: challenges.daily.filter((quest) => quest.status === "completed").length,
      },
      weekly: {
        total: challenges.weekly.length,
        completed: challenges.weekly.filter((quest) => quest.status === "completed").length,
      },
      dailyXp: challenges.dailyXp,
      dailyCap: challenges.dailyCap,
      active,
    },
    boss: mapBoss(challenges),
    identity,
    recentAchievements,
    updatedAt: latestTimestamp([overview.updatedAt, challenges.updatedAt]),
  };

  const validated = parseRankClientSummary(summary);
  if (!validated.ok) {
    throw new Error(`Rank summary failed contract validation: ${validated.error}`);
  }
  return validated.value;
}
