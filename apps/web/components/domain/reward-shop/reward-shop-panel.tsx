"use client";

import Link from "next/link";
import {
  Check,
  Coins,
  Flame,
  History,
  Minus,
  Plus,
  Receipt,
  RotateCcw,
  Sparkles,
  Trash2,
  Undo2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  rewardShopArchiveItemAction,
  rewardShopCancelAction,
  rewardShopLoadAction,
  rewardShopMarkBoughtAction,
  rewardShopRedeemAction,
  rewardShopSetRatioAction,
  rewardShopUpsertItemAction,
  type RewardShopActionResult,
} from "@/lib/actions/reward-shop";
import { syncServerWalletToLocal } from "@/lib/domain/coin-wallet-client";
import { playGateUnlockSfx, playTabSwitchSfx } from "@/lib/domain/gate-sfx";
import {
  MAX_COINS_PER_VND,
  PRESET_REWARD_ITEMS,
  REWARD_CATEGORY_LABELS,
  REWARD_SHOP_CATEGORIES,
  affordability,
  claimStatusLabel,
  coinsLockedInClaims,
  focusMinutesFor,
  formatCoins,
  formatVnd,
  type RewardClaim,
  type RewardShopCategory,
  type RewardShopSnapshot,
} from "@/lib/domain/reward-shop-engine";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

/**
 * Real-Life Reward Shop (đổi xu lấy món ngoài đời).
 *
 * Everything money-shaped comes from the server: `redeem` debits the coin wallet
 * and creates a receipt in one transaction, `cancel` refunds it once. This panel
 * only mirrors that truth and keeps the room's local wallet in sync afterwards.
 */
