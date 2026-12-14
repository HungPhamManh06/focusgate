"use client";

import Link from "next/link";
import { AlertTriangle, Flame, ShieldCheck, Sparkles, TrendingUp, Wind } from "lucide-react";
import { AiRobotAvatar } from "@/components/ui/ai-robot-avatar";
import { Card, CardContent } from "@/components/ui/card";
import { formatMinutes } from "@/lib/data/format";
import { cn } from "@/lib/utils";

export function WeeklyAiDigestCard({
  focusMinutes,
  periodDays,
  completionRate,
  peakFocusHour,
  currentStreak,
  avgSleepMinutes,
  blockedAttempts,
  locale = "vi",
}: {
  focusMinutes: number;
  periodDays: number;
  completionRate: number;
  peakFocusHour?: number | null;
  currentStreak: number;
  avgSleepMinutes: number;
  blockedAttempts: number;
  locale?: "en" | "vi";
}) {
  const isVi = locale === "vi";
  const avgDailyFocus = Math.round(focusMinutes / Math.max(1, periodDays));
  const sleepLow = avgSleepMinutes > 0 && avgSleepMinutes < 390; // < 6h30
  const heavyPace = avgDailyFocus > 300; // > 5h/day
  const burnoutRisk: "low" | "moderate" | "high" =
    sleepLow && heavyPace ? "high" : sleepLow || heavyPace ? "moderate" : "low";

  const peakLabel =
    peakFocusHour !== null && peakFocusHour !== undefined
      ? `${String(peakFocusHour).padStart(2, "0")}:00–${String((peakFocusHour + 1) % 24).padStart(2, "0")}:00`
      : isVi
        ? "Buổi sáng sớm"
        : "Early morning";

  const strengthText =
    completionRate >= 75
      ? isVi
        ? `Tỷ lệ hoàn thành đạt ${completionRate}% với trung bình ${formatMinutes(avgDailyFocus)}/ngày.`
        : `Strong ${completionRate}% completion rate averaging ${formatMinutes(avgDailyFocus)}/day.`
      : currentStreak >= 3
        ? isVi
          ? `Bạn đang giữ chuỗi kỷ luật ${currentStreak} ngày liên tiếp — nhịp độ rất ổn định.`
          : `Holding a ${currentStreak}-day discipline streak with steady momentum.`
        : isVi
          ? `Khung giờ vàng của bạn rơi vào ${peakLabel} — hãy khóa lịch cho việc Bắt buộc vào giờ này.`
          : `Your peak window is ${peakLabel} — reserve it for Must-do deep work.`;

  const warningText =
    burnoutRisk === "high"
      ? isVi
        ? `Cảnh báo quá tải: Giấc ngủ TB (${formatMinutes(avgSleepMinutes)}) thấp trong khi cường độ tập trung cao (${formatMinutes(avgDailyFocus)}/ngày). Hãy ưu tiên ngủ sớm trước 23:00.`
        : `Burnout warning: Low sleep (${formatMinutes(avgSleepMinutes)}) paired with high daily focus (${formatMinutes(avgDailyFocus)}/day). Protect an early wind-down.`
      : burnoutRisk === "moderate"
        ? isVi
          ? sleepLow
            ? `Giấc ngủ trung bình đang ở mức ${formatMinutes(avgSleepMinutes)} (< 6g30) — bật Cổng Giờ Ngủ 23:00 để giữ sức bền.`
            : `Cường độ tập trung rất cao (${formatMinutes(avgDailyFocus)}/ngày) — nhớ xen kẽ nghỉ ngắn 5–10p giữa các phiên.`
          : sleepLow
            ? `Average sleep is ${formatMinutes(avgSleepMinutes)} (< 6h30) — enable the 23:00 Bedtime Gate to sustain energy.`
            : `High daily focus pace (${formatMinutes(avgDailyFocus)}/day) — weave in 5–10m recovery breaks.`
        : isVi
          ? `Nhịp phục hồi cân bằng tốt${blockedAttempts > 0 ? ` · Cổng đã chắn ${blockedAttempts} lần xao nhãng` : ""}.`
          : `Healthy recovery balance${blockedAttempts > 0 ? ` · Gate deflected ${blockedAttempts} distractions` : ""}.`;

  const nextActionText =
    completionRate < 60
      ? isVi
        ? "Tuần tới thử giới hạn chỉ chọn 2–3 việc Bắt buộc mỗi ngày để mở cổng sớm trước 16:00."
        : "Next week, cap daily Must-do tasks at 2–3 items to unlock the gate before 4 PM."
      : isVi
        ? `Đặt khối tập trung sâu 45p ngay trong khung ${peakLabel} và dùng nút “Tự động xếp giờ” trên Kế hoạch.`
        : `Book a 45m deep block at ${peakLabel} and use Smart Auto-Schedule on Planner.`;

  return (
    <Card className="mt-4 overflow-hidden border-line bg-gradient-to-br from-surface via-surface to-surface-2/60">
      <CardContent className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AiRobotAvatar
              size={40}
              mood={burnoutRisk === "high" ? "thinking" : completionRate >= 70 ? "success" : "idle"}
            />
            <div>
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-accent">
                <Sparkles className="size-3.5" />
                {isVi ? "GateBot · Tóm tắt Kỷ luật & Cảnh báo Sức bền" : "GateBot · AI Discipline Digest & Burnout Radar"}
              </p>
              <h2 className="text-[14px] font-semibold text-ink">
                {isVi
                  ? `Nhịp tập trung ${periodDays} ngày qua của bạn`
                  : `Your ${periodDays}-day focus & recovery pulse`}
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {burnoutRisk !== "low" ? (
              <Link
                href="/relax"
                className="inline-flex items-center gap-1 rounded-full border border-accent/35 bg-accent-soft px-2.5 py-1 text-[11px] font-semibold text-accent transition-colors hover:bg-accent hover:text-accent-ink"
              >
                <Wind className="size-3" />
                {isVi ? "Ghé Trạm xả hơi" : "Chill Lounge"}
              </Link>
            ) : null}
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold",
                burnoutRisk === "high"
                  ? "border-danger/35 bg-danger-soft text-danger"
                  : burnoutRisk === "moderate"
                    ? "border-warning/35 bg-warning-soft text-warning"
                    : "border-success/35 bg-success-soft text-success",
              )}
            >
            {burnoutRisk === "low" ? (
              <ShieldCheck className="size-3.5" />
            ) : (
              <AlertTriangle className="size-3.5" />
            )}
            {burnoutRisk === "high"
              ? isVi
                ? "Nguy cơ quá tải cao"
                : "High burnout risk"
              : burnoutRisk === "moderate"
                ? isVi
                  ? "Cần chú ý phục hồi"
                  : "Watch recovery"
                : isVi
                  ? "Sức bền tối ưu"
                  : "Optimal balance"}
            </span>
          </div>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-3">
          <div className="rounded-xl border border-line bg-surface/90 p-3">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold text-success">
              <TrendingUp className="size-3.5" />
              {isVi ? "Điểm mạnh nổi bật" : "Key Strength"}
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-ink-soft">{strengthText}</p>
          </div>
          <div className="rounded-xl border border-line bg-surface/90 p-3">
            <p
              className={cn(
                "flex items-center gap-1.5 text-[11px] font-semibold",
                burnoutRisk === "low" ? "text-ink" : burnoutRisk === "high" ? "text-danger" : "text-warning",
              )}
            >
              <AlertTriangle className="size-3.5" />
              {isVi ? "Radar Sức bền & Xao nhãng" : "Recovery & Distraction Radar"}
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-ink-soft">{warningText}</p>
          </div>
          <div className="rounded-xl border border-accent/25 bg-accent-soft/25 p-3">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold text-accent">
              <Flame className="size-3.5" />
              {isVi ? "Gợi ý điều chỉnh tiếp theo" : "Next Tuning Move"}
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-ink-soft">{nextActionText}</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
