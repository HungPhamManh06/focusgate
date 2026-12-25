import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  MAX_RANK_XP,
  calculateDomainStats,
  calculateQuestXp,
  getNextRankXp,
  getRankDivisionProgress,
  getRankFromXp,
  getRankProgress,
  getSeasonProgress,
  getTierDivisionBands,
  tierHasDivisions,
} from "../lib/domain/rank-engine.ts";
import {
  DEFAULT_RANK_SEASON_DAYS,
  RANK_DAILY_XP_CAP,
  RANK_TIERS,
} from "../lib/domain/rank-config.ts";
import type { RankDomain, RankSeason, RankXpEvent } from "@focusgate/shared-contracts";

// Every boundary comes from the centralized config, so this suite can never
// drift from the ladder it is testing.
const TIER_THRESHOLDS: Array<[number, string]> = RANK_TIERS.map((entry) => [
  entry.minXp,
  entry.tier,
]);

function xpEvent(
  domain: RankDomain,
  xp: number,
  overrides: Partial<RankXpEvent> = {},
): RankXpEvent {
  return {
    id: `event-${domain}-${xp}`,
    userId: "user-1",
    domain,
    xp,
    source: "quest",
    sourceId: null,
    occurredAt: "2026-12-01T09:00:00.000Z",
    note: null,
    ...overrides,
  };
}

function season(startsAt: string, days = DEFAULT_RANK_SEASON_DAYS): RankSeason {
  const start = new Date(startsAt);
  const end = new Date(start.getTime() + days * 86_400_000);
  return {
    id: "season-2026-12",
    label: "December 2026",
    startsAt: start.toISOString(),
    endsAt: end.toISOString(),
    lengthDays: days,
  };
}

describe("getRankFromXp", () => {
  it("resolves 0 XP to Iron", () => {
    assert.equal(getRankFromXp(0), "iron");
  });

  it("resolves every exact tier threshold", () => {
    for (const [xp, tier] of TIER_THRESHOLDS) {
      assert.equal(getRankFromXp(xp), tier, `expected ${xp} XP to be ${tier}`);
    }
  });

  it("stays in the lower tier one XP before a promotion and promotes one XP after", () => {
    for (let index = 1; index < RANK_TIERS.length; index += 1) {
      const previous = RANK_TIERS[index - 1]!;
      const current = RANK_TIERS[index]!;
      const promotionXp = current.minXp;
      const beforeXp = promotionXp - 1;

      assert.equal(beforeXp, previous.maxXp, "tiers are contiguous");
      assert.equal(getRankFromXp(beforeXp), previous.tier);
      assert.equal(getRankFromXp(promotionXp), current.tier);
      assert.equal(getRankFromXp(promotionXp + 1), current.tier);
    }
  });

  it("stays Challenger above the top threshold", () => {
    assert.equal(getRankFromXp(6000), "challenger");
    assert.equal(getRankFromXp(10_000), "challenger");
    assert.equal(getRankFromXp(Number.MAX_SAFE_INTEGER), "challenger");
  });

  it("treats negative and invalid XP as 0", () => {
    assert.equal(getRankFromXp(-1), "iron");
    assert.equal(getRankFromXp(-500), "iron");
    assert.equal(getRankFromXp(Number.NaN), "iron");
    assert.equal(getRankFromXp(Number.POSITIVE_INFINITY), "iron");
    assert.equal(getRankProgress(-250).xp, 0);
    assert.equal(getRankProgress(Number.NaN).xp, 0);
  });

  it("truncates fractional XP without jumping tiers", () => {
    assert.equal(getRankFromXp(199.9), "iron");
    assert.equal(getRankFromXp(666.9), "iron");
    assert.equal(getRankFromXp(667.4), "bronze");
    assert.equal(getRankProgress(150.9).xp, 150);
  });
});

