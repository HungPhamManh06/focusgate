import test from "node:test";
import assert from "node:assert/strict";
import {
  lightPlan,
  needsPlanning,
  similarTitles,
  priorQuery,
  readDecision,
  workload,
} from "../lib/domain/companion-tools.ts";
import type { Task } from "../lib/data/types";

const tasks = ["Học IELTS theo Chat GPT", "Ôn Java", "Đọc sách", "Dọn nhà", "Đi bộ"].map((title, i) => ({
  title,
  id: crypto.randomUUID(),
  priority: i === 3 ? "high" : "low",
  kind: i === 2 ? "must_do" : "should_do",
})) as Task[];
const [ielts, java] = tasks;
const request =
  "Hôm nay tôi hơi mệt, hãy chuyển những việc không quan trọng sang ngày mai, giữ lại việc học IELTS và sắp xếp cho tôi một phiên tập trung nhẹ nhàng.";
test("Light day preserves mandatory, pinned, high priority and requested work", () => {
  assert.ok(needsPlanning(request));
  const plan = lightPlan(request, tasks, tasks[4]!.id, 1)!;
  assert.deepEqual(
    plan.moves.map((m) => m.id),
    [java!.id],
  );
  assert.deepEqual(plan.focus, { id: ielts!.id, minutes: 10 });
  assert.equal(lightPlan("Đừng " + request, tasks, undefined, 1), undefined);
});
test("Untrusted tool output cannot supply unknown IDs, extra tools, duplicates or conflicting actions", () => {
  const ids = new Set(tasks.map((t) => t.id));
  const move = { id: java!.id, day: "tomorrow", slot: 2 };
  const read = (plan: unknown) => readDecision(JSON.stringify({ reply: "ok", plan }), ids);
  assert.equal(read({ moves: [move] })?.plan?.moves.length, 1);
  for (const plan of [
    { moves: [move, move] },
    { moves: [{ ...move, id: crypto.randomUUID() }] },
    { moves: [move], focus: { id: java!.id, minutes: 5 } },
    { open: "settings" },
    { unlock: 10 },
    { focus: { id: java!.id, minutes: 999 } },
    { moves: [{ ...move, slot: 4 }] },
  ])
    assert.equal(read(plan), null);
  assert.equal(readDecision("invalid", ids), null);
});
test("References span turns and ignore assistant instructions", () => {
  assert.equal(
    priorQuery([
      { role: "user", text: "Chuyển IELTS và Java sang mai" },
      { role: "assistant", text: "Chuyển Yoga sang mai" },
      { role: "user", text: "Còn mấy việc?" },
    ]),
    "IELTS và Java",
  );
  assert.equal(priorQuery([]), undefined);
});
test("Proactive suggestions respect actual workload", () => {
  const item = { requiredFocusMinutes: 30, focusDone: 0, status: "todo" };
  assert.match(workload([item], 900, true)!, /5 phút/);
  assert.match(workload(Array(8).fill(item), 600, true)!, /ba việc/);
  assert.equal(workload([{ ...item, status: "completed" }], 900, true), undefined);
});

test("Typos yield suggestions only", () => {
  assert.deepEqual(similarTitles(tasks, "ôn jvaa"), ["Ôn Java"]);
  assert.deepEqual(similarTitles(tasks, "đi mua vé tàu"), []);
  assert.deepEqual(similarTitles(tasks, "học ielts theo chat gtp"), [tasks[0]!.title]);
});
