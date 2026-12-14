import type { RankChallengeOverview } from "@focusgate/shared-contracts";
import { ArrowUpRight, Flame, Sparkles, Target } from "lucide-react";
import Link from "next/link";
import { Progress } from "@/components/ui/progress";
import { challengePercent } from "./rank-challenge-format";
import { rankChallengeTitle, rankDomainLabel, rankMetricUnit } from "./rank-labels";

/**
 * Goal-Gradient motivation strip on `/planner`.
 * Highlights the daily quest closest to completion + remaining daily XP cap
 * so checking off today's plan tasks feels directly rewarding.
 */
export function PlannerGoalRewardsBar({
  challenges,
  isVi,
}: {
  challenges: RankChallengeOverview;
  isVi: boolean;
}) {
  const dailyDone = challenges.daily.filter((q) => q.status === "completed").length;
  const dailyTotal = challenges.daily.length;
  const isUnlimitedCap = challenges.dailyCap <= 0;
  const remainingCap = isUnlimitedCap ? 0 : Math.max(0, challenges.dailyCap - challenges.dailyXp);

  // Pick the active daily quest closest to completion (Goal-Gradient effect).
  const spotlightQuest =
    challenges.daily
      .filter((q) => q.status === "active")
      .sort((a, b) => challengePercent(b.progress, b.target) - challengePercent(a.progress, a.target))[0] ??
    null;

  const spotlightPct = spotlightQuest
    ? challengePercent(spotlightQuest.progress, spotlightQuest.target)
    : 100;

  return (
    <section
      aria-label={isVi ? "Phần thưởng mục tiêu hôm nay" : "Today's goal rewards"}
      className="mt-4 rounded-2xl border border-line bg-surface/90 px-4 py-3.5 backdrop-blur-md sm:px-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1 font-semibold text-ink">
              <Sparkles className="size-3.5 text-accent" aria-hidden />
              {isVi ? "Phần thưởng kế hoạch hôm nay" : "Today's rank rewards"}
            </span>
            <span className="rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[10px] font-medium text-muted tabular-nums">
              {isVi ? "Nhiệm vụ ngày" : "Daily quests"} {dailyDone}/{dailyTotal}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[10px] font-medium text-ink-soft tabular-nums">
              <Flame className="size-3 text-accent" aria-hidden />
              {isUnlimitedCap
                ? isVi
                  ? `Hôm nay +${challenges.dailyXp} XP`
                  : `Today +${challenges.dailyXp} XP`
                : remainingCap > 0
                  ? isVi
                    ? `Còn +${remainingCap} XP hôm nay`
                    : `+${remainingCap} XP left today`
                  : isVi
                    ? "Đã đạt trần XP ngày"
                    : "Daily XP cap reached"}
            </span>
          </div>

          {spotlightQuest ? (
            <div className="mt-2 max-w-xl">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="flex min-w-0 items-center gap-1.5 text-ink-soft">
                  <Target className="size-3 shrink-0 text-accent" aria-hidden />
                  <span className="truncate font-medium text-ink">
                    {rankChallengeTitle(spotlightQuest.title, spotlightQuest.titleVi, isVi)}
                  </span>
                  <span className="text-muted">
                    ({rankDomainLabel(spotlightQuest.domain, isVi)})
                  </span>
                </span>
                <span className="shrink-0 text-[10.5px] font-medium tabular-nums text-accent">
                  {spotlightQuest.progress}/{spotlightQuest.target}{" "}
                  {rankMetricUnit(spotlightQuest.metric, isVi)} ({spotlightPct}%) · +{spotlightQuest.xpReward} XP
                </span>
              </div>
              <Progress
                value={spotlightPct}
                tone="accent"
                label={rankChallengeTitle(spotlightQuest.title, spotlightQuest.titleVi, isVi)}
                className="mt-1.5 h-1.5"
              />
            </div>
          ) : (
            <p className="mt-1.5 text-[11.5px] text-success">
              {isVi
                ? "Tuyệt vời! Bạn đã hoàn thành toàn bộ nhiệm vụ ngày hôm nay."
                : "Awesome! You completed every daily quest today."}
            </p>
          )}
        </div>

        <Link
          href="/rank"
          className="inline-flex shrink-0 items-center gap-1 text-[11.5px] font-medium text-accent hover:underline"
        >
          {isVi ? "Mở LIFE RANK" : "Open LIFE RANK"}
          <ArrowUpRight className="size-3.5" aria-hidden />
        </Link>
      </div>
    </section>
  );
}
