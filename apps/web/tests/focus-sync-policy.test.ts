import assert from "node:assert/strict";
import test from "node:test";
import { focusSessionSignature, focusSyncDelay } from "../lib/domain/focus-sync-policy.ts";

test("focus sync slows down when idle and backs off on failure", () => {
  assert.equal(focusSyncDelay(false, false), 120_000);
  assert.equal(focusSyncDelay(true, false), 30_000);
  assert.equal(focusSyncDelay(false, true), 300_000);
  assert.equal(focusSyncDelay(true, true), 300_000);
});

test("focus sync ignores changing clock fields and detects session transitions", () => {
  const session = { id: "a", status: "running", startedAt: "2026-01-01T00:00:00Z", plannedMinutes: 25 };
  const clockUpdate = { ...session, elapsedSeconds: 10, remainingSeconds: 1490 };
  assert.equal(focusSessionSignature(session), focusSessionSignature(clockUpdate));
  assert.notEqual(focusSessionSignature(session), focusSessionSignature({ ...session, status: "paused" }));
  assert.notEqual(focusSessionSignature(session), focusSessionSignature(null));
});
