"use client";

import { Award, Check, Download, Lock } from "lucide-react";
import { cn } from "@/lib/utils";

const MILESTONES = [
  { days: 3, titleEn: "Spark", titleVi: "Khởi nhịp" },
  { days: 7, titleEn: "1 Week", titleVi: "1 Tuần" },
  { days: 14, titleEn: "Fortnight", titleVi: "2 Tuần" },
  { days: 30, titleEn: "Iron Month", titleVi: "1 Tháng" },
  { days: 100, titleEn: "Centurion", titleVi: "100 Ngày" },
] as const;

export function StreakMilestonesCard({
  currentStreak,
  activeDays,
  isVi,
}: {
  currentStreak: number;
  activeDays: number;
  isVi: boolean;
}) {
  const bestProgress = Math.max(currentStreak, activeDays);
  const nextMilestone = MILESTONES.find((m) => bestProgress < m.days) ?? null;
  const nextPct = nextMilestone
    ? Math.min(100, Math.round((bestProgress / nextMilestone.days) * 100))
    : 100;

  function exportCardPng() {
    if (typeof document === "undefined") return;
    const canvas = document.createElement("canvas");
    canvas.width = 800;
    canvas.height = 420;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const grad = ctx.createLinearGradient(0, 0, 800, 420);
    grad.addColorStop(0, "#1c0e11");
    grad.addColorStop(1, "#0d090b");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 800, 420);

    ctx.strokeStyle = "rgba(248, 113, 113, 0.35)";
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 20, 760, 380);

    ctx.fillStyle = "#f87171";
    ctx.font = "600 14px system-ui, sans-serif";
    ctx.fillText("FOCUSGATE · DISCIPLINE MILESTONE CARD", 48, 72);

    ctx.fillStyle = "#faf7f5";
    ctx.font = "700 54px Georgia, serif";
    ctx.fillText(
      isVi ? `${bestProgress} Ngày Kỷ Luật` : `${bestProgress} Discipline Days`,
      48,
      152,
    );

    ctx.fillStyle = "#c9b8bb";
    ctx.font = "400 20px system-ui, sans-serif";
    ctx.fillText(
      isVi
        ? `Hoàn thành nhiệm vụ · Tự do giải trí · ${activeDays} ngày hoạt động`
        : `Finish your tasks · Earn your freedom · ${activeDays} active days`,
      48,
      196,
    );

    MILESTONES.forEach((m, idx) => {
      const x = 48 + idx * 144;
      const y = 250;
      const unlocked = bestProgress >= m.days;
      ctx.fillStyle = unlocked ? "rgba(16, 185, 129, 0.18)" : "rgba(255, 255, 255, 0.05)";
      ctx.fillRect(x, y, 128, 92);
      ctx.strokeStyle = unlocked ? "#34d399" : "rgba(255, 255, 255, 0.15)";
      ctx.strokeRect(x, y, 128, 92);

      ctx.fillStyle = unlocked ? "#34d399" : "#9ca3af";
      ctx.font = "700 22px system-ui, sans-serif";
      ctx.fillText(`${m.days}d`, x + 16, y + 40);

      ctx.fillStyle = "#e5e7eb";
      ctx.font = "500 13px system-ui, sans-serif";
      ctx.fillText(isVi ? m.titleVi : m.titleEn, x + 16, y + 68);
    });

    const link = document.createElement("a");
    link.download = `focusgate-discipline-${bestProgress}d.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  }

  return (
    <section
      aria-label={isVi ? "Cột mốc Kỷ luật" : "Discipline Streak Milestones"}
      className="spotlight-card mt-4 rounded-[20px] border border-line bg-surface/94 p-5 shadow-card backdrop-blur-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex size-8 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <Award className="size-4" strokeWidth={2} />
          </span>
          <div>
            <h2 className="text-[13px] font-semibold text-ink">
              {isVi ? "Cột mốc Kỷ luật" : "Discipline Milestones"}
            </h2>
            <p className="text-[11px] text-muted">
              {nextMilestone
                ? isVi
                  ? `Chuỗi hiện tại: ${bestProgress} ngày · Còn ${nextMilestone.days - bestProgress} ngày đạt mốc ${nextMilestone.days} ngày`
                  : `Current pace: ${bestProgress}d · ${nextMilestone.days - bestProgress}d to ${nextMilestone.days}-day badge`
                : isVi
                  ? "Bạn đã chinh phục trọn bộ 5 cột mốc Kỷ luật!"
                  : "You have unlocked all 5 Discipline Milestones!"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {nextMilestone ? (
            <span className="rounded-full border border-accent/25 bg-accent-soft px-2.5 py-0.5 font-mono text-[11px] font-semibold text-accent tabular-nums">
              {nextPct}%
            </span>
          ) : null}
          <button
            type="button"
            onClick={exportCardPng}
            className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[11px] font-medium text-ink-soft transition hover:border-accent/40 hover:text-ink"
          >
            <Download className="size-3" />
            {isVi ? "Xuất thẻ (.PNG)" : "Export (.PNG)"}
          </button>
        </div>
      </div>

      {nextMilestone ? (
        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
          <div
            className="h-full rounded-full bg-accent transition-all duration-700 ease-out"
            style={{ width: `${nextPct}%` }}
          />
        </div>
      ) : null}

      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        {MILESTONES.map((m) => {
          const unlocked = bestProgress >= m.days;
          const isNext = nextMilestone?.days === m.days;
          return (
            <div
              key={m.days}
              className={cn(
                "flex flex-col items-center rounded-2xl border px-3 py-3 text-center transition-colors",
                unlocked
                  ? "border-success/35 bg-success-soft/50"
                  : isNext
                    ? "border-accent/50 bg-accent-soft/30"
                    : "border-line bg-surface-2/40 opacity-75",
              )}
            >
              <span
                className={cn(
                  "flex size-8 items-center justify-center rounded-full text-[11px] font-bold",
                  unlocked
                    ? "bg-success text-white shadow-sm"
                    : "border border-line bg-surface text-muted",
                )}
              >
                {unlocked ? <Check className="size-4" strokeWidth={2.8} /> : <Lock className="size-3.5" />}
              </span>
              <p className="mt-2 font-mono text-[13px] font-bold text-ink tabular-nums">
                {m.days} {isVi ? "ngày" : "days"}
              </p>
              <p className="text-[10.5px] font-medium text-muted">
                {isVi ? m.titleVi : m.titleEn}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
