"use client";

import { Box, Coins, Crown, Diamond, Gift, Shield, Sparkles, X, Zap, type LucideIcon } from "lucide-react";
import { useState } from "react";
import {
  openLootCrate,
  saveGameLoopState,
  type GameLoopState,
  type LootRarity,
  type OpenedLootReward,
  type UnopenedLootCrate,
} from "@/lib/domain/game-loop-engine";
import { playLootRevealSfx } from "@/lib/domain/gate-sfx";
import { claimActivityCoinsOnServer } from "@/lib/domain/coin-wallet-client";
import { DialogShell } from "@/components/ui/dialog-shell";
import { cn } from "@/lib/utils";

const RARITY_STYLES: Record<
  LootRarity,
  {
    labelVi: string;
    labelEn: string;
    border: string;
    glow: string;
    badge: string;
    icon: LucideIcon;
  }
> = {
  common: {
    labelVi: "Hòm Thường",
    labelEn: "Common Crate",
    border: "border-slate-400/50",
    glow: "from-slate-500/20 via-surface to-surface",
    badge: "bg-slate-500/20 text-slate-300",
    icon: Box,
  },
  rare: {
    labelVi: "Hòm Hiếm",
    labelEn: "Rare Crate",
    border: "border-sky-400/60",
    glow: "from-sky-500/25 via-surface to-surface",
    badge: "bg-sky-500/20 text-sky-300",
    icon: Diamond,
  },
  epic: {
    labelVi: "Hòm Sử Thi",
    labelEn: "Epic Crate",
    border: "border-purple-400/70",
    glow: "from-purple-500/30 via-surface to-surface",
    badge: "bg-purple-500/20 text-purple-300",
    icon: Sparkles,
  },
  legendary: {
    labelVi: "Hòm Huyền Thoại",
    labelEn: "Legendary Crate",
    border: "border-amber-400/80",
    glow: "from-amber-500/35 via-surface to-surface",
    badge: "bg-amber-500/25 text-amber-300",
    icon: Crown,
  },
};