describe("getRankProgress", () => {
  it("reports 0% at the start of Iron", () => {
    const progress = getRankProgress(0);
    assert.equal(progress.tier, "iron");
    assert.equal(progress.tierIndex, 0);
    assert.equal(progress.tierXp, 0);
    assert.equal(progress.tierSpanXp, 667);
    assert.equal(progress.nextTier, "bronze");
    assert.equal(progress.nextTierXp, 667);
    assert.equal(progress.xpToNextTier, 667);
    assert.equal(progress.percentToNextTier, 0);
    assert.equal(progress.isMaxTier, false);
  });

  it("computes percentage inside a tier", () => {
    assert.equal(getRankProgress(333).percentToNextTier, 49);
    assert.equal(getRankProgress(666).percentToNextTier, 99);
    assert.equal(getRankProgress(167).percentToNextTier, 25);
  });

  it("restarts percentage at 0 right after a promotion", () => {
    const bronze = getRankProgress(667);
    assert.equal(bronze.tier, "bronze");
    assert.equal(bronze.tierIndex, 1);
    assert.equal(bronze.tierXp, 0);
    assert.equal(bronze.percentToNextTier, 0);
    assert.equal(bronze.xpToNextTier, 666);

    const gold = getRankProgress(2000);
    assert.equal(gold.tier, "gold");
    assert.equal(gold.tierSpanXp, 667);
    assert.equal(gold.nextTierXp, 2667);
    assert.equal(gold.percentToNextTier, 0);
  });

  it("keeps the last XP of a tier at 99%, not 100%", () => {
    assert.equal(getRankProgress(666).percentToNextTier, 99);
    assert.equal(getRankProgress(666).xpToNextTier, 1);
    assert.equal(getRankProgress(1332).percentToNextTier, 99);
  });

  it("caps progress at 100% and exposes no next tier at Challenger", () => {
    const max = getRankProgress(6000);
    assert.equal(max.tier, "challenger");
    assert.equal(max.tierIndex, 9);
    assert.equal(max.nextTier, null);
    assert.equal(max.nextTierXp, null);
    assert.equal(max.xpToNextTier, null);
    assert.equal(max.tierSpanXp, null);
    assert.equal(max.percentToNextTier, 100);
    assert.equal(max.isMaxTier, true);

    assert.equal(getRankProgress(99_999).tier, "challenger");
    assert.equal(getRankProgress(99_999).xpToNextTier, null);
    assert.equal(getRankProgress(99_999).percentToNextTier, 100);
  });
});

describe("getNextRankXp", () => {
  it("returns each promotion threshold", () => {
    assert.equal(getNextRankXp(0), 667);
    assert.equal(getNextRankXp(666), 667);
    assert.equal(getNextRankXp(667), 1333);
    assert.equal(getNextRankXp(2000), 2667);
    assert.equal(getNextRankXp(3333), 4000);
    assert.equal(getNextRankXp(4000), 4667);
    assert.equal(getNextRankXp(5333), 6000);
    assert.equal(getNextRankXp(5999), 6000);
  });

  it("returns null at Challenger", () => {
    assert.equal(getNextRankXp(6000), null);
    assert.equal(getNextRankXp(7000), null);
    assert.equal(getNextRankXp(5000), 5333);
    assert.equal(getNextRankXp(-100), 667);
  });
});

