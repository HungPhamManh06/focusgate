import assert from "node:assert/strict";
import test from "node:test";
import {
  isCountedFocusRecord,
  isFocusCreditEligible,
  filterFocusHistoryByDays,
} from "../lib/domain/focus-tracking.ts";
import { computeMomentumInsights, computeEnergyRelationship, computeWeeklyReflection } from "../lib/domain/adaptive-focus/insights.ts";
import type { FocusHistorySession } from "../lib/domain/adaptive-focus/types.ts";

function session(overrides: Partial<FocusHistorySession> = {}): FocusHistorySession {
  return {
    status: "completed",
    sessionType: "standard_focus",
    startedAt: "2026-12-20T10:00:00.000Z",
    plannedMinutes: 25,
    actualMinutes: 25,
    activeSeconds: 25 * 60,
    pausedSeconds: 0,
    interruptionCount: 0,
    isValid: true,
    ...overrides,
  };
}

test("phase 3.6.3: short focus with active time is tracked but not credit eligible", () => {
  const micro = session({ sessionType: "micro_focus_1m", isValid: false, activeSeconds: 60, actualMinutes: 1, plannedMinutes: 1 });
  assert.equal(isCountedFocusRecord(micro as never), true);
  assert.equal(isFocusCreditEligible(micro as never), false);
});

test("phase 3.6.3: short focus that ended immediately is not tracked", () => {
  const micro = session({ sessionType: "micro_focus_1m", isValid: false, activeSeconds: 0, actualMinutes: 0, plannedMinutes: 1 });
  assert.equal(isCountedFocusRecord(micro as never), false);
});

test("phase 3.6.3: recovery window uses seven days, not record count", () => {
  const now = Date.parse("2026-12-20T12:00:00.000Z");
  const history = [
    session({ startedAt: new Date(now - 1 * 24 * 3600_000).toISOString() }),
    session({ startedAt: new Date(now - 6 * 24 * 3600_000).toISOString() }),
    session({ startedAt: new Date(now - 8 * 24 * 3600_000).toISOString() }),
  ];
  const recent = filterFocusHistoryByDays(history, 7, now);
  assert.equal(recent.length, 2);
});

test("phase 3.6.3: momentum insights count short focus and chronological progression", () => {
  const now = Date.parse("2026-12-20T12:00:00.000Z");
  const history = [
    session({ sessionType: "micro_focus_1m", isValid: false, activeSeconds: 60, actualMinutes: 1, plannedMinutes: 1, startedAt: new Date(now - 3 * 3600_000).toISOString() }),
    session({ sessionType: "standard_focus", startedAt: new Date(now - 2 * 3600_000).toISOString() }),
    session({ sessionType: "standard_focus", startedAt: new Date(now - 1 * 3600_000).toISOString() }),
  ];
  const result = computeMomentumInsights(history, "en");
  assert.equal(result.microFocusCount, 1);
  assert.equal(result.standardCount, 2);
  assert.equal(result.progressionState, "chronological_progression");
  assert.doesNotMatch(result.progressionNote, /gradually/i);
});

test("phase 3.6.3: energy relationship confidence is not inflated by medium samples", () => {
  const now = Date.parse("2026-12-20T12:00:00.000Z");
  const history = [];
  for (let i = 0; i < 20; i += 1) {
    history.push(session({
      sessionType: "standard_focus",
      startedAt: new Date(now - i * 24 * 3600_000).toISOString(),
      activeSeconds: 30 * 60,
      actualMinutes: 30,
    }));
  }
  const energyByDate: Record<string, "high" | "medium" | "low"> = {};
  for (const item of history) {
    const date = item.startedAt.slice(0, 10);
    energyByDate[date] = "medium";
  }
  const result = computeEnergyRelationship(history, energyByDate, "UTC", "en");
  assert.equal(result.supported, false);
  assert.equal(result.confidence, "low");
});

test("phase 3.6.3: weekly reflection is localized", () => {
  const result = computeWeeklyReflection(120, 60, "vi");
  assert.match(result.summary, /nhiều hơn/i);
});