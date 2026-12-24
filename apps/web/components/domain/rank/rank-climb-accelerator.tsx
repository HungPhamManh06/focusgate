import type { RankChallengeOverview, RankProgress } from "@focusgate/shared-contracts";
import { ArrowUpRight, Flame, ListChecks, Sparkles, Timer } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { getRankDivisionProgress } from "@/lib/domain/rank-engine";
import { cn } from "@/lib/utils";
import { rankTierWithDivisionLabel } from "./rank-labels";
import { rankTierVisual } from "./rank-visuals";

/**
 * Actionable Climb Accelerator strip right under the 10-tier roadmap.
 *
 * Converts the XP gap to the next tier into concrete, real-time momentum:
 *   1. Remaining XP to next rank (or Challenger peak hold)
 *   2. Remaining daily XP cap still earnable today
 *   3. Total uncollected XP available across active quests + season boss
 *   4. Direct 1-click CTAs into `/focus` and `/planner`
 */
export function RankClimbAccelerator({
  rank,
  challenges,
  isVi,
}: {
  rank: RankProgress;
  challenges: Pick<RankChallengeOverview, "daily" | "weekly" | "boss" | "dailyXp" | "dailyCap">;
  isVi: boolean;
}) {
  const locale = isVi ? "vi-VN" : "en-US";
  const division = getRankDivisionProgress(rank.xp);
  const nextVisual = division.nextTier
    ? rankTierVisual(division.nextTier)
    : rankTierVisual(rank.tier);
  const nextLabel = division.nextTier
    ? rankTierWithDivisionLabel(division.nextTier, division.nextDivision, isVi)
    : rankTierWithDivisionLabel(rank.tier, division.division, isVi);

  const isUnlimitedCap = challenges.dailyCap <= 0;
  const dailyRemainingCap = isUnlimitedCap
    ? null
    : Math.max(0, challenges.dailyCap - challenges.dailyXp);
  const openDailyXp = challenges.daily
    .filter((q) => q.status === "active")
    .reduce((sum, q) => sum + q.xpReward, 0);
  const openWeeklyXp = challenges.weekly
    .filter((q) => q.status === "active")
    .reduce((sum, q) => sum + q.xpReward, 0);
  const openBossXp = challenges.boss?.status === "active" ? challenges.boss.xpReward : 0;
  const availableBoardXp = openDailyXp + openWeeklyXp + openBossXp;

  const stepPct = Math.min(100, Math.max(0, Math.round(division.percentToNextStep)));

  return (
    <section
      aria-label={isVi ? "Tăng tốc leo hạng" : "Climb accelerator"}
      className="mt-4 rounded-2xl border border-line bg-surface/90 px-4 py-4 backdrop-blur-md sm:px-5"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="grid flex-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-line/80 bg-surface-2/45 px-3.5 py-2.5">
            <div className="flex items-center justify-between gap-1">
              <p className="label-xs flex items-center gap-1.5 text-muted">
                <Sparkles className="size-3 text-accent" aria-hidden />
                {isVi ? "Đích tiếp theo" : "Next target"}
              </p>
              <span className="font-mono text-[11px] font-semibold tabular-nums text-muted">
                {division.isMaxRank ? "100%" : `${stepPct}%`}
              </span>
            </div>
            <p className={cn("mt-1 font-display text-[19px] leading-tight tabular-nums", nextVisual.text)}>
              {division.isMaxRank
                ? isVi
                  ? "Đỉnh Thách đấu"
                  : "Challenger Peak"
                : `${(division.xpToNextStep ?? 0).toLocaleString(locale)} XP → ${nextLabel}`}
            </p>
            <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-line/70">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${division.isMaxRank ? 100 : stepPct}%`,
                  backgroundColor: nextVisual.hex,
                }}
              />
            </div>
          </div>

          <div className="rounded-xl border border-line/80 bg-surface-2/45 px-3.5 py-2.5">
            <p className="label-xs flex items-center gap-1.5 text-muted">
              <Flame className="size-3 text-accent" aria-hidden />
              {isUnlimitedCap
                ? isVi
                  ? "XP đã kiếm hôm nay"
                  : "Earned today"
                : isVi
                  ? "Có thể kiếm hôm nay"
                  : "Earnable today"}
            </p>
            <p className="mt-1 font-display text-[19px] leading-tight tabular-nums text-ink">
              {isUnlimitedCap
                ? `+${challenges.dailyXp.toLocaleString(locale)} XP`
                : dailyRemainingCap && dailyRemainingCap > 0
                  ? `+${dailyRemainingCap.toLocaleString(locale)} XP`
                  : isVi
                    ? "Đã chạm trần ngày"
                    : "Daily cap reached"}
            </p>
            <p className="mt-0.5 text-[11px] text-muted tabular-nums">
              {isUnlimitedCap
                ? isVi
                  ? "Không giới hạn XP mỗi ngày"
                  : "Unlimited daily XP"
                : `${challenges.dailyXp}/${challenges.dailyCap} XP ${isVi ? "hôm nay" : "today"}`}
            </p>
          </div>

          <div className="rounded-xl border border-line/80 bg-surface-2/45 px-3.5 py-2.5">
            <p className="label-xs flex items-center gap-1.5 text-muted">
              <ListChecks className="size-3 text-accent" aria-hidden />
              {isVi ? "Kho thưởng đang mở" : "Open reward pool"}
            </p>
            <p className="mt-1 font-display text-[19px] leading-tight tabular-nums text-ink">
              +{availableBoardXp.toLocaleString(locale)} XP
            </p>
            <p className="mt-0.5 text-[11px] text-muted">
              {isVi ? "Từ nhiệm vụ ngày/tuần & Trùm" : "From daily/weekly quests & Boss"}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 lg:flex-col lg:items-stretch">
          <Link href="/focus" className={buttonVariants({ variant: "primary", size: "sm" })}>
            <Timer className="size-3.5" aria-hidden />
            {isVi ? "Tập trung kiếm XP" : "Focus for XP"}
          </Link>
          <Link href="/planner" className={buttonVariants({ variant: "outline", size: "sm" })}>
            {isVi ? "Mở kế hoạch hôm nay" : "Open today's plan"}
            <ArrowUpRight className="size-3.5" aria-hidden />
          </Link>
        </div>
      </div>
    </section>
  );
}
