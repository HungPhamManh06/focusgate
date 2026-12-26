import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  parseRankHistoryQuery,
  rankEquipBodySchema,
} from "../lib/domain/agent-rank-api.ts";
import {
  formatWalletSpendLabel,
  parseWalletLedgerLimit,
  walletSpendBodySchema,
} from "../lib/domain/agent-wallet-api.ts";
import {
  buildDisciplineScore,
  buildHeatmap,
  buildWeeklyComparison,
  heatmapLevelForMinutes,
  parseHealthDays,
  parseStatisticsRange,
  shapeStatisticsForMobile,
} from "../lib/domain/agent-stats-api.ts";
import type { DayPoint, Statistics } from "../lib/data/types.ts";

function makeDays(count: number): DayPoint[] {
  const start = Date.UTC(2026, 0, 1, 12, 0, 0);
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(start + i * 86_400_000).toISOString().slice(0, 10);
    return {
      date,
      label: date.slice(5),
      focusMinutes: i + 1,
      tasksCompleted: i % 3,
      entertainmentMinutes: 0,
    };
  });
}

function makeStats(overrides: Partial<Statistics> = {}): Statistics {
  const days =
    overrides.days ??
    makeDays(30).map((day, idx) =>
      idx % 2 === 0 ? day : { ...day, focusMinutes: 0 },
    );
  return {
    days,
    periodDays: 30,
    focusMinutes: 600,
    sessionCount: 12,
    tasksCompleted: 20,
    openTasks: 5,
    completionRate: 80,
    entertainmentMinutes: 45,
    blockedAttempts: 3,
    currentStreak: 4,
    bestStreak: 9,
    categoryBreakdown: [{ category: "work", minutes: 400 }],
    hourlyBreakdown: [{ hour: 9, focusMinutes: 120, blockedAttempts: 1 }],
    peakFocusHour: 9,
    frozenDates: [],
    streakFreezeCount: 1,
    validRate: 90,
    bestDay: days[days.length - 1] ?? null,
    ...overrides,
  };
}

describe("agent rank query/schema parsing", () => {
  it("defaults rank history limit to 20 and cursor to null", () => {
    const parsed = parseRankHistoryQuery(new URLSearchParams());
    assert.deepEqual(parsed, { ok: true, limit: 20, cursor: null });
  });

  it("clamps rank history limit into 1..50 and passes cursor through", () => {
    const low = parseRankHistoryQuery(new URLSearchParams("limit=0&cursor=abc"));
    assert.deepEqual(low, { ok: true, limit: 1, cursor: "abc" });
    const high = parseRankHistoryQuery(new URLSearchParams("limit=999"));
    assert.deepEqual(high, { ok: true, limit: 50, cursor: null });
    const nan = parseRankHistoryQuery(new URLSearchParams("limit=abc"));
    assert.deepEqual(nan, { ok: true, limit: 20, cursor: null });
    const blankCursor = parseRankHistoryQuery(new URLSearchParams("cursor=%20"));
    assert.deepEqual(blankCursor, { ok: true, limit: 20, cursor: null });
  });

  it("validates equip slot and nullable uuid unlock id", () => {
    assert.equal(
      rankEquipBodySchema.safeParse({
        slot: "badge",
        unlockId: "123e4567-e89b-12d3-a456-426614174000",
      }).success,
      true,
    );
    assert.equal(
      rankEquipBodySchema.safeParse({ slot: "title", unlockId: null }).success,
      true,
    );
    assert.equal(
      rankEquipBodySchema.safeParse({ slot: "frame", unlockId: null }).success,
      false,
    );
    assert.equal(
      rankEquipBodySchema.safeParse({ slot: "badge", unlockId: "not-a-uuid" }).success,
      false,
    );
    assert.equal(rankEquipBodySchema.safeParse({ slot: "badge" }).success, false);
  });
});

describe("agent wallet validation helpers", () => {
  it("accepts 1..600 integer minutes and rejects invalid payloads", () => {
    assert.equal(walletSpendBodySchema.safeParse({ minutes: 1 }).success, true);
    assert.equal(
      walletSpendBodySchema.safeParse({
        minutes: 30,
        reason: "  YouTube  ",
        idempotencyKey: "key-123",
      }).success,
      true,
    );
    assert.equal(walletSpendBodySchema.safeParse({ minutes: 0 }).success, false);
    assert.equal(walletSpendBodySchema.safeParse({ minutes: 601 }).success, false);
    assert.equal(walletSpendBodySchema.safeParse({ minutes: 1.5 }).success, false);
    assert.equal(walletSpendBodySchema.safeParse({ minutes: "30" }).success, false);
    assert.equal(walletSpendBodySchema.safeParse({}).success, false);
    assert.equal(
      walletSpendBodySchema.safeParse({ minutes: 10, reason: "x".repeat(121) }).success,
      false,
    );
  });

  it("normalizes the ledger limit to 1..50 with default 10", () => {
    assert.equal(parseWalletLedgerLimit(null), 10);
    assert.equal(parseWalletLedgerLimit(""), 10);
    assert.equal(parseWalletLedgerLimit("abc"), 10);
    assert.equal(parseWalletLedgerLimit("0"), 1);
    assert.equal(parseWalletLedgerLimit("-7"), 1);
    assert.equal(parseWalletLedgerLimit("25"), 25);
    assert.equal(parseWalletLedgerLimit("999"), 50);
  });

  it("builds a bounded fallback spend label", () => {
    assert.equal(formatWalletSpendLabel(undefined), "Entertainment time");
    assert.equal(formatWalletSpendLabel("   "), "Entertainment time");
    assert.equal(formatWalletSpendLabel("  YouTube  "), "YouTube");
    assert.equal(formatWalletSpendLabel("x".repeat(300)).length, 120);
  });
});

