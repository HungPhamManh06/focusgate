import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  MOOD_RECOVERY_ANALYTICS_EVENTS,
  summarizeMoodRecoveryMetrics,
  type TrackedMoodRecoveryEvent,
} from "../lib/domain/mood-recovery-analytics.ts";

function event(
  name: TrackedMoodRecoveryEvent["name"],
  atMs: number,
  props: TrackedMoodRecoveryEvent["props"] = {},
): TrackedMoodRecoveryEvent {
  return { name, atMs, props };
}

describe("Mood Recovery analytics metrics", () => {
  it("declares all required product events", () => {
    const required = [
      "mood_recovery_impression",
      "mood_recovery_open",
      "random_restart_spin",
      "random_challenge_selected",
      "random_challenge_started",
      "random_challenge_completed",
      "random_challenge_skipped",
      "mood_recovery_dismissed",
      "mood_recovery_return_to_task",
      "mood_recovery_focus_started",
    ];
    for (const name of required) {
      assert.ok((MOOD_RECOVERY_ANALYTICS_EVENTS as readonly string[]).includes(name));
    }
  });

  it("summarizes open, completion, return, time and focus metrics", () => {
    const events: TrackedMoodRecoveryEvent[] = [
      event("mood_recovery_impression", 1, { source: "dashboard_card" }),
      event("mood_recovery_impression", 2, { source: "focus_pause_nudge" }),
      event("mood_recovery_impression", 3),
      event("mood_recovery_impression", 4),
      event("mood_recovery_open", 5, { source: "dashboard_card" }),
      event("mood_recovery_open", 6, { source: "task_detail" }),
      event("random_restart_spin", 7, { source: "dashboard_card" }),
      event("random_challenge_selected", 8, { challengeId: "desk-reset", category: "environment" }),
      event("random_challenge_started", 9, { challengeId: "desk-reset" }),
      event("random_challenge_completed", 10, { challengeId: "desk-reset" }),
      event("mood_recovery_return_to_task", 11, {
        destination: "task",
        timeToReturnMs: 60_000,
      }),
      event("mood_recovery_return_to_task", 12, {
        destination: "dashboard",
        timeToReturnMs: 180_000,
      }),
      event("mood_recovery_focus_started", 13, { source: "return_to_task" }),
    ];
    const summary = summarizeMoodRecoveryMetrics(events);
    assert.equal(summary.impressions, 4);
    assert.equal(summary.opens, 2);
    assert.equal(summary.spins, 1);
    assert.equal(summary.selected, 1);
    assert.equal(summary.started, 1);
    assert.equal(summary.completed, 1);
    assert.equal(summary.returnedToTask, 2);
    assert.equal(summary.focusStarted, 1);
    assert.equal(summary.recoveryOpenRate, 0.5);
    assert.equal(summary.challengeCompletionRate, 1);
    assert.equal(summary.returnToTaskRate, 2);
    assert.equal(summary.averageTimeToReturnMs, 120_000);
    assert.equal(summary.focusRestartRate, 0.5);
  });

  it("returns null rates when denominators are zero", () => {
    const summary = summarizeMoodRecoveryMetrics([]);
    assert.equal(summary.recoveryOpenRate, null);
    assert.equal(summary.challengeCompletionRate, null);
    assert.equal(summary.returnToTaskRate, null);
    assert.equal(summary.averageTimeToReturnMs, null);
    assert.equal(summary.focusRestartRate, null);
  });
});
