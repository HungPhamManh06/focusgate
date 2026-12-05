import type { RankOverview } from "@focusgate/shared-contracts";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { getRankTierConfig } from "@/lib/domain/rank-config";
import { cn } from "@/lib/utils";
import { rankTierLabel } from "./rank-labels";
import { RankTierProgress } from "./rank-tier-progress";
import { RankEmblem, rankTierVisual } from "./rank-visuals";

/**
 * The rank hero: current tier, season XP and the distance to the next tier.
 * Everything is read from `overview.rank`, which the engine derives from
 * `seasonXp`; the thresholds are never repeated here.
 */
export function RankHeroCard({
  overview,
  isVi,
}: {
  overview: RankOverview;
  isVi: boolean;
}) {
  const { rank, seasonXp, season } = overview;
  const tier = getRankTierConfig(rank.tier);
  const visual = rankTierVisual(rank.tier);
  const nextTierLabel = rank.nextTier ? rankTierLabel(rank.nextTier, isVi) : null;
  const hasXp = seasonXp > 0;

  return (
    <section className="surface-card relative mt-6 overflow-hidden p-5 sm:p-7">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: `radial-gradient(115% 140% at 10% -20%, ${visual.hex}33, transparent 62%)`,
        }}
      />

      <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between lg:gap-10">
        <div className="flex min-w-0 items-center gap-4 sm:gap-5">
          <RankEmblem tier={rank.tier} size={76} />
          <div className="min-w-0">
            <p className="label-xs text-muted">{isVi ? "Hạng hiện tại" : "Current rank"}</p>
            <h2
              className={cn(
                "mt-1 font-display text-[38px] leading-[0.95] tracking-[-0.02em] sm:text-[46px]",
                visual.text,
              )}
            >
              {tier.label}
            </h2>
            <p className="mt-2 text-[12px] leading-relaxed text-ink-soft">
              {rank.isMaxTier
                ? isVi
                  ? "Bạn đã ở đỉnh bảng xếp hạng."
                  : "You are at the peak of the ladder."
                : nextTierLabel
                  ? isVi
                    ? `Còn ${(rank.xpToNextTier ?? 0).toLocaleString("vi-VN")} XP để lên ${nextTierLabel}.`
                    : `${(rank.xpToNextTier ?? 0).toLocaleString("en-US")} XP to ${nextTierLabel}.`
                  : null}
            </p>
          </div>
        </div>

        <div className="w-full shrink-0 lg:max-w-[340px]">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="label-xs text-muted">{isVi ? "XP mùa này" : "Season XP"}</p>
              <p className="mt-1.5 font-display text-[40px] leading-none tracking-[-0.02em] tabular-nums">
                {seasonXp.toLocaleString(isVi ? "vi-VN" : "en-US")}
              </p>
            </div>
            <span
              className={cn(
                "shrink-0 rounded-full border px-2.5 py-1 text-[10.5px] font-medium tabular-nums",
                visual.border,
                visual.soft,
                visual.text,
              )}
            >
              {rank.isMaxTier
                ? isVi
                  ? "Hạng tối đa"
                  : "Max tier"
                : `${rank.tierXp.toLocaleString("en-US")} / ${(rank.tierSpanXp ?? 0).toLocaleString("en-US")} XP`}
            </span>
          </div>

          <div className="mt-4">
            <RankTierProgress
              percent={rank.percentToNextTier}
              xpToNextTier={rank.xpToNextTier}
              nextTier={rank.nextTier}
              isVi={isVi}
            />
          </div>

          {season ? (
            <p className="mt-2 text-[10.5px] text-muted">
              {season.seasonNumber
                ? isVi
                  ? `Mùa ${season.seasonNumber}`
                  : `Season ${season.seasonNumber}`
                : season.label}
              {" · "}
              {isVi
                ? `còn ${season.remainingDays} ngày`
                : `${season.remainingDays} day${season.remainingDays === 1 ? "" : "s"} left`}
            </p>
          ) : null}
        </div>
      </div>

      {!hasXp ? (
        <div className="relative mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-line bg-surface/70 px-4 py-3">
          <p className="text-[11.5px] leading-relaxed text-muted">
            {isVi
              ? "Mùa này chưa có XP. Hoàn thành nhiệm vụ trong kế hoạch hôm nay để bắt đầu leo hạng."
              : "No XP this season yet. Complete a task in today's plan to start climbing."}
          </p>
          <Link href="/tasks" className={buttonVariants({ variant: "subtle", size: "sm" })}>
            {isVi ? "Mở nhiệm vụ" : "Open tasks"} <ArrowUpRight className="size-3" />
          </Link>
        </div>
      ) : null}
    </section>
  );
}
