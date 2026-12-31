"use client";

import {
  AlertTriangle,
  Check,
  Clock3,
  Coffee,
  Columns2,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wind,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  cancelFocusAction,
  completeFocusAction,
  pauseFocusAction,
  resumeFocusAction,
} from "@/lib/actions/focus";
import { formatClock, formatMinutes } from "@/lib/data/format";
import { applyAuthoritativeServerBalance } from "@/lib/domain/coin-wallet-client";
import type { FocusSession } from "@/lib/data/types";
import { trackFocusSessionEvent } from "@/lib/domain/focus-session-analytics";
import { rankFocusXp } from "@/lib/domain/rank-focus-xp";
import { trackMoodRecoveryEvent } from "@/lib/domain/mood-recovery-analytics";
import {
  browserLocalDateKey,
  openMoodRecovery,
} from "@/lib/domain/mood-recovery-events";
import {
  dismissMoodRecoveryNudge,
  loadMoodRecoveryNudgeState,
  MOOD_RECOVERY_NUDGE_CONFIG,
  recordMoodRecoveryNudgeShown,
  saveMoodRecoveryNudgeState,
  setMoodRecoveryNudgesDisabled,
  shouldShowMoodRecoveryNudge,
} from "@/lib/domain/mood-recovery-nudge";
import { RANK_DAILY_XP_CAP } from "@/lib/domain/rank-config";
import {
  computeFocusTimerState,
  executeFocusCancelFlow,
  executeFocusCompleteFlow,
  formatFocusModeLabel,
  getFocusSubmissionUiLabels,
  type FocusSubmissionState,
} from "@/lib/domain/focus-timer-state";
import { useLocale } from "@/components/i18n/language-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MobileDisclosure } from "@/components/ui/mobile-disclosure";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FocusSoundscape } from "@/components/focus-soundscape";
import { AdaptiveFocusRadio } from "@/components/domain/adaptive-focus-radio";
import { Studio } from "./studio";
import { FocusSanctuaryTools } from "@/components/domain/focus-sanctuary-tools";
import { BREAK_AUTOSTART_STORAGE_KEY, BREAK_START_EVENT } from "./break-timer-card";
import { INTENTION_STORAGE_KEY } from "./focus-intention-card";
import { DEBRIEF_STORAGE_KEY } from "@/components/domain/session-debrief-modal";
import { broadcastFocusGateSync } from "@/components/shell/live-sync-heartbeat";
import { ProgressRing } from "@/components/ui/progress";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import {
  isFocusPipSupported,
  openFocusPipWindow,
  type FocusPipController,
  type FocusPipSource,
} from "@/lib/client/focus-pip-window";

/**
 * What LIFE RANK will pay for a verified session, using the same rule as the
 * trigger. Display only: the database decides, and the shared daily cap can
 * still reduce the amount. A short or unlinked session earns nothing, so the
 * screen says why instead of staying silent.
 */
function buildRankFocusHint(
  submission: FocusSubmissionState,
  linkedTask: boolean,
  isVi: boolean,
): string | null {
  if (submission.status !== "verified" || !submission.verification.isValid) {
    return null;
  }
  const xp = rankFocusXp(submission.verification.creditedMinutes);
  if (xp <= 0) {
    return isVi
      ? "Phiên chưa đạt mốc 25 phút tập trung hợp lệ nên chưa có XP Rank."
      : "Below the first 25 credited minutes, so this session earns no LIFE RANK XP.";
  }
  if (!linkedTask) {
    return isVi
      ? `XP Rank của phiên: +${xp} XP · Cá nhân (không giới hạn XP/ngày).`
      : `LIFE RANK value: +${xp} XP · Personal (unlimited daily XP).`;
  }
  return isVi
    ? `XP Rank của phiên: +${xp} XP (không giới hạn XP/ngày).`
    : `LIFE RANK value: +${xp} XP (unlimited daily XP).`;
}

function AnimatedClock({ value }: { value: string }) {
  return (
    <span aria-hidden="true" className="inline-flex items-baseline tabular-nums">
      {value.split("").map((ch, index) => (
        <span
          key={`${index}-${ch}`}
          className={ch === ":" ? "inline-block" : "fg-clock-digit inline-block"}
        >
          {ch}
        </span>
      ))}
    </span>
  );
}

function vietnameseTimer(state: ReturnType<typeof computeFocusTimerState>, stopwatch: boolean) {
  const { elapsedMinutes, plannedMinutes, minValidMinutes, maxCreditedMinutes } = state;
  const label = state.isPaused ? "Tạm dừng"
    : state.isCreditLimitReached ? "Đã đạt giới hạn"
    : state.isImpossibleConfiguration ? "Chưa đủ điều kiện"
    : stopwatch ? "Đang bấm giờ"
    : state.isOvertime ? "Vượt mục tiêu"
    : state.isTargetReached ? "Đã đạt mục tiêu" : "Đang tập trung";
  return {
    ...state,
    statusHeader: label,
    ringLabel: label,
    subLabel: stopwatch ? `${elapsedMinutes} phút` : `${elapsedMinutes} / ${plannedMinutes} phút`,
    bannerTitle: state.isImpossibleConfiguration ? "Thời lượng chưa đủ để ghi nhận"
      : state.isPaused || state.isTargetReached || state.isCreditLimitReached ? label
      : state.meetsMinimumThreshold ? "Đã đủ thời gian tối thiểu" : `Cần ít nhất ${minValidMinutes} phút`,
    bannerMessage: state.isImpossibleConfiguration
      ? `Phiên này được tính tối đa ${maxCreditedMinutes} phút. Hãy chọn phiên mới dài ít nhất ${minValidMinutes} phút.`
      : state.isPaused ? "Thời gian tạm dừng được loại khỏi phiên."
      : state.isCreditLimitReached ? `Phiên này đã đạt mức tối đa ${maxCreditedMinutes} phút.`
      : !state.meetsMinimumThreshold ? `Còn ${minValidMinutes - elapsedMinutes} phút để đạt ngưỡng ghi nhận.`
      : "Bạn có thể tiếp tục hoặc kết thúc để đồng bộ tiến độ.",
  };
}

