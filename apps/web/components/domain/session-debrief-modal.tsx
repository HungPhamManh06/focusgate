"use client";
import {alarmClient} from "@/lib/client/focus-chime";
import {AiRobotAvatar} from "@/components/ui/ai-robot-avatar";

import {useNextStop} from "@/components/shell/roadmap";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Coffee,
  Flame,
  Loader2,
  Meh,
  Play,
  Swords,
  ThumbsUp,
  Timer,
  Volume2,
  VolumeX,
  Wind,
  X,
} from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { useLocale } from "@/components/i18n/language-provider";
import { MotivationBreakCard } from "./motivation-station/motivation-break-card";
import { getFocusRelayAction, startFocusAction } from "@/lib/actions/focus";
import { completePlanTaskAction } from "@/lib/actions/planner";
import { applyAuthoritativeServerBalance } from "@/lib/domain/coin-wallet-client";
import {
  buildFocusRelayViewModel,
  type FocusRelayState,
} from "@/lib/domain/focus-relay";
import {
  BREAK_AUTOSTART_STORAGE_KEY,
  BREAK_START_EVENT,
} from "@/app/(app)/focus/break-timer-card";
import { useToast } from "@/components/ui/toast";
import { DialogShell } from "@/components/ui/dialog-shell";
import {
  CelebrationBurst,
  CHIME_MUTED_KEY,
  playZenChime,
} from "@/components/domain/celebration-fx";
import {
  emitGameActionEvent,
  loadGameLoopState,
  recordGameAction,
  saveGameLoopState,
} from "@/lib/domain/game-loop-engine";
import { playBossCritSfx } from "@/lib/domain/gate-sfx";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const DEBRIEF_STORAGE_KEY = "focusgate:last-completed-session";

export type DebriefPayload = {
  sessionId: string;
  taskTitle: string | null;
  minutes: number;
  completedAt: number;
  coinsEarned?: number;
  coinBalance?: number;
};

type FocusQuality = "deep" | "steady" | "distracted";

