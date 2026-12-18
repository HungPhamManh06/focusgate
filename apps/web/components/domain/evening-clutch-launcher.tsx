"use client";

import Link from "next/link";
import {
  Check,
  CheckCircle2,
  Circle,
  Dices,
  Flame,
  Gift,
  Moon,
  Play,
  Plus,
  Scissors,
  Sparkles,
  Wind,
  X,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  buildSuggestedMicroSteps,
  createDefaultEveningClutchState,
  emitRoomWeatherChange,
  EVENING_CLUTCH_UPDATED_EVENT,
  EVENING_VIBE_PRESETS,
  loadEveningClutchState,
  NIGHT_REWARD_PRESETS,
  ROULETTE_BUFFS,
  saveEveningClutchState,
  spinTaskRoulette,
  toggleMicroStep,
  type EveningClutchState,
  type EveningVibePreset,
} from "@/lib/domain/evening-clutch-engine";
import { loadGameLoopState, saveGameLoopState } from "@/lib/domain/game-loop-engine";
import { claimActivityCoinsOnServer } from "@/lib/domain/coin-wallet-client";
import {
  playChestOpenSfx,
  playFocusStartSfx,
  playLevelUpSfx,
  playTabSwitchSfx,
  playTaskTickSfx,
} from "@/lib/domain/gate-sfx";
import { useLocale } from "@/components/i18n/language-provider";
import { useRoomMusic } from "@/components/shell/room-music-provider";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

export interface ClutchTaskCandidate {
  id: string;
  title: string;
  kind?: string;
}

