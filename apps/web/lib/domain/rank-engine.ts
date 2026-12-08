import type {
  RankDomain,
  RankDomainStat,
  RankProgress,
  RankQuestXpInput,
  RankSeason,
  RankSeasonProgress,
  RankTier,
  RankXpEvent,
} from "@focusgate/shared-contracts";

import {
  RANK_DOMAINS,
  RANK_QUEST_BASE_XP,
  RANK_TIERS,
} from "./rank-config.ts";

/**
 * LIFE RANK domain engine.
 *
 * Pure, platform-neutral functions: no React, Next.js, database, network or
 * browser APIs, and no global mutable state. Every XP amount and threshold is
 * read from `rank-config.ts`. All entry points sanitize their input so a bad
 * value (negative, NaN, Infinity, fractional, malformed event) degrades to a
 * valid result instead of throwing.
 */

const MS_PER_DAY = 86_400_000;

/**
 * Local calendar day index (days since 1970-01-01 in `timeZone`).
 *
 * `Date.UTC` is used only as calendar arithmetic on the *local* wall-clock
 * date reported by `Intl`; the result is a day number, never an instant. This
 * is what makes a 30-day season mean 30 local dates even when the window
 * contains a 23- or 25-hour DST day. Returns null for an unknown zone.
 */
function localDayIndex(ms: number, timeZone: string): number | null {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date(ms));
    const read = (type: string) => Number(parts.find((part) => part.type === type)?.value);
    const year = read("year");
    const month = read("month");
    const day = read("day");
    if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
      return null;
    }
    return Math.round(Date.UTC(year, month - 1, day) / MS_PER_DAY);
  } catch {
    return null;
  }
}

/** Validates a season zone; an unknown zone degrades to UTC instead of throwing. */
function resolveSeasonZone(timeZone: string | undefined): string {
  if (!timeZone) return "UTC";
  return localDayIndex(0, timeZone) === null ? "UTC" : timeZone;
}

/**
 * Hard ceiling for any single XP amount produced by this engine.
 *
 * It is far above anything a real season can reach (the top tier starts at
 * 3200 XP and a day is capped at 120 XP), and it keeps arithmetic safe: a
 * malicious or corrupted payload such as `Number.MAX_VALUE` cannot turn an
 * aggregate into `Infinity`/`NaN`. The database enforces the same idea with a
 * per-row magnitude check.
 */
export const MAX_RANK_XP = 1_000_000;

interface TierDefinition {
  tier: RankTier;
  minXp: number;
}

/** Clamps to a whole, non-negative, finite XP amount; invalid input becomes 0. */
function toSafeXp(xp: number): number {
  if (typeof xp !== "number" || !Number.isFinite(xp)) return 0;
  return Math.min(MAX_RANK_XP, Math.max(0, Math.trunc(xp)));
}

/** Finds the highest tier whose minimum is reached. Never returns -1. */
function findTierIndex(safeXp: number): number {
  let index = 0;
  for (let i = 0; i < RANK_TIERS.length; i += 1) {
    const tier: TierDefinition | undefined = RANK_TIERS[i];
    if (tier && safeXp >= tier.minXp) index = i;
  }
  return index;
}

function parseTimestamp(value: Date | string | number | null | undefined): number | null {
  if (value instanceof Date) {
    const time = value.getTime();
    return Number.isFinite(time) ? time : null;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string") {
    const time = Date.parse(value);
    return Number.isFinite(time) ? time : null;
  }
  return null;
}

/**
 * Resolves the tier for an XP balance. Negative, fractional, NaN and Infinity
 * input resolves to Iron.
 */
export function getRankFromXp(xp: number): RankTier {
  const index = findTierIndex(toSafeXp(xp));
  return RANK_TIERS[index]?.tier ?? "iron";
}

/**
 * Full progression snapshot for an XP balance.
 *
 * `percentToNextTier` is floored, so 299 XP in Iron reports 99% and only a real
 * promotion reports 100%. Grandmaster is open-ended: it has no next tier, and
 * reports 100% with null `nextTier` / `nextTierXp` / `xpToNextTier`.
 */
export function getRankProgress(xp: number): RankProgress {
  const safeXp = toSafeXp(xp);
  const tierIndex = findTierIndex(safeXp);
  const current = RANK_TIERS[tierIndex];
  const currentTier: RankTier = current?.tier ?? "iron";
  const currentMinXp = current?.minXp ?? 0;
  const next = RANK_TIERS[tierIndex + 1] ?? null;

  const tierSpanXp = next ? Math.max(0, next.minXp - currentMinXp) : null;
  const tierXp = Math.max(0, safeXp - currentMinXp);
  const xpToNextTier = next ? Math.max(0, next.minXp - safeXp) : null;
  const percentToNextTier =
    next && tierSpanXp && tierSpanXp > 0
      ? Math.min(100, Math.max(0, Math.floor((tierXp / tierSpanXp) * 100)))
      : 100;

  return {
    xp: safeXp,
    tier: currentTier,
    tierIndex,
    tierMinXp: currentMinXp,
    tierXp,
    tierSpanXp,
    nextTier: next ? next.tier : null,
    nextTierXp: next ? next.minXp : null,
    xpToNextTier,
    percentToNextTier,
    isMaxTier: next === null,
  };
}

