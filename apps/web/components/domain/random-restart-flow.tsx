"use client";

import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Loader2,
  Play,
  RotateCcw,
  SkipForward,
  Sparkles,
  Wind,
  X,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  EVENING_VIBE_PRESETS,
  type EveningVibePreset,
} from "@/lib/domain/evening-clutch-engine";
import {
  CATEGORY_LABELS,
  RANDOM_RESTART_CHALLENGES,
  type MoodRecoveryLinkedFeature,
  type RandomRestartChallenge,
} from "@/lib/domain/random-restart-challenges";
import {
  completeRandomRestartChallenge,
  createEmptyRandomRestartSession,
  findRandomRestartChallenge,
  markRandomRestartReady,
  pickPreferredContinuationTask,
  returnRandomRestartToIdle,
  rollNextRandomRestartChallenge,
  type RandomRestartSession,
  type RestartContinuationTask,
} from "@/lib/domain/random-restart-engine";
import { randomRestartXpPreviewGateway } from "@/lib/domain/random-restart-reward";
import {
  clearRandomRestartSession,
  readRandomRestartSession,
  writeRandomRestartSession,
} from "@/lib/domain/random-restart-storage";
import { trackMoodRecoveryEvent } from "@/lib/domain/mood-recovery-analytics";
import type { MoodRecoverySource } from "@/lib/domain/mood-recovery-events";
import { claimMoodRecoveryXpAction } from "@/lib/actions/rank";
import { cn } from "@/lib/utils";

export type MoodRecoveryManualTab =
  | "micro"
  | "ignite"
  | "roulette"
  | "slicer"
  | "reward";

export interface MoodRecoveryFeatureAdapter {
  breathActive: boolean;
  breathSecLeft: number;
  startPowerBreath: () => void;
  stopPowerBreath: () => void;
  momentumSecLeft: number;
  startTwoMinuteTimer: () => void;
  shortFocusStatus?: "running" | "paused" | null;
  pauseTwoMinuteTimer?: () => void;
  resumeTwoMinuteTimer?: () => void;
  finishTwoMinuteTimer?: () => void;
  clutchBuffActive: boolean;
  activateClutchBuff: () => void;
  activateVibe: (preset: EveningVibePreset) => void;
  goToTab: (tab: MoodRecoveryManualTab) => void;
  /** Opens the 1-Minute / Momentum setup with the task kept; nothing starts yet. */
  launchMicroFocus: (minutes: 1 | 5, taskId: string | null) => void;
}

interface RandomRestartFlowProps {
  isVi: boolean;
  todayIso: string;
  source: MoodRecoverySource;
  tasks: RestartContinuationTask[];
  contextTaskId: string | null;
  autoSpin: boolean;
  adapter: MoodRecoveryFeatureAdapter;
  onExit: () => void;
  onAfterReturn: () => void;
  paused?: boolean;
  prepare?: (task: string | null, minutes?: number) => void;
}

const CATEGORY_STYLES: Record<
  RandomRestartChallenge["category"],
  { chip: string; ring: string; dot: string }
> = {
  environment: {
    chip: "border-cyan-400/35 bg-cyan-500/15 text-cyan-200",
    ring: "from-cyan-500/20 via-[#12101f] to-[#0d0b16]",
    dot: "bg-cyan-300",
  },
  energy: {
    chip: "border-amber-400/35 bg-amber-500/15 text-amber-200",
    ring: "from-amber-500/20 via-[#12101f] to-[#0d0b16]",
    dot: "bg-amber-300",
  },
  brain: {
    chip: "border-violet-400/35 bg-violet-500/15 text-violet-200",
    ring: "from-violet-500/20 via-[#12101f] to-[#0d0b16]",
    dot: "bg-violet-300",
  },
  action: {
    chip: "border-emerald-400/35 bg-emerald-500/15 text-emerald-200",
    ring: "from-emerald-500/20 via-[#12101f] to-[#0d0b16]",
    dot: "bg-emerald-300",
  },
  mind: {
    chip: "border-fuchsia-400/35 bg-fuchsia-500/15 text-fuchsia-200",
    ring: "from-fuchsia-500/20 via-[#12101f] to-[#0d0b16]",
    dot: "bg-fuchsia-300",
  },
};

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.ceil(totalSeconds));
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

function durationLabel(seconds: number, isVi: boolean): string {
  const mins = Math.round(seconds / 60);
  return isVi ? `${mins} phút` : `${mins} min`;
}

function linkedFeatureLabel(
  feature: MoodRecoveryLinkedFeature,
  isVi: boolean,
): string {
  switch (feature) {
    case "breath":
      return isVi ? "Bài tập thở 15 giây" : "15-second Power Breath";
    case "vibe":
      return isVi ? "Vibe phòng 3D + nhạc nền" : "3D room vibe + soundtrack";
    case "two_minute":
      return isVi ? "Đồng hồ mồi 2 phút" : "2-minute momentum timer";
    case "mini_win":
      return isVi ? "Focus Mini-Win 10 phút" : "10-minute Mini-Win";
    case "clutch_buff":
      return isVi ? "Buff Nước Rút" : "Water Sprint buff";
  }
}

