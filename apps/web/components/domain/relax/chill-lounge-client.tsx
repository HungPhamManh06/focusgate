"use client";

import {
  ArrowLeft,
  Coffee,
  Flame,
  Gamepad2,
  Heart,
  Music,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Wind,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { playBreathChime } from "@/lib/domain/relax-audio";
import { claimActivityCoinsOnServer } from "@/lib/domain/coin-wallet-client";
import { loadGameLoopState, saveGameLoopState } from "@/lib/domain/game-loop-engine";
import { useToast } from "@/components/ui/toast";
import { Button, buttonVariants } from "@/components/ui/button";
import { handleTabListKeyDown } from "@/components/ui/tab-keys";
import { cn } from "@/lib/utils";
import { GateBuddyPlayPanel } from "./gatebuddy-play-panel";
import { GuidedResetPanel } from "./guided-reset-panel";
import { KalimbaPanel } from "./kalimba-panel";
import { MiniGamesPanel } from "./mini-games-panel";
import { WorryDissolverPanel } from "./worry-dissolver-panel";
import { ZenToysPanel } from "./zen-toys-panel";

type RelaxTab = "zen" | "breath" | "games" | "kalimba" | "worry" | "buddy";

const TABS: Array<{
  id: RelaxTab;
  labelVi: string;
  labelEn: string;
  icon: typeof Sparkles;
}> = [
  { id: "zen", labelVi: "Zen & Bóp Bóng", labelEn: "Zen & Tactile", icon: Sparkles },
  { id: "breath", labelVi: "Hít Thở & Mắt", labelEn: "Breathing & Eyes", icon: Wind },
  { id: "games", labelVi: "Mini-Game", labelEn: "Mini-Games", icon: Gamepad2 },
  { id: "kalimba", labelVi: "Đàn Kalimba", labelEn: "Kalimba", icon: Music },
  { id: "worry", labelVi: "Đốt Nỗi Lo", labelEn: "Worry Dissolver", icon: Flame },
  { id: "buddy", labelVi: "GateBuddy", labelEn: "GateBuddy", icon: Heart },
];

export function ChillLoungeClient({ isVi }: { isVi: boolean }) {
  const [tab, setTab] = useState<RelaxTab>("zen");
  const toast = useToast();

  // Break Guard Timer (3m / 5m / 10m) to keep relaxation intentional & bounded
  const [durationSec, setDurationSec] = useState(5 * 60);
  const [remainingSec, setRemainingSec] = useState(5 * 60);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          setRunning(false);
          playBreathChime("exhale");
          const todayIso = new Date().toISOString().slice(0, 10);
          const gl = loadGameLoopState(todayIso);
          saveGameLoopState({ ...gl, coins: gl.coins + 8 });
          toast.push(
            "success",
            isVi
              ? "🌿 Xong phiên nghỉ phục hồi! +8 🪙 (tối đa 3 lần/ngày)"
              : "🌿 Mindful break finished! +8 🪙 (up to 3x/day)",
          );
          const slot = Math.floor(Date.now() / 60_000);
          void claimActivityCoinsOnServer({
            reason: "chill_reset",
            refId: `break-${durationSec}s`,
            idempotencyKey: `chill-reset:${todayIso}:${slot}`,
            todayIso,
          });
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, durationSec, isVi, toast]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key >= "1" && e.key <= "6") {
        const nextTab = TABS[Number(e.key) - 1];
        if (nextTab) {
          e.preventDefault();
          setTab(nextTab.id);
        }
      } else if (e.code === "Space" && target?.tagName !== "BUTTON") {
        e.preventDefault();
        setRemainingSec((rem) => (rem === 0 ? durationSec : rem));
        setRunning((r) => !r);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [durationSec]);

  function selectBreak(mins: number) {
    setRunning(false);
    setDurationSec(mins * 60);
    setRemainingSec(mins * 60);
  }

  const mm = String(Math.floor(remainingSec / 60)).padStart(2, "0");
  const ss = String(remainingSec % 60).padStart(2, "0");
  const elapsedPct =
    durationSec > 0
      ? Math.min(100, Math.max(0, Math.round(((durationSec - remainingSec) / durationSec) * 100)))
      : 0;

  return (
    <div className="space-y-5">
      {/* Shared Break Guard Timer Bar */}
      <section className="surface-card relative overflow-hidden p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl border border-success/35 bg-success-soft/50 text-success">
            <Coffee className="size-5" aria-hidden />
          </span>
          <div>
            <p className="text-[11px] font-semibold tracking-wider text-muted uppercase">
              {isVi ? "Đồng hồ Nghỉ Giới Hạn" : "Break Guard Timer"}
            </p>
            <div className="mt-0.5 flex items-baseline gap-2.5">
              <span className="font-mono text-[24px] font-bold leading-none text-ink tabular-nums">
                {mm}:{ss}
              </span>
              <div className="flex items-center gap-1">
                {[3, 5, 10].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => selectBreak(m)}
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[10.5px] font-medium transition-colors",
                      durationSec === m * 60
                        ? "border-success bg-success text-white"
                        : "border-line bg-surface-2/60 text-muted hover:text-ink",
                    )}
                  >
                    {m}p
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={running ? "outline" : "primary"}
            onClick={() => {
              if (remainingSec === 0) setRemainingSec(durationSec);
              setRunning((r) => !r);
            }}
          >
            {running ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
            {running
              ? isVi
                ? "Tạm dừng"
                : "Pause"
              : isVi
                ? "Bắt đầu giờ nghỉ"
                : "Start break"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setRunning(false);
              setRemainingSec(durationSec);
            }}
          >
            <RotateCcw className="size-3.5" />
          </Button>
          <Link href="/discover/jar" className={buttonVariants({ variant: "subtle", size: "sm" })}>
            <Sparkles className="size-3.5" />
            {isVi ? "Mở Hũ Chiến Thắng" : "Open Victory Jar"}
          </Link>
          <Link href="/focus" className={buttonVariants({ variant: "outline", size: "sm" })}>
            <ArrowLeft className="size-3.5" />
            {isVi ? "Về Phòng Tập Trung" : "Back to Focus"}
          </Link>
        </div>
        </div>
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-1 bg-line/40"
        >
          <div
            className="h-full bg-success transition-[width] duration-700 ease-linear"
            style={{ width: `${elapsedPct}%` }}
          />
        </div>
      </section>

      {remainingSec === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent/40 bg-accent-soft/60 px-4 py-3 text-[12.5px]">
          <span className="font-semibold text-ink">
            {isVi
              ? "Hết giờ xả hơi rồi — tâm trí đã tươi mới, quay lại phiên tập trung tiếp theo nhé!"
              : "Break complete — mind refreshed and ready for your next focus sprint!"}
          </span>
          <Link href="/focus" className={buttonVariants({ variant: "primary", size: "sm" })}>
            {isVi ? "Vào Phòng Tập Trung →" : "Enter Focus Room →"}
          </Link>
        </div>
      ) : null}

      {/* 6-Tab Chill Navigation */}
      <div
        role="tablist"
        aria-label={isVi ? "Các góc thư giãn" : "Relaxation activities"}
        className="flex flex-wrap gap-2"
      >
        {TABS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              id={`relax-tab-${item.id}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`relax-panel-${item.id}`}
              tabIndex={active ? 0 : -1}
              onClick={() => setTab(item.id)}
              onKeyDown={handleTabListKeyDown}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[12px] font-medium transition-all active:scale-95",
                active
                  ? "border-accent bg-accent font-semibold text-accent-ink shadow-[0_0_16px_-4px_var(--accent)]"
                  : "border-line bg-surface text-ink-soft hover:border-accent/45 hover:text-ink",
              )}
            >
              <Icon className="size-3.5" aria-hidden />
              {isVi ? item.labelVi : item.labelEn}
            </button>
          );
        })}
      </div>

      {/* Active Relaxation Panel */}
      <div
        id={`relax-panel-${tab}`}
        role="tabpanel"
        aria-labelledby={`relax-tab-${tab}`}
      >
        {tab === "zen" ? (
          <ZenToysPanel isVi={isVi} />
        ) : tab === "breath" ? (
          <GuidedResetPanel isVi={isVi} />
        ) : tab === "games" ? (
          <MiniGamesPanel isVi={isVi} />
        ) : tab === "kalimba" ? (
          <KalimbaPanel isVi={isVi} />
        ) : tab === "worry" ? (
          <WorryDissolverPanel isVi={isVi} />
        ) : (
          <GateBuddyPlayPanel isVi={isVi} />
        )}
      </div>
    </div>
  );
}
