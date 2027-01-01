"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { useFocusSessionSnapshot } from "@/lib/client/focus-session-sync";

export { broadcastFocusGateSync } from "@/lib/client/focus-session-sync";
export { LIVE_SYNC_CHANNEL } from "@/lib/client/focus-session-sync";

/** Refresh server-rendered content on actual session changes or after a long absence. */
export function LiveSyncHeartbeat() {
  const router = useRouter();
  const session = useFocusSessionSnapshot();
  const lastStatus = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (session === undefined) return;
    const status = session ? `${session.id}:${session.status}:${session.plannedMinutes}` : "idle";
    if (lastStatus.current !== undefined && lastStatus.current !== status) router.refresh();
    lastStatus.current = status;
  }, [session, router]);

  useEffect(() => {
    let hiddenAt: number | null = document.hidden ? Date.now() : null;
    const onVisibility = () => {
      if (document.hidden) {
        hiddenAt = Date.now();
      } else if (hiddenAt !== null) {
        const awayMs = Date.now() - hiddenAt;
        hiddenAt = null;
        if (awayMs >= 60_000 && navigator.onLine) router.refresh();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [router]);

  return null;
}
