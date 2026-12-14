import type { RankAchievementOverview } from "@focusgate/shared-contracts";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { achievementTitle } from "./rank-achievement-format";

/**
 * Compact achievement block for the rank dashboard.
 *
 * It shows the count, the completion bar and the newest unlocks, then links to
 * the full screen — the dashboard never grows into a second achievement page.
 */
export function RankAchievementSummary({
  overview,
  isVi,
}: {
  overview: RankAchievementOverview;
  isVi: boolean;
}) {
  const { unlockedCount, totalCount, completionPercent, recent } = overview;

  return (
    <section className="surface-card p-5 sm:p-6" aria-labelledby="rank-achievement-summary">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="rank-achievement-summary" className="font-display text-[22px] leading-tight">
            {isVi ? "Thành tựu" : "Achievements"}
          </h2>
          <p className="mt-1 text-[11.5px] text-muted">
            {isVi
              ? "Mốc trọn đời và mốc theo mùa, chỉ tính từ dữ liệu đã xác minh."
              : "Lifetime and season milestones, counted only from verified data."}
          </p>
        </div>
        <Link
          href="/rank/achievements"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          {isVi ? "Xem tất cả" : "View all"}
          <ArrowUpRight className="size-3.5" />
        </Link>
      </div>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-display text-[32px] leading-none tracking-[-0.02em] tabular-nums">
            {unlockedCount.toLocaleString(isVi ? "vi-VN" : "en-US")}
            <span className="text-[17px] text-muted">
              {" / "}
              {totalCount.toLocaleString(isVi ? "vi-VN" : "en-US")}
            </span>
          </p>
          <p className="mt-1 text-[10.5px] text-muted">
            {isVi ? "thành tựu đã mở" : "achievements unlocked"}
          </p>
        </div>
        <span className="rounded-full border border-accent/30 bg-accent-soft px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-accent">
          {completionPercent}%
        </span>
      </div>

      <Progress
        value={completionPercent}
        tone="accent"
        label={isVi ? "Tỉ lệ thành tựu đã mở" : "Achievement completion"}
        className="mt-2 h-1.5"
      />

      {recent.length > 0 ? (
        <ul className="mt-4 flex flex-wrap gap-1.5">
          {recent.slice(0, 3).map((entry) => (
            <li key={entry.definition.id}>
              <Link
                href="/rank/achievements"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2/70 px-2.5 py-1 text-[10.5px] font-medium text-ink-soft transition-colors hover:border-accent/45 hover:text-ink",
                )}
              >
                {entry.unlock ? (
                  <span aria-hidden style={{ color: entry.unlock.color }}>
                    {entry.unlock.icon}
                  </span>
                ) : null}
                {achievementTitle(entry.definition, isVi)}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-[11px] leading-relaxed text-muted">
          {isVi
            ? "Chưa có thành tựu nào. Hoàn thành nhiệm vụ đầu tiên trong kế hoạch để mở “Bước đầu tiên”."
            : "Nothing unlocked yet. Complete your first plan task to unlock “First Step”."}
        </p>
      )}
    </section>
  );
}
