import { Award, Check, Lock } from "lucide-react";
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
        {nextMilestone ? (
          <span className="rounded-full border border-accent/25 bg-accent-soft px-2.5 py-0.5 font-mono text-[11px] font-semibold text-accent tabular-nums">
            {nextPct}%
          </span>
        ) : null}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        {MILESTONES.map((m) => {
          const unlocked = bestProgress >= m.days;
          return (
            <div
              key={m.days}
              className={cn(
                "flex flex-col items-center rounded-2xl border px-3 py-3 text-center transition-colors",
                unlocked
                  ? "border-success/35 bg-success-soft/50"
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
