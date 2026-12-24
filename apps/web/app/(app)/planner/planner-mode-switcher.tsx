"use client";

import { CalendarClock, CalendarRange } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useLocale } from "@/components/i18n/language-provider";
import { cn } from "@/lib/utils";

export function PlannerModeSwitcher({
  todayPanel,
  upcomingPanel,
  upcomingCount,
}: {
  todayPanel: ReactNode;
  upcomingPanel: ReactNode;
  upcomingCount: number;
}) {
  const isVi = useLocale() === "vi";
  const [mode, setMode] = useState<"today" | "upcoming">("today");

  return (
    <div className="mt-5">
      <div className="inline-flex items-center gap-1 rounded-2xl border border-line/90 bg-surface p-1 shadow-xs">
        <button
          type="button"
          onClick={() => setMode("today")}
          aria-pressed={mode === "today"}
          className={cn(
            "inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-[12.5px] font-semibold transition-all",
            mode === "today"
              ? "bg-ink text-canvas shadow-xs"
              : "text-muted hover:bg-surface-2 hover:text-ink",
          )}
        >
          <CalendarClock className="size-3.5" aria-hidden="true" />
          {isVi ? "Cổng Hôm Nay" : "Today's Gate"}
        </button>
        <button
          type="button"
          onClick={() => setMode("upcoming")}
          aria-pressed={mode === "upcoming"}
          className={cn(
            "inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-[12.5px] font-semibold transition-all",
            mode === "upcoming"
              ? "bg-accent text-accent-ink shadow-xs"
              : "text-muted hover:bg-surface-2 hover:text-ink",
          )}
        >
          <CalendarRange className="size-3.5" aria-hidden="true" />
          {isVi ? "Sắp tới · 14 ngày" : "Upcoming · 14d"}
          {upcomingCount > 0 ? (
            <span
              className={cn(
                "rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums",
                mode === "upcoming" ? "bg-white/20 text-white" : "bg-accent-soft text-accent",
              )}
            >
              {upcomingCount}
            </span>
          ) : null}
        </button>
      </div>

      <div key={mode} className="fg-animate-panel">
        {mode === "today" ? todayPanel : upcomingPanel}
      </div>
    </div>
  );
}