describe("rank economy (TFT 10-tier ladder)", () => {
  it("maps every documented boundary of the ten-tier ladder", () => {
    const table: Array<[number, string]> = [
      [0, "iron"],
      [666, "iron"],
      [667, "bronze"],
      [1332, "bronze"],
      [1333, "silver"],
      [1999, "silver"],
      [2000, "gold"],
      [2666, "gold"],
      [2667, "platinum"],
      [3332, "platinum"],
      [3333, "emerald"],
      [3999, "emerald"],
      [4000, "diamond"],
      [4666, "diamond"],
      [4667, "master"],
      [5332, "master"],
      [5333, "grandmaster"],
      [5999, "grandmaster"],
      [6000, "challenger"],
      [6600, "challenger"],
    ];

    for (const [xp, tier] of table) {
      assert.equal(getRankFromXp(xp), tier, `${xp} XP should be ${tier}`);
    }
  });

  it("keeps Challenger open-ended", () => {
    assert.equal(getRankFromXp(6_000), "challenger");
    assert.equal(getRankFromXp(50_000), "challenger");
    assert.equal(getRankProgress(50_000).nextTier, null);
    assert.equal(getRankProgress(50_000).xpToNextTier, null);
    assert.equal(getRankProgress(50_000).percentToNextTier, 100);
  });

  it("keeps daily XP unlimited and puts Challenger at 6000 season XP", () => {
    assert.equal(RANK_DAILY_XP_CAP, 0, "0 means no daily cap");
    const challenger = RANK_TIERS[RANK_TIERS.length - 1]!;
    assert.equal(challenger.tier, "challenger");
    assert.equal(challenger.minXp, 6_000);
    assert.equal(getRankFromXp(6_000), "challenger");
    assert.ok(
      6_000 <= 200 * DEFAULT_RANK_SEASON_DAYS,
      "6000 XP fits in a 30-day season even at 200 XP/day",
    );
  });

  it("keeps the ladder contiguous, monotonic and exactly ten tiers", () => {
    assert.equal(RANK_TIERS.length, 10);
    assert.equal(RANK_TIERS[0]!.minXp, 0);
    assert.equal(RANK_TIERS[RANK_TIERS.length - 1]!.maxXp, null);

    for (let index = 0; index < RANK_TIERS.length; index += 1) {
      const entry = RANK_TIERS[index]!;
      assert.ok(entry.minXp >= 0);
      if (index === RANK_TIERS.length - 1) continue;
      assert.equal(entry.maxXp, RANK_TIERS[index + 1]!.minXp - 1);
      assert.ok(entry.maxXp !== null && entry.maxXp >= entry.minXp);
    }
  });
});

describe("LoL-style rank divisions (IV -> I)", () => {
  it("splits Iron..Diamond into 4 contiguous bands (IV, III, II, I) and keeps Apex tiers undivided", () => {
    for (const tier of RANK_TIERS) {
      const bands = getTierDivisionBands(tier.tier, 0);
      if (tier.tier === "master" || tier.tier === "grandmaster" || tier.tier === "challenger") {
        assert.equal(tierHasDivisions(tier.tier), false);
        assert.equal(bands.length, 0);
        continue;
      }
      assert.equal(tierHasDivisions(tier.tier), true);
      assert.equal(bands.length, 4);
      assert.deepEqual(
        bands.map((b) => b.division),
        ["IV", "III", "II", "I"],
      );
      assert.equal(bands[0]!.minXp, tier.minXp);
      assert.equal(bands[3]!.maxXp, tier.maxXp);
      for (let i = 0; i < 3; i += 1) {
        assert.equal(bands[i]!.maxXp + 1, bands[i + 1]!.minXp);
      }
    }
  });

  it("maps Bronze 1230 XP to Bronze I with 103 XP remaining to Silver IV", () => {
    const progress = getRankDivisionProgress(1230);
    assert.equal(progress.tier, "bronze");
    assert.equal(progress.division, "I");
    assert.equal(progress.nextTier, "silver");
    assert.equal(progress.nextDivision, "IV");
    assert.equal(progress.nextMinXp, 1333);
    assert.equal(progress.xpToNextStep, 103);
    assert.equal(progress.isMaxRank, false);
  });

  it("promotes within divisions and through Diamond, Master, Grandmaster and Challenger", () => {
    const ironStart = getRankDivisionProgress(0);
    assert.equal(ironStart.tier, "iron");
    assert.equal(ironStart.division, "IV");
    assert.equal(ironStart.nextTier, "iron");
    assert.equal(ironStart.nextDivision, "III");
    assert.equal(ironStart.xpToNextStep, 167);

    const diamondOne = getRankDivisionProgress(4550);
    assert.equal(diamondOne.tier, "diamond");
    assert.equal(diamondOne.division, "I");
    assert.equal(diamondOne.nextTier, "master");
    assert.equal(diamondOne.nextDivision, null);
    assert.equal(diamondOne.xpToNextStep, 117);

    const master = getRankDivisionProgress(4700);
    assert.equal(master.tier, "master");
    assert.equal(master.division, null);
    assert.equal(master.nextTier, "grandmaster");
    assert.equal(master.nextDivision, null);

    const challenger = getRankDivisionProgress(6000);
    assert.equal(challenger.tier, "challenger");
    assert.equal(challenger.division, null);
    assert.equal(challenger.isMaxRank, true);
    assert.equal(challenger.xpToNextStep, null);
  });
});

