"use client";

import { createPortal } from "react-dom";
import { completeFocusAction } from "@/lib/actions/focus";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  Pause,
  PictureInPicture2,
  Play,
  Timer,
  Wind,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocale } from "@/components/i18n/language-provider";
import { DEBRIEF_STORAGE_KEY } from "@/components/domain/session-debrief-modal";
import { broadcastFocusGateSync } from "@/components/shell/live-sync-heartbeat";
import { useFocusSessionSnapshot } from "@/lib/client/focus-session-sync";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import {
  isFocusPipSupported,
  openFocusPipWindow,
  type FocusPipController,
  type FocusPipSource,
} from "@/lib/client/focus-pip-window";

type ActiveSessionPayload = {
  id: string;
  status: string;
  mode?: string;
  startedAt: string;
  pausedAt?: string | null;
  pausedSeconds?: number;
  taskTitle?: string | null;
  plannedMinutes: number;
  remainingSeconds?: number;
};


function computeElapsedSeconds(session: ActiveSessionPayload): number {
  const startedMs = new Date(session.startedAt).getTime();
  if (!Number.isFinite(startedMs)) return 0;
  const refMs =
    session.status === "paused" && session.pausedAt
      ? new Date(session.pausedAt).getTime()
      : Date.now();
  return Math.max(
    0,
    Math.floor((refMs - startedMs) / 1000) - Math.max(0, session.pausedSeconds ?? 0),
  );
}

// Secondary controls stay dimmed on desktop until the pill is hovered or focused.
const PILL_BUTTON_REVEAL =
  "opacity-100 transition-all duration-150 active:scale-90 sm:opacity-75 sm:group-hover/pill:opacity-100 sm:group-focus-within/pill:opacity-100";

