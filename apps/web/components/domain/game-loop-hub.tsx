"use client";

import Link from "next/link";
import {
  Check,
  Clock,
  Coins,
  Crown,
  Flame,
  Gem,
  Gift,
  Leaf,
  Play,
  Shield,
  Skull,
  Sparkles,
  Swords,
  Trophy,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  canClaimDailyChest,
  claimDailyChest,
  createDefaultGameLoopState,
  DAILY_CHEST_SCHEDULE,
  GAME_ACTION_EVENT,
  GAME_LOOP_UPDATED_EVENT,
  getComboTier,
  getDailyBossSpecForDate,
  loadGameLoopState,
  saveGameLoopState,
  startFlashBounty,
  type DailyChestReward,
  type GameActionEventDetail,
  type GameLoopState,
  type UnopenedLootCrate,
} from "@/lib/domain/game-loop-engine";
import { playChestOpenSfx, playFocusStartSfx, playTabSwitchSfx } from "@/lib/domain/gate-sfx";
import {
  claimActivityCoinsOnServer,
  syncServerWalletToLocal,
} from "@/lib/domain/coin-wallet-client";
import { useLocale } from "@/components/i18n/language-provider";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { LootCrateModal } from "./loot-crate-modal";

const CHEST_SLOT_ICONS: Record<number, LucideIcon> = {
  1: Gift,
  2: Coins,
  3: Shield,
  4: Zap,
  5: Gem,
  6: Sparkles,
  7: Crown,
};

function stripEmoji(text: string): string {
  return text.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\uFE0F]/gu, "").trim();
}

