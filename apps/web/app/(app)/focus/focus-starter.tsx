"use client";
import {alarmClient} from "@/lib/client/focus-chime";
import { broadcastFocusGateSync } from "@/lib/client/focus-session-sync";

import { AlertTriangle, Loader2, Maximize2, Play, Sparkles, Timer } from "lucide-react";
import { useEffect, useMemo, useState, useTransition, type Ref } from "react";
import { getActiveFocusSessionStatusAction, startFocusAction, startShortFocusAction } from "@/lib/actions/focus";
import { getTodayEnergyAction } from "@/lib/actions/energy";
import type { FocusCandidate } from "@/lib/data/focus";
import type { FocusSession } from "@/lib/data/types";
import { formatMinutes } from "@/lib/data/format";
import { recommendFocusPlan } from "@/lib/domain/adaptive-focus/recommendation-engine";
import { openMoodRecovery, browserLocalDateKey } from "@/lib/domain/mood-recovery-events";
import { isCountedFocusRecord, isFocusCreditEligible, isFocusSessionGoalSuccessful, filterFocusHistoryByDays } from "@/lib/domain/focus-tracking";
import { readRecoveryDismissalCount, recordRecoveryDismissal, resetRecoveryDismissalCount } from "@/lib/domain/recovery-dismissal";
import { translateReasonCode } from "@/lib/domain/adaptive-focus/reason-codes";
import { recommendRecoveryStrategy, translateRecoveryReason } from "@/lib/domain/adaptive-focus/recovery";
import type { ActiveSessionState, FocusHistorySession } from "@/lib/domain/adaptive-focus/types";
import type { FocusMode } from "@/lib/data/types";
import { evaluateFocusStarterOptions } from "@/lib/domain/focus-timer-state";
import { MOMENTUM_LADDER_MINUTES, sessionTypeForShortMinutes, type MomentumLadderMinutes } from "@/lib/domain/momentum-system";
import { trackFocusSessionEvent } from "@/lib/domain/focus-session-analytics";
import { trackMoodRecoveryEvent } from "@/lib/domain/mood-recovery-analytics";
import { validatePlannedDurationAgainstMinValid } from "@/lib/validation";
import { useLocale } from "@/components/i18n/language-provider";
import { MobileDisclosure } from "@/components/ui/mobile-disclosure";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { clearStudioLaunch, requestStudioLaunch } from "./studio-launch";
import { StudioRecovery } from "./studio-recovery";
import studioStyles from "./focus-ready-studio.module.css";

