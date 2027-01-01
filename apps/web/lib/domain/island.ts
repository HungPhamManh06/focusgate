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
    tasks.find((t) => t.kind === "must_do") ??
    tasks[0]
  );
}
