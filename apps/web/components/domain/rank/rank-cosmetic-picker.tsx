"use client";

import { useState, useTransition } from "react";
import type {
  RankEquippedCosmetics,
  RankEquipSlot,
  RankUnlock,
  RankUnlockType,
} from "@focusgate/shared-contracts";
import { Loader2 } from "lucide-react";
import { equipRankUnlockAction } from "@/lib/actions/rank";
import { cn } from "@/lib/utils";

const SLOTS: { slot: RankEquipSlot; en: string; vi: string }[] = [
  { slot: "badge", en: "Badge slot", vi: "Ô huy hiệu" },
  { slot: "title", en: "Title slot", vi: "Ô danh hiệu" },
];

/**
 * Equip / unequip controls.
 *
 * Every button calls the authenticated server action; nothing is written to
 * local state until the server answers, so a failed equip never looks applied.
 * The selected chip is derived from `equipped`, which the server re-renders
 * after the action revalidates the route.
 */
export function RankCosmeticPicker({
  unlocks,
  equipped,
  isVi,
  locale,
}: {
  unlocks: RankUnlock[];
  equipped: RankEquippedCosmetics;
  isVi: boolean;
  locale: "en" | "vi";
}) {
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(
    null,
  );
  const [pendingSlot, setPendingSlot] = useState<RankEquipSlot | null>(null);

  function choose(unlockId: string | null, slot: RankEquipSlot) {
    setFeedback(null);
    setPendingSlot(slot);
    startTransition(async () => {
      const result = await equipRankUnlockAction(unlockId, slot, locale);
      setPendingSlot(null);
      if (result.error) setFeedback({ tone: "error", text: result.error });
      else if (result.success) setFeedback({ tone: "success", text: result.success });
    });
  }

  const ownedFor = (type: RankUnlockType) => unlocks.filter((unlock) => unlock.type === type);

  return (
    <div className="space-y-4">
      {SLOTS.map(({ slot, en, vi }) => {
        const items = ownedFor(slot);
        const equippedId = slot === "badge" ? equipped.badgeId : equipped.titleId;
        const busy = pending && pendingSlot === slot;

        return (
          <fieldset key={slot} className="min-w-0" aria-busy={busy}>
            <legend className="text-[12px] font-semibold">
              {isVi ? vi : en}{" "}
              <span className="font-mono text-[10.5px] font-normal tabular-nums text-muted">
                ({items.length})
              </span>
            </legend>

            <div className="mt-2 flex flex-wrap gap-1.5">
              <button
                type="button"
                aria-pressed={equippedId === null}
                disabled={pending || items.length === 0}
                onClick={() => choose(null, slot)}
                className={cn(
                  "inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 text-[11.5px] font-medium transition-all active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50",
                  equippedId === null
                    ? "border-accent/40 bg-accent-soft text-accent"
                    : "border-line bg-surface text-muted hover:border-accent/30 hover:text-ink",
                )}
              >
                {isVi ? "Không dùng" : "None"}
              </button>

              {items.map((unlock) => {
                const active = unlock.id === equippedId;
                return (
                  <button
                    key={unlock.id}
                    type="button"
                    aria-pressed={active}
                    disabled={pending}
                    onClick={() => choose(unlock.id, slot)}
                    className={cn(
                      "inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-xl border px-3 text-[11.5px] font-medium transition-all active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60",
                      active
                        ? "border-accent/40 bg-accent-soft text-accent"
                        : "border-line bg-surface text-ink-soft hover:border-accent/30 hover:text-ink",
                    )}
                  >
                    <span aria-hidden style={{ color: unlock.color }}>
                      {unlock.icon}
                    </span>
                    <span className="truncate">
                      {isVi && unlock.titleVi ? unlock.titleVi : unlock.title}
                    </span>
                  </button>
                );
              })}

              {busy ? (
                <span className="inline-flex items-center gap-1 px-1 text-[10.5px] text-muted">
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                  {isVi ? "Đang lưu…" : "Saving…"}
                </span>
              ) : null}
            </div>

            {/* An empty slot is a real state, not an error: say why the buttons
                are disabled instead of leaving a lone greyed-out "None". */}
            {items.length === 0 ? (
              <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
                {isVi
                  ? "Chưa sở hữu vật phẩm nào cho ô này. Mở thành tựu để nhận."
                  : "Nothing owned for this slot yet. Unlock achievements to earn one."}
              </p>
            ) : null}
          </fieldset>
        );
      })}

      <p
        role={feedback?.tone === "error" ? "alert" : "status"}
        aria-live={feedback?.tone === "error" ? "assertive" : "polite"}
        className={cn(
          "min-h-4 text-[11px]",
          feedback?.tone === "error" ? "text-danger" : "text-success",
        )}
      >
        {feedback?.text ?? ""}
      </p>
    </div>
  );
}