describe("calculateQuestXp", () => {
  it("awards the configured base XP per difficulty", () => {
    assert.equal(calculateQuestXp({ difficulty: "easy" }), 20);
    assert.equal(calculateQuestXp({ difficulty: "medium" }), 40);
    assert.equal(calculateQuestXp({ difficulty: "hard" }), 70);
    assert.equal(calculateQuestXp({ difficulty: "epic" }), 120);
  });

  it("honours an explicit base XP override and a multiplier", () => {
    assert.equal(calculateQuestXp({ difficulty: "easy", baseXp: 100 }), 100);
    assert.equal(calculateQuestXp({ difficulty: "medium", multiplier: 1.5 }), 60);
    assert.equal(
      calculateQuestXp({ difficulty: "hard", baseXp: 55, multiplier: 2 }),
      110,
    );
  });

  it("never awards negative or invalid XP", () => {
    assert.equal(calculateQuestXp({ difficulty: "easy", baseXp: -50 }), 0);
    assert.equal(calculateQuestXp({ difficulty: "easy", multiplier: -2 }), 20);
    assert.equal(calculateQuestXp({ difficulty: "easy", baseXp: Number.NaN }), 20);
    assert.equal(
      calculateQuestXp({ difficulty: "easy", multiplier: Number.POSITIVE_INFINITY }),
      20,
    );
  });
});

describe("calculateDomainStats", () => {
  it("returns all five domains in canonical order", () => {
    const stats = calculateDomainStats([]);
    assert.deepEqual(
      stats.map((stat) => stat.domain),
      ["knowledge", "english", "career", "health", "personal"],
    );
    for (const stat of stats) {
      assert.equal(stat.xp, 0);
      assert.equal(stat.eventCount, 0);
      assert.equal(stat.sharePercent, 0);
      assert.equal(stat.tier, "iron");
    }
  });

  it("aggregates XP per domain across events", () => {
    const stats = calculateDomainStats([
      xpEvent("knowledge", 200),
      xpEvent("knowledge", 100),
      xpEvent("english", 400),
      xpEvent("career", 300),
      xpEvent("health", 700),
      xpEvent("personal", 50),
    ]);

    const byDomain = new Map(stats.map((stat) => [stat.domain, stat]));
    assert.equal(byDomain.get("knowledge")?.xp, 300);
    assert.equal(byDomain.get("knowledge")?.eventCount, 2);
    assert.equal(byDomain.get("english")?.xp, 400);
    assert.equal(byDomain.get("career")?.xp, 300);
    assert.equal(byDomain.get("health")?.xp, 700);
    assert.equal(byDomain.get("personal")?.xp, 50);

    const total = stats.reduce((sum, stat) => sum + stat.xp, 0);
    assert.equal(total, 1750);
  });

  it("derives each domain's own tier from its XP", () => {
    const stats = calculateDomainStats([
      xpEvent("knowledge", 6000),
      xpEvent("english", 700),
      xpEvent("career", 1400),
      xpEvent("health", 2700),
      xpEvent("personal", 0),
    ]);
    const byDomain = new Map(stats.map((stat) => [stat.domain, stat]));

    assert.equal(byDomain.get("knowledge")?.tier, "challenger");
    assert.equal(byDomain.get("knowledge")?.nextTier, null);
    assert.equal(byDomain.get("english")?.tier, "bronze");
    assert.equal(byDomain.get("career")?.tier, "silver");
    assert.equal(byDomain.get("health")?.tier, "platinum");
    assert.equal(byDomain.get("personal")?.tier, "iron");
  });

  it("computes rounded share percentages", () => {
    const stats = calculateDomainStats([
      xpEvent("knowledge", 100),
      xpEvent("english", 100),
      xpEvent("career", 100),
      xpEvent("health", 100),
    ]);
    const knowledge = stats.find((stat) => stat.domain === "knowledge");
    assert.equal(knowledge?.sharePercent, 25);
    const personal = stats.find((stat) => stat.domain === "personal");
    assert.equal(personal?.sharePercent, 0);
  });

  it("ignores invalid XP, unknown domains and malformed events", () => {
    const stats = calculateDomainStats([
      xpEvent("knowledge", Number.NaN),
      xpEvent("knowledge", 100),
      xpEvent("english", -40),
      { ...xpEvent("career", 50), domain: "unknown" as RankDomain },
      null as unknown as RankXpEvent,
    ]);

    const byDomain = new Map(stats.map((stat) => [stat.domain, stat]));
    assert.equal(byDomain.get("knowledge")?.xp, 100);
    assert.equal(byDomain.get("knowledge")?.eventCount, 1);
    assert.equal(byDomain.get("english")?.xp, 0);
    assert.equal(byDomain.get("english")?.eventCount, 0);
    assert.equal(byDomain.get("career")?.xp, 0);
    assert.equal(stats.length, 5);
  });

  it("clamps a negative domain total to 0", () => {
    const stats = calculateDomainStats([
      xpEvent("health", 50),
      xpEvent("health", -120),
    ]);
    const health = stats.find((stat) => stat.domain === "health");
    assert.equal(health?.xp, 0);
    assert.equal(health?.tier, "iron");
    assert.equal(health?.eventCount, 1);
  });

  it("never mutates the events it receives", () => {
    const events = [xpEvent("knowledge", 100)];
    const snapshot = JSON.parse(JSON.stringify(events));
    calculateDomainStats(events);
    assert.deepEqual(events, snapshot);
  });
});

