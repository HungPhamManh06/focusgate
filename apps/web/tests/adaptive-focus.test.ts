import assert from "node:assert/strict";
import test from "node:test";
import { recommendFocusPlan } from "../lib/domain/adaptive-focus/recommendation-engine.ts";
import type { FocusHistorySession } from "../lib/domain/adaptive-focus/types.ts";
import type { FocusCandidate } from "../lib/data/focus.ts";

function candidate(overrides: Partial<FocusCandidate> = {}): FocusCandidate {
  return {
    id: "task-1",
    title: "Task",
    kind: "must_do",
    requiredFocusMinutes: 25,
    inTodayPlan: true,
    priority: "medium",
    dueDate: null,
    status: "todo",
    ...overrides,
  };
}

function history(count: number): FocusHistorySession[] {
  return Array.from({ length: count }, (_, index) => ({
    status: "completed",
    sessionType: "standard_focus",
    startedAt: "2026-01-01T10:00:00Z",
    plannedMinutes: 25,
    actualMinutes: 25,
    activeSeconds: 25 * 60,
    pausedSeconds: 0,
    interruptionCount: 0,
    isValid: true,
  }));
}

test("adaptive recommendation returns a supported duration for each energy level", () => {
  for (const energy of ["high", "medium", "low", "unknown"] as const) {
    const result = recommendFocusPlan({
      energy,
      history: [],
      tasks: [candidate()],
      activeSession: "none",
      minValidMinutes: 5,
    });
    assert.ok(result.durationMinutes >= 5);
    assert.ok(result.durationMinutes <= 180);
  }
});

test("adaptive recommendation does not recommend when a session is running", () => {
  const result = recommendFocusPlan({
    energy: "high",
    history: history(10),
    tasks: [candidate()],
    activeSession: "running",
    minValidMinutes: 5,
  });
  assert.equal(result.taskId, null);
  assert.equal(result.durationMinutes, 0);
});

test("adaptive recommendation marks confidence low with insufficient history", () => {
  const result = recommendFocusPlan({
    energy: "medium",
    history: history(2),
    tasks: [candidate()],
    activeSession: "none",
    minValidMinutes: 5,
  });
  assert.equal(result.confidence, "low");
  assert.equal(result.usesPersonalHistory, false);
});

test("adaptive recommendation uses personal history when sample is sufficient", () => {
  const result = recommendFocusPlan({
    energy: "medium",
    history: history(8),
    tasks: [candidate()],
    activeSession: "none",
    minValidMinutes: 5,
  });
  assert.equal(result.usesPersonalHistory, true);
  assert.notEqual(result.confidence, "low");
});

test("adaptive recommendation handles no task candidates", () => {
  const result = recommendFocusPlan({
    energy: "low",
    history: [],
    tasks: [],
    activeSession: "none",
    minValidMinutes: 5,
  });
  assert.equal(result.taskId, null);
  assert.ok(result.reasonCodes.includes("NO_TASK_CANDIDATE"));
});

test("adaptive recommendation is deterministic", () => {
  const input = {
    energy: "medium" as const,
    history: history(8),
    tasks: [candidate(), candidate({ id: "task-2", inTodayPlan: false })],
    activeSession: "none" as const,
    minValidMinutes: 5,
  };
  const first = recommendFocusPlan(input);
  const second = recommendFocusPlan(input);
  assert.deepEqual(first, second);
});