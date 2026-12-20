"use client";

import { useEffect, useState } from "react";
import { formatFocusDuration } from "@/lib/domain/focus-tracking";

interface AnimatedMinutesProps {
  /** Legacy callers pass whole minutes; new unified tracking passes seconds. */
  minutes?: number;
  seconds?: number;
  className?: string;
}

/**
 * Smooth easeOutCubic numeric counter for Focus time (respects reduced motion).
 * Displays seconds/minutes/hours from the unified daily focus aggregation.
 */
export function AnimatedMinutes({ minutes = 0, seconds, className = "" }: AnimatedMinutesProps) {
  const targetSeconds = Math.max(0, Math.round(seconds ?? minutes * 60));
  const [display, setDisplay] = useState(targetSeconds);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const reduced =
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.getAttribute("data-motion") === "reduced";
    if (reduced || targetSeconds <= 0) {
      setDisplay(targetSeconds);
      return;
    }

    const start = performance.now();
    const duration = 460;
    let frame = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(targetSeconds * eased));
      if (t < 1) {
        frame = window.requestAnimationFrame(tick);
      }
    };

    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [targetSeconds]);

  return <span className={`tabular-nums ${className}`.trim()}>{formatFocusDuration(display)}</span>;
}
