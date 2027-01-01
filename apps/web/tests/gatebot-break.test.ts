import { test } from "node:test";
import assert from "node:assert/strict";
import { breakIdea } from "../lib/domain/gatebot-break.ts";
test("activities fit the remaining rest and never exceed five minutes", () => {
  for (const sitting of [true, false])
    for (const sec of [0, 10, 19, 20, 30, 59, 60, 90, 120, 300, 900]) {
      for (let n = 0; n < 10; n++) {
        const idea = breakIdea(sec, n, sitting, true);
        if (sec < (sitting ? 20 : 30)) assert.equal(idea, null);
        else assert.ok(idea && idea.seconds <= Math.min(300, sec));
      }
    }
});
test("seated alternatives and rotation", () => {
  assert.notEqual(
    breakIdea(300, 0, false, true)?.text,
    breakIdea(300, 1, false, true)?.text,
  );
  for (let i = 0; i < 4; i++)
    assert.doesNotMatch(breakIdea(300, i, true, false)!.text, /walk|stand/i);
});