export function RewardShopPanel({ isVi, todayIso }: { isVi: boolean; todayIso: string }) {
  const toast = useToast();
  const [snapshot, setSnapshot] = useState<RewardShopSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [flash, setFlash] = useState<{ amount: number; nonce: number } | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("5000");
  const [emoji, setEmoji] = useState("🍿");
  const [category, setCategory] = useState<RewardShopCategory>("snack");
  const flashTimer = useRef<number | null>(null);

  const errorText = useCallback(
    (code: string | undefined, raw: string) => {
      const vi: Record<string, string> = {
        insufficient_coins: "Không đủ xu — cày thêm rồi quay lại nhé.",
        item_not_found: "Món này không còn trong danh mục.",
        redemption_not_found: "Không tìm thấy phiếu này.",
        redemption_not_open: "Phiếu này đã đóng.",
        redemption_already_bought: "Phiếu này đã đánh dấu là đã mua.",
        too_many_items: "Danh mục đã đủ 60 món — xoá bớt món cũ trước.",
        invalid: "Dữ liệu chưa hợp lệ.",
        unauthorized: "Bạn cần đăng nhập lại.",
      };
      const en: Record<string, string> = {
        insufficient_coins: "Not enough coins — go earn some first.",
        item_not_found: "That item is no longer in the catalog.",
        redemption_not_found: "Receipt not found.",
        redemption_not_open: "This receipt is already closed.",
        redemption_already_bought: "This receipt is already marked as bought.",
        too_many_items: "The catalog is full (60 items) — remove one first.",
        invalid: "That input is not valid.",
        unauthorized: "Please sign in again.",
      };
      const table = isVi ? vi : en;
      return (code && table[code]) || raw;
    },
    [isVi],
  );

  const showFlash = useCallback((amount: number) => {
    setFlash({ amount, nonce: Date.now() });
    if (flashTimer.current) window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash(null), 1_200);
  }, []);

  useEffect(
    () => () => {
      if (flashTimer.current) window.clearTimeout(flashTimer.current);
    },
    [],
  );

  const refresh = useCallback(async () => {
    const result = await rewardShopLoadAction();
    if (result.ok) setSnapshot(result.snapshot);
    else toast.push("error", errorText(result.code, result.error));
    setLoading(false);
  }, [errorText, toast]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const applyResult = useCallback(
    (result: RewardShopActionResult, sounds?: { win?: boolean }) => {
      if (!result.ok) {
        toast.push("error", errorText(result.code, result.error));
        return false;
      }
      setSnapshot(result.snapshot);
      // The room's local wallet (decor shop, dice) must follow the server.
      void syncServerWalletToLocal(todayIso);
      if (sounds?.win) playGateUnlockSfx();
      return true;
    },
    [errorText, toast, todayIso],
  );

  async function handleRedeem(itemId: string, coins: number) {
    setBusyId(itemId);
    playTabSwitchSfx();
    const result = await rewardShopRedeemAction({
      itemId,
      idempotencyKey: `reward-${itemId}-${crypto.randomUUID()}`,
    });
    setBusyId(null);
    if (applyResult(result, { win: true })) {
      showFlash(-(result.ok ? (result.coinsCharged ?? coins) : coins));
      toast.push("success", isVi ? `Đã đổi ${formatCoins(coins)} xu — nhớ mua thật nhé!` : `Redeemed ${formatCoins(coins)} coins — go buy it!`);
    }
  }

  async function handleCancel(claim: RewardClaim) {
    setBusyId(claim.id);
    playTabSwitchSfx();
    const result = await rewardShopCancelAction(claim.id, isVi ? "thôi, không mua nữa" : "changed my mind");
    setBusyId(null);
    if (applyResult(result)) {
      showFlash(result.ok ? (result.refunded ?? claim.coinsCharged) : claim.coinsCharged);
      toast.push(
        "success",
        isVi
          ? `Đã hoàn ${formatCoins(claim.coinsCharged)} xu vào ví.`
          : `Refunded ${formatCoins(claim.coinsCharged)} coins.`,
      );
    }
  }

  async function handleBought(claim: RewardClaim) {
    setBusyId(claim.id);
    playTabSwitchSfx();
    const result = await rewardShopMarkBoughtAction(claim.id);
    setBusyId(null);
    if (applyResult(result, { win: true })) {
      toast.push(
        "success",
        isVi ? `Ghi nhận: bạn đã tự mua ${claim.emoji} ${claim.title}.` : `Logged: you bought ${claim.emoji} ${claim.title}.`,
      );
    }
  }

  async function handleAddItem(e: React.FormEvent) {
    e.preventDefault();
    const priceVnd = Number(price);
    setBusyId("form");
    playTabSwitchSfx();
    const result = await rewardShopUpsertItemAction({
      title,
      priceVnd,
      emoji,
      category,
    });
    setBusyId(null);
    if (applyResult(result)) {
      setTitle("");
      setFormOpen(false);
    }
  }

  async function handleArchive(itemId: string) {
    setBusyId(itemId);
    playTabSwitchSfx();
    const result = await rewardShopArchiveItemAction(itemId, true);
    setBusyId(null);
    applyResult(result);
  }

  async function handleRatio(next: number) {
    playTabSwitchSfx();
    const result = await rewardShopSetRatioAction(next);
    applyResult(result);
  }

  const locked = useMemo(() => coinsLockedInClaims(snapshot?.openClaims ?? []), [snapshot]);
  const balance = snapshot?.balance ?? 0;

  if (loading && !snapshot) {
    return (
      <div className="rounded-xl border border-line/70 bg-surface-2/55 px-3 py-6 text-center text-[11.5px] text-muted">
        {isVi ? "Đang tải cửa hàng thưởng…" : "Loading the reward shop…"}
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border border-accent/35 bg-surface/80 p-3">
      {/* Wallet + ratio */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent-soft/50 px-2.5 py-1 font-mono text-[12px] font-bold text-accent tabular-nums">
            <Coins className="size-3.5" /> {formatCoins(balance)}
          </span>
          {flash ? (
            <span
              key={flash.nonce}
              className={cn(
                "pointer-events-none absolute -top-1 left-2 font-mono text-[11px] font-black",
                flash.amount > 0
                  ? "text-emerald-400 fg-tx-win-float"
                  : "text-rose-400 fg-tx-bet-float",
              )}
            >
              {flash.amount > 0 ? `+${formatCoins(flash.amount)}` : `−${formatCoins(-flash.amount)}`}
            </span>
          ) : null}
          {locked > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-muted">
              <Receipt className="size-3" /> {formatCoins(locked)} {isVi ? "đang chờ mua" : "locked in receipts"}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-muted">{isVi ? "Tỷ lệ" : "Rate"}</span>
          <select
            value={snapshot?.coinsPerVnd ?? 1}
            onChange={(e) => void handleRatio(Number(e.target.value))}
            className="rounded-lg border border-line bg-surface px-1.5 py-1 text-[11px] font-semibold text-ink"
            aria-label={isVi ? "Tỷ lệ quy đổi" : "Exchange rate"}
          >
            {[1, 2, 3, 5, 10, MAX_COINS_PER_VND].map((option) => (
              <option key={option} value={option}>
                1 xu = {option}đ
              </option>
            ))}
          </select>
        </div>
      </div>

      <p className="text-[11px] leading-relaxed text-muted">
        {isVi
          ? `Xu bị trừ ngay khi bạn đổi; huỷ trước khi mua thì hoàn đủ. Mỗi 1 phút focus ≈ 1 xu × 2, nên ${formatVnd(5000)} ≈ ${formatCoins(focusMinutesFor(5000))} phút tập trung.`
          : `Coins leave your wallet the moment you redeem them and come back in full if you cancel. One focus minute ≈ 2 coins, so ${formatVnd(5000, false)} ≈ ${formatCoins(focusMinutesFor(5000))} focus minutes.`}
      </p>

      {/* Catalog */}
      {snapshot && snapshot.items.length === 0 ? (
        <div className="space-y-2 rounded-xl border border-dashed border-line/80 bg-surface-2/40 p-3">
          <p className="text-[11.5px] font-semibold text-ink">
            {isVi ? "Chưa có món nào — thêm món đầu tiên:" : "No items yet — add your first one:"}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {PRESET_REWARD_ITEMS.map((preset) => (
              <button
                key={preset.title}
                type="button"
                onClick={() => {
                  playTabSwitchSfx();
                  setTitle(preset.title);
                  setEmoji(preset.emoji);
                  setCategory(preset.category);
                  setPrice(String(preset.priceVnd));
                  setFormOpen(true);
                }}
                className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink-soft transition-colors hover:border-accent/45 hover:text-ink"
              >
                <span>{preset.emoji}</span>
                {preset.title} · {formatVnd(preset.priceVnd, isVi)}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="space-y-2">
        {(snapshot?.items ?? []).map((item) => {
          const { affordable, shortfall } = affordability(balance, item.coins);
          const busy = busyId === item.id;
          return (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line/70 bg-surface-2/45 px-2.5 py-2"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-line/70 bg-surface text-lg">
                  {item.emoji}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[12px] font-bold text-ink">{item.title}</p>
                  <p className="text-[11px] text-muted">
                    {formatVnd(item.priceVnd, isVi)} ·{" "}
                    {isVi ? REWARD_CATEGORY_LABELS[item.category].vi : REWARD_CATEGORY_LABELS[item.category].en}
                  </p>
                  <p
                    className={cn(
                      "text-[11px] font-semibold",
                      affordable ? "text-emerald-400" : "text-amber-400",
                    )}
                  >
                    {affordable
                      ? isVi
                        ? `Đổi được · ${formatCoins(item.coins)} xu`
                        : `Redeemable · ${formatCoins(item.coins)} coins`
                      : isVi
                        ? `Thiếu ${formatCoins(shortfall)} xu (≈ ${formatCoins(focusMinutesFor(shortfall))} phút focus)`
                        : `${formatCoins(shortfall)} coins short (≈ ${formatCoins(focusMinutesFor(shortfall))} focus min)`}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  disabled={!affordable || busy}
                  onClick={() => void handleRedeem(item.id, item.coins)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold transition-all active:scale-95",
                    affordable && !busy
                      ? "bg-accent text-accent-ink hover:opacity-95"
                      : "cursor-not-allowed border border-line bg-surface text-muted",
                  )}
                >
                  <Sparkles className="size-3" />
                  {busy ? (isVi ? "Đang đổi…" : "Redeeming…") : isVi ? "Đổi" : "Redeem"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleArchive(item.id)}
                  title={isVi ? "Ẩn món này" : "Archive item"}
                  className="rounded-full p-1.5 text-muted transition-colors hover:bg-rose-500/10 hover:text-rose-400"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add item */}
      <div className="rounded-xl border border-line/70 bg-surface-2/40 px-2.5 py-2">
        <button
          type="button"
          onClick={() => {
            playTabSwitchSfx();
            setFormOpen((open) => !open);
          }}
          className="inline-flex items-center gap-1 text-[11px] font-bold text-accent"
        >
          {formOpen ? <Minus className="size-3" /> : <Plus className="size-3" />}
          {isVi ? "Thêm món ngoài đời" : "Add a real-life item"}
        </button>
        {formOpen ? (
          <form onSubmit={(e) => void handleAddItem(e)} className="mt-2 flex flex-wrap items-end gap-1.5">
            <label className="flex flex-col gap-0.5 text-[11px] text-muted">
              {isVi ? "Tên món" : "Title"}
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={80}
                required
                placeholder={isVi ? "Gói snack Oishi" : "Bag of chips"}
                className="w-40 rounded-lg border border-line bg-surface px-2 py-1 text-[11.5px] text-ink"
              />
            </label>
            <label className="flex flex-col gap-0.5 text-[11px] text-muted">
              {isVi ? "Giá (đ)" : "Price (VND)"}
              <input
                value={price}
                onChange={(e) => setPrice(e.target.value.replace(/[^\d]/g, ""))}
                inputMode="numeric"
                required
                className="w-24 rounded-lg border border-line bg-surface px-2 py-1 font-mono text-[11.5px] text-ink"
              />
            </label>
            <label className="flex flex-col gap-0.5 text-[11px] text-muted">
              {isVi ? "Icon" : "Icon"}
              <input
                value={emoji}
                onChange={(e) => setEmoji(e.target.value.slice(0, 4))}
                className="w-12 rounded-lg border border-line bg-surface px-2 py-1 text-center text-[13px]"
              />
            </label>
            <label className="flex flex-col gap-0.5 text-[11px] text-muted">
              {isVi ? "Nhóm" : "Category"}
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as RewardShopCategory)}
                className="rounded-lg border border-line bg-surface px-2 py-1 text-[11.5px] text-ink"
              >
                {REWARD_SHOP_CATEGORIES.map((value) => (
                  <option key={value} value={value}>
                    {isVi ? REWARD_CATEGORY_LABELS[value].vi : REWARD_CATEGORY_LABELS[value].en}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="submit"
              disabled={busyId === "form"}
              className="inline-flex items-center gap-1 rounded-full bg-accent px-3 py-1.5 text-[11px] font-bold text-accent-ink transition-all hover:opacity-95 active:scale-95"
            >
              <Check className="size-3" />
              {isVi ? "Lưu món" : "Save item"}
            </button>
          </form>
        ) : null}
      </div>

      {/* Open receipts */}
      {(snapshot?.openClaims ?? []).length > 0 ? (
        <div className="space-y-1.5">
          <p className="flex items-center gap-1.5 text-[11.5px] font-bold text-ink">
            <Receipt className="size-3.5 text-accent" />
            {isVi ? `Phiếu chờ mua (${snapshot?.openClaims.length ?? 0})` : `To buy (${snapshot?.openClaims.length ?? 0})`}
          </p>
          {(snapshot?.openClaims ?? []).map((claim) => (
            <div
              key={claim.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/30 bg-amber-500/5 px-2.5 py-2"
            >
              <div className="min-w-0">
                <p className="truncate text-[11.5px] font-semibold text-ink">
                  {claim.emoji} {claim.title}{" "}
                  <span className="font-mono text-[11px] text-amber-400">
                    −{formatCoins(claim.coinsCharged)}
                  </span>
                </p>
                <p className="text-[11px] text-muted">
                  {formatVnd(claim.priceVnd, isVi)} · {claimStatusLabel(claim.status, isVi)}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  disabled={busyId === claim.id}
                  onClick={() => void handleBought(claim)}
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-500/90 px-2.5 py-1 text-[11px] font-bold text-emerald-950 transition-all hover:opacity-95 active:scale-95"
                >
                  <Check className="size-3" />
                  {isVi ? "Đã mua rồi" : "Bought"}
                </button>
                <button
                  type="button"
                  disabled={busyId === claim.id}
                  onClick={() => void handleCancel(claim)}
                  className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-bold text-ink-soft transition-colors hover:border-rose-400/50 hover:text-rose-400"
                >
                  <Undo2 className="size-3" />
                  {isVi ? "Huỷ & hoàn xu" : "Cancel & refund"}
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {/* Stats + history */}
      {snapshot ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line/70 bg-surface-2/40 px-2.5 py-2 text-[11px] text-muted">
          <span className="font-semibold text-ink">
            {isVi ? "Tháng này" : "This month"}: {formatCoins(snapshot.stats.coinsThisMonth)} ≈{" "}
            {formatVnd(snapshot.stats.coinsThisMonth * snapshot.coinsPerVnd, isVi)}
          </span>
          <span>
            {isVi ? "Đã mua" : "Bought"}: {snapshot.stats.boughtCount}
          </span>
          <span>
            {isVi ? "Đã huỷ" : "Cancelled"}: {snapshot.stats.cancelledCount}
          </span>
          {snapshot.recentClaims.length > 0 ? (
            <span className="inline-flex items-center gap-1">
              <History className="size-3" />
              {snapshot.recentClaims.slice(0, 3).map((claim) => (
                <span key={claim.id} className="inline-flex items-center gap-0.5" title={claim.title}>
                  {claim.emoji}
                  {claim.status === "bought" ? (
                    <Check className="size-3 text-success" aria-hidden="true" />
                  ) : (
                    <RotateCcw className="size-3 text-amber-400" aria-hidden="true" />
                  )}
                </span>
              ))}
            </span>
          ) : null}
        </div>
      ) : null}

      {/* Impulse pause: check the motivation station before spending on a want */}
      <Link
        href="/motivation"
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent/30 bg-accent-soft/30 px-2.5 py-2 text-[11px] transition-colors hover:border-accent/55 hover:bg-accent-soft/50"
      >
        <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
          <Flame className="size-3.5 text-accent" aria-hidden="true" />
          {isVi ? "Thèm mua gì đó?" : "Craving a purchase?"}
        </span>
        <span className="inline-flex items-center gap-1 text-accent">
          {isVi ? "Xem lại vì sao bạn bắt đầu trước đã →" : "Revisit why you started first →"}
        </span>
      </Link>
    </div>
  );
}
