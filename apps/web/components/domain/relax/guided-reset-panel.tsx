"use client";

import { Eye, Pause, Play, RotateCcw, Wind } from "lucide-react";
import { useEffect, useState } from "react";
import { playBreathChime } from "@/lib/domain/relax-audio";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type BreathMode = "478" | "box" | "sigh";

interface BreathStep {
  phase: "inhale" | "hold" | "exhale";
  seconds: number;
  labelVi: string;
  labelEn: string;
}

const BREATH_MODES: Record<BreathMode, { nameVi: string; nameEn: string; steps: BreathStep[] }> = {
  "478": {
    nameVi: "Thở 4-7-8 (Thư giãn sâu)",
    nameEn: "4-7-8 Deep Relax",
    steps: [
      { phase: "inhale", seconds: 4, labelVi: "Hít vào nhẹ nhàng", labelEn: "Inhale slowly" },
      { phase: "hold", seconds: 7, labelVi: "Giữ hơi êm ái", labelEn: "Hold gently" },
      { phase: "exhale", seconds: 8, labelVi: "Thở ra thật chậm", labelEn: "Exhale softly" },
    ],
  },
  box: {
    nameVi: "Box 4-4-4-4 (Tỉnh táo lại)",
    nameEn: "Box 4-4-4-4 (Refocus)",
    steps: [
      { phase: "inhale", seconds: 4, labelVi: "Hít vào", labelEn: "Inhale" },
      { phase: "hold", seconds: 4, labelVi: "Giữ hơi", labelEn: "Hold" },
      { phase: "exhale", seconds: 4, labelVi: "Thở ra", labelEn: "Exhale" },
      { phase: "hold", seconds: 4, labelVi: "Nghỉ nhẹ", labelEn: "Rest" },
    ],
  },
  sigh: {
    nameVi: "Thở dài sinh lý 2-1-6 (Giảm stress tức thì)",
    nameEn: "Physiological Sigh 2-1-6 (Fast Calm)",
    steps: [
      { phase: "inhale", seconds: 2, labelVi: "Hít vào bằng mũi", labelEn: "Inhale through nose" },
      { phase: "inhale", seconds: 1, labelVi: "Hít bồi thêm 1 nhịp", labelEn: "Top-up inhale" },
      { phase: "exhale", seconds: 6, labelVi: "Thở dài chậm rãi", labelEn: "Long slow exhale" },
    ],
  },
};

