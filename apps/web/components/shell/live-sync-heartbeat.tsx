"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

const STALE_THRESHOLD_MS = 45_000;

/**
 * FocusGate v66.0: Silently refreshes the active Web route when the user returns
 * to the browser tab after > 45s away (e.g. after completing a task on Android),
 * keeping Web and Mobile in live harmony without manual page reloads.
 */
export function LiveSyncHeartbeat() {
  const router = useRouter();
  const hiddenAtRef = useRef<number | null>(null);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        hiddenAtRef.current = Date.now();
        return;
      }
      if (document.visibilityState === "visible" && hiddenAtRef.current !== null) {
        const awayMs = Date.now() - hiddenAtRef.current;
        hiddenAtRef.current = null;
        if (awayMs >= STALE_THRESHOLD_MS && navigator.onLine) {
          router.refresh();
        }
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [router]);

  return null;
}