/**
 * Absolute XP required to reach the next tier, or null at Grandmaster.
 */
export function getNextRankXp(xp: number): number | null {
  const tierIndex = findTierIndex(toSafeXp(xp));
  return RANK_TIERS[tierIndex + 1]?.minXp ?? null;
}

/**
 * XP awarded for a quest. `baseXp` overrides the configured difficulty reward;
 * `multiplier` is a season/bonus factor. Invalid values fall back to the
 * configured base and a multiplier of 1, and the result is never negative.
 */
export function calculateQuestXp(input: RankQuestXpInput): number {
  if (!input || typeof input !== "object") return 0;

  const configured = RANK_QUEST_BASE_XP[input.difficulty];
  const override =
    typeof input.baseXp === "number" && Number.isFinite(input.baseXp)
      ? input.baseXp
      : null;
  const baseXp = Math.max(0, override ?? (typeof configured === "number" ? configured : 0));
  const multiplier =
    typeof input.multiplier === "number" &&
    Number.isFinite(input.multiplier) &&
    input.multiplier > 0
      ? input.multiplier
      : 1;

  const product = baseXp * multiplier;
  // A product that overflows to Infinity is clamped instead of leaking a
  // non-finite XP value into the ledger.
  if (!Number.isFinite(product)) return MAX_RANK_XP;

  return Math.min(MAX_RANK_XP, Math.max(0, Math.round(product)));
}

/** One already-aggregated domain total, e.g. a SQL `SUM(xp)` per domain. */
export interface RankDomainTotal {
  domain: RankDomain;
  /** Signed aggregate; a negative value is displayed as 0 XP. */
  xp: number;
  /** Number of positive XP events behind the total. */
  eventCount?: number;
}

/**
 * Builds the five canonical domain stats from totals that are already summed.
 *
 * This is the single place that turns a domain XP balance into a stat, so a SQL
 * aggregate (`SUM(xp) GROUP BY domain`) and an in-memory event list produce the
 * same result. The clamping happens once, on the aggregate — never per event,
 * which would make a signed adjustment depend on event order. Invalid domains
 * are ignored, missing domains are filled with 0, and `xp` is never negative.
 */
export function buildRankDomainStats(
  totals: readonly RankDomainTotal[],
): RankDomainStat[] {
  const buckets = new Map<RankDomain, { xp: number; eventCount: number }>();
  for (const domain of RANK_DOMAINS) {
    buckets.set(domain, { xp: 0, eventCount: 0 });
  }

  for (const entry of Array.isArray(totals) ? totals : []) {
    if (!entry || typeof entry !== "object") continue;
    if (!RANK_DOMAINS.includes(entry.domain)) continue;

    const bucket = buckets.get(entry.domain);
    if (!bucket) continue;

    bucket.xp +=
      typeof entry.xp === "number" && Number.isFinite(entry.xp) ? Math.trunc(entry.xp) : 0;
    // Keep a sum of extreme totals from reaching Infinity (or staying NaN).
    if (!Number.isFinite(bucket.xp)) {
      bucket.xp = bucket.xp > 0 ? MAX_RANK_XP : -MAX_RANK_XP;
    }
    bucket.eventCount +=
      typeof entry.eventCount === "number" && Number.isFinite(entry.eventCount)
        ? Math.max(0, Math.trunc(entry.eventCount))
        : 0;
  }

  const domainXp = RANK_DOMAINS.map((domain) => {
    const bucket = buckets.get(domain);
    const summed = bucket?.xp ?? 0;
    return {
      domain,
      xp: Math.max(0, Math.max(-MAX_RANK_XP, Math.min(MAX_RANK_XP, summed))),
      eventCount: bucket?.eventCount ?? 0,
    };
  });
  const totalXp = domainXp.reduce((sum, entry) => sum + entry.xp, 0);

  return domainXp.map((entry) => {
    const progress = getRankProgress(entry.xp);
    return {
      domain: entry.domain,
      xp: entry.xp,
      eventCount: entry.eventCount,
      sharePercent: totalXp > 0 ? Math.round((entry.xp / totalXp) * 100) : 0,
      tier: progress.tier,
      nextTier: progress.nextTier,
      xpToNextTier: progress.xpToNextTier,
      percentToNextTier: progress.percentToNextTier,
    };
  });
}