export function RandomRestartFlow({
  isVi,
  todayIso,
  source,
  tasks,
  contextTaskId,
  autoSpin,
  adapter,
  onExit,
  onAfterReturn,
  prepare,
  paused,
}: RandomRestartFlowProps) {
  const [mounted, setMounted] = useState(false);
  const [session, setSession] = useState<RandomRestartSession>(() =>
    createEmptyRandomRestartSession(todayIso),
  );
  const [storageWarning, setStorageWarning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [empty, setEmpty] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [selectedTaskId, setSelectedTaskId] = useState<string>("");
  const [autoSpinDone, setAutoSpinDone] = useState(false);
  const [xpAward, setXpAward] = useState<{
    pending: boolean;
    xp: number;
    requestedXp: number;
    capped: boolean;
    duplicate: boolean;
    dailyCap: number;
    failed?: boolean;
  } | null>(null);
  const spinTimerRef = useRef<number | null>(null);
  const spinTickRef = useRef<number | null>(null);
  const flowStartedAtRef = useRef<number | null>(null);

  const pool = RANDOM_RESTART_CHALLENGES;
  const totalChallenges = pool.filter(
    (challenge) => challenge.enabled !== false,
  ).length;

  useEffect(() => {
    const result = readRandomRestartSession(todayIso);
    if (result.status === "ok") {
      setSession(result.session);
    } else {
      if (result.status === "corrupt") {
        setError(
          isVi
            ? "Không thể đọc phiên Random Restart đã lưu."
            : "Could not restore your saved Random Restart session.",
        );
      }
      if (result.status === "unavailable") setStorageWarning(true);
      setSession(createEmptyRandomRestartSession(todayIso));
    }
    setMounted(true);
    // Only load once per modal open; storage functions are client-only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayIso]);

  useEffect(() => {
    return () => {
      if (spinTimerRef.current !== null) window.clearTimeout(spinTimerRef.current);
      if (spinTickRef.current !== null) window.clearInterval(spinTickRef.current);
    };
  }, []);

  const challenge = useMemo(
    () => findRandomRestartChallenge(pool, session.challengeId),
    [pool, session.challengeId],
  );
  const challengeUnavailable =
    mounted &&
    session.stage !== "idle" &&
    (!challenge || challenge.enabled === false);

  const previewChallenge = useMemo(
    () => findRandomRestartChallenge(pool, previewId),
    [pool, previewId],
  );

  const remainingSec = useMemo(() => {
    if (!challenge || session.challengeStartedAtMs === null) return null;
    const endsAt = session.challengeStartedAtMs + challenge.durationSeconds * 1000;
    return Math.max(0, Math.ceil((endsAt - nowMs) / 1000));
  }, [challenge, session.challengeStartedAtMs, nowMs]);

  useEffect(() => {
    if (session.stage !== "challenge" || session.challengeStartedAtMs === null) {
      return;
    }
    const sync = () => setNowMs(Date.now());
    sync();
    const id = window.setInterval(sync, 1000);
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [session.stage, session.challengeStartedAtMs]);

  const preferredTask = useMemo(
    () => tasks.find((task) => task.id === contextTaskId) ?? pickPreferredContinuationTask(tasks),
    [tasks, contextTaskId],
  );

  useEffect(() => {
    if (session.stage !== "complete") return;
    setSelectedTaskId(preferredTask?.id ?? "__dashboard__");
  }, [session.stage, preferredTask]);

  function commitSession(next: RandomRestartSession) {
    setSession(next);
    const ok = writeRandomRestartSession(next);
    if (!ok) setStorageWarning(true);
  }

  function trackChallenge(
    event:
      | "random_challenge_selected"
      | "random_challenge_started"
      | "random_challenge_completed"
      | "random_challenge_skipped",
    target: RandomRestartChallenge,
  ) {
    trackMoodRecoveryEvent(event, {
      source,
      challengeId: target.id,
      category: target.category,
    });
  }

  function clearSpinTimers() {
    if (spinTimerRef.current !== null) {
      window.clearTimeout(spinTimerRef.current);
      spinTimerRef.current = null;
    }
    if (spinTickRef.current !== null) {
      window.clearInterval(spinTickRef.current);
      spinTickRef.current = null;
    }
  }

  function spinChallenge() {
    if (spinning || session.stage !== "idle") return;
    setError(null);
    setEmpty(false);
    trackMoodRecoveryEvent("random_restart_spin", { source });

    const reduceMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const revealMs = reduceMotion ? 120 : 680;
    setSpinning(true);
    let index = Math.floor(Math.random() * Math.max(1, pool.length));

    clearSpinTimers();
    spinTickRef.current = window.setInterval(() => {
      index = (index + 1) % pool.length;
      setPreviewId(pool[index]?.id ?? null);
    }, 75);
    spinTimerRef.current = window.setTimeout(() => {
      clearSpinTimers();
      setSpinning(false);
      setPreviewId(null);
      try {
        const result = rollNextRandomRestartChallenge({
          session,
          challenges: pool,
          dateKey: todayIso,
        });
        if (!result.challenge) {
          setEmpty(true);
          return;
        }
        flowStartedAtRef.current = flowStartedAtRef.current ?? Date.now();
        commitSession(result.session);
        trackChallenge("random_challenge_selected", result.challenge);
      } catch {
        setError(
          isVi
            ? "Không thể chọn thử thách lúc này. Hãy thử lại."
            : "Could not pick a challenge right now. Please try again.",
        );
      }
    }, revealMs);
  }

  useEffect(() => {
    if (!mounted || !autoSpin || autoSpinDone) return;
    setAutoSpinDone(true);
    if (session.stage === "idle" && !error) spinChallenge();
    // spinChallenge is intentionally called once per modal open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, autoSpin, autoSpinDone, session.stage, error]);

  function handleReady() {
    if (!challenge || session.stage !== "challenge") return;
    const next = markRandomRestartReady(session, Date.now());
    flowStartedAtRef.current = flowStartedAtRef.current ?? Date.now();
    commitSession(next);
    trackChallenge("random_challenge_started", challenge);
  }

  function handleComplete() {
    if (!challenge || session.stage !== "challenge") return;
    const next = completeRandomRestartChallenge(session, todayIso);
    commitSession(next);
    trackChallenge("random_challenge_completed", challenge);
    const challengeId = challenge.id;
    setXpAward({
      pending: true,
      xp: 0,
      requestedXp: challenge.rewardXp,
      capped: false,
      duplicate: false,
      dailyCap: 0,
    });
    void claimMoodRecoveryXpAction(challengeId, isVi ? "vi" : "en")
      .then((res) => {
        if (res.rankXpAward) {
          setXpAward({ pending: false, ...res.rankXpAward });
        } else {
          setXpAward({
            pending: false,
            xp: 0,
            requestedXp: challenge.rewardXp,
            capped: false,
            duplicate: false,
            dailyCap: 0,
            failed: true,
          });
        }
      })
      .catch(() => {
        setXpAward({
          pending: false,
          xp: 0,
          requestedXp: challenge.rewardXp,
          capped: false,
          duplicate: false,
          dailyCap: 0,
          failed: true,
        });
      });
  }

  function handleSkip() {
    if (!challenge || spinning) return;
    trackChallenge("random_challenge_skipped", challenge);
    const result = rollNextRandomRestartChallenge({
      session,
      challenges: pool,
      dateKey: todayIso,
    });
    if (!result.challenge) {
      setEmpty(true);
      return;
    }
    commitSession(result.session);
    trackChallenge("random_challenge_selected", result.challenge);
  }

  function handleRetry() {
    clearSpinTimers();
    setSpinning(false);
    setPreviewId(null);
    setError(null);
    setEmpty(false);
    clearRandomRestartSession();
    setXpAward(null);
    const fresh = createEmptyRandomRestartSession(todayIso);
    commitSession(fresh);
  }

  const selectedTask =
    selectedTaskId === "__dashboard__"
      ? null
      : (tasks.find((task) => task.id === selectedTaskId) ?? null);
  const workHref = selectedTask
    ? `/focus?taskId=${encodeURIComponent(selectedTask.id)}&from=mood-recovery`
    : "/";

  function handleReturnToWork() {
    const destination: "task" | "dashboard" = selectedTask ? "task" : "dashboard";
    const startedAt =
      flowStartedAtRef.current ?? session.challengeStartedAtMs ?? Date.now();
    trackMoodRecoveryEvent("mood_recovery_return_to_task", {
      source,
      challengeId: challenge?.id,
      destination,
      timeToReturnMs: Math.max(0, Date.now() - startedAt),
    });
    commitSession(returnRandomRestartToIdle(session, todayIso));
    onAfterReturn();
  }

  function handleMiniWinOpen() {
    // Keep the challenge session so the user can resume after the sprint.
    onAfterReturn();
  }

  function handleLaunchMicro(minutes: 1 | 5) {
    // Keep the completed challenge stored so returning to this tab restores it.
    const taskId = selectedTask?.id ?? preferredTask?.id ?? null;
    adapter.launchMicroFocus(minutes, taskId);
  }

  function handleFinishRecovery() {
    // Close the recovery loop but keep today's history and completed count.
    commitSession(returnRandomRestartToIdle(session, todayIso));
    onExit();
  }

  if (!mounted) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="mt-4 flex items-center justify-center gap-2 rounded-2xl border border-white/10 bg-[#12101f] px-5 py-10 text-[12.5px] text-white/75"
      >
        <Loader2 className="size-4 animate-spin text-violet-300" />
        {isVi ? "Đang tải Random Restart…" : "Loading Random Restart…"}
      </div>
    );
  }

  if (error || challengeUnavailable) {
    return (
      <div
        role="alert"
        className="mt-4 rounded-2xl border border-rose-400/30 bg-[#17101c] p-5 text-center"
      >
        <span className="mx-auto flex size-11 items-center justify-center rounded-2xl border border-rose-400/35 bg-rose-500/15 text-rose-200">
          <AlertTriangle className="size-5" />
        </span>
        <h3 className="mt-3 text-[15px] font-bold text-white">
          {isVi ? "Không thể khôi phục thử thách" : "Could not restore the challenge"}
        </h3>
        <p className="mt-1 text-[12px] leading-relaxed text-white/65">
          {error ??
            (isVi
              ? "Thử thách đã lưu không còn khả dụng."
              : "The saved challenge is no longer available.")}
        </p>
        <button
          type="button"
          onClick={handleRetry}
          className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-violet-500 px-5 py-2.5 text-[12.5px] font-bold text-white transition-colors hover:bg-violet-400"
        >
          <RotateCcw className="size-4" />
          {isVi ? "Thử lại" : "Try again"}
        </button>
      </div>
    );
  }

  if (empty) {
    return (
      <div className="mt-4 rounded-2xl border border-white/10 bg-[#12101f] p-5 text-center">
        <span className="mx-auto flex size-11 items-center justify-center rounded-2xl border border-white/15 bg-white/5 text-white/75">
          <Sparkles className="size-5" />
        </span>
        <h3 className="mt-3 text-[15px] font-bold text-white">
          {isVi ? "Chưa có thử thách khả dụng" : "No challenges available right now"}
        </h3>
        <p className="mt-1 text-[12px] leading-relaxed text-white/65">
          {isVi
            ? "Bạn vẫn có thể chọn một công cụ Bơm Mood thủ công bên dưới."
            : "You can still use one of the manual Mood Boost tools below."}
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => adapter.goToTab("ignite")}
            className="min-h-11 rounded-xl bg-violet-500 px-4 py-2.5 text-[12.5px] font-bold text-white hover:bg-violet-400"
          >
            {isVi ? "Bơm Mood 60s" : "60s Mood Boost"}
          </button>
          <button
            type="button"
            onClick={handleRetry}
            className="min-h-11 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-[12.5px] font-semibold text-white/80 hover:bg-white/10"
          >
            {isVi ? "Thử lại" : "Retry"}
          </button>
        </div>
      </div>
    );
  }

  // PHASE A + MAIN ENTRY: SPIN
  if (session.stage === "idle") {
    return (
      <div className="mt-4 space-y-3">
        <div className="relative overflow-hidden rounded-2xl border border-violet-400/30 bg-gradient-to-br from-violet-600/25 via-[#141024] to-cyan-500/10 p-5 text-center">
          <div
            aria-hidden
            className="pointer-events-none absolute -top-20 left-1/2 size-56 -translate-x-1/2 rounded-full bg-violet-500/25 blur-3xl"
          />
          <div className="relative">
            <div
              className={cn(
                "mx-auto flex size-24 items-center justify-center rounded-full border-2 border-violet-300/35 bg-[conic-gradient(from_0deg,rgba(139,92,246,.55),rgba(34,211,238,.35),rgba(139,92,246,.55))] shadow-[0_0_35px_-8px_rgba(139,92,246,.75)]",
                spinning && "fg-restart-wheel-spin",
              )}
              aria-hidden
            >
              <span className="flex size-16 items-center justify-center rounded-full border border-white/20 bg-[#120f20] text-white shadow-inner">
                {spinning ? (
                  <Loader2 className="size-6 animate-spin text-cyan-200" />
                ) : (
                  <Sparkles className="size-6 text-violet-200" />
                )}
              </span>
            </div>

            <p className="mt-3 text-[11px] font-bold uppercase tracking-[0.18em] text-violet-300">
              Random Restart · Spin Your Motivation
            </p>
            <h3 className="mt-1 text-[18px] font-extrabold leading-snug text-white">
              {spinning
                ? isVi
                  ? "FocusGate đang chọn cho bạn…"
                  : "FocusGate is picking for you…"
                : isVi
                  ? "Để FocusGate chọn một cách đưa bạn lại nhịp làm việc."
                  : "Let FocusGate choose a way back into your work rhythm."}
            </h3>
            <p
              aria-live="polite"
              className="mt-1.5 min-h-[18px] text-[12px] text-white/70"
            >
              {spinning
                ? previewChallenge
                  ? `${isVi ? previewChallenge.titleVi : previewChallenge.title}…`
                  : isVi
                    ? "Đang quay…"
                    : "Spinning…"
                : isVi
                  ? "Tối đa 5 phút. Có thể dừng hoặc quay lại việc bất cứ lúc nào."
                  : "Up to 5 minutes. Stop or return to work at any time."}
            </p>

            <button
              type="button"
              onClick={spinChallenge}
              disabled={spinning}
              className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-500 to-cyan-500 px-5 py-3 text-[14px] font-extrabold tracking-wide text-white shadow-[0_10px_30px_-10px_rgba(139,92,246,.9)] transition-transform hover:scale-[1.01] active:scale-[0.98] disabled:cursor-wait disabled:opacity-80"
            >
              {spinning ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Play className="size-4 fill-current" />
              )}
              {spinning
                ? isVi
                  ? "ĐANG QUAY…"
                  : "SPINNING…"
                : "SPIN & RESTART"}
            </button>

            <p className="mt-3 text-[11px] text-white/55">
              {isVi
                ? `${totalChallenges} thử thách · 5 nhóm · đã hoàn thành ${session.completedToday} lượt hôm nay`
                : `${totalChallenges} challenges · 5 categories · ${session.completedToday} completed today`}
            </p>
            {storageWarning ? (
              <p className="mt-1 text-[11px] text-amber-200/80">
                {isVi
                  ? "Trình duyệt không cho lưu tiến độ; phiên này chỉ giữ trong lúc mở."
                  : "This browser cannot save progress; this session is kept only while open."}
              </p>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  if (!challenge) {
    return (
      <div role="alert" className="mt-4 rounded-2xl border border-rose-400/30 bg-[#17101c] p-5 text-center">
        <p className="text-[12.5px] text-white/75">
          {isVi ? "Thử thách không còn khả dụng." : "This challenge is no longer available."}
        </p>
        <button
          type="button"
          onClick={handleRetry}
          className="mt-3 min-h-11 rounded-xl bg-violet-500 px-5 py-2.5 text-[12.5px] font-bold text-white"
        >
          {isVi ? "Bắt đầu lại" : "Start over"}
        </button>
      </div>
    );
  }

  const style = CATEGORY_STYLES[challenge.category];
  const title = isVi ? challenge.titleVi : challenge.title;
  const description = isVi ? challenge.descriptionVi : challenge.description;
  const instructions = isVi ? challenge.instructionsVi : challenge.instructions;
  const categoryName = isVi
    ? CATEGORY_LABELS[challenge.category].vi
    : CATEGORY_LABELS[challenge.category].en;
  const categoryShort = isVi
    ? CATEGORY_LABELS[challenge.category].shortVi
    : CATEGORY_LABELS[challenge.category].shortEn;
  const xpPreview = randomRestartXpPreviewGateway.previewReward(challenge);
  const isReady = session.challengeStartedAtMs !== null;
  const progressPct =
    isReady && remainingSec !== null
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round(
              ((challenge.durationSeconds - remainingSec) /
                Math.max(1, challenge.durationSeconds)) *
                100,
            ),
          ),
        )
      : 0;

  // PHASE B: PLAY
  if (session.stage === "challenge") {
    return (
      <div className="mt-4 space-y-3">
        <div
          className={cn(
            "relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br p-4 sm:p-5",
            style.ring,
          )}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider",
                style.chip,
              )}
            >
              <span className={cn("size-1.5 rounded-full", style.dot)} aria-hidden />
              {categoryName}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-white/70">
              <Clock className="size-3" />
              {durationLabel(challenge.durationSeconds, isVi)}
            </span>
          </div>

          <p className="mt-2.5 text-[11px] font-medium text-white/55">{categoryShort}</p>
          <h3 className="mt-0.5 text-[21px] font-extrabold leading-tight text-white">
            {title}
          </h3>
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-white/75">{description}</p>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/30 bg-violet-500/15 px-2.5 py-1 text-[11px] font-semibold text-violet-200">
              <Sparkles className="size-3" />
              {isVi ? `+${xpPreview.xp} XP khi hoàn thành` : `+${xpPreview.xp} XP on completion`}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-white/60">
              {challenge.difficulty === "light"
                ? isVi
                  ? "Nhẹ nhàng"
                  : "Light"
                : isVi
                  ? "Tập trung"
                  : "Focus"}
            </span>
          </div>

          {isReady && remainingSec !== null ? (
            <div className="mt-4 rounded-xl border border-white/10 bg-black/25 p-3">
              <div className="flex items-center justify-between gap-2 text-[11.5px]">
                <span className="font-semibold text-white/80">
                  {remainingSec > 0
                    ? isVi
                      ? "Thời gian gợi ý còn lại"
                      : "Suggested time left"
                    : isVi
                      ? "Hết giờ gợi ý — cứ hoàn thành khi bạn sẵn sàng"
                      : "Suggested time is up — finish when ready"}
                </span>
                <span className="font-mono text-[14px] font-bold text-cyan-200 tabular-nums">
                  {formatClock(remainingSec)}
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-violet-400 to-cyan-300 transition-[width] duration-700 ease-linear"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-white/50">
                {isVi
                  ? "Không áp lực: bạn có thể hoàn thành sớm, bỏ qua hoặc thoát bất cứ lúc nào."
                  : "No pressure: finish early, skip, or exit at any time."}
              </p>
            </div>
          ) : null}
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#12101f] p-4">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-white/55">
            {isVi ? "Hướng dẫn" : "How to do it"}
          </p>
          <ol className="mt-2.5 space-y-2">
            {instructions.map((step, index) => (
              <li key={index} className="flex items-start gap-2.5 text-[12.5px] leading-relaxed text-white/80">
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border border-violet-400/30 bg-violet-500/15 text-[11px] font-bold text-violet-200">
                  {index + 1}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </div>

        {challenge.linkedFeature && (!paused || ["breath", "vibe"].includes(challenge.linkedFeature)) ? (
          <div className="rounded-2xl border border-cyan-400/20 bg-cyan-500/[0.06] p-4">
            <p className="flex items-center gap-1.5 text-[11.5px] font-bold text-cyan-100">
              <Zap className="size-3.5" />
              {isVi ? "Dùng công cụ Bơm Mood có sẵn" : "Use an existing Mood Boost tool"}:{" "}
              {linkedFeatureLabel(challenge.linkedFeature, isVi)}
            </p>

            {challenge.linkedFeature === "breath" ? (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[12px] text-white/70">
                  {adapter.breathActive
                    ? isVi
                      ? `Đang thở: còn ${adapter.breathSecLeft}s`
                      : `Breathing: ${adapter.breathSecLeft}s left`
                    : isVi
                      ? "Thở kích tỉnh 15 giây, dùng chung với tab Bơm Mood 60s."
                      : "Run the shared 15-second Power Breath from the 60s tab."}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    adapter.breathActive
                      ? adapter.stopPowerBreath()
                      : adapter.startPowerBreath()
                  }
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3.5 py-2 text-[12px] font-bold text-cyan-100 hover:bg-cyan-500/25"
                >
                  <Wind className="size-3.5" />
                  {adapter.breathActive
                    ? isVi
                      ? "Dừng"
                      : "Stop"
                    : isVi
                      ? "Bắt đầu 15s"
                      : "Start 15s"}
                </button>
              </div>
            ) : null}

            {challenge.linkedFeature === "vibe" ? (
              <div className="mt-2.5 grid gap-2 sm:grid-cols-3">
                {EVENING_VIBE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => adapter.activateVibe(preset)}
                    className="flex min-h-11 items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-left text-[11.5px] font-semibold text-white/85 transition-colors hover:border-cyan-400/40 hover:bg-cyan-500/10"
                  >
                    <span aria-hidden>{preset.emoji}</span>
                    {isVi ? preset.nameVi : preset.nameEn}
                  </button>
                ))}
              </div>
            ) : null}

            {challenge.linkedFeature === "two_minute" ? (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[12px] text-white/70">
                  {adapter.shortFocusStatus
                    ? adapter.shortFocusStatus === "paused"
                      ? isVi
                        ? `Phiên 2 phút đang tạm dừng — còn ${formatClock(adapter.momentumSecLeft)}. Thời gian tạm dừng không được tính.`
                        : `The tracked 2-minute session is paused — ${formatClock(adapter.momentumSecLeft)} left. Paused time is not counted.`
                      : isVi
                        ? `Phiên 2 phút đang chạy — còn ${formatClock(adapter.momentumSecLeft)}. Thời gian làm việc thực được tính vào hôm nay.`
                        : `Tracked 2-minute session running — ${formatClock(adapter.momentumSecLeft)} left. Active work time counts toward today.`
                    : isVi
                      ? "Bật đồng hồ mồi 2 phút có sẵn để ghi thời gian làm việc thực tế vào hôm nay."
                      : "Start the existing tracked 2-minute timer so actual work time counts toward today."}
                </p>
                {adapter.shortFocusStatus ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={
                        adapter.shortFocusStatus === "running"
                          ? adapter.pauseTwoMinuteTimer
                          : adapter.resumeTwoMinuteTimer
                      }
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-[12px] font-bold text-amber-100 hover:bg-amber-500/25"
                    >
                      {adapter.shortFocusStatus === "running"
                        ? isVi ? "Tạm dừng" : "Pause"
                        : isVi ? "Tiếp tục" : "Resume"}
                    </button>
                    <button
                      type="button"
                      onClick={adapter.finishTwoMinuteTimer}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-[12px] font-bold text-amber-100 hover:bg-amber-500/25"
                    >
                      <CheckCircle2 className="size-3.5" />
                      {isVi ? "Kết thúc" : "Finish"}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={adapter.startTwoMinuteTimer}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-[12px] font-bold text-amber-100 hover:bg-amber-500/25"
                  >
                    <Clock className="size-3.5" />
                    {isVi ? "Bật mốc 2 phút" : "Start 2-min timer"}
                  </button>
                )}
              </div>
            ) : null}

            {challenge.linkedFeature === "mini_win" ? (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[12px] text-white/70">
                  {isVi
                    ? "Mở sẵn Focus Mini-Win 10 phút cho việc bạn chọn; phiên chưa tự chạy."
                    : "Open the 10-minute Mini-Win setup for your task; nothing starts automatically."}
                </p>
                <Link
                  href={
                    preferredTask
                      ? `/focus?preset=10&taskId=${encodeURIComponent(preferredTask.id)}&from=mood-recovery`
                      : "/focus?preset=10&from=mood-recovery"
                  }
                  onNavigate={prepare ? (event) => { event.preventDefault(); prepare(preferredTask?.id ?? null, 10); } : undefined}
                  onClick={handleMiniWinOpen}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-indigo-400/40 bg-indigo-500/20 px-3.5 py-2 text-[12px] font-bold text-indigo-100 hover:bg-indigo-500/30"
                >
                  <Play className="size-3.5 fill-current" />
                  {isVi ? "Mở Mini-Win 10p" : "Open 10m Mini-Win"}
                </Link>
              </div>
            ) : null}

            {challenge.linkedFeature === "clutch_buff" ? (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[12px] text-white/70">
                  {adapter.clutchBuffActive
                    ? isVi
                      ? "Buff Nước Rút đang bật."
                      : "Water Sprint buff is active."
                    : isVi
                      ? "Bạn có thể chủ động bật Buff Nước Rút khi quay lại việc."
                      : "You can choose to turn on the Water Sprint buff when you return."}
                </p>
                <button
                  type="button"
                  onClick={adapter.activateClutchBuff}
                  disabled={adapter.clutchBuffActive}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-[12px] font-bold text-amber-100 hover:bg-amber-500/25 disabled:opacity-50"
                >
                  <Zap className="size-3.5" />
                  {adapter.clutchBuffActive
                    ? isVi
                      ? "Đang bật"
                      : "Active"
                    : isVi
                      ? "Bật Nước Rút"
                      : "Enable buff"}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {!isReady ? (
            <button
              type="button"
              onClick={handleReady}
              className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-500 to-cyan-500 px-5 py-3 text-[13px] font-extrabold text-white shadow-[0_8px_24px_-10px_rgba(139,92,246,.9)] transition-transform hover:scale-[1.01] active:scale-[0.98]"
            >
              <Play className="size-4 fill-current" />
              {isVi ? "Tôi sẵn sàng" : "I’m ready"}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleComplete}
              className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-5 py-3 text-[13px] font-extrabold text-emerald-950 shadow-[0_8px_24px_-10px_rgba(16,185,129,.85)] transition-transform hover:scale-[1.01] active:scale-[0.98]"
            >
              <CheckCircle2 className="size-4" />
              {isVi ? "ĐÁNH DẤU HOÀN THÀNH" : "MARK COMPLETE"}
            </button>
          )}
          <button
            type="button"
            onClick={handleSkip}
            disabled={spinning}
            className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-white/5 px-4 py-3 text-[12px] font-semibold text-white/80 transition-colors hover:bg-white/10 disabled:opacity-50"
          >
            <SkipForward className="size-3.5" />
            {isVi ? "Bỏ qua thử thách" : "Skip challenge"}
          </button>
          {preferredTask ? (
            <Link
              href={`/focus?taskId=${encodeURIComponent(preferredTask.id)}&from=mood-recovery`}
              onNavigate={prepare ? (event) => { event.preventDefault(); prepare(preferredTask.id); } : undefined}
              onClick={onExit}
              className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-white/5 px-4 py-3 text-[12px] font-semibold text-white/80 transition-colors hover:bg-white/10"
            >
              <ArrowLeft className="size-3.5" />
              {isVi ? "Thoát & về việc đang làm" : "Exit to my task"}
            </Link>
          ) : null}
          <button
            type="button"
            onClick={onExit}
            className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-2xl px-4 py-3 text-[12px] font-semibold text-white/60 transition-colors hover:bg-white/5 hover:text-white/85"
          >
            <X className="size-3.5" />
            {isVi ? "Thoát tạm" : "Exit for now"}
          </button>
        </div>
        <p className="text-center text-[11px] leading-relaxed text-white/45">
          {isVi
            ? "Tiến độ được giữ lại nếu bạn thoát tạm. Không có XP hay Xu nào được cộng khi chỉ quay thử thách."
            : "Progress is kept if you exit for now. No XP or coins are awarded just for spinning."}
        </p>
      </div>
    );
  }

  // PHASE C: RESTART
  return (
    <div className="mt-4 space-y-3">
      <div className="relative overflow-hidden rounded-2xl border border-emerald-400/25 bg-gradient-to-br from-emerald-500/15 via-[#111a17] to-[#12101f] p-5 text-center">
        <span className="fg-animate-check mx-auto flex size-14 items-center justify-center rounded-full border border-emerald-300/40 bg-emerald-500/20 text-emerald-200">
          <CheckCircle2 className="size-7" />
        </span>
        <p className="mt-2.5 text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-300">
          {isVi ? "Hoàn thành thử thách" : "Mission completed"}
        </p>
        <h3 className="mt-1 text-[20px] font-extrabold leading-tight text-white">
          {isVi ? "Bạn vừa phá vỡ quán tính." : "You just broke the inertia."}
        </h3>
        <p className="mt-1 text-[12.5px] text-white/70">
          {title} · {categoryName}
        </p>
        <p className="mx-auto mt-2 max-w-md text-[12px] leading-relaxed text-white/65">
          {isVi
            ? "Không cần chờ có hứng mới quay lại. Chọn việc tiếp theo và làm bước nhỏ đầu tiên."
            : "Do not wait to feel motivated. Pick the next task and take the first small step."}
        </p>
        <div className="mt-3 inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-violet-400/25 bg-violet-500/10 px-3 py-1.5">
          <Sparkles className="size-3.5 text-violet-200" />
          <span className="text-[11.5px] font-bold text-violet-100">
            {!xpAward || xpAward.pending
              ? isVi
                ? "Đang cộng XP Rank..."
                : "Granting LIFE RANK XP..."
              : xpAward.failed
                ? isVi
                  ? `+${xpAward.requestedXp} XP chưa được cộng lúc này`
                  : `+${xpAward.requestedXp} XP not added right now`
                : xpAward.duplicate
                  ? isVi
                    ? `Thử thách này đã được tính XP hôm nay`
                    : "This challenge already earned XP today"
                  : xpAward.xp > 0
                    ? isVi
                      ? `+${xpAward.xp} XP Rank${xpAward.capped ? ` / ${xpAward.requestedXp} XP` : ""}`
                      : `+${xpAward.xp} LIFE RANK XP${xpAward.capped ? ` / ${xpAward.requestedXp} XP` : ""}`
                    : isVi
                      ? "0 XP Rank"
                      : "0 LIFE RANK XP"}
          </span>
          {xpAward && !xpAward.pending && xpAward.xp > 0 ? (
            <span className="text-[11px] text-white/50">
              {isVi ? "· đã cộng vào Cá nhân" : "· added to Personal"}
            </span>
          ) : null}
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-white/45">
          {isVi
            ? "XP được máy chủ xác thực khi bạn hoàn thành thử thách, mỗi thử thách tối đa một lần mỗi ngày và không giới hạn XP/ngày."
            : "The server verifies XP when you complete the challenge: once per challenge per day, with unlimited daily XP."}
        </p>
      </div>

      <div className="rounded-2xl border border-white/10 bg-[#12101f] p-4">
        {paused ? (
          <button type="button" className="mt-4 min-h-12 w-full rounded-xl bg-white px-3 font-semibold text-black" onClick={handleReturnToWork}>
            {isVi ? "Trở lại phiên đang tạm dừng" : "Return to paused session"}
          </button>
        ) : <>
        <fieldset>
          <legend className="text-[11px] font-bold uppercase tracking-[0.12em] text-white/55">
            {isVi ? "Quay lại việc nào?" : "Which task will you return to?"}
          </legend>
          <p className="mt-1 text-[11px] leading-relaxed text-white/50">
            {isVi
              ? "Task đang làm được ưu tiên. Bạn có thể chọn việc khác hoặc về Dashboard."
              : "Your active task comes first. You can choose another task or go to the Dashboard."}
          </p>

          {tasks.length > 0 ? (
            <div className="mt-3 max-h-48 space-y-1.5 overflow-y-auto pr-1">
              {tasks.map((task) => {
                const checked = selectedTaskId === task.id;
                return (
                  <label
                    key={task.id}
                    className={cn(
                      "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-[12px] transition-colors",
                      checked
                        ? "border-violet-400/50 bg-violet-500/15 text-white"
                        : "border-white/10 bg-white/[0.03] text-white/75 hover:border-white/20",
                    )}
                  >
                    <input
                      type="radio"
                      name="restart-task"
                      value={task.id}
                      checked={checked}
                      onChange={() => setSelectedTaskId(task.id)}
                      className="size-4 shrink-0 accent-violet-400"
                    />
                    <span className="min-w-0 flex-1 truncate font-medium">{task.title}</span>
                    {task.status === "in_progress" ? (
                      <span className="shrink-0 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold uppercase text-emerald-200">
                        {isVi ? "Đang làm" : "Active"}
                      </span>
                    ) : task.inTodayPlan ? (
                      <span className="shrink-0 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-semibold text-cyan-100">
                        {isVi ? "Hôm nay" : "Today"}
                      </span>
                    ) : null}
                  </label>
                );
              })}
              <label
                className={cn(
                  "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-[12px] transition-colors",
                  selectedTaskId === "__dashboard__"
                    ? "border-violet-400/50 bg-violet-500/15 text-white"
                    : "border-white/10 bg-white/[0.03] text-white/75 hover:border-white/20",
                )}
              >
                <input
                  type="radio"
                  name="restart-task"
                  value="__dashboard__"
                  checked={selectedTaskId === "__dashboard__"}
                  onChange={() => setSelectedTaskId("__dashboard__")}
                  className="size-4 shrink-0 accent-violet-400"
                />
                <span className="font-medium">
                  {isVi ? "Về Dashboard" : "Back to the Dashboard"}
                </span>
              </label>
            </div>
          ) : (
            <p className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-[12px] leading-relaxed text-white/65">
              {isVi
                ? "Không có task đang mở. Bạn sẽ về Dashboard để chọn bước tiếp theo."
                : "No open task was found. You will return to the Dashboard to choose your next step."}
            </p>
          )}
        </fieldset>

        {!adapter.clutchBuffActive ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-amber-500/[0.08] px-3 py-2.5">
            <p className="text-[11.5px] leading-relaxed text-amber-100/85">
              {isVi
                ? "Tùy chọn: bật Buff Nước Rút ×1.5 trước khi quay lại việc. Bạn phải tự bật."
                : "Optional: turn on the ×1.5 Water Sprint buff before you return. You choose when."}
            </p>
            <button
              type="button"
              onClick={adapter.activateClutchBuff}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/20 px-3 py-2 text-[11.5px] font-bold text-amber-100 hover:bg-amber-500/30"
            >
              <Zap className="size-3.5" />
              {isVi ? "Bật Nước Rút" : "Enable buff"}
            </button>
          </div>
        ) : (
          <p className="mt-3 flex items-center gap-1.5 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3 py-2 text-[11.5px] font-semibold text-emerald-200">
            <Zap className="size-3.5 shrink-0" aria-hidden="true" />
            {isVi ? "Buff Nước Rút đang bật cho lần quay lại này." : "Water Sprint buff is active for your return."}
          </p>
        )}

        {selectedTask ? (
          <p className="mt-3 text-[11px] leading-relaxed text-white/55">
            {isVi
              ? "Gợi ý: một phiên Focus 25 phút là bước tiếp theo hợp lý. Phiên sẽ không tự chạy cho đến khi bạn xác nhận."
              : "Suggested next step: a 25-minute focus block. It will not start until you confirm."}
          </p>
        ) : null}

        <div className="mt-4 rounded-2xl border border-cyan-400/25 bg-gradient-to-br from-cyan-500/10 via-[#12101f] to-violet-500/10 p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-cyan-200">
            {isVi ? "Sẵn sàng quay lại làm việc?" : "Ready to return to work?"}
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-white/55">
            {isVi
              ? "Chọn một cách bắt đầu nhỏ. Không có phiên nào tự chạy cho đến khi bạn xác nhận."
              : "Pick a small start. No session starts until you confirm."}
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => handleLaunchMicro(1)}
              className="inline-flex min-h-12 items-start justify-start gap-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-500 px-3.5 py-3 text-left text-white shadow-[0_8px_24px_-12px_rgba(34,211,238,.9)] transition-transform hover:scale-[1.01] active:scale-[0.98]"
            >
              <Zap className="mt-0.5 size-4 shrink-0" />
              <span className="min-w-0">
                <span className="block text-[12.5px] font-extrabold leading-tight">
                  {isVi ? "Bắt đầu 1 phút" : "Start 1-Minute Launch"}
                </span>
                <span className="mt-0.5 block text-[11px] font-medium text-white/80">
                  {isVi ? "Chỉ 1 phút thôi!" : "Just 1 minute!"}
                </span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleLaunchMicro(5)}
              className="inline-flex min-h-12 items-start justify-start gap-2.5 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-3.5 py-3 text-left text-cyan-100 transition-colors hover:bg-cyan-500/20"
            >
              <Clock className="mt-0.5 size-4 shrink-0" />
              <span className="min-w-0">
                <span className="block text-[12.5px] font-extrabold leading-tight">
                  {isVi ? "Bắt đầu 5 phút" : "Start 5-Minute Momentum"}
                </span>
                <span className="mt-0.5 block text-[11px] font-medium text-white/65">
                  {isVi ? "Tiếp đà nhẹ nhàng" : "One optional next step"}
                </span>
              </span>
            </button>
            <Link
              href={workHref}
              onNavigate={prepare && selectedTask ? (event) => { event.preventDefault(); prepare(selectedTask.id); } : undefined}
              onClick={handleReturnToWork}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3.5 py-3 text-[12px] font-bold text-emerald-200 transition-colors hover:bg-emerald-500/25"
            >
              <ArrowLeft className="size-4" />
              {isVi ? "Về Focus Mode bình thường" : "Return to normal Focus Mode"}
            </Link>
            <button
              type="button"
              onClick={handleFinishRecovery}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3.5 py-3 text-[12px] font-semibold text-white/80 transition-colors hover:bg-white/10"
            >
              <X className="size-4" />
              {isVi ? "Kết thúc phục hồi" : "Finish Recovery"}
            </button>
          </div>
          <p className="mt-2.5 text-[11px] leading-relaxed text-white/45">
            {selectedTask
              ? isVi
                ? `Việc được giữ: ${selectedTask.title}.`
                : `Task kept: ${selectedTask.title}.`
              : isVi
                ? "Chưa chọn việc — bạn vẫn có thể bắt đầu 1 phút tự do."
                : "No task selected — you can still start a free 1-minute focus."}
          </p>
        </div>
        </>}
      </div>
    </div>
  );
}
