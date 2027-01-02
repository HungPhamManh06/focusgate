import test from "node:test";
import assert from "node:assert/strict";
import { routeCurve } from "../lib/domain/route-curve.ts";

test("route bends are rounded and preserve task endpoints", () => {
  const path = routeCurve([{ x: 100, y: 20 }, { x: 6, y: 20 }, { x: 6, y: 120 }, { x: 100, y: 120 }]);
  assert.ok(path.startsWith("M 100 20"));
  assert.ok(path.endsWith("L 100 120"));
  assert.equal((path.match(/ Q /g) ?? []).length, 2);
});

test("short and duplicate segments remain valid", () => {
  assert.equal(routeCurve([]), "");
  assert.equal(routeCurve([{ x: 1, y: 2 }, { x: 1, y: 2 }, { x: 2, y: 3 }]), "M 1 2 L 2 3");
  assert.doesNotMatch(routeCurve([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }]), /NaN|Infinity/);
});