describe("agent statistics shaping", () => {
  it("parses range with default 30 and rejects unknown values", () => {
    assert.deepEqual(parseStatisticsRange(null), { ok: true, range: 30 });
    assert.deepEqual(parseStatisticsRange(""), { ok: true, range: 30 });
    assert.deepEqual(parseStatisticsRange("7"), { ok: true, range: 7 });
    assert.deepEqual(parseStatisticsRange("90"), { ok: true, range: 90 });
    assert.equal(parseStatisticsRange("365").ok, false);
    assert.equal(parseStatisticsRange("abc").ok, false);
  });

  it("normalizes health days to 1..365 with default 30", () => {
    assert.equal(parseHealthDays(null), 30);
    assert.equal(parseHealthDays("abc"), 30);
    assert.equal(parseHealthDays("7"), 7);
    assert.equal(parseHealthDays("0"), 1);
    assert.equal(parseHealthDays("-12"), 1);
    assert.equal(parseHealthDays("999"), 365);
  });

  it("computes the composite discipline score matching the web ring", () => {
    const stats = makeStats();
    const score = buildDisciplineScore(stats);
    // 15 active days / 30 => 20; 600 / 1350 * 35 => 16; 80% => 20.
    assert.equal(score.activeDays, 15);
    assert.equal(score.consistencyScore, 20);
    assert.equal(score.focusScore, 16);
    assert.equal(score.completionScore, 20);
    assert.equal(score.score, 56);
    assert.equal(score.grade, "B");
  });

  it("compares the latest 7 days with the prior 7 days", () => {
    const days = makeDays(14);
    const comparison = buildWeeklyComparison(days);
    assert.equal(comparison.baselineUsed, false);
    assert.equal(comparison.currentTotalMinutes, 8 + 9 + 10 + 11 + 12 + 13 + 14);
    assert.equal(comparison.previousTotalMinutes, 1 + 2 + 3 + 4 + 5 + 6 + 7);
    assert.equal(comparison.deltaMinutes, 49);
    assert.equal(comparison.days.length, 7);
    assert.equal(comparison.days[0]?.date, days[7]?.date);
    assert.equal(comparison.days[0]?.previousMinutes, 1);
  });

  it("uses the current-week average baseline when fewer than 14 days exist", () => {
    const comparison = buildWeeklyComparison(makeDays(5));
    assert.equal(comparison.baselineUsed, true);
    assert.equal(comparison.currentTotalMinutes, 1 + 2 + 3 + 4 + 5);
    assert.equal(comparison.previousTotalMinutes, 3 * 5);
    assert.equal(comparison.days[0]?.previousMinutes, 3);
  });

  it("maps focus minutes to heatmap levels and caps the heatmap at 28 days", () => {
    assert.equal(heatmapLevelForMinutes(0), 0);
    assert.equal(heatmapLevelForMinutes(24), 1);
    assert.equal(heatmapLevelForMinutes(25), 2);
    assert.equal(heatmapLevelForMinutes(60), 3);
    assert.equal(heatmapLevelForMinutes(120), 4);
    const heatmap = buildHeatmap(makeDays(90));
    assert.equal(heatmap.days.length, 28);
    assert.equal(heatmap.days[heatmap.days.length - 1]?.focusMinutes, 90);
  });

  it("shapes full statistics for mobile without dropping existing fields", () => {
    const stats = makeStats();
    const shaped = shapeStatisticsForMobile(stats);
    assert.equal(shaped.range, 30);
    assert.equal(shaped.periodDays, 30);
    assert.equal(shaped.focusMinutes, stats.focusMinutes);
    assert.equal(shaped.sessionCount, stats.sessionCount);
    assert.equal(shaped.currentStreak, stats.currentStreak);
    assert.equal(shaped.bestStreak, stats.bestStreak);
    assert.equal(shaped.validRate, stats.validRate);
    assert.equal(shaped.activeDays, 15);
    assert.equal(shaped.averageFocusMinutes, 20);
    assert.equal(shaped.days.length, 30);
    assert.equal(shaped.hourlyBreakdown?.length, 1);
    assert.equal(shaped.disciplineScore.score, 56);
    assert.equal(shaped.weeklyComparison.days.length, 7);
    assert.equal(shaped.heatmap.days.length, 28);
  });
});
