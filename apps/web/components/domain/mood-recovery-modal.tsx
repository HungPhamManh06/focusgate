"use client";
import {alarmClient} from "@/lib/client/focus-chime";
import { broadcastFocusGateSync } from "@/lib/client/focus-session-sync";

import Link from "next/link";
import {
  ArrowLeft,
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
  Timer,
  Wind,
  X,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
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
import {
  loadGameLoopState,
  saveGameLoopState,
} from "@/lib/domain/game-loop-engine";
import {
  cancelFocusAction,
  completeFocusAction,
  pauseFocusAction,
  resumeFocusAction,
  startShortFocusAction,
} from "@/lib/actions/focus";
import { claimActivityCoinsOnServer } from "@/lib/domain/coin-wallet-client";
import { trackFocusSessionEvent } from "@/lib/domain/focus-session-analytics";
import {
  computeActiveFocusSeconds,
  formatFocusDuration,
  isClosedFocusSessionError,
} from "@/lib/domain/focus-tracking";
import {
  restoreShortFocusFromActiveSession,
  sessionTypeForShortMinutes,
  type ShortFocusSessionType,
} from "@/lib/domain/momentum-system";
import {
  playChestOpenSfx,
  playFocusStartSfx,
  playLevelUpSfx,
  playTabSwitchSfx,
  playTaskTickSfx,
} from "@/lib/domain/gate-sfx";
import { trackMoodRecoveryEvent } from "@/lib/domain/mood-recovery-analytics";
import type { MoodRecoverySource } from "@/lib/domain/mood-recovery-events";
import type { RestartContinuationTask } from "@/lib/domain/random-restart-engine";
import { useLocale } from "@/components/i18n/language-provider";
import { useRoomMusic } from "@/components/shell/room-music-provider";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import {
  MicroFocusPanel,
  type MicroFocusCompletedState,
} from "./micro-focus-panel";
import {
  RandomRestartFlow,
  type MoodRecoveryFeatureAdapter,
  type MoodRecoveryManualTab,
} from "./random-restart-flow";

export interface MoodRecoveryModalProps {
  todayIso: string;
  tasks: RestartContinuationTask[];
  contextTaskId: string | null;
  source: MoodRecoverySource;
  autoSpin: boolean;
  studio?: {
    paused?: boolean;
    initialMinutes: 1 | 5;
    tool: MoodRecoveryManualTab | "restart";
    prepare: (task: string | null, minutes?: number) => void;
    onStarting: () => void;
    onFailure: () => void;
  };
  onClose: () => void;
}

const SHORT_FOCUS_META_STORAGE_KEY = "focusgate:momentum-short-session-meta:v1";

interface ShortFocusMeta {
  taskId?: string | null;
  taskTitle?: string | null;
  smallAction?: string;
}

function readShortFocusMeta(): ShortFocusMeta {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.sessionStorage.getItem(SHORT_FOCUS_META_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const value = parsed as Record<string, unknown>;
    return {
      taskId: typeof value.taskId === "string" ? value.taskId : null,
      taskTitle: typeof value.taskTitle === "string" ? value.taskTitle : null,
      smallAction:
        typeof value.smallAction === "string"
          ? value.smallAction.slice(0, 120)
          : "",
    };
  } catch {
    return {};
  }
}

function writeShortFocusMeta(meta: ShortFocusMeta): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(SHORT_FOCUS_META_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // Session storage is optional; the timer still works without it.
  }
}

function clearShortFocusMeta(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(SHORT_FOCUS_META_STORAGE_KEY);
  } catch {
    // Ignore unavailable storage.
  }
}

const MANUAL_TABS: Array<{
  id: MoodRecoveryManualTab;
  icon: typeof Zap;
  vi: string;
  en: string;
  shortVi: string;
  shortEn: string;
}> = [
  {
    id: "micro",
    icon: Timer,
    vi: "1 Phút",
    en: "1-Min",
    shortVi: "1 Phút",
    shortEn: "1-Min Launch",
  },
  {
    id: "ignite",
    icon: Zap,
    vi: "Bơm Mood 60s",
    en: "60s Ignite",
    shortVi: "Bơm Mood 60s",
    shortEn: "60s Mood Boost",
  },
  {
    id: "roulette",
    icon: Dices,
    vi: "Vòng Quay",
    en: "Roulette",
    shortVi: "Vòng Quay",
    shortEn: "Roulette",
  },
  {
    id: "slicer",
    icon: Scissors,
    vi: "Chia 2 Phút",
    en: "2m Slicer",
    shortVi: "Chia 2 Phút",
    shortEn: "2m Slicer",
  },
  {
    id: "reward",
    icon: Gift,
    vi: "Thưởng & Mini-Win",
    en: "Reward & 10m",
    shortVi: "Thưởng & Mini-Win",
    shortEn: "Reward & Mini-Win",
  },
];

