"use client";

import { useEffect, useState } from "react";
import { useLocale } from "@/components/i18n/language-provider";
import { cn } from "@/lib/utils";

import { useFocusSessionSnapshot, type FocusSessionSnapshot as ActiveSessionPayload } from "@/lib/client/focus-session-sync";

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

export function FocusHeaderRibbon() {
  const isVi = useLocale() === "vi";
  const session = useFocusSessionSnapshot() ?? null;
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (session) setElapsedSec(computeElapsedSeconds(session));
  }, [session]);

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

  // FocusGate 22.0: Dynamic Focus Tab Favicon Ring
  const faviconBucket = session
    ? Math.floor(
        (session.mode === "open_ended"
          ? ((elapsedSec % 3600) / 3600) * 20
          : (elapsedSec / Math.max(60, session.plannedMinutes * 60)) * 20),
      )
    : -1;
  const faviconStatus = session?.status ?? "idle";

  useEffect(() => {
    if (typeof document === "undefined") return;
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    if (faviconBucket < 0) {
      if (link.dataset.fgDynamic === "1") {
        link.href = "/icon.svg";
        delete link.dataset.fgDynamic;
      }
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const pct = Math.max(0.05, Math.min(1, faviconBucket / 20));
    const color =
      faviconStatus === "paused"
        ? "#f59e0b"
        : pct >= 1
          ? "#10b981"
          : "#e11d48";

    ctx.fillStyle = "#15161b";
    ctx.beginPath();
    ctx.arc(16, 16, 15, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(16, 16, 11, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(16, 16, 11, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
    ctx.stroke();

    // Keep the gate visible inside the progress ring.
    ctx.save();
    ctx.translate(7, 7);
    ctx.scale(0.18, 0.18);
    ctx.fillStyle = "#fcfbf8";
    ctx.fill(new Path2D("M17 80V47a33 33 0 0 1 66 0v33H66V47a16 16 0 0 0-32 0v33Z"));
    ctx.fillStyle = "#ff6153";
    ctx.beginPath();
    ctx.arc(50, 51, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    link.dataset.fgDynamic = "1";
    link.href = canvas.toDataURL("image/png");
  }, [faviconBucket, faviconStatus]);

  if (!session) return null;

  const isPaused = session.status === "paused";
  const isOpenEnded = session.mode === "open_ended";
  const totalSec = Math.max(60, session.plannedMinutes * 60);
  const progressPct = isOpenEnded
    ? Math.max(4, Math.min(100, ((elapsedSec % 3600) / 3600) * 100))
    : Math.max(2, Math.min(100, (elapsedSec / totalSec) * 100));

  return (
    <div
      role="progressbar"
      aria-label={
        isPaused
          ? isVi
            ? "Phiên tập trung đang tạm dừng"
            : "Focus session paused"
          : isVi
            ? "Tiến độ phiên tập trung đang chạy"
            : "Active focus session progress"
      }
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progressPct)}
      data-session-progress=""
      className="pointer-events-none fixed left-0 right-0 top-0 z-[60] h-[2.5px] bg-ink/8"
    >
      <div
        className={cn(
          "h-full transition-[width] duration-700 ease-out",
          isPaused
            ? "bg-gradient-to-r from-amber-500 via-amber-400 to-amber-300 shadow-[0_0_8px_rgba(245,158,11,0.55)]"
            : "bg-gradient-to-r from-accent via-accent to-rose-400 shadow-[0_0_10px_var(--accent)]",
        )}
        style={{ width: `${progressPct.toFixed(2)}%` }}
      />
    </div>
  );
}
