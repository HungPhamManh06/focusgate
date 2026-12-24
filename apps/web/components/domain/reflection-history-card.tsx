"use client";

import { Brain, Flame, Frown, ThumbsUp } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/i18n/language-provider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Entry = {
  date: string;
  quality: "deep" | "steady" | "distracted";
  minutes: number;
};

export function ReflectionHistoryCard() {
  const isVi = useLocale() === "vi";
  const [entries, setEntries] = useState<Entry[]>([]);

  useEffect(() => {
    try {
      const collected: Entry[] = [];
      for (let i = 0; i < 7; i += 1) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const iso = d.toISOString().slice(0, 10);
        const raw = window.localStorage.getItem(`focusgate:debrief-log:${iso}`);
        if (!raw) continue;
        const list = JSON.parse(raw) as Array<{ quality: Entry["quality"]; minutes: number }>;
        for (const item of list) {
          collected.push({ date: iso, quality: item.quality, minutes: item.minutes });
        }
      }
      setEntries(collected.slice(0, 12));
    } catch {
      // ignore
    }
  }, []);

  if (entries.length === 0) return null;

  const deepCount = entries.filter((e) => e.quality === "deep").length;
  const steadyCount = entries.filter((e) => e.quality === "steady").length;
  const distractedCount = entries.filter((e) => e.quality === "distracted").length;
  const deepPct = Math.round((deepCount / entries.length) * 100);
  const steadyPct = Math.round((steadyCount / entries.length) * 100);
  const distractedPct = Math.max(0, 100 - deepPct - steadyPct);

  return (
    <Card className="mt-4">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2 text-[14px]">
          <Brain className="size-4 text-accent" />
          {isVi ? "Nhật ký Độ sâu Tập trung (7 ngày)" : "Focus Depth Reflections (7d)"}
        </CardTitle>
        <span className="rounded-full border border-success/30 bg-success-soft px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-success">
          {isVi ? `${deepPct}% sâu` : `${deepPct}% deep`}
        </span>
      </CardHeader>
      <CardContent className="space-y-3 pt-2">
        <div className="flex h-2 w-full overflow-hidden rounded-full bg-surface-2">
          {deepPct > 0 ? <div className="h-full bg-success transition-all duration-500" style={{ width: `${deepPct}%` }} /> : null}
          {steadyPct > 0 ? <div className="h-full bg-accent/70 transition-all duration-500" style={{ width: `${steadyPct}%` }} /> : null}
          {distractedPct > 0 ? <div className="h-full bg-warning/80 transition-all duration-500" style={{ width: `${distractedPct}%` }} /> : null}
        </div>
        <div className="flex flex-wrap gap-2 text-[12px] tabular-nums">
          <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-3 py-1 font-semibold text-success">
            <Flame className="size-3.5" aria-hidden="true" />
            {isVi ? `Sâu: ${deepCount}` : `Deep: ${deepCount}`}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-3 py-1 font-semibold text-ink-soft">
            <ThumbsUp className="size-3.5" aria-hidden="true" />
            {isVi ? `Ổn định: ${steadyCount}` : `Steady: ${steadyCount}`}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-3 py-1 font-semibold text-warning">
            <Frown className="size-3.5" aria-hidden="true" />
            {isVi ? `Xao nhãng: ${distractedCount}` : `Distracted: ${distractedCount}`}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {entries.map((e, idx) => (
            <span
              key={`${e.date}-${idx}`}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-2/60 px-2.5 py-1 text-[11px] text-ink-soft"
            >
              {e.quality === "deep" ? (
                <Flame className="size-3" aria-hidden="true" />
              ) : e.quality === "steady" ? (
                <ThumbsUp className="size-3" aria-hidden="true" />
              ) : (
                <Frown className="size-3" aria-hidden="true" />
              )}
              {e.minutes}m ·{" "}
              <span className="text-muted">{e.date.slice(5)}</span>
            </span>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
