import type { Task } from "@/lib/data/types";
import type { AgentPlanSnapshot } from "@/lib/data/agent-plan";
import type { Board } from "@/lib/domain/roadmap";
import { normalizeVietnameseMatch } from "./ai-assistant.ts";

export interface TaskContext {
  today: string;
  slot: number;
  board: Board;
  snapshot: AgentPlanSnapshot;
  activeId?: string | null;
  selectedId?: string;
}

export function rankTasks(tasks: Task[], context: TaskContext) {
  const { today, slot, board, snapshot, activeId, selectedId } = context;
  const plan = new Map(snapshot.plan?.tasks.map((item) => [item.taskId, item]));
  const slots = new Map(
    board.items.filter((item) => item.date === today).map((item) => [item.task, item.slot]),
  );
  const order = new Map(
    board.items.filter((i) => i.date === today && i.slot === slot).map((i, index) => [i.task, index]),
  );
  const priority = { urgent: 0, high: 1, medium: 2, low: 3 };
  const score = (task: Task) => {
    if (task.id === activeId) return 0;
    if (task.id === selectedId) return 1;
    if (task.id === snapshot.priority?.taskId) return 2;
    if (slots.get(task.id) === slot) return 3;
    if ((plan.get(task.id)?.kind ?? task.kind) === "must_do") return 4;
    if (slots.has(task.id) || plan.has(task.id)) return 5;
    return 6;
  };
  return tasks
    .filter(
      (t) =>
        (t.status === "todo" || t.status === "in_progress") &&
        (score(t) <= 2 ||
          plan.has(t.id) ||
          slots.has(t.id) ||
          !t.dueDate ||
          t.dueDate.slice(0, 10) <= today),
    )
    .sort(
      (a, b) =>
        score(a) - score(b) ||
        (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity) ||
        (a.dueDate ?? "z").localeCompare(b.dueDate ?? "z") ||
        priority[a.priority] - priority[b.priority] ||
        a.estimatedMinutes - b.estimatedMinutes ||
        a.id.localeCompare(b.id),
    );
}

export function isContextReference(query: string) {
  return /^(?:|nay|do|hien tai|viec nay|viec do|viec dang lam|nhiem vu nay|nhiem vu do|cong viec nay|task nay|it|this|this one|that one|this task|that task|current task|the current task|selected task)$/.test(
    normalizeVietnameseMatch(query),
  );
}

/** Never select the first fuzzy hit. Ambiguous matches require another user choice. */
export function matchTasks(tasks: Task[], query: string) {
  const input = normalizeVietnameseMatch(query);
  if (!input) return [];
  const exact = tasks.filter((t) => normalizeVietnameseMatch(t.title) === input);
  if (exact.length) return exact;
  const name = input.replace(/^(?:nhiem vu|cong viec|viec|task) /, "");
  const names = tasks.filter((t) => normalizeVietnameseMatch(t.title) === name);
  if (names.length) return names;
  const compact=tasks.filter(t=>normalizeVietnameseMatch(t.title).replaceAll(" ","")===name.replaceAll(" ",""));
  if (compact.length) return compact;
  return tasks.filter((t) => (" " + normalizeVietnameseMatch(t.title) + " ").includes(" " + name + " "));
}

export function resolveTaskList(tasks: Task[], query: string) {
  const whole = matchTasks(tasks, query);
  // Preserve titles containing a conjunction, even when individual words also match.
  const parts = whole.length ? [query] : query.split(/\s*(?:[,;&]|\s+(?:và|va|and)\s+)\s*/i);
  const found = new Map<string, Task>();
  const unresolved: string[] = [];
  for (const part of parts) {
    const candidates = matchTasks(tasks, part);
    if (candidates.length === 1) {
      const item = candidates[0]!;
      found.set(item.id, item);
    } else {
      const choices = candidates.slice(0, 4).map(item => item.title).join(" / ");
      unresolved.push(choices ? part + " (" + choices + ")" : part || "?");
    }
  }
  return { found: [...found.values()], unresolved };
}

/** A conflicting or ambiguous preference should not silently steer scheduling. */
export function preferredPeriod(memories: string[], learned: number | null) {
  const periods = new Set<number>();
  for (const memory of memories) {
    const text = normalizeVietnameseMatch(memory);
    if (
      /\b(khong|never|avoid|not|dung|tranh)\b/.test(text) ||
      !/\b(thich|uu tien|tot nhat|hieu qua|prefer|best)\b/.test(text)
    )
      continue;
    if (/\b(sang|morning)\b/.test(text)) periods.add(0);
    if (/\b(chieu|afternoon)\b/.test(text)) periods.add(1);
    if (/\b(buoi toi|ban dem|evening|night)\b/.test(text)) periods.add(2);
  }
  if (periods.size > 1) return null;
  return periods.values().next().value ?? learned;
}

export function allocateDay(
  tasks: Task[],
  board: Board,
  minute: number,
  light: boolean,
  existing: Array<{ slot: number; minutes: number }> = [],
  preferred: number | null = null,
) {
  const boundaries = [board.noon, board.evening, "24:00"].map(
    (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3)),
  );
  const available = boundaries.map((end, i) => Math.max(0, end - Math.max(minute, boundaries[i - 1] ?? 0)));
  const load = [0, 0, 0];
  for (const item of existing) load[item.slot] = (load[item.slot] ?? 0) + item.minutes;
  return tasks.slice(0, light ? 3 : 9).flatMap((task, index) => {
    const duration = Math.max(task.estimatedMinutes, task.requiredFocusMinutes, 1);
    const slot = available
      .map((room, slot) => ({ room, slot }))
      .filter(({ room, slot }) => room - load[slot]! >= duration)
      .sort((a, b) => {
        if (index === 0 && preferred !== null && a.slot !== b.slot) {
          if (a.slot === preferred) return -1;
          if (b.slot === preferred) return 1;
        }
        return load[a.slot]! / a.room - load[b.slot]! / b.room;
      })[0]?.slot;
    if (slot === undefined) return [];
    load[slot] = load[slot]! + duration + 5;
    return [{ task, slot, duration }];
  });
}
