import { z } from "zod";
const id = z.string().uuid();
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const note = z.object({
  id,
  text: z.string().trim().min(1).max(160),
  done: z.boolean(),
  source: z.string().optional(),
});
const item = z
  .object({
    id,
    date: z.string().date(),
    slot: z.number().int().min(0).max(2),
    task: id.optional(),
    draft: note.optional(),
    steps: z.array(note),
  })
  .refine((i) => Boolean(i.task) !== Boolean(i.draft));
export const schema = z
  .object({
    items: z.array(item),
    goals: z.record(z.string().date(), id).optional(),
    noon: time,
    evening: time,
    seen: z.array(z.string().max(32)),
  })
  .refine(
    (x) =>
      x.noon < x.evening &&
      new Set(x.items.map((i) => i.id)).size === x.items.length,
  );
export type Board = z.infer<typeof schema>;
export type Item = Board["items"][number];
export type Note = Item["steps"][number];
export const empty: Board = {
  items: [],
  noon: "12:00",
  evening: "18:00",
  seen: [],
};
export function clock(zone: string, b: Board, now = new Date()) {
  const date = now.toLocaleDateString("sv-SE", { timeZone: zone });
  const t = now.toLocaleTimeString("en-GB", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
  });
  return {
    date,
    minute: minutes(t),
    slot: t < b.noon ? 0 : t < b.evening ? 1 : 2,
  };
}
export function shift(date: string, n: number) {
  return new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
}
/** Label the selected calendar date relative to the account's current date. */
export function dayLabel(date: string, today: string) {
  if (date === today) return "Hôm nay";
  if (date === shift(today, 1)) return "Ngày mai";
  if (date === shift(today, -1)) return "Hôm qua";
  return date.split("-").reverse().join("/");
}
export function place(items: Item[], row: Item, before?: string) {
  if (before === row.id) return items;
  const rest = items.filter(
    (i) =>
      i.id !== row.id &&
      !(row.task && row.task === i.task && row.date === i.date),
  );
  const index = rest.findIndex((i) => i.id === before);
  rest.splice(index < 0 ? rest.length : index, 0, row);
  return rest;
}
export function carry(
  items: Item[],
  picked: Item[],
  date: string,
  slot: number,
) {
  const moved = picked
    .filter(
      (i) =>
        i.date === date ||
        !items.some((j) => j.date === date && j.task === i.task),
    )
    .map((i) => ({
      ...i,
      id: i.date === date ? i.id : crypto.randomUUID(),
      date,
      slot,
    }));
  return [...moved, ...items.filter((i) => !moved.some((m) => m.id === i.id))];
}

function minutes(value: string) {
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
}
export function hhmm(m: number) {
  return [Math.floor(m / 60), m % 60]
    .map((v) => String(v).padStart(2, "0"))
    .join(":");
}
export function skyAt(minute: number) {
  return {
    daylight: minute >= 360 && minute < 1080,
    position: minute / 1440,
    label: hhmm(minute),
  };
}
export type JourneyTask = {
  id: string;
  title: string;
  status: string;
  estimatedMinutes: number;
  requiredFocusMinutes: number;
  completedAt?: string | null;
};
export type JourneyPlan = {
  taskId: string;
  focusDone: number;
  requiredFocusMinutes: number;
  completedAt: string | null;
};
export function journey(
  board: Board,
  date: string,
  today: string,
  minute: number,
  tasks: JourneyTask[],
  plan: JourneyPlan[],
) {
  const bounds = [0, minutes(board.noon), minutes(board.evening), 1440];
  const lookup = new Map(tasks.map((t) => [t.id, t]));
  const progress = new Map(
    (date === today ? plan : []).map((t) => [t.taskId, t]),
  );
  const rows = board.items
    .filter((i) => i.date === date && i.task)
    .sort((a, b) => a.slot - b.slot)
    .flatMap((i) => {
      const t = lookup.get(i.task!);
      if (!t || t.status === "cancelled") return [];
      const p = progress.get(t.id);
      const done = !!p?.completedAt || t.status === "completed";
      const required = p?.requiredFocusMinutes ?? t.requiredFocusMinutes;
      const left = done
        ? 0
        : Math.max(0, (required || t.estimatedMinutes) - (p?.focusDone ?? 0));
      return [
        {
          ...i,
          title: t.title,
          done,
          left,
          completedAt: p?.completedAt ?? t.completedAt,
        },
      ];
    });
  const stages = [0, 1, 2].map((j) => {
    const entries = rows.filter((i) => i.slot === j);
    const load = entries.reduce((n, i) => n + i.left, 0);
    const start = Math.max(
      bounds[j]!,
      date === today ? minute : date < today ? 1440 : 0,
    );
    const capacity = Math.max(0, bounds[j + 1]! - start);
    const earned = entries.length > 0 && entries.every((i) => i.done);
    return {
      entries,
      load,
      capacity,
      over: Math.max(0, load - capacity),
      finish: load && load <= capacity ? hhmm(start + load) : null,
      earned,
    };
  });
  const count = rows.filter((i) => i.done).length;
  return {
    rows,
    stages,
    count,
    ratio: rows.length ? count / rows.length : 0,
    goal: rows.find((i) => i.task === board.goals?.[date]),
  };
}
export function nextStop(
  route: ReturnType<typeof journey>,
  slot: number,
  exclude?: string | null,
) {
  const choices = route.rows.filter((i) => !i.done && i.task !== exclude);
  return (
    choices.find((i) => i.slot === slot) ??
    choices.find((i) => i.slot > slot) ??
    choices[0]
  );
}