/**
 * Aggregates XP events into the five canonical domain stats, always in the
 * same order. Invalid domains are ignored, invalid XP counts as 0 and a
 * negative total is clamped to 0. Events are treated as data only — this
 * function never awards XP.
 */
export function calculateDomainStats(
  events: readonly RankXpEvent[],
): RankDomainStat[] {
  const totals = new Map<string, { xp: number; eventCount: number }>();

  for (const domain of RANK_DOMAINS) {
    totals.set(domain, { xp: 0, eventCount: 0 });
  }

  const list = Array.isArray(events) ? events : [];
  for (const event of list) {
    if (!event || typeof event !== "object") continue;
    if (!RANK_DOMAINS.includes(event.domain)) continue;

    const bucket = totals.get(event.domain);
    if (!bucket) continue;

    const eventXp =
      typeof event.xp === "number" && Number.isFinite(event.xp)
        ? Math.trunc(event.xp)
        : 0;
    bucket.xp += eventXp;
    // Keep a sum of extreme events from reaching Infinity (or staying NaN).
    if (!Number.isFinite(bucket.xp)) {
      bucket.xp = bucket.xp > 0 ? MAX_RANK_XP : -MAX_RANK_XP;
    }
    if (eventXp > 0) bucket.eventCount += 1;
  }

  return buildRankDomainStats(
    RANK_DOMAINS.map((domain) => ({
      domain,
      xp: totals.get(domain)?.xp ?? 0,
      eventCount: totals.get(domain)?.eventCount ?? 0,
    })),
  );
}

/**
 * Progress through a season window, counted in **local calendar days** of the
 * season's own timezone.
 *
 * A season is 30 local dates, not 30 × 24 hours. Across a DST transition the
 * wall clock is 719 or 721 hours, so counting `ms / 86_400_000` would drift by
 * a day and report the wrong "days remaining". Instead `totalDays`, `elapsedDays`
 * and `remainingDays` come from local date indices:
 *
 *   - `totalDays`  – local dates the half-open window `[startsAt, endsAt)` touches;
 *   - `elapsedDays` – local dates that have already begun since `startsAt`;
 *   - `remainingDays` – the rest, including the date currently in progress.
 *
 * `endsAt` stays exclusive, so the local midnight that closes the season is not
 * counted as one more active day. `percentElapsed` keeps tracking elapsed wall
 * time (it is a clock, not a counter) and stays monotonic. Nothing here touches
 * rank thresholds or XP.
 *
 * Malformed season dates degrade to an inactive, zero-length season; a malformed
 * `currentDate` is treated as the season start.
 */
export function getSeasonProgress(
  season: RankSeason,
  currentDate: Date | string | number = new Date(),
): RankSeasonProgress {
  const fallback: RankSeasonProgress = {
    seasonId: season?.id ?? "",
    label: season?.label ?? "",
    startsAt: season?.startsAt ?? "",
    endsAt: season?.endsAt ?? "",
    totalDays: 0,
    elapsedDays: 0,
    remainingDays: 0,
    percentElapsed: 0,
    isActive: false,
    isComplete: false,
    ...(season?.timezone ? { timezone: season.timezone } : {}),
  };

  const startMs = parseTimestamp(season?.startsAt);
  const endMs = parseTimestamp(season?.endsAt);
  if (startMs === null || endMs === null) return fallback;

  const nowMs = parseTimestamp(currentDate) ?? startMs;
  const duration = endMs - startMs;
  if (duration <= 0) return fallback;

  const zone = resolveSeasonZone(season?.timezone);
  const dayIndex = (ms: number) => localDayIndex(ms, zone) ?? Math.floor(ms / MS_PER_DAY);

  const startDay = dayIndex(startMs);
  // `endsAt` is exclusive, so the last active date is the one containing
  // `endsAt - 1ms`; a local-midnight boundary therefore adds no extra day.
  const lastDay = dayIndex(endMs - 1);
  const todayDay = dayIndex(nowMs);

  const totalDays = Math.max(0, lastDay - startDay + 1);
  const elapsedDays = Math.min(totalDays, Math.max(0, todayDay - startDay));
  const elapsedMs = Math.min(Math.max(nowMs - startMs, 0), duration);

  return {
    ...fallback,
    totalDays,
    elapsedDays,
    remainingDays: Math.max(0, totalDays - elapsedDays),
    percentElapsed: Math.min(100, Math.max(0, Math.floor((elapsedMs / duration) * 100))),
    isActive: nowMs >= startMs && nowMs < endMs,
    isComplete: nowMs >= endMs,
  };
}

// ---------------------------------------------------------------------------
// LoL-style Divisions (IV -> III -> II -> I) for Iron..Diamond
// ---------------------------------------------------------------------------

export type RankDivision = "IV" | "III" | "II" | "I";

export const RANK_DIVISIONS: readonly RankDivision[] = ["IV", "III", "II", "I"];

