import test from "node:test";
import assert from "node:assert/strict";
import {
  skyAt,
  journey,
  nextStop,
  clock,
  shift,
  dayLabel,
  place,
  carry,
  empty,
  schema,
} from "../lib/domain/roadmap.ts";
test("selected day labels follow the account date across midnight and year boundaries", () => {
  const now = new Date("2027-01-02T07:09:00Z");
  const today = clock("Asia/Ho_Chi_Minh", empty, now).date;
  assert.equal(today, "2027-01-02");
  assert.equal(dayLabel(today, today), "Hôm nay");
  assert.equal(dayLabel(shift(today, 1), today), "Ngày mai");
  assert.equal(dayLabel(shift(today, -1), today), "Hôm qua");
  assert.equal(dayLabel("2027-01-04", today), "04/01/2027");
  assert.equal(dayLabel("2027-01-03", clock("Asia/Ho_Chi_Minh", empty, new Date("2027-01-02T17:00:00Z")).date), "Hôm nay");
  assert.equal(dayLabel("2027-01-01", "2026-12-31"), "Ngày mai");
});
test("Roadmap hours respect the account date and custom switches", () => {
  const b = { ...empty, noon: "13:30" };
  for (const [iso, slot] of [
    ["05:00", 0],
    ["06:30", 1],
    ["11:00", 2],
  ] as const) {
    assert.equal(
      clock("Asia/Ho_Chi_Minh", b, new Date("2026-12-31T" + iso + ":00Z")).slot,
      slot,
    );
  }
  assert.equal(shift("2027-01-01", -1), "2026-12-31");
  assert.ok(!schema.safeParse({ ...b, noon: "20:00" }).success);
});
test("moving one task preserves its steps and order, carrying keeps yesterday", () => {
  const a = {
    id: crypto.randomUUID(),
    task: crypto.randomUUID(),
    date: "2027-01-01",
    steps: [{ id: crypto.randomUUID(), text: "IELTS", done: true }],
    slot: 0,
  };
  const b = {
    ...a,
    id: crypto.randomUUID(),
    task: crypto.randomUUID(),
    slot: 1,
  };
  const moved = place([a, b], { ...a, slot: 1 }, b.id);
  assert.deepEqual(moved, [{ ...a, slot: 1 }, b]);
  const next = carry(moved, [b], "2027-01-02", 0);
  assert.equal(next.length, 3);
  assert.deepEqual(carry(next, [b], "2027-01-02", 0), next);
  assert.ok(schema.safeParse({ ...empty, items: next }).success);
});

test("solar clock switches at 06 and 18 and uses account minutes", () => {
  assert.equal(skyAt(359).daylight, false);
  assert.equal(skyAt(360).daylight, true);
  assert.equal(skyAt(1080).daylight, false);
  assert.equal(skyAt(720).position, 0.5);
  assert.equal(
    skyAt(
      clock("Asia/Ho_Chi_Minh", empty, new Date("2027-01-01T17:01Z")).minute,
    ).label,
    "00:01",
  );
});
test("goals, badges, workload, and navigation ignore drafts", () => {
  const date = "2027-01-01";
  const tasks = ["completed", "todo", "todo"].map((status) => ({
    id: crypto.randomUUID(),
    title: "Read",
    status,
    estimatedMinutes: 40,
    requiredFocusMinutes: 40,
  }));
  const items = tasks.map((t, slot) => ({
    id: crypto.randomUUID(),
    date,
    task: t.id,
    slot,
    steps: [],
  }));
  const board = schema.parse({
    ...empty,
    items: [
      ...items,
      {
        id: crypto.randomUUID(),
        date,
        slot: 0,
        draft: { id: crypto.randomUUID(), text: "note", done: false },
        steps: [],
      },
    ],
    goals: { [date]: tasks[1]!.id },
  });
  const r = journey(board, date, date, 1070, tasks, [
    {
      taskId: tasks[1]!.id,
      focusDone: 20,
      requiredFocusMinutes: 40,
      completedAt: null,
    },
  ]);
  assert.equal(r.goal?.task, tasks[1]!.id);
  assert.equal(r.ratio, 1 / 3);
  assert.ok(r.stages[0]!.earned);
  assert.equal(r.stages[1]!.over, 10);
  assert.equal(r.stages[2]!.finish, "18:40");
  assert.equal(nextStop(r, 1, tasks[1]!.id)?.task, tasks[2]!.id);
});
