import type { RankProgress } from "@focusgate/shared-contracts";
import { Check, Lock } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { RANK_TIERS } from "@/lib/domain/rank-config";
import { getRankDivisionProgress } from "@/lib/domain/rank-engine";
import { cn } from "@/lib/utils";
import { rankTierLabel, rankTierWithDivisionLabel } from "./rank-labels";
import { RankMedal, rankTierIndexOf, rankTierVisual } from "./rank-visuals";

/**
 * The ladder as a milestone journey (highest tier first). Thresholds come from
 * `rank-config.ts`, so retuning the ladder never needs a UI change. Every gap
 * to a tier is `tier.minXp - rank.xp`, i.e. the same numbers the engine uses.
 */
export function RankLadder({
  rank,
  isVi,
}: {
  rank: RankProgress;
  isVi: boolean;
}) {
  const tiers = [...RANK_TIERS].reverse();
  const locale = isVi ? "vi-VN" : "en-US";
  const currentIndex = rankTierIndexOf(rank.tier);
  const currentDivision = getRankDivisionProgress(rank.xp);
  const peakXp = RANK_TIERS[RANK_TIERS.length - 1]?.minXp ?? 0;
  const percentToPeak =
    peakXp > 0 ? Math.min(100, Math.max(0, Math.round((rank.xp / peakXp) * 100))) : 100;
  const tint = (hex: string, percentValue: number) =>
    `color-mix(in srgb, ${hex} ${percentValue}%, transparent)`;

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>{isVi ? "Bảng xếp hạng" : "The ladder"}</CardTitle>
          <p className="mt-1 text-[12px] text-muted">
            {isVi
              ? `${RANK_TIERS.length} mốc, tính bằng XP mùa.`
              : `${RANK_TIERS.length} tiers, decided by season XP.`}
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[10.5px] font-medium text-muted tabular-nums">
          {rank.isMaxTier
            ? isVi
              ? "Đỉnh bảng"
              : "Peak"
            : isVi
              ? `${percentToPeak}% tới đỉnh`
              : `${percentToPeak}% to peak`}
        </span>
      </CardHeader>
      <CardContent className="pt-4">
        <ol>
          {tiers.map((tier, index) => {
            const visual = rankTierVisual(tier.tier);
            const tierIndex = rankTierIndexOf(tier.tier);
            const isCurrent = tierIndex === currentIndex;
            const isReached = tierIndex < currentIndex;
            const isNext = tierIndex === currentIndex + 1;
            const isApex =
              tier.tier === "master" || tier.tier === "grandmaster" || tier.tier === "challenger";
            const gap = Math.max(0, tier.minXp - rank.xp);
            const last = index === tiers.length - 1;

            return (
              <li
                key={tier.tier}
                aria-current={isCurrent ? "true" : undefined}
                className={cn(
                  "flex gap-3 transition-colors",
                  isCurrent && "-mx-2.5 rounded-2xl border px-2.5 py-2.5",
                )}
                style={
                  isCurrent
                    ? {
                        backgroundColor: tint(visual.hex, 9),
                        borderColor: tint(visual.hex, 26),
                      }
                    : undefined
                }
              >
                <div className="flex flex-col items-center">
                  <RankMedal
                    tier={tier.tier}
                    size={isCurrent ? 52 : 44}
                    state={isReached ? "reached" : isCurrent ? "current" : isNext ? "next" : "locked"}
                  />
                  {!last ? (
                    <span
                      aria-hidden
                      className="mt-1 w-px flex-1 rounded-full"
                      style={{
                        backgroundColor:
                          isReached || isCurrent ? tint(visual.hex, 40) : tint(visual.hex, 22),
                      }}
                    />
                  ) : null}
                </div>

                <div className={cn("min-w-0 flex-1", !last && (isCurrent ? "pb-1" : "pb-3.5"))}>
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                    <span
                      className={cn(
                        "min-w-0 truncate",
                        isCurrent
                          ? "text-[13.5px] font-semibold text-ink"
                          : isReached
                            ? "text-[12.5px] text-ink-soft"
                            : isApex
                              ? "text-[12.5px] font-medium"
                              : "text-[12.5px] text-muted",
                      )}
                    >
                      <span className={cn((isCurrent || isApex) && visual.text)}>
                        {isCurrent
                          ? rankTierWithDivisionLabel(tier.tier, currentDivision.division, isVi)
                          : rankTierLabel(tier.tier, isVi)}
                      </span>
                      {!isApex && !isCurrent ? (
                        <span className="ml-1.5 font-mono text-[9.5px] text-muted">IV–I</span>
                      ) : null}
                    </span>

                    {isCurrent ? (
                      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-accent-soft px-2 py-0.5 text-[9.5px] font-semibold tracking-[0.08em] text-accent uppercase">
                        <span className="size-1.5 animate-pulse rounded-full bg-accent" aria-hidden />
                        {isVi ? "Bạn" : "You"}
                      </span>
                    ) : isReached ? (
                      <span className="flex shrink-0 items-center gap-1 text-[10px] font-medium text-muted">
                        <Check className="size-3" aria-hidden />
                        {isVi ? "Đã đạt" : "Reached"}
                      </span>
                    ) : (
                      <span
                        className={cn(
                          "flex shrink-0 items-center gap-1 text-[10.5px] tabular-nums",
                          isNext ? cn("font-semibold", visual.text) : "text-muted",
                        )}
                      >
                        {isNext ? null : <Lock className="size-2.5 opacity-70" aria-hidden />}
                        {isVi ? `${gap.toLocaleString(locale)} XP nữa` : `${gap.toLocaleString(locale)} XP`}
                      </span>
                    )}
                  </div>

                  <p className="mt-0.5 font-mono text-[10px] text-muted tabular-nums">
                    {tier.maxXp === null
                      ? `${tier.minXp.toLocaleString("en-US")}+ XP`
                      : `${tier.minXp.toLocaleString("en-US")}–${tier.maxXp.toLocaleString("en-US")} XP`}
                  </p>

                  {isCurrent ? (
                    <div className="mt-2">
                      {rank.tierSpanXp === null || rank.isMaxTier ? (
                        <p className="text-[10.5px] text-muted">
                          {isVi
                            ? "Đỉnh bảng — không còn mốc cao hơn."
                            : "Peak tier — no milestone above."}
                        </p>
                      ) : (
                        <>
                          <Progress
                            value={rank.percentToNextTier}
                            label={isVi ? "Tiến độ mốc hiện tại" : "Current milestone progress"}
                            className="h-1.5"
                            indicatorStyle={{
                              background: visual.hex,
                              boxShadow: `0 0 10px ${tint(visual.hex, 55)}`,
                            }}
                          />
                          <p className="mt-1 flex flex-wrap items-center justify-between gap-x-2 text-[10px] text-muted tabular-nums">
                            <span>
                              {rank.tierXp.toLocaleString(locale)} /{" "}
                              {rank.tierSpanXp.toLocaleString(locale)} XP ({Math.round(rank.percentToNextTier)}%)
                            </span>
                            <span>
                              {isVi
                                ? `còn ${(rank.xpToNextTier ?? 0).toLocaleString(locale)} XP`
                                : `${(rank.xpToNextTier ?? 0).toLocaleString(locale)} XP left`}
                            </span>
                          </p>
                        </>
                      )}
                    </div>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}
