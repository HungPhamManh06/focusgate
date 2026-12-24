import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FOCUS_GHOST_DEFAULT_MINUTES,
  FOCUS_GHOST_FLOOR_MINUTES,
  FOCUS_GHOST_GOLD_MINIMUM_OFFSET_MINUTES,
  addDaysToDateKey,
  computeGhostProgress,
  computeGhostTargets,
  computeLiveFocusMinutes,
  diffDateKeys,
  getGhostRingMarkerPercents,
  isValidDateKey,
  roundToNearestFive,
} from "../lib/domain/focus-ghost.ts";

describe("focus-ghost domain helpers", () => {
  it("validates date keys strictly", () => {
    assert.equal(isValidDateKey("2026-12-24"), true);
    assert.equal(isValidDateKey("2026-13-01"), false);
    assert.equal(isValidDateKey("2026-02-30"), false);
    assert.equal(isValidDateKey("not-a-date"), false);
    assert.equal(isValidDateKey(null), false);
  });

  it("adds days on calendar keys without host timezone drift", () => {
    assert.equal(addDaysToDateKey("2026-12-24", 1), "2026-12-25");
    assert.equal(addDaysToDateKey("2026-12-31", 1), "2027-01-01");
    assert.equal(addDaysToDateKey("2026-01-01", -1), "2025-12-31");
    assert.equal(addDaysToDateKey("bad", 5), "bad");
  });

  it("diffs date keys in whole days", () => {
    assert.equal(diffDateKeys("2026-12-25", "2026-12-24"), 1);
    assert.equal(diffDateKeys("2026-12-24", "2026-12-25"), -1);
    assert.equal(diffDateKeys("bad", "2026-12-24"), null);
  });

  it("rounds to nearest 5", () => {
    assert.equal(roundToNearestFive(0), 0);
    assert.equal(roundToNearestFive(2.4), 0);
    assert.equal(roundToNearestFive(2.6), 5);
    assert.equal(roundToNearestFive(12), 10);
    assert.equal(roundToNearestFive(13), 15);
  });
});

describe("computeGhostTargets", () => {
  it("defaults to 25/35 when there is no prior history", () => {
    const t = computeGhostTargets([], "2026-12-24", 0);
    assert.equal(t.ghostMinutes, FOCUS_GHOST_DEFAULT_MINUTES);
    assert.equal(t.goldGhostMinutes, FOCUS_GHOST_DEFAULT_MINUTES + FOCUS_GHOST_GOLD_MINIMUM_OFFSET_MINUTES);
    assert.equal(t.personalBestMinutes, 0);
    assert.equal(t.best30Minutes, 0);
    assert.equal(t.last7AverageMinutes, 0);
    assert.equal(t.isDefault, true);
    assert.equal(t.historyDaysCount, 0);
  });

  it("applies the 15 floor when history averages below 15", () => {
    const days = [{ date: "2026-12-23", focusMinutes: 4 }];
    const t = computeGhostTargets(days, "2026-12-24", 0);
    assert.equal(t.ghostMinutes, FOCUS_GHOST_FLOOR_MINUTES);
    assert.equal(t.isDefault, false);
  });

  it("computes ghost from 7-day average and gold from 30-day best", () => {
    // 7 days all 30 min => average 30 => ghost 30
    const days: { date: string; focusMinutes: number }[] = [];
    for (let i = 1; i <= 7; i += 1) {
      const d = new Date(Date.UTC(2026, 11, 24 - i));
      days.push({ date: d.toISOString().slice(0, 10), focusMinutes: 30 });
    }
    // one outlier high day 90 min within 30
    days.push({ date: "2026-11-30", focusMinutes: 90 });
    const t = computeGhostTargets(days, "2026-12-24", 10);
    assert.equal(t.ghostMinutes, 30);
    assert.equal(t.goldGhostMinutes, Math.max(30 + 10, roundToNearestFive(90)));
    assert.equal(t.personalBestMinutes, 90);
    assert.equal(t.todayCompletedMinutes, 10);
    assert.equal(t.historyDaysCount, 8);
  });

  it("ignores today and future days", () => {
    const days = [
      { date: "2026-12-24", focusMinutes: 999 },
      { date: "2026-12-25", focusMinutes: 999 },
      { date: "2026-12-23", focusMinutes: 20 },
    ];
    const t = computeGhostTargets(days, "2026-12-24", 0);
    assert.equal(t.historyDaysCount, 1);
    assert.equal(t.personalBestMinutes, 20);
  });

  it("aggregates duplicate date entries", () => {
    const days = [
      { date: "2026-12-23", focusMinutes: 10 },
      { date: "2026-12-23", focusMinutes: 15 },
    ];
    const t = computeGhostTargets(days, "2026-12-24", 0);
    assert.equal(t.personalBestMinutes, 25);
  });

  it("treats all-zero last 7 days as floor 15", () => {
    // A history day with 0 minutes is not recorded, so historyDaysCount 0 -> default.
    // To exercise floor path need positive history older; here last 7 all zero means no positive days in window.
    const days = [{ date: "2026-11-01", focusMinutes: 5 }];
    const t = computeGhostTargets(days, "2026-12-24", 0);
    // last 7 window has no positive days -> average 0 -> floor 15
    assert.equal(t.ghostMinutes, FOCUS_GHOST_FLOOR_MINUTES);
  });
});

