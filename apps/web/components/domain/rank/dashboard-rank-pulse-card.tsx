import type { RankChallengeOverview, RankOverview } from "@focusgate/shared-contracts";
import { ArrowUpRight, Flame, Swords } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Progress } from "@/components/ui/progress";
import { getRankDivisionProgress } from "@/lib/domain/rank-engine";
import { cn } from "@/lib/utils";
import { challengePercent } from "./rank-challenge-format";
import { rankChallengeTitle, rankDomainLabel, rankTierWithDivisionLabel } from "./rank-labels";
import { RankMedal, rankTierVisual } from "./rank-visuals";

/**
 * Compact LIFE RANK & Season Boss motivation strip on the main Dashboard (`/`).
 * Keeps rank climb and boss HP visible every morning without leaving Home.
 */
export function DashboardRankPulseCard({
  overview,
  challenges,
  isVi,
}: {
  overview: RankOverview;
  challenges: RankChallengeOverview | null;
  isVi: boolean;
}) {
  const { rank } = overview;
  const division = getRankDivisionProgress(rank.xp);
  const visual = rankTierVisual(rank.tier);
  const tierLabel = rankTierWithDivisionLabel(rank.tier, division.division, isVi);
  const nextLabel = division.nextTier
    ? rankTierWithDivisionLabel(division.nextTier, division.nextDivision, isVi)
    : null;
  const locale = isVi ? "vi-VN" : "en-US";
  const percent = Math.min(100, Math.max(0, Math.round(division.percentToNextStep)));
  const boss = challenges?.boss ?? null;
  const bossPercent = boss ? challengePercent(boss.progress, boss.target) : 0;
  const bossRemaining = boss ? Math.max(0, boss.target - boss.progress) : 0;
  const dailyDone = challenges ? challenges.daily.filter((q) => q.status === "completed").length : 0;
  const dailyTotal = challenges?.daily.length ?? 0;
  const isUnlimitedCap = (challenges?.dailyCap ?? 0) <= 0;
  const dailyRemainingCap =
    challenges && !isUnlimitedCap ? Math.max(0, challenges.dailyCap - challenges.dailyXp) : 0;

  return (
    <section
      aria-label={isVi ? "Nhịp leo hạng & Trùm mùa" : "Rank & Season Boss pulse"}
      className="surface-card relative mt-4 overflow-hidden p-4 sm:p-5"
      style={{
        backgroundImage: `radial-gradient(85% 130% at 0% 0%, color-mix(in srgb, ${visual.hex} 12%, transparent), transparent 58%)`,
      }}
    >
      <div className="relative grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1.15fr)_auto] lg:items-center">
        {/* Column 1: Current Rank + Progress */}
        <Link
          href="/rank"
          className="group flex min-w-0 items-center gap-3.5 rounded-xl p-1 -m-1 transition-colors hover:bg-surface-2/45"
        >
          <RankMedal
            tier={rank.tier}
            size={52}
            state="current"
            progress={rank.isMaxTier ? 100 : percent}
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <p className="label-xs text-muted">LIFE RANK</p>
                <span
                  className={cn(
                    "rounded-full border px-1.5 py-px font-mono text-[9.5px] font-semibold tabular-nums",
                    visual.border,
                    visual.soft,
                    visual.text,
                  )}
                >
                  {rank.isMaxTier ? "100%" : `${percent}%`}
                </span>
              </div>
              <span className="text-[10.5px] font-medium tabular-nums text-muted">
                {overview.seasonXp.toLocaleString(locale)} XP
              </span>
            </div>
            <p className={cn("mt-0.5 truncate font-display text-[20px] leading-tight", visual.text)}>
              {tierLabel}
            </p>
            <div className="mt-1.5 flex items-center gap-2">
              <Progress
                value={rank.isMaxTier ? 100 : percent}
                label={isVi ? "Tiến độ lên hạng" : "Rank progress"}
                className="h-1.5 flex-1"
                indicatorStyle={{ background: visual.hex }}
              />
              <span className="shrink-0 text-[10px] tabular-nums text-muted">
                {division.isMaxRank || !nextLabel
                  ? isVi
                    ? "Đỉnh bảng"
                    : "Peak"
                  : isVi
                    ? `-${(division.xpToNextStep ?? 0).toLocaleString(locale)} XP → ${nextLabel}`
                    : `${(division.xpToNextStep ?? 0).toLocaleString(locale)} XP → ${nextLabel}`}
              </span>
            </div>
          </div>
        </Link>

        {/* Column 2: Season Boss Baron HP */}
        {boss ? (
          <Link
            href="/focus"
            className="group flex min-w-0 items-center gap-3 rounded-xl border border-line/70 bg-surface-2/40 px-3 py-2.5 transition-colors hover:border-danger/35 hover:bg-surface-2/70"
          >
            <div className="relative size-11 shrink-0 overflow-hidden rounded-full border border-danger/35 bg-surface">
              <Image
                src="/rank/boss.jpg"
                alt={rankChallengeTitle(boss.title, boss.titleVi, isVi)}
                fill
                sizes="44px"
                unoptimized
                draggable={false}
                className="object-cover object-[68%_38%] select-none"
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-[12px] font-semibold text-ink">
                  <Swords className="mr-1 inline size-3 text-danger" aria-hidden />
                  {rankChallengeTitle(boss.title, boss.titleVi, isVi)}
                </p>
                <span className="shrink-0 rounded-full border border-danger/30 bg-danger/10 px-1.5 py-px text-[9.5px] font-medium text-danger">
                  {rankDomainLabel(boss.domain, isVi)} ×1.5
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <Progress
                  value={bossPercent}
                  tone={boss.status === "defeated" ? "success" : "accent"}
                  label={isVi ? "Máu Trùm mùa" : "Season Boss HP"}
                  className="h-1.5 flex-1"
                />
                <span className="shrink-0 text-[10px] tabular-nums text-muted">
                  {boss.status === "defeated"
                    ? isVi
                      ? "Đã hạ"
                      : "Defeated"
                    : isVi
                      ? `Còn ${bossRemaining}p · ~${Math.max(1, Math.ceil(bossRemaining / 25))} phiên`
                      : `${bossRemaining}m left · ~${Math.max(1, Math.ceil(bossRemaining / 25))} sprints`}
                </span>
              </div>
            </div>
          </Link>
        ) : null}

        {/* Column 3: Daily Quests & XP Cap + Quick Link */}
        <div className="flex flex-wrap items-center justify-between gap-3 lg:flex-col lg:items-end lg:gap-1.5">
          {challenges ? (
            <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] tabular-nums">
              <span className="rounded-full border border-line bg-surface-2 px-2 py-0.5 font-medium text-ink-soft">
                {isVi ? "NV ngày" : "Daily"} {dailyDone}/{dailyTotal}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2 py-0.5 font-medium text-ink-soft">
                <Flame className="size-3 text-accent" aria-hidden />
                {isUnlimitedCap
                  ? isVi
                    ? `Hôm nay +${challenges.dailyXp} XP`
                    : `Today +${challenges.dailyXp} XP`
                  : dailyRemainingCap > 0
                    ? isVi
                      ? `Còn +${dailyRemainingCap} XP`
                      : `+${dailyRemainingCap} XP left`
                    : isVi
                      ? "Đủ trần ngày"
                      : "Cap met"}
              </span>
            </div>
          ) : null}
          <Link
            href="/rank"
            className="inline-flex items-center gap-1 text-[11.5px] font-medium text-accent transition-opacity hover:opacity-80"
          >
            {isVi ? "Xem bảng xếp hạng" : "Open LIFE RANK"}
            <ArrowUpRight className="size-3.5" aria-hidden />
          </Link>
        </div>
      </div>
    </section>
  );
}
