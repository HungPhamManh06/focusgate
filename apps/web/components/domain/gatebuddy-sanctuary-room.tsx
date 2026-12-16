"use client";

import dynamic from "next/dynamic";
import { Check, ShoppingBag, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { type RobotMood } from "@/components/ui/ai-robot-avatar";
import {
  buyOrToggleDecor,
  createDefaultGameLoopState,
  GAME_LOOP_UPDATED_EVENT,
  getGateBuddyStage,
  loadGameLoopState,
  SANCTUARY_DECOR_CATALOG,
  saveGameLoopState,
  type GameLoopState,
  type RoomDecorItem,
} from "@/lib/domain/game-loop-engine";
import { playChestOpenSfx, playTabSwitchSfx } from "@/lib/domain/gate-sfx";
import { useLocale } from "@/components/i18n/language-provider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
const GateBuddyRoomDiorama = dynamic(
  () => import("./gatebuddy-room-diorama").then((m) => m.GateBuddyRoomDiorama),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[400px] w-full items-center justify-center rounded-2xl border border-white/10 bg-[#06091b] text-xs text-white/60 sm:h-[460px] lg:h-[500px]">
        ✨ Đang dựng không gian 3D Chill Corner...
      </div>
    ),
  },
);

function slotLabel(slot: RoomDecorItem["slot"], isVi: boolean): string {
  if (slot === "desk") return isVi ? "Trên bàn gỗ" : "On desk";
  if (slot === "wall") return isVi ? "Trên tường/kệ" : "Wall / shelf";
  if (slot === "sky") return isVi ? "Khung cửa sổ" : "Window sky";
  return isVi ? "Trên thảm sàn" : "On floor rug";
}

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
  const [pettedMood, setPettedMood] = useState(false);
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

  const buddyMood: RobotMood = pettedMood
    ? "petted"
    : isFocusing
      ? "focus"
      : completedToday >= 2 || state.comboCount >= 2
        ? "success"
        : "idle";

  function handleBuddyTap() {
    playTabSwitchSfx();
    setPettedMood(true);
    window.setTimeout(() => setPettedMood(false), 1600);
  }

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
          ? `✨ Đã đặt "${item.nameVi}" vào ${slotLabel(item.slot, true).toLowerCase()} trong phòng GateBuddy!`
          : `✨ Placed "${item.nameEn}" in GateBuddy's room!`,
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
              ? "Căn phòng 3D của bạn với bàn học 2 màn hình, giường ngủ, góc tập tạ & GateBuddy tự do di chuyển. Chạm vào sàn để gọi Buddy lại gần!"
              : "Your 3D Chill Corner room with dual-monitor desk, bed, home gym & roaming GateBuddy. Click the floor to summon Buddy!"}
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
        {/* True 3D Isometric Chill Corner Room Canvas */}
        <div className="relative">
          <GateBuddyRoomDiorama
            activeDecorIds={state.activeDecorIds}
            buddyMood={buddyMood}
            buddyStageLevel={stage.level}
            isVi={isVi}
            onBuddyInteract={handleBuddyTap}
          />

          {/* Subtle bottom-left Evolution Glass Pill */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line/70 bg-surface-2/55 px-3.5 py-2 text-[11.5px]">
            <p className="text-ink-soft">
              {completedToday > 0
                ? isVi
                  ? `Hôm nay bạn đã xong ${completedToday} việc — GateBuddy đang tràn đầy năng lượng!`
                  : `${completedToday} tasks cleared today — GateBuddy is thriving!`
                : isVi
                  ? "Chạm vào GateBuddy để chơi cùng, hoặc mở Trang trí để sắm thêm đồ cho căn phòng!"
                  : "Tap GateBuddy to say hi, or open Decor to furnish your cozy studio!"}
            </p>
            <div className="flex min-w-[170px] items-center gap-2">
              <span className="shrink-0 text-[10.5px] text-muted tabular-nums">
                {stage.nextActions
                  ? isVi
                    ? `Tiến hóa ${state.totalActions}/${stage.nextActions}`
                    : `Evo ${state.totalActions}/${stage.nextActions}`
                  : isVi
                    ? "👑 Tối đa"
                    : "👑 Max"}
              </span>
              <Progress value={evoPct} tone="accent" className="h-1.5 w-24" />
              <span className="font-mono text-[10.5px] font-semibold text-accent tabular-nums">
                {evoPct}%
              </span>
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
                    <span className="min-w-0">
                      <span className="block truncate font-medium">
                        {isVi ? item.nameVi : item.nameEn}
                      </span>
                      <span className="block text-[9.5px] text-muted">
                        {slotLabel(item.slot, isVi)}
                      </span>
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
