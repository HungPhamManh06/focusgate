"use client";
import { Coffee, Pause, Play, RotateCcw, Sparkles } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useLocale } from "@/components/i18n/language-provider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  useRest,
  restClock,
  startRest,
  pauseOrResume,
  clearRest,
  openRest,
} from "@/lib/client/rest-clock";
export {
  BREAK_AUTOSTART_STORAGE_KEY,
  BREAK_ACTIVE_ENDS_AT_KEY,
  BREAK_START_EVENT,
} from "@/lib/client/rest-clock";

export function BreakTimerCard() {
  const isVi = useLocale() === "vi";
  const state = useRest();
  const [duration, setDuration] = useState(300);
  const durationSec = state?.rest.duration ?? duration;
  const running = !!state?.left && state.rest.pausedMs === null;
  function choose(mins: number) {
    clearRest();
    setDuration(mins * 60);
  }

  return (
    <div>
      <Card className="mt-4 border-success/25 bg-gradient-to-r from-success-soft/45 via-surface to-surface">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-[14px] text-success">
            <Coffee className="size-4 shrink-0" />
            {isVi
              ? "Nghỉ giải lao"
              : "Break timer"}
          </CardTitle>
          <div className="flex items-center gap-1">
            {[5, 10, 15].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => choose(m)}
                className={`rounded-full border px-2.5 py-1.5 text-xs font-medium transition-colors ${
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
          {state && (
            <button
              type="button"
              onClick={openRest}
              className="min-h-11 rounded-full bg-accent-soft px-3 text-sm font-medium text-accent"
            >
              {state.left
                ? isVi
                  ? "Nghỉ cùng GateBot"
                  : "Rest with GateBot"
                : isVi
                  ? "Chọn việc tiếp theo"
                  : "Choose next task"}
            </button>
          )}
          <div>
            <p className="font-mono text-[30px] font-bold leading-none tabular-nums text-ink">
              {restClock(state?.left ?? durationSec)}
            </p>
            {!running && (
              <p className="mt-1 text-[11.5px] text-muted">
                {isVi
                  ? "Nghỉ ngắn thư giãn mắt & uống nước — không ảnh hưởng thống kê tập trung."
                  : "Rest your eyes & hydrate — kept separate from verified focus stats."}
              </p>
            )}
          </div>
          <div className="flex w-full flex-wrap items-center justify-between gap-1 [&_svg]:shrink-0 [&>*]:whitespace-nowrap [&>*]:px-2 [&>*]:gap-1 [&>*]:min-h-10 [&>*]:leading-none">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                state?.left ? pauseOrResume() : startRest(durationSec / 60)
              }
            >
              {running ? (
                <Pause className="size-3.5" />
              ) : (
                <Play className="size-3.5" />
              )}
              {running
                ? isVi
                  ? "Tạm dừng"
                  : "Pause"
                : state?.left
                  ? isVi
                    ? "Tiếp tục"
                    : "Resume"
                  : isVi
                    ? "Bắt đầu nghỉ"
                    : "Start break"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={isVi ? "Đặt lại" : "Reset"}
              onClick={() => choose(durationSec / 60)}
            >
              <RotateCcw className="size-3.5" />
            </Button>
            <Link
              href="/relax"
              className={buttonVariants({ variant: "subtle", size: "sm" })}
            >
              <Sparkles className="size-3.5" />
              {isVi ? "Xả hơi" : "Chill Lounge"}
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
