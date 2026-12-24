"use client";

import { Music, Pause, Play } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { KALIMBA_NOTES, playKalimbaNote } from "@/lib/domain/relax-audio";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const TINE_HEIGHTS = [174, 192, 210, 224, 224, 210, 192, 174] as const;
const NOTE_COLORS = [
  "#86efac",
  "#5eead4",
  "#7dd3fc",
  "#a5b4fc",
  "#d8b4fe",
  "#f9a8d4",
  "#fde68a",
  "#fca5a5",
] as const;

const MELODIES = [
  { id: "rain", labelVi: "Mưa Rừng", labelEn: "Forest Rain", notes: [0, 2, 4, 5, 4, 2, 3, 1, 0, 4, 7, 5], tempoMs: 620 },
  { id: "ocean", labelVi: "Sóng Biển", labelEn: "Ocean Drift", notes: [0, 3, 5, 7, 5, 3, 2, 4, 6, 4, 2, 0], tempoMs: 720 },
  { id: "stars", labelVi: "Đêm Sao", labelEn: "Starlight", notes: [7, 5, 4, 2, 4, 5, 7, 6, 4, 3, 1, 0], tempoMs: 560 },
] as const;

export function KalimbaPanel({ isVi }: { isVi: boolean }) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const [soundWaves, setSoundWaves] = useState<Array<{ id: number; color: string }>>([]);
  const [autoPlay, setAutoPlay] = useState(false);
  const [melodyIdx, setMelodyIdx] = useState(0);
  const [notesPlayed, setNotesPlayed] = useState(0);

  const pluck = useCallback((idx: number) => {
    playKalimbaNote(idx);
    setActiveIdx(idx);
    setNotesPlayed((n) => n + 1);
    const waveId = Date.now() + Math.random();
    const color = NOTE_COLORS[idx % NOTE_COLORS.length]!;
    setSoundWaves((prev) => [...prev.slice(-4), { id: waveId, color }]);

    window.setTimeout(() => {
      setActiveIdx((curr) => (curr === idx ? null : curr));
    }, 240);
    window.setTimeout(() => {
      setSoundWaves((prev) => prev.filter((w) => w.id !== waveId));
    }, 750);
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
    const melody = MELODIES[melodyIdx] ?? MELODIES[0];
    let step = 0;
    const id = window.setInterval(() => {
      const note = melody.notes[step % melody.notes.length]!;
      pluck(note);
      step += 1;
    }, melody.tempoMs);
    return () => window.clearInterval(id);
  }, [autoPlay, melodyIdx, pluck]);

  return (
    <Card>
      <CardHeader className="flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Music className="size-4 text-accent" aria-hidden />
            {isVi ? "Đàn Kalimba Gỗ Mahogany (A – K)" : "Mahogany Pentatonic Kalimba (A – K)"}
          </CardTitle>
          <p className="mt-0.5 text-[12px] text-muted">
            {isVi
              ? "Gảy phím thép hoặc gõ A S D F G H J K — lỗ cộng hưởng trung tâm phát sóng âm theo từng nốt."
              : "Pluck steel tines or press A S D F G H J K — resonant soundhole ripples with every note."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {MELODIES.map((m, i) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={melodyIdx === i}
              onClick={() => setMelodyIdx(i)}
              className={cn(
                "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                melodyIdx === i
                  ? "border-accent/50 bg-accent-soft text-accent"
                  : "border-line bg-surface-2/60 text-muted hover:text-ink",
              )}
            >
              {isVi ? m.labelVi : m.labelEn}
            </button>
          ))}
          {notesPlayed > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2 py-0.5 font-mono text-[11px] text-muted tabular-nums">
              <Music className="size-3" aria-hidden="true" />
              {notesPlayed}
            </span>
          ) : null}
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
        </div>
      </CardHeader>

      <CardContent className="pt-4">
        {/* Mahogany wood resonator box */}
        <div
          className="relative mx-auto max-w-2xl overflow-hidden rounded-[28px] border border-amber-500/35 px-4 pt-5 pb-10 shadow-[0_20px_48px_-18px_rgba(0,0,0,0.75)] sm:px-6"
          style={{
            background:
              "linear-gradient(155deg, #6d3b1e 0%, #4b2410 46%, #311508 100%)",
          }}
        >
          {/* Subtle wood grain sheen */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-20"
            style={{
              backgroundImage:
                "repeating-linear-gradient(90deg, rgba(255,230,190,0.12) 0px, transparent 2px, transparent 14px, rgba(0,0,0,0.22) 16px)",
            }}
          />

          {/* Central acoustic soundhole + expanding color sound waves */}
          <div
            aria-hidden
            className="pointer-events-none absolute bottom-5 left-1/2 flex size-24 -translate-x-1/2 items-center justify-center rounded-full border-2 border-amber-300/25 bg-[#190a04] shadow-[inset_0_8px_20px_rgba(0,0,0,0.9)]"
          >
            {soundWaves.map((w) => (
              <span
                key={w.id}
                style={{ borderColor: w.color }}
                className="absolute inset-0 animate-ping rounded-full border-2 opacity-75"
              />
            ))}
          </div>

          {/* Brass bridge bar */}
          <div
            className="relative z-10 mb-3 h-2.5 w-full rounded-full shadow-md"
            style={{
              background:
                "linear-gradient(180deg, #fde68a 0%, #b45309 65%, #78350f 100%)",
            }}
          />

          {/* 8 Steel Tines */}
          <div className="relative z-10 grid grid-cols-8 items-start gap-1.5 sm:gap-2.5">
            {KALIMBA_NOTES.map((note, idx) => {
              const lit = activeIdx === idx;
              const glowColor = NOTE_COLORS[idx % NOTE_COLORS.length]!;
              return (
                <button
                  key={note.key}
                  type="button"
                  onClick={() => pluck(idx)}
                  style={{
                    height: `${TINE_HEIGHTS[idx]}px`,
                    background: lit
                      ? `linear-gradient(180deg, #f8fafc 0%, ${glowColor} 100%)`
                      : "linear-gradient(180deg, #e2e8f0 0%, #94a3b8 55%, #cbd5e1 100%)",
                    boxShadow: lit
                      ? `0 0 22px -2px ${glowColor}, inset 0 -2px 4px rgba(0,0,0,0.25)`
                      : "0 6px 12px -4px rgba(0,0,0,0.6), inset 0 1px 1px rgba(255,255,255,0.8)",
                  }}
                  className={cn(
                    "group flex flex-col items-center justify-end rounded-b-2xl border border-white/45 pb-3 text-slate-900 transition-transform duration-100 select-none",
                    lit ? "translate-y-1.5 scale-x-[1.04]" : "hover:translate-y-0.5",
                  )}
                >
                  <span className="font-mono text-[11px] font-bold">{note.label}</span>
                  <span className="mt-1 rounded-md bg-black/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold">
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
