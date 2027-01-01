import { test } from "node:test";
import assert from "node:assert/strict";
import { minutesLeft, suggest, type Suggestion } from "../lib/domain/island.ts";
import { focusSessionSignature } from "../lib/domain/focus-sync-policy.ts";

const pinned: Suggestion = {
  id: "1",
  taskId: "a",
  title: "Study",
  requiredFocusMinutes: 45,
  focusDone: 42,
  kind: "should_do",
};
const must: Suggestion = { ...pinned, kind: "must_do", id: "2", taskId: "b" };
test("pin wins over first required task and remaining minutes are preserved", () => {
  assert.equal(suggest([must, pinned], "a"), pinned);
  assert.equal(minutesLeft(pinned), 3);
  assert.equal(suggest([pinned, must], null), must);
  assert.equal(suggest([], null), undefined);
});
test("eligible task just focused takes priority for confirmation", () => {
  const done = { ...must, focusDone: 48 };
  assert.equal(minutesLeft(done), 0);
  assert.equal(suggest([pinned, done], "a", "b"), done);
  assert.equal(suggest([pinned, must], "a", "b"), pinned);
});
test("changing task identity invalidates an otherwise identical focus snapshot", () => {
  const session = {
    id: "x",
    status: "running",
    startedAt: "2026-01-01",
    plannedMinutes: 45,
  };
  assert.notEqual(
    focusSessionSignature({ ...session, taskId: "a" }),
    focusSessionSignature({ ...session, taskId: "b" }),
  );
});