describe("getSeasonProgress", () => {
  const start = "2026-12-01T00:00:00.000Z";
  const current = season(start);

  it("reports a fresh 30-day season at its start", () => {
    const progress = getSeasonProgress(current, new Date(start));
    assert.equal(progress.totalDays, DEFAULT_RANK_SEASON_DAYS);
    assert.equal(progress.elapsedDays, 0);
    assert.equal(progress.remainingDays, 30);
    assert.equal(progress.percentElapsed, 0);
    assert.equal(progress.isActive, true);
    assert.equal(progress.isComplete, false);
  });

  it("reports halfway progress", () => {
    const progress = getSeasonProgress(current, "2026-12-16T00:00:00.000Z");
    assert.equal(progress.elapsedDays, 15);
    assert.equal(progress.remainingDays, 15);
    assert.equal(progress.percentElapsed, 50);
    assert.equal(progress.isActive, true);
    assert.equal(progress.isComplete, false);
  });

  it("reports completion at the exclusive end", () => {
    const progress = getSeasonProgress(current, new Date(current.endsAt));
    assert.equal(progress.elapsedDays, 30);
    assert.equal(progress.remainingDays, 0);
    assert.equal(progress.percentElapsed, 100);
    assert.equal(progress.isActive, false);
    assert.equal(progress.isComplete, true);
  });

  it("clamps dates before the start and after the end", () => {
    const before = getSeasonProgress(current, "2026-11-01T00:00:00.000Z");
    assert.equal(before.elapsedDays, 0);
    assert.equal(before.percentElapsed, 0);
    assert.equal(before.isActive, false);
    assert.equal(before.isComplete, false);

    const after = getSeasonProgress(current, "2027-03-01T00:00:00.000Z");
    assert.equal(after.elapsedDays, 30);
    assert.equal(after.remainingDays, 0);
    assert.equal(after.percentElapsed, 100);
    assert.equal(after.isComplete, true);
  });

  it("degrades safely on malformed dates", () => {
    const bad = { ...current, startsAt: "not-a-date" };
    const progress = getSeasonProgress(bad, new Date(start));
    assert.equal(progress.totalDays, 0);
    assert.equal(progress.percentElapsed, 0);
    assert.equal(progress.isActive, false);
  });
});

