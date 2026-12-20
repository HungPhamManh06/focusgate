import assert from "node:assert/strict";
import test from "node:test";

import {
  isCountedFocusRecord,
  isFocusCreditEligible,
  isFocusSessionGoalSuccessful,
  getTrackedFocusSeconds,
  isShortFocusGoalSuccessful,
  summarizeFocusSessions,
  type FocusTrackingRecord,
} from "../lib/domain/focus-tracking.ts";
import { computeSessionEffectiveness } from "../lib/domain/adaptive-focus/insights.ts";
import type { FocusHistorySession } from "../lib/domain/adaptive-focus/types.ts";
import {
  readRecoveryDismissalCount,
  recordRecoveryDismissal,
  resetRecoveryDismissalCount,
} from "../lib/domain/recovery-dismissal.ts";

function makeLocalStorage() {
  const store = new Map<string, string>();
  const localStorage = {
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
  };
  (globalThis as any).window = { localStorage };
  return store;
}

function shortSession(overrides: Partial<FocusTrackingRecord> = {}): FocusTrackingRecord {
  return {
    sessionType: "micro_focus_1m",
    status: "completed",
    startedAt: "2026-12-20T10:00:00.000Z",
    endedAt: "2026-12-20T10:01:00.000Z",
    activeSeconds: 60,
    actualMinutes: 1,
    plannedMinutes: 1,
    isValid: false,
    ...overrides,
  };
}

function historySession(overrides: Partial<FocusHistorySession> = {}): FocusHistorySession {
  return {
    sessionId: "s1",
    status: "completed",
    sessionType: "micro_focus_1m",
    startedAt: "2026-12-20T10:00:00.000Z",
    plannedMinutes: 1,
    actualMinutes: 1,
    activeSeconds: 60,
    pausedSeconds: 0,
    interruptionCount: 0,
    isValid: false,
    ...overrides,
  };
}

test("phase 3.6.4.1: account A and B keep separate dismissal counts", () => {
  const store = makeLocalStorage();
  assert.equal(recordRecoveryDismissal("user-a"), 1);
  assert.equal(recordRecoveryDismissal("user-a"), 2);
  assert.equal(recordRecoveryDismissal("user-b"), 1);
  assert.equal(readRecoveryDismissalCount("user-a"), 2);
  assert.equal(readRecoveryDismissalCount("user-b"), 1);
  assert.equal(store.size, 2);
});

test("phase 3.6.4.1: switching or resetting one account does not leak to another", () => {
  makeLocalStorage();
  recordRecoveryDismissal("user-a");
  recordRecoveryDismissal("user-a");
  assert.equal(readRecoveryDismissalCount("user-b"), 0);
  resetRecoveryDismissalCount("user-a");
  assert.equal(readRecoveryDismissalCount("user-a"), 0);
  assert.equal(readRecoveryDismissalCount("user-b"), 0);
  recordRecoveryDismissal("user-b");
  assert.equal(readRecoveryDismissalCount("user-a"), 0);
  assert.equal(readRecoveryDismissalCount("user-b"), 1);
});

test("phase 3.6.4.1: no trusted user id never writes shared dismissal storage", () => {
  const store = makeLocalStorage();
  const sharedKey = "focusgate:recovery-dismissals:v1";
  assert.equal(recordRecoveryDismissal(null), 0);
  assert.equal(recordRecoveryDismissal(""), 0);
  assert.equal(recordRecoveryDismissal("   "), 0);
  assert.equal(readRecoveryDismissalCount(null), 0);
  assert.equal(resetRecoveryDismissalCount(null), 0);
  assert.equal(store.has(sharedKey), false);
  assert.equal(store.size, 0);
});

test("phase 3.6.4.1: invalid dismissal storage does not crash and resets safely", () => {
  const store = makeLocalStorage();
  const key = "focusgate:recovery-dismissals:v1:user-a";
  store.set(key, "{not-json");
  assert.doesNotThrow(() => readRecoveryDismissalCount("user-a"));
  assert.equal(readRecoveryDismissalCount("user-a"), 0);

  store.set(key, JSON.stringify({ version: 1, count: -3, updatedAtMs: 1, userId: "user-a" }));
  assert.equal(readRecoveryDismissalCount("user-a"), 0);

  store.set(key, JSON.stringify({ version: 999, count: 4, updatedAtMs: 1, userId: "user-a" }));
  assert.equal(readRecoveryDismissalCount("user-a"), 0);
});

test("phase 3.6.4.1: micro focus complete goal tracks time and succeeds without credit", () => {
  const record = shortSession({ activeSeconds: 60, plannedMinutes: 1 });
  assert.equal(isCountedFocusRecord(record), true);
  assert.equal(isShortFocusGoalSuccessful(record), true);
  assert.equal(isFocusSessionGoalSuccessful(record), true);
  assert.equal(isFocusCreditEligible(record), false);
});

