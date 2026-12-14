import type { RankEquippedCosmetics, RankUnlock, RankUnlockType } from "@focusgate/shared-contracts";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { rankUnlockRarityLabel } from "./rank-labels";

const GROUPS: { type: RankUnlockType; en: string; vi: string }[] = [
  { type: "badge", en: "Badges", vi: "Huy hiệu" },
  { type: "title", en: "Titles", vi: "Danh hiệu" },
];

/**
 * The owned cosmetic inventory.
 *
 * Read-only: equipping happens in the picker, which calls the authenticated RPC.
 * An empty group is a real state (no cosmetics earned yet), not an error.
 */
export function RankUnlockInventory({
  unlocks,
  equipped,
  isVi,
}: {
  unlocks: RankUnlock[];
  equipped: RankEquippedCosmetics;
  isVi: boolean;
}) {
  return (
    <div className="space-y-4">
      {GROUPS.map((group) => {
        const items = unlocks.filter((unlock) => unlock.type === group.type);
        const equippedId = group.type === "badge" ? equipped.badgeId : equipped.titleId;

        return (
          <div key={group.type}>
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-[12px] font-semibold">{isVi ? group.vi : group.en}</h3>
              <span className="text-[10.5px] tabular-nums text-muted">{items.length}</span>
            </div>

            {items.length === 0 ? (
              <p className="mt-2 rounded-xl border border-dashed border-line bg-surface-2/30 px-3 py-4 text-[11px] leading-relaxed text-muted">
                {isVi
                  ? "Chưa sở hữu vật phẩm nào. Mở thành tựu để nhận."
                  : "Nothing owned yet. Unlock achievements to earn these."}
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {items.map((unlock) => {
                  const active = unlock.id === equippedId;
                  return (
                    <li
                      key={unlock.id}
                      className={cn(
                        "flex items-center gap-2.5 rounded-xl border px-3 py-2 transition-colors",
                        active
                          ? "border-accent/45 bg-accent-soft/55 shadow-xs"
                          : "border-line bg-surface hover:border-accent/30",
                      )}
                    >
                      <span
                        className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-[14px]"
                        style={{ color: unlock.color }}
                        aria-hidden
                      >
                        {unlock.icon}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12px] font-medium">
                          {isVi && unlock.titleVi ? unlock.titleVi : unlock.title}
                        </p>
                        <p className="truncate text-[10px] text-muted">
                          {rankUnlockRarityLabel(unlock.rarity, isVi)}
                        </p>
                      </div>
                      {active ? (
                        <span className="flex shrink-0 items-center gap-1 rounded-full border border-accent/40 bg-surface px-2 py-0.5 text-[9.5px] font-medium text-accent">
                          <Check className="size-3" aria-hidden />
                          {isVi ? "Đang dùng" : "Equipped"}
                        </span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}