export function GameLoopHub({
  todayIso,
  nextTaskId,
  nextTaskTitle,
}: {
  todayIso: string;
  nextTaskId: string | null;
  nextTaskTitle: string | null;
}) {
  const isVi = useLocale() === "vi";
  const toast = useToast();
  const [state, setState] = useState<GameLoopState>(() => createDefaultGameLoopState());
  const [mounted, setMounted] = useState(false);
  const [chestOpening, setChestOpening] = useState(false);
  const [recentReward, setRecentReward] = useState<DailyChestReward | null>(null);
  const [openingCrate, setOpeningCrate] = useState<UnopenedLootCrate | null>(null);
  const [bossHitPopup, setBossHitPopup] = useState<{ dmg: number; crit: boolean; ult: boolean } | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    setState(loadGameLoopState(todayIso));
    setMounted(true);
    void syncServerWalletToLocal(todayIso);

    const onUpdated = (e: Event) => {
      const detail = (e as CustomEvent<GameLoopState>).detail;
      if (detail) setState(detail);
    };
    const onAction = (e: Event) => {
      const detail = (e as CustomEvent<GameActionEventDetail>).detail;
      if (!detail) return;
      setBossHitPopup({ dmg: detail.bossDamage, crit: detail.isCrit, ult: detail.isUltimate });
      window.setTimeout(() => setBossHitPopup(null), 2200);
    };
    const onFocusSync = () => {
      if (!document.hidden) void syncServerWalletToLocal(todayIso);
    };
    window.addEventListener(GAME_LOOP_UPDATED_EVENT, onUpdated);
    window.addEventListener(GAME_ACTION_EVENT, onAction);
    window.addEventListener("focus", onFocusSync);
    document.addEventListener("visibilitychange", onFocusSync);
    const tick = window.setInterval(() => setNowMs(Date.now()), 1000);
    const walletPoll = window.setInterval(() => {
      if (!document.hidden) void syncServerWalletToLocal(todayIso);
    }, 25_000);
    return () => {
      window.removeEventListener(GAME_LOOP_UPDATED_EVENT, onUpdated);
      window.removeEventListener(GAME_ACTION_EVENT, onAction);
      window.removeEventListener("focus", onFocusSync);
      document.removeEventListener("visibilitychange", onFocusSync);
      window.clearInterval(tick);
      window.clearInterval(walletPoll);
    };
  }, [todayIso]);

  if (!mounted) return null;

  const chestReady = canClaimDailyChest(state, todayIso);
  const currentDayReward =
    DAILY_CHEST_SCHEDULE[((Math.max(1, state.chestDay) - 1) % DAILY_CHEST_SCHEDULE.length)]!;
  const combo = getComboTier(state.comboCount);
  const quickPlayHref = nextTaskId
    ? `/focus?preset=5&taskId=${encodeURIComponent(nextTaskId)}`
    : "/focus?preset=5";

  function handleOpenChest() {
    if (!chestReady || chestOpening) return;
    setChestOpening(true);
    playChestOpenSfx();
    window.setTimeout(() => {
      const result = claimDailyChest(state, todayIso);
      if (result.reward) {
        saveGameLoopState(result.state);
        setState(result.state);
        setRecentReward(result.reward);
        toast.push(
          "success",
          isVi
            ? `Đã mở Rương Ngày ${result.reward.day}: ${stripEmoji(result.reward.bonusTagVi)}!`
            : `Opened Day ${result.reward.day} Chest: ${stripEmoji(result.reward.bonusTagEn)}!`,
        );
        void claimActivityCoinsOnServer({
          reason: "daily_chest",
          refId: todayIso,
          idempotencyKey: `daily-chest:${todayIso}`,
          todayIso,
        });
      }
      setChestOpening(false);
    }, 320);
  }

  function dismissRestedBanner() {
    const next: GameLoopState = {
      ...state,
      restedDismissedIso: todayIso,
    };
    saveGameLoopState(next);
    setState(next);
  }

  return (
    <section
      aria-label={isVi ? "Trung tâm Trò chơi Kỷ luật" : "FocusGate Game Loop Hub"}
      className="mt-4 space-y-3"
    >
      {/* Anti-Guilt Welcome Back Rested XP Banner */}
      {state.restedBuffActive && state.restedDismissedIso !== todayIso ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-success/35 bg-gradient-to-r from-success-soft/75 via-surface/90 to-accent-soft/55 px-4 py-3 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-success/15 text-success">
              <Leaf className="size-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[13px] font-semibold text-ink">
                {isVi
                  ? "Chào mừng trở lại! Đã kích hoạt Buff Hồi Sức ×1.5 (Rested XP)"
                  : "Welcome back! Rested ×1.5 Buff activated"}
              </p>
              <p className="text-[11.5px] text-ink-soft">
                {isVi
                  ? "Không sao nếu bạn vừa nghỉ vài ngày — phiên tập trung đầu tiên hôm nay sẽ thưởng gấp 1.5 lần Xu & sát thương Boss."
                  : "No guilt for taking time off — your first action today earns 1.5x Coins & Boss damage."}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href={quickPlayHref}
              onClick={() => playFocusStartSfx()}
              className="inline-flex items-center gap-1.5 rounded-full bg-success px-3 py-1.5 text-[11.5px] font-semibold text-white transition-opacity hover:opacity-95"
            >
              <Zap className="size-3.5" />
              {isVi ? "Khởi động 5p ngay" : "5m Fresh Start"}
            </Link>
            <button
              type="button"
              onClick={dismissRestedBanner}
              className="rounded-full px-2 py-1 text-[11px] text-muted hover:text-ink"
            >
              {isVi ? "Ẩn" : "Dismiss"}
            </button>
          </div>
        </div>
      ) : null}

      {/* Main Arena Bar: Zero-Friction Quick Play 5m + Daily Supply Chest + Live Combo/Coins */}
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1.15fr)]">
        {/* Zero-Friction "Vào Trận 3 Giây" Card */}
        <div className="relative overflow-hidden rounded-2xl border border-accent/30 bg-gradient-to-br from-accent-soft/70 via-surface/92 to-surface-2/85 p-4 shadow-card backdrop-blur-md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full border border-accent/35 bg-surface/90 px-2.5 py-0.5 text-[11px] font-semibold text-accent">
                <Flame className="size-3" />
                {state.comboCount > 0
                  ? isVi
                    ? `Combo ${state.comboCount} · ${combo.labelVi} (×${combo.multiplier})`
                    : `Combo ${state.comboCount} · ${combo.labelEn} (×${combo.multiplier})`
                  : isVi
                    ? "Sẵn sàng lập chuỗi Combo"
                    : "Ready for Combo"}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface/90 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-ink tabular-nums">
                <Coins className="size-3.5" aria-hidden="true" /> {state.coins}
              </span>
              {state.streakShields > 0 ? (
                <span
                  title={isVi ? "Khiên bảo vệ chuỗi" : "Streak shields"}
                  className="inline-flex items-center gap-1 rounded-full border border-line bg-surface/90 px-2 py-0.5 font-mono text-[11px] font-semibold text-success tabular-nums"
                >
                  <Shield className="size-3" /> {state.streakShields}
                </span>
              ) : null}
            </div>
            {state.restedBuffActive ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2 py-0.5 text-[11px] font-bold text-success">
                <Zap className="size-3" aria-hidden="true" /> ×1.5 Rested
              </span>
            ) : null}
          </div>

          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                {isVi ? "Vào trận trong 3 giây · Không cần suy nghĩ" : "Zero-Friction Quick Play"}
              </p>
              <p className="mt-0.5 truncate text-[14.5px] font-semibold text-ink">
                {nextTaskTitle
                  ? nextTaskTitle
                  : isVi
                    ? "Khởi động 5 phút đánh bại cơn lười"
                    : "5-minute warm-up to beat resistance"}
              </p>
            </div>
            <Link
              href={quickPlayHref}
              onClick={() => {
                playFocusStartSfx();
                const slot = Math.floor(Date.now() / 60_000);
                void claimActivityCoinsOnServer({
                  reason: "quick_play",
                  refId: nextTaskId ?? todayIso,
                  idempotencyKey: `quick-play:${todayIso}:${slot}`,
                  todayIso,
                });
              }}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-[13px] font-bold text-accent-ink shadow-[0_6px_20px_-6px_var(--accent)] transition-all hover:scale-[1.02] hover:opacity-95 active:scale-95"
            >
              <Play className="size-4 fill-current" />
              {isVi ? "Vào trận 5p" : "Quick Play 5m"}
            </Link>
          </div>
        </div>

        {/* 7-Day Daily Supply Chest Card */}
        <div className="relative overflow-hidden rounded-2xl border border-line bg-surface/90 p-4 shadow-card backdrop-blur-md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Gift
                className={cn(
                  "size-4 text-accent",
                  chestReady && "animate-bounce",
                )}
                aria-hidden
              />
              <p className="text-[12.5px] font-semibold text-ink">
                {isVi ? "Rương Tiếp Tế 7 Ngày" : "7-Day Supply Chest"}
              </p>
            </div>

            {chestReady ? (
              <button
                type="button"
                onClick={handleOpenChest}
                disabled={chestOpening}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1 text-[11.5px] font-bold text-accent-ink shadow-sm transition-all hover:opacity-95 active:scale-95",
                  chestOpening && "scale-95 opacity-80",
                )}
              >
                <Sparkles className="size-3.5" />
                {isVi
                  ? `Mở Rương Ngày ${currentDayReward.day}`
                  : `Claim Day ${currentDayReward.day}`}
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-success/30 bg-success-soft/50 px-2.5 py-0.5 text-[11px] font-semibold text-success">
                <Check className="size-3" aria-hidden="true" />
                {recentReward
                  ? stripEmoji(isVi ? recentReward.bonusTagVi : recentReward.bonusTagEn)
                  : isVi
                    ? "Đã nhận rương hôm nay"
                    : "Today's chest claimed"}
              </span>
            )}
          </div>

          <div className="mt-3 grid grid-cols-7 gap-1.5">
            {DAILY_CHEST_SCHEDULE.map((slot) => {
              const currentSlot = chestReady
                ? state.chestDay
                : state.chestDay === 1
                  ? 7
                  : state.chestDay - 1;
              const isPast = chestReady ? slot.day < state.chestDay : slot.day <= currentSlot;
              const isTodayTarget = chestReady && slot.day === state.chestDay;
              const SlotIcon = CHEST_SLOT_ICONS[slot.day] ?? Gift;
              return (
                <div
                  key={slot.day}
                  title={isVi ? `Ngày ${slot.day}: ${stripEmoji(slot.bonusTagVi)}` : `Day ${slot.day}: ${stripEmoji(slot.bonusTagEn)}`}
                  className={cn(
                    "flex flex-col items-center rounded-xl border px-1 py-1.5 text-center transition-all",
                    isTodayTarget
                      ? "border-accent bg-accent-soft/80 ring-1 ring-accent/40"
                      : isPast
                        ? "border-success/30 bg-success-soft/35 opacity-85"
                        : "border-line/70 bg-surface-2/40 opacity-65",
                  )}
                >
                  <SlotIcon className="size-3.5 leading-none text-accent" aria-hidden="true" />
                  <span className="mt-1 font-mono text-[11px] font-semibold text-muted tabular-nums">
                    {isVi ? `N${slot.day}` : `D${slot.day}`}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Live Daily Boss Fight Strip + Timed Flash Bounty Contract + Quick Crate Button */}
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1.1fr)]">
        {/* Live Daily Boss HP Bar */}
        {state.dailyBoss ? (() => {
          const bossSpec = getDailyBossSpecForDate(state.dailyBoss.dateIso);
          const hpPct = Math.max(
            0,
            Math.min(100, Math.round((state.dailyBoss.hp / Math.max(1, state.dailyBoss.maxHp)) * 100)),
          );
          return (
            <div
              className={cn(
                "relative overflow-hidden rounded-2xl border px-4 py-3 shadow-card backdrop-blur-md transition-transform",
                state.dailyBoss.defeated
                  ? "border-success/45 bg-success-soft/25"
                  : bossHitPopup
                    ? "scale-[0.99] border-rose-400/65 bg-rose-500/10"
                    : "border-line bg-surface/90",
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-400">
                    <Skull className="size-5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="flex items-center gap-1.5 text-[12.5px] font-bold text-ink">
                      <Swords className="size-3.5 text-rose-400" aria-hidden="true" />
                      {isVi ? bossSpec.nameVi : bossSpec.nameEn}
                    </p>
                    <p className="flex items-start gap-1 text-[11px] text-muted">
                      {state.dailyBoss.defeated ? (
                        <>
                          <Trophy className="mt-0.5 size-3 shrink-0 text-amber-400" aria-hidden="true" />
                          <span>
                            {isVi
                              ? "ĐÃ HẠ GỤC BOSS HÔM NAY! (+1 Hòm Sử Thi & +1 SP)"
                              : "DAILY BOSS DEFEATED! (+1 Epic Crate & +1 SP)"}
                          </span>
                        </>
                      ) : (
                        <span>
                          {isVi
                            ? `${bossSpec.titleVi} · Tick Must-do để tung Chiêu Cuối!`
                            : `${bossSpec.titleEn} · Complete Must-dos for Ultimate Strikes!`}
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {bossHitPopup ? (
                    <span className="fg-animate-in inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-rose-300">
                      -{bossHitPopup.dmg} HP{bossHitPopup.ult ? " · ULT!" : ""}
                      {bossHitPopup.crit ? (
                        <span className="inline-flex items-center gap-0.5">
                          <Zap className="size-2.5" aria-hidden="true" />
                          CRIT
                        </span>
                      ) : null}
                    </span>
                  ) : null}
                  <span className="font-mono text-[11.5px] font-bold text-ink tabular-nums">
                    {state.dailyBoss.hp} / {state.dailyBoss.maxHp} HP
                  </span>
                </div>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-surface-2">
                <div
                  className={cn(
                    "h-full rounded-full transition-all duration-500",
                    state.dailyBoss.defeated
                      ? "bg-success"
                      : "bg-gradient-to-r from-rose-500 via-pink-500 to-amber-400",
                  )}
                  style={{ width: `${hpPct}%` }}
                />
              </div>
            </div>
          );
        })() : null}

        {/* Flash Bounty Timed Contract + Unopened Crates */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-line bg-surface/90 px-4 py-3 shadow-card backdrop-blur-md">
          {state.flashBounty ? (() => {
            const b = state.flashBounty;
            const remainingSec =
              b.expiresAtMs && b.startedAtMs && !b.completed
                ? Math.max(0, Math.floor((b.expiresAtMs - nowMs) / 1000))
                : null;
            const expired = remainingSec === 0;
            const mm = remainingSec !== null ? String(Math.floor(remainingSec / 60)).padStart(2, "0") : "";
            const ss = remainingSec !== null ? String(remainingSec % 60).padStart(2, "0") : "";
            return (
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  <Zap className="size-3.5" />
                  {isVi ? "Hợp Đồng Chớp Nhoáng" : "Flash Bounty"}
                  {remainingSec !== null && !expired ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 font-mono text-[11px] tabular-nums">
                      <Clock className="size-2.5" /> {mm}:{ss}
                    </span>
                  ) : null}
                </p>
                <p className="mt-0.5 flex flex-wrap items-center gap-1 text-[12px] font-semibold text-ink">
                  {b.completed ? (
                    <>
                      <Check className="size-3.5 shrink-0 text-success" aria-hidden="true" />
                      <span>
                        {isVi
                          ? "Đã săn xong hợp đồng hôm nay!"
                          : "Today's Flash Bounty cleared!"}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-amber-400">
                        <Coins className="size-3" aria-hidden="true" />+{b.rewardCoins}
                      </span>
                    </>
                  ) : (
                    <>
                      <span>{isVi ? b.titleVi : b.titleEn}</span>
                      <span className="inline-flex items-center gap-0.5 text-amber-400">
                        <Coins className="size-3" aria-hidden="true" />+{b.rewardCoins}
                      </span>
                      <span>{isVi ? "+ Hòm" : "+ Crate"}</span>
                    </>
                  )}
                </p>
              </div>
            );
          })() : null}

          <div className="flex items-center gap-1.5">
            {state.flashBounty && !state.flashBounty.completed && (!state.flashBounty.startedAtMs || (state.flashBounty.expiresAtMs !== null && nowMs > state.flashBounty.expiresAtMs)) ? (
              <button
                type="button"
                onClick={() => {
                  const next = startFlashBounty(state, todayIso);
                  saveGameLoopState(next);
                  setState(next);
                  playTabSwitchSfx();
                  toast.push(
                    "success",
                    isVi
                      ? "Đã nhận Hợp Đồng Chớp Nhoáng! Hoàn thành task kịp giờ để nhận thưởng đậm!"
                      : "Flash Bounty accepted! Finish your task before time runs out!",
                  );
                }}
                className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-3 py-1.5 text-[11px] font-bold text-slate-950 transition-all hover:bg-amber-400 active:scale-95"
              >
                <Zap className="size-3" />
                {isVi ? "Nhận Kèo" : "Accept"}
              </button>
            ) : null}

            {state.unopenedCrates.length > 0 ? (
              <button
                type="button"
                onClick={() => setOpeningCrate(state.unopenedCrates[0] ?? null)}
                className="inline-flex animate-pulse items-center gap-1.5 rounded-full border border-purple-400/70 bg-purple-500/20 px-3 py-1.5 text-[11px] font-bold text-purple-200 transition-all hover:bg-purple-500/30 active:scale-95"
              >
                <Gift className="size-3.5" />
                {isVi
                  ? `Mở ${state.unopenedCrates.length} Hòm`
                  : `Open ${state.unopenedCrates.length}`}
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {/* Multi-Source Coin Earn Guide (Synced across Web & Mobile) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line/70 bg-surface-2/50 px-3.5 py-2 text-[11px] text-ink-soft">
        <span className="inline-flex items-center gap-1 font-semibold text-ink">
          <Coins className="size-3.5" aria-hidden="true" />
          {isVi ? "Cách kiếm thêm Xu (đồng bộ Web & Mobile):" : "Ways to earn Coins (synced Web & Mobile):"}
        </span>
        <span className="text-muted">
          {isVi
            ? "Xong Task (+12–25) · Phiên Focus (+12–90) · Hết Kế hoạch (+40) · Bước nhỏ 2p (+5) · Điểm danh năng lượng (+8) · Nhật ký sức khỏe (+20) · Nghỉ Trạm xả hơi (+8) · Kháng cám dỗ Mobile (+12)"
            : "Tasks (+12–25) · Focus (+12–90) · Plan Clear (+40) · 2m Micro-Step (+5) · Energy Check-in (+8) · Health Log (+20) · Chill Reset (+8) · Mobile Block Resist (+12)"}
        </span>
      </div>

      <LootCrateModal
        crate={openingCrate}
        state={state}
        isVi={isVi}
        onClose={() => setOpeningCrate(null)}
        onStateChange={setState}
      />
    </section>
  );
}
