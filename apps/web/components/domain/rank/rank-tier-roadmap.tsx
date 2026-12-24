"use client";

import type { RankProgress, RankTier } from "@focusgate/shared-contracts";
import { Check, Compass, Lock, Sparkles } from "lucide-react";
import { useState } from "react";
import { RANK_TIERS } from "@/lib/domain/rank-config";
import { getRankDivisionProgress, getTierDivisionBands } from "@/lib/domain/rank-engine";
import { cn } from "@/lib/utils";
import { rankTierLabel, rankTierWithDivisionLabel } from "./rank-labels";
import { RankMedal, rankTierIndexOf, rankTierVisual } from "./rank-visuals";

/**
 * Interactive 10-tier TFT Prestige Roadmap (Iron -> Challenger).
 *
 * Lets users visually track their position on the full 10-tier journey right
 * below the Hero Card and click any future tier to preview its crest, exact
 * XP threshold, XP gap, and realistic pace estimate at the daily XP cap.
 */
export function RankTierRoadmap({
  rank,
  dailyCap,
  isVi,
}: {
  rank: RankProgress;
  dailyCap: number;
  isVi: boolean;
}) {
  const currentIndex = rankTierIndexOf(rank.tier);
  const currentDivision = getRankDivisionProgress(rank.xp);
  const defaultFocusTier: RankTier = rank.nextTier ?? rank.tier;
  const [selectedTier, setSelectedTier] = useState<RankTier>(defaultFocusTier);
  const locale = isVi ? "vi-VN" : "en-US";
  const safeCap = dailyCap > 0 ? dailyCap : 200;

  const selectedConfig =
    RANK_TIERS.find((item) => item.tier === selectedTier) ?? RANK_TIERS[currentIndex] ?? RANK_TIERS[0]!;
  const selectedIndex = rankTierIndexOf(selectedConfig.tier);
  const selectedVisual = rankTierVisual(selectedConfig.tier);
  const selectedBands = getTierDivisionBands(selectedConfig.tier, rank.xp);
  const selectedReached = selectedIndex < currentIndex;
  const selectedCurrent = selectedIndex === currentIndex;
  const selectedGap = Math.max(0, selectedConfig.minXp - rank.xp);
  const estimatedDays = selectedGap > 0 ? Math.ceil(selectedGap / safeCap) : 0;

  const progressAcrossTiers =
    RANK_TIERS.length > 1
      ? Math.min(100, Math.max(0, Math.round((currentIndex / (RANK_TIERS.length - 1)) * 100)))
      : 100;

  const tint = (hex: string, pct: number) => `color-mix(in srgb, ${hex} ${pct}%, transparent)`;

  return (
    <section
      aria-labelledby="rank-roadmap-heading"
      className="surface-card relative mt-4 overflow-hidden p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p
            id="rank-roadmap-heading"
            className="label-xs flex items-center gap-1.5 text-muted"
          >
            <Compass className="size-3.5 text-accent" aria-hidden />
            {isVi ? "Lộ trình 10 bậc rank" : "10-Tier Rank Roadmap"}
          </p>
          <p className="mt-0.5 text-[12px] text-muted">
            {isVi
              ? "Chọn bất kỳ bậc nào để xem huy hiệu, mốc XP và nhịp ngày dự kiến."
              : "Select any tier to preview its crest, XP threshold, and estimated climb pace."}
          </p>
        </div>
        <span className="rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-[10.5px] font-medium text-muted tabular-nums">
          {isVi
            ? `Đã chạm ${currentIndex + 1}/${RANK_TIERS.length} bậc`
            : `${currentIndex + 1}/${RANK_TIERS.length} tiers reached`}
        </span>
      </div>

      {/* Horizontal 10-tier rail */}
      <div
        className="relative mt-4 overflow-x-auto pb-2"
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") {
            e.preventDefault();
            const next = RANK_TIERS[Math.min(RANK_TIERS.length - 1, selectedIndex + 1)];
            if (next) setSelectedTier(next.tier);
          } else if (e.key === "ArrowLeft") {
            e.preventDefault();
            const prev = RANK_TIERS[Math.max(0, selectedIndex - 1)];
            if (prev) setSelectedTier(prev.tier);
          }
        }}
      >
        <div className="relative min-w-[680px] px-2 pt-1">
          {/* Background track + active fill */}
          <div
            aria-hidden
            className="pointer-events-none absolute top-[28px] right-7 left-7 h-0.5 rounded-full bg-line/80"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute top-[28px] left-7 h-0.5 rounded-full transition-all duration-500"
            style={{
              width: `calc((100% - 3.5rem) * ${progressAcrossTiers / 100})`,
              backgroundColor: rankTierVisual(rank.tier).hex,
            }}
          />

          <ol className="relative grid grid-cols-10 gap-1.5">
            {RANK_TIERS.map((tier, idx) => {
              const visual = rankTierVisual(tier.tier);
              const isCurrent = idx === currentIndex;
              const isReached = idx < currentIndex;
              const isNext = idx === currentIndex + 1;
              const isSelected = tier.tier === selectedConfig.tier;

              return (
                <li key={tier.tier} className="flex flex-col items-center">
                  <button
                    type="button"
                    onClick={() => setSelectedTier(tier.tier)}
                    aria-pressed={isSelected}
                    className={cn(
                      "group flex w-full flex-col items-center rounded-xl border px-1 py-1.5 transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                      isSelected
                        ? "border-accent/45 bg-surface-2/90 shadow-xs"
                        : "border-transparent hover:border-line hover:bg-surface-2/45",
                    )}
                    style={
                      isSelected
                        ? {
                            borderColor: tint(visual.hex, 50),
                            backgroundColor: tint(visual.hex, 10),
                          }
                        : undefined
                    }
                  >
                    <RankMedal
                      tier={tier.tier}
                      size={isCurrent ? 44 : 38}
                      state={isReached ? "reached" : isCurrent ? "current" : isNext ? "next" : "locked"}
                    />
                    <span
                      className={cn(
                        "mt-1.5 max-w-full truncate text-[10.5px] leading-tight",
                        isCurrent || isSelected
                          ? cn("font-semibold", visual.text)
                          : isReached
                            ? "font-medium text-ink-soft"
                            : "text-muted",
                      )}
                    >
                      {isCurrent
                        ? rankTierWithDivisionLabel(tier.tier, currentDivision.division, isVi)
                        : rankTierLabel(tier.tier, isVi)}
                    </span>
                    <span className="mt-0.5 font-mono text-[9px] text-muted tabular-nums">
                      {tier.minXp.toLocaleString("en-US")}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </div>

      {/* Interactive Prestige Preview Bar */}
      <div
        className="mt-3 rounded-2xl border px-4 py-3 transition-colors"
        style={{
          borderColor: tint(selectedVisual.hex, 34),
          backgroundImage: `linear-gradient(135deg, ${tint(selectedVisual.hex, 12)}, transparent 70%)`,
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3.5">
            <RankMedal
              tier={selectedConfig.tier}
              size={54}
              state={
                selectedReached
                  ? "reached"
                  : selectedCurrent
                    ? "current"
                    : selectedIndex === currentIndex + 1
                      ? "next"
                      : "locked"
              }
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className={cn("font-display text-[20px] leading-tight", selectedVisual.text)}>
                  {selectedCurrent
                    ? rankTierWithDivisionLabel(selectedConfig.tier, currentDivision.division, isVi)
                    : rankTierLabel(selectedConfig.tier, isVi)}
                </p>
                <span className="rounded-full border border-line/80 bg-surface/80 px-2 py-0.5 font-mono text-[10px] text-muted tabular-nums">
                  {selectedConfig.maxXp === null
                    ? `${selectedConfig.minXp.toLocaleString("en-US")}+ XP`
                    : `${selectedConfig.minXp.toLocaleString("en-US")}–${selectedConfig.maxXp.toLocaleString("en-US")} XP`}
                </span>
              </div>
              <p className="mt-0.5 text-[11.5px] text-ink-soft">
                {selectedCurrent ? (
                  isVi
                    ? "Bạn đang đứng tại bậc hạng này — giữ nhịp mỗi ngày để thăng đoàn IV → III → II → I."
                    : "You are standing on this tier — keep your pace to climb divisions IV → III → II → I."
                ) : selectedReached ? (
                  isVi
                    ? "Bạn đã chinh phục và vượt qua mốc hạng này trong mùa hiện tại."
                    : "You have already conquered and surpassed this tier this season."
                ) : isVi ? (
                  <>
                    Còn{" "}
                    <strong className={cn("font-semibold tabular-nums", selectedVisual.text)}>
                      {selectedGap.toLocaleString(locale)} XP
                    </strong>{" "}
                    nữa để chạm mốc{" "}
                    <span className="text-muted">
                      (≈ {estimatedDays} ngày nếu giữ nhịp {safeCap} XP/ngày)
                    </span>
                  </>
                ) : (
                  <>
                    <strong className={cn("font-semibold tabular-nums", selectedVisual.text)}>
                      {selectedGap.toLocaleString(locale)} XP
                    </strong>{" "}
                    away{" "}
                    <span className="text-muted">
                      (≈ {estimatedDays} day{estimatedDays === 1 ? "" : "s"} at {safeCap} XP/day pace)
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>

          <span
            className={cn(
              "inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[10.5px] font-medium",
              selectedCurrent
                ? cn(selectedVisual.border, selectedVisual.soft, selectedVisual.text)
                : selectedReached
                  ? "border-success/40 bg-success/10 text-success"
                  : "border-line bg-surface/80 text-muted",
            )}
          >
            {selectedCurrent ? (
              <>
                <Sparkles className="size-3" aria-hidden />
                {isVi ? "Bậc hiện tại" : "Current tier"}
              </>
            ) : selectedReached ? (
              <>
                <Check className="size-3" aria-hidden />
                {isVi ? "Đã chinh phục" : "Conquered"}
              </>
            ) : (
              <>
                <Lock className="size-3 opacity-75" aria-hidden />
                {isVi ? `Mục tiêu bậc ${selectedIndex + 1}/10` : `Goal tier ${selectedIndex + 1}/10`}
              </>
            )}
          </span>
        </div>

        {selectedBands.length > 0 ? (
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-line/50 pt-3 sm:grid-cols-4">
            {selectedBands.map((band) => (
              <div
                key={band.division}
                className={cn(
                  "rounded-xl border px-2.5 py-2 text-[11px]",
                  band.state === "current"
                    ? cn(selectedVisual.border, selectedVisual.soft)
                    : band.state === "reached"
                      ? "border-success/35 bg-success/8"
                      : "border-line/70 bg-surface/65",
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={cn(
                      "font-semibold",
                      band.state === "current"
                        ? selectedVisual.text
                        : band.state === "reached"
                          ? "text-success"
                          : "text-ink-soft",
                    )}
                  >
                    {rankTierWithDivisionLabel(selectedConfig.tier, band.division, isVi)}
                  </span>
                  {band.state === "reached" ? (
                    <Check className="size-3 text-success" aria-hidden />
                  ) : band.state === "current" ? (
                    <Sparkles className={cn("size-3", selectedVisual.text)} aria-hidden />
                  ) : null}
                </div>
                <p className="mt-0.5 font-mono text-[10px] text-muted tabular-nums">
                  {band.minXp.toLocaleString("en-US")}–{band.maxXp.toLocaleString("en-US")} XP
                </p>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}