function buildPipSource(session: ActiveSessionPayload, isVi: boolean): FocusPipSource {
  return {
    title: session.taskTitle || (isVi ? "Đang tập trung" : "Focusing"),
    isVi,
    startedAtMs: new Date(session.startedAt).getTime(),
    plannedSeconds: Math.max(60, session.plannedMinutes * 60),
    status: session.status === "paused" ? "paused" : "running",
    pausedAtMs: session.pausedAt ? new Date(session.pausedAt).getTime() : null,
    pausedSeconds: session.pausedSeconds ?? 0,
    openEnded: session.mode === "open_ended",
  };
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function FloatingFocusPill() {
  const pathname = usePathname();
  const router = useRouter();
  const isVi = useLocale() === "vi";
  const toast = useToast();
  const [session, setSession] = useState<ActiveSessionPayload | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [clockSlot, setClockSlot] = useState<HTMLElement | null>(null);
  const completing = useRef(false);
  const [pipSupported, setPipSupported] = useState(false);
  const [busyAction, setBusyAction] = useState<"pause" | "complete" | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(true);
  const pipRef = useRef<FocusPipController | null>(null);
  const actionsRef = useRef<{ togglePause: () => void; quickComplete: () => void }>({
    togglePause: () => {},
    quickComplete: () => {},
  });

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("focusgate-quick-focus-collapsed");
      if (saved === "0") setDockCollapsed(false);
    } catch {
      // ignore
    }
  }, []);

  function toggleDockCollapsed() {
    setDockCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("focusgate-quick-focus-collapsed", next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  }

  useEffect(() => {
    setPipSupported(isFocusPipSupported());
    return () => {
      pipRef.current?.close();
      pipRef.current = null;
    };
  }, []);

  const remoteSession = useFocusSessionSnapshot();
  useEffect(() => {
    if (remoteSession === undefined) return;
    setSession(remoteSession);
    if (remoteSession) setElapsedSec(computeElapsedSeconds(remoteSession));
  }, [remoteSession]);

  useEffect(() => {
    if (!session || session.status === "paused") return;
    const syncClock = () => setElapsedSec(computeElapsedSeconds(session));
    const tick = window.setInterval(syncClock, 1000);
    document.addEventListener("visibilitychange", syncClock);
    window.addEventListener("focus", syncClock);
    return () => {
      window.clearInterval(tick);
      document.removeEventListener("visibilitychange", syncClock);
      window.removeEventListener("focus", syncClock);
    };
  }, [session]);

  // Keep the browser tab title updated with the live focus clock on every page outside /focus
  useEffect(() => {
    if (pathname === "/focus" || !session) return;
    const prevTitle = document.title;
    const paused = session.status === "paused";
    const label = paused
      ? isVi
        ? "Tạm dừng"
        : "Paused"
      : session.taskTitle || (isVi ? "Tập trung" : "Focusing");
    document.title = `${formatClock(elapsedSec)} · ${label} | FocusGate`;
    return () => {
      document.title = prevTitle;
    };
  }, [pathname, session, elapsedSec, isVi]);

  // The floating HUD reads the session timestamps on every tick and receives
  // every state change here, so pausing or completing from any surface keeps
  // the progress in sync instead of running its own stopwatch. This hook must
  // stay above the early returns so the hook order never changes.
  useEffect(() => {
    const pip = pipRef.current;
    if (!pip || pip.win.closed) return;
    if (session) pip.update(buildPipSource(session, isVi));
    else pip.close();
  });

  // The same ticking clock moves between Today and the floating controls.
  useEffect(() => {
    if (pathname !== "/" || !session?.id) return;
    const id = session.id;
    let observer: IntersectionObserver | undefined;
    function observeSlot() {
      const slot = document.getElementById("today-focus-clock");
      if (!slot || slot.dataset.session !== id) return;
      observer?.disconnect();
      observer = new IntersectionObserver(([entry]) => {
        setClockSlot(entry?.isIntersecting ? slot : null);
      });
      observer.observe(slot.parentElement ?? slot);
    }
    observeSlot();
    window.addEventListener("focusgate:today-clock-ready", observeSlot);
    return () => {
      window.removeEventListener("focusgate:today-clock-ready", observeSlot);
      observer?.disconnect();
      setClockSlot(null);
    };
  }, [pathname, session?.id]);

  if (pathname === "/focus") return null;

  if (!session) {
    if (pathname === "/") return null;
    if (dockCollapsed) {
      return (
        <button
          type="button"
          onClick={toggleDockCollapsed}
          title={isVi ? "Mở nhanh Focus 15m/25m/45m" : "Expand quick Focus presets"}
          aria-label={isVi ? "Mở thanh Focus nhanh" : "Expand quick Focus dock"}
          className="fixed bottom-5 right-5 z-30 hidden size-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface/94 text-accent shadow-lift backdrop-blur-md transition-colors hover:border-accent/50 hover:bg-accent-soft/40 lg:inline-flex"
        >
          <Timer className="size-4" />
        </button>
      );
    }
    return (
      <div className="fixed bottom-5 right-5 z-30 hidden items-center gap-1 rounded-full border border-line bg-surface/94 p-1 shadow-lift backdrop-blur-md lg:inline-flex">
        <span className="flex items-center gap-1 pl-2 pr-1 text-[11px] font-semibold text-muted">
          <Timer className="size-3 text-accent" />
          {isVi ? "Focus:" : "Focus:"}
        </span>
        {[15, 25, 45].map((m) => (
          <Link
            key={m}
            href={`/focus?preset=${m}`}
            className="rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold text-ink-soft transition-colors hover:bg-accent hover:text-accent-ink tabular-nums"
          >
            {m}m
          </Link>
        ))}
        <span aria-hidden="true" className="mx-0.5 h-3.5 w-px bg-line" />
        <Link
          href="/relax"
          title={isVi ? "Trạm xả hơi" : "Chill Lounge"}
          aria-label={isVi ? "Trạm xả hơi" : "Chill Lounge"}
          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-ink-soft transition-colors hover:bg-accent-soft hover:text-accent"
        >
          <Wind className="size-3" />
          <span>{isVi ? "Xả hơi" : "Chill"}</span>
        </Link>
        <button
          type="button"
          onClick={toggleDockCollapsed}
          title={isVi ? "Thu gọn thanh Focus nhanh" : "Collapse quick Focus dock"}
          aria-label={isVi ? "Thu gọn thanh Focus nhanh" : "Collapse quick Focus dock"}
          className="flex size-5 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <ChevronRight className="size-3" />
        </button>
      </div>
    );
  }

  const isPaused = session.status === "paused";
  const isOpenEnded = session.mode === "open_ended";
  const totalSec = Math.max(60, session.plannedMinutes * 60);
  const progress = isOpenEnded
    ? Math.max(0.05, Math.min(1, (elapsedSec % 3600) / 3600))
    : Math.max(0, Math.min(1, elapsedSec / totalSec));
  const radius = 11;
  const circ = 2 * Math.PI * radius;

  async function togglePause() {
    if (!session || busyAction) return;
    const nextAction = isPaused ? "resume" : "pause";
    setBusyAction("pause");
    const prev = session;
    setSession({
      ...session,
      status: isPaused ? "running" : "paused",
      pausedAt: isPaused ? null : new Date().toISOString(),
    });
    try {
      const res = await fetch("/api/agent/focus-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: nextAction, sessionId: session.id }),
      });
      if (!res.ok) {
        setSession(prev);
        toast.push("error", isVi ? "Không thể cập nhật phiên." : "Could not update session.");
      } else {
        broadcastFocusGateSync();
      }
    } catch {
      setSession(prev);
    } finally {
      setBusyAction(null);
    }
  }

  async function quickComplete() {
    if (!session || busyAction || completing.current) return;
    completing.current = true;
    setBusyAction("complete");
    try {
      const { verification } = await completeFocusAction(session.id);
      if (!verification || verification.sessionId !== session.id) throw new Error("Unverified");
      if (verification.isValid && !verification.idempotent && verification.creditedMinutes > 0) {
        try {
          window.sessionStorage.setItem(DEBRIEF_STORAGE_KEY, JSON.stringify({
            sessionId: session.id,
            taskTitle: session.taskTitle ?? null,
            minutes: verification.creditedMinutes,
            coinsEarned: verification.coinsEarned,
            coinBalance: verification.coinBalance,
            completedAt: Date.now(),
          }));
        } catch {
          // Storage can be disabled. The server already saved the session.
        }
        router.push("/focus");
      }
      setSession(null);
      toast.push("success", isVi
        ? `Đã ghi nhận ${verification.creditedMinutes} phút.`
        : `Verified ${verification.creditedMinutes} min.`);
    } catch {
      toast.push("error", isVi ? "Chưa xác nhận được phiên. Hãy kiểm tra lại trong Tập trung." : "Session unconfirmed. Check Focus.");
    } finally {
      broadcastFocusGateSync();
      completing.current = false;
      setBusyAction(null);
    }
  }

  async function openPictureInPicture() {
    if (!session || pipRef.current) return;
    const source = buildPipSource(session, isVi);
    if (!isFocusPipSupported()) return;
    try {
      const controller = await openFocusPipWindow({
        source,
        finishLabel: isVi ? "Xong phiên" : "Complete",
        onTogglePause: () => actionsRef.current.togglePause(),
        onFinish: () => actionsRef.current.quickComplete(),
        onClosed: () => {
          pipRef.current = null;
        },
      });
      if (!controller) return;
      pipRef.current = controller;
      if (session) controller.update(buildPipSource(session, isVi));
    } catch {
      // User dismissed or browser blocked PiP
    }
  }

  actionsRef.current = { togglePause, quickComplete };

  if (pathname === "/" && clockSlot?.dataset.session === session.id) {
    return createPortal(<span role="timer" className="font-mono tabular-nums">{formatClock(elapsedSec)}</span>, clockSlot);
  }

  return (
    <div data-focus-island="" className="group/pill fixed bottom-[calc(env(safe-area-inset-bottom)+76px)] right-3 z-30 max-w-[calc(100vw-1.5rem)] lg:bottom-5 lg:right-5">
      <div
        className={cn(
          "fg-animate-in relative flex items-center gap-1.5 overflow-hidden rounded-full border border-line/90 bg-surface/85 py-1.5 pl-3 pr-2.5 shadow-2xl ring-1 ring-inset ring-white/15 backdrop-blur-2xl transition-transform duration-200 ease-out group-hover/pill:-translate-y-0.5 group-active/pill:scale-[0.98] sm:gap-2 sm:py-2",
        )}
      >
        <div className="relative flex size-7 shrink-0 items-center justify-center">
          <svg className="size-7 -rotate-90" viewBox="0 0 28 28" aria-hidden>
            <circle
              cx="14"
              cy="14"
              r={radius}
              fill="none"
              stroke="var(--line)"
              strokeWidth="2.5"
            />
            <circle
              cx="14"
              cy="14"
              r={radius}
              fill="none"
              stroke={isPaused ? "#d97706" : "var(--accent)"}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray={circ}
              strokeDashoffset={circ * (1 - progress)}
            />
          </svg>
          <Timer className="absolute size-3 text-accent" />
        </div>

        <Link href="/focus" className="flex min-h-11 min-w-0 flex-col justify-center pr-1">
          <div className="flex items-center gap-1.5">
            <span
              className={cn(
                "size-1.5 rounded-full",
                isPaused ? "bg-warning" : "animate-pulse bg-success",
              )}
            />
            <span className="font-mono text-[13.5px] font-semibold tabular-nums text-ink">
              {formatClock(elapsedSec)}
            </span>
          </div>
          <p className="max-w-[86px] truncate text-[11px] text-muted sm:max-w-[130px]">
            {session.taskTitle || (isVi ? "Đang tập trung" : "Active focus")}
          </p>
        </Link>

        <button
          type="button"
          onClick={togglePause}
          disabled={busyAction !== null}
          title={isPaused ? (isVi ? "Tiếp tục" : "Resume") : isVi ? "Tạm dừng" : "Pause"}
          aria-label={isPaused ? (isVi ? "Tiếp tục" : "Resume") : isVi ? "Tạm dừng" : "Pause"}
          className={cn(
            "flex size-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface-2 text-ink-soft hover:border-accent/40 hover:text-accent disabled:opacity-50",
            PILL_BUTTON_REVEAL,
          )}
        >
          {isPaused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
        </button>

        <button
          type="button"
          onClick={quickComplete}
          disabled={busyAction !== null}
          title={isVi ? "Hoàn thành phiên" : "Complete session"}
          aria-label={isVi ? "Hoàn thành phiên" : "Complete session"}
          className={cn(
            "flex size-11 shrink-0 items-center justify-center rounded-full border border-success/35 bg-success-soft text-success hover:bg-success hover:text-white disabled:opacity-50",
            PILL_BUTTON_REVEAL,
          )}
        >
          <Check className="size-3.5" strokeWidth={2.6} />
        </button>

        {pipSupported ? (
          <button
            type="button"
            onClick={openPictureInPicture}
            title={isVi ? "Mở cửa sổ nổi (PiP)" : "Open Picture-in-Picture"}
            aria-label={isVi ? "Mở cửa sổ nổi" : "Open Picture-in-Picture"}
            className={cn(
              "hidden size-7 items-center justify-center rounded-full border border-line bg-surface-2 text-muted hover:border-accent/40 hover:text-accent pointer-coarse:size-11 sm:flex",
              PILL_BUTTON_REVEAL,
            )}
          >
            <PictureInPicture2 className="size-3.5" />
          </button>
        ) : null}

        <Link
          href="/focus"
          aria-label={isVi ? "Mở phòng tập trung" : "Open Focus Studio"}
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink transition-transform hover:scale-105 active:scale-90"
        >
          <ArrowUpRight className="size-3.5" />
        </Link>

        {/* Bottom mini session progress hairline */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-3 bottom-0 h-[2px] overflow-hidden rounded-full bg-line/40"
        >
          <span
            className={cn(
              "block h-full rounded-full transition-[width] duration-700 ease-out",
              isPaused ? "bg-warning" : "bg-accent",
            )}
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </span>
      </div>
    </div>
  );
}
