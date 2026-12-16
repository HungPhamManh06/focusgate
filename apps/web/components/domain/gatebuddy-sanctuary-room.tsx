"use client";

import { Check, ShoppingBag, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { InteractiveGateBuddy, type RobotMood } from "@/components/ui/ai-robot-avatar";
import {
  buyOrToggleDecor,
  createDefaultGameLoopState,
  GAME_LOOP_UPDATED_EVENT,
  getGateBuddyStage,
  loadGameLoopState,
  SANCTUARY_DECOR_CATALOG,
  saveGameLoopState,
  type GameLoopState,
} from "@/lib/domain/game-loop-engine";
import { playChestOpenSfx, playTabSwitchSfx } from "@/lib/domain/gate-sfx";
import { useLocale } from "@/components/i18n/language-provider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

export function GateBuddySanctuaryRoom({
  todayIso,
  completedToday,
  isFocusing = false,
}: {
  todayIso: string;
  completedToday: number;
  isFocusing?: boolean;
}) {
  const isVi = useLocale() === "vi";
  const toast = useToast();
  const [state, setState] = useState<GameLoopState>(() => createDefaultGameLoopState());
  const [shopOpen, setShopOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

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

  const stage = getGateBuddyStage(state.totalActions);
  const evoPct = stage.nextActions
    ? Math.min(
        100,
        Math.round(
          ((state.totalActions - stage.minActions) /
            Math.max(1, stage.nextActions - stage.minActions)) *
            100,
        ),
      )
    : 100;

  const hasGalaxy = state.activeDecorIds.includes("galaxy");
  const hasNeon = state.activeDecorIds.includes("neon");
  const hasRain = state.activeDecorIds.includes("rain");
  const activeItems = SANCTUARY_DECOR_CATALOG.filter((d) => state.activeDecorIds.includes(d.id));

  const buddyMood: RobotMood = isFocusing
    ? "focus"
    : completedToday >= 2 || state.comboCount >= 2
      ? "success"
      : "idle";

  function handleDecorClick(decorId: string) {
    const item = SANCTUARY_DECOR_CATALOG.find((d) => d.id === decorId);
    if (!item) return;
    const res = buyOrToggleDecor(state, decorId);
    if (res.status === "insufficient") {
      toast.push(
        "error",
        isVi
          ? `Cần thêm ${item.cost - state.coins} 🪙 để mua "${item.nameVi}".`
          : `Need ${item.cost - state.coins} more 🪙 for "${item.nameEn}".`,
      );
      return;
    }
    saveGameLoopState(res.state);
    setState(res.state);
    if (res.status === "bought") {
      playChestOpenSfx();
      toast.push(
        "success",
        isVi
          ? `✨ Đã mua & đặt "${item.emoji} ${item.nameVi}" vào phòng GateBuddy!`
          : `✨ Bought & placed "${item.emoji} ${item.nameEn}" in GateBuddy's room!`,
      );
    } else {
      playTabSwitchSfx();
    }
  }

  return (
    <Card className="mt-4 overflow-hidden">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <CardTitle className="flex items-center gap-2 text-[14.5px]">
            <span>{stage.badgeEmoji}</span>
            {isVi
              ? `Phòng GateBuddy · Cấp ${stage.level}: ${stage.nameVi}`
              : `GateBuddy Room · Lv.${stage.level}: ${stage.nameEn}`}
          </CardTitle>
          <p className="mt-0.5 text-[11.5px] text-muted">
            {isVi
              ? "Hoàn thành việc & phiên tập trung để tiến hóa GateBuddy và sắm đồ trang trí phòng."
              : "Complete tasks & focus blocks to evolve GateBuddy and decorate its sanctuary."}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-full border border-line bg-surface-2 px-2.5 py-1 font-mono text-[11px] font-semibold text-ink tabular-nums">
            🪙 {state.coins}
          </span>
          <button
            type="button"
            onClick={() => setShopOpen((v) => !v)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11.5px] font-semibold transition-all active:scale-95",
              shopOpen
                ? "border-accent bg-accent text-accent-ink"
                : "border-line bg-surface-2 text-ink-soft hover:border-accent/45 hover:text-ink",
            )}
          >
            <ShoppingBag className="size-3.5" />
            {isVi
              ? `Trang trí (${state.ownedDecorIds.length}/${SANCTUARY_DECOR_CATALOG.length})`
              : `Decor (${state.ownedDecorIds.length}/${SANCTUARY_DECOR_CATALOG.length})`}
          </button>
        </div>
      </CardHeader>

      <CardContent className="space-y-3 pt-2">
        {/* Illustrated Living Room Stage */}
        <div
          className={cn(
            "relative flex min-h-[168px] flex-col items-center justify-between overflow-hidden rounded-2xl border border-line/80 px-4 py-4 transition-all",
            hasGalaxy
              ? "bg-gradient-to-b from-indigo-950/90 via-slate-900/85 to-surface-2/90"
              : "bg-gradient-to-b from-surface-2/60 to-surface-2/95",
          )}
        >
          {/* Neon aura */}
          {hasNeon ? (
            <div
              aria-hidden
              className="pointer-events-none absolute -top-10 left-1/2 size-44 -translate-x-1/2 rounded-full bg-purple-500/25 blur-3xl"
            />
          ) : null}

          {/* Rain window overlay */}
          {hasRain ? (
            <div
              aria-hidden
              className="pointer-events-none absolute right-4 top-3 rounded-lg border border-sky-400/25 bg-sky-950/50 px-2.5 py-1 text-[11px] text-sky-200"
            >
              🌧️ {isVi ? "Mưa nhẹ ngoài cửa sổ" : "Soft rain outside"}
            </div>
          ) : null}

          {/* Active Decor Shelf */}
          {activeItems.length > 0 ? (
            <div className="relative z-10 flex flex-wrap items-center justify-center gap-2">
              {activeItems.map((item) => (
                <span
                  key={item.id}
                  title={isVi ? item.nameVi : item.nameEn}
                  className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/25 px-2.5 py-0.5 text-[11.5px] text-ink backdrop-blur-sm"
                >
                  <span className="text-[15px]">{item.emoji}</span>
                  <span className="hidden sm:inline">{isVi ? item.nameVi : item.nameEn}</span>
                </span>
              ))}
            </div>
          ) : (
            <p className="relative z-10 text-[11px] text-muted">
              {isVi
                ? "Phòng còn trống — bấm Trang trí để mua món đồ đầu tiên bằng Xu Kỷ Luật!"
                : "Room is cozy & minimal — open Decor to buy your first item with Coins!"}
            </p>
          )}

          {/* Living GateBuddy Avatar */}
          <div className="relative z-10 my-2 flex items-center gap-4">
            <InteractiveGateBuddy size={92} baseMood={buddyMood} isVi={isVi} />
            <div className="max-w-[230px]">
              <p className="text-[12.5px] font-semibold text-ink">
                {completedToday > 0
                  ? isVi
                    ? `Hôm nay bạn đã xong ${completedToday} việc! Tụi mình đang tiến hóa đó ✨`
                    : `${completedToday} tasks cleared today! We're evolving together ✨`
                  : isVi
                    ? "Làm 1 phiên 5p khởi động với mình nhé, mình sẽ lớn lên theo từng việc bạn xong!"
                    : "Start a 5m warm-up with me — I evolve with every win you log!"}
              </p>
              <div className="mt-2">
                <div className="flex items-center justify-between text-[10px] text-muted tabular-nums">
                  <span>
                    {stage.nextActions
                      ? isVi
                        ? `Tiến hóa: ${state.totalActions}/${stage.nextActions} mốc`
                        : `Evolution: ${state.totalActions}/${stage.nextActions}`
                      : isVi
                        ? "👑 Cấp tiến hóa tối đa!"
                        : "👑 Max evolution reached!"}
                  </span>
                  <span>{evoPct}%</span>
                </div>
                <Progress value={evoPct} tone="accent" className="mt-1 h-1.5" />
              </div>
            </div>
          </div>
        </div>

        {/* Expandable Decor Shop */}
        {shopOpen ? (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {SANCTUARY_DECOR_CATALOG.map((item) => {
              const owned = state.ownedDecorIds.includes(item.id);
              const active = state.activeDecorIds.includes(item.id);
              const affordable = state.coins >= item.cost;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleDecorClick(item.id)}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-[11.5px] transition-all active:scale-95",
                    active
                      ? "border-accent bg-accent-soft/60 text-ink"
                      : owned
                        ? "border-success/35 bg-success-soft/25 text-ink-soft hover:border-accent/45"
                        : affordable
                          ? "border-line bg-surface-2/60 text-ink hover:border-accent/50"
                          : "border-line/60 bg-surface-2/30 text-muted opacity-75",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="text-[18px]">{item.emoji}</span>
                    <span className="truncate font-medium">
                      {isVi ? item.nameVi : item.nameEn}
                    </span>
                  </span>
                  {owned ? (
                    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-surface px-2 py-0.5 text-[10px] font-semibold text-success">
                      {active ? (
                        <>
                          <Check className="size-3" /> {isVi ? "Đang đặt" : "On"}
                        </>
                      ) : isVi ? (
                        "Đặt vào"
                      ) : (
                        "Place"
                      )}
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-line bg-surface px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums">
                      <Sparkles className="size-2.5 text-accent" />
                      {item.cost} 🪙
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