export function GuidedResetPanel({ isVi }: { isVi: boolean }) {
  const [mode, setMode] = useState<BreathMode>("478");
  const [running, setRunning] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [secLeft, setSecLeft] = useState(BREATH_MODES["478"].steps[0]!.seconds);
  const [cycles, setCycles] = useState(0);

  // 20-20-20 Eye rest countdown
  const [eyeRunning, setEyeRunning] = useState(false);
  const [eyeSec, setEyeSec] = useState(20);
  const [eyeDone, setEyeDone] = useState(false);

  const steps = BREATH_MODES[mode].steps;
  const currentStep = steps[stepIdx] ?? steps[0]!;

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setSecLeft((prev) => {
        if (prev > 1) return prev - 1;
        const nextIdx = (stepIdx + 1) % steps.length;
        const nextStep = steps[nextIdx]!;
        setStepIdx(nextIdx);
        if (nextIdx === 0) setCycles((c) => c + 1);
        playBreathChime(nextStep.phase);
        return nextStep.seconds;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, stepIdx, steps]);

  useEffect(() => {
    if (!eyeRunning) return;
    const id = window.setInterval(() => {
      setEyeSec((prev) => {
        if (prev <= 1) {
          setEyeRunning(false);
          setEyeDone(true);
          playBreathChime("exhale");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [eyeRunning]);

  function switchMode(next: BreathMode) {
    setMode(next);
    setRunning(false);
    setStepIdx(0);
    setSecLeft(BREATH_MODES[next].steps[0]!.seconds);
  }

  const circleScale = !running
    ? "scale-100"
    : currentStep.phase === "inhale"
      ? "scale-125"
      : currentStep.phase === "hold"
        ? "scale-125"
        : "scale-90";

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      {/* Guided Breathing */}
      <Card>
        <CardHeader className="flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Wind className="size-4 text-accent" aria-hidden />
              {isVi ? "Nhịp Thở Giải Tỏa Căng Thẳng" : "Guided Breathing Reset"}
            </CardTitle>
            <p className="mt-0.5 text-[12px] text-muted">
              {isVi
                ? `Đã hoàn thành ${cycles} chu kỳ thở trong phiên này.`
                : `${cycles} breathing cycle${cycles === 1 ? "" : "s"} completed this session.`}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(["478", "box", "sigh"] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => switchMode(m)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors active:scale-95",
                  mode === m
                    ? "border-accent bg-accent/15 text-accent"
                    : "border-line bg-surface-2/50 text-muted hover:text-ink",
                )}
              >
                {m === "478"
                  ? "4-7-8"
                  : m === "box"
                    ? "Box 4-4-4-4"
                    : isVi
                      ? "Thở dài 2-1-6"
                      : "Sigh 2-1-6"}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="flex flex-col items-center py-6">
          <div className="relative flex size-56 items-center justify-center">
            {/* Soft outer aurora halo */}
            <div
              className={cn(
                "absolute inset-4 rounded-full bg-accent/25 blur-2xl transition-transform duration-[3400ms] ease-in-out",
                circleScale,
              )}
            />

            {/* 8-petal Aurora Breathing Lotus */}
            <div
              aria-hidden
              className={cn(
                "pointer-events-none absolute inset-0 flex items-center justify-center transition-transform duration-[3400ms] ease-in-out",
                running && currentStep.phase === "inhale"
                  ? "scale-110 rotate-45"
                  : running && currentStep.phase === "hold"
                    ? "scale-110 rotate-[55deg]"
                    : "scale-80 rotate-0",
              )}
            >
              {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
                <span
                  key={deg}
                  style={{ transform: `rotate(${deg}deg) translateY(-28px)` }}
                  className="absolute h-20 w-10 rounded-full border border-accent/35 bg-gradient-to-t from-accent/10 via-accent/25 to-white/20 backdrop-blur-[2px]"
                />
              ))}
            </div>

            {/* Inner core readout */}
            <div
              className={cn(
                "relative z-10 flex size-32 flex-col items-center justify-center rounded-full border border-accent/60 bg-surface/85 shadow-[0_0_28px_-6px_var(--accent)] backdrop-blur-md transition-transform duration-[3400ms] ease-in-out",
                circleScale,
              )}
            >
              <span className="font-mono text-[32px] font-bold leading-none text-ink tabular-nums">
                {secLeft}s
              </span>
              <span className="mt-1.5 px-2 text-center text-[11px] font-semibold text-accent">
                {running
                  ? isVi
                    ? currentStep.labelVi
                    : currentStep.labelEn
                  : isVi
                    ? "Sẵn sàng"
                    : "Ready"}
              </span>
            </div>
          </div>

          <div className="mt-5 flex items-center gap-2">
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => {
                if (!running) playBreathChime(currentStep.phase);
                setRunning((r) => !r);
              }}
            >
              {running ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
              {running
                ? isVi
                  ? "Tạm dừng"
                  : "Pause"
                : isVi
                  ? "Bắt đầu thở"
                  : "Start breathing"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setRunning(false);
                setStepIdx(0);
                setSecLeft(steps[0]!.seconds);
              }}
            >
              <RotateCcw className="size-3.5" />
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* 20-20-20 Eye Rest */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Eye className="size-4 text-success" aria-hidden />
            {isVi ? "Quy tắc Mắt 20-20-20" : "20-20-20 Eye Relief"}
          </CardTitle>
          <p className="mt-1 text-[12px] leading-relaxed text-muted">
            {isVi
              ? "Sau mỗi 20 phút nhìn màn hình, hãy phóng tầm mắt ra xa khoảng 6 mét trong 20 giây để thả lỏng cơ mắt."
              : "Every 20 minutes of screen time, look at something ~6 meters away for 20 seconds to relax eye strain."}
          </p>
        </CardHeader>
        <CardContent className="flex flex-col items-center justify-center py-6">
          <p className="font-mono text-[44px] font-bold leading-none text-ink tabular-nums">
            00:{String(eyeSec).padStart(2, "0")}
          </p>
          <p className="mt-2 text-[12px] text-ink-soft">
            {eyeDone
              ? isVi
                ? "✨ Tuyệt vời! Đôi mắt của bạn đã được thư giãn."
                : "✨ Nice! Your eyes are refreshed."
              : eyeRunning
                ? isVi
                  ? "Hãy rời mắt khỏi màn hình và nhìn ra xa…"
                  : "Look away from the screen into the distance…"
                : isVi
                  ? "Bấm bắt đầu và nhìn ra ngoài cửa sổ."
                  : "Press start and gaze out a window."}
          </p>
          <div className="mt-5 flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                if (eyeSec === 0) {
                  setEyeSec(20);
                  setEyeDone(false);
                }
                setEyeRunning((r) => !r);
              }}
            >
              {eyeRunning ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
              {eyeRunning
                ? isVi
                  ? "Tạm dừng"
                  : "Pause"
                : isVi
                  ? "Bắt đầu 20 giây"
                  : "Start 20s rest"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setEyeRunning(false);
                setEyeSec(20);
                setEyeDone(false);
              }}
            >
              <RotateCcw className="size-3.5" />
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
