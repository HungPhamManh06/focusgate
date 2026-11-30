"use client";

import { Bell, Volume2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/i18n/language-provider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type ChimeId = "zen" | "piano" | "wood" | "silent";

const CHIMES: Array<{ id: ChimeId; labelEn: string; labelVi: string }> = [
  { id: "zen", labelEn: "Zen Bell", labelVi: "Chuông Zen" },
  { id: "piano", labelEn: "Warm Piano", labelVi: "Piano ấm" },
  { id: "wood", labelEn: "Woodblock", labelVi: "Chuông gỗ" },
  { id: "silent", labelEn: "Silent", labelVi: "Im lặng" },
];

const STORAGE_KEY = "focusgate:end-chime";

function playChimePreview(chime: ChimeId) {
  if (chime === "silent" || typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, start: number, dur: number, type: OscillatorType, gainVal: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + start);
      gain.gain.setValueAtTime(0.001, now + start);
      gain.gain.exponentialRampToValueAtTime(gainVal, now + start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur + 0.03);
    };

    if (chime === "zen") {
      playTone(528, 0, 1.35, "sine", 0.16);
      playTone(1056, 0, 0.9, "sine", 0.05);
    } else if (chime === "piano") {
      playTone(523.25, 0, 0.6, "triangle", 0.14);
      playTone(659.25, 0.12, 0.7, "triangle", 0.12);
      playTone(783.99, 0.24, 0.9, "triangle", 0.12);
    } else if (chime === "wood") {
      playTone(880, 0, 0.12, "sine", 0.18);
      playTone(660, 0.16, 0.14, "sine", 0.14);
    }

    window.setTimeout(() => {
      try {
        void ctx.close();
      } catch {
        // ignore
      }
    }, 1800);
  } catch {
    // ignore Web Audio failure
  }
}

export function FocusChimePicker() {
  const isVi = useLocale() === "vi";
  const [chime, setChime] = useState<ChimeId>("zen");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY) as ChimeId | null;
      if (saved && CHIMES.some((c) => c.id === saved)) setChime(saved);
    } catch {
      // ignore
    }
  }, []);

  function selectChime(next: ChimeId) {
    setChime(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore
    }
    playChimePreview(next);
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-[13px]">
          <Bell className="size-3.5 text-accent" />
          {isVi ? "Chuông kết thúc phiên" : "Session End Chime"}
        </CardTitle>
        <button
          type="button"
          onClick={() => playChimePreview(chime)}
          disabled={chime === "silent"}
          title={isVi ? "Nghe thử chuông" : "Preview chime"}
          className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[10.5px] font-medium text-muted transition hover:border-accent/40 hover:text-ink disabled:opacity-40"
        >
          <Volume2 className="size-3" />
          {isVi ? "Thử" : "Test"}
        </button>
      </CardHeader>
      <CardContent className="grid grid-cols-2 gap-1.5 pt-2">
        {CHIMES.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => selectChime(item.id)}
            className={cn(
              "rounded-xl border px-2.5 py-2 text-[11.5px] font-medium transition-colors",
              chime === item.id
                ? "border-accent/45 bg-accent-soft text-accent"
                : "border-line bg-surface-2/60 text-ink-soft hover:border-accent/30 hover:text-ink",
            )}
          >
            {isVi ? item.labelVi : item.labelEn}
          </button>
        ))}
      </CardContent>
    </Card>
  );
}
