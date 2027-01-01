import type { PlanTask } from "../data/types";
export type Suggestion = Pick<
  PlanTask,
  "id" | "taskId" | "title" | "focusDone" | "requiredFocusMinutes" | "kind"
>;
export function minutesLeft(t: Suggestion) {
  return Math.max(0, t.requiredFocusMinutes - t.focusDone);
}
export function suggest(
  tasks: Suggestion[],
  pin: string | null,
  last?: string | null,
) {
  return (
    tasks.find((t) => t.taskId === last && !minutesLeft(t)) ??
    tasks.find((t) => t.taskId === pin) ??
    // Within a priority, offer the shortest remaining block first.
    // Leave ready-to-confirm tasks available when there is no work left.
    tasks.filter(t => minutesLeft(t) > 0).sort((a, b) =>
      Number(b.kind === "must_do") - Number(a.kind === "must_do") ||
      minutesLeft(a) - minutesLeft(b)
    )[0] ??
    tasks[0]
  );
}