export function MoodRecoveryModal({
  todayIso,
  tasks,
  contextTaskId,
  source,
  autoSpin,
  studio,
  onClose,
}: MoodRecoveryModalProps) {
  const isVi = useLocale() === "vi";
  const paused = studio?.paused;
  const toast = useToast();
  const { playTrack } = useRoomMusic();
  const studioDialog = useRef<HTMLDialogElement>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const rouletteIvRef = useRef<number | null>(null);
  const openTrackedRef = useRef(false);

  const [tab, setTab] = useState<"restart" | MoodRecoveryManualTab>(studio?.tool ?? "restart");
  const [state, setState] = useState<EveningClutchState>(() =>
    createDefaultEveningClutchState(todayIso),
  );
  const [isEveningHour, setIsEveningHour] = useState(false);

  // Shared 60s Mood Igniter states (also reused by Random Restart).
  const [breathActive, setBreathActive] = useState(false);
  const [breathSecLeft, setBreathSecLeft] = useState(15);

  // Shared short-focus timer engine (1m launch, 2m timer, Momentum 5/10/15/25m),
  // backed by the existing unified focus session tracker.
  type ShortFocusState = {
    sessionId: string;
    sessionType: ShortFocusSessionType;
    plannedMinutes: number;
    startedAt: string;
    status: "running" | "paused";
    pausedAt: string | null;
    pausedSeconds: number;
    taskId: string | null;
    taskTitle: string | null;
    smallAction: string;
  };
  type CompletedShortFocusState = MicroFocusCompletedState;
  const [shortFocus, setShortFocus] = useState<ShortFocusState | null>(null);
  const shortFocusRef = useRef<ShortFocusState | null>(null);
  const [shortFocusNowMs, setShortFocusNowMs] = useState(() => Date.now());
  const [shortFocusBusy, setShortFocusBusy] = useState(false);
  const shortFocusBusyRef = useRef(false);
  const startingShortFocusRef = useRef(false);
  const completingShortFocusRef = useRef(false);
  const autoCompleteAttemptedRef = useRef(false);
  const [microStageMinutes, setMicroStageMinutes] = useState<number>(studio?.initialMinutes ?? 1);
  const [microSelectedTaskId, setMicroSelectedTaskId] = useState<string>(
    () => contextTaskId ?? "",
  );
  const [microSmallAction, setMicroSmallAction] = useState("");
  const [lastCompletedShortFocus, setLastCompletedShortFocus] =
    useState<CompletedShortFocusState | null>(null);
  const lastCompletedShortFocusRef = useRef<CompletedShortFocusState | null>(null);
  const [chainReachedMinutes, setChainReachedMinutes] = useState(0);
  const [shortFocusHydrating, setShortFocusHydrating] = useState(true);
  const [blockedByStandardSession, setBlockedByStandardSession] = useState(false);
  const [microError, setMicroError] = useState<string | null>(null);

  // Existing roulette states.
  const [spinning, setSpinning] = useState(false);
  const [spinPreviewTitle, setSpinPreviewTitle] = useState<string | null>(null);

  // Existing slicer and reward states.
  const [selectedTaskId, setSelectedTaskId] = useState<string>(
    contextTaskId ?? tasks[0]?.id ?? "",
  );
  const [newStepText, setNewStepText] = useState("");
  const [customReward, setCustomReward] = useState("");

  const remainingTasks = useMemo(
    () => tasks.filter((task) => task.status === "todo" || task.status === "in_progress"),
    [tasks],
  );

  useEffect(() => {
    if (openTrackedRef.current) return;
    openTrackedRef.current = true;
    trackMoodRecoveryEvent("mood_recovery_open", { source });
  }, [source]);

  useEffect(() => {
    setState(loadEveningClutchState(todayIso));
    setIsEveningHour(new Date().getHours() >= 19);
    const onUpdated = (event: Event) => {
      const detail = (event as CustomEvent<EveningClutchState>).detail;
      if (detail) setState(detail);
    };
    window.addEventListener(EVENING_CLUTCH_UPDATED_EVENT, onUpdated);
    return () =>
      window.removeEventListener(EVENING_CLUTCH_UPDATED_EVENT, onUpdated);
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

  function setShortFocusState(next: ShortFocusState | null) {
    shortFocusRef.current = next;
    setShortFocus(next);
  }

  function setCompletedShortFocusState(next: CompletedShortFocusState | null) {
    lastCompletedShortFocusRef.current = next;
    setLastCompletedShortFocus(next);
  }

  // Restore any active short session (1m / 2m / Momentum) after navigation or reload.
  useEffect(() => {
    let cancelled = false;
    async function hydrate() {
      if (paused) return;
      try {
        const res = await fetch("/api/agent/focus-session", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          active?: boolean;
          session?: {
            id: string;
            sessionType?: string;
            plannedMinutes?: number;
            status?: string;
            startedAt?: string;
            pausedAt?: string | null;
            pausedSeconds?: number;
            taskId?: string | null;
            taskTitle?: string | null;
          } | null;
        };
        const session = data.session;
        if (!data.active || !session) {
          if (!cancelled) setBlockedByStandardSession(false);
          return;
        }
        const restored = restoreShortFocusFromActiveSession({
          id: session.id,
          sessionType: session.sessionType,
          plannedMinutes: session.plannedMinutes,
          status: session.status,
          startedAt: session.startedAt,
          pausedAt: session.pausedAt,
          pausedSeconds: session.pausedSeconds,
          taskId: session.taskId,
          taskTitle: session.taskTitle,
        });
        if (!restored) {
          if (
            !cancelled &&
            (session.sessionType === "standard_focus" || !session.sessionType)
          ) {
            setBlockedByStandardSession(true);
          }
          return;
        }
        if (cancelled || shortFocusRef.current) return;
        const meta = readShortFocusMeta();
        const taskId = restored.taskId ?? meta.taskId ?? null;
        const metaTitle = meta.taskId === taskId ? (meta.taskTitle ?? null) : null;
        const taskTitle =
          restored.taskTitle ??
          metaTitle ??
          (taskId ? (remainingTasks.find((task) => task.id === taskId)?.title ?? null) : null);
        const smallAction =
          typeof meta.smallAction === "string" ? meta.smallAction.slice(0, 120) : "";
        autoCompleteAttemptedRef.current = false;
        setShortFocusState({
          sessionId: restored.sessionId,
          sessionType: restored.sessionType,
          plannedMinutes: restored.plannedMinutes,
          startedAt: restored.startedAt,
          status: restored.status,
          pausedAt: restored.pausedAt,
          pausedSeconds: restored.pausedSeconds,
          taskId,
          taskTitle,
          smallAction,
        });
        setShortFocusNowMs(Date.now());
        if (restored.sessionType !== "quick_focus_2m") {
          setTab("micro");
          setMicroStageMinutes(restored.plannedMinutes);
          setMicroSelectedTaskId(taskId ?? "");
          setMicroSmallAction(smallAction);
          setChainReachedMinutes(restored.plannedMinutes);
        }
      } catch {
        // Hydration is best-effort; starting a new session still works.
      } finally {
        if (!cancelled) setShortFocusHydrating(false);
      }
    }
    void hydrate();
    return () => {
      cancelled = true;
    };
    // Hydrate once per modal open; refs and task list are read at mount time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ticker only while the tracked timer is running; paused time does not accumulate.
  useEffect(() => {
    if (!shortFocus) return;
    setShortFocusNowMs(Date.now());
    if (shortFocus.status === "paused") return;
    const id = window.setInterval(() => setShortFocusNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [shortFocus]);

  const shortFocusActiveSeconds = shortFocus
    ? computeActiveFocusSeconds(
        {
          status: shortFocus.status,
          startedAt: shortFocus.startedAt,
          pausedAt: shortFocus.pausedAt,
          pausedSeconds: shortFocus.pausedSeconds,
        },
        shortFocusNowMs,
      )
    : 0;
  const shortFocusPlannedSeconds = shortFocus ? shortFocus.plannedMinutes * 60 : 0;
  const shortFocusRemainingSeconds = shortFocus
    ? Math.max(0, shortFocusPlannedSeconds - shortFocusActiveSeconds)
    : 0;
  const activeQuickFocus =
    shortFocus?.sessionType === "quick_focus_2m" ? shortFocus : null;
  const momentumSecLeft = activeQuickFocus ? shortFocusRemainingSeconds : 0;

  // Complete any short session automatically when its planned active time hits zero.
  useEffect(() => {
    if (!shortFocus || shortFocus.status !== "running") return;
    const elapsed = computeActiveFocusSeconds(
      {
        status: shortFocus.status,
        startedAt: shortFocus.startedAt,
        pausedAt: shortFocus.pausedAt,
        pausedSeconds: shortFocus.pausedSeconds,
      },
      shortFocusNowMs,
    );
    if (
      elapsed < shortFocus.plannedMinutes * 60 ||
      completingShortFocusRef.current ||
      autoCompleteAttemptedRef.current
    ) {
      return;
    }
    autoCompleteAttemptedRef.current = true;
    void finishShortFocus(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shortFocus, shortFocusNowMs]);

  // Leaving the modal must not lose the active session. The server complete
  // RPC is idempotent, so a duplicate close/retry cannot double-count.
  useEffect(() => {
    return () => {
      const current = shortFocusRef.current;
      if (current && !completingShortFocusRef.current) {
        const activeSeconds = computeActiveFocusSeconds(
          {
            status: current.status,
            startedAt: current.startedAt,
            pausedAt: current.pausedAt,
            pausedSeconds: current.pausedSeconds,
          },
          Date.now(),
        );
        if (current.sessionType === "micro_focus_1m") {
          trackFocusSessionEvent("micro_focus_abandoned", {
            source: "micro_focus",
            sessionType: current.sessionType,
            sessionId: current.sessionId,
            plannedMinutes: current.plannedMinutes,
            activeSeconds,
            outcome: "abandoned",
          });
        } else if (current.sessionType === "momentum_focus_5m") {
          trackFocusSessionEvent("momentum_chain_stopped", {
            source: "momentum_focus",
            sessionType: current.sessionType,
            sessionId: current.sessionId,
            plannedMinutes: current.plannedMinutes,
            activeSeconds,
            outcome: "chain_stopped",
          });
        } else {
          trackFocusSessionEvent("focus_session_abandoned", {
            source: "mood_recovery_quick_focus",
            sessionType: "quick_focus_2m",
            sessionId: current.sessionId,
            plannedMinutes: current.plannedMinutes,
            activeSeconds,
          });
        }
        try {
          void fetch("/api/agent/focus-session", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "complete", sessionId: current.sessionId }),
            keepalive: true,
          }).catch(() => {});
        } catch {
          // Best-effort finalization when the modal unmounts.
        }
      }
      const completed = lastCompletedShortFocusRef.current;
      if (!current && completed) {
        trackFocusSessionEvent("momentum_chain_finished", {
          source: "momentum_ladder",
          sessionType: completed.sessionType,
          sessionId: completed.sessionId,
          plannedMinutes: completed.plannedMinutes,
          activeSeconds: completed.activeSeconds,
          outcome: "chain_finished",
        });
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      if (rouletteIvRef.current !== null) {
        window.clearInterval(rouletteIvRef.current);
      }
    };
  }, []);

  // Escape closes, Tab stays inside the dialog, and focus returns on close.
  useEffect(() => {
    if (typeof document === "undefined") return;
    const previous = document.activeElement as HTMLElement | null;
    // Studio is already in the browser top layer. A body overlay would be inert behind it.
    const nested = studioDialog.current;
    nested?.showModal();
    const raf = window.requestAnimationFrame(() => dialogRef.current?.focus());

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeWithDismiss();
        return;
      }
      if (event.key !== "Tab") return;
      const root = dialogRef.current;
      if (!root) return;
      const focusable = Array.from(
        root.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.offsetParent !== null);
      if (focusable.length === 0) {
        event.preventDefault();
        root.focus();
        return;
      }
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(raf);
      document.removeEventListener("keydown", onKeyDown);
      nested?.close();
      previous?.focus?.();
    };
    // Modal mounts once per open; handlers use the initial onClose prop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function closeWithDismiss() {
    trackMoodRecoveryEvent("mood_recovery_dismissed", { source });
    onClose();
  }

  function updateClutch(next: EveningClutchState) {
    saveEveningClutchState(next);
    setState(next);
  }

  function activateVibe(preset: EveningVibePreset) {
    try {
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
          ? `Đã bật không gian "${preset.nameVi}" cho Phòng 3D & Loa nhạc!`
          : `Activated "${preset.nameEn}" for 3D Room & Speaker!`,
      );
    } catch {
      toast.push(
        "error",
        isVi
          ? "Không thể phát vibe/nhạc lúc này. Thử thách vẫn dùng tiếp được."
          : "The vibe/music player is unavailable right now. The challenge still works.",
      );
    }
  }

  function igniteClutchAnd2Min() {
    updateClutch({ ...state, clutchBuffActive: true });
    if (shortFocusRef.current) {
      playFocusStartSfx();
      toast.push(
        "success",
        isVi
          ? "Đã bật Buff Nước Rút (×1.5 Xu & +15% CRIT) — phiên tập trung hiện tại vẫn đang chạy!"
          : "Evening Clutch Buff active (×1.5 Coins & +15% CRIT) — your current focus session is still running!",
      );
      return;
    }
    void startTwoMinuteTimer();
  }

  function startPowerBreath() {
    setBreathSecLeft(15);
    setBreathActive(true);
  }

  function stopPowerBreath() {
    setBreathActive(false);
  }

  function shortFocusAnalyticsSource(sessionType: ShortFocusSessionType) {
    if (sessionType === "micro_focus_1m") return "micro_focus" as const;
    if (sessionType === "momentum_focus_5m") return "momentum_focus" as const;
    return "mood_recovery_quick_focus" as const;
  }

  function reportShortFocusError(message: string, fallbackVi: string, fallbackEn: string) {
    const text = message || (isVi ? fallbackVi : fallbackEn);
    setMicroError(text);
    toast.push("error", text);
  }

  // The server row was already closed (cancelled or completed) by another
  // device or an earlier auto-complete. Drop the stale local timer so the UI
  // does not stay stuck at 00:00 with a raw database error.
  function handleClosedShortFocus(message: string) {
    const cancelled = /cancel/i.test(message);
    setShortFocusState(null);
    clearShortFocusMeta();
    setShortFocusNowMs(Date.now());
    autoCompleteAttemptedRef.current = false;
    const text = isVi
      ? cancelled
        ? "Phiên này đã bị hủy ở nơi khác nên không có thời gian nào được tính."
        : "Phiên này đã kết thúc ở nơi khác."
      : cancelled
        ? "This session was already cancelled elsewhere, so no time was counted."
        : "This session was already ended elsewhere.";
    setMicroError(text);
    toast.push("info", text);
  }

  async function startTrackedShortFocus(options: {
    sessionType: ShortFocusSessionType;
    plannedMinutes: number;
    taskId?: string | null;
    smallAction?: string;
    continueChain?: boolean;
    previousMinutes?: number | null;
    chainStart?: boolean;
  }) {
    if (paused || shortFocusRef.current || startingShortFocusRef.current) return;
    startingShortFocusRef.current = true;
    shortFocusBusyRef.current = true;
    setShortFocusBusy(true);
    setMicroError(null);
    try {
      let taskId: string | null;
      if (options.taskId !== undefined) {
        taskId =
          options.taskId && remainingTasks.some((task) => task.id === options.taskId)
            ? options.taskId
            : null;
      } else {
        taskId = remainingTasks.some((task) => task.id === selectedTaskId)
          ? selectedTaskId
          : contextTaskId && remainingTasks.some((task) => task.id === contextTaskId)
            ? contextTaskId
            : (remainingTasks[0]?.id ?? null);
      }
      const task = taskId
        ? (remainingTasks.find((entry) => entry.id === taskId) ?? null)
        : null;
      const taskTitle = task?.title ?? null;
      const smallAction = (options.smallAction ?? "").trim().slice(0, 120);

      studio?.onStarting();
      const result = await startShortFocusAction({ clientId: alarmClient(),
        taskId,
        minutes: options.plannedMinutes,
        sessionType: options.sessionType,
      });
      if (result.error || !result.sessionId) {
        studio?.onFailure();
        reportShortFocusError(
          result.error ?? "",
          "Không thể bắt đầu phiên ngắn. Vui lòng thử lại.",
          "Could not start the short session. Please try again.",
        );
        return;
      }
      if (studio) broadcastFocusGateSync();
      autoCompleteAttemptedRef.current = false;
      const startedAt = result.startedAt ?? new Date().toISOString();
      setShortFocusState({
        sessionId: result.sessionId,
        sessionType: options.sessionType,
        plannedMinutes: options.plannedMinutes,
        startedAt,
        status: "running",
        pausedAt: null,
        pausedSeconds: 0,
        taskId,
        taskTitle,
        smallAction,
      });
      setShortFocusNowMs(Date.now());
      writeShortFocusMeta({ taskId, taskTitle, smallAction });
      playFocusStartSfx();

      const baseProps = {
        sessionType: options.sessionType,
        sessionId: result.sessionId,
        plannedMinutes: options.plannedMinutes,
        activeSeconds: 0,
      };
      if (options.sessionType === "micro_focus_1m") {
        trackFocusSessionEvent("micro_focus_started", {
          source: "micro_focus",
          ...baseProps,
          outcome: "started",
        });
      } else if (options.sessionType === "momentum_focus_5m") {
        trackFocusSessionEvent("momentum_session_started", {
          source: "momentum_focus",
          ...baseProps,
          outcome: options.continueChain ? "level_up" : "started",
        });
        if (
          options.continueChain &&
          typeof options.previousMinutes === "number" &&
          options.plannedMinutes > options.previousMinutes
        ) {
          trackFocusSessionEvent("momentum_level_up", {
            source: "momentum_ladder",
            ...baseProps,
            nextPlannedMinutes: options.plannedMinutes,
            outcome: "level_up",
          });
        }
      } else {
        trackFocusSessionEvent("focus_session_started", {
          source: "mood_recovery_quick_focus",
          ...baseProps,
        });
      }
      if (
        options.chainStart &&
        (options.sessionType === "micro_focus_1m" ||
          options.sessionType === "momentum_focus_5m")
      ) {
        trackFocusSessionEvent("mood_recovery_to_micro_focus", {
          source: "mood_recovery",
          ...baseProps,
          outcome: "started",
        });
      }

      if (options.chainStart) {
        setCompletedShortFocusState(null);
        setChainReachedMinutes(options.plannedMinutes);
      } else if (options.continueChain) {
        setCompletedShortFocusState(null);
      }

      if (options.sessionType === "micro_focus_1m") {
        toast.push(
          "success",
          isVi
            ? "Đã bắt đầu 1 phút — chỉ cần bắt đầu thôi!"
            : "1 minute started — you only need to begin!",
        );
      } else if (options.sessionType === "momentum_focus_5m") {
        toast.push(
          "success",
          isVi
            ? `Đã bắt đầu phiên tiếp đà ${options.plannedMinutes} phút!`
            : `${options.plannedMinutes}-minute momentum session started!`,
        );
      } else {
        toast.push(
          "success",
          isVi
            ? "Đã bắt đầu phiên tập trung 2 phút — thời gian thực làm việc sẽ được tính vào hôm nay!"
            : "2-minute focus session started — active work time counts toward today!",
        );
      }
    } catch {
      studio?.onFailure();
      reportShortFocusError(
        "",
        "Không thể bắt đầu phiên ngắn. Vui lòng thử lại.",
        "Could not start the short session. Please try again.",
      );
    } finally {
      startingShortFocusRef.current = false;
      shortFocusBusyRef.current = false;
      setShortFocusBusy(false);
    }
  }

  async function startTwoMinuteTimer() {
    await startTrackedShortFocus({
      sessionType: "quick_focus_2m",
      plannedMinutes: 2,
      smallAction: "",
    });
  }

  function handleMicroStart(minutes: number) {
    if (shortFocusRef.current || startingShortFocusRef.current) return;
    const sessionType = sessionTypeForShortMinutes(minutes);
    if (!sessionType) return;
    void startTrackedShortFocus({
      sessionType,
      plannedMinutes: minutes,
      taskId: microSelectedTaskId || null,
      smallAction: microSmallAction,
      chainStart: true,
    });
  }

  function handleContinueChain(minutes: number) {
    const previous = lastCompletedShortFocusRef.current;
    if (!previous || shortFocusRef.current || startingShortFocusRef.current) return;
    const sessionType = sessionTypeForShortMinutes(minutes);
    if (!sessionType) return;
    void startTrackedShortFocus({
      sessionType,
      plannedMinutes: minutes,
      taskId: microSelectedTaskId || null,
      smallAction: microSmallAction || previous.smallAction,
      continueChain: true,
      previousMinutes: previous.plannedMinutes,
      chainStart: false,
    });
  }

  function handleFinishChain() {
    const finished = lastCompletedShortFocusRef.current;
    if (finished) {
      trackFocusSessionEvent("momentum_chain_finished", {
        source: "momentum_ladder",
        sessionType: finished.sessionType,
        sessionId: finished.sessionId,
        plannedMinutes: finished.plannedMinutes,
        activeSeconds: finished.activeSeconds,
        outcome: "chain_finished",
      });
    }
    setCompletedShortFocusState(null);
    setChainReachedMinutes(0);
    setMicroStageMinutes(1);
    setMicroError(null);
  }

  async function pauseShortFocus() {
    const current = shortFocusRef.current;
    if (!current || current.status !== "running" || shortFocusBusyRef.current) return;
    shortFocusBusyRef.current = true;
    setShortFocusBusy(true);
    setMicroError(null);
    try {
      const result = await pauseFocusAction(current.sessionId);
      if (result.error) {
        if (isClosedFocusSessionError(result.error)) {
          handleClosedShortFocus(result.error);
          return;
        }
        reportShortFocusError(
          result.error,
          "Không thể tạm dừng phiên. Vui lòng thử lại.",
          "Could not pause the session. Please try again.",
        );
        return;
      }
      const pausedAt = result.pausedAt ?? new Date().toISOString();
      const pausedSeconds = result.pausedSeconds ?? current.pausedSeconds;
      setShortFocusState({
        ...current,
        status: "paused",
        pausedAt,
        pausedSeconds,
      });
      setShortFocusNowMs(Date.now());
      trackFocusSessionEvent("focus_session_paused", {
        source: shortFocusAnalyticsSource(current.sessionType),
        sessionType: current.sessionType,
        sessionId: current.sessionId,
        plannedMinutes: current.plannedMinutes,
        activeSeconds: computeActiveFocusSeconds(
          {
            status: "paused",
            startedAt: current.startedAt,
            pausedAt,
            pausedSeconds,
          },
          Date.now(),
        ),
      });
    } catch {
      reportShortFocusError(
        "",
        "Không thể tạm dừng phiên. Vui lòng thử lại.",
        "Could not pause the session. Please try again.",
      );
    } finally {
      shortFocusBusyRef.current = false;
      setShortFocusBusy(false);
    }
  }

  async function resumeShortFocus() {
    const current = shortFocusRef.current;
    if (!current || current.status !== "paused" || shortFocusBusyRef.current) return;
    shortFocusBusyRef.current = true;
    setShortFocusBusy(true);
    setMicroError(null);
    try {
      const result = await resumeFocusAction(current.sessionId);
      if (result.error) {
        if (isClosedFocusSessionError(result.error)) {
          handleClosedShortFocus(result.error);
          return;
        }
        reportShortFocusError(
          result.error,
          "Không thể tiếp tục phiên. Vui lòng thử lại.",
          "Could not resume the session. Please try again.",
        );
        return;
      }
      const pausedSeconds = result.pausedSeconds ?? current.pausedSeconds;
      setShortFocusState({
        ...current,
        status: "running",
        pausedAt: null,
        pausedSeconds,
      });
      setShortFocusNowMs(Date.now());
      trackFocusSessionEvent("focus_session_resumed", {
        source: shortFocusAnalyticsSource(current.sessionType),
        sessionType: current.sessionType,
        sessionId: current.sessionId,
        plannedMinutes: current.plannedMinutes,
        activeSeconds: computeActiveFocusSeconds(
          {
            status: "running",
            startedAt: current.startedAt,
            pausedAt: null,
            pausedSeconds,
          },
          Date.now(),
        ),
      });
    } catch {
      reportShortFocusError(
        "",
        "Không thể tiếp tục phiên. Vui lòng thử lại.",
        "Could not resume the session. Please try again.",
      );
    } finally {
      shortFocusBusyRef.current = false;
      setShortFocusBusy(false);
    }
  }

  async function finishShortFocus(auto: boolean) {
    const current = shortFocusRef.current;
    if (!current || completingShortFocusRef.current) return;
    completingShortFocusRef.current = true;
    shortFocusBusyRef.current = true;
    setShortFocusBusy(true);
    try {
      const result = await completeFocusAction(current.sessionId);
      if (result.error) {
        if (isClosedFocusSessionError(result.error)) {
          handleClosedShortFocus(result.error);
          return;
        }
        reportShortFocusError(
          result.error,
          "Không thể lưu phiên tập trung ngắn. Vui lòng thử lại.",
          "Could not save the short focus session. Please try again.",
        );
        return;
      }
      const activeSeconds =
        result.verification?.activeSeconds ??
        computeActiveFocusSeconds(
          {
            status: current.status,
            startedAt: current.startedAt,
            pausedAt: current.pausedAt,
            pausedSeconds: current.pausedSeconds,
          },
          Date.now(),
        );
      setShortFocusState(null);
      clearShortFocusMeta();
      setShortFocusNowMs(Date.now());
      setMicroError(null);
      if (auto) playChestOpenSfx();

      if (current.sessionType === "quick_focus_2m") {
        trackFocusSessionEvent("focus_session_completed", {
          source: "mood_recovery_quick_focus",
          sessionType: "quick_focus_2m",
          sessionId: current.sessionId,
          plannedMinutes: current.plannedMinutes,
          activeSeconds,
          outcome: "completed",
        });
        toast.push(
          "success",
          auto
            ? isVi
              ? `Đã vượt qua 2 phút khởi động! Đã ghi ${activeSeconds}s vào thời gian tập trung hôm nay.`
              : `Passed the 2-minute barrier! Recorded ${activeSeconds}s toward today's focus time.`
            : isVi
              ? `Đã dừng phiên — ghi ${activeSeconds}s thực tế vào thời gian tập trung hôm nay.`
              : `Session stopped — recorded ${activeSeconds}s of active time toward today.`,
        );
        return;
      }

      if (current.sessionType === "micro_focus_1m") {
        trackFocusSessionEvent("micro_focus_completed", {
          source: "micro_focus",
          sessionType: "micro_focus_1m",
          sessionId: current.sessionId,
          plannedMinutes: current.plannedMinutes,
          activeSeconds,
          outcome: "completed",
        });
        setTab("micro");
        setMicroStageMinutes(1);
      } else {
        trackFocusSessionEvent("momentum_session_completed", {
          source: "momentum_focus",
          sessionType: "momentum_focus_5m",
          sessionId: current.sessionId,
          plannedMinutes: current.plannedMinutes,
          activeSeconds,
          outcome: "completed",
        });
        setTab("micro");
        setMicroStageMinutes(current.plannedMinutes);
      }

      setChainReachedMinutes((prev) => Math.max(prev, current.plannedMinutes));
      if (current.taskId) setMicroSelectedTaskId(current.taskId);
      setMicroSmallAction(current.smallAction);
      setCompletedShortFocusState({
        sessionId: current.sessionId,
        sessionType: current.sessionType,
        plannedMinutes: current.plannedMinutes,
        activeSeconds,
        taskId: current.taskId,
        taskTitle: current.taskTitle,
        smallAction: current.smallAction,
      });
      toast.push(
        "success",
        isVi
          ? `Đã ghi ${formatFocusDuration(activeSeconds)} (${activeSeconds}s) vào thời gian tập trung hôm nay.`
          : `Recorded ${formatFocusDuration(activeSeconds)} (${activeSeconds}s) toward today's focus time.`,
      );
    } catch {
      reportShortFocusError(
        "",
        "Không thể lưu phiên tập trung ngắn. Vui lòng thử lại.",
        "Could not save the short focus session. Please try again.",
      );
    } finally {
      completingShortFocusRef.current = false;
      shortFocusBusyRef.current = false;
      setShortFocusBusy(false);
    }
  }

  async function cancelShortFocus() {
    const current = shortFocusRef.current;
    if (!current || shortFocusBusyRef.current) return;
    shortFocusBusyRef.current = true;
    setShortFocusBusy(true);
    setMicroError(null);
    try {
      const activeBefore = computeActiveFocusSeconds(
        {
          status: current.status,
          startedAt: current.startedAt,
          pausedAt: current.pausedAt,
          pausedSeconds: current.pausedSeconds,
        },
        Date.now(),
      );
      const result = await cancelFocusAction(current.sessionId);
      if (result.error) {
        if (isClosedFocusSessionError(result.error)) {
          handleClosedShortFocus(result.error);
          setCompletedShortFocusState(null);
          setChainReachedMinutes(0);
          setMicroStageMinutes(1);
          return;
        }
        reportShortFocusError(
          result.error,
          "Không thể hủy phiên. Vui lòng thử lại.",
          "Could not cancel the session. Please try again.",
        );
        return;
      }
      if (current.sessionType === "micro_focus_1m") {
        trackFocusSessionEvent("micro_focus_abandoned", {
          source: "micro_focus",
          sessionType: current.sessionType,
          sessionId: current.sessionId,
          plannedMinutes: current.plannedMinutes,
          activeSeconds: activeBefore,
          outcome: "abandoned",
        });
      } else if (current.sessionType === "momentum_focus_5m") {
        trackFocusSessionEvent("momentum_chain_stopped", {
          source: "momentum_focus",
          sessionType: current.sessionType,
          sessionId: current.sessionId,
          plannedMinutes: current.plannedMinutes,
          activeSeconds: activeBefore,
          outcome: "chain_stopped",
        });
      } else {
        trackFocusSessionEvent("focus_session_abandoned", {
          source: "mood_recovery_quick_focus",
          sessionType: "quick_focus_2m",
          sessionId: current.sessionId,
          plannedMinutes: current.plannedMinutes,
          activeSeconds: activeBefore,
          outcome: "abandoned",
        });
      }
      setShortFocusState(null);
      clearShortFocusMeta();
      setShortFocusNowMs(Date.now());
      setCompletedShortFocusState(null);
      setChainReachedMinutes(0);
      setMicroStageMinutes(1);
      toast.push(
        "success",
        isVi
          ? "Đã hủy phiên — không có thời gian nào được tính."
          : "Session cancelled — no time was counted.",
      );
    } catch {
      reportShortFocusError(
        "",
        "Không thể hủy phiên. Vui lòng thử lại.",
        "Could not cancel the session. Please try again.",
      );
    } finally {
      shortFocusBusyRef.current = false;
      setShortFocusBusy(false);
    }
  }

  function handleSpinRoulette() {
    if (remainingTasks.length === 0 || spinning) return;
    setSpinning(true);
    playTabSwitchSfx();
    let ticks = 0;
    rouletteIvRef.current = window.setInterval(() => {
      const sample = remainingTasks[ticks % remainingTasks.length];
      setSpinPreviewTitle(sample?.title ?? null);
      ticks += 1;
      if (ticks >= 12) {
        if (rouletteIvRef.current !== null) {
          window.clearInterval(rouletteIvRef.current);
          rouletteIvRef.current = null;
        }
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

  const activeSlicerTask =
    remainingTasks.find((task) => task.id === selectedTaskId) ??
    remainingTasks[0] ??
    null;
  const currentSteps = activeSlicerTask
    ? (state.microStepsByTaskId[activeSlicerTask.id] ?? [])
    : [];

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

  function handleAddCustomStep(event: React.FormEvent) {
    event.preventDefault();
    if (!activeSlicerTask || !newStepText.trim()) return;
    const nextList = [
      ...currentSteps,
      {
        id: `step-${Date.now()}`,
        text: newStepText.trim(),
        done: false,
      },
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
        isVi
          ? "Xong 1 bước nhỏ 2 phút! +5 xu lấy đà cực tốt!"
          : "2-min micro-step done! +5 coins momentum!",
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
      isVi
        ? `Đã khoá phần thưởng tối nay: "${clean}"!`
        : `Locked tonight's reward: "${clean}"!`,
    );
  }

  const adapter: MoodRecoveryFeatureAdapter = {
    breathActive,
    breathSecLeft,
    startPowerBreath,
    stopPowerBreath,
    momentumSecLeft,
    startTwoMinuteTimer: () => {
      void startTwoMinuteTimer();
    },
    shortFocusStatus: activeQuickFocus?.status ?? null,
    pauseTwoMinuteTimer: () => {
      void pauseShortFocus();
    },
    resumeTwoMinuteTimer: () => {
      void resumeShortFocus();
    },
    finishTwoMinuteTimer: () => {
      void finishShortFocus(false);
    },
    clutchBuffActive: state.clutchBuffActive,
    activateClutchBuff: igniteClutchAnd2Min,
    activateVibe,
    goToTab: (nextTab) => setTab(nextTab),
    launchMicroFocus: (minutes, taskId) => {
      const current = shortFocusRef.current;
      if (current && current.sessionType === "quick_focus_2m") {
        setTab("ignite");
        toast.push(
          "info",
          isVi
            ? "Phiên 2 phút đang chạy — hãy kết thúc hoặc hủy trước khi bắt đầu phiên ngắn mới."
            : "A 2-minute session is running — finish or cancel it before starting a new short session.",
        );
        return;
      }
      setMicroError(null);
      setMicroStageMinutes(minutes);
      setCompletedShortFocusState(null);
      setChainReachedMinutes(0);
      setMicroSmallAction("");
      setMicroSelectedTaskId(taskId ?? "");
      playTabSwitchSfx();
      setTab("micro");
    },
  };

  function openMicroTab() {
    const current = shortFocusRef.current;
    if (current && current.sessionType === "quick_focus_2m") {
      playTabSwitchSfx();
      setTab("ignite");
      toast.push(
        "info",
        isVi
          ? "Phiên 2 phút đang chạy — hãy kết thúc hoặc hủy trước khi bắt đầu phiên ngắn mới."
          : "A 2-minute session is running — finish or cancel it before starting a new short session.",
      );
      return;
    }
    playTabSwitchSfx();
    setMicroError(null);
    setTab("micro");
  }

  const activeRouletteBuff =
    ROULETTE_BUFFS.find((buff) => buff.id === state.rouletteBuff) ?? null;

  if (typeof document === "undefined") return null;

  const manualTab = MANUAL_TABS.find(({ id }) => id === tab);
  const studioTitle = tab === "micro" ? (isVi ? "Phiên ngắn" : "Short focus")
    : manualTab ? (isVi ? manualTab.vi : manualTab.en)
    : (isVi ? "Thử thách ngẫu nhiên" : "Random Restart");
  const content = (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/75 p-3 backdrop-blur-sm sm:items-center sm:p-4"
      role={studio ? undefined : "dialog"}
      aria-modal={studio ? undefined : true}
      aria-labelledby="mood-recovery-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeWithDismiss();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="fg-animate-in relative max-h-[92dvh] w-full max-w-xl overflow-y-auto overflow-x-hidden rounded-3xl border border-violet-400/25 bg-surface p-4 shadow-2xl outline-none sm:p-5"
      >
        <button
          type="button"
          onClick={closeWithDismiss}
          aria-label={isVi ? "Đóng Bơm Mood" : "Close Mood Recovery"}
          className="absolute top-3.5 right-3.5 z-10 flex size-10 items-center justify-center rounded-full border border-line bg-surface-2/90 text-muted transition-colors hover:text-ink"
        >
          <X className="size-4" />
        </button>

        <div className="pr-11">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/35 bg-violet-500/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.12em] text-violet-300">
            <Flame className="size-3" />
            {studio ? (isVi ? "Studio · Hồi Mood" : "Studio · Mood Recovery") : "Mood Recovery 2.0"}
          </span>
          <h2
            id="mood-recovery-title"
            className="mt-1.5 text-[19px] font-extrabold leading-tight text-ink"
          >
            {studio ? studioTitle : (isVi ? "Đang mất mood?" : "Losing your mood?")}
          </h2>
          {!studio && <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">
            {isVi
              ? "Để FocusGate chọn một cách giúp bạn quay lại nhịp làm việc."
              : "Let FocusGate choose a way to get you back into your work rhythm."}
          </p>}
        </div>

        {!studio && tab !== "restart" ? (
          <div className="mt-4 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                playTabSwitchSfx();
                setTab("restart");
              }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-violet-400/40 bg-violet-500/15 px-3.5 py-2 text-[11.5px] font-bold text-violet-200 transition-colors hover:bg-violet-500/25"
            >
              <Sparkles className="size-3.5" />
              {isVi ? "SPIN & RESTART" : "SPIN & RESTART"}
            </button>
            {MANUAL_TABS.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    playTabSwitchSfx();
                    setTab(item.id);
                  }}
                  aria-pressed={active}
                  className={cn(
                    "min-h-10 rounded-full border px-3 py-2 text-[11.5px] font-semibold transition-all active:scale-95",
                    active
                      ? "border-accent bg-accent text-accent-ink"
                      : "border-line bg-surface-2 text-ink-soft hover:border-accent/45 hover:text-ink",
                  )}
                >
                  {isVi ? item.vi : item.en}
                </button>
              );
            })}
          </div>
        ) : null}

        {/* PRIMARY EXPERIENCE: RANDOM RESTART */}
        {tab === "restart" ? (
          <>
            <RandomRestartFlow
              isVi={isVi}
              todayIso={todayIso}
              source={source}
              tasks={remainingTasks}
              contextTaskId={contextTaskId}
              autoSpin={autoSpin}
              adapter={adapter}
              onExit={closeWithDismiss}
              onAfterReturn={onClose}
              prepare={studio?.prepare}
              paused={paused}
            />

            {!paused && <button
              type="button"
              onClick={openMicroTab}
              className="mt-4 flex min-h-14 w-full items-center gap-3 rounded-2xl border border-cyan-400/35 bg-gradient-to-r from-cyan-500/15 via-violet-500/10 to-surface-2 p-3 text-left transition-all hover:border-cyan-300/60 active:scale-[0.99] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <span className="flex size-11 shrink-0 flex-col items-center justify-center rounded-xl border border-cyan-300/40 bg-cyan-500/20 font-mono text-[11px] font-extrabold leading-tight text-cyan-100">
                1:00
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-extrabold text-ink">
                  {isVi ? "Chỉ 1 phút thôi!" : "Just 1 minute!"}
                </span>
                <span className="mt-0.5 block text-[11px] leading-relaxed text-ink-soft">
                  {isVi
                    ? "Bạn không cần hoàn thành công việc. Chỉ cần bắt đầu."
                    : "You do not need to finish the work. Just start."}
                </span>
              </span>
              <Play className="size-4 shrink-0 fill-current text-cyan-300" />
            </button>}

            {!studio && <div className="mt-3 rounded-2xl border border-line bg-surface-2/50 p-3">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">
                {isVi ? "Hoặc tự chọn công cụ Bơm Mood:" : "Or pick a Mood Boost tool:"}
              </p>
              <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                {MANUAL_TABS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (item.id === "micro") {
                          openMicroTab();
                          return;
                        }
                        playTabSwitchSfx();
                        setTab(item.id);
                      }}
                      className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-2.5 py-2 text-[11px] font-semibold text-ink-soft transition-colors hover:border-violet-400/45 hover:text-ink"
                    >
                      <Icon className="size-3.5 shrink-0" />
                      <span className="truncate">
                        {isVi ? item.shortVi : item.shortEn}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>}
          </>
        ) : null}

        {/* PHASE 2: 1-MINUTE LAUNCH & MOMENTUM LADDER */}
        {tab === "micro" ? (
          <MicroFocusPanel
            isVi={isVi}
            hydrating={shortFocusHydrating}
            blockedByOtherSession={
              blockedByStandardSession ||
              (shortFocus !== null && shortFocus.sessionType === "quick_focus_2m")
            }
            error={microError}
            busy={shortFocusBusy}
            tasks={remainingTasks.map((task) => ({ id: task.id, title: task.title }))}
            contextTaskId={contextTaskId}
            stageMinutes={microStageMinutes}
            onStageChange={(minutes) => {
              setMicroError(null);
              setMicroStageMinutes(minutes);
            }}
            selectedTaskId={microSelectedTaskId}
            onSelectTaskId={setMicroSelectedTaskId}
            smallAction={microSmallAction}
            onSmallActionChange={setMicroSmallAction}
            active={
              shortFocus && shortFocus.sessionType !== "quick_focus_2m"
                ? shortFocus
                : null
            }
            activeSeconds={shortFocusActiveSeconds}
            remainingSeconds={shortFocusRemainingSeconds}
            completed={lastCompletedShortFocus}
            chainReachedMinutes={chainReachedMinutes}
            onStart={handleMicroStart}
            onPause={() => void pauseShortFocus()}
            onResume={() => void resumeShortFocus()}
            onFinishEarly={() => void finishShortFocus(false)}
            onCancel={() => void cancelShortFocus()}
            onContinueChain={handleContinueChain}
            onFinishChain={handleFinishChain}
          />
        ) : null}

        {/* EXISTING TAB 1: 60s Mood Igniter */}
        {tab === "ignite" ? (
          <div className="mt-4 space-y-3.5">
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
                  if (breathActive) stopPowerBreath();
                  else startPowerBreath();
                }}
                className="min-h-11 rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-3.5 py-2 text-[11.5px] font-bold text-cyan-200 hover:bg-cyan-500/25"
              >
                {breathActive
                  ? isVi
                    ? "Dừng"
                    : "Stop"
                  : isVi
                    ? "Bắt đầu 15s"
                    : "Start 15s"}
              </button>
            </div>

            <div className="space-y-2 rounded-2xl border border-line bg-surface-2/60 p-3.5">
              <p className="text-[12.5px] font-bold text-ink">
                {isVi
                  ? "Bước 2 · Chọn 1 Vibe Phòng 3D + Nhạc Tự Phát"
                  : "Step 2 · 1-Click 3D Vibe + Auto Music"}
              </p>
              <div className="grid gap-2 sm:grid-cols-3">
                {EVENING_VIBE_PRESETS.map((vibe) => (
                  <button
                    key={vibe.id}
                    type="button"
                    onClick={() => activateVibe(vibe)}
                    className="flex min-h-11 flex-col items-start gap-1 rounded-xl border border-line bg-surface p-2.5 text-left transition-all hover:border-accent active:scale-95"
                  >
                    <span className="text-lg">{vibe.emoji}</span>
                    <span className="text-[11.5px] font-bold text-ink">
                      {isVi ? vibe.nameVi : vibe.nameEn}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {!paused && <div className="rounded-2xl border border-amber-400/40 bg-gradient-to-r from-amber-500/15 via-rose-500/10 to-surface-2 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[13px] font-bold text-ink">
                    {isVi
                      ? "Bước 3 · Buff Nước Rút (×1.5 Xu · +15% CRIT) + Mồi 2 Phút"
                      : "Step 3 · Clutch Buff (×1.5 Coins · +15% CRIT) + 2m Starter"}
                  </p>
                  <p className="mt-0.5 text-[11px] text-ink-soft">
                    {activeQuickFocus
                      ? activeQuickFocus.status === "paused"
                        ? isVi
                          ? "Phiên 2 phút đang tạm dừng — thời gian tạm dừng không được tính."
                          : "Your 2-minute session is paused — paused time is not counted."
                        : isVi
                          ? `Đang chạy phiên 2 phút: còn ${String(Math.floor(momentumSecLeft / 60)).padStart(2, "0")}:${String(momentumSecLeft % 60).padStart(2, "0")} — thời gian làm việc thực được tính vào hôm nay.`
                          : `Tracked 2-minute session running: ${String(Math.floor(momentumSecLeft / 60)).padStart(2, "0")}:${String(momentumSecLeft % 60).padStart(2, "0")} left — active time counts toward today.`
                      : isVi
                        ? "Bắt đầu phiên 2 phút để tính thời gian làm việc thực tế vào tổng hôm nay."
                        : "Start a tracked 2-minute session so actual work time counts toward today."}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {activeQuickFocus ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          if (activeQuickFocus.status === "running") void pauseShortFocus();
                          else void resumeShortFocus();
                        }}
                        disabled={shortFocusBusy}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-[12px] font-bold text-amber-100 hover:bg-amber-500/25 disabled:opacity-50"
                      >
                        {activeQuickFocus.status === "running"
                          ? isVi ? "Tạm dừng" : "Pause"
                          : isVi ? "Tiếp tục" : "Resume"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void finishShortFocus(false)}
                        disabled={shortFocusBusy}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-[12px] font-extrabold text-slate-950 shadow-md transition-all hover:bg-amber-400 active:scale-95 disabled:opacity-50"
                      >
                        {activeQuickFocus.status === "running" && momentumSecLeft > 0
                          ? `${String(Math.floor(momentumSecLeft / 60)).padStart(2, "0")}:${String(momentumSecLeft % 60).padStart(2, "0")} · `
                          : ""}
                        {isVi ? "Kết thúc" : "Finish"}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={igniteClutchAnd2Min}
                      disabled={shortFocusBusy}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-[12px] font-extrabold text-slate-950 shadow-md transition-all hover:bg-amber-400 active:scale-95 disabled:opacity-50"
                    >
                      <Flame className="size-4" />
                      {isVi ? "Bật Nước Rút 2p!" : "Ignite 2m Clutch!"}
                    </button>
                  )}
                </div>
              </div>
            </div>}
          </div>
        ) : null}

        {/* EXISTING TAB 2: Task Roulette */}
        {tab === "roulette" ? (
          <div className="mt-4 space-y-3.5 text-center">
            <div className="rounded-2xl border border-purple-400/35 bg-gradient-to-b from-purple-500/15 to-surface-2/60 p-5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-purple-300">
                {isVi
                  ? "Không cần nghĩ — để vòng quay chọn kèo!"
                  : "Beat decision fatigue — spin for 1 task!"}
              </p>
              <p className="mt-2 min-h-[28px] text-[17px] font-extrabold text-ink">
                {spinning
                  ? spinPreviewTitle ?? "..."
                  : state.rouletteTaskTitle
                    ? state.rouletteTaskTitle
                    : isVi
                      ? "Bấm nút bên dưới để quay 1 việc + 1 Kèo Thưởng!"
                      : "Hit spin to pick 1 task + a surprise bonus buff!"}
              </p>
              {!spinning && activeRouletteBuff ? (
                <span className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-500/15 px-3 py-1 text-[11.5px] font-bold text-amber-200">
                  {activeRouletteBuff.emoji}{" "}
                  {isVi ? activeRouletteBuff.labelVi : activeRouletteBuff.labelEn}
                </span>
              ) : null}

              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  disabled={remainingTasks.length === 0 || spinning}
                  onClick={handleSpinRoulette}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-accent px-5 py-2.5 text-[12.5px] font-bold text-accent-ink shadow-md transition-all hover:opacity-95 active:scale-95 disabled:opacity-50"
                >
                  <Dices className="size-4" />
                  {spinning
                    ? isVi
                      ? "Đang quay..."
                      : "Spinning..."
                    : isVi
                      ? "Quay chọn việc"
                      : "Spin Task"}
                </button>
                {state.rouletteTaskId ? (
                  <Link
                    onNavigate={studio ? (event) => { event.preventDefault(); studio.prepare(state.rouletteTaskId ?? null, 10); } : undefined}
                    href={`/focus?preset=10&taskId=${encodeURIComponent(state.rouletteTaskId)}&from=mood-recovery`}
                    onClick={() => {
                      playFocusStartSfx();
                      onClose();
                    }}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-4 py-2.5 text-[12px] font-bold text-emerald-300 hover:bg-emerald-500/25"
                  >
                    <Play className="size-3.5 fill-current" />
                    {isVi ? "Vào làm 10p Mini-Win" : "Start 10m Mini-Win"}
                  </Link>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}

        {/* EXISTING TAB 3: Micro-Step 2-Minute Slicer */}
        {tab === "slicer" ? (
          <div className="mt-4 space-y-3">
            {remainingTasks.length > 0 ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <select
                    value={activeSlicerTask?.id ?? ""}
                    onChange={(event) => setSelectedTaskId(event.target.value)}
                    className="min-h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface-2 px-3 py-2 text-[12px] font-semibold text-ink focus:border-accent focus:outline-none"
                  >
                    {remainingTasks.map((task) => (
                      <option key={task.id} value={task.id}>
                        {task.title}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={ensureSuggestedSteps}
                    className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl border border-accent/45 bg-accent-soft/60 px-3 py-2 text-[11.5px] font-bold text-accent hover:bg-accent hover:text-accent-ink"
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
                        "flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-[12px] transition-all",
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
                        <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                          {isVi ? "+5 xu" : "+5 coins"}
                        </span>
                      ) : null}
                    </button>
                  ))}
                </div>

                <form onSubmit={handleAddCustomStep} className="flex gap-2">
                  <input
                    type="text"
                    value={newStepText}
                    onChange={(event) => setNewStepText(event.target.value)}
                    placeholder={
                      isVi
                        ? "Thêm 1 bước siêu nhỏ 2 phút..."
                        : "Add a tiny 2-min step..."
                    }
                    className="min-h-11 flex-1 rounded-xl border border-line bg-surface-2 px-3 py-1.5 text-[12px] text-ink placeholder:text-muted focus:border-accent focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!newStepText.trim()}
                    className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-accent px-3 py-1.5 text-[11.5px] font-bold text-accent-ink disabled:opacity-50"
                  >
                    <Plus className="size-3.5" />
                    {isVi ? "Thêm" : "Add"}
                  </button>
                </form>
              </>
            ) : (
              <p className="text-center text-[12px] text-muted">
                {isVi
                  ? "Không còn việc nào cần chia nhỏ hôm nay!"
                  : "No unfinished tasks left to slice today!"}
              </p>
            )}
          </div>
        ) : null}

        {/* EXISTING TAB 4: Guilt-Free Night Reward Lock-In & 10m Mini-Win */}
        {tab === "reward" ? (
          <div className="mt-4 space-y-3.5">
            <div className="space-y-2 rounded-2xl border border-line bg-surface-2/60 p-3.5">
              <p className="text-[12.5px] font-bold text-ink">
                {isVi
                  ? "Khế Ước Phần Thưởng Tối Nay (Xong nốt là Chill ngay!)"
                  : "Guilt-Free Night Reward Lock-In"}
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {NIGHT_REWARD_PRESETS.map((rewardPreset) => {
                  const label = `${rewardPreset.emoji} ${
                    isVi ? rewardPreset.labelVi : rewardPreset.labelEn
                  }`;
                  const selected = state.selectedRewardLabel === label;
                  return (
                    <button
                      key={rewardPreset.id}
                      type="button"
                      onClick={() => pickNightReward(label)}
                      className={cn(
                        "flex min-h-11 items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-[11.5px] font-semibold transition-all",
                        selected
                          ? "border-emerald-400 bg-emerald-500/15 text-emerald-200"
                          : "border-line bg-surface text-ink hover:border-accent/50",
                      )}
                    >
                      <span>{label}</span>
                      {selected ? (
                        <Check className="size-3.5 text-emerald-400" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  value={customReward}
                  onChange={(event) => setCustomReward(event.target.value)}
                  placeholder={
                    isVi
                      ? "Hoặc tự viết phần thưởng tối nay..."
                      : "Or type your own tonight reward..."
                  }
                  className="min-h-11 flex-1 rounded-xl border border-line bg-surface px-3 py-1.5 text-[12px] text-ink placeholder:text-muted focus:border-accent focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!customReward.trim()}
                  onClick={() => pickNightReward(customReward.trim())}
                  className="min-h-11 rounded-xl bg-accent px-3 py-1.5 text-[11.5px] font-bold text-accent-ink disabled:opacity-50"
                >
                  {isVi ? "Khoá thưởng" : "Lock in"}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-400/35 bg-indigo-500/10 p-3.5">
              <div>
                <p className="flex items-center gap-1.5 text-[12.5px] font-bold text-ink">
                  <Moon className="size-4 text-indigo-300" />
                  {isVi
                    ? "Chế Độ Mini-Win 10 Phút (Chống Cầu Toàn)"
                    : "10-Min Mini-Win (Anti-Perfectionism)"}
                </p>
                <p className="mt-0.5 text-[11px] text-ink-soft">
                  {isVi
                    ? "Không cần hoàn hảo 100% — làm gọn 10 phút là giữ vững Streak & nhận Buff ×1.5!"
                    : "Done beats perfect — a clean 10m sprint protects your Streak & earns ×1.5!"}
                </p>
              </div>
              <Link
                onNavigate={studio ? (event) => { event.preventDefault(); studio.prepare(contextTaskId ?? remainingTasks[0]?.id ?? null, 10); } : undefined}
                href={
                  remainingTasks[0]
                    ? `/focus?preset=10&taskId=${encodeURIComponent(remainingTasks[0].id)}&from=mood-recovery`
                    : "/focus?preset=10&from=mood-recovery"
                }
                onClick={() => {
                  playFocusStartSfx();
                  updateClutch({ ...state, clutchBuffActive: true });
                  onClose();
                }}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-indigo-500 px-3.5 py-2 text-[12px] font-bold text-white hover:bg-indigo-400"
              >
                <Play className="size-3.5 fill-current" />
                {isVi ? "Chốt 10p ngay" : "10m Mini-Win"}
              </Link>
            </div>
          </div>
        ) : null}

        {isEveningHour && tab !== "restart" ? (
          <p className="mt-3 text-center text-[11px] text-muted">
            {isVi
              ? "Đang là buổi tối — Bơm Mood giúp bạn chốt gọn phần việc còn lại."
              : "Evening mode — use Mood Boost to close out the day cleanly."}
          </p>
        ) : null}
      </div>
    </div>
  );
  return createPortal(
    studio ? (
      <dialog ref={studioDialog} aria-labelledby="mood-recovery-title"
        className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none border-0 bg-transparent p-0 text-ink backdrop:bg-transparent [color-scheme:dark] [--surface:#1b1930] [--surface-2:#2b2942] [--line:#ffffff29] [--ink:#fafaff] [--ink-soft:#e2e1f5] [--muted:#c4c2da] [--accent:#a9dcff] [--accent-ink:#14162a] [--accent-soft:#303a54]"
        onCancel={(e) => { e.preventDefault(); closeWithDismiss(); }}>
        {content}
      </dialog>
    ) : content,
    document.body,
  );
}
