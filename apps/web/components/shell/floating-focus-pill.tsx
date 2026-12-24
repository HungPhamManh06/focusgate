"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Pause,
  PictureInPicture2,
  Play,
  Timer,
  Wind,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/i18n/language-provider";
import { DEBRIEF_STORAGE_KEY } from "@/components/domain/session-debrief-modal";
import { broadcastFocusGateSync, LIVE_SYNC_CHANNEL } from "@/components/shell/live-sync-heartbeat";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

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

type DocumentPiPWindow = Window & {
  documentPictureInPicture?: {
    requestWindow: (opts: { width: number; height: number }) => Promise<Window>;
  };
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
  const [pipSupported, setPipSupported] = useState(false);
  const [busyAction, setBusyAction] = useState<"pause" | "complete" | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(true);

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
    setPipSupported(
      typeof window !== "undefined" &&
        Boolean((window as DocumentPiPWindow).documentPictureInPicture),
    );
  }, []);

  useEffect(() => {
    if (pathname === "/focus") return;
    let cancelled = false;

    const load = async () => {
      try {
        const res = await fetch("/api/agent/focus-session", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          active: boolean;
          session?: ActiveSessionPayload | null;
        };
        if (cancelled) return;
        if (data.active && data.session) {
          setSession(data.session);
          setElapsedSec(computeElapsedSeconds(data.session));
        } else {
          setSession(null);
        }
      } catch {
        // Ignore transient network errors
      }
    };

    void load();
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 8_000);
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    let ch: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        ch = new BroadcastChannel(LIVE_SYNC_CHANNEL);
        ch.onmessage = () => void load();
      } catch {
        ch = null;
      }
    }
    return () => {
      cancelled = true;
      window.clearInterval(poll);
      window.removeEventListener("focus", onFocus);
      ch?.close();
    };
  }, [pathname]);

  useEffect(() => {
    if (!session || session.status === "paused") return;
    const tick = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(tick);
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

  if (pathname === "/focus") return null;

  if (!session) {
    if (dockCollapsed) {
      return (
        <button
          type="button"
          onClick={toggleDockCollapsed}
          title={isVi ? "Mở nhanh Focus 15m/25m/45m" : "Expand quick Focus presets"}
          aria-label={isVi ? "Mở thanh Focus nhanh" : "Expand quick Focus dock"}
          className="fixed bottom-5 right-5 z-30 hidden size-10 items-center justify-center rounded-full border border-line bg-surface/94 text-accent shadow-lift backdrop-blur-md transition-colors hover:border-accent/50 hover:bg-accent-soft/40 lg:inline-flex"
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
    if (!session || busyAction) return;
    setBusyAction("complete");
    try {
      const res = await fetch("/api/agent/focus-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "complete", sessionId: session.id }),
      });
      if (!res.ok) {
        toast.push("error", isVi ? "Không thể hoàn thành phiên." : "Could not complete session.");
        return;
      }
      try {
        window.sessionStorage.setItem(
          DEBRIEF_STORAGE_KEY,
          JSON.stringify({
            sessionId: session.id,
            taskTitle: session.taskTitle ?? null,
            minutes: Math.max(1, Math.round(elapsedSec / 60)),
            completedAt: Date.now(),
          }),
        );
      } catch {
        // Ignore storage errors
      }
      setSession(null);
      broadcastFocusGateSync();
      toast.push("success", isVi ? "Đã hoàn thành phiên tập trung." : "Focus session completed.");
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  async function openPictureInPicture() {
    const pip = (window as DocumentPiPWindow).documentPictureInPicture;
    if (!pip || !session) return;
    try {
      const pipWin = await pip.requestWindow({ width: 310, height: 156 });
      const doc = pipWin.document;
      const accentHex =
        getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#86efac";
      doc.body.style.margin = "0";
      doc.body.style.background = "#101214";
      doc.body.style.color = "#f5f5f4";
      doc.body.style.fontFamily = "system-ui, -apple-system, sans-serif";
      doc.body.style.display = "flex";
      doc.body.style.flexDirection = "column";
      doc.body.style.justifyContent = "space-between";
      doc.body.style.padding = "12px 14px";
      doc.body.style.boxSizing = "border-box";
      doc.body.style.height = "100vh";
      doc.body.style.userSelect = "none";

      const titleEl = doc.createElement("div");
      titleEl.textContent = session.taskTitle || (isVi ? "Đang tập trung" : "Focusing");
      titleEl.style.fontSize = "12px";
      titleEl.style.fontWeight = "600";
      titleEl.style.opacity = "0.82";
      titleEl.style.overflow = "hidden";
      titleEl.style.textOverflow = "ellipsis";
      titleEl.style.whiteSpace = "nowrap";

      const clockEl = doc.createElement("div");
      clockEl.style.fontSize = "38px";
      clockEl.style.fontWeight = "700";
      clockEl.style.lineHeight = "1.05";
      clockEl.style.fontVariantNumeric = "tabular-nums";
      let localSec = elapsedSec;
      let localPaused = isPaused;
      const renderClock = () => {
        const displaySec = isOpenEnded ? localSec : Math.max(0, totalSec - localSec);
        clockEl.textContent = formatClock(displaySec);
      };
      renderClock();

      const trackEl = doc.createElement("div");
      trackEl.style.height = "4px";
      trackEl.style.borderRadius = "999px";
      trackEl.style.background = "rgba(255,255,255,0.12)";
      trackEl.style.overflow = "hidden";
      const barEl = doc.createElement("div");
      barEl.style.height = "100%";
      barEl.style.background = accentHex;
      barEl.style.width = `${Math.min(100, Math.round((localSec / totalSec) * 100))}%`;
      trackEl.appendChild(barEl);

      const controlsEl = doc.createElement("div");
      controlsEl.style.display = "flex";
      controlsEl.style.gap = "8px";
      controlsEl.style.marginTop = "6px";

      const pauseBtn = doc.createElement("button");
      pauseBtn.type = "button";
      pauseBtn.textContent = localPaused
        ? isVi
          ? "Tiếp tục"
          : "Resume"
        : isVi
          ? "Tạm dừng"
          : "Pause";
      pauseBtn.style.cssText =
        "flex:1;border-radius:999px;border:1px solid rgba(255,255,255,0.2);background:rgba(255,255,255,0.08);color:#fff;padding:5px 10px;font-size:11.5px;font-weight:600;cursor:pointer;";
      pauseBtn.onclick = () => {
        localPaused = !localPaused;
        pauseBtn.textContent = localPaused
          ? isVi
            ? "Tiếp tục"
            : "Resume"
          : isVi
            ? "Tạm dừng"
            : "Pause";
        void togglePause();
      };

      const doneBtn = doc.createElement("button");
      doneBtn.type = "button";
      doneBtn.textContent = isVi ? "Xong phiên" : "Complete";
      doneBtn.style.cssText = `flex:1;border-radius:999px;border:none;background:${accentHex};color:#08120c;padding:5px 10px;font-size:11.5px;font-weight:700;cursor:pointer;`;
      doneBtn.onclick = () => {
        void quickComplete();
        pipWin.close();
      };

      controlsEl.appendChild(pauseBtn);
      controlsEl.appendChild(doneBtn);

      doc.body.appendChild(titleEl);
      doc.body.appendChild(clockEl);
      doc.body.appendChild(trackEl);
      doc.body.appendChild(controlsEl);

      const timer = pipWin.setInterval(() => {
        if (!localPaused) {
          localSec += 1;
          renderClock();
          if (!isOpenEnded) {
            barEl.style.width = `${Math.min(100, Math.round((localSec / totalSec) * 100))}%`;
          }
        }
      }, 1000);
      pipWin.addEventListener("pagehide", () => pipWin.clearInterval(timer));
    } catch {
      // User dismissed or browser blocked PiP
    }
  }

  return (
    <div className="fixed bottom-[calc(env(safe-area-inset-bottom)+68px)] right-3 z-40 lg:bottom-5 lg:right-5">
      <div className="fg-animate-in relative flex items-center gap-1.5 overflow-hidden rounded-full border border-line/90 bg-surface/85 py-1.5 pl-3 pr-2.5 shadow-2xl ring-1 ring-inset ring-white/15 backdrop-blur-2xl sm:gap-2 sm:py-2">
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

        <Link href="/focus" className="min-w-0 pr-1">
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
          className="flex size-10 items-center justify-center rounded-full border border-line bg-surface-2 text-ink-soft transition-colors hover:border-accent/40 hover:text-accent disabled:opacity-50 pointer-coarse:size-11 sm:size-7 sm:pointer-coarse:size-11"
        >
          {isPaused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
        </button>

        <button
          type="button"
          onClick={quickComplete}
          disabled={busyAction !== null}
          title={isVi ? "Hoàn thành phiên" : "Complete session"}
          aria-label={isVi ? "Hoàn thành phiên" : "Complete session"}
          className="flex size-10 items-center justify-center rounded-full border border-success/35 bg-success-soft text-success transition-colors hover:bg-success hover:text-white disabled:opacity-50 pointer-coarse:size-11 sm:size-7 sm:pointer-coarse:size-11"
        >
          <Check className="size-3.5" strokeWidth={2.6} />
        </button>

        {pipSupported ? (
          <button
            type="button"
            onClick={openPictureInPicture}
            title={isVi ? "Mở cửa sổ nổi (PiP)" : "Open Picture-in-Picture"}
            aria-label={isVi ? "Mở cửa sổ nổi" : "Open Picture-in-Picture"}
            className="hidden size-7 items-center justify-center rounded-full border border-line bg-surface-2 text-muted transition-colors hover:border-accent/40 hover:text-accent pointer-coarse:size-11 sm:flex"
          >
            <PictureInPicture2 className="size-3.5" />
          </button>
        ) : null}

        <Link
          href="/focus"
          aria-label={isVi ? "Mở phòng tập trung" : "Open Focus Studio"}
          className="flex size-10 items-center justify-center rounded-full bg-accent text-accent-ink transition-transform hover:scale-105 pointer-coarse:size-11 sm:size-7 sm:pointer-coarse:size-11"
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
