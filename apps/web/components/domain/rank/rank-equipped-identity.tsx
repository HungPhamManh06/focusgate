import type { RankEquippedCosmetics, RankUnlock } from "@focusgate/shared-contracts";
import { cn } from "@/lib/utils";
import { rankUnlockRarityLabel, rankUnlockTypeLabel } from "./rank-labels";

/**
 * The user's current profile identity: equipped title and badge.
 *
 * Purely presentational — the equipped ids come from the server, and the
 * inventory is the only place they can be changed.
 */
export function RankEquippedIdentity({
  unlocks,
  equipped,
  isVi,
}: {
  unlocks: RankUnlock[];
  equipped: RankEquippedCosmetics;
  isVi: boolean;
}) {
  const badge = unlocks.find((unlock) => unlock.id === equipped.badgeId) ?? null;
  const title = unlocks.find((unlock) => unlock.id === equipped.titleId) ?? null;
  const hasIdentity = badge !== null || title !== null;

  return (
    <div className="rounded-[16px] border border-line bg-surface-2/40 p-4">
      <p className="label-xs text-muted">{isVi ? "Danh tính của bạn" : "Your identity"}</p>

      <div className="mt-3 flex items-center gap-3">
        <span
          className="flex size-12 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-[20px]"
          style={
            badge
              ? {
                  color: badge.color,
                  borderColor: `color-mix(in srgb, ${badge.color} 55%, transparent)`,
                  boxShadow: `0 0 12px -3px color-mix(in srgb, ${badge.color} 45%, transparent)`,
                }
              : undefined
          }
          title={badge ? (isVi && badge.titleVi ? badge.titleVi : badge.title) : undefined}
          aria-hidden
        >
          {badge ? badge.icon : "·"}
        </span>
        <div className="min-w-0">
          <p
            className={cn(
              "truncate font-display text-[17px] leading-tight",
              hasIdentity ? "text-ink" : "text-muted",
            )}
          >
            {title ? (isVi && title.titleVi ? title.titleVi : title.title) : isVi ? "Chưa có danh hiệu" : "No title equipped"}
          </p>
          <p className="mt-0.5 truncate text-[10.5px] text-muted">
            {badge
              ? `${rankUnlockTypeLabel(badge.type, isVi)} · ${rankUnlockRarityLabel(badge.rarity, isVi)}`
              : isVi
                ? "Chưa đeo huy hiệu"
                : "No badge equipped"}
          </p>
        </div>
      </div>
    </div>
  );
}