export function FocusTimer({
  initialNow,
  session,
  minValidMinutes,
  completed = 0, completedSeconds, timezone, owner,
  queueItems = [],
}: {
  initialNow: number;
  session: FocusSession;
  minValidMinutes: number;
  completed?: number;
  completedSeconds: number;
  timezone: string;
  owner: string;
  queueItems?: Array<{ id: string; title: string; requiredMinutes: number }>;
}) {
  const isVi = useLocale() === "vi";
  const router = useRouter();
  const [now, setNow] = useState(initialNow);
  const [keepFocusingOvertime, setKeepFocusingOvertime] = useState(false);
  const [submission, setSubmission] = useState<FocusSubmissionState>({ status: "idle" });
  const [pending, startTransition] = useTransition();
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [studioOffset,setStudioOffset]=useState(0);
  const [zenMode, setZenMode] = useState(false);
  const [breatheMode, setBreatheMode] = useState(false);
  const [nudgeVisible, setNudgeVisible] = useState(false);
  const [extraGoalMinutes, setExtraGoalMinutes] = useState(0);
  const [splitView, setSplitView] = useState(false);
  const [splitTab, setSplitTab] = useState<"notes" | "queue">("notes");
  const [splitNote, setSplitNote] = useState("");
  const [pinnedIntention, setPinnedIntention] = useState("");
  const [lastTrigger, setLastTrigger] = useState<string | null>(null);
  const [zenControlsDimmed, setZenControlsDimmed] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(INTENTION_STORAGE_KEY)?.trim();
      if (saved) setPinnedIntention(saved);
    } catch {
      // ignore
    }
  }, []);

  function logDistractionTrigger(tag: string) {
    setLastTrigger(tag);
    try {
      const raw = JSON.parse(window.localStorage.getItem("focusgate:distraction-triggers") || "{}") as Record<string, number>;
      raw[tag] = (raw[tag] ?? 0) + 1;
      window.localStorage.setItem("focusgate:distraction-triggers", JSON.stringify(raw));
    } catch {
      // ignore
    }
  }
  const [clockStyle, setClockStyle] = useState<"dial" | "flip" | "minimal">("dial");
  const [pipSupported, setPipSupported] = useState(false);
  const [pipActive, setPipActive] = useState(false);
  const pipDomRef = useRef<FocusPipController | null>(null);

  useEffect(() => {
    setPipSupported(
      typeof window !== "undefined" &&
        "documentPictureInPicture" in window,
    );
    return () => {
      try {
        pipDomRef.current?.close();
        pipDomRef.current = null;
      } catch {
        // ignore
      }
    };
  }, []);

  // FocusGate 25.0: Press 'Z' to toggle Zen Focus mode anytime (outside inputs)
  useEffect(() => {
    const onZenKey = (event: KeyboardEvent) => {
      if ((event.key === "z" || event.key === "Z") && !event.metaKey && !event.ctrlKey && !event.altKey) {
        const tag = (event.target as HTMLElement | null)?.tagName;
        const isEditable = (event.target as HTMLElement | null)?.isContentEditable;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || isEditable) return;
        event.preventDefault();
        setZenMode((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onZenKey);
    return () => window.removeEventListener("keydown", onZenKey);
  }, []);

  useEffect(() => {
    if (!zenMode) {
      setZenControlsDimmed(false);
      return;
    }
    let idleTimer = window.setTimeout(() => setZenControlsDimmed(true), 3000);
    const wake = () => {
      setZenControlsDimmed(false);
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => setZenControlsDimmed(true), 3000);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setZenMode(false);
      else wake();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousemove", wake);
    window.addEventListener("pointerdown", wake);
    return () => {
      window.clearTimeout(idleTimer);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousemove", wake);
      window.removeEventListener("pointerdown", wake);
    };
  }, [zenMode]);
  const [optimisticSession, setOptimisticSession] = useState<{
    status: "running" | "paused";
    pausedAt: string | null;
    pausedSeconds: number;
  }>(() => ({
    status: session.status === "paused" ? "paused" : "running",
    pausedAt: session.pausedAt ?? null,
    pausedSeconds: session.pausedSeconds ?? 0,
  }));
  const inFlightRef = useRef(false);
  const pauseInFlightRef = useRef(false);
  const [pausePending, setPausePending] = useState(false);
  const completionTrackedRef = useRef(false);
  const nudgeEvaluatedSessionRef = useRef<string | null>(null);
  const toast = useToast();

  useEffect(() => {
    setOptimisticSession({
      status: session.status === "paused" ? "paused" : "running",
      pausedAt: session.pausedAt ?? null,
      pausedSeconds: session.pausedSeconds ?? 0,
    });
  }, [session.status, session.pausedAt, session.pausedSeconds]);

  // Proactive nudge policy: only while paused, once per session, with cooldown.
  useEffect(() => {
    if (optimisticSession.status !== "paused") {
      setNudgeVisible(false);
      return;
    }
    if (nudgeEvaluatedSessionRef.current === session.id) return;
    nudgeEvaluatedSessionRef.current = session.id;
    const state = loadMoodRecoveryNudgeState();
    const now = Date.now();
    if (
      !shouldShowMoodRecoveryNudge(state, {
        sessionId: session.id,
        paused: true,
        nowMs: now,
        config: MOOD_RECOVERY_NUDGE_CONFIG,
      })
    ) {
      setNudgeVisible(false);
      return;
    }
    saveMoodRecoveryNudgeState(
      recordMoodRecoveryNudgeShown(state, session.id, now),
    );
    setNudgeVisible(true);
    trackMoodRecoveryEvent("mood_recovery_impression", {
      source: "focus_pause_nudge",
    });
  }, [optimisticSession.status, session.id]);

  function openMoodRecoveryFromFocus(
    source: "focus_mode" | "focus_pause_nudge",
  ) {
    const tasks = session.taskId
      ? [
          {
            id: session.taskId,
            title:
              session.taskTitle ??
              (isVi ? "Việc đang làm" : "Current task"),
            status: "in_progress" as const,
            inTodayPlan: true,
          },
        ]
      : [];
    openMoodRecovery({
      todayIso: browserLocalDateKey(),
      tasks,
      contextTaskId: session.taskId,
      source,
    });
  }

  function dismissFocusNudge() {
    const state = loadMoodRecoveryNudgeState();
    saveMoodRecoveryNudgeState(dismissMoodRecoveryNudge(state, session.id));
    setNudgeVisible(false);
  }

  function disableFocusNudges() {
    const state = loadMoodRecoveryNudgeState();
    saveMoodRecoveryNudgeState(setMoodRecoveryNudgesDisabled(state, true));
    setNudgeVisible(false);
    toast.push(
      "success",
      isVi
        ? "Đã tắt gợi ý Random Restart trong Focus."
        : "Random Restart suggestions in Focus are now off.",
    );
  }

  // Always use the session's snapshotted minValidMinutes (falling back to workspace setting
  // only if an older unmigrated object lacked the field). This guarantees a settings change
  // during an active session never silently shifts the active session's validity threshold.
  const effectiveMinValidMinutes = Math.max(
    1,
    session.minValidMinutes ?? minValidMinutes,
  );

  // Always derive elapsed time from the authoritative server `startedAt` timestamp.
  // While paused, freeze the clock at `pausedAt` and avoid background ticking.
  useEffect(() => {
    const syncClock = () => setNow(Date.now());
    syncClock();

    if (optimisticSession.status === "paused") return;

    const interval = window.setInterval(syncClock, 1000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") syncClock();
    };

    window.addEventListener("focus", syncClock);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", syncClock);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [session.startedAt, optimisticSession.status]);

  // The shell's shared focus-session sync refreshes this route on session changes.

  const computed = computeFocusTimerState({
    startedAtIso: session.startedAt,
    nowMs: now,
    plannedMinutes: session.plannedMinutes,
    minValidMinutes: effectiveMinValidMinutes,
    mode: session.mode,
    keepFocusingOvertime,
    status: optimisticSession.status,
    pausedAtIso: optimisticSession.pausedAt,
    pausedSeconds: optimisticSession.pausedSeconds,
  });
  const timerState = isVi ? vietnameseTimer(computed, session.mode === "open_ended") : computed;

  // Dynamic Browser Tab Title synced with live Focus Clock
  useEffect(() => {
    const prevTitle = document.title;
    const label = session.taskTitle || (isVi ? "Đang tập trung" : "Focusing");
    const time = zenMode && session.mode !== "open_ended" ? formatClock(session.plannedMinutes * 60 - timerState.elapsedSeconds + studioOffset) : timerState.clockDisplay;
    document.title = `${time} · ${label} | FocusGate`;
    return () => {
      document.title = prevTitle;
    };
  }, [studioOffset, zenMode, session.mode, session.plannedMinutes, timerState.elapsedSeconds, timerState.clockDisplay, session.taskTitle, optimisticSession.status, isVi]);

  const uiLabels = getFocusSubmissionUiLabels(submission, pending);
  const rankFocusHint = buildRankFocusHint(submission, session.taskId !== null, isVi);

  const shortBreakMinutes = session.plannedMinutes >= 45 ? 10 : 5;
  const hasReachedPlannedTarget =
    timerState.phase === "target_reached" ||
    timerState.phase === "overtime" ||
    timerState.phase === "credit_limit_reached";

  function performComplete(options?: { startBreakMinutes?: number }) {
    if (inFlightRef.current) return;
    startTransition(async () => {
      await executeFocusCompleteFlow({
        sessionId: session.id,
        inFlightRef,
        setSubmission,
        setConfirmEndOpen,
        completeAction: completeFocusAction,
        onToast: (tone, msg, verification) => {
          toast.push(tone, msg);
          if (verification && !completionTrackedRef.current) {
            completionTrackedRef.current = true;
            trackFocusSessionEvent("focus_session_completed", {
              source: "focus_mode",
              sessionType: session.sessionType,
              sessionId: session.id,
              activeSeconds: verification.activeSeconds ?? timerState.elapsedSeconds,
            });
          }
          if ((tone === "success" || tone === "info") && typeof verification?.coinBalance === "number") {
            const todayKey = new Date().toISOString().slice(0, 10);
            applyAuthoritativeServerBalance(todayKey, verification.coinBalance);
          }
          if (tone === "success") {
            broadcastFocusGateSync();
            try {
              pipDomRef.current?.close();
              pipDomRef.current = null;
            } catch {
              // ignore
            }
            if (options?.startBreakMinutes) {
              try {
                window.sessionStorage.setItem(
                  BREAK_AUTOSTART_STORAGE_KEY,
                  JSON.stringify({
                    minutes: options.startBreakMinutes,
                    requestedAt: Date.now(),
                  }),
                );
              } catch {
                // Ignore storage errors
              }
              window.dispatchEvent(
                new CustomEvent(BREAK_START_EVENT, {
                  detail: { minutes: options.startBreakMinutes },
                }),
              );
              return;
            }
            try {
              const completedMins = Math.max(
                1,
                Math.round(timerState.elapsedSeconds / 60),
              );
              window.sessionStorage.setItem(
                DEBRIEF_STORAGE_KEY,
                JSON.stringify({
                  sessionId: session.id,
                  taskTitle: session.taskTitle ?? null,
                  minutes: completedMins,
                  completedAt: Date.now(),
                  ...(typeof verification?.coinsEarned === "number"
                    ? { coinsEarned: verification.coinsEarned }
                    : {}),
                  ...(typeof verification?.coinBalance === "number"
                    ? { coinBalance: verification.coinBalance }
                    : {}),
                }),
              );
            } catch {
              // Ignore storage errors
            }
          }
        },
      });
    });
  }

  function endSessionAndStartShortBreak() {
    if (uiLabels.isBusy) return;
    performComplete({ startBreakMinutes: shortBreakMinutes });
  }

  function endSession() {
    setZenMode(false);
    if (uiLabels.isBusy) return;
    if (!timerState.meetsMinimumThreshold && submission.status !== "complete_error") {
      setConfirmEndOpen(true);
      return;
    }
    performComplete();
  }

  function performCancel() {
    if (inFlightRef.current) return;
    startTransition(async () => {
      const outcome = await executeFocusCancelFlow({
        sessionId: session.id,
        inFlightRef,
        setSubmission,
        setConfirmCancelOpen,
        cancelAction: cancelFocusAction,
        onToast: (tone, msg) => toast.push(tone, msg),
      });
      if (outcome.cancelled) {
        trackFocusSessionEvent("focus_session_abandoned", {
          source: "focus_mode",
          sessionType: session.sessionType,
          sessionId: session.id,
          activeSeconds: timerState.elapsedSeconds,
        });
      }
    });
  }

  async function togglePauseResume() {
    if (uiLabels.isBusy || pauseInFlightRef.current) return;
    pauseInFlightRef.current = true;
    setPausePending(true);
    const prev = optimisticSession;
    const clickMs = Date.now();
    const isCurrentlyPaused = prev.status === "paused";

    // Instant optimistic transition so Pause/Resume responds in 0ms.
    if (isCurrentlyPaused) {
      const pausedAtMs = prev.pausedAt ? new Date(prev.pausedAt).getTime() : clickMs;
      const extraPause = Number.isFinite(pausedAtMs)
        ? Math.max(0, Math.floor((clickMs - pausedAtMs) / 1000))
        : 0;
      setNow(clickMs);
      setOptimisticSession({
        status: "running",
        pausedAt: null,
        pausedSeconds: prev.pausedSeconds + extraPause,
      });
    } else {
      setNow(clickMs);
      setOptimisticSession({
        status: "paused",
        pausedAt: new Date(clickMs).toISOString(),
        pausedSeconds: prev.pausedSeconds,
      });
    }

    try {
      const result = isCurrentlyPaused
        ? await resumeFocusAction(session.id)
        : await pauseFocusAction(session.id);
      if (result.error) {
        setOptimisticSession(prev);
        toast.push("error", result.error);
      } else if (result.status) {
        broadcastFocusGateSync();
        setOptimisticSession({
          status: result.status,
          pausedAt: result.pausedAt ?? null,
          pausedSeconds: result.pausedSeconds ?? prev.pausedSeconds,
        });
        trackFocusSessionEvent(
          result.status === "paused" ? "focus_session_paused" : "focus_session_resumed",
          {
            source: "focus_mode",
            sessionType: session.sessionType,
            sessionId: session.id,
            activeSeconds: timerState.elapsedSeconds,
          },
        );
      }
      return result.status === "paused" && !result.error;
    } catch {
      setOptimisticSession(prev);
      toast.push("error", "Could not update session state. Please try again.");
    } finally {
      pauseInFlightRef.current = false;
      setPausePending(false);
    }
  }

  const togglePauseResumeRef = useRef<() => void>(() => {});
  togglePauseResumeRef.current = () => {
    void togglePauseResume();
  };
  const endSessionRef = useRef<() => void>(() => {});
  endSessionRef.current = () => {
    endSession();
  };

  function buildPipSource(): FocusPipSource {
    return {
      title: session.taskTitle || (isVi ? "Tập trung tự do" : "Free focus"),
      isVi,
      startedAtMs: new Date(session.startedAt).getTime()+studioOffset*1000,
      plannedSeconds: Math.max(60, session.plannedMinutes * 60),
      status: optimisticSession.status === "paused" ? "paused" : "running",
      pausedAtMs: optimisticSession.pausedAt ? new Date(optimisticSession.pausedAt).getTime() : null,
      pausedSeconds: optimisticSession.pausedSeconds ?? 0,
      openEnded: session.mode === "open_ended",
    };
  }

  async function toggleFloatingPip() {
    if (pipDomRef.current && !pipDomRef.current.win.closed) {
      pipDomRef.current.close();
      pipDomRef.current = null;
      setPipActive(false);
      return;
    }
    if (!isFocusPipSupported()) return;
    try {
      const controller = await openFocusPipWindow({
        source: buildPipSource(),
        finishLabel: isVi ? "Kết thúc" : "Finish",
        onTogglePause: () => togglePauseResumeRef.current(),
        onFinish: () => {
          window.focus();
          endSessionRef.current();
        },
        onClosed: () => {
          pipDomRef.current = null;
          setPipActive(false);
        },
      });
      if (!controller) return;
      pipDomRef.current = controller;
      setPipActive(true);
      // Re-sync once the window exists, in case the session moved while it opened.
      controller.update(buildPipSource());
    } catch {
      // Ignored if dismissed or unsupported
    }
  }

  // The floating HUD is a live view of the session: every render pushes the
  // current pause/resume state and timestamps, so its progress never drifts.
  useEffect(() => {
    const pip = pipDomRef.current;
    if (!pip || pip.win.closed) return;
    pip.update(buildPipSource());
  });

  useEffect(() => {
    if (!pipSupported) return;
    const onPipKey = (event: KeyboardEvent) => {
      if ((event.key === "p" || event.key === "P") && !event.metaKey && !event.ctrlKey && !event.altKey) {
        const target = event.target as HTMLElement | null;
        const tag = target?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
        event.preventDefault();
        void toggleFloatingPip();
      }
    };
    window.addEventListener("keydown", onPipKey);
    return () => window.removeEventListener("keydown", onPipKey);
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.code !== "Space" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        tag === "button" ||
        target?.isContentEditable
      ) {
        return;
      }
      event.preventDefault();
      togglePauseResumeRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const headerDotTone =
    timerState.isPaused ||
    timerState.phase === "credit_limit_reached" ||
    timerState.isImpossibleConfiguration
      ? "bg-warning"
      : timerState.phase === "target_reached" || timerState.phase === "overtime"
        ? "bg-success"
        : "bg-accent";

  return (
    <div
      className={cn(
        zenMode
          ? "fixed inset-0 z-50 flex flex-col overflow-y-auto text-[#f5eeee]"
          : cn("surface-card overflow-hidden", !timerState.isPaused && "fg-focus-breathing"),
      )}
    >

      {/* Top Status Bar */}
      <div
        className={cn(
          "relative z-10 flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4 sm:px-7",
          zenMode ? "border-white/10 bg-black/20 backdrop-blur-sm" : "border-line",
        )}
      >
        <div className="flex items-center gap-2.5">
          <span className="relative flex size-2">
            <span
              className={cn(
                "absolute inline-flex size-full animate-ping rounded-full opacity-60",
                headerDotTone,
              )}
            />
            <span className={cn("relative inline-flex size-2 rounded-full", headerDotTone)} />
          </span>
          <p
            className={cn(
              "text-[11.5px] font-semibold uppercase tracking-[0.08em]",
              zenMode ? "text-[#f5eeee]" : "text-ink",
            )}
          >
            {timerState.statusHeader}
          </p>
          {timerState.isPaused ? (
            <Badge tone="warning">{isVi ? "Tạm dừng" : "Paused"}</Badge>
          ) : timerState.phase === "target_reached" ? (
            <Badge tone="success">{isVi ? "Đạt mục tiêu" : "Planned target met"}</Badge>
          ) : timerState.phase === "overtime" ? (
            <Badge tone="accent">{isVi ? "Thêm giờ" : "Overtime"}</Badge>
          ) : timerState.phase === "credit_limit_reached" ? (
            <Badge tone="warning">
              {isVi ? "Tối đa" : "Max credit cap"} ({formatMinutes(timerState.maxCreditedMinutes)})
            </Badge>
          ) : null}
        </div>
        <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-accent px-4 text-sm font-semibold text-accent-ink lg:hidden" onClick={() => setZenMode(true)}>
          <Maximize2 className="size-4" /> {isVi ? "Buồng lái Studio" : "Focus Studio"}
        </button>
        <MobileDisclosure title={isVi ? "Tùy chọn phiên" : "Session options"}>
        <div
          className={cn(
            "flex flex-wrap items-center gap-3 transition-opacity duration-500",
            zenMode && zenControlsDimmed ? "opacity-20 hover:opacity-100" : "opacity-100",
          )}
        >
          <p
            className={cn(
              "text-[11.5px] tabular-nums",
              zenMode ? "text-white/70" : "text-muted",
            )}
          >
            {session.mode === "open_ended"
              ? `${formatFocusModeLabel(session.mode)} · ${formatMinutes(effectiveMinValidMinutes)} min threshold`
              : `${formatFocusModeLabel(session.mode)} · ${session.plannedMinutes} min planned · ${formatMinutes(effectiveMinValidMinutes)} min threshold (max ${timerState.maxCreditedMinutes}m credit)`}
            <span className="ml-2 hidden opacity-75 sm:inline">
              · {isVi ? "[Space] Tạm dừng" : "[Space] Pause"}
            </span>
          </p>
          <button
            type="button"
            onClick={() => openMoodRecoveryFromFocus("focus_mode")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11.5px] font-medium transition-colors",
              zenMode
                ? "border-violet-300/30 bg-violet-500/15 text-violet-100 hover:bg-violet-500/25"
                : "border-violet-400/35 bg-violet-500/10 text-violet-300 hover:bg-violet-500/20",
            )}
          >
            <Sparkles className="size-3.5" />
            {isVi ? "Cần reset?" : "Need a reset?"}
          </button>
          <button
            type="button"
            onClick={() => setBreatheMode((prev) => !prev)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11.5px] font-medium transition-colors",
              breatheMode
                ? "border-accent bg-accent-soft text-accent"
                : zenMode
                  ? "border-white/20 bg-white/10 text-white hover:bg-white/20"
                  : "border-line bg-surface-2 text-ink hover:border-accent/40 hover:text-accent",
            )}
          >
            <Wind className="size-3.5" />
            {isVi ? "Tĩnh lặng" : "Breathe"}
          </button>
          <button
            type="button"
            onClick={() => setSplitView((prev) => !prev)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11.5px] font-medium transition-colors",
              splitView
                ? "border-accent bg-accent-soft text-accent"
                : zenMode
                  ? "border-white/20 bg-white/10 text-white hover:bg-white/20"
                  : "border-line bg-surface-2 text-ink hover:border-accent/40 hover:text-accent",
            )}
          >
            <Columns2 className="size-3.5" />
            {isVi ? "Chia đôi" : "Split-View"}
          </button>
          {pipSupported ? (
            <button
              type="button"
              onClick={() => void toggleFloatingPip()}
              title={isVi ? "Tách đồng hồ nổi luôn hiển thị (Phím P)" : "Pop out Always-on-Top HUD (Key P)"}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11.5px] font-medium transition-colors",
                pipActive
                  ? "border-accent bg-accent-soft text-accent"
                  : zenMode
                    ? "border-white/20 bg-white/10 text-white hover:bg-white/20"
                    : "border-line bg-surface-2 text-ink hover:border-accent/40 hover:text-accent",
              )}
            >
              <PictureInPicture2 className="size-3.5" />
              {pipActive
                ? isVi
                  ? "Đang nổi"
                  : "Floating"
                : isVi
                  ? "Cửa sổ nổi"
                  : "Float HUD"}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setZenMode((prev) => !prev)}
            className={cn(
              "hidden lg:inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11.5px] font-medium transition-colors",
              zenMode
                ? "border-white/20 bg-white/10 text-white hover:bg-white/20"
                : "border-line bg-surface-2 text-ink hover:border-accent/40 hover:text-accent",
            )}
          >
            {zenMode ? (
              <>
                <Minimize2 className="size-3.5" />
                {isVi ? "Thoát Studio (Esc)" : "Exit Studio (Esc)"}
              </>
            ) : (
              <>
                <Maximize2 className="size-3.5" />
                {isVi ? "Buồng lái Studio" : "Studio Mode"}
              </>
            )}
          </button>
        </div>
        </MobileDisclosure>
      </div>

      {/* Main Clock Area */}
      <div
        className={cn(
          "relative z-10 flex flex-1 flex-col items-center justify-center px-6 py-9 sm:py-11",
        )}
      >
        {breatheMode ? (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
          >
            <div className="size-72 animate-pulse rounded-full bg-accent/12 blur-3xl [animation-duration:4000ms]" />
          </div>
        ) : null}
        <div className="order-last w-full lg:order-none">
        <MobileDisclosure title={isVi ? "Đồng hồ và công cụ" : "Clock and tools"}>
        {/* 3 Clock Style Switcher */}
        <div className={cn("transition-opacity duration-500", breatheMode ? "opacity-25 hover:opacity-100" : "opacity-100")}>
          <FocusSanctuaryTools darkSurface={zenMode} />
        </div>
        <div
          className={cn(
            "mb-5 mt-4 inline-flex gap-1 rounded-full border p-1 text-[11px] font-medium transition-opacity duration-500",
            zenMode ? "border-white/15 bg-white/5 text-white/75" : "border-line bg-surface-2/80 text-muted",
            zenMode && zenControlsDimmed ? "opacity-20 hover:opacity-100" : "opacity-100",
          )}
        >
          {(
            [
              { id: "dial", label: isVi ? "Vòng cung" : "Arc Dial" },
              { id: "flip", label: isVi ? "Đồng hồ lật" : "Flip Clock" },
              { id: "minimal", label: isVi ? "Tối giản" : "Minimal" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setClockStyle(opt.id)}
              className={cn(
                "rounded-full px-3 py-1 transition-colors",
                clockStyle === opt.id
                  ? zenMode
                    ? "bg-white text-[#120c0d]"
                    : "bg-ink text-canvas"
                  : "hover:text-ink",
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        </MobileDisclosure>
        </div>
        {clockStyle === "flip" ? (
          <div className="flex flex-col items-center">
            <p className="label-xs mb-3 text-muted">{timerState.ringLabel}</p>
            <div className="flex items-center gap-2.5">
              {timerState.clockDisplay.split(":").map((part, idx) => (
                <div key={idx} className="flex items-center gap-2.5">
                  <div className="relative flex h-[112px] w-[96px] items-center justify-center overflow-hidden rounded-2xl border border-line bg-[#181113] font-display text-[56px] leading-none text-[#faf7f5] shadow-lg tabular-nums">
                    <AnimatedClock value={part} />
                    <span
                      aria-hidden
                      className="pointer-events-none absolute inset-x-0 top-1/2 h-[1.5px] bg-black/45"
                    />
                  </div>
                  {idx < timerState.clockDisplay.split(":").length - 1 ? (
                    <span className="font-display text-[42px] text-accent">:</span>
                  ) : null}
                </div>
              ))}
            </div>
            <p className="mt-3 text-[12px] font-medium text-ink-soft tabular-nums">
              {timerState.subLabel}
            </p>
            {timerState.meetsMinimumThreshold ? (
              <span className="mt-2 inline-flex items-center gap-1 rounded-full border border-success/35 bg-success-soft px-2.5 py-0.5 text-[11px] font-semibold text-success">
                <Check className="size-3" aria-hidden="true" />
                {isVi ? "Đã đạt ngưỡng phiên hợp lệ" : "Verified threshold reached"}
              </span>
            ) : null}
            {session.mode !== "open_ended" &&
            session.plannedMinutes * 60 - timerState.elapsedSeconds > 0 &&
            session.plannedMinutes * 60 - timerState.elapsedSeconds <= 300 ? (
              <span className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-warning/40 bg-warning-soft px-2.5 py-0.5 text-[11px] font-semibold text-warning">
                <Clock3 className="size-3" aria-hidden="true" />
                {isVi ? "Còn dưới 5 phút — chuẩn bị gói gọn" : "Under 5m left — wrap up cleanly"}
              </span>
            ) : null}
          </div>
        ) : clockStyle === "minimal" ? (
          <div className="flex flex-col items-center py-6">
            <p className="label-xs text-muted">{timerState.ringLabel}</p>
            <p
              role="timer"
              aria-live="off"
              aria-label={`${timerState.ringLabel}: ${timerState.clockDisplay}`}
              className="mt-2 font-display text-[84px] leading-none tracking-[-0.04em] tabular-nums sm:text-[96px]"
            >
              <AnimatedClock value={timerState.clockDisplay} />
            </p>
            <p className="mt-3 text-[12.5px] font-medium text-ink-soft tabular-nums">
              {timerState.subLabel}
            </p>
          </div>
        ) : (
        <div className="relative flex items-center justify-center">
          {/* Minimalist 12-point dial ticks */}
          <svg
            aria-hidden
            viewBox="0 0 280 280"
            className={cn(
              "pointer-events-none absolute size-[276px]",
              zenMode ? "text-white/20" : "text-line",
            )}
          >
            {Array.from({ length: 12 }, (_, i) => {
              const angle = (i * 30 * Math.PI) / 180;
              const x1 = 140 + Math.cos(angle) * 130;
              const y1 = 140 + Math.sin(angle) * 130;
              const x2 = 140 + Math.cos(angle) * 137;
              const y2 = 140 + Math.sin(angle) * 137;
              return (
                <line
                  key={i}
                  x1={x1.toFixed(3)}
                  y1={y1.toFixed(3)}
                  x2={x2.toFixed(3)}
                  y2={y2.toFixed(3)}
                  stroke="currentColor"
                  strokeWidth={i % 3 === 0 ? 2 : 1.2}
                  strokeLinecap="round"
                />
              );
            })}
          </svg>
          <div
            className={cn(
              "relative inline-flex items-center justify-center rounded-full transition-opacity duration-500",
              timerState.isPaused ? "opacity-75" : "fg-focus-ring-active",
            )}
          >
            {!timerState.isPaused ? (
              <span
                aria-hidden="true"
                className="fg-focus-ring-start pointer-events-none absolute inset-2 rounded-full border-2 border-accent/60"
              />
            ) : null}
            <ProgressRing
              value={timerState.ringProgress}
              size={252}
              stroke={9}
              label={`${timerState.ringLabel}: ${timerState.clockDisplay}`}
            >
              <p className="label-xs text-muted">{timerState.ringLabel}</p>
              <p className="mt-2 font-display text-[60px] leading-none tracking-[-0.03em] tabular-nums">
                <AnimatedClock value={timerState.clockDisplay} />
              </p>
              <p className="mt-2 text-[11.5px] font-medium text-ink-soft tabular-nums">
                {timerState.subLabel}
              </p>
            </ProgressRing>
          </div>
        </div>
        )}

        {/* Task & Authoritative State Banner */}
        <div className="mt-7 w-full max-w-md text-center">
          {/* FocusGate 10.0 + 24.0: Mid-Session Milestone Bar + Quick Extend +5p/+10p */}
          <div className="mb-3 flex flex-wrap items-center justify-center gap-1.5">
            {[15, 30, 45, 60].map((m) => {
              const reached = timerState.elapsedMinutes >= m;
              return (
                <span
                  key={m}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums transition-colors",
                    reached
                      ? "border-success/40 bg-success-soft text-success"
                      : zenMode
                        ? "border-white/15 bg-white/5 text-white/45"
                        : "border-line bg-surface-2 text-muted",
                  )}
                >
                  {reached ? (
                    <>
                      <Check className="size-3" aria-hidden="true" />
                      {m}m
                    </>
                  ) : (
                    `${m}m`
                  )}
                </span>
              );
            })}
            {[5, 10].map((ext) => (
              <button
                key={ext}
                type="button"
                onClick={() => {
                  setExtraGoalMinutes((prev) => prev + ext);
                  toast.push(
                    "success",
                    isVi
                      ? `Đã nối thêm +${ext}p cho mục tiêu phiên này (+${extraGoalMinutes + ext}p).`
                      : `Extended session flow goal by +${ext}m (+${extraGoalMinutes + ext}m).`,
                  );
                }}
                className={cn(
                  "rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold transition-colors",
                  zenMode
                    ? "border-white/25 bg-white/10 text-white hover:bg-white/20"
                    : "border-accent/35 bg-accent-soft/70 text-accent hover:bg-accent hover:text-accent-ink",
                )}
              >
                +{ext}{isVi ? "p" : "m"}
              </button>
            ))}
          </div>
          <p className="text-[16px] font-semibold text-ink">
            {session.taskTitle ?? (isVi ? "Tập trung tự do" : "Free focus")}
          </p>
          {pinnedIntention ? (
            <p className={cn("mt-1.5 text-[12px] italic", zenMode ? "text-white/75" : "text-muted")}>
              “{pinnedIntention}”
            </p>
          ) : null}
          {timerState.isPaused ? (
            <div className="mt-3 rounded-xl border border-warning/30 bg-warning-soft/50 px-3 py-2 text-left text-[11px]">
              <p className="font-semibold text-ink">
                {isVi ? "Ghi nhận nhanh lý do tạm dừng:" : "Quick-tag what interrupted you:"}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "messages", label: isVi ? "Tin nhắn" : "Messages" },
                    { id: "fatigue", label: isVi ? "Mệt mỏi" : "Fatigue" },
                    { id: "impulse", label: isVi ? "Lướt vô thức" : "Impulse" },
                    { id: "urgent", label: isVi ? "Việc đột xuất" : "Urgent" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => logDistractionTrigger(t.id)}
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 font-medium transition-colors",
                      lastTrigger === t.id
                        ? "border-accent bg-accent text-accent-ink"
                        : "border-line bg-surface text-muted hover:text-ink",
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {nudgeVisible && timerState.isPaused ? (
            <div
              role="status"
              aria-live="polite"
              className="mt-3 rounded-xl border border-violet-400/35 bg-violet-500/10 px-3.5 py-3 text-left text-[11.5px]"
            >
              <div className="flex items-start gap-2.5">
                <Sparkles className="mt-0.5 size-4 shrink-0 text-violet-300" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink">
                    {isVi
                      ? "Cần một reset ngắn? Thử Random Restart."
                      : "Need a reset? Try Random Restart."}
                  </p>
                  <p className="mt-0.5 leading-relaxed text-ink-soft">
                    {isVi
                      ? "Một thử thách ngẫu nhiên tối đa 5 phút, rồi quay lại đúng task này. Không tự chạy focus."
                      : "One random challenge of up to 5 minutes, then back to this task. No focus session starts automatically."}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setNudgeVisible(false);
                        openMoodRecoveryFromFocus("focus_pause_nudge");
                      }}
                      className="min-h-9 rounded-lg bg-violet-500 px-3 py-1.5 text-[11.5px] font-bold text-white transition-colors hover:bg-violet-400"
                    >
                      {isVi ? "Mở Random Restart" : "Open Random Restart"}
                    </button>
                    <button
                      type="button"
                      onClick={dismissFocusNudge}
                      className="min-h-9 rounded-lg border border-line bg-surface px-3 py-1.5 text-[11.5px] font-medium text-ink-soft hover:text-ink"
                    >
                      {isVi ? "Để sau" : "Not now"}
                    </button>
                    <button
                      type="button"
                      onClick={disableFocusNudges}
                      className="min-h-9 rounded-lg px-2.5 py-1.5 text-[11px] text-muted underline-offset-2 hover:text-ink hover:underline"
                    >
                      {isVi ? "Tắt gợi ý" : "Turn off suggestions"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {submission.status === "completing" ? (
            <div
              role="status"
              aria-live="polite"
              className="mt-3 flex items-center justify-center gap-2.5 rounded-xl border border-accent/30 bg-accent-soft/60 px-4 py-3 text-left text-[12px] text-ink"
            >
              <Loader2 className="size-4 shrink-0 animate-spin text-accent" />
              <div>
                <p className="font-semibold text-accent">
                  {isVi ? "Đang xác thực phiên…" : "Verifying session…"}
                </p>
                <p className="mt-0.5 text-[11.5px] text-ink-soft">
                  {isVi
                    ? "Đang tính thời gian thực tế và số phút được cộng."
                    : "Calculating authoritative elapsed time and credited minutes."}
                </p>
              </div>
            </div>
          ) : submission.status === "cancelling" ? (
            <div
              role="status"
              aria-live="polite"
              className="mt-3 flex items-center justify-center gap-2.5 rounded-xl border border-line bg-surface-2 px-4 py-3 text-left text-[12px] text-ink"
            >
              <Loader2 className="size-4 shrink-0 animate-spin text-ink-soft" />
              <div>
                <p className="font-semibold text-ink">
                  {isVi ? "Đang hủy phiên…" : "Cancelling session…"}
                </p>
                <p className="mt-0.5 text-[11.5px] text-ink-soft">
                  {isVi
                    ? "Đang hủy phiên tập trung hiện tại và không cộng phút."
                    : "Discarding active focus block without crediting minutes."}
                </p>
              </div>
            </div>
          ) : submission.status === "verified" ? (
            <div
              role="status"
              aria-live="polite"
              className={cn(
                "mt-3 flex items-start gap-2.5 rounded-xl border px-4 py-3 text-left text-[12px]",
                submission.verification.isValid
                  ? "border-success/30 bg-success-soft text-success"
                  : "border-warning/30 bg-warning-soft text-warning",
              )}
            >
              {submission.verification.isValid ? (
                <ShieldCheck className="mt-0.5 size-4 shrink-0" />
              ) : (
                <ShieldAlert className="mt-0.5 size-4 shrink-0" />
              )}
              <div>
                <p className="font-semibold">
                  {submission.verification.isValid
                    ? isVi
                      ? `Máy chủ đã xác thực: +${submission.verification.creditedMinutes}m (thực tế ${submission.verification.actualMinutes}m)`
                      : `Backend verified: ${submission.verification.creditedMinutes}m credited (${submission.verification.actualMinutes}m actual)`
                    : isVi
                      ? `Phiên chưa đủ điều kiện cộng điểm (thực tế ${submission.verification.actualMinutes}m)`
                      : `Session not eligible for credit (${submission.verification.actualMinutes}m actual)`}
                </p>
                <p className="mt-0.5 text-[11.5px] leading-relaxed">{submission.message}</p>
                {rankFocusHint ? (
                  <p className="mt-1.5 text-[11px] leading-relaxed">{rankFocusHint}</p>
                ) : null}
              </div>
            </div>
          ) : submission.status === "complete_error" ? (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2.5 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-left text-[12px] text-danger"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {isVi ? "Không thể xác thực & hoàn thành phiên" : "Could not verify & complete session"}
                </p>
                <p className="mt-0.5 text-[11.5px] leading-relaxed">{submission.message}</p>
              </div>
            </div>
          ) : submission.status === "cancel_error" ? (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2.5 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-left text-[12px] text-danger"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {isVi ? "Không thể hủy phiên" : "Could not cancel session"}
                </p>
                <p className="mt-0.5 text-[11.5px] leading-relaxed">{submission.message}</p>
              </div>
            </div>
          ) : (
            <div
              role="status"
              aria-live="polite"
              className={cn(
                "mt-3 rounded-xl border px-4 py-3 text-left text-[12px]",
                timerState.bannerTone === "warning"
                  ? "border-warning/35 bg-warning-soft/80 text-ink"
                  : timerState.bannerTone === "success"
                    ? "border-success/35 bg-success-soft/80 text-ink"
                    : timerState.bannerTone === "accent"
                      ? "border-accent/25 bg-accent-soft/50 text-ink"
                      : "border-line bg-surface-2/60 text-ink-soft",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-ink">{timerState.bannerTitle}</p>
                <span className="shrink-0 rounded-md bg-surface px-2 py-0.5 text-[11px] font-medium text-ink-soft tabular-nums">
                  {isVi ? "Ước tính:" : "Est. credit:"} {formatMinutes(timerState.projectedCreditedMinutes)}
                </span>
              </div>
              <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                {timerState.bannerMessage}
              </p>
            </div>
          )}
        </div>

        {/* Action Controls — Independent retry paths for Complete vs Cancel */}
        <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
          {submission.status === "cancel_error" ? (
            <>
              <Button
                onClick={performCancel}
                disabled={uiLabels.isBusy}
                variant="danger"
                size="lg"
              >
                {uiLabels.isCancelling ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <X className="size-4" />
                )}
                Retry cancel session
              </Button>
              <Button
                onClick={() => setSubmission({ status: "idle" })}
                disabled={uiLabels.isBusy}
                variant="outline"
                size="lg"
              >
                <RotateCcw className="size-3.5" />
                Dismiss error
              </Button>
            </>
          ) : (
            <>
              <Button
                onClick={togglePauseResume}
                disabled={uiLabels.isBusy}
                variant={timerState.isPaused ? "accent" : "outline"}
                size="lg"
              >
                {timerState.isPaused ? (
                  <>
                    <Play className="size-4" />
                    {isVi ? "Tiếp tục" : "Resume"}
                  </>
                ) : (
                  <>
                    <Pause className="size-4" />
                    {isVi ? "Tạm dừng" : "Pause"}
                  </>
                )}
              </Button>

              <Button
                onClick={endSession}
                disabled={uiLabels.isBusy}
                variant={timerState.isPaused ? "outline" : "accent"}
                size="lg"
              >
                {uiLabels.isCompleting ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Check className="size-4" />
                )}
                {isVi && uiLabels.primaryCompleteLabel === "End & complete"
                  ? "Kết thúc & hoàn thành"
                  : uiLabels.primaryCompleteLabel}
              </Button>

              {hasReachedPlannedTarget ? (
                <Button
                  onClick={endSessionAndStartShortBreak}
                  disabled={uiLabels.isBusy}
                  variant="outline"
                  size="lg"
                  className="border-success/45 bg-success-soft/50 text-success hover:bg-success-soft/80"
                >
                  {uiLabels.isCompleting ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Coffee className="size-4" />
                  )}
                  {isVi
                    ? `Nghỉ ngắn (${shortBreakMinutes}p)`
                    : `Short break (${shortBreakMinutes}m)`}
                </Button>
              ) : null}

              {timerState.phase === "target_reached" && !keepFocusingOvertime ? (
                <Button
                  onClick={() => setKeepFocusingOvertime(true)}
                  disabled={uiLabels.isBusy}
                  variant="outline"
                  size="lg"
                >
                  <Play className="size-3.5" />
                  {isVi ? "Tiếp tục tập trung" : "Keep focusing"}
                </Button>
              ) : null}

              {submission.status === "complete_error" ? (
                <Button
                  onClick={() => setSubmission({ status: "idle" })}
                  disabled={uiLabels.isBusy}
                  variant="outline"
                  size="lg"
                >
                  <RotateCcw className="size-3.5" />
                  {isVi ? "Đóng lỗi" : "Dismiss error"}
                </Button>
              ) : null}

              <Button
                onClick={() => setConfirmCancelOpen(true)}
                disabled={uiLabels.isBusy}
                variant="ghost"
                size="lg"
              >
                {uiLabels.isCancelling ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <X className="size-4" />
                )}
                {uiLabels.isCancelling
                  ? isVi ? "Đang hủy phiên…" : "Cancelling session…"
                  : isVi ? "Hủy" : "Cancel"}
              </Button>
            </>
          )}
        </div>

        <div className="mt-4 w-full max-w-xl">
        <Studio sessionId={session.id} onOffset={setStudioOffset} closePip={()=>pipDomRef.current?.close()} completed={completed} completedSeconds={completedSeconds} timezone={timezone} owner={owner} key={session.id} active={zenMode} vi={isVi}
          title={session.taskTitle || (isVi ? "Tập trung tự do" : "Free focus")}
          intention={pinnedIntention} tasks={queueItems} elapsed={timerState.elapsedSeconds}
          target={session.mode === "open_ended" ? null : session.plannedMinutes * 60}
          paused={timerState.isPaused} busy={uiLabels.isBusy || pausePending} toggle={togglePauseResume}
          pip={pipSupported ? toggleFloatingPip : undefined}
          finish={endSession} exit={() => setZenMode(false)}>
        <MobileDisclosure title={isVi ? "Âm thanh tập trung" : "Focus audio"}>
        <FocusSoundscape studio={zenMode} darkSurface={zenMode} />
        <div hidden={zenMode} className="mt-2 w-full max-w-xl">
          <AdaptiveFocusRadio elapsedSeconds={timerState.elapsedSeconds} />
        </div>
        </MobileDisclosure>
        </Studio>
        </div>

        {splitView ? (
          <div
            className={cn(
              "mt-6 w-full max-w-xl rounded-2xl border p-4 text-left",
              zenMode
                ? "border-white/15 bg-black/30 text-[#f5eeee] backdrop-blur-md"
                : "border-line bg-surface-2/60 text-ink",
            )}
          >
            <div className="flex items-center justify-between gap-2 border-b border-line/60 pb-2.5">
              <div className="inline-flex gap-1 rounded-full border border-line/70 bg-surface/60 p-0.5 text-[11px] font-medium">
                <button
                  type="button"
                  onClick={() => setSplitTab("notes")}
                  className={cn(
                    "rounded-full px-3 py-1 transition-colors",
                    splitTab === "notes"
                      ? "bg-ink text-canvas"
                      : zenMode
                        ? "text-white/70 hover:text-white"
                        : "text-muted hover:text-ink",
                  )}
                >
                  {isVi ? "Ghi chú nhanh" : "Scratchpad"}
                </button>
                <button
                  type="button"
                  onClick={() => setSplitTab("queue")}
                  className={cn(
                    "rounded-full px-3 py-1 transition-colors",
                    splitTab === "queue"
                      ? "bg-ink text-canvas"
                      : zenMode
                        ? "text-white/70 hover:text-white"
                        : "text-muted hover:text-ink",
                  )}
                >
                  {isVi ? `Hàng đợi (${queueItems.length})` : `Queue (${queueItems.length})`}
                </button>
              </div>
              <span className="text-[11px] text-muted">
                {isVi ? "Split-View đang bật" : "Split-View active"}
              </span>
            </div>

            {splitTab === "notes" ? (
              <textarea
                rows={4}
                value={splitNote}
                onChange={(e) => setSplitNote(e.target.value)}
                placeholder={
                  isVi
                    ? "Ghi nhanh ý tưởng hoặc việc cần làm tiếp để không bị phân tâm…"
                    : "Jot down stray thoughts or next steps without leaving focus…"
                }
                className={cn(
                  "mt-3 w-full resize-none rounded-xl border px-3 py-2 text-[12.5px] outline-none",
                  zenMode
                    ? "border-white/15 bg-white/5 text-white placeholder:text-white/45"
                    : "border-line bg-surface text-ink placeholder:text-muted",
                )}
              />
            ) : queueItems.length === 0 ? (
              <p className="mt-3 text-[12px] text-muted">
                {isVi ? "Chưa có việc nào trong hàng đợi." : "No queued tasks yet."}
              </p>
            ) : (
              <ul className="mt-3 space-y-1.5">
                {queueItems.map((item) => (
                  <li
                    key={item.id}
                    className={cn(
                      "flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[12px]",
                      zenMode ? "border-white/10 bg-white/5" : "border-line bg-surface",
                    )}
                  >
                    <span className="truncate font-medium">{item.title}</span>
                    <span className="shrink-0 font-mono text-[11px] opacity-75 tabular-nums">
                      {item.requiredMinutes > 0 ? `${item.requiredMinutes}m` : "—"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}

        <p className="mt-5 flex items-center gap-1.5 text-[11px] text-muted">
          <Clock3 className="size-3" />
          <span>
            {isVi
              ? `Thời gian được neo theo đồng hồ máy chủ. Ngưỡng hợp lệ tối thiểu cho phiên này là ${formatMinutes(effectiveMinValidMinutes)}.`
              : `Elapsed time is anchored to the server start timestamp. Minimum valid threshold is locked at ${formatMinutes(effectiveMinValidMinutes)} for this session.`}
          </span>
        </p>
      </div>

      {/* Short-Session End Confirmation Dialog */}
      <ConfirmDialog
        open={confirmEndOpen}
        onClose={() => setConfirmEndOpen(false)}
        onConfirm={performComplete}
        eyebrow={isVi ? "Phiên ngắn" : "Short session"}
        title={isVi ? "Kết thúc trước ngưỡng tối thiểu?" : "End before minimum threshold?"}
        description={
          isVi
            ? `Bạn đã tập trung ${formatMinutes(Math.max(0, timerState.elapsedMinutes))}. Phiên dưới ${formatMinutes(effectiveMinValidMinutes)} vẫn lưu vào lịch sử nhưng nhận 0 phút tính vào kế hoạch hôm nay.`
            : `You have focused for ${formatMinutes(Math.max(0, timerState.elapsedMinutes))}. Sessions under ${formatMinutes(effectiveMinValidMinutes)} are saved to your history, but earn 0 credited minutes toward today's plan requirements.`
        }
        confirmLabel={
          uiLabels.isCompleting
            ? isVi ? "Đang xác thực…" : "Verifying session…"
            : submission.status === "complete_error"
              ? isVi ? "Thử kết thúc lại" : "Retry end & log session"
              : isVi ? "Vẫn kết thúc (0m)" : "End anyway (0m credit)"
        }
        cancelLabel={isVi ? "Tiếp tục tập trung" : "Keep focusing"}
        confirmVariant="primary"
        pending={uiLabels.isCompleting}
      >
        {submission.status === "complete_error" ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[12px] text-danger"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>{submission.message}</span>
          </div>
        ) : null}
      </ConfirmDialog>

      {/* Cancel Session Confirmation Dialog (stays open on cancel_error so user can retry Cancel directly) */}
      <ConfirmDialog
        open={confirmCancelOpen}
        onClose={() => setConfirmCancelOpen(false)}
        onConfirm={performCancel}
        eyebrow={isVi ? "Hủy phiên" : "Cancel session"}
        title={isVi ? "Bỏ phiên tập trung này?" : "Discard this focus block?"}
        description={
          isVi
            ? "Hủy sẽ dừng đồng hồ ngay lập tức và ghi nhận 0 phút cho nhiệm vụ hoặc tổng tập trung ngày."
            : "Cancelling stops the clock immediately and logs 0 minutes toward your tasks or daily focus total."
        }
        confirmLabel={
          isVi && uiLabels.cancelDialogConfirmLabel === "Discard session"
            ? "Hủy bỏ phiên"
            : uiLabels.cancelDialogConfirmLabel
        }
        cancelLabel={isVi ? "Tiếp tục tập trung" : "Keep focusing"}
        confirmVariant="danger"
        pending={uiLabels.isCancelling}
      >
        {submission.status === "cancel_error" ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[12px] text-danger"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>{submission.message}</span>
          </div>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
