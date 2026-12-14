import type { RankOverview, RankUnlock } from "@focusgate/shared-contracts";
import { ArrowUpRight, Flame, Trophy } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { RANK_TIERS } from "@/lib/domain/rank-config";
import { getRankDivisionProgress } from "@/lib/domain/rank-engine";
import { cn } from "@/lib/utils";
import { rankTierWithDivisionLabel } from "./rank-labels";
import { RankTierProgress } from "./rank-tier-progress";
import { RankMedal, rankTierVisual } from "./rank-visuals";

/**
 * The rank hero: current tier, season XP, the distance to the next tier and a
 * preview of the milestone ahead.
 * Everything is read from `overview.rank`, which the engine derives from
 * `seasonXp`; the thresholds are never repeated here.
 */
export function RankHeroCard({
  overview,
  isVi,
  dailyXp,
  dailyCap,
  equippedBadge,
  equippedTitle,
}: {
  overview: RankOverview;
  isVi: boolean;
  dailyXp?: number;
  dailyCap?: number;
  equippedBadge?: RankUnlock | null;
  equippedTitle?: RankUnlock | null;
}) {
  const { rank, seasonXp, season } = overview;
  const division = getRankDivisionProgress(rank.xp);
  const visual = rankTierVisual(rank.tier);
  const nextStepTier = division.nextTier;
  const nextVisual = nextStepTier ? rankTierVisual(nextStepTier) : null;
  const tierLabel = rankTierWithDivisionLabel(rank.tier, division.division, isVi);
  const nextStepLabel = nextStepTier
    ? rankTierWithDivisionLabel(nextStepTier, division.nextDivision, isVi)
    : null;
  const locale = isVi ? "vi-VN" : "en-US";
  const percent = Math.min(100, Math.max(0, Math.round(division.percentToNextStep)));
  const totalTiers = RANK_TIERS.length;
  const peakXp = RANK_TIERS[totalTiers - 1]?.minXp ?? 0;
  const hasXp = seasonXp > 0;
  const isChallenger = rank.tier === "challenger";
  const tint = (hex: string, percentValue: number) =>
    `color-mix(in srgb, ${hex} ${percentValue}%, transparent)`;

  return (
    <section
      className="surface-card relative mt-6 overflow-hidden"
      style={
        isChallenger
          ? {
              borderColor: tint("#38BDF8", 42),
              boxShadow: `0 0 0 1px ${tint("#F59E0B", 22)}, 0 12px 32px -18px ${tint("#38BDF8", 35)}`,
            }
          : undefined
      }
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: [
            `radial-gradient(110% 150% at 6% -35%, ${tint(visual.hex, isChallenger ? 26 : 22)}, transparent 62%)`,
            isChallenger
              ? `radial-gradient(90% 145% at 96% -20%, ${tint("#38BDF8", 22)}, transparent 60%)`
              : nextVisual
                ? `radial-gradient(85% 140% at 98% -25%, ${tint(nextVisual.hex, 14)}, transparent 60%)`
                : "",
          ]
            .filter(Boolean)
            .join(", "),
        }}
      />

      <div className="relative grid gap-5 p-5 sm:p-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.92fr)_minmax(0,1fr)] lg:items-center lg:gap-8 lg:p-7">
        <div className="flex min-w-0 items-center gap-4 sm:gap-5">
          <RankMedal
            tier={rank.tier}
            size={104}
            state="current"
            progress={rank.isMaxTier ? 100 : percent}
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="label-xs text-muted">{isVi ? "Hạng hiện tại" : "Current rank"}</p>
              <span
                className={cn(
                  "rounded-full border px-2 py-0.5 text-[10px] font-medium tabular-nums",
                  visual.border,
                  visual.soft,
                  visual.text,
                )}
              >
                {isVi
                  ? `Mốc ${rank.tierIndex + 1}/${totalTiers}`
                  : `Tier ${rank.tierIndex + 1}/${totalTiers}`}
              </span>
            </div>
            <h2
              className={cn(
                "mt-1 font-display text-[36px] leading-[0.95] tracking-[-0.02em] sm:text-[44px]",
                visual.text,
              )}
            >
              {tierLabel}
            </h2>
            {division.bands.length > 0 ? (
              <div
                className="mt-2 flex items-center gap-1"
                aria-label={isVi ? "Các đoàn hạng IV đến I" : "Divisions IV to I"}
              >
                {division.bands.map((band) => (
                  <span
                    key={band.division}
                    title={
                      band.state === "current"
                        ? isVi
                          ? `Đoàn ${band.division} · Hiện tại`
                          : `Division ${band.division} · Current`
                        : band.state === "reached"
                          ? isVi
                            ? `Đoàn ${band.division} · Đã vượt qua`
                            : `Division ${band.division} · Cleared`
                          : isVi
                            ? `Đoàn ${band.division} · Chưa đạt`
                            : `Division ${band.division} · Upcoming`
                    }
                    className={cn(
                      "rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none tabular-nums",
                      band.state === "current"
                        ? cn(visual.border, visual.soft, visual.text)
                        : band.state === "reached"
                          ? "border-success/35 bg-success/10 text-success"
                          : "border-line/70 bg-surface-2/50 text-muted",
                    )}
                  >
                    {band.division}
                  </span>
                ))}
              </div>
            ) : null}
            {equippedBadge || equippedTitle ? (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                {equippedBadge ? (
                  <span
                    className="inline-flex items-center gap-1 rounded-full border border-line/80 bg-surface/80 px-2 py-0.5 font-medium"
                    style={{ color: equippedBadge.color }}
                  >
                    <span aria-hidden>{equippedBadge.icon}</span>
                    {isVi && equippedBadge.titleVi ? equippedBadge.titleVi : equippedBadge.title}
                  </span>
                ) : null}
                {equippedTitle ? (
                  <span className="inline-flex items-center rounded-full border border-line/80 bg-surface/75 px-2 py-0.5 text-ink-soft">
                    {isVi && equippedTitle.titleVi ? equippedTitle.titleVi : equippedTitle.title}
                  </span>
                ) : null}
              </div>
            ) : null}
            <p className="mt-2 text-[11.5px] leading-relaxed text-ink-soft">
              {division.isMaxRank || division.divisionSpanXp === null
                ? isVi
                  ? `${peakXp.toLocaleString(locale)} XP — mốc cao nhất của bảng.`
                  : `${peakXp.toLocaleString(locale)} XP — the top of the ladder.`
                : isVi
                  ? `${division.xpIntoDivision.toLocaleString(locale)} / ${division.divisionSpanXp.toLocaleString(locale)} XP trong bậc ${tierLabel}`
                  : `${division.xpIntoDivision.toLocaleString(locale)} / ${division.divisionSpanXp.toLocaleString(locale)} XP in ${tierLabel}`}
            </p>
          </div>
        </div>

        {nextStepTier && nextVisual && nextStepLabel ? (
          <div
            className={cn(
              "order-3 rounded-2xl border bg-surface/65 px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] backdrop-blur-[2px] lg:order-2 lg:h-full lg:px-4 lg:py-4",
              nextVisual.border,
            )}
            style={{
              backgroundImage: `linear-gradient(150deg, ${tint(nextVisual.hex, 15)}, ${tint(
                nextVisual.hex,
                3,
              )})`,
            }}
          >
            <div className="flex items-center gap-3">
              <RankMedal tier={nextStepTier} size={46} state="next" />
              <div className="min-w-0">
                <p className="label-xs text-muted">
                  {isVi ? "Mốc tiếp theo" : "Next milestone"}
                </p>
                <p
                  className={cn(
                    "mt-0.5 truncate font-display text-[20px] leading-tight",
                    nextVisual.text,
                  )}
                >
                  {nextStepLabel}
                </p>
              </div>
              <span className="ml-auto shrink-0 rounded-full border border-line/80 bg-surface/85 px-2.5 py-0.5 font-mono text-[10px] font-medium text-ink-soft tabular-nums">
                {(division.nextMinXp ?? 0).toLocaleString(locale)} XP
              </span>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11.5px] leading-relaxed text-ink-soft">
                {isVi ? (
                  <>
                    Còn{" "}
                    <strong className={cn("font-semibold tabular-nums", nextVisual.text)}>
                      {(division.xpToNextStep ?? 0).toLocaleString(locale)} XP
                    </strong>{" "}
                    nữa để thăng hạng.
                  </>
                ) : (
                  <>
                    <strong className={cn("font-semibold tabular-nums", nextVisual.text)}>
                      {(division.xpToNextStep ?? 0).toLocaleString(locale)} XP
                    </strong>{" "}
                    to promote.
                  </>
                )}
              </p>
              <Link
                href="/focus"
                className="inline-flex items-center gap-1 rounded-full border border-line/80 bg-surface/85 px-2.5 py-0.5 text-[10.5px] font-semibold text-ink transition-colors hover:border-accent/50 hover:text-accent"
              >
                {isVi ? "⚡ Leo hạng ngay" : "⚡ Climb now"}
                <ArrowUpRight className="size-3" aria-hidden />
              </Link>
            </div>
          </div>
        ) : (
          <div
            className={cn(
              "order-3 flex items-center gap-3 rounded-2xl border bg-surface/65 px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] backdrop-blur-[2px] lg:order-2 lg:h-full lg:px-4 lg:py-4",
              visual.border,
            )}
            style={{
              backgroundImage: isChallenger
                ? `linear-gradient(145deg, ${tint("#F59E0B", 16)}, ${tint("#38BDF8", 12)})`
                : `linear-gradient(150deg, ${tint(visual.hex, 16)}, ${tint(visual.hex, 3)})`,
            }}
          >
            <span
              className={cn(
                "flex size-11 shrink-0 items-center justify-center rounded-full border",
                visual.border,
                visual.soft,
                visual.text,
              )}
            >
              <Trophy className="size-5" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="label-xs text-muted">{isVi ? "Đỉnh bảng" : "Peak"}</p>
              <p className={cn("mt-0.5 font-display text-[18px] leading-tight", visual.text)}>
                {isVi ? "Không còn mốc cao hơn" : "No tier above"}
              </p>
              <p className="mt-1 text-[10.5px] text-ink-soft">
                {isVi ? "Giữ vị trí này tới hết mùa." : "Hold it until the season ends."}
              </p>
            </div>
          </div>
        )}

        <div className="order-2 w-full lg:order-3">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="label-xs text-muted">{isVi ? "XP mùa này" : "Season XP"}</p>
              <p className="mt-1.5 font-display text-[40px] leading-none tracking-[-0.02em] tabular-nums">
                {seasonXp.toLocaleString(locale)}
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
              {division.isMaxRank
                ? isVi
                  ? "Hạng tối đa"
                  : "Max tier"
                : `${division.xpIntoDivision.toLocaleString("en-US")} / ${(
                    division.divisionSpanXp ?? 0
                  ).toLocaleString("en-US")} XP`}
            </span>
          </div>

          <div className="mt-4">
            <RankTierProgress
              percent={division.percentToNextStep}
              xpToNextTier={division.xpToNextStep}
              nextTier={nextStepTier}
              nextLabel={nextStepLabel}
              isVi={isVi}
              hex={visual.hex}
            />
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-muted">
            {season ? (
              <p>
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
            ) : (
              <span />
            )}
            {typeof dailyXp === "number" ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-line/80 bg-surface/75 px-2 py-0.5 font-medium text-ink-soft tabular-nums">
                <Flame className="size-3 text-accent" aria-hidden />
                {typeof dailyCap === "number" && dailyCap > 0
                  ? `${isVi ? "Hôm nay" : "Today"} ${dailyXp}/${dailyCap} XP`
                  : `${isVi ? "Hôm nay" : "Today"} +${dailyXp.toLocaleString(locale)} XP`}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {!hasXp ? (
        <div className="relative mx-5 mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-line bg-surface/70 px-4 py-3 sm:mx-6 sm:mb-6">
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