export function SessionDebriefModal() {
  const isVi = useLocale() === "vi";
  const router = useRouter();
  const toast = useToast();
  const [payload, setPayload] = useState<DebriefPayload | null>(null);
  const [relay, setRelay] = useState<FocusRelayState | null>(null);
  const stop=useNextStop(relay?.currentTask?.id);
  const [relayLoading, setRelayLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [relayPending, startRelayTransition] = useTransition();
  const [quality, setQuality] = useState<FocusQuality | null>(null);
  const [chimeMuted, setChimeMuted] = useState(false);
  const [bossHit, setBossHit] = useState<{
    damage: number;
    coins: number;
    isCrit: boolean;
    comboCount: number;
  } | null>(null);

  useEffect(() => {
    try {
      setChimeMuted(window.localStorage.getItem(CHIME_MUTED_KEY) === "1");
      const raw = window.sessionStorage.getItem(DEBRIEF_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as DebriefPayload;
      if (parsed && Date.now() - parsed.completedAt < 120_000) {
        setPayload(parsed);
        const todayKey = new Date().toISOString().slice(0, 10);
        const gameState = loadGameLoopState(todayKey);
        const baseCoins = Math.max(15, Math.min(60, parsed.minutes));
        const reward = recordGameAction(gameState, todayKey, baseCoins, Math.random(), {
          taskTitle: parsed.taskTitle ?? "Focus Session",
          isFocusSession: true,
          isMustDo: parsed.minutes >= 25,
        });
        const authoritativeCoins =
          typeof parsed.coinBalance === "number" ? parsed.coinBalance : reward.state.coins;
        const authoritativeEarned =
          typeof parsed.coinsEarned === "number" && parsed.coinsEarned > 0
            ? parsed.coinsEarned
            : reward.coinsEarned;
        saveGameLoopState({ ...reward.state, coins: authoritativeCoins });
        emitGameActionEvent({
          stat: reward.statKey,
          statDelta: reward.statDelta,
          taskTitle: parsed.taskTitle ?? "Focus Session",
          coinsEarned: authoritativeEarned,
          bossDamage: reward.bossDamage,
          isCrit: reward.isCrit,
          isUltimate: reward.isUltimate,
          bossDefeated: reward.bossDefeatedNow,
          droppedCrate: reward.droppedCrate,
          flashBountyCompleted: reward.flashBountyCompleted,
          atMs: Date.now(),
        });
        setBossHit({
          damage: reward.bossDamage,
          coins: authoritativeEarned,
          isCrit: reward.isCrit,
          comboCount: reward.combo.count,
        });
        playZenChime();
        playBossCritSfx();
      }
      window.sessionStorage.removeItem(DEBRIEF_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (!payload) {
      setRelay(null);
      return;
    }
    let cancelled = false;
    setRelay(null);
    setRelayLoading(true);
    getFocusRelayAction(payload.sessionId)
      .then((result) => {
        if (!cancelled) setRelay(result);
      })
      .catch(() => {
        if (!cancelled) setRelay(null);
      })
      .finally(() => {
        if (!cancelled) setRelayLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [payload, retry]);

  function toggleMute() {
    setChimeMuted((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(CHIME_MUTED_KEY, next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  }

  useEffect(() => {
    if (!payload) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "1") {
        setQuality("deep");
      } else if (e.key === "2") {
        setQuality("steady");
      } else if (e.key === "3") {
        setQuality("distracted");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [payload]);

  if (!payload) return null;

  const task = relay?.currentTask;
  const reached = task && task.focusRequired > 0 && task.focusDone >= task.focusRequired;
  const completionId = reached && !task.isCompleted ? task.activePlanTaskId : undefined;

  function confirmDone() {
    if (!completionId || relayPending) return;
    startRelayTransition(async () => {
      try {
        const result = await completePlanTaskAction(completionId);
        if (result.error) { toast.push("error", result.error); return; }
        if (result.success) {
          if (typeof result.coinBalance === "number") {
            applyAuthoritativeServerBalance(new Date().toISOString().slice(0, 10), result.coinBalance);
          }
          toast.push("success", isVi ? "Đã hoàn thành việc" : result.success);
          setRelay((state) => state?.currentTask ? {
            ...state, currentTask: { ...state.currentTask, isCompleted: true },
          } : state);
          router.refresh();
        }
      } catch {
        setRetry((n) => n + 1);
      }
    });
  }

  function pickQuality(next: FocusQuality) {
    setQuality(next);
    try {
      const todayKey = `focusgate:debrief-log:${new Date().toISOString().slice(0, 10)}`;
      const existing = JSON.parse(window.localStorage.getItem(todayKey) || "[]") as Array<{
        sessionId: string;
        quality: FocusQuality;
        minutes: number;
      }>;
      existing.push({ sessionId: payload!.sessionId, quality: next, minutes: payload!.minutes });
      window.localStorage.setItem(todayKey, JSON.stringify(existing.slice(-20)));
    } catch {
      // Ignore storage errors
    }
  }

  const relayVm = buildFocusRelayViewModel(relay);
  const effortRecap = relayVm?.effortRecap ?? null;
  const currentRelayAction = relayVm?.currentAction ?? null;
  const nextRelayAction = relayVm?.nextAction ?? null;
  const relayBreakMinutes = relayVm?.breakMinutes ?? 5;

  function startRelayTask(taskId: string, minutes: number) {
    if (relayPending) return;
    startRelayTransition(async () => {
      const mode =
        minutes === 25
          ? "pomodoro_25_5"
          : minutes === 50
            ? "pomodoro_50_10"
            : "custom";
      const result = await startFocusAction({ clientId: alarmClient(), taskId, mode, minutes }).catch(() => null);
      if (!result) {
        toast.push("error", isVi ? "Chưa xác nhận được phiên. Hãy kiểm tra trang Tập trung." : "Session unconfirmed. Check Focus.");
        router.refresh();
        return;
      }
      if (result.error) {
        toast.push("error", result.error);
        return;
      }
      if (result.success) {
        toast.push("success", isVi ? "Đã bắt đầu tập trung" : result.success);
        setPayload(null);
        router.refresh();
      }
    });
  }

  function startRelayBreak(minutes: number) {
    try {
      window.sessionStorage.setItem(
        BREAK_AUTOSTART_STORAGE_KEY,
        JSON.stringify({ minutes, requestedAt: Date.now() }),
      );
    } catch {
      // Ignore storage errors
    }
    try {
      window.dispatchEvent(
        new CustomEvent(BREAK_START_EVENT, { detail: { minutes } }),
      );
    } catch {
      // Ignore event errors
    }
    setPayload(null);
  }

  return (
    <DialogShell
      onClose={() => setPayload(null)}
      ariaLabel={isVi ? "Tổng kết phiên tập trung" : "Focus session debrief"}
      overlayClassName="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-md sm:p-4"
      className="fg-animate-in relative max-h-[calc(100dvh-1.5rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-3xl border border-line/90 bg-surface/96 shadow-2xl ring-1 ring-inset ring-white/10 backdrop-blur-2xl sm:max-h-[calc(100dvh-2rem)]"
      overlayChildren={<CelebrationBurst />}
    >
        <div className="bg-gradient-to-br from-accent/15 via-surface to-success/10 px-6 pb-5 pt-6">
          <div className="absolute right-4 top-4 flex items-center gap-1">
            <button
              type="button"
              onClick={toggleMute}
              title={chimeMuted ? (isVi ? "Bật chuông" : "Unmute chime") : isVi ? "Tắt chuông" : "Mute chime"}
              aria-label={chimeMuted ? (isVi ? "Bật chuông" : "Unmute chime") : isVi ? "Tắt chuông" : "Mute chime"}
              className="flex size-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-ink"
            >
              {chimeMuted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
            </button>
            <button
              type="button"
              onClick={() => setPayload(null)}
              aria-label={isVi ? "Đóng" : "Close"}
              className="flex size-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-ink"
            >
              <X className="size-4" />
            </button>
          </div>

          <h2 className="flex items-center gap-2 pr-20 text-base font-semibold text-ink">
            <AiRobotAvatar size={42} mood="success"/>
            {isVi ? "Tổng kết phiên" : "Session recap"}
          </h2>
          <p role="status" className="mt-2 text-sm text-ink-soft">{isVi?"GateBot · Phiên đã kết thúc. Nếu có thể, hãy đứng dậy và đi vài bước trong 30 giây nhé.":"GateBot · Session complete. If you can, stand up and walk for 30 seconds."}</p>
          <p className="mt-3 text-base font-medium text-ink [overflow-wrap:anywhere]">
            {task?.title ?? payload.taskTitle ?? (isVi ? "Tập trung tự do" : "Free focus")}
          </p>
          {relay && (
            <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-ink">
              <Timer className="size-4 shrink-0 text-accent" />
              {isVi ? `Đã ghi nhận ${relay.sessionCreditedMinutes} phút trong phiên` : `${relay.sessionCreditedMinutes} minutes credited this session`}
            </p>
          )}
          {reached && (
            <div className="mt-3 grid gap-2 rounded-xl bg-success-soft p-3 text-sm text-success">
              <p>{isVi ? `Đã đủ thời gian · ${task.focusDone}/${task.focusRequired} phút` : `Goal reached · ${task.focusDone}/${task.focusRequired} min`}</p>
              {completionId ? (
                <Button type="button" disabled={relayPending} onClick={confirmDone} className="min-h-11 h-auto whitespace-normal">
                  {isVi ? "Xác nhận đã xong việc" : "Mark task complete"}
                </Button>
              ) : !task.isCompleted ? (
                <Link className="underline" href={task.inTodayPlan ? "/planner" : "/tasks"} onClick={() => setPayload(null)}>
                  {isVi ? "Xem điều kiện hoàn thành" : "Review completion requirements"}
                </Link>
              ) : <p>{isVi ? "Đã hoàn thành" : "Completed"}</p>}
            </div>
          )}

          {effortRecap ? (
            <section
              aria-label={isVi ? "Tổng kết nỗ lực" : "Effort recap"}
              className="mt-3 rounded-2xl border border-accent/30 bg-accent-soft/45 p-3.5 text-left"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold uppercase tracking-[0.08em] text-accent">
                    {isVi ? "Tổng kết nỗ lực" : "Effort recap"}
                  </p>
                </div>
                <span className="shrink-0 rounded-full border border-accent/30 bg-surface px-2 py-0.5 text-[13px] font-semibold text-accent tabular-nums">
                  {effortRecap.percent}%
                </span>
              </div>
              <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft tabular-nums">
                {isVi
                  ? `Đã ghi nhận ${effortRecap.focusDone}/${effortRecap.focusRequired} phút · Còn thiếu ${effortRecap.remainingMinutes} phút`
                  : `${effortRecap.focusDone}/${effortRecap.focusRequired} minutes credited · ${effortRecap.remainingMinutes} left`}
              </p>
              <div
                role="progressbar"
                aria-label={isVi ? "Tiến độ nỗ lực của nhiệm vụ" : "Task effort progress"}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={effortRecap.percent}
                className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface"
              >
                <div
                  className="h-full rounded-full bg-accent"
                  style={{ width: `${effortRecap.percent}%` }}
                />
              </div>
              {relay && effortRecap.remainingMinutes < relay.minValidMinutes && (
                <p className="mt-2 text-sm text-ink-soft">
                  {isVi ? `Phiên hợp lệ cần ít nhất ${relay.minValidMinutes} phút.` : `A valid session needs at least ${relay.minValidMinutes} minutes.`}
                </p>
              )}
            </section>
          ) : null}

          <section
            aria-label={isVi ? "Nối phiên" : "Focus Relay"}
            className="mt-4 rounded-2xl border border-line bg-surface-2/50 p-3.5 text-left"
          >
            <div className="flex items-center gap-1.5">
              <ArrowRight className="size-3.5 shrink-0 text-accent" aria-hidden />
              <p className="text-[13px] font-semibold text-ink">
                {isVi ? "Chọn bước tiếp theo" : "Focus Relay — choose the next step"}
              </p>
            </div>
            <p className="mt-0.5 text-[13px] leading-relaxed text-muted">
              {isVi
                ? "Nhiệm vụ chỉ hoàn thành khi bạn tự đánh dấu. Tiến độ và XP vẫn do máy chủ xác thực."
                : "Tasks only complete when you mark them done. Progress and XP stay server-verified."}
            </p>

            {relay && !relayLoading && stop?.task && stop.left>0 && stop.task!==nextRelayAction?.taskId && (
              <button type="button" disabled={relayPending} className="mt-3 flex w-full items-center gap-2 rounded-xl bg-accent-soft p-3 text-left text-sm font-semibold text-accent"
                onClick={()=>startRelayTask(stop.task!,Math.min(25,stop.left))}>
                <ArrowRight className="size-4 shrink-0"/> Roadmap · {stop.title} · {Math.min(25,stop.left)} min
              </button>
            )}
            {relayLoading ? (
              <p
                role="status"
                aria-live="polite"
                className="mt-2.5 flex items-center gap-1.5 text-[11.5px] text-muted"
              >
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
                {isVi ? "Đang đồng bộ…" : "Loading verified progress…"}
              </p>
            ) : relayVm ? (
              <div className="mt-2.5 grid gap-2">
                {currentRelayAction ? (
                  <button
                    type="button"
                    disabled={relayPending}
                    onClick={() =>
                      startRelayTask(
                        currentRelayAction.taskId,
                        currentRelayAction.minutes,
                      )
                    }
                    className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-accent/35 bg-accent-soft/60 px-3 py-2 text-left text-[13px] font-semibold text-accent transition-colors hover:bg-accent hover:text-accent-ink disabled:opacity-60"
                  >
                    <Play className="size-4 shrink-0 fill-current" aria-hidden />
                    {isVi ? `Tập trung thêm ${currentRelayAction.minutes} phút` : `Focus for another ${currentRelayAction.minutes} minutes`}
                  </button>
                ) : null}

                {nextRelayAction ? (
                  <button
                    type="button"
                    disabled={relayPending}
                    onClick={() =>
                      startRelayTask(nextRelayAction.taskId, nextRelayAction.minutes)
                    }
                    className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-left text-[13px] font-medium text-ink transition-colors hover:border-accent/45 hover:text-accent disabled:opacity-60"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <ArrowRight className="size-3.5 shrink-0 text-accent" aria-hidden />
                      <span className="[overflow-wrap:anywhere]">
                        {isVi
                          ? `Bắt đầu việc kế tiếp "${nextRelayAction.taskTitle}"`
                          : `Start next queued task "${nextRelayAction.taskTitle}"`}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[13px] text-muted tabular-nums">
                      {nextRelayAction.minutes}m
                    </span>
                  </button>
                ) : null}

                <button
                  type="button"
                  disabled={relayPending}
                  onClick={() => startRelayBreak(relayBreakMinutes)}
                  className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-left text-[13px] font-medium text-ink-soft transition-colors hover:border-success/45 hover:text-success"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Coffee className="size-3.5 shrink-0 text-success" aria-hidden />
                    <span>
                      {isVi
                        ? `Nghỉ ngắn ${relayBreakMinutes} phút`
                        : `Take a ${relayBreakMinutes}-minute break`}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-[13px] text-muted tabular-nums">
                    {relayBreakMinutes}m
                  </span>
                </button>
              </div>
            ) : (
              <div className="mt-2.5 grid gap-2">
                <p role="status" className="text-sm text-ink">{isVi ? "Chưa đồng bộ được tiến độ." : "Progress could not be synced."}</p>
                <Button type="button" onClick={() => setRetry((n) => n + 1)}>{isVi ? "Thử lại" : "Retry"}</Button>
                <Link
                  href="/focus"
                  onClick={() => setPayload(null)}
                  className={cn(
                    buttonVariants({ variant: "outline", size: "sm" }),
                    "min-h-11 justify-between",
                  )}
                >
                  <span>{isVi ? "Mở trang Tập trung" : "Open Focus for the next step"}</span>
                  <ArrowRight className="size-3.5" aria-hidden />
                </Link>
                <button
                  type="button"
                  onClick={() => startRelayBreak(5)}
                  className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-left text-[13px] font-medium text-ink-soft transition-colors hover:border-success/45 hover:text-success"
                >
                  <span className="flex items-center gap-2">
                    <Coffee className="size-3.5 text-success" aria-hidden />
                    {isVi ? "Nghỉ ngắn 5 phút" : "Take a 5-minute break"}
                  </span>
                  <Wind className="size-3.5 text-accent" aria-hidden />
                </button>
              </div>
            )}
          </section>

          {/* Post-session motivation nudge: 30 seconds back on why this matters */}
          <MotivationBreakCard isVi={isVi} />

          {/* Visual Boss Slash Hit Banner */}
          {bossHit ? (
            <div
              className={cn(
                "mt-3 flex items-center gap-3 rounded-2xl border p-3",
                bossHit.isCrit
                  ? "border-amber-400/50 bg-amber-500/15"
                  : "border-danger/35 bg-danger/10",
              )}
            >
              <div className="relative size-11 shrink-0 overflow-hidden rounded-full border border-danger/45 bg-surface animate-bounce">
                <Image
                  src="/rank/boss.jpg"
                  alt="Season Boss"
                  fill
                  sizes="44px"
                  unoptimized
                  className="object-cover object-[68%_38%]"
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-[11.5px] font-bold text-ink">
                  <Swords className="size-3.5 text-danger" />
                  {bossHit.isCrit
                    ? isVi
                      ? `CHÍ MẠNG TRÙM MÙA! -${bossHit.damage} HP`
                      : `BOSS CRITICAL HIT! -${bossHit.damage} HP`
                    : isVi
                      ? `Đòn đánh Trùm Mùa: -${bossHit.damage} HP`
                      : `Season Boss Hit: -${bossHit.damage} HP`}
                </p>
                <p className="mt-0.5 text-[13px] text-ink-soft tabular-nums">
                  {isVi
                    ? `Rơi +${bossHit.coins} xu cho Phòng GateBuddy · Combo ${bossHit.comboCount}`
                    : `Looted +${bossHit.coins} coins for GateBuddy Room · Combo ${bossHit.comboCount}`}
                </p>
              </div>
            </div>
          ) : null}
        </div>

        <div className="px-6 py-5">
          <p className="text-[13px] font-medium text-ink">
            {isVi ? "Mức độ tập trung của bạn thế nào?" : "How was your focus depth?"}
          </p>
          <div className="mt-2.5 grid grid-cols-3 gap-2">
            {(
              [
                { id: "deep", Icon: Flame, label: isVi ? "Sâu" : "Deep" },
                { id: "steady", Icon: ThumbsUp, label: isVi ? "Ổn định" : "Steady" },
                { id: "distracted", Icon: Meh, label: isVi ? "Xao nhãng" : "Distracted" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={quality === opt.id}
                onClick={() => pickQuality(opt.id)}
                className={cn(
                  "flex flex-col items-center gap-1 rounded-xl border py-2.5 text-[13px] font-medium transition-all active:scale-95",
                  quality === opt.id
                    ? "border-accent bg-accent-soft text-accent"
                    : "border-line bg-surface-2/60 text-ink-soft hover:border-accent/40",
                )}
              >
                <opt.Icon className="size-5" aria-hidden="true" />
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
          {quality ? (
            <p className="mt-2 flex items-center justify-center gap-1 text-center text-[13px] font-medium text-success">
              <CheckCircle2 className="size-3.5" aria-hidden="true" />
              {isVi ? "Đã ghi nhận độ sâu phiên tập trung này" : "Session focus depth logged"}
            </p>
          ) : null}


          <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
            <Link
              href="/relax"
              onClick={() => setPayload(null)}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <Wind className="size-3.5 text-accent" />
              {isVi ? "Nghỉ 5p (Xả hơi)" : "5m Chill break"}
            </Link>
            <Button type="button" variant="accent" size="sm" onClick={() => setPayload(null)}>
              <Flame className="size-3.5" />
              {isVi ? "Đóng" : "Close"}
            </Button>
          </div>
        </div>
    </DialogShell>
  );
}
