"use client";

import { Music, Pause, Play } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { KALIMBA_NOTES, playKalimbaNote } from "@/lib/domain/relax-audio";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const TINE_HEIGHTS = [170, 188, 204, 218, 218, 204, 188, 170] as const;

export function KalimbaPanel({ isVi }: { isVi: boolean }) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const [autoPlay, setAutoPlay] = useState(false);

  const pluck = useCallback((idx: number) => {
    playKalimbaNote(idx);
    setActiveIdx(idx);
    window.setTimeout(() => {
      setActiveIdx((curr) => (curr === idx ? null : curr));
    }, 220);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea") return;
      const upper = e.key.toUpperCase();
      const idx = KALIMBA_NOTES.findIndex((n) => n.key === upper);
      if (idx >= 0) {
        pluck(idx);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pluck]);

  useEffect(() => {
    if (!autoPlay) return;
    const sequence = [0, 2, 4, 5, 4, 2, 3, 1, 0, 4, 7, 5];
    let step = 0;
    const id = window.setInterval(() => {
      const note = sequence[step % sequence.length]!;
      pluck(note);
      step += 1;
    }, 620);
    return () => window.clearInterval(id);
  }, [autoPlay, pluck]);

  return (
    <Card>
      <CardHeader className="flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Music className="size-4 text-accent" aria-hidden />
            {isVi ? "Đàn Kalimba Ngũ Cung (A – K)" : "Pentatonic Kalimba (Keys A – K)"}
          </CardTitle>
          <p className="mt-0.5 text-[12px] text-muted">
            {isVi
              ? "Chạm phím hoặc gõ bất kỳ phím A S D F G H J K — mọi nốt đều hài hòa êm tai."
              : "Tap tines or press A S D F G H J K — every combination sounds calm and melodic."}
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant={autoPlay ? "primary" : "outline"}
          onClick={() => setAutoPlay((v) => !v)}
        >
          {autoPlay ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
          {autoPlay
            ? isVi
              ? "Dừng giai điệu"
              : "Stop lullaby"
            : isVi
              ? "Giai điệu tự động"
              : "Auto lullaby"}
        </Button>
      </CardHeader>

      <CardContent className="pt-4">
        <div className="mx-auto max-w-2xl rounded-3xl border border-amber-600/30 bg-gradient-to-b from-amber-900/20 via-surface-2/65 to-amber-950/30 p-5 shadow-inner">
          <div className="mb-3 h-2 w-full rounded-full bg-amber-600/35" />
          <div className="grid grid-cols-8 items-start gap-1.5 sm:gap-2.5">
            {KALIMBA_NOTES.map((note, idx) => {
              const lit = activeIdx === idx;
              return (
                <button
                  key={note.key}
                  type="button"
                  onClick={() => pluck(idx)}
                  style={{ height: `${TINE_HEIGHTS[idx]}px` }}
                  className={cn(
                    "group flex flex-col items-center justify-end rounded-b-2xl border pb-3 transition-all duration-150 select-none",
                    lit
                      ? "translate-y-1 border-accent bg-gradient-to-b from-accent/35 to-accent/70 text-white shadow-[0_0_20px_-2px_var(--accent)]"
                      : "border-line/80 bg-gradient-to-b from-surface to-surface-2/85 text-ink hover:border-accent/50",
                  )}
                >
                  <span className="font-mono text-[11px] font-bold">{note.label}</span>
                  <span
                    className={cn(
                      "mt-1 rounded-md px-1.5 py-0.5 font-mono text-[10px]",
                      lit ? "bg-white/20 text-white" : "bg-surface-2 text-muted",
                    )}
                  >
                    {note.key}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