export function LootCrateModal({
  crate,
  state,
  isVi,
  onClose,
  onStateChange,
}: {
  crate: UnopenedLootCrate | null;
  state: GameLoopState;
  isVi: boolean;
  onClose: () => void;
  onStateChange: (next: GameLoopState) => void;
}) {
  const [shaking, setShaking] = useState(false);
  const [revealed, setRevealed] = useState<OpenedLootReward | null>(null);

  if (!crate) return null;
  const style = RARITY_STYLES[crate.rarity];

  function handleCrackOpen() {
    if (!crate || shaking || revealed) return;
    setShaking(true);
    window.setTimeout(() => {
      const res = openLootCrate(state, crate.id);
      if (res.reward) {
        saveGameLoopState(res.state);
        onStateChange(res.state);
        setRevealed(res.reward);
        playLootRevealSfx(res.reward.rarity);
        const todayIso = new Date().toISOString().slice(0, 10);
        void claimActivityCoinsOnServer({
          reason: "crate_open",
          refId: crate.id,
          idempotencyKey: `crate:${crate.id}`,
          amount: res.reward.coins,
          todayIso,
        });
      }
      setShaking(false);
    }, 480);
  }

  function handleClose() {
    setRevealed(null);
    onClose();
  }

  return (
    <DialogShell
      ariaLabel={isVi ? "Mở Hòm Chiến Lợi Phẩm" : "Open Loot Crate"}
      onClose={handleClose}
      overlayClassName="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      className={cn(
        "relative w-full max-w-md overflow-hidden rounded-3xl border bg-gradient-to-b p-6 text-center shadow-2xl",
        style.border,
        style.glow,
      )}
    >
      <button
        type="button"
        onClick={handleClose}
        aria-label="Close"
        className="absolute top-3.5 right-3.5 rounded-full border border-line bg-surface-2/80 p-1.5 text-muted hover:text-ink"
      >
        <X className="size-4" />
      </button>

        <span className={cn("inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold uppercase", style.badge)}>
          <Sparkles className="size-3" />
          {isVi ? style.labelVi : style.labelEn}
        </span>

        {!revealed ? (
          <div className="mt-5 space-y-4">
            <div
              className={cn(
                "mx-auto flex size-28 items-center justify-center rounded-3xl border bg-surface-2/80 text-6xl shadow-inner transition-transform",
                style.border,
                shaking ? "animate-bounce scale-110" : "hover:scale-105",
              )}
            >
              <style.icon className="size-12 text-ink" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-[17px] font-bold text-ink">
                {isVi ? "Hòm Chiến Lợi Phẩm Sẵn Sàng!" : "Loot Crate Ready!"}
              </h3>
              <p className="mt-1 text-[12px] text-muted">
                {isVi ? crate.sourceVi : crate.sourceEn}
              </p>
            </div>
            <button
              type="button"
              onClick={handleCrackOpen}
              disabled={shaking}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-accent px-5 py-3 text-[13.5px] font-bold text-accent-ink shadow-lg transition-all hover:opacity-95 active:scale-95 disabled:opacity-60"
            >
              <Gift className="size-4" />
              {shaking
                ? isVi
                  ? "Đang mở rương..."
                  : "Cracking open..."
                : isVi
                  ? "Mở Hòm Ngay!"
                  : "Crack Open Now!"}
            </button>
          </div>
        ) : (
          <div className="fg-animate-in mt-5 space-y-4">
            <div className="mx-auto flex size-24 items-center justify-center rounded-3xl border border-amber-400/50 bg-amber-500/15 text-5xl shadow-lg">
              {revealed.relic ? (
                <span aria-hidden="true">{revealed.relic.emoji}</span>
              ) : (
                <Coins className="size-10 text-amber-300" aria-hidden="true" />
              )}
            </div>
            <h3 className="text-[18px] font-bold text-ink">
              {revealed.relic
                ? isVi
                  ? `Rơi Relic 3D Hiếm: ${revealed.relic.nameVi}!`
                  : `Rare 3D Relic Drop: ${revealed.relic.nameEn}!`
                : isVi
                  ? "Thu Hoạch Chiến Lợi Phẩm!"
                  : "Spoils Claimed!"}
            </h3>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 font-mono text-[12.5px] font-bold text-amber-300">
                <Coins className="size-3.5" aria-hidden="true" />
                +{revealed.coins}
              </span>
              {revealed.grantsShield ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 text-[12px] font-semibold text-emerald-300">
                  <Shield className="size-3.5" />
                  {isVi ? "+1 Khiên Chuỗi" : "+1 Streak Shield"}
                </span>
              ) : null}
              {revealed.grantsXpBuff ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-cyan-400/40 bg-cyan-500/15 px-3 py-1 text-[12px] font-semibold text-cyan-300">
                  <Zap className="size-3.5" />
                  {isVi ? "Buff ×1.5 XP" : "×1.5 XP Buff"}
                </span>
              ) : null}
            </div>

            {revealed.relic ? (
              <p className="rounded-xl border border-accent/35 bg-accent-soft/50 px-3 py-2 text-[12px] font-medium text-ink">
                {isVi
                  ? `"${revealed.relic.nameVi}" đã được đặt tự động vào ${revealed.relic.slotVi} trong phòng 3D!`
                  : `"${revealed.relic.nameEn}" is now displayed in your ${revealed.relic.slotEn}!`}
              </p>
            ) : null}

            <button
              type="button"
              onClick={handleClose}
              className="inline-flex w-full items-center justify-center rounded-2xl border border-line bg-surface-2 px-5 py-2.5 text-[13px] font-semibold text-ink transition-colors hover:bg-surface"
            >
              {isVi ? "Tuyệt vời · Đóng" : "Awesome · Close"}
            </button>
          </div>
        )}
    </DialogShell>
  );
}
