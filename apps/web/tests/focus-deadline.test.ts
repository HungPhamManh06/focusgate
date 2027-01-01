import test from "node:test";
import assert from "node:assert/strict";
import {
  deadline,
  alarmGain,
  nextCheck,
} from "../lib/domain/focus-deadline.ts";
const s = {
  id: "s",
  startedAt: new Date(0).toISOString(),
  plannedMinutes: 25,
  pausedSeconds: 120,
  status: "running",
};
test("pause and extension exclude waiting", () => {
  assert.equal(deadline(s), 27 * 60000);
  assert.equal(
    deadline({
      ...s,
      status: "paused",
      pausedAt: new Date(27 * 60000).toISOString(),
    }),
    27 * 60000,
  );
  assert.equal(
    deadline({
      ...s,
      status: "paused",
      pausedAt: new Date(26 * 60000).toISOString(),
    }),
    null,
  );
  assert.equal(
    deadline({ ...s, plannedMinutes: 35, pausedSeconds: 480 }),
    43 * 60000,
  );
  assert.equal(deadline({ ...s, mode: "open_ended" }), null);
});
test("backup check at 30s, no early takeover when ringing", () => {
  assert.equal(nextCheck(0, 29000, false), 1000);
  assert.equal(nextCheck(0, 29000, true), 5000);
  assert.equal(60 * alarmGain(true), 12);
  assert.equal(60 * alarmGain(false), 60);
});
