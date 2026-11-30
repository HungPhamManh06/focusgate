"use client";

import { Sunset } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/i18n/language-provider";

export function DayEndCountdownPill({ endHour = 22 }: { endHour?: number }) {
  const isVi = useLocale() === "vi";
  const [label, setLabel] = useState<string>("");
  const [dayProgressPct, setDayProgressPct] = useState<number>(0);

  useEffect(() => {
    const compute = () => {
      const now = new Date();
      const start = new Date(now);
      start.setHours(6, 0, 0, 0);
      const target = new Date(now);
      target.setHours(endHour, 0, 0, 0);
      const totalSpan = Math.max(1, target.getTime() - start.getTime());
      const elapsed = Math.max(0, Math.min(totalSpan, now.getTime() - start.getTime()));
      setDayProgressPct(Math.round((elapsed / totalSpan) * 100));

      const diffMin = Math.floor((target.getTime() - now.getTime()) / 60_000);
      if (diffMin <= 0) {
        setLabel(isVi ? `Đã qua ${endHour}:00 · Giờ nghỉ ngơi` : `Past ${endHour}:00 · Wind-down time`);
      } else {
        const hrs = Math.floor(diffMin / 60);
        const mins = diffMin % 60;
        setLabel(
          isVi
            ? `Còn ${hrs}g ${mins}p trước ${endHour}:00`
            : `${hrs}h ${mins}m left before ${endHour}:00`,
        );
      }
    };
    compute();
    const id = window.setInterval(compute, 60_000);
    return () => window.clearInterval(id);
  }, [endHour, isVi]);

  if (!label) return null;

  return (
    <span
      title={isVi ? `Đã trôi qua ${dayProgressPct}% quỹ ngày (06:00 → ${endHour}:00)` : `${dayProgressPct}% of day elapsed (06:00 → ${endHour}:00)`}
      className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-[11.5px] font-medium text-ink-soft tabular-nums"
    >
      <Sunset className="size-3.5 text-accent" />
      <span>{label}</span>
      <span className="hidden h-1.5 w-12 overflow-hidden rounded-full bg-surface-2 sm:inline-block" aria-hidden>
        <span
          className="block h-full rounded-full bg-accent transition-[width] duration-500"
          style={{ width: `${dayProgressPct}%` }}
        />
      </span>
    </span>
  );
}