export function FocusStarter({
  candidates,
  minValidMinutes,
  initialTaskId = null,
  initialMinutes = null,
  fromMoodRecovery = false,
  todaySessions = [],
  adaptiveHistory = [],
  timezone = "UTC",
  userId = null,
  openRecovery = false,
  studio = false,
  onOpenStudio,
  studioTriggerRef,
}: {
  candidates: FocusCandidate[];
  minValidMinutes: number;
  initialTaskId?: string | null;
  initialMinutes?: number | null;
  fromMoodRecovery?: boolean;
  todaySessions?: FocusSession[];
  adaptiveHistory?: FocusHistorySession[];
  timezone?: string;
  userId?: string | null;
  openRecovery?: boolean;
  studio?: boolean;
  onOpenStudio?: () => void;
  studioTriggerRef?: Ref<HTMLButtonElement>;
}) {
  const isVi = useLocale() === "vi";
  const [mood, setMood] = useState(openRecovery);
  const [returned, setReturned] = useState(false);
  const starterConfig = useMemo(
    () => evaluateFocusStarterOptions(minValidMinutes),
    [minValidMinutes],
  );

  const [taskId, setTaskId] = useState(() => {
    if (initialTaskId === "free") return "";
    if (initialTaskId && candidates.some((candidate) => candidate.id === initialTaskId)) {
      return initialTaskId;
    }
    const planned = candidates.find((candidate) => candidate.inTodayPlan);
    return planned?.id ?? candidates[0]?.id ?? "";
  });

  const minimum = taskId ? Math.max(1, starterConfig.minValidMinutes) : starterConfig.minAllowedCustomMinutes;
  const [rung, setRung] = useState<MomentumLadderMinutes | null>(null);
  const [standardMode, setStandardMode] = useState<FocusMode>(() => {
    if (initialMinutes && initialMinutes > 0) {
      const matchingPreset = starterConfig.presets.find(
        (preset) => preset.minutes === initialMinutes && !preset.disabled,
      );
      if (matchingPreset) return matchingPreset.mode;
      if (
        initialMinutes >= minimum &&
        initialMinutes <= 180
      ) {
        return "custom";
      }
    }
    const firstValidPreset = starterConfig.presets.find((preset) => !preset.disabled);
    return firstValidPreset ? firstValidPreset.mode : "custom";
  });

  const momentum = studio && rung !== null;
  const mode = momentum ? "momentum" : standardMode;
  function setMode(value: FocusMode) {
    setRung(null);
    setStandardMode(value);
  }

  const [customMinutes, setCustomMinutes] = useState(() => {
    if (
      initialMinutes &&
      initialMinutes >= minimum &&
      initialMinutes <= 180
    ) {
      return initialMinutes;
    }
    return Math.max(30, minimum);
  });
  const [validationError, setValidationError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const toast = useToast();
  const [energy, setEnergy] = useState<"high" | "medium" | "low" | "unknown">("unknown");
  const [dismissed, setDismissed] = useState(false);
  const [recoveryDismissed, setRecoveryDismissed] = useState(false);
  const [recoveryDismissCount, setRecoveryDismissCount] = useState(0);
  const [activeSessionState, setActiveSessionState] = useState<ActiveSessionState>("unknown");
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    setRecoveryDismissCount(readRecoveryDismissalCount(userId));
    setRecoveryDismissed(false);
    setDismissed(false);
  }, [userId]);

  useEffect(() => {
    void getActiveFocusSessionStatusAction()
      .then((res) => setActiveSessionState(res.status))
      .catch(() => setActiveSessionState("unknown"))
      .finally(() => setCheckingSession(false));
  }, []);

  useEffect(() => {
    void getTodayEnergyAction().then((res) => {
      if (res.energyLevel) setEnergy(res.energyLevel);
    }).catch(() => {
      // fall back to local cache
      const now = new Date();
      const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      try {
        const saved = window.localStorage.getItem(`focusgate:energy:${todayKey}`);
        if (saved === "high" || saved === "medium" || saved === "low") setEnergy(saved);
      } catch {
        // ignore
      }
    });
  }, []);

  const historyForRecommendation = useMemo(
    () => adaptiveHistory,
    [adaptiveHistory],
  );

  const recommendation = useMemo(
    () =>
      recommendFocusPlan({
        energy,
        history: historyForRecommendation,
        tasks: candidates,
        activeSession: activeSessionState,
        minValidMinutes,
        timezone,
      }),
    [activeSessionState, energy, historyForRecommendation, candidates, minValidMinutes, timezone],
  );

  const recovery = useMemo(() => {
    const recent = filterFocusHistoryByDays(adaptiveHistory, 7, Date.now());
    const earlyStops = recent.filter((s) => s.status === "cancelled" || (s.status === "completed" && !isFocusSessionGoalSuccessful(s as never))).length;
    const pausedSessions = recent.filter((s) => (s.pausedSeconds ?? 0) > 0).length;
    const validCompleted = recent.filter((s) => s.status === "completed" && isFocusCreditEligible(s as never));
    const lastValid = validCompleted.sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
    const hoursSince = lastValid
      ? (Date.now() - new Date(lastValid.startedAt).getTime()) / (60 * 60 * 1000)
      : null;
    const hasSmallTask = candidates.some((c) => c.requiredFocusMinutes === 0 || c.requiredFocusMinutes <= 20);
    const recentMicroSuccess = recent.some((s) => s.sessionType === "micro_focus_1m" && isFocusSessionGoalSuccessful(s as never));
    return recommendRecoveryStrategy({
      energy,
      activeSession: activeSessionState,
      recentEarlyStops: earlyStops,
      recentPausedSessions: pausedSessions,
      hoursSinceLastValidSession: hoursSince,
      hasSmallTask,
      recentMicroFocusSuccess: recentMicroSuccess,
      dismissedRecommendations: recoveryDismissCount,
    });
  }, [activeSessionState, adaptiveHistory, candidates, energy, recoveryDismissCount]);

  const [recoveryActionPending, setRecoveryActionPending] = useState(false);

  async function runRecoveryAction() {
    if (recoveryActionPending || activeSessionState !== "none") return;
    setRecoveryActionPending(true);
    try {
      if (recovery.mechanism === "random_restart") {
        openMoodRecovery({
          todayIso: browserLocalDateKey(),
          tasks: candidates.map((candidate) => ({
            id: candidate.id,
            title: candidate.title,
            status: candidate.status === "done" ? "completed" : candidate.status,
            inTodayPlan: candidate.inTodayPlan,
          })),
          contextTaskId: taskId || null,
          source: "focus_mode",
          autoSpin: true,
        });
        resetRecoveryDismissalCount(userId);
        setRecoveryDismissCount(0);
        toast.push(
          "success",
          isVi ? "Đang mở Random Restart." : "Opening Random Restart.",
        );
        return;
      }

      let result;
      if (recovery.mechanism === "micro_focus") {
        result = await startShortFocusAction({ clientId: alarmClient(), taskId: null, minutes: 1, sessionType: "micro_focus_1m" });
      } else if (recovery.mechanism === "quick_focus") {
        result = await startShortFocusAction({ clientId: alarmClient(), taskId: null, minutes: 2, sessionType: "quick_focus_2m" });
      } else if (recovery.mechanism === "momentum") {
        result = await startShortFocusAction({ clientId: alarmClient(), taskId: null, minutes: 5, sessionType: "momentum_focus_5m" });
      } else {
        result = await startShortFocusAction({ clientId: alarmClient(), taskId: null, minutes: 2, sessionType: "quick_focus_2m" });
      }
      if (result.error) {
        toast.push("error", result.error);
      } else if (result.success) {
        // The idle polling interval exceeds the first recovery stage.
        broadcastFocusGateSync();
        toast.push("success", result.success);
        setActiveSessionState("running");
        resetRecoveryDismissalCount(userId);
        setRecoveryDismissCount(0);
      }
    } finally {
      setRecoveryActionPending(false);
    }
  }

  function applyRecommendation() {
    if (recommendation.taskId) setTaskId(recommendation.taskId);
    const minutes = recommendation.durationMinutes;
    if (minutes === 25) setMode("pomodoro_25_5");
    else if (minutes === 50) setMode("pomodoro_50_10");
    else {
      setMode("custom");
      setCustomMinutes(minutes);
    }
  }

  // If `minValidMinutes` changes and the currently selected preset becomes disabled,
  // switch the selection to the next available valid preset or `custom` explicitly
  // without silently mutating `customMinutes` behind the user's back.
  useEffect(() => {
    if (mode !== "custom") {
      const activePreset = starterConfig.presets.find((preset) => preset.mode === mode);
      if (activePreset?.disabled) {
        const fallbackPreset = starterConfig.presets.find((preset) => !preset.disabled);
        setMode(fallbackPreset ? fallbackPreset.mode : "custom");
      }
    }
  }, [mode, starterConfig]);

  const selectedTask = useMemo(
    () => candidates.find((candidate) => candidate.id === taskId),
    [candidates, taskId],
  );

  const selectedPlannedMinutes = useMemo(() => {
    if (momentum) return rung;
    if (mode === "open_ended") return 600;
    if (mode === "custom") return customMinutes;
    return starterConfig.presets.find((preset) => preset.mode === mode)?.minutes ?? 25;
  }, [customMinutes, mode, starterConfig.presets, momentum, rung]);

  const durationCheck = useMemo(() => {
    // Short sessions have their own validation, including one minute of free focus.
    if (momentum) return { valid: true as const };
    if (mode === "open_ended") {
      return validatePlannedDurationAgainstMinValid({
        plannedMinutes: 600,
        minValidFocusMinutes: starterConfig.minValidMinutes,
      });
    }
    if (!Number.isFinite(selectedPlannedMinutes) || selectedPlannedMinutes < minimum) {
      return {
        valid: false as const,
        minPlannedMinutes: minimum,
        error: `Enter a duration between ${minimum} and 180 minutes.`,
      };
    }
    if (selectedPlannedMinutes > 180) {
      return {
        valid: false as const,
        minPlannedMinutes: minimum,
        error: "Keep custom sessions at or under 180 minutes.",
      };
    }
    return validatePlannedDurationAgainstMinValid({
      plannedMinutes: selectedPlannedMinutes,
      minValidFocusMinutes: starterConfig.minValidMinutes,
    });
  }, [
    selectedPlannedMinutes,
    momentum,
    mode,
    minimum,
    starterConfig.minValidMinutes,
  ]);

  function start() {
    if (activeSessionState === "running" || activeSessionState === "paused") {
      const message = isVi ? "Đang có phiên tập trung. Hoàn thành trước khi bắt đầu phiên mới." : "A focus session is already active. Finish it first.";
      setValidationError(message);
      toast.push("error", message);
      return;
    }
    if (!durationCheck.valid) {
      setValidationError(durationCheck.error);
      toast.push("error", durationCheck.error);
      return;
    }
    setValidationError(null);

    startTransition(async () => {
      if (studio) requestStudioLaunch();
      let result;
      try {
        if (activeSessionState === "unknown") {
          const { status } = await getActiveFocusSessionStatusAction();
          setActiveSessionState(status);
          if (status !== "none") {
            if (studio) clearStudioLaunch();
            setValidationError(isVi ? "Chưa thể mở phiên mới. Hãy kiểm tra kết nối và phiên đang chạy." : "Check your connection and any active session, then retry.");
            return;
          }
        }
        const input = { clientId: alarmClient(), taskId: taskId || null, minutes: selectedPlannedMinutes };
        result = momentum
          ? await startShortFocusAction({ ...input, sessionType: sessionTypeForShortMinutes(rung)! })
          : await startFocusAction({ ...input, mode: standardMode });
      } catch {
        if (studio) clearStudioLaunch();
        const message = isVi ? "Không thể bắt đầu phiên. Vui lòng thử lại." : "Could not start the session. Please try again.";
        setValidationError(message);
        toast.push("error", message);
        return;
      }
      if (result.error) {
        if (studio) clearStudioLaunch();
        setValidationError(result.error);
        toast.push("error", result.error);
      } else if (result.success) {
        broadcastFocusGateSync();
        toast.push("success", result.success);
        trackFocusSessionEvent("focus_session_started", {
          source: "focus_mode",
          sessionType: result.sessionType ?? "standard_focus",
          sessionId: result.sessionId,
          activeSeconds: 0,
        });
        if (momentum || fromMoodRecovery || returned) {
          trackMoodRecoveryEvent("mood_recovery_focus_started", {
            source: "return_to_task",
          });
        }
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {!studio && <div className="order-2 space-y-3 lg:order-none">
      {(!recoveryDismissed && recovery.mechanism !== "none") || (!dismissed && recommendation.durationMinutes > 0) ? (
        <MobileDisclosure title={isVi ? "Gợi ý phiên tập trung" : "Focus suggestions"}>
      {!recoveryDismissed && recovery.mechanism !== "none" ? (
        <div className="surface-card mb-4 border border-accent/20">
          <div className="px-5 py-4 sm:px-7">
            <p className="label-xs text-muted">{isVi ? "Gợi ý phục hồi" : "Recovery suggestion"}</p>
            <p className="mt-1 text-[13px] font-semibold text-ink">
              {isVi
                ? recovery.mechanism === "micro_focus"
                  ? "Thử Micro Focus 1 phút để bắt đầu nhẹ nhàng."
                  : recovery.mechanism === "quick_focus"
                    ? "Thử Quick Focus 2 phút để kích hoạt."
                    : recovery.mechanism === "momentum"
                      ? "Tăng dần với Momentum Ladder."
                      : "Một cú reset nhẹ có thể giúp ích."
                : recovery.summary}
            </p>
            <p className="mt-1 text-[11px] text-muted">
              {recovery.reasonCodes
                .map((code) => translateRecoveryReason(code, isVi ? "vi" : "en"))
                .join(" · ")} · {isVi ? "Độ tin cậy:" : "Confidence:"} {recovery.confidence}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 px-5 py-4 sm:px-7">
            <Button
              onClick={() => void runRecoveryAction()}
              disabled={recoveryActionPending || activeSessionState !== "none"}
              variant="accent"
              size="sm"
            >
              {recoveryActionPending
                ? isVi ? "Đang bắt đầu..." : "Starting..."
                : recovery.mechanism === "micro_focus"
                  ? isVi ? "Bắt đầu Micro Focus" : "Start Micro Focus"
                  : recovery.mechanism === "quick_focus"
                    ? isVi ? "Bắt đầu Quick Focus" : "Start Quick Focus"
                                          : recovery.mechanism === "momentum"
                      ? isVi ? "Bắt đầu Momentum 5 phút" : "Start 5-minute Momentum"
                      : isVi ? "Thử Random Restart" : "Try Random Restart"}
            </Button>
            <Button
              onClick={() => {
                const nextCount = recordRecoveryDismissal(userId);
                setRecoveryDismissCount(nextCount);
                setRecoveryDismissed(true);
                trackMoodRecoveryEvent("mood_recovery_dismissed", { source: "focus_mode" });
              }}
              variant="ghost"
              size="sm"
            >
              {isVi ? "Bỏ qua" : "Dismiss"}
            </Button>
          </div>
        </div>
      ) : null}
      {!dismissed && recommendation.durationMinutes > 0 ? (
        <div className="surface-card mb-4">
          <div className="border-b border-line px-5 py-4 sm:px-7">
            <p className="label-xs text-muted">{isVi ? "Gợi ý thích ứng" : "Adaptive suggestion"}</p>
            <p className="mt-1 text-[13px] font-semibold text-ink">
              {recommendation.taskId
                ? candidates.find((c) => c.id === recommendation.taskId)?.title ??
                  (isVi ? "Tập trung tự do" : "Free focus")
                : isVi
                  ? "Tập trung tự do"
                  : "Free focus"}
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-ink-soft">
              {isVi
                ? `Năng lượng: ${energy}. Gợi ý ${recommendation.durationMinutes} phút.`
                : `Energy: ${energy}. Suggested ${recommendation.durationMinutes} minutes.`}
            </p>
            <p className="mt-1 text-[11px] text-muted">
              {recommendation.reasonCodes
                .map((code) => translateReasonCode(code, isVi ? "vi" : "en"))
                .join(" · ")}
            </p>
            <p className="mt-1 text-[11px] text-muted">
              {isVi ? "Độ tin cậy:" : "Confidence:"} {recommendation.confidence} ·{" "}
              {recommendation.usesPersonalHistory
                ? isVi
                  ? "Cá nhân hoá từ lịch sử"
                  : "Personalized from history"
                : isVi
                  ? "Dùng quy tắc mặc định"
                  : "Using default rules"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 px-5 py-4 sm:px-7">
            <Button onClick={applyRecommendation} variant="outline" size="sm">
              {isVi ? "Áp dụng gợi ý" : "Apply suggestion"}
            </Button>
            <Button onClick={() => setDismissed(true)} variant="ghost" size="sm">
              {isVi ? "Bỏ qua" : "Dismiss"}
            </Button>
          </div>
        </div>
      ) : null}
        </MobileDisclosure>
      ) : null}
      </div>}
      <div className="surface-card order-1 lg:order-none">
      {studio ? (
        <div className={studioStyles.switcher} role="group" aria-label={isVi ? "Chế độ Studio" : "Studio mode"}>
          <button type="button" disabled={pending} aria-pressed={!mood} onClick={() => setMood(false)}>
            <Timer size={18}/>{isVi ? "Tập trung" : "Focus"}
          </button>
          <button type="button" disabled={pending} aria-pressed={mood} onClick={() => setMood(true)}>
            <Sparkles size={18}/>{isVi ? "Công cụ Hồi Mood" : "Recovery tools"}
          </button>
        </div>
      ) : <div className="border-b border-line px-5 py-5 sm:px-7">
        <p className="label-xs text-muted">{isVi ? "Phiên mới" : "New session"}</p>
        <h2 className="mt-2 font-display text-[28px] leading-none tracking-[-0.01em]">
          {isVi ? "Bắt đầu phiên tập trung." : "Start a focus block."}
        </h2>
        <p className="mt-2 text-[12px] leading-relaxed text-muted max-lg:hidden">
          {isVi
            ? `Chọn một nhiệm vụ và giữ đúng cam kết. Thời gian hợp lệ được tính theo đồng hồ máy chủ và áp dụng ngưỡng tối thiểu ${formatMinutes(starterConfig.minValidMinutes)} khi bắt đầu.`
            : `Pick one task. Keep the block honest. Valid focus is computed from the server clock and locks your current ${formatMinutes(starterConfig.minValidMinutes)} minimum threshold when started.`}
        </p>
      </div>}

      <div className="space-y-4 px-4 py-4 sm:space-y-6 sm:px-7 sm:py-6">
        <div>
          <label htmlFor="focus-task" className="mb-1.5 block text-[12px] font-medium text-ink-soft">
            {isVi ? "Bạn đang tập trung vào việc gì?" : "What are you focusing on?"}
          </label>
          <Select
            id="focus-task"
            value={taskId}
            onChange={(event) => setTaskId(event.target.value)}
          >
            <option value="">{isVi ? "Tập trung tự do — không gắn nhiệm vụ" : "Free focus — no task"}</option>
            {candidates.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {candidate.inTodayPlan ? (isVi ? "Hôm nay · " : "Today · ") : ""}
                {candidate.title}
              </option>
            ))}
          </Select>
          {selectedTask ? (
            <p className="mt-2 break-words text-[15px] font-medium text-ink lg:hidden [overflow-wrap:anywhere]">
              {selectedTask.title}
            </p>
          ) : null}
          {selectedTask ? (
            <p className="mt-1.5 text-[11px] text-muted">
              {selectedTask.requiredFocusMinutes > 0
                ? isVi
                  ? `Cần ${selectedTask.requiredFocusMinutes} phút hợp lệ cho nhiệm vụ này`
                  : `${selectedTask.requiredFocusMinutes} verified minutes needed for this task`
                : isVi
                  ? "Nhiệm vụ này không yêu cầu phút tập trung"
                  : "No focus requirement for this task"}
              {selectedTask.inTodayPlan
                ? isVi ? " · thuộc kế hoạch hôm nay" : " · part of today's plan"
                : isVi ? " · chưa có trong kế hoạch hôm nay" : " · not in today's plan"}
            </p>
          ) : (
            <p className="mt-1.5 text-[11px] text-muted">
              {isVi
                ? "Tập trung tự do vẫn cộng vào tổng thời gian hôm nay, nhưng không tính vào nhiệm vụ cụ thể."
                : "Free focus still counts toward your daily focus total, but not toward a plan task."}
            </p>
          )}
        </div>

        {studio && mood ? (
          <StudioRecovery vi={isVi} candidates={candidates} taskId={taskId} timezone={timezone}
            prepare={(id, minutes) => {
              if (id && candidates.some((item) => item.id === id)) setTaskId(id);
              if (minutes) {
                setMode("custom");
                setCustomMinutes(Math.max(minutes, minimum));
              }
              setValidationError(null);
              setReturned(true);
              setMood(false);
            }} />
        ) : <>
        <div>
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-[12px] font-medium text-ink-soft">
              {isVi ? "Thời lượng phiên" : "Session length"}
            </p>
            <p className="text-[11px] text-muted tabular-nums">
              {momentum ? (isVi ? "Chặng " : "Stage ") + (MOMENTUM_LADDER_MINUTES.indexOf(rung) + 1) + " / " + MOMENTUM_LADDER_MINUTES.length : isVi
                ? `Hợp lệ tối thiểu: ${formatMinutes(starterConfig.minValidMinutes)} (cần đặt ≥ ${formatMinutes(minimum)})`
                : `Minimum valid session: ${formatMinutes(starterConfig.minValidMinutes)} (requires ≥ ${formatMinutes(minimum)} planned)`}
            </p>
          </div>

          {!momentum && !starterConfig.anyPresetAvailable ? (
            <div
              role="note"
              className="mb-3 flex items-start gap-2.5 rounded-xl border border-warning/35 bg-warning-soft/80 px-3.5 py-2.5 text-[11.5px] text-ink"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
              <div>
                <p className="font-semibold">
                  Standard presets are shorter than your {formatMinutes(starterConfig.minValidMinutes)}{" "}
                  minimum valid threshold
                </p>
                <p className="mt-0.5 text-ink-soft">
                  Because focus credit is capped at 2× the planned duration, select a Custom
                  session of at least{" "}
                  <span className="font-semibold text-ink">
                    {formatMinutes(minimum)}
                  </span>{" "}
                   below.
                </p>
              </div>
            </div>
          ) : null}

          <div className={studioStyles.optionsContainer}>
          <div className={studioStyles.optionsGrid} data-studio={studio} role="group" aria-label={isVi ? "Tùy chọn phiên" : "Session options"}>
            {starterConfig.presets.map((preset) => (
              <button
                key={preset.mode}
                type="button"
                disabled={preset.disabled}
                aria-disabled={preset.disabled}
                aria-pressed={mode === preset.mode}
                onClick={() => {
                  if (preset.disabled) return;
                  setMode(preset.mode);
                  setValidationError(null);
                }}
                className={cn(
                  "rounded-xl border px-3.5 py-3 text-left transition-colors",
                  preset.disabled
                    ? "cursor-not-allowed border-line/70 bg-surface-2/25 opacity-60"
                    : mode === preset.mode
                      ? "border-accent/40 bg-accent-soft/70"
                      : "border-line bg-surface-2/40 hover:border-line hover:bg-surface-2",
                )}
              >
                <span
                  className={cn(
                    "text-[12.5px] font-medium",
                    !preset.disabled && mode === preset.mode && "text-accent",
                  )}
                >
                  {isVi && preset.mode === "pomodoro_25_5"
                    ? "Khối nhanh"
                    : isVi && preset.mode === "pomodoro_50_10"
                      ? "Tập trung sâu"
                      : preset.label}
                </span>
                <span className="mt-0.5 block text-[11px] text-muted">
                  {isVi && preset.mode === "pomodoro_25_5"
                    ? "25p tập trung · 5p nghỉ"
                    : isVi && preset.mode === "pomodoro_50_10"
                      ? "50p tập trung · 10p nghỉ"
                      : preset.hint}
                </span>
                {preset.disabledReason ? (
                  <span className="mt-1.5 block text-[11px] leading-snug text-warning">
                    {preset.disabledReason}
                  </span>
                ) : null}
              </button>
            ))}

            <div className={studio ? "contents" : "flex min-w-0 flex-col gap-2"}>
            <button
              type="button"
              aria-pressed={mode === "open_ended"}
              onClick={() => {
                setMode("open_ended");
                setValidationError(null);
              }}
              className={cn(
                "rounded-xl border px-3.5 py-3 text-left transition-colors",
                mode === "open_ended"
                  ? "border-accent/40 bg-accent-soft/70"
                  : "border-line bg-surface-2/40 hover:bg-surface-2",
              )}
            >
              <span
                className={cn("text-[12.5px] font-medium", mode === "open_ended" && "text-accent")}
              >
                {isVi ? "Bấm giờ tự do" : "Stopwatch"}
              </span>
              <span className="mt-0.5 block text-[11px] text-muted">
                {isVi ? "Đếm tăng dần · không giới hạn" : "Count up · no time limit"}
              </span>
            </button>

            <button
              type="button"
              aria-pressed={mode === "custom"}
              onClick={() => {
                setMode("custom");
                setValidationError(null);
              }}
              className={cn(
                "rounded-xl border px-3.5 py-3 text-left transition-colors",
                mode === "custom"
                  ? "border-accent/40 bg-accent-soft/70"
                  : "border-line bg-surface-2/40 hover:bg-surface-2",
              )}
            >
              <span className={cn("text-[12.5px] font-medium", mode === "custom" && "text-accent")}>
                {isVi ? "Tùy chỉnh" : "Custom"}
              </span>
              <span className="mt-0.5 block text-[11px] text-muted">
                {mode === "custom"
                  ? isVi
                    ? `${customMinutes} phút (tối đa ${customMinutes * 2}m)`
                    : `${customMinutes} min (max ${customMinutes * 2}m credit)`
                  : isVi
                    ? `Tối thiểu ${minimum} phút`
                    : `Min ${minimum} min`}
              </span>
            </button>
            </div>
            {!studio && onOpenStudio && <button ref={studioTriggerRef} type="button"
              aria-haspopup="dialog" onClick={onOpenStudio}
              className="flex min-h-16 flex-col justify-center rounded-xl border border-accent/35 bg-accent-soft/40 px-3.5 py-3 text-left transition-colors hover:border-accent hover:bg-accent-soft/70">
              <span className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-accent">
                <Maximize2 className="size-4 shrink-0" aria-hidden />{isVi ? "Buồng lái Studio" : "Focus Studio"}
              </span>
              <span className="mt-0.5 text-[11px] text-muted">{isVi ? "Mở không gian tập trung" : "Open focus workspace"}</span>
            </button>}
          </div>
          </div>

          {studio && (
            <div className={studioStyles.ladder} data-selected={momentum}>
              <button type="button" disabled={pending} aria-pressed={momentum} className={studioStyles.ladderTitle}
                onClick={() => { setRung(rung ?? 1); setValidationError(null); }}>
                <Sparkles size={20} aria-hidden />
                <span>Mood Recovery<small>{isVi ? "Chọn chặng khởi đầu" : "Choose a starting stage"}</small></span>
              </button>
              <div role="group" aria-label={isVi ? "Lộ trình Hồi Mood" : "Mood Recovery stages"}>
                {MOMENTUM_LADDER_MINUTES.map(minutes => (
                  <button type="button" key={minutes} disabled={pending} aria-pressed={rung === minutes}
                    aria-label={minutes + (isVi ? " phút" : " minutes")}
                    onClick={() => { setRung(minutes); setValidationError(null); }}>
                    {minutes}{isVi ? "p" : "m"}
                  </button>
                ))}
              </div>
            </div>
          )}

          {mode === "custom" ? (
            <div className="mt-3 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={minimum}
                  max={180}
                  step={5}
                  value={customMinutes}
                  onChange={(event) => {
                    setCustomMinutes(Number(event.target.value));
                    setValidationError(null);
                  }}
                  aria-label="Custom session minutes"
                  aria-invalid={!durationCheck.valid}
                  className={cn(
                    "h-9 w-24 rounded-lg border bg-surface px-3 text-[12px] tabular-nums focus:outline-none focus:ring-4",
                    !durationCheck.valid
                      ? "border-danger focus:border-danger focus:ring-danger/10"
                      : "border-line focus:border-accent focus:ring-accent/10",
                  )}
                />
                <span className="text-[11px] text-muted tabular-nums">
                  {isVi
                    ? `phút (${minimum}–180 · tối đa ${Math.max(0, customMinutes * 2)}m được tính)`
                    : `minutes (${minimum}–180 · max ${Math.max(0, customMinutes * 2)}m credit)`}
                </span>
              </div>
              {!durationCheck.valid ? (
                <p role="alert" className="text-[11px] font-medium text-danger">
                  {durationCheck.error}
                </p>
              ) : null}
            </div>
          ) : null}

          {validationError && durationCheck.valid ? (
            <p role="alert" className="mt-2 text-[11px] font-medium text-danger">
              {validationError}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
          <Button
            onClick={start}
            disabled={pending || checkingSession || !durationCheck.valid}
            variant="accent"
            size="lg"
          >
            {pending || checkingSession ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
            {momentum ? (isVi ? "Bắt đầu " + rung + " phút" : "Start " + rung + " min") : mode === "open_ended"
              ? isVi ? "Bắt đầu bấm giờ" : "Start stopwatch"
              : isVi ? "Bắt đầu tập trung" : "Start focus"}
          </Button>
          <p className="text-[11px] leading-relaxed text-muted">
            {momentum
              ? isVi ? "Tính vào thời gian tập trung hôm nay. Kết thúc mỗi chặng, bạn chọn tiếp tục hoặc nghỉ." : "Counts toward today’s focus time. Choose to continue or rest after each stage."
              : mode === "open_ended"
              ? isVi
                ? `Đếm từ 00:00 và ghi nhận thời gian thực tế (tối đa 10h; cần tối thiểu ${formatMinutes(starterConfig.minValidMinutes)} để được tính).`
                : `Counts up from 00:00 and records your exact task time (up to 10h; minimum ${formatMinutes(starterConfig.minValidMinutes)} to earn credit).`
              : isVi
                ? `Phiên ngắn hơn ${formatMinutes(starterConfig.minValidMinutes)} được lưu lịch sử với 0m tính điểm. Tối đa mỗi phiên là ${formatMinutes(selectedPlannedMinutes * 2)} (2× dự kiến).`
                : `Sessions shorter than ${formatMinutes(starterConfig.minValidMinutes)} are saved to history with 0m credit. Maximum credit per session is ${formatMinutes(selectedPlannedMinutes * 2)} (2× planned).`}
          </p>
        </div>
        </>}
      </div>
    </div>
    </div>
  );
}