describe("getSeasonProgress — 30 local calendar days", () => {
  // Windows as the SQL creates them: local midnight, `lengthDays` local dates
  // later, with the creating zone stored on the season.
  const hcm: RankSeason = {
    id: "season-hcm",
    label: "Season HCM",
    startsAt: "2026-11-30T17:00:00.000Z", // 2026-12-01 00:00 +07
    endsAt: "2026-12-30T17:00:00.000Z", // 2026-12-31 00:00 +07
    lengthDays: 30,
    timezone: "Asia/Ho_Chi_Minh",
  };

  it("counts 30 local dates and treats the closing midnight as exclusive", () => {
    const atStart = getSeasonProgress(hcm, hcm.startsAt);
    assert.equal(atStart.totalDays, 30);
    assert.equal(atStart.elapsedDays, 0);
    assert.equal(atStart.remainingDays, 30);
    assert.equal(atStart.percentElapsed, 0);
    assert.equal(atStart.isActive, true);
    assert.equal(atStart.isComplete, false);
    assert.equal(atStart.timezone, "Asia/Ho_Chi_Minh");

    const atEnd = getSeasonProgress(hcm, hcm.endsAt);
    assert.equal(atEnd.elapsedDays, 30);
    assert.equal(atEnd.remainingDays, 0);
    assert.equal(atEnd.percentElapsed, 100);
    assert.equal(atEnd.isActive, false);
    assert.equal(atEnd.isComplete, true);
  });

  it("keeps the last local date active until the season actually ends", () => {
    const lastDayStart = getSeasonProgress(hcm, "2026-12-29T17:00:00.000Z"); // Dec 30 00:00 local
    assert.equal(lastDayStart.elapsedDays, 29);
    assert.equal(lastDayStart.remainingDays, 1);
    assert.equal(lastDayStart.isActive, true);

    const lastInstant = getSeasonProgress(hcm, "2026-12-30T16:59:59.999Z");
    assert.equal(lastInstant.elapsedDays, 29);
    assert.equal(lastInstant.remainingDays, 1);
    assert.equal(lastInstant.isComplete, false);

    // A date inside the first day is still day 0, not day 1.
    const middayFirstDay = getSeasonProgress(hcm, "2026-12-01T05:00:00.000Z"); // Dec 1 12:00 local
    assert.equal(middayFirstDay.elapsedDays, 0);
    assert.equal(middayFirstDay.remainingDays, 30);
  });

  it("counts local dates across a DST spring-forward window", () => {
    const newYork: RankSeason = {
      id: "season-ny-spring",
      label: "March 2026",
      startsAt: "2026-03-01T05:00:00.000Z", // 2026-03-01 00:00 EST
      endsAt: "2026-03-31T04:00:00.000Z", // 2026-03-31 00:00 EDT
      lengthDays: 30,
      timezone: "America/New_York",
    };
    // The window is 719 wall hours: a millisecond-based day count drifts.
    assert.equal((Date.parse(newYork.endsAt) - Date.parse(newYork.startsAt)) / 3_600_000, 719);

    const start = getSeasonProgress(newYork, newYork.startsAt);
    assert.equal(start.totalDays, 30);
    assert.equal(start.elapsedDays, 0);

    const day29 = getSeasonProgress(newYork, "2026-03-30T04:00:00.000Z"); // Mar 30 00:00 EDT
    assert.equal(day29.elapsedDays, 29);
    assert.equal(day29.remainingDays, 1);

    const end = getSeasonProgress(newYork, newYork.endsAt);
    assert.equal(end.elapsedDays, 30);
    assert.equal(end.remainingDays, 0);
    assert.equal(end.isComplete, true);
  });

  it("counts local dates across a DST fall-back window", () => {
    const newYork: RankSeason = {
      id: "season-ny-fall",
      label: "November 2026",
      startsAt: "2026-10-20T04:00:00.000Z", // 2026-10-20 00:00 EDT
      endsAt: "2026-11-19T05:00:00.000Z", // 2026-11-19 00:00 EST
      lengthDays: 30,
      timezone: "America/New_York",
    };
    // 721 wall hours, still exactly 30 local dates.
    assert.equal((Date.parse(newYork.endsAt) - Date.parse(newYork.startsAt)) / 3_600_000, 721);

    const start = getSeasonProgress(newYork, newYork.startsAt);
    assert.equal(start.totalDays, 30);
    assert.equal(start.elapsedDays, 0);

    const day29 = getSeasonProgress(newYork, "2026-11-18T05:00:00.000Z"); // Nov 18 00:00 EST
    assert.equal(day29.elapsedDays, 29);
    assert.equal(day29.remainingDays, 1);

    const end = getSeasonProgress(newYork, newYork.endsAt);
    assert.equal(end.elapsedDays, 30);
    assert.equal(end.remainingDays, 0);
    assert.equal(end.elapsedDays + end.remainingDays, end.totalDays);
  });

  it("falls back to UTC for an unknown zone instead of throwing", () => {
    const unknownZone: RankSeason = {
      id: "season-unknown-zone",
      label: "Unknown zone",
      startsAt: "2026-12-01T00:00:00.000Z",
      endsAt: "2026-12-31T00:00:00.000Z",
      lengthDays: 30,
      timezone: "Mars/Olympus",
    };

    const progress = getSeasonProgress(unknownZone, "2026-12-16T00:00:00.000Z");
    assert.equal(progress.totalDays, 30);
    assert.equal(progress.elapsedDays, 15);
    assert.equal(progress.remainingDays, 15);
    assert.equal(progress.timezone, "Mars/Olympus");
  });

  it("clamps a date before the season to zero elapsed days", () => {
    const before = getSeasonProgress(hcm, "2026-11-15T00:00:00.000Z");
    assert.equal(before.elapsedDays, 0);
    assert.equal(before.remainingDays, 30);
    assert.equal(before.isActive, false);
    assert.equal(before.isComplete, false);
  });
});

