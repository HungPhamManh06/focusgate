"use client";

import { CalendarDays, CheckCircle2, Timer, TrendingDown } from "lucide-react";
import { useState } from "react";
import { formatMinutes } from "@/lib/data/format";
import { cn } from "@/lib/utils";

type DayEntry = {
  date: string;
  label: string;
  focusMinutes: number;
  tasksCompleted: number;
  entertainmentMinutes: number;
};

export function WeeklyPeekStrip({
  days,
  locale = "en",
}: {
  days: DayEntry[];
  locale?: "en" | "vi";
}) {
  const isVi = locale === "vi";
  const last7 = days.slice(-7);
  const [selectedIdx, setSelectedIdx] = useState<number>(Math.max(0, last7.length - 1));

  if (last7.length === 0) return null;
  const active = last7[selectedIdx] ?? last7[last7.length - 1]!;
  const maxFocus = Math.max(30, ...last7.map((d) => d.focusMinutes));
  const bestDayFocus = Math.max(...last7.map((d) => d.focusMinutes));
  const totalWeekFocus = last7.reduce((sum, d) => sum + d.focusMinutes, 0);
  const totalWeekTasks = last7.reduce((sum, d) => sum + d.tasksCompleted, 0);

  return (
    <div className="mt-3 rounded-2xl border border-line bg-surface/90 px-4 py-3 backdrop-blur-md">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 text-[11.5px] font-semibold text-ink">
            <CalendarDays className="size-3.5 text-accent" />
            {isVi ? "Xem nhanh 7 ngày gần nhất" : "7-Day Quick Peek"}
          </span>
          <span className="rounded-full border border-line/80 bg-surface-2/70 px-2 py-0.5 text-[10.5px] font-medium tabular-nums text-muted">
            {isVi
              ? `Tổng: ${formatMinutes(totalWeekFocus)} · ${totalWeekTasks} việc`
              : `Total: ${formatMinutes(totalWeekFocus)} · ${totalWeekTasks} tasks`}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {last7.map((day, idx) => {
            const isSelected = idx === selectedIdx;
            const isBest = bestDayFocus > 0 && day.focusMinutes === bestDayFocus;
            const barH = Math.max(4, Math.round((day.focusMinutes / maxFocus) * 18));
            const shortDay = day.label.split(" ")[0] ?? day.date.slice(8);
            return (
              <button
                key={day.date}
                type="button"
                onClick={() => setSelectedIdx(idx)}
                title={
                  isBest
                    ? isVi
                      ? `${day.label} · Ngày tập trung cao nhất tuần`
                      : `${day.label} · Top focus day of the week`
                    : day.label
                }
                className={cn(
                  "relative flex flex-col items-center gap-1 rounded-xl border px-2 py-1 text-[10px] transition-all active:scale-95",
                  isSelected
                    ? "border-accent bg-accent-soft text-accent"
                    : "border-transparent bg-surface-2/60 text-muted hover:border-line hover:text-ink",
                )}
              >
                {isBest ? (
                  <span
                    aria-hidden
                    className="absolute -right-0.5 -top-1 text-[8px] leading-none text-amber-400"
                  >
                    ★
                  </span>
                ) : null}
                <span className="flex h-5 items-end">
                  <span
                    className={cn(
                      "w-2 rounded-full transition-all",
                      day.focusMinutes > 0
                        ? isSelected
                          ? "bg-accent"
                          : "bg-accent/50"
                        : "bg-line",
                    )}
                    style={{ height: `${barH}px` }}
                  />
                </span>
                <span className="font-medium leading-none">{shortDay}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line/60 pt-2 text-[11.5px] tabular-nums text-muted">
        <span className="font-semibold text-ink">{active.label}</span>
        <span className="inline-flex items-center gap-1">
          <Timer className="size-3 text-accent" />
          {formatMinutes(active.focusMinutes)} {isVi ? "tập trung" : "focus"}
        </span>
        <span className="inline-flex items-center gap-1">
          <CheckCircle2 className="size-3 text-success" />
          {active.tasksCompleted} {isVi ? "việc xong" : "tasks"}
        </span>
        <span className="inline-flex items-center gap-1">
          <TrendingDown className="size-3 text-warning" />
          {formatMinutes(active.entertainmentMinutes)} {isVi ? "giải trí" : "leisure"}
        </span>
      </div>
    </div>
  );
}
