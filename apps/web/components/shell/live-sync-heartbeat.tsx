"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

export const LIVE_SYNC_CHANNEL = "focusgate-live-sync";
const STALE_THRESHOLD_MS = 5_000;
const VISIBLE_POLL_MS = 12_000;

export function broadcastFocusGateSync() {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return;
  try {
    const ch = new BroadcastChannel(LIVE_SYNC_CHANNEL);
    ch.postMessage({ ts: Date.now() });
    ch.close();
  } catch {
    // Ignore unsupported BroadcastChannel contexts
  }
}

/**
 * FocusGate v88.0 (Personal Life OS Phase 1):
 * 1. Refreshes active Web route immediately upon returning from another app/phone (> 5s away).
 * 2. Watches remote focus-session state every 12s while visible so starting/pausing/completing
 *    a sprint on Android updates the open PC Web tab automatically without pressing F5.
 * 3. Syncs across open browser tabs instantaneously via BroadcastChannel.
 */
export function LiveSyncHeartbeat() {
  const router = useRouter();
  const hiddenAtRef = useRef<number | null>(null);
  const lastSessionSigRef = useRef<string | null>(null);

  useEffect(() => {
    const checkReturnRefresh = () => {
      if (hiddenAtRef.current !== null) {
        const awayMs = Date.now() - hiddenAtRef.current;
        hiddenAtRef.current = null;
        if (awayMs >= STALE_THRESHOLD_MS && navigator.onLine) {
          router.refresh();
        }
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        hiddenAtRef.current = Date.now();
        return;
      }
      if (document.visibilityState === "visible") {
        checkReturnRefresh();
      }
    };

    const onWindowBlur = () => {
      if (hiddenAtRef.current === null) {
        hiddenAtRef.current = Date.now();
      }
    };

    const pollRemoteState = async () => {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      try {
        const res = await fetch("/api/agent/focus-session", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as {
          active: boolean;
          session?: { id: string; status: string } | null;
        };
        const nextSig = data.active && data.session
          ? `${data.session.id}:${data.session.status}`
          : "idle";
        if (lastSessionSigRef.current !== null && lastSessionSigRef.current !== nextSig) {
          lastSessionSigRef.current = nextSig;
          router.refresh();
        } else {
          lastSessionSigRef.current = nextSig;
        }
      } catch {
        // Ignore transient offline/network errors
      }
    };

    void pollRemoteState();
    const pollTimer = window.setInterval(() => void pollRemoteState(), VISIBLE_POLL_MS);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        channel = new BroadcastChannel(LIVE_SYNC_CHANNEL);
        channel.onmessage = () => {
          router.refresh();
        };
      } catch {
        channel = null;
      }
    }

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("blur", onWindowBlur);
    window.addEventListener("focus", checkReturnRefresh);
    return () => {
      window.clearInterval(pollTimer);
      channel?.close();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("focus", checkReturnRefresh);
    };
  }, [router]);

  return null;
}