export function EveningClutchLauncher({
  todayIso,
  remainingTasks,
}: {
  todayIso: string;
  remainingTasks: ClutchTaskCandidate[];
}) {
  const isVi = useLocale() === "vi";
  const toast = useToast();
  const { playTrack } = useRoomMusic();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"ignite" | "roulette" | "slicer" | "reward">("ignite");
  const [state, setState] = useState<EveningClutchState>(() =>
    createDefaultEveningClutchState(todayIso),
  );
  const [isEveningHour, setIsEveningHour] = useState(false);

  // 60s Mood Igniter states (15s Power Breath + 2m Momentum Starter)
  const [breathActive, setBreathActive] = useState(false);
  const [breathSecLeft, setBreathSecLeft] = useState(15);
  const [momentumSecLeft, setMomentumSecLeft] = useState(0);

  // Roulette animation state
  const [spinning, setSpinning] = useState(false);
  const [spinPreviewTitle, setSpinPreviewTitle] = useState<string | null>(null);

  // Slicer state
  const [selectedTaskId, setSelectedTaskId] = useState<string>(remainingTasks[0]?.id ?? "");
  const [newStepText, setNewStepText] = useState("");
  const [customReward, setCustomReward] = useState("");

  useEffect(() => {
    setState(loadEveningClutchState(todayIso));
    setIsEveningHour(new Date().getHours() >= 19);
    const onUpdated = (e: Event) => {
      const detail = (e as CustomEvent<EveningClutchState>).detail;
      if (detail) setState(detail);
    };
    window.addEventListener(EVENING_CLUTCH_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(EVENING_CLUTCH_UPDATED_EVENT, onUpdated);
  }, [todayIso]);

  useEffect(() => {
    if (!selectedTaskId && remainingTasks[0]) {
      setSelectedTaskId(remainingTasks[0].id);
    }
  }, [remainingTasks, selectedTaskId]);

  useEffect(() => {
    if (!breathActive) return;
    const id = window.setInterval(() => {
      setBreathSecLeft((prev) => {
        if (prev <= 1) {
          setBreathActive(false);
          playLevelUpSfx();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [breathActive]);

  useEffect(() => {
    if (momentumSecLeft <= 0) return;
    const id = window.setInterval(() => {
      setMomentumSecLeft((prev) => {
        if (prev <= 1) {
          playChestOpenSfx();
          toast.push(
            "success",
            isVi
              ? "🔥 Đã vượt qua 2 phút khởi động! Bạn đã vào guồng rồi — tiếp tục hoàn thành nốt nhé!"
              : "🔥 Passed the 2-minute barrier! You're in flow now — keep going!",
          );
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [momentumSecLeft, isVi, toast]);

  function updateClutch(next: EveningClutchState) {
    saveEveningClutchState(next);
    setState(next);
  }

  function activateVibe(preset: EveningVibePreset) {
    emitRoomWeatherChange(preset.weather);
    playTrack({
      videoId: preset.youtubeVideoId,
      title: preset.youtubeTitle,
      author: preset.youtubeAuthor,
      thumbnailUrl: `https://i.ytimg.com/vi/${preset.youtubeVideoId}/hqdefault.jpg`,
      url: `https://www.youtube.com/watch?v=${preset.youtubeVideoId}`,
      mood: "chill",
    });
    toast.push(
      "success",
      isVi
        ? `${preset.emoji} Đã bật không gian "${preset.nameVi}" cho Phòng 3D & Loa nhạc!`
        : `${preset.emoji} Activated "${preset.nameEn}" for 3D Room & Speaker!`,
    );
  }

  function igniteClutchAnd2Min() {
    playFocusStartSfx();
    updateClutch({ ...state, clutchBuffActive: true });
    setMomentumSecLeft(120);
    toast.push(
      "success",
      isVi
        ? "🔥 Đã kích hoạt Buff Nước Rút (×1.5 Xu & +15% CRIT) + Đồng hồ mồi 2 phút!"
        : "🔥 Evening Clutch Buff (×1.5 Coins & +15% CRIT) + 2m Momentum Timer active!",
    );
  }

  function handleSpinRoulette() {
    if (remainingTasks.length === 0 || spinning) return;
    setSpinning(true);
    playTabSwitchSfx();
    let ticks = 0;
    const iv = window.setInterval(() => {
      const sample = remainingTasks[ticks % remainingTasks.length];
      setSpinPreviewTitle(sample?.title ?? null);
      ticks += 1;
      if (ticks >= 12) {
        window.clearInterval(iv);
        const result = spinTaskRoulette(remainingTasks);
        setSpinning(false);
        setSpinPreviewTitle(null);
        if (result) {
          playChestOpenSfx();
          updateClutch({
            ...state,
            clutchBuffActive: true,
            rouletteTaskId: result.taskId,
            rouletteTaskTitle: result.taskTitle,
            rouletteBuff: result.buff.id,
          });
        }
      }
    }, 95);
  }

  const activeSlicerTask = remainingTasks.find((t) => t.id === selectedTaskId) ?? remainingTasks[0] ?? null;
  const currentSteps = activeSlicerTask ? (state.microStepsByTaskId[activeSlicerTask.id] ?? []) : [];

  function ensureSuggestedSteps() {
    if (!activeSlicerTask) return;
    const suggested = buildSuggestedMicroSteps(activeSlicerTask.title, isVi);
    updateClutch({
      ...state,
      microStepsByTaskId: {
        ...state.microStepsByTaskId,
        [activeSlicerTask.id]: suggested,
      },
    });
    playTabSwitchSfx();
  }

  function handleAddCustomStep(e: React.FormEvent) {
    e.preventDefault();
    if (!activeSlicerTask || !newStepText.trim()) return;
    const nextList = [
      ...currentSteps,
      { id: `step-${Date.now()}`, text: newStepText.trim(), done: false },
    ];
    updateClutch({
      ...state,
      microStepsByTaskId: {
        ...state.microStepsByTaskId,
        [activeSlicerTask.id]: nextList,
      },
    });
    setNewStepText("");
    playTabSwitchSfx();
  }

  function handleToggleMicroStep(stepId: string) {
    if (!activeSlicerTask) return;
    const res = toggleMicroStep(state, activeSlicerTask.id, stepId);
    updateClutch(res.state);
    if (res.newlyCompleted) {
      playTaskTickSfx();
      const gl = loadGameLoopState(todayIso);
      saveGameLoopState({ ...gl, coins: gl.coins + 5 });
      toast.push(
        "success",
        isVi ? "✨ Xong 1 bước nhỏ 2 phút! +5 🪙 lấy đà cực tốt!" : "✨ 2-min micro-step done! +5 🪙 momentum!",
      );
      void claimActivityCoinsOnServer({
        reason: "micro_step",
        refId: `${activeSlicerTask.id}:${stepId}`,
        idempotencyKey: `micro-step:${todayIso}:${activeSlicerTask.id}:${stepId}`,
        todayIso,
      });
    }
  }

  function pickNightReward(label: string) {
    const clean = label.trim();
    if (!clean) return;
    playLevelUpSfx();
    updateClutch({ ...state, selectedRewardLabel: clean });
    setCustomReward("");
    toast.push(
      "success",
      isVi ? `🎁 Đã khoá phần thưởng tối nay: "${clean}"!` : `🎁 Locked tonight's reward: "${clean}"!`,
    );
  }

  const activeRouletteBuff = ROULETTE_BUFFS.find((b) => b.id === state.rouletteBuff) ?? null;
  const showGlowBadge = (isEveningHour && remainingTasks.length > 0) || state.clutchBuffActive;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          playTabSwitchSfx();
          setOpen(true);
        }}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11.5px] font-semibold transition-all active:scale-95",
          showGlowBadge
            ? "bg-gradient-to-r from-amber-500/20 to-rose-500/20 text-amber-300 ring-1 ring-amber-400/45 hover:from-amber-500/30 hover:to-rose-500/30"
            : "text-ink-soft hover:bg-surface-2 hover:text-ink",
        )}
      >
        <Flame className={cn("size-3.5", showGlowBadge ? "animate-pulse text-amber-400" : "text-accent")} />
        <span>
          {state.clutchBuffActive
            ? isVi
              ? "🔥 Nước Rút ×1.5"
              : "🔥 Clutch ×1.5"
            : isVi
              ? "Bơm Mood"
              : "Mood Boost"}
        </span>
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={isVi ? "Trung Tâm Bơm Mood & Nước Rút Buổi Tối" : "Evening Clutch & Mood Igniter"}
        >
          <div className="relative max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-amber-400/35 bg-surface p-5 shadow-2xl">
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close"
              className="absolute top-4 right-4 rounded-full border border-line bg-surface-2 p-1.5 text-muted hover:text-ink"
            >
              <X className="size-4" />
            </button>

            <div className="pr-8">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[10.5px] font-bold text-amber-300">
                <Flame className="size-3" />
                {isVi ? "Nước Rút Buổi Tối · Phá Băng Sức Ì" : "Evening Clutch · Beat Low Energy"}
              </span>
              <h2 className="mt-1.5 text-[18px] font-bold text-ink">
                {remainingTasks.length > 0
                  ? isVi
                    ? `Chỉ còn ${remainingTasks.length} việc cuối — vào mood chốt gọn thôi!`
                    : `Only ${remainingTasks.length} tasks left — let's ignite your mood!`
                  : isVi
                    ? "Bạn đã hoàn thành hết việc hôm nay rồi! 🎉"
                    : "All tasks for today are complete! 🎉"}
              </h2>
              {state.selectedRewardLabel ? (
                <p className="mt-1 text-[12px] font-semibold text-emerald-400">
                  🎁 {isVi ? "Phần thưởng tối nay:" : "Tonight's reward:"} {state.selectedRewardLabel}
                </p>
              ) : null}
            </div>

            {/* 4 Compact Mode Tabs */}
            <div className="mt-4 flex flex-wrap gap-1.5">
              {(
                [
                  { id: "ignite", icon: Zap, vi: "⚡ Bơm Mood 60s", en: "⚡ 60s Ignite" },
                  { id: "roulette", icon: Dices, vi: "🎰 Vòng Quay", en: "🎰 Roulette" },
                  { id: "slicer", icon: Scissors, vi: "✂️ Chia 2 Phút", en: "✂️ 2m Slicer" },
                  { id: "reward", icon: Gift, vi: "🎁 Thưởng & Mini-Win", en: "🎁 Reward & 10m" },
                ] as const
              ).map((t) => {
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      playTabSwitchSfx();
                      setTab(t.id);
                    }}
                    className={cn(
                      "rounded-full border px-3 py-1.5 text-[11.5px] font-semibold transition-all active:scale-95",
                      active
                        ? "border-accent bg-accent text-accent-ink"
                        : "border-line bg-surface-2 text-ink-soft hover:border-accent/45 hover:text-ink",
                    )}
                  >
                    {isVi ? t.vi : t.en}
                  </button>
                );
              })}
            </div>

            {/* TAB 1: 60s Mood Igniter */}
            {tab === "ignite" ? (
              <div className="mt-4 space-y-3.5">
                {/* Step 1: 15s Power Breath */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface-2/60 p-3.5">
                  <div className="flex items-center gap-3">
                    <div
                      className={cn(
                        "flex size-11 shrink-0 items-center justify-center rounded-2xl border text-[15px] font-bold transition-transform",
                        breathActive
                          ? "scale-105 border-cyan-400 bg-cyan-500/20 text-cyan-200"
                          : "border-line bg-surface text-accent",
                      )}
                    >
                      {breathActive ? `${breathSecLeft}s` : <Wind className="size-5" />}
                    </div>
                    <div>
                      <p className="text-[12.5px] font-bold text-ink">
                        {isVi ? "Bước 1 · 15 giây Thở Kích Tỉnh" : "Step 1 · 15s Power Breath"}
                      </p>
                      <p className="text-[11px] text-muted">
                        {breathActive
                          ? breathSecLeft % 5 >= 3
                            ? isVi
                              ? "Hít sâu mạnh qua mũi (2s)..."
                              : "Deep inhale through nose..."
                            : breathSecLeft % 5 === 2
                              ? isVi
                                ? "Giữ căng lồng ngực (1s)..."
                                : "Hold crisp (1s)..."
                              : isVi
                                ? "Thở dứt khoát thả lỏng vai (2s)..."
                                : "Sharp exhale & drop shoulders..."
                          : isVi
                            ? "Đánh thức não bộ & xua cơn buồn ngủ trong 15 giây."
                            : "Wake up your brain & shake off evening fatigue in 15s."}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setBreathSecLeft(15);
                      setBreathActive((v) => !v);
                    }}
                    className="rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-3 py-1.5 text-[11.5px] font-bold text-cyan-200 hover:bg-cyan-500/25"
                  >
                    {breathActive ? (isVi ? "Dừng" : "Stop") : isVi ? "Bắt đầu 15s" : "Start 15s"}
                  </button>
                </div>

                {/* Step 2: 1-Click 3D Room Vibe + YouTube Music */}
                <div className="space-y-2 rounded-2xl border border-line bg-surface-2/60 p-3.5">
                  <p className="text-[12.5px] font-bold text-ink">
                    {isVi ? "Bước 2 · Chọn 1 Vibe Phòng 3D + Nhạc Tự Phát" : "Step 2 · 1-Click 3D Vibe + Auto Music"}
                  </p>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {EVENING_VIBE_PRESETS.map((vibe) => (
                      <button
                        key={vibe.id}
                        type="button"
                        onClick={() => activateVibe(vibe)}
                        className="flex flex-col items-start gap-1 rounded-xl border border-line bg-surface p-2.5 text-left transition-all hover:border-accent active:scale-95"
                      >
                        <span className="text-lg">{vibe.emoji}</span>
                        <span className="text-[11.5px] font-bold text-ink">
                          {isVi ? vibe.nameVi : vibe.nameEn}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Step 3: Activate Evening Clutch Buff + 2-Minute Momentum Timer */}
                <div className="rounded-2xl border border-amber-400/40 bg-gradient-to-r from-amber-500/15 via-rose-500/10 to-surface-2 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-[13px] font-bold text-ink">
                        {isVi
                          ? "Bước 3 · Buff Nước Rút (×1.5 Xu · +15% CRIT) + Mồi 2 Phút"
                          : "Step 3 · Clutch Buff (×1.5 Coins · +15% CRIT) + 2m Starter"}
                      </p>
                      <p className="mt-0.5 text-[11px] text-ink-soft">
                        {momentumSecLeft > 0
                          ? isVi
                            ? `⏱ Đang chạy mồi 2 phút: còn ${String(Math.floor(momentumSecLeft / 60)).padStart(2, "0")}:${String(momentumSecLeft % 60).padStart(2, "0")} — cứ làm nhẹ tay là vào guồng!`
                            : `⏱ 2m Momentum running: ${String(Math.floor(momentumSecLeft / 60)).padStart(2, "0")}:${String(momentumSecLeft % 60).padStart(2, "0")} left!`
                          : isVi
                            ? "Chỉ cần làm đúng 2 phút đầu tiên — hiệu ứng Zeigarnik sẽ kéo bạn làm tiếp!"
                            : "Just do the first 2 minutes — momentum takes over automatically!"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={igniteClutchAnd2Min}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-[12px] font-extrabold text-slate-950 shadow-md transition-all hover:bg-amber-400 active:scale-95"
                    >
                      <Flame className="size-4" />
                      {momentumSecLeft > 0
                        ? `${String(Math.floor(momentumSecLeft / 60)).padStart(2, "0")}:${String(momentumSecLeft % 60).padStart(2, "0")}`
                        : isVi
                          ? "Bật Nước Rút 2p!"
                          : "Ignite 2m Clutch!"}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}

            {/* TAB 2: Task Roulette */}
            {tab === "roulette" ? (
              <div className="mt-4 space-y-3.5 text-center">
                <div className="rounded-2xl border border-purple-400/35 bg-gradient-to-b from-purple-500/15 to-surface-2/60 p-5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-purple-300">
                    {isVi ? "Không cần nghĩ — để vòng quay chọn kèo!" : "Beat decision fatigue — spin for 1 task!"}
                  </p>
                  <p className="mt-2 min-h-[28px] text-[17px] font-extrabold text-ink">
                    {spinning
                      ? `🎰 ${spinPreviewTitle ?? "..."}`
                      : state.rouletteTaskTitle
                        ? `🎯 ${state.rouletteTaskTitle}`
                        : isVi
                          ? "Bấm nút bên dưới để quay 1 việc + 1 Kèo Thưởng!"
                          : "Hit spin to pick 1 task + a surprise bonus buff!"}
                  </p>
                  {!spinning && activeRouletteBuff ? (
                    <span className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-500/15 px-3 py-1 text-[11.5px] font-bold text-amber-200">
                      {activeRouletteBuff.emoji} {isVi ? activeRouletteBuff.labelVi : activeRouletteBuff.labelEn}
                    </span>
                  ) : null}

                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      disabled={remainingTasks.length === 0 || spinning}
                      onClick={handleSpinRoulette}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-5 py-2.5 text-[12.5px] font-bold text-accent-ink shadow-md transition-all hover:opacity-95 active:scale-95 disabled:opacity-50"
                    >
                      <Dices className="size-4" />
                      {spinning ? (isVi ? "Đang quay..." : "Spinning...") : isVi ? "🎰 Quay chọn việc" : "🎰 Spin Task"}
                    </button>
                    {state.rouletteTaskId ? (
                      <Link
                        href={`/focus?preset=10&taskId=${encodeURIComponent(state.rouletteTaskId)}`}
                        onClick={() => {
                          playFocusStartSfx();
                          setOpen(false);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-4 py-2.5 text-[12px] font-bold text-emerald-300 hover:bg-emerald-500/25"
                      >
                        <Play className="size-3.5 fill-current" />
                        {isVi ? "Vào làm 10p Mini-Win" : "Start 10m Mini-Win"}
                      </Link>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}

            {/* TAB 3: Micro-Step 2-Minute Slicer */}
            {tab === "slicer" ? (
              <div className="mt-4 space-y-3">
                {remainingTasks.length > 0 ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <select
                        value={activeSlicerTask?.id ?? ""}
                        onChange={(e) => setSelectedTaskId(e.target.value)}
                        className="min-w-0 flex-1 rounded-xl border border-line bg-surface-2 px-3 py-2 text-[12px] font-semibold text-ink focus:border-accent focus:outline-none"
                      >
                        {remainingTasks.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.title}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={ensureSuggestedSteps}
                        className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-accent/45 bg-accent-soft/60 px-3 py-2 text-[11.5px] font-bold text-accent hover:bg-accent hover:text-accent-ink"
                      >
                        <Sparkles className="size-3.5" />
                        {isVi ? "Tự chia 3 bước 2p" : "Auto-slice 3 steps"}
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      {currentSteps.map((step) => (
                        <button
                          key={step.id}
                          type="button"
                          onClick={() => handleToggleMicroStep(step.id)}
                          className={cn(
                            "flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-[12px] transition-all",
                            step.done
                              ? "border-success/40 bg-success-soft/25 text-muted line-through"
                              : "border-line bg-surface-2/60 text-ink hover:border-accent/50",
                          )}
                        >
                          <span className="flex items-center gap-2">
                            {step.done ? (
                              <CheckCircle2 className="size-4 shrink-0 text-success" />
                            ) : (
                              <Circle className="size-4 shrink-0 text-muted" />
                            )}
                            <span>{step.text}</span>
                          </span>
                          {!step.done ? (
                            <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                              +5 🪙
                            </span>
                          ) : null}
                        </button>
                      ))}
                    </div>

                    <form onSubmit={handleAddCustomStep} className="flex gap-2">
                      <input
                        type="text"
                        value={newStepText}
                        onChange={(e) => setNewStepText(e.target.value)}
                        placeholder={isVi ? "Thêm 1 bước siêu nhỏ 2 phút..." : "Add a tiny 2-min step..."}
                        className="flex-1 rounded-xl border border-line bg-surface-2 px-3 py-1.5 text-[12px] text-ink placeholder:text-muted focus:border-accent focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!newStepText.trim()}
                        className="inline-flex items-center gap-1 rounded-xl bg-accent px-3 py-1.5 text-[11.5px] font-bold text-accent-ink disabled:opacity-50"
                      >
                        <Plus className="size-3.5" />
                        {isVi ? "Thêm" : "Add"}
                      </button>
                    </form>
                  </>
                ) : (
                  <p className="text-center text-[12px] text-muted">
                    {isVi ? "Không còn việc nào cần chia nhỏ hôm nay!" : "No unfinished tasks left to slice today!"}
                  </p>
                )}
              </div>
            ) : null}

            {/* TAB 4: Guilt-Free Night Reward Lock-In & 10m Mini-Win */}
            {tab === "reward" ? (
              <div className="mt-4 space-y-3.5">
                <div className="space-y-2 rounded-2xl border border-line bg-surface-2/60 p-3.5">
                  <p className="text-[12.5px] font-bold text-ink">
                    {isVi
                      ? "🎁 Khế Ước Phần Thưởng Tối Nay (Xong nốt là Chill ngay!)"
                      : "🎁 Guilt-Free Night Reward Lock-In"}
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {NIGHT_REWARD_PRESETS.map((rw) => {
                      const label = `${rw.emoji} ${isVi ? rw.labelVi : rw.labelEn}`;
                      const selected = state.selectedRewardLabel === label;
                      return (
                        <button
                          key={rw.id}
                          type="button"
                          onClick={() => pickNightReward(label)}
                          className={cn(
                            "flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-[11.5px] font-semibold transition-all",
                            selected
                              ? "border-emerald-400 bg-emerald-500/15 text-emerald-200"
                              : "border-line bg-surface text-ink hover:border-accent/50",
                          )}
                        >
                          <span>{label}</span>
                          {selected ? <Check className="size-3.5 text-emerald-400" /> : null}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      value={customReward}
                      onChange={(e) => setCustomReward(e.target.value)}
                      placeholder={isVi ? "Hoặc tự viết phần thưởng tối nay..." : "Or type your own tonight reward..."}
                      className="flex-1 rounded-xl border border-line bg-surface px-3 py-1.5 text-[12px] text-ink placeholder:text-muted focus:border-accent focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={!customReward.trim()}
                      onClick={() => pickNightReward(`🎁 ${customReward.trim()}`)}
                      className="rounded-xl bg-accent px-3 py-1.5 text-[11.5px] font-bold text-accent-ink disabled:opacity-50"
                    >
                      {isVi ? "Khoá thưởng" : "Lock in"}
                    </button>
                  </div>
                </div>

                {/* Anti-Perfectionism 10m Mini-Win */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-400/35 bg-indigo-500/10 p-3.5">
                  <div>
                    <p className="flex items-center gap-1.5 text-[12.5px] font-bold text-ink">
                      <Moon className="size-4 text-indigo-300" />
                      {isVi ? "Chế Độ Mini-Win 10 Phút (Chống Cầu Toàn)" : "10-Min Mini-Win (Anti-Perfectionism)"}
                    </p>
                    <p className="mt-0.5 text-[11px] text-ink-soft">
                      {isVi
                        ? "Không cần hoàn hảo 100% — làm gọn 10 phút là giữ vững Streak & nhận Buff ×1.5!"
                        : "Done beats perfect — a clean 10m sprint protects your Streak & earns ×1.5!"}
                    </p>
                  </div>
                  <Link
                    href={
                      remainingTasks[0]
                        ? `/focus?preset=10&taskId=${encodeURIComponent(remainingTasks[0].id)}`
                        : "/focus?preset=10"
                    }
                    onClick={() => {
                      playFocusStartSfx();
                      updateClutch({ ...state, clutchBuffActive: true });
                      setOpen(false);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3.5 py-2 text-[12px] font-bold text-white hover:bg-indigo-400"
                  >
                    <Play className="size-3.5 fill-current" />
                    {isVi ? "Chốt 10p ngay" : "10m Mini-Win"}
                  </Link>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