test("phase 3.6.4.1: early micro focus stop preserves tracked seconds but not goal success", () => {
  const record = shortSession({ activeSeconds: 12, plannedMinutes: 60 });
  assert.equal(isCountedFocusRecord(record), true);
  assert.equal(getTrackedFocusSeconds(record), 12);
  assert.equal(isShortFocusGoalSuccessful(record), false);
  assert.equal(isFocusSessionGoalSuccessful(record), false);
});

test("phase 3.6.4.1: a few seconds does not count as successful momentum", () => {
  const record = shortSession({
    sessionType: "momentum_focus_5m",
    activeSeconds: 4,
    plannedMinutes: 5,
  });
  assert.equal(isCountedFocusRecord(record), true);
  assert.equal(isFocusSessionGoalSuccessful(record), false);
});

test("phase 3.6.4.1: zero active seconds is not tracked", () => {
  const record = shortSession({ activeSeconds: 0, actualMinutes: 0, plannedMinutes: 1, endedAt: "2026-12-20T10:00:00.000Z" });
  assert.equal(isCountedFocusRecord(record), false);
  assert.equal(getTrackedFocusSeconds(record), 0);
});

test("phase 3.6.4.1: quick and momentum goal success and early stop are distinct", () => {
  const quickComplete = shortSession({ sessionType: "quick_focus_2m", activeSeconds: 120, plannedMinutes: 2 });
  const quickEarly = shortSession({ sessionType: "quick_focus_2m", activeSeconds: 30, plannedMinutes: 2 });
  const momentumComplete = shortSession({ sessionType: "momentum_focus_5m", activeSeconds: 300, plannedMinutes: 5 });
  const momentumEarly = shortSession({ sessionType: "momentum_focus_5m", activeSeconds: 45, plannedMinutes: 5 });

  assert.equal(isFocusSessionGoalSuccessful(quickComplete), true);
  assert.equal(isFocusSessionGoalSuccessful(quickEarly), false);
  assert.equal(isFocusSessionGoalSuccessful(momentumComplete), true);
  assert.equal(isFocusSessionGoalSuccessful(momentumEarly), false);
  assert.equal(isFocusCreditEligible(quickComplete), false);
  assert.equal(isFocusCreditEligible(momentumComplete), false);
});

test("phase 3.6.4.1: completed plus running seconds are not double counted", () => {
  const records: FocusTrackingRecord[] = [
    shortSession({ activeSeconds: 120, plannedMinutes: 2 }),
    {
      sessionType: "standard_focus",
      status: "running",
      startedAt: "2026-12-20T10:05:00.000Z",
      pausedSeconds: 0,
      activeSeconds: 0,
    },
  ];
  const summary = summarizeFocusSessions(records, Date.parse("2026-12-20T10:06:00.000Z"));
  assert.equal(summary.completedSeconds, 120);
  assert.equal(summary.activeSeconds, 60);
  assert.equal(summary.seconds, 180);
});

test("phase 3.6.4.1: short-focus-only users still have tracked insights", () => {
  const sessions = [historySession({ activeSeconds: 60, plannedMinutes: 1 })];
  const effectiveness = computeSessionEffectiveness(sessions);
  assert.equal(effectiveness.trackedCount, 1);
  assert.equal(effectiveness.creditEligibleCount, 0);
  assert.equal(effectiveness.completedCount, 1);
});

test("phase 3.6.4.1: tracked and credit-eligible sessions stay distinct", () => {
  const sessions = [
    historySession({ sessionId: "short", activeSeconds: 60, plannedMinutes: 1, isValid: false }),
    historySession({
      sessionId: "standard",
      sessionType: "standard_focus",
      activeSeconds: 1500,
      plannedMinutes: 25,
      isValid: true,
      actualMinutes: 25,
    }),
  ];
  const effectiveness = computeSessionEffectiveness(sessions);
  assert.equal(effectiveness.trackedCount, 2);
  assert.equal(effectiveness.creditEligibleCount, 1);
});

test("phase 3.6.4.1: empty insights only when no tracked sessions", () => {
  const sessions = [historySession({ activeSeconds: 0, actualMinutes: 0, plannedMinutes: 1, startedAt: "2026-12-20T10:00:00.000Z" })];
  const effectiveness = computeSessionEffectiveness(sessions);
  assert.equal(effectiveness.trackedCount, 0);
});

test("phase 3.6.4.1: recovery success signal requires completed short focus goal", () => {
  const early = shortSession({ activeSeconds: 10, plannedMinutes: 60 });
  const complete = shortSession({ activeSeconds: 60, plannedMinutes: 1 });
  assert.equal(isFocusSessionGoalSuccessful(early), false);
  assert.equal(isFocusSessionGoalSuccessful(complete), true);
});
