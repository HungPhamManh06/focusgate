"use client";

import Link from "next/link";
import { Flame, Gift, Play, Shield, Sparkles, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import {
  canClaimDailyChest,
  claimDailyChest,
  createDefaultGameLoopState,
  DAILY_CHEST_SCHEDULE,
  GAME_LOOP_UPDATED_EVENT,
  getComboTier,
  loadGameLoopState,
  saveGameLoopState,
  type DailyChestReward,
  type GameLoopState,
} from "@/lib/domain/game-loop-engine";
import { playChestOpenSfx, playFocusStartSfx } from "@/lib/domain/gate-sfx";
import { useLocale } from "@/components/i18n/language-provider";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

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

  useEffect(() => {
    setState(loadGameLoopState(todayIso));
    setMounted(true);

    const onUpdated = (e: Event) => {
      const detail = (e as CustomEvent<GameLoopState>).detail;
      if (detail) setState(detail);
    };
    window.addEventListener(GAME_LOOP_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(GAME_LOOP_UPDATED_EVENT, onUpdated);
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
            ? `🎁 Đã mở Rương Ngày ${result.reward.day}: ${result.reward.bonusTagVi}!`
            : `🎁 Opened Day ${result.reward.day} Chest: ${result.reward.bonusTagEn}!`,
        );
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
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-success/15 text-[18px]">
              🌿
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
              <span className="inline-flex items-center gap-1 rounded-full border border-accent/35 bg-surface/90 px-2.5 py-0.5 text-[10.5px] font-semibold text-accent">
                <Flame className="size-3" />
                {state.comboCount > 0
                  ? isVi
                    ? `Combo ${state.comboCount} · ${combo.labelVi} (×${combo.multiplier})`
                    : `Combo ${state.comboCount} · ${combo.labelEn} (×${combo.multiplier})`
                  : isVi
                    ? "Sẵn sàng lập chuỗi Combo"
                    : "Ready for Combo"}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface/90 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-ink tabular-nums">
                🪙 {state.coins}
              </span>
              {state.streakShields > 0 ? (
                <span
                  title={isVi ? "Khiên bảo vệ chuỗi" : "Streak shields"}
                  className="inline-flex items-center gap-1 rounded-full border border-line bg-surface/90 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-success tabular-nums"
                >
                  <Shield className="size-3" /> {state.streakShields}
                </span>
              ) : null}
            </div>
            {state.restedBuffActive ? (
              <span className="rounded-full bg-success/15 px-2 py-0.5 text-[10px] font-bold text-success">
                ⚡ ×1.5 Rested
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
              onClick={() => playFocusStartSfx()}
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
                  ? `Mở Rương Ngày ${currentDayReward.day} (${currentDayReward.emoji})`
                  : `Claim Day ${currentDayReward.day} (${currentDayReward.emoji})`}
              </button>
            ) : (
              <span className="rounded-full border border-success/30 bg-success-soft/50 px-2.5 py-0.5 text-[10.5px] font-semibold text-success">
                {recentReward
                  ? `✓ ${isVi ? recentReward.bonusTagVi : recentReward.bonusTagEn}`
                  : isVi
                    ? "✓ Đã nhận rương hôm nay"
                    : "✓ Today's chest claimed"}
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
              return (
                <div
                  key={slot.day}
                  title={isVi ? `Ngày ${slot.day}: ${slot.bonusTagVi}` : `Day ${slot.day}: ${slot.bonusTagEn}`}
                  className={cn(
                    "flex flex-col items-center rounded-xl border px-1 py-1.5 text-center transition-all",
                    isTodayTarget
                      ? "border-accent bg-accent-soft/80 ring-1 ring-accent/40"
                      : isPast
                        ? "border-success/30 bg-success-soft/35 opacity-85"
                        : "border-line/70 bg-surface-2/40 opacity-65",
                  )}
                >
                  <span className="text-[14px] leading-none">{slot.emoji}</span>
                  <span className="mt-1 font-mono text-[9.5px] font-semibold text-muted tabular-nums">
                    {isVi ? `N${slot.day}` : `D${slot.day}`}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
