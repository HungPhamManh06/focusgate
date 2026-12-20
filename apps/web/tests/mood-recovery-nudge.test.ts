import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createDefaultMoodRecoveryNudgeState,
  dismissMoodRecoveryNudge,
  MOOD_RECOVERY_NUDGE_CONFIG,
  parseMoodRecoveryNudgeState,
  recordMoodRecoveryNudgeShown,
  setMoodRecoveryNudgesDisabled,
  shouldShowMoodRecoveryNudge,
} from "../lib/domain/mood-recovery-nudge.ts";

const T0 = 1_800_000_000_000;

describe("Mood Recovery proactive nudge policy", () => {
  it("shows only while paused and allows one nudge per session", () => {
    const initial = createDefaultMoodRecoveryNudgeState();
    assert.equal(
      shouldShowMoodRecoveryNudge(initial, {
        sessionId: "s1",
        paused: true,
        nowMs: T0,
      }),
      true,
    );
    assert.equal(
      shouldShowMoodRecoveryNudge(initial, {
        sessionId: "s1",
        paused: false,
        nowMs: T0,
      }),
      false,
    );

    const shown = recordMoodRecoveryNudgeShown(initial, "s1", T0);
    assert.equal(
      shouldShowMoodRecoveryNudge(shown, {
        sessionId: "s1",
        paused: true,
        nowMs: T0 + MOOD_RECOVERY_NUDGE_CONFIG.cooldownMs,
      }),
      false,
      "same session is never nudged twice",
    );
  });

  it("enforces the cooldown between focus sessions", () => {
    const shown = recordMoodRecoveryNudgeShown(
      createDefaultMoodRecoveryNudgeState(),
      "s1",
      T0,
    );
    assert.equal(
      shouldShowMoodRecoveryNudge(shown, {
        sessionId: "s2",
        paused: true,
        nowMs: T0 + MOOD_RECOVERY_NUDGE_CONFIG.cooldownMs - 1,
      }),
      false,
    );
    assert.equal(
      shouldShowMoodRecoveryNudge(shown, {
        sessionId: "s2",
        paused: true,
        nowMs: T0 + MOOD_RECOVERY_NUDGE_CONFIG.cooldownMs,
      }),
      true,
    );
  });

  it("respects dismiss and the global off switch", () => {
    const shown = recordMoodRecoveryNudgeShown(
      createDefaultMoodRecoveryNudgeState(),
      "s1",
      T0,
    );
    const dismissed = dismissMoodRecoveryNudge(shown, "s1");
    assert.equal(
      shouldShowMoodRecoveryNudge(dismissed, {
        sessionId: "s1",
        paused: true,
        nowMs: T0 + MOOD_RECOVERY_NUDGE_CONFIG.cooldownMs * 2,
      }),
      false,
    );

    const disabled = setMoodRecoveryNudgesDisabled(
      createDefaultMoodRecoveryNudgeState(),
      true,
    );
    assert.equal(
      shouldShowMoodRecoveryNudge(disabled, {
        sessionId: "s2",
        paused: true,
        nowMs: T0,
      }),
      false,
    );

    const reenabled = setMoodRecoveryNudgesDisabled(disabled, false);
    assert.equal(
      shouldShowMoodRecoveryNudge(reenabled, {
        sessionId: "s2",
        paused: true,
        nowMs: T0,
      }),
      true,
    );
  });

  it("uses a configurable cooldown without hardcoding it in the UI", () => {
    const shown = recordMoodRecoveryNudgeShown(
      createDefaultMoodRecoveryNudgeState(),
      "s1",
      T0,
    );
    assert.equal(
      shouldShowMoodRecoveryNudge(shown, {
        sessionId: "s2",
        paused: true,
        nowMs: T0 + 5_000,
        config: { cooldownMs: 5_000, maxPerSession: 1, maxTrackedSessions: 30 },
      }),
      true,
    );
  });

  it("parses stored state safely and falls back to defaults", () => {
    const invalid = parseMoodRecoveryNudgeState("{not-json");
    assert.equal(invalid.disabled, false);
    assert.equal(invalid.lastShownAtMs, null);

    const parsed = parseMoodRecoveryNudgeState(
      JSON.stringify({
        version: 1,
        disabled: true,
        lastShownAtMs: T0,
        shownBySession: { s1: 1, bad: "x" },
        dismissedBySession: { s2: true, nope: false },
      }),
    );
    assert.equal(parsed.disabled, true);
    assert.equal(parsed.lastShownAtMs, T0);
    assert.deepEqual(parsed.shownBySession, { s1: 1 });
    assert.deepEqual(parsed.dismissedBySession, { s2: true });
  });
});