describe("computeGhostProgress", () => {
  const targets = { ghostMinutes: 45, goldGhostMinutes: 60, personalBestMinutes: 50, todayCompletedMinutes: 0 };

  it("computes progress and remaining", () => {
    const p = computeGhostProgress(targets, 30);
    assert.equal(p.currentMinutes, 30);
    assert.ok(Math.abs(p.ghostProgress - 30 / 45) < 1e-9);
    assert.equal(p.beatenGhost, false);
    assert.equal(p.beatenGold, false);
    assert.equal(p.isNewPersonalBest, false);
    assert.equal(p.remainingToGhost, 15);
    assert.equal(p.remainingToGold, 30);
  });

  it("marks beaten ghost", () => {
    const p = computeGhostProgress(targets, 45);
    assert.equal(p.beatenGhost, true);
    assert.equal(p.remainingToGhost, 0);
    assert.equal(p.isNewPersonalBest, false);
  });

  it("marks new personal best", () => {
    const p = computeGhostProgress(targets, 55);
    assert.equal(p.isNewPersonalBest, true);
    assert.equal(p.beatenGold, false);
  });

  it("uses todayCompletedMinutes when currentMinutes omitted", () => {
    const p = computeGhostProgress({ ...targets, todayCompletedMinutes: 20 });
    assert.equal(p.currentMinutes, 20);
  });

  it("clamps progress to 1", () => {
    const p = computeGhostProgress(targets, 1000);
    assert.equal(p.ghostProgress, 1);
    assert.equal(p.goldProgress, 1);
  });
});

describe("computeLiveFocusMinutes", () => {
  it("adds live seconds", () => {
    assert.equal(computeLiveFocusMinutes(10, 300), 10 + 5);
    assert.equal(computeLiveFocusMinutes(0, 0), 0);
  });
});

describe("getGhostRingMarkerPercents", () => {
  it("returns percent positions", () => {
    const r = getGhostRingMarkerPercents({ ghostMinutes: 25, goldGhostMinutes: 40 }, 60);
    assert.equal(r.ghostPercent, (25 / 60) * 100);
    assert.equal(r.goldPercent, (40 / 60) * 100);
  });

  it("clamps to 0..100", () => {
    const r = getGhostRingMarkerPercents({ ghostMinutes: 100, goldGhostMinutes: 200 }, 60);
    assert.equal(r.ghostPercent, 100);
    assert.equal(r.goldPercent, 100);
  });
});