describe("numeric safety at extreme magnitudes", () => {
  it("clamps a quest reward whose multiplication overflows to Infinity", () => {
    const xp = calculateQuestXp({
      difficulty: "epic",
      baseXp: Number.MAX_VALUE,
      multiplier: Number.MAX_VALUE,
    });
    assert.equal(Number.isFinite(xp), true);
    assert.equal(Number.isInteger(xp), true);
    assert.equal(xp, MAX_RANK_XP);
  });

  it("clamps a finite but absurdly large quest reward to the XP ceiling", () => {
    const xp = calculateQuestXp({ difficulty: "easy", baseXp: 1e12 });
    assert.equal(xp, MAX_RANK_XP);
    assert.equal(calculateQuestXp({ difficulty: "easy", multiplier: 1e9 }), MAX_RANK_XP);
  });

  it("keeps negative and non-finite quest inputs at a whole, non-negative XP", () => {
    for (const value of [
      Number.NEGATIVE_INFINITY,
      -Number.MAX_VALUE,
      Number.NaN,
      -1e12,
    ]) {
      const xp = calculateQuestXp({ difficulty: "medium", baseXp: value });
      assert.equal(Number.isFinite(xp), true);
      assert.equal(Number.isInteger(xp), true);
      assert.ok(xp >= 0);
    }
  });

  it("keeps an XP balance at a whole, finite, non-negative value", () => {
    for (const value of [Number.MAX_VALUE, Number.MAX_SAFE_INTEGER, 1e12]) {
      const progress = getRankProgress(value);
      assert.equal(Number.isFinite(progress.xp), true);
      assert.equal(Number.isInteger(progress.xp), true);
      assert.ok(progress.xp <= MAX_RANK_XP);
      assert.equal(progress.tier, "challenger");
      assert.equal(progress.percentToNextTier, 100);
    }
  });

  it("never produces NaN or Infinity in domain aggregates fed with extreme events", () => {
    const stats = calculateDomainStats([
      xpEvent("knowledge", Number.MAX_VALUE),
      xpEvent("knowledge", Number.MAX_VALUE),
      xpEvent("english", -Number.MAX_VALUE),
      xpEvent("english", 25),
      xpEvent("career", Number.MAX_SAFE_INTEGER),
      xpEvent("health", Number.POSITIVE_INFINITY),
      xpEvent("personal", Number.NaN),
    ]);

    for (const stat of stats) {
      assert.equal(Number.isFinite(stat.xp), true, `${stat.domain} xp is not finite`);
      assert.equal(Number.isInteger(stat.xp), true, `${stat.domain} xp is not whole`);
      assert.ok(stat.xp >= 0, `${stat.domain} xp is negative`);
      assert.ok(stat.xp <= MAX_RANK_XP, `${stat.domain} xp exceeds the ceiling`);
      assert.equal(Number.isFinite(stat.sharePercent), true);
      assert.equal(Number.isFinite(stat.percentToNextTier), true);
    }

    const knowledge = stats.find((stat) => stat.domain === "knowledge");
    assert.equal(knowledge?.xp, MAX_RANK_XP);
    const health = stats.find((stat) => stat.domain === "health");
    assert.equal(health?.xp, 0);
  });
});
