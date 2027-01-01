"use client";
import {GateBotBreak} from "@/components/domain/gatebot-break";

import { ArrowUp, Coffee, Pause, Play, RotateCcw, Sparkles } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "@/components/i18n/language-provider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { playGateUnlockSfx } from "@/lib/domain/gate-sfx";

export const BREAK_AUTOSTART_STORAGE_KEY = "focusgate:auto-start-break";
export const BREAK_ACTIVE_ENDS_AT_KEY = "focusgate:break-ends-at";
export const BREAK_START_EVENT = "focusgate:start-break";

export function BreakTimerCard() {
  const isVi = useLocale() === "vi";
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [durationSec, setDurationSec] = useState(5 * 60);
  const [remainingSec, setRemainingSec] = useState(5 * 60);
  const [running, setRunning] = useState(false);

  const persistBreakEndsAt = useCallback((endsAtMs: number | null) => {
    try {
      if (endsAtMs && endsAtMs > Date.now()) {
        window.localStorage.setItem(BREAK_ACTIVE_ENDS_AT_KEY, String(endsAtMs));
      } else {
        window.localStorage.removeItem(BREAK_ACTIVE_ENDS_AT_KEY);
      }
      window.dispatchEvent(new Event("focusgate:break-change"));
    } catch {
      // ignore
    }
  }, []);

  const startBreak = useCallback((mins: number) => {
    const safeMins = Number.isFinite(mins) && mins >= 1 && mins <= 30 ? Math.round(mins) : 5;
    setDurationSec(safeMins * 60);
    setRemainingSec(safeMins * 60);
    setRunning(true);
    persistBreakEndsAt(Date.now() + safeMins * 60_000);
    cardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [persistBreakEndsAt]);

  useEffect(() => {
    try {
      const savedEndsAt = Number(window.localStorage.getItem(BREAK_ACTIVE_ENDS_AT_KEY) ?? "0");
      if (Number.isFinite(savedEndsAt) && savedEndsAt > Date.now()) {
        const rem = Math.max(1, Math.round((savedEndsAt - Date.now()) / 1000));
        setRemainingSec(rem);
        setDurationSec((prev) => Math.max(prev, rem));
        setRunning(true);
      }
      const raw = window.sessionStorage.getItem(BREAK_AUTOSTART_STORAGE_KEY);
      if (raw) {
        window.sessionStorage.removeItem(BREAK_AUTOSTART_STORAGE_KEY);
        const parsed = JSON.parse(raw) as { minutes?: number; requestedAt?: number };
        if (
          typeof parsed.requestedAt === "number" &&
          Date.now() - parsed.requestedAt < 15_000
        ) {
          startBreak(parsed.minutes ?? 5);
        }
      }
    } catch {
      // Ignore storage errors
    }

    const onStartBreak = (event: Event) => {
      const custom = event as CustomEvent<{ minutes?: number }>;
      startBreak(custom.detail?.minutes ?? 5);
    };
    window.addEventListener(BREAK_START_EVENT, onStartBreak);
    return () => window.removeEventListener(BREAK_START_EVENT, onStartBreak);
  }, [startBreak]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          setRunning(false);
          persistBreakEndsAt(null);
          playGateUnlockSfx();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, persistBreakEndsAt]);

  const mm = String(Math.floor(remainingSec / 60)).padStart(2, "0");
  const ss = String(remainingSec % 60).padStart(2, "0");

  function choose(mins: number) {
    setRunning(false);
    setDurationSec(mins * 60);
    setRemainingSec(mins * 60);
  }

  return (
    <div ref={cardRef}>
      <Card className="mt-4 border-success/25 bg-gradient-to-r from-success-soft/45 via-surface to-surface">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2 text-[14px] text-success">
          <Coffee className="size-4" />
          {isVi ? "Đồng hồ Nghỉ giải lao (Pomodoro Break)" : "Pomodoro Break Timer"}
        </CardTitle>
        <div className="flex items-center gap-1">
          {[5, 10, 15].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => choose(m)}
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                durationSec === m * 60
                  ? "border-success bg-success text-white"
                  : "border-line bg-surface text-muted hover:text-ink"
              }`}
            >
              {m}m
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-2">
        {running && remainingSec>0 && <GateBotBreak vi={isVi} left={remainingSec} />}
        <div>
          <p className="font-mono text-[30px] font-bold leading-none tabular-nums text-ink">
            {mm}:{ss}
          </p>
          {!running && <p className="mt-1 text-[11.5px] text-muted">
            {isVi
              ? "Nghỉ ngắn thư giãn mắt & uống nước — không ảnh hưởng thống kê tập trung."
              : "Rest your eyes & hydrate — kept separate from verified focus stats."}
          </p>}
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setRunning((r) => {
                const next = !r;
                persistBreakEndsAt(next ? Date.now() + remainingSec * 1000 : null);
                return next;
              });
            }}
          >
            {running ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
            {running ? (isVi ? "Tạm dừng" : "Pause") : isVi ? "Bắt đầu nghỉ" : "Start break"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setRunning(false);
              persistBreakEndsAt(null);
              setRemainingSec(durationSec);
            }}
          >
            <RotateCcw className="size-3.5" />
          </Button>
          <Link href="/relax" className={buttonVariants({ variant: "subtle", size: "sm" })}>
            <Sparkles className="size-3.5" />
            {isVi ? "Trạm xả hơi" : "Chill Lounge"}
          </Link>
        </div>
        {remainingSec === 0 ? (
          <div className="mt-2 flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-accent/30 bg-accent-soft/60 px-3.5 py-2.5 text-[12px]">
            <span className="font-medium text-ink">
              {isVi
                ? "Hết giờ nghỉ ngắn — sẵn sàng quay lại nhịp tập trung sâu?"
                : "Break complete — ready for a calm re-entry into your next sprint?"}
            </span>
            <button
              type="button"
              onClick={() => {
                setRemainingSec(durationSec);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className="inline-flex items-center gap-1 rounded-full bg-accent px-3 py-1 text-[11px] font-semibold text-accent-ink hover:opacity-95"
            >
              {isVi ? "Vào phiên tiếp theo" : "Start next block"}
              <ArrowUp className="size-3" aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </CardContent>
    </Card>
    </div>
  );
}