const APEX_TIERS: ReadonlySet<RankTier> = new Set<RankTier>([
  "master",
  "grandmaster",
  "challenger",
]);

/** True for Iron..Diamond (4 divisions: IV -> I); false for Apex tiers (Master+). */
export function tierHasDivisions(tier: RankTier): boolean {
  return !APEX_TIERS.has(tier);
}

export interface RankDivisionBand {
  division: RankDivision;
  minXp: number;
  maxXp: number;
  state: "reached" | "current" | "locked";
}

export interface RankDivisionProgress {
  tier: RankTier;
  division: RankDivision | null;
  divisionIndex: number | null;
  divisionMinXp: number;
  divisionSpanXp: number | null;
  xpIntoDivision: number;
  nextTier: RankTier | null;
  nextDivision: RankDivision | null;
  nextMinXp: number | null;
  xpToNextStep: number | null;
  percentToNextStep: number;
  isMaxRank: boolean;
  bands: RankDivisionBand[];
}

/**
 * Splits a non-apex tier (`iron..diamond`) into 4 contiguous integer XP bands
 * for divisions `IV`, `III`, `II`, `I`. Returns an empty array for apex tiers.
 */
export function getTierDivisionBands(tier: RankTier, currentXp: number): RankDivisionBand[] {
  if (!tierHasDivisions(tier)) return [];

  const tierIdx = RANK_TIERS.findIndex((entry) => entry.tier === tier);
  if (tierIdx < 0) return [];
  const config = RANK_TIERS[tierIdx];
  const next = RANK_TIERS[tierIdx + 1];
  if (!config || !next) return [];

  const safeXp = toSafeXp(currentXp);
  const span = Math.max(4, next.minXp - config.minXp);

  return RANK_DIVISIONS.map((division, idx) => {
    const minXp = config.minXp + Math.round((span * idx) / 4);
    const nextBandMin = config.minXp + Math.round((span * (idx + 1)) / 4);
    const maxXp = nextBandMin - 1;
    const state: RankDivisionBand["state"] =
      safeXp >= nextBandMin ? "reached" : safeXp >= minXp ? "current" : "locked";
    return { division, minXp, maxXp, state };
  });
}

/**
 * Computes the user's exact LoL-style division progress from season XP:
 *   Iron IV -> Iron III -> Iron II -> Iron I -> Bronze IV -> ... -> Diamond I
 *   -> Master -> Grandmaster -> Challenger.
 */
export function getRankDivisionProgress(xp: number): RankDivisionProgress {
  const safeXp = toSafeXp(xp);
  const base = getRankProgress(safeXp);

  if (!tierHasDivisions(base.tier)) {
    return {
      tier: base.tier,
      division: null,
      divisionIndex: null,
      divisionMinXp: base.tierMinXp,
      divisionSpanXp: base.tierSpanXp,
      xpIntoDivision: base.tierXp,
      nextTier: base.nextTier,
      nextDivision: null,
      nextMinXp: base.nextTierXp,
      xpToNextStep: base.xpToNextTier,
      percentToNextStep: base.percentToNextTier,
      isMaxRank: base.isMaxTier,
      bands: [],
    };
  }

  const bands = getTierDivisionBands(base.tier, safeXp);
  let activeIdx = bands.findIndex((band) => band.state === "current");
  if (activeIdx < 0) {
    activeIdx = bands.length - 1;
  }

  const activeBand = bands[activeIdx]!;
  const isTopDivisionInTier = activeIdx === bands.length - 1;
  const nextTier = isTopDivisionInTier ? base.nextTier : base.tier;
  const nextDivision: RankDivision | null = isTopDivisionInTier
    ? nextTier && tierHasDivisions(nextTier)
      ? "IV"
      : null
    : bands[activeIdx + 1]!.division;
  const nextMinXp = isTopDivisionInTier ? base.nextTierXp : bands[activeIdx + 1]!.minXp;

  const divisionSpanXp =
    nextMinXp !== null ? Math.max(1, nextMinXp - activeBand.minXp) : null;
  const xpIntoDivision = Math.max(0, safeXp - activeBand.minXp);
  const xpToNextStep = nextMinXp !== null ? Math.max(0, nextMinXp - safeXp) : null;
  const percentToNextStep =
    divisionSpanXp !== null
      ? Math.min(100, Math.max(0, Math.floor((xpIntoDivision / divisionSpanXp) * 100)))
      : 100;

  return {
    tier: base.tier,
    division: activeBand.division,
    divisionIndex: activeIdx,
    divisionMinXp: activeBand.minXp,
    divisionSpanXp,
    xpIntoDivision,
    nextTier,
    nextDivision,
    nextMinXp,
    xpToNextStep,
    percentToNextStep,
    isMaxRank: nextMinXp === null,
    bands,
  };
}
