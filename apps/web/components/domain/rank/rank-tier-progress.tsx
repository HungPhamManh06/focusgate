import type { RankTier } from "@focusgate/shared-contracts";
import { Progress } from "@/components/ui/progress";
import { rankTierLabel } from "./rank-labels";

/**
 * Progress bar towards the next tier. Percent and the missing XP both come from
 * the engine (`RankProgress` / `RankDomainStat`), never from a local formula.
 * `nextTier === null` is Grandmaster: the bar is full and the caption says why.
 * `hex` only tints the fill with the tier colour; it never changes the value.
 */
export function RankTierProgress({
  percent,
  xpToNextTier,
  nextTier,
  nextLabel,
  isVi,
  label,
  hex,
}: {
  percent: number;
  xpToNextTier: number | null;
  nextTier: RankTier | null;
  nextLabel?: string | null;
  isVi: boolean;
  label?: string;
  hex?: string;
}) {
  const safePercent = Math.min(100, Math.max(0, Math.round(percent)));
  const resolvedNextLabel = nextLabel ?? (nextTier ? rankTierLabel(nextTier, isVi) : null);

  return (
    <div>
      <Progress
        value={safePercent}
        label={label ?? (isVi ? "Tiến độ hạng" : "Rank progress")}
        className="h-2"
        indicatorStyle={
          hex
            ? {
                background: hex,
                boxShadow: `0 0 10px color-mix(in srgb, ${hex} 60%, transparent)`,
              }
            : undefined
        }
      />
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[10.5px] text-muted">
        <span className="inline-flex items-center gap-1.5 tabular-nums">
          {safePercent}%
          {safePercent >= 90 && safePercent < 100 && xpToNextTier !== null ? (
            <span className="rounded-full border border-success/35 bg-success/10 px-1.5 py-px text-[9.5px] font-semibold text-success">
              {isVi ? "Sắp thăng hạng!" : "Almost there!"}
            </span>
          ) : null}
        </span>
        <span className="tabular-nums">
          {resolvedNextLabel === null || xpToNextTier === null
            ? isVi
              ? "Đỉnh bảng — không còn hạng cao hơn"
              : "Peak tier — no rank above"
            : isVi
              ? `Còn ${xpToNextTier.toLocaleString("vi-VN")} XP → ${resolvedNextLabel}`
              : `${xpToNextTier.toLocaleString("en-US")} XP → ${resolvedNextLabel}`}
        </span>
      </div>
    </div>
  );
}
