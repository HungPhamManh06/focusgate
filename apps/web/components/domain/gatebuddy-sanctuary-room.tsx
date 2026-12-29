"use client";

import dynamic from "next/dynamic";
import {
  Cat,
  Check,
  CloudRain,
  Coins,
  Coffee,
  Crown,
  Dices,
  Flame,
  Gift,
  Lamp,
  Lock,
  Monitor,
  Music,
  Palette,
  Shield,
  ShoppingBag,
  Sparkles,
  Sprout,
  Swords,
  Trees,
  Trophy,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { type RobotMood } from "@/components/ui/ai-robot-avatar";
import {
  buyOrToggleDecor,
  createDefaultGameLoopState,
  GAME_LOOP_UPDATED_EVENT,
  getGateBuddyStage,
  loadGameLoopState,
  SANCTUARY_DECOR_CATALOG,
  saveGameLoopState,
  setActiveRoomTheme,
  type GameLoopState,
  type RoomDecorItem,
  type RoomTheme3DId,
  type UnopenedLootCrate,
} from "@/lib/domain/game-loop-engine";
import { playChestOpenSfx, playTabSwitchSfx } from "@/lib/domain/gate-sfx";
import {
  claimActivityCoinsOnServer,
  syncServerWalletOnResume,
} from "@/lib/domain/coin-wallet-client";
import { useLocale } from "@/components/i18n/language-provider";
import type { FocusSession } from "@/lib/data/types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { GateBuddyDiceGame } from "./gatebuddy-dice-game";
import { LootCrateModal } from "./loot-crate-modal";
import { MotivationNudgeCard } from "./motivation-station/motivation-nudge-card";
import { MotivationStationPanel } from "./motivation-station/motivation-station-panel";
import { RewardShopPanel } from "./reward-shop/reward-shop-panel";
import { RoomMusicPlayer } from "./room-music-player";
import { LootVaultPanel, SkillTreePanel, SoloLevelingStatsPanel } from "./rpg-progression-tabs";
const STAGE_BADGE_ICONS: Record<number, LucideIcon> = {
  1: Sprout,
  2: Zap,
  3: Shield,
  4: Crown,
};

const DECOR_ICONS: Record<string, LucideIcon> = {
  bonsai: Sprout,
  matcha: Coffee,
  neon: Lamp,
  rain: CloudRain,
  cat: Cat,
  dualscreen: Monitor,
  trophy: Trophy,
  galaxy: Sparkles,
};

const GateBuddyRoomDiorama = dynamic(
  () => import("./gatebuddy-room-diorama").then((m) => m.GateBuddyRoomDiorama),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[400px] w-full items-center justify-center rounded-2xl border border-white/10 bg-[#06091b] text-xs text-white/60 sm:h-[460px] lg:h-[500px]">
        Đang dựng không gian 3D Chill Corner...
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
  focusStatus,
  focusSessionStatus = null,
}: {
  todayIso: string;
  completedToday: number;
  focusStatus?: "loaded" | "empty" | "error";
  focusSessionStatus?: FocusSession["status"] | null;
}) {
  const isVi = useLocale() === "vi";
  const toast = useToast();
  const [state, setState] = useState<GameLoopState>(() => createDefaultGameLoopState());
  const [activeTab, setActiveTab] = useState<
    "none" | "decor" | "music" | "stats" | "skills" | "vault" | "dice" | "rewards" | "motivation"
  >("none");
  const [openingCrate, setOpeningCrate] = useState<UnopenedLootCrate | null>(null);
  const [pettedMood, setPettedMood] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [roomVisible, setRoomVisible] = useState(false);
  const roomStageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setState(loadGameLoopState(todayIso));
    setMounted(true);
    void syncServerWalletOnResume(todayIso);

    const onUpdated = (e: Event) => {
      const detail = (e as CustomEvent<GameLoopState>).detail;
      if (detail) setState(detail);
    };
    const onFocusSync = () => {
      if (!document.hidden) void syncServerWalletOnResume(todayIso);
    };
    window.addEventListener(GAME_LOOP_UPDATED_EVENT, onUpdated);
    window.addEventListener("focus", onFocusSync);
    document.addEventListener("visibilitychange", onFocusSync);
    return () => {
      window.removeEventListener(GAME_LOOP_UPDATED_EVENT, onUpdated);
      window.removeEventListener("focus", onFocusSync);
      document.removeEventListener("visibilitychange", onFocusSync);
    };
  }, [todayIso]);

  // The 3D diorama pulls in three.js (~600 KB). Load it only when the room is
  // close to the viewport so the first dashboard paint stays light.
  useEffect(() => {
    const node = roomStageRef.current;
    if (!mounted || !node || roomVisible) return;
    if (typeof IntersectionObserver === "undefined") {
      setRoomVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setRoomVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "400px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [mounted, roomVisible]);

  if (!mounted) return null;

  const stage = getGateBuddyStage(state.totalActions);
  const StageBadgeIcon = STAGE_BADGE_ICONS[stage.level] ?? Sparkles;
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
    : focusStatus === "error"
      ? "thinking"
      : focusStatus === "loaded" && focusSessionStatus === "running"
        ? "focus"
        : focusStatus === "loaded" && focusSessionStatus === "paused"
          ? "sleepy"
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
          ? `Cần thêm ${item.cost - state.coins} xu để mua "${item.nameVi}".`
          : `Need ${item.cost - state.coins} more coins for "${item.nameEn}".`,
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
          ? `Đã đặt "${item.nameVi}" vào ${slotLabel(item.slot, true).toLowerCase()} trong phòng GateBuddy!`
          : `Placed "${item.nameEn}" in GateBuddy's room!`,
      );
      void claimActivityCoinsOnServer({
        reason: "decor_purchase",
        refId: item.id,
        idempotencyKey: `decor:${item.id}`,
        todayIso,
      });
    } else {
      playTabSwitchSfx();
    }
  }

  return (
    <Card className="mt-4 overflow-hidden">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <CardTitle className="flex items-center gap-2 text-[14.5px]">
            <StageBadgeIcon className="size-4 text-accent" aria-hidden="true" />
            {isVi
              ? `Phòng GateBuddy · Cấp ${stage.level}: ${stage.nameVi}`
              : `GateBuddy Room · Lv.${stage.level}: ${stage.nameEn}`}
          </CardTitle>
          <p className="mt-0.5 text-[11.5px] text-muted">
            {isVi
              ? "Căn phòng 3D của bạn với bàn học 2 màn hình, giường ngủ, góc tập tạ & GateBuddy tự do di chuyển. Chạm vào sàn để gọi Buddy lại gần!"
              : "Your 3D Chill Corner room with dual-monitor desk, bed, home gym & roaming GateBuddy. Click the floor to summon Buddy!"}
          </p>
          {focusStatus === "error" ? (
            <p className="mt-0.5 text-[11px] text-warning">
              {isVi ? "Không thể xác minh trạng thái tập trung." : "Focus status could not be verified."}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2.5 py-1 font-mono text-[11px] font-semibold text-ink tabular-nums">
            <Coins className="size-3.5" aria-hidden="true" /> {state.coins}
          </span>
          {state.skillPoints > 0 ? (
            <button
              type="button"
              onClick={() => {
                playTabSwitchSfx();
                setActiveTab((cur) => (cur === "skills" ? "none" : "skills"));
              }}
              className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-500/15 px-2.5 py-1 font-mono text-[11px] font-bold text-amber-300 transition-all hover:bg-amber-500/25 active:scale-95"
            >
              <Sparkles className="size-3" aria-hidden="true" /> {state.skillPoints} SP
            </button>
          ) : null}
          {state.unopenedCrates.length > 0 ? (
            <button
              type="button"
              onClick={() => setOpeningCrate(state.unopenedCrates[0] ?? null)}
              aria-label={
                isVi
                  ? `Mở hòm chiến lợi phẩm (${state.unopenedCrates.length})`
                  : `Open loot crate (${state.unopenedCrates.length})`
              }
              className="inline-flex animate-pulse items-center gap-1 rounded-full border border-purple-400/60 bg-purple-500/20 px-2.5 py-1 text-[11px] font-bold text-purple-200 transition-all hover:bg-purple-500/30 active:scale-95"
            >
              <Gift className="size-3.5" aria-hidden="true" />
              {state.unopenedCrates.length}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => {
              playTabSwitchSfx();
              setActiveTab((cur) => (cur === "decor" ? "none" : "decor"));
            }}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11.5px] font-semibold transition-all active:scale-95",
              activeTab === "decor"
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
        {/* Daily motivation nudge: one card a day, dismissible for the day */}
        <MotivationNudgeCard isVi={isVi} />

        {/* True 3D Isometric Chill Corner Room Canvas */}
        <div ref={roomStageRef} className="relative">
          {roomVisible ? (
            <GateBuddyRoomDiorama
              activeDecorIds={state.activeDecorIds}
              activeRelicIds={state.activeRelicIds}
              roomTheme={state.activeRoomTheme}
              hasDroneAlly={state.unlockedSkills.includes("drone_ally")}
              isAwakened={completedToday > 0 || state.comboCount > 0}
              buddyMood={buddyMood}
              buddyStageLevel={stage.level}
              isVi={isVi}
              onBuddyInteract={handleBuddyTap}
            />
          ) : (
          <div className="flex h-[400px] w-full items-center justify-center rounded-2xl border border-white/10 bg-[#06091b] text-xs text-white/60 sm:h-[460px] lg:h-[500px]">
            {isVi ? "Đang chuẩn bị không gian 3D Chill Corner..." : "Preparing the 3D Chill Corner..."}
          </div>
        )}

          {/* Compact RPG Tab Strip & Evolution Progress */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-line/70 bg-surface-2/55 px-3 py-2 text-[11.5px]">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "decor", icon: ShoppingBag, vi: "Trang trí 3D", en: "3D Decor" },
                  { id: "dice", icon: Dices, vi: "Xúc Xắc May Rủi", en: "Lucky Dice" },
                  { id: "rewards", icon: Coins, vi: "Đổi thưởng ngoài đời", en: "Real Rewards" },
                  { id: "music", icon: Music, vi: "Âm nhạc YouTube", en: "YouTube Music" },
                  { id: "motivation", icon: Flame, vi: "Trạm động lực", en: "Motivation" },
                  { id: "stats", icon: Swords, vi: "Chỉ số RPG", en: "RPG Stats" },
                  {
                    id: "skills",
                    icon: Trees,
                    vi: `Cây Kỹ Năng${state.skillPoints > 0 ? ` (${state.skillPoints})` : ""}`,
                    en: `Skill Tree${state.skillPoints > 0 ? ` (${state.skillPoints})` : ""}`,
                  },
                  {
                    id: "vault",
                    icon: Gift,
                    vi: `Hòm & Relics${state.unopenedCrates.length > 0 ? ` (${state.unopenedCrates.length})` : ""}`,
                    en: `Vault${state.unopenedCrates.length > 0 ? ` (${state.unopenedCrates.length})` : ""}`,
                  },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      playTabSwitchSfx();
                      setActiveTab((cur) => (cur === tab.id ? "none" : tab.id));
                    }}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-all active:scale-95",
                      active
                        ? "border-accent bg-accent text-accent-ink"
                        : "border-line/80 bg-surface/80 text-ink-soft hover:border-accent/45 hover:text-ink",
                    )}
                  >
                    <Icon className="size-3" />
                    {isVi ? tab.vi : tab.en}
                  </button>
                );
              })}
            </div>

            <div className="flex min-w-[170px] items-center gap-2">
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted tabular-nums">
                {stage.nextActions ? (
                  isVi
                    ? `Tiến hóa ${state.totalActions}/${stage.nextActions}`
                    : `Evo ${state.totalActions}/${stage.nextActions}`
                ) : (
                  <>
                    <Crown className="size-3.5 text-amber-400" aria-hidden="true" />
                    {isVi ? "Tối đa" : "Max"}
                  </>
                )}
              </span>
              <Progress value={evoPct} tone="accent" className="h-1.5 w-24" />
              <span className="font-mono text-[11px] font-semibold text-accent tabular-nums">
                {evoPct}%
              </span>
            </div>
          </div>
        </div>

        {/* Tab 1: 3D Decor Shop + Skill-Tree 3D Room Lighting Switcher */}
        {activeTab === "decor" ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line/70 bg-surface-2/45 px-3 py-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink-soft">
                <Palette className="size-3.5 text-accent" />
                {isVi ? "Ánh sáng phòng 3D:" : "3D Room Lighting:"}
              </span>
              {(
                [
                  { id: "classic" as RoomTheme3DId, labelVi: "Chill Corner", labelEn: "Chill Corner", unlocked: true },
                  {
                    id: "cyberpunk" as RoomTheme3DId,
                    labelVi: "Cyberpunk Neon",
                    labelEn: "Cyberpunk Neon",
                    unlocked: state.unlockedSkills.includes("theme_cyberpunk"),
                  },
                  {
                    id: "kyoto" as RoomTheme3DId,
                    labelVi: "Zen Kyoto Gold",
                    labelEn: "Zen Kyoto Gold",
                    unlocked: state.unlockedSkills.includes("theme_kyoto"),
                  },
                ]
              ).map((th) => (
                <button
                  key={th.id}
                  type="button"
                  disabled={!th.unlocked}
                  onClick={() => {
                    const next = setActiveRoomTheme(state, th.id);
                    saveGameLoopState(next);
                    setState(next);
                    playTabSwitchSfx();
                  }}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-all",
                    state.activeRoomTheme === th.id
                      ? "border-accent bg-accent text-accent-ink"
                      : th.unlocked
                        ? "border-line bg-surface text-ink-soft hover:border-accent/45"
                        : "border-dashed border-line/70 bg-surface/40 text-muted opacity-60",
                  )}
                >
                  {!th.unlocked ? <Lock className="size-3" aria-hidden="true" /> : null}
                  {isVi ? th.labelVi : th.labelEn}
                </button>
              ))}
            </div>

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {SANCTUARY_DECOR_CATALOG.map((item) => {
                const owned = state.ownedDecorIds.includes(item.id);
                const active = state.activeDecorIds.includes(item.id);
                const affordable = state.coins >= item.cost;
                const DecorIcon = DECOR_ICONS[item.id] ?? Sparkles;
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
                      <DecorIcon className="size-[18px] shrink-0 text-accent" aria-hidden="true" />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">
                          {isVi ? item.nameVi : item.nameEn}
                        </span>
                        <span className="block text-[11px] text-muted">
                          {slotLabel(item.slot, isVi)}
                        </span>
                      </span>
                    </span>
                    {owned ? (
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-surface px-2 py-0.5 text-[11px] font-semibold text-success">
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
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-line bg-surface px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums">
                        <Sparkles className="size-2.5 text-accent" aria-hidden="true" />
                        {item.cost} <Coins className="size-3" aria-hidden="true" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* Tab 1b: Always-Mounted YouTube Room Music Player + History (keeps playing across tab switches!) */}
        <RoomMusicPlayer visible={activeTab === "music"} isVi={isVi} />

        {/* Tab 2: Solo Leveling 4-Stat Radar */}
        {activeTab === "stats" ? <SoloLevelingStatsPanel state={state} isVi={isVi} /> : null}

        {/* Tab 3: 3-Branch Personal Skill Tree */}
        {activeTab === "skills" ? (
          <SkillTreePanel state={state} isVi={isVi} onStateChange={setState} />
        ) : null}

        {/* Tab 4: Xúc Xắc May Rủi (Tài Xỉu) with room coins */}
        {activeTab === "dice" ? (
          <GateBuddyDiceGame state={state} isVi={isVi} onStateChange={setState} />
        ) : null}

        {/* Tab 6: Real-Life Reward Shop — đổi xu lấy món ngoài đời */}
        {activeTab === "rewards" ? <RewardShopPanel isVi={isVi} todayIso={todayIso} /> : null}

        {/* Tab 7: Trạm động lực — video/ảnh truyền cảm hứng của riêng bạn */}
        {activeTab === "motivation" ? <MotivationStationPanel isVi={isVi} /> : null}

        {/* Tab 5: Loot Crates & 3D Exclusive Relics Vault */}
        {activeTab === "vault" ? (
          <LootVaultPanel
            state={state}
            isVi={isVi}
            onOpenCrate={(crate) => setOpeningCrate(crate)}
            onStateChange={setState}
          />
        ) : null}
      </CardContent>

      <LootCrateModal
        crate={openingCrate}
        state={state}
        isVi={isVi}
        onClose={() => setOpeningCrate(null)}
        onStateChange={setState}
      />
    </Card>
  );
}
