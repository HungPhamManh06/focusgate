"use client";

import { Flame, Play, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import {
  EVENING_CLUTCH_UPDATED_EVENT,
  loadEveningClutchState,
} from "@/lib/domain/evening-clutch-engine";
import { trackMoodRecoveryEvent } from "@/lib/domain/mood-recovery-analytics";
import {
  openMoodRecovery,
  type MoodRecoverySource,
} from "@/lib/domain/mood-recovery-events";
import { useLocale } from "@/components/i18n/language-provider";
import { cn } from "@/lib/utils";

export interface ClutchTaskCandidate {
  id: string;
  title: string;
  kind?: string;
  status?: "todo" | "in_progress" | "completed" | "cancelled";
  inTodayPlan?: boolean;
}

const CARD_IMPRESSION_KEY = "focusgate:mood-recovery:impression-card";

export function EveningClutchLauncher({
  todayIso,
  remainingTasks,
  variant = "pill",
  contextTaskId = null,
  source,
  tasksAvailable = true,
}: {
  todayIso: string;
  remainingTasks: ClutchTaskCandidate[];
  variant?: "pill" | "card";
  contextTaskId?: string | null;
  source?: MoodRecoverySource;
  tasksAvailable?: boolean;
}) {
  const isVi = useLocale() === "vi";
  const [buffActive, setBuffActive] = useState(false);

  useEffect(() => {
    if (variant !== "pill") return;
    setBuffActive(loadEveningClutchState(todayIso).clutchBuffActive);
    const onUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ clutchBuffActive?: boolean }>).detail;
      if (detail) setBuffActive(Boolean(detail.clutchBuffActive));
    };
    window.addEventListener(EVENING_CLUTCH_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(EVENING_CLUTCH_UPDATED_EVENT, onUpdated);
  }, [todayIso, variant]);

  useEffect(() => {
    if (variant !== "card") return;
    let seen = false;
    try {
      seen = window.sessionStorage.getItem(CARD_IMPRESSION_KEY) === "1";
      if (!seen) window.sessionStorage.setItem(CARD_IMPRESSION_KEY, "1");
    } catch {
      // If sessionStorage is blocked, report one impression for this mount.
    }
    if (!seen) {
      trackMoodRecoveryEvent("mood_recovery_impression", {
        source: source ?? "dashboard_card",
      });
    }
  }, [variant, source]);

  function open(autoSpin: boolean, resolvedSource: MoodRecoverySource) {
    openMoodRecovery({
      todayIso,
      tasks: remainingTasks,
      contextTaskId,
      source: resolvedSource,
      autoSpin,
    });
  }

  if (variant === "card") {
    return (
      <section
        aria-label={isVi ? "Random Restart — phục hồi động lực" : "Random Restart — mood recovery"}
        className="relative overflow-hidden rounded-2xl border border-violet-400/25 bg-gradient-to-br from-[#1a1035] via-[#12101f] to-[#0b1220] p-4 text-white shadow-card sm:p-5"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute -top-16 right-8 size-44 rounded-full bg-violet-500/25 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-20 left-1/3 size-40 rounded-full bg-cyan-500/15 blur-3xl"
        />
        <div className="relative flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl border border-violet-300/30 bg-violet-500/20 text-violet-200">
              <Sparkles className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-violet-300">
                Random Restart · Mood Recovery
              </p>
              <h2 className="mt-0.5 text-[16px] font-extrabold leading-tight text-white">
                {isVi ? "Đang mất mood?" : "Losing your mood?"}
              </h2>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-white/65">
                {isVi
                  ? "Thử một thử thách ngẫu nhiên trong 5 phút."
                  : "Try a random challenge in 5 minutes."}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!tasksAvailable}
              onClick={() => {
                if (!tasksAvailable) return;
                open(true, source ?? "dashboard_card");
              }}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-500 to-cyan-500 px-4 py-2.5 text-[12.5px] font-extrabold text-white shadow-[0_8px_22px_-10px_rgba(139,92,246,.9)] transition-transform hover:scale-[1.02] active:scale-95 disabled:opacity-50"
            >
              <Play className="size-3.5 fill-current" aria-hidden="true" />
              {isVi ? "Restart" : "Restart"}
            </button>
            <button
              type="button"
              disabled={!tasksAvailable}
              onClick={() => {
                if (!tasksAvailable) return;
                open(false, source ?? "dashboard_card");
              }}
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-[11.5px] font-semibold text-white/75 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-50"
            >
              {isVi ? "Tự chọn" : "Pick a tool"}
            </button>
          </div>
        </div>
      </section>
    );
  }

  const resolvedSource = source ?? "dashboard";

  return (
          <button
      type="button"
      disabled={!tasksAvailable}
      onClick={() => {
        if (!tasksAvailable) return;
        open(false, resolvedSource);
      }}
      className={cn(
        "inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11.5px] font-semibold transition-all active:scale-95",
        buffActive
          ? "bg-gradient-to-r from-amber-500/20 to-rose-500/20 text-amber-300 ring-1 ring-amber-400/45 hover:from-amber-500/30 hover:to-rose-500/30"
          : "text-ink-soft hover:bg-surface-2 hover:text-ink",
      )}
    >
      {buffActive ? (
        <Flame className="size-3.5 animate-pulse text-amber-400" aria-hidden="true" />
      ) : (
        <Sparkles className="size-3.5 text-violet-400" aria-hidden="true" />
      )}
      <span>
        {buffActive
          ? isVi
            ? "Nước Rút ×1.5"
            : "Clutch ×1.5"
          : isVi
            ? "Đang mất mood?"
            : "Losing mood?"}
      </span>
    </button>
  );
}
