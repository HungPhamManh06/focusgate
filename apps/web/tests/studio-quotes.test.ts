import assert from "node:assert/strict";
import test from "node:test";
import { studioQuote } from "../app/(app)/focus/studio-quotes.ts";

test("Studio rotates on five-minute focus boundaries and survives reopening", () => {
  const quote = (seconds: number) => studioQuote("session-1", seconds, true);
  assert.equal(quote(0), quote(299));
  assert.notEqual(quote(299), quote(300));
  assert.equal(quote(300), quote(599));
  assert.notEqual(quote(599), quote(600));
  assert.equal(quote(300), studioQuote("session-1", 300, true));
  assert.notEqual(quote(0), studioQuote("session-2", 0, true));
});

test("a pinned intention occupies only the first slot", () => {
  assert.equal(studioQuote("a", 299, true, "Học"), "Học");
  assert.equal(studioQuote("a", 300, true, "Học"), studioQuote("a", 300, true));
});

test("each language has 100 distinct messages before wrapping", () => {
  for (const vi of [true, false]) {
    const messages = Array.from({length: 100}, (_, i) => studioQuote("abc", i * 300, vi));
    assert.equal(new Set(messages).size, 100);
    assert.equal(studioQuote("abc", 30000, vi), messages[0]);
  }
});
