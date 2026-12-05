import type { RankTier } from "@focusgate/shared-contracts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RANK_TIERS } from "@/lib/domain/rank-config";
import { cn } from "@/lib/utils";
import { rankTierLabel } from "./rank-labels";
import { rankTierVisual } from "./rank-visuals";

/**
 * The ladder as configured in `rank-config.ts` (highest tier first). Thresholds
 * are read from the config, so retuning the ladder never needs a UI change.
 */
export function RankLadder({
  currentTier,
  isVi,
}: {
  currentTier: RankTier;
  isVi: boolean;
}) {
  const tiers = [...RANK_TIERS].reverse();

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>{isVi ? "Bảng xếp hạng" : "The ladder"}</CardTitle>
          <p className="mt-1 text-[12px] text-muted">
            {isVi ? "8 hạng, tính bằng XP mùa." : "Eight tiers, decided by season XP."}
          </p>
        </div>
      </CardHeader>
      <CardContent className="pt-4">
        <ol className="space-y-1">
          {tiers.map((tier) => {
            const visual = rankTierVisual(tier.tier);
            const current = tier.tier === currentTier;
            return (
              <li
                key={tier.tier}
                aria-current={current ? "true" : undefined}
                className={cn(
                  "flex items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-[12px] transition-colors",
                  current ? "bg-surface-2 font-semibold text-ink" : "text-ink-soft",
                )}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden
                    className={cn("size-2 shrink-0 rounded-full", current ? "" : "opacity-60")}
                    style={{ backgroundColor: visual.hex }}
                  />
                  <span className={cn("truncate", current && visual.text)}>
                    {rankTierLabel(tier.tier, isVi)}
                  </span>
                  {current ? (
                    <span className="shrink-0 rounded-full bg-accent-soft px-1.5 py-0.5 text-[9.5px] font-medium text-accent">
                      {isVi ? "Bạn" : "You"}
                    </span>
                  ) : null}
                </span>
                <span className="shrink-0 font-mono text-[10.5px] text-muted tabular-nums">
                  {tier.maxXp === null
                    ? `${tier.minXp.toLocaleString("en-US")}+`
                    : `${tier.minXp.toLocaleString("en-US")}–${tier.maxXp.toLocaleString("en-US")}`}
                </span>
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}
