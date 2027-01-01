import { test } from "node:test";
import assert from "node:assert/strict";
import { isDrag, placeBot } from "../lib/domain/gatebot-position.ts";
import { anotherIdea, breakIdea } from "../lib/domain/gatebot-break.ts";
import { suggest, type Suggestion } from "../lib/domain/island.ts";

test("small taps and deliberate drags differ", () => {
  assert.equal(isDrag(3, 4), false);
  assert.equal(isDrag(-6, 0), false);
  assert.equal(isDrag(5, -5), true);
});

test("320px screen: avoid timer and footer, dock if no space remains", () => {
  const area = { left: 12, right: 308, top: 12, bottom: 456 };
  const timer = { left: 36, right: 284, top: 100, bottom: 350 };
  const footer = { left: 0, right: 320, top: 410, bottom: 480 };
  const target = placeBot({ x: 550, y: 820 }, area, 44, 44, [timer, footer]);
  assert.deepEqual(target, { x: 264, y: 362 });
  assert.equal(placeBot({ x: 64, y: 50 }, area, 44, 44, [area]), null);
  assert.deepEqual(placeBot({ x: 120, y: 138 }, area, 44, 44, [timer]), { x: 120, y: 52 });
});

test("changes after 45, 20 and 5 seconds left never repeat or overrun", () => {
  for (const vi of [true, false]) {
    const original = breakIdea(300, 0, false, vi);
    const next = anotherIdea(45, false, original, vi);
    assert.equal(next, 0);
    const standing = breakIdea(45, next!, false, vi);
    assert.equal(standing?.seconds, 30);
    assert.equal(anotherIdea(45, false, standing, vi), null);
    assert.equal(anotherIdea(20, false, standing, vi), null);
    assert.equal(anotherIdea(20, true, standing, vi), 0);
    assert.equal(breakIdea(20, 0, true, vi)?.seconds, 20);
    assert.equal(anotherIdea(5, true, standing, vi), null);
    assert.equal(anotherIdea(5, false, standing, vi), null);
  }
});

test("choose smallest remaining mandatory block unless a pin is still open", () => {
  const long: Suggestion = { id:"1", taskId:"a", title:"A", requiredFocusMinutes:45, focusDone:1, kind:"must_do" };
  const short = { ...long, id:"2", taskId:"b", focusDone:42 };
  const other: Suggestion = { ...long, id:"3", taskId:"c", kind:"should_do", focusDone:44 };
  assert.equal(suggest([long, short, other], "missing"), short);
  assert.equal(suggest([long, short, other], "c"), other);
  assert.equal(suggest([long, short], null, "a"), short);
  assert.equal(suggest([other], "b", "b"), other);
});
import { newRest, secondsRemaining, toggleRest } from "../lib/domain/rest.ts";

test("rest uses the server deadline and catches up after a sleeping tab", () => {
  const rest = newRest(5, 21000, 301000);
  assert.equal(secondsRemaining(rest, 21000), 280);
  assert.equal(secondsRemaining(rest, 300999), 1);
  assert.equal(secondsRemaining(rest, 650000), 0);
  assert.equal(toggleRest(rest, 650000), rest);
});
test("pause and resume preserve fractions of a second", () => {
  const rest = newRest(5, 0);
  const paused = toggleRest(rest, 20125);
  assert.equal(secondsRemaining(paused, 400000), 280);
  assert.equal(paused.pausedMs, 279875);
  const resumed = toggleRest(paused, 500000);
  assert.equal(resumed.endsAt, 779875);
  assert.equal(secondsRemaining(resumed, 779875), 0);
  assert.equal(rest.duration, 300);
});
