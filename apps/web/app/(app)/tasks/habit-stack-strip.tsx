"use client";

import { CheckCircle2, Circle, Repeat } from "lucide-react";
import { useState, useTransition } from "react";
import { completeTaskAction, reopenTaskAction } from "@/lib/actions/tasks";
import type { Task } from "@/lib/data/types";
import { useLocale } from "@/components/i18n/language-provider";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

/**
 * FocusGate 26.0: Habit Stacking Ritual Strip.
 * Groups all daily habit tasks into a single sequential ritual checklist at the top of /tasks.
 */
export function HabitStackStrip({ habits }: { habits: Task[] }) {
  const isVi = useLocale() === "vi";
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [optimisticMap, setOptimisticMap] = useState<Record<string, boolean>>({});

  if (habits.length === 0) return null;

  const isDone = (t: Task) => optimisticMap[t.id] ?? t.status === "completed";
  const doneCount = habits.filter(isDone).length;
  const pct = Math.round((doneCount / habits.length) * 100);

  function toggleHabit(task: Task) {
    const nextDone = !isDone(task);
    setOptimisticMap((prev) => ({ ...prev, [task.id]: nextDone }));
    startTransition(async () => {
      const res = nextDone
        ? await completeTaskAction(task.id, isVi ? "vi" : "en")
        : await reopenTaskAction(task.id);
      if (res.error) {
        setOptimisticMap((prev) => ({ ...prev, [task.id]: !nextDone }));
        toast.push("error", res.error);
      } else if (nextDone) {
        const finalHabit = doneCount + 1 === habits.length;
        const celebration = isVi
          ? "🎉 Hoàn thành trọn chuỗi thói quen hôm nay!"
          : "🎉 Completed today's entire habit stack!";
        // The completion message carries the LIFE RANK outcome (or says it was
        // outside today's plan), so a habit never looks like it paid XP when it
        // did not.
        toast.push(
          "success",
          finalHabit && res.success ? `${celebration} ${res.success}` : (res.success ?? celebration),
        );
      }
    });
  }

  return (
    <div className="rounded-2xl border border-line bg-surface px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Repeat className="size-3.5 text-accent" />
          <span className="text-[12px] font-semibold text-ink">
            {isVi ? "Chuỗi thói quen hôm nay (Habit Stack)" : "Today's Habit Stack"}
          </span>
          <span className="rounded-full bg-surface-2 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-muted tabular-nums">
            {doneCount}/{habits.length}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-surface-2">
            <div
              className={cn(
                "h-full rounded-full transition-all duration-300",
                pct >= 100 ? "bg-success" : "bg-accent",
              )}
              style={{ width: `${pct}%` }}
            />
          </div>
          <span className="font-mono text-[11px] font-semibold text-ink tabular-nums">{pct}%</span>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {habits.map((habit, index) => {
          const completed = isDone(habit);
          return (
            <div key={habit.id} className="inline-flex items-center gap-1.5">
              <button
                type="button"
                disabled={pending}
                onClick={() => toggleHabit(habit)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-all",
                  completed
                    ? "border-success/35 bg-success-soft/60 text-success line-through"
                    : "border-line bg-surface-2/60 text-ink hover:border-accent/40 hover:bg-accent-soft/30",
                )}
              >
                {completed ? (
                  <CheckCircle2 className="size-3.5 shrink-0" />
                ) : (
                  <Circle className="size-3.5 shrink-0 text-muted" />
                )}
                <span className="max-w-[180px] truncate">{habit.title}</span>
              </button>
              {index < habits.length - 1 ? (
                <span className="text-[10px] text-muted/60" aria-hidden>
                  →
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
