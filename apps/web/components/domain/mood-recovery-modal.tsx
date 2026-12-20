"use client";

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
  completeFocusAction,
  pauseFocusAction,
  resumeFocusAction,
  startShortFocusAction,
} from "@/lib/actions/focus";
import { claimActivityCoinsOnServer } from "@/lib/domain/coin-wallet-client";
import { trackFocusSessionEvent } from "@/lib/domain/focus-session-analytics";
import { computeActiveFocusSeconds } from "@/lib/domain/focus-tracking";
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
  onClose: () => void;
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
    id: "ignite",
    icon: Zap,
    vi: "⚡ Bơm Mood 60s",
    en: "⚡ 60s Ignite",
    shortVi: "Bơm Mood 60s",
    shortEn: "60s Mood Boost",
  },
  {
    id: "roulette",
    icon: Dices,
    vi: "🎰 Vòng Quay",
    en: "🎰 Roulette",
    shortVi: "Vòng Quay",
    shortEn: "Roulette",
  },
  {
    id: "slicer",
    icon: Scissors,
    vi: "✂️ Chia 2 Phút",
    en: "✂️ 2m Slicer",
    shortVi: "Chia 2 Phút",
    shortEn: "2m Slicer",
  },
  {
    id: "reward",
    icon: Gift,
    vi: "🎁 Thưởng & Mini-Win",
    en: "🎁 Reward & 10m",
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
  onClose,
}: MoodRecoveryModalProps) {
  const isVi = useLocale() === "vi";
  const toast = useToast();
  const { playTrack } = useRoomMusic();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const rouletteIvRef = useRef<number | null>(null);
  const openTrackedRef = useRef(false);

  const [tab, setTab] = useState<"restart" | MoodRecoveryManualTab>("restart");
  const [state, setState] = useState<EveningClutchState>(() =>
    createDefaultEveningClutchState(todayIso),
  );
  const [isEveningHour, setIsEveningHour] = useState(false);

  // Shared 60s Mood Igniter states (also reused by Random Restart).
  const [breathActive, setBreathActive] = useState(false);
  const [breathSecLeft, setBreathSecLeft] = useState(15);

  // Existing 2-minute timer, now backed by the unified focus session tracker.
  type ShortFocusState = {
    sessionId: string;
    startedAt: string;
    status: "running" | "paused";
    pausedAt: string | null;
    pausedSeconds: number;
  };
  const [shortFocus, setShortFocus] = useState<ShortFocusState | null>(null);
  const shortFocusRef = useRef<ShortFocusState | null>(null);
  const [shortFocusNowMs, setShortFocusNowMs] = useState(() => Date.now());
  const [shortFocusBusy, setShortFocusBusy] = useState(false);
  const shortFocusBusyRef = useRef(false);
  const startingShortFocusRef = useRef(false);
  const completingShortFocusRef = useRef(false);
  const autoCompleteAttemptedRef = useRef(false);

  // Existing roulette states.
  const [spinning, setSpinning] = useState(false);
  const [spinPreviewTitle, setSpinPreviewTitle] = useState<string | null>(null);

  // Existing slicer and reward states.
  const [selectedTaskId, setSelectedTaskId] = useState<string>(
    tasks[0]?.id ?? "",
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

  // Restore an already-running 2-minute session (e.g. after navigation/reload).
  useEffect(() => {
    let cancelled = false;
    async function hydrate() {
      try {
        const res = await fetch("/api/agent/focus-session", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          active?: boolean;
          session?: {
            id: string;
            sessionType?: string;
            status?: string;
            startedAt?: string;
            pausedAt?: string | null;
            pausedSeconds?: number;
          } | null;
        };
        const session = data.session;
        if (
          !data.active ||
          !session ||
          session.sessionType !== "quick_focus_2m" ||
          (session.status !== "running" && session.status !== "paused") ||
          shortFocusRef.current
        ) {
          return;
        }
        autoCompleteAttemptedRef.current = false;
        setShortFocusState({
          sessionId: session.id,
          startedAt: session.startedAt ?? new Date().toISOString(),
          status: session.status,
          pausedAt: session.pausedAt ?? null,
          pausedSeconds: Math.max(0, session.pausedSeconds ?? 0),
        });
        setShortFocusNowMs(Date.now());
      } catch {
        // Hydration is best-effort; starting a new session still works.
      }
    }
    void hydrate();
    return () => {
      cancelled = true;
    };
  }, []);

  // Ticker only while the tracked timer is running; paused time does not accumulate.
  useEffect(() => {
    if (!shortFocus) return;
    setShortFocusNowMs(Date.now());
    if (shortFocus.status === "paused") return;
    const id = window.setInterval(() => setShortFocusNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [shortFocus]);

  const momentumSecLeft = shortFocus
    ? Math.max(
        0,
        120 -
          computeActiveFocusSeconds(
            {
              status: shortFocus.status,
              startedAt: shortFocus.startedAt,
              pausedAt: shortFocus.pausedAt,
              pausedSeconds: shortFocus.pausedSeconds,
            },
            shortFocusNowMs,
          ),
      )
    : 0;

  // Complete the tracked 2-minute session when the active timer reaches zero.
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
      elapsed < 120 ||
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
      if (!current || completingShortFocusRef.current) return;
      const activeSeconds = computeActiveFocusSeconds(
        {
          status: current.status,
          startedAt: current.startedAt,
          pausedAt: current.pausedAt,
          pausedSeconds: current.pausedSeconds,
        },
        Date.now(),
      );
      trackFocusSessionEvent("focus_session_abandoned", {
        source: "mood_recovery_quick_focus",
        sessionType: "quick_focus_2m",
        sessionId: current.sessionId,
        activeSeconds,
      });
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
          ? `${preset.emoji} Đã bật không gian "${preset.nameVi}" cho Phòng 3D & Loa nhạc!`
          : `${preset.emoji} Activated "${preset.nameEn}" for 3D Room & Speaker!`,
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
          ? "🔥 Đã bật Buff Nước Rút (×1.5 Xu & +15% CRIT) — phiên 2 phút vẫn đang chạy!"
          : "🔥 Evening Clutch Buff active (×1.5 Coins & +15% CRIT) — your 2-minute session is still running!",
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

  async function startTwoMinuteTimer() {
    if (shortFocusRef.current || startingShortFocusRef.current) return;
    startingShortFocusRef.current = true;
    shortFocusBusyRef.current = true;
    setShortFocusBusy(true);
    try {
      const taskId = remainingTasks.some((task) => task.id === selectedTaskId)
        ? selectedTaskId
        : contextTaskId && remainingTasks.some((task) => task.id === contextTaskId)
          ? contextTaskId
          : (remainingTasks[0]?.id ?? null);
      const result = await startShortFocusAction({
        taskId,
        minutes: 2,
        sessionType: "quick_focus_2m",
      });
      if (result.error || !result.sessionId) {
        toast.push(
          "error",
          result.error ??
            (isVi
              ? "Không thể bắt đầu phiên tập trung 2 phút."
              : "Could not start the 2-minute focus session."),
        );
        return;
      }
      autoCompleteAttemptedRef.current = false;
      setShortFocusState({
        sessionId: result.sessionId,
        startedAt: result.startedAt ?? new Date().toISOString(),
        status: "running",
        pausedAt: null,
        pausedSeconds: 0,
      });
      setShortFocusNowMs(Date.now());
      playFocusStartSfx();
      trackFocusSessionEvent("focus_session_started", {
        source: "mood_recovery_quick_focus",
        sessionType: "quick_focus_2m",
        sessionId: result.sessionId,
        activeSeconds: 0,
      });
      toast.push(
        "success",
        isVi
          ? "⏱ Đã bắt đầu phiên tập trung 2 phút — thời gian thực làm việc sẽ được tính vào hôm nay!"
          : "⏱ 2-minute focus session started — active work time counts toward today!",
      );
    } catch {
      toast.push(
        "error",
        isVi
          ? "Không thể bắt đầu phiên tập trung 2 phút. Vui lòng thử lại."
          : "Could not start the 2-minute focus session. Please try again.",
      );
    } finally {
      startingShortFocusRef.current = false;
      shortFocusBusyRef.current = false;
      setShortFocusBusy(false);
    }
  }

  async function pauseShortFocus() {
    const current = shortFocusRef.current;
    if (!current || current.status !== "running" || shortFocusBusyRef.current) return;
    shortFocusBusyRef.current = true;
    setShortFocusBusy(true);
    try {
      const result = await pauseFocusAction(current.sessionId);
      if (result.error) {
        toast.push("error", result.error);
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
        source: "mood_recovery_quick_focus",
        sessionType: "quick_focus_2m",
        sessionId: current.sessionId,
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
      toast.push(
        "error",
        isVi ? "Không thể tạm dừng phiên. Vui lòng thử lại." : "Could not pause the session. Please try again.",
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
    try {
      const result = await resumeFocusAction(current.sessionId);
      if (result.error) {
        toast.push("error", result.error);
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
        source: "mood_recovery_quick_focus",
        sessionType: "quick_focus_2m",
        sessionId: current.sessionId,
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
      toast.push(
        "error",
        isVi ? "Không thể tiếp tục phiên. Vui lòng thử lại." : "Could not resume the session. Please try again.",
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
        toast.push("error", result.error);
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
      setShortFocusNowMs(Date.now());
      if (auto) playChestOpenSfx();
      trackFocusSessionEvent("focus_session_completed", {
        source: "mood_recovery_quick_focus",
        sessionType: "quick_focus_2m",
        sessionId: current.sessionId,
        activeSeconds,
      });
      toast.push(
        "success",
        auto
          ? isVi
            ? `🔥 Đã vượt qua 2 phút khởi động! Đã ghi ${activeSeconds}s vào thời gian tập trung hôm nay.`
            : `🔥 Passed the 2-minute barrier! Recorded ${activeSeconds}s toward today's focus time.`
          : isVi
            ? `⏱ Đã dừng phiên — ghi ${activeSeconds}s thực tế vào thời gian tập trung hôm nay.`
            : `⏱ Session stopped — recorded ${activeSeconds}s of active time toward today.`,
      );
    } catch {
      toast.push(
        "error",
        isVi
          ? "Không thể lưu phiên tập trung ngắn. Vui lòng thử lại."
          : "Could not save the short focus session. Please try again.",
      );
    } finally {
      completingShortFocusRef.current = false;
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
          ? "✨ Xong 1 bước nhỏ 2 phút! +5 🪙 lấy đà cực tốt!"
          : "✨ 2-min micro-step done! +5 🪙 momentum!",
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
        ? `🎁 Đã khoá phần thưởng tối nay: "${clean}"!`
        : `🎁 Locked tonight's reward: "${clean}"!`,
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
    shortFocusStatus: shortFocus?.status ?? null,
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
  };

  const activeRouletteBuff =
    ROULETTE_BUFFS.find((buff) => buff.id === state.rouletteBuff) ?? null;

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/75 p-3 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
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
          <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/35 bg-violet-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-violet-300">
            <Flame className="size-3" />
            Mood Recovery 2.0
          </span>
          <h2
            id="mood-recovery-title"
            className="mt-1.5 text-[19px] font-extrabold leading-tight text-ink"
          >
            {isVi ? "Đang mất mood?" : "Losing your mood?"}
          </h2>
          <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">
            {isVi
              ? "Để FocusGate chọn một cách giúp bạn quay lại nhịp làm việc."
              : "Let FocusGate choose a way to get you back into your work rhythm."}
          </p>
        </div>

        {tab !== "restart" ? (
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
              {isVi ? "← SPIN & RESTART" : "← SPIN & RESTART"}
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
            />

            <div className="mt-4 rounded-2xl border border-line bg-surface-2/50 p-3">
              <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted">
                {isVi ? "Hoặc tự chọn công cụ Bơm Mood:" : "Or pick a Mood Boost tool:"}
              </p>
              <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {MANUAL_TABS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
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
            </div>
          </>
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

            <div className="rounded-2xl border border-amber-400/40 bg-gradient-to-r from-amber-500/15 via-rose-500/10 to-surface-2 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[13px] font-bold text-ink">
                    {isVi
                      ? "Bước 3 · Buff Nước Rút (×1.5 Xu · +15% CRIT) + Mồi 2 Phút"
                      : "Step 3 · Clutch Buff (×1.5 Coins · +15% CRIT) + 2m Starter"}
                  </p>
                  <p className="mt-0.5 text-[11px] text-ink-soft">
                    {shortFocus
                      ? shortFocus.status === "paused"
                        ? isVi
                          ? "⏸ Phiên 2 phút đang tạm dừng — thời gian tạm dừng không được tính."
                          : "⏸ Your 2-minute session is paused — paused time is not counted."
                        : isVi
                          ? `⏱ Đang chạy phiên 2 phút: còn ${String(Math.floor(momentumSecLeft / 60)).padStart(2, "0")}:${String(momentumSecLeft % 60).padStart(2, "0")} — thời gian làm việc thực được tính vào hôm nay.`
                          : `⏱ Tracked 2-minute session running: ${String(Math.floor(momentumSecLeft / 60)).padStart(2, "0")}:${String(momentumSecLeft % 60).padStart(2, "0")} left — active time counts toward today.`
                      : isVi
                        ? "Bắt đầu phiên 2 phút để tính thời gian làm việc thực tế vào tổng hôm nay."
                        : "Start a tracked 2-minute session so actual work time counts toward today."}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {shortFocus ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          if (shortFocus.status === "running") void pauseShortFocus();
                          else void resumeShortFocus();
                        }}
                        disabled={shortFocusBusy}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-[12px] font-bold text-amber-100 hover:bg-amber-500/25 disabled:opacity-50"
                      >
                        {shortFocus.status === "running"
                          ? isVi ? "Tạm dừng" : "Pause"
                          : isVi ? "Tiếp tục" : "Resume"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void finishShortFocus(false)}
                        disabled={shortFocusBusy}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-[12px] font-extrabold text-slate-950 shadow-md transition-all hover:bg-amber-400 active:scale-95 disabled:opacity-50"
                      >
                        {shortFocus.status === "running" && momentumSecLeft > 0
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
            </div>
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
                  ? `🎰 ${spinPreviewTitle ?? "..."}`
                  : state.rouletteTaskTitle
                    ? `🎯 ${state.rouletteTaskTitle}`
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
                      ? "🎰 Quay chọn việc"
                      : "🎰 Spin Task"}
                </button>
                {state.rouletteTaskId ? (
                  <Link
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
                  ? "🎁 Khế Ước Phần Thưởng Tối Nay (Xong nốt là Chill ngay!)"
                  : "🎁 Guilt-Free Night Reward Lock-In"}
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
                  onClick={() => pickNightReward(`🎁 ${customReward.trim()}`)}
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
          <p className="mt-3 text-center text-[10.5px] text-muted">
            {isVi
              ? "🌙 Đang là buổi tối — Bơm Mood giúp bạn chốt gọn phần việc còn lại."
              : "🌙 Evening mode — use Mood Boost to close out the day cleanly."}
          </p>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
