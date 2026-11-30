"use client";

import { useEffect, useState } from "react";

const PIECES = [
  { left: "12%", delay: "0ms", color: "#10b981", rotate: "18deg" },
  { left: "24%", delay: "90ms", color: "#f59e0b", rotate: "-24deg" },
  { left: "36%", delay: "40ms", color: "#f43f5e", rotate: "35deg" },
  { left: "48%", delay: "120ms", color: "#34d399", rotate: "-15deg" },
  { left: "60%", delay: "60ms", color: "#38bdf8", rotate: "28deg" },
  { left: "72%", delay: "150ms", color: "#fbbf24", rotate: "-32deg" },
  { left: "84%", delay: "80ms", color: "#10b981", rotate: "20deg" },
];

/**
 * FocusGate 27.0: Subtle one-shot CSS micro-confetti burst when today's Gate unlocks.
 */
export function GateUnlockConfetti({ active, planKey }: { active: boolean; planKey: string }) {
  const [bursting, setBursting] = useState(false);

  useEffect(() => {
    if (!active || typeof window === "undefined") return;
    const storageKey = `focusgate-confetti-${planKey}`;
    try {
      if (window.sessionStorage.getItem(storageKey) === "1") return;
      window.sessionStorage.setItem(storageKey, "1");
    } catch {
      // ignore
    }
    setBursting(true);
    const timer = window.setTimeout(() => setBursting(false), 1800);
    return () => window.clearTimeout(timer);
  }, [active, planKey]);

  if (!bursting) return null;

  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-0 z-20 h-24 overflow-hidden"
    >
      {PIECES.map((piece, idx) => (
        <span
          key={idx}
          className="absolute top-2 h-2 w-1.5 animate-bounce rounded-xs opacity-85"
          style={{
            left: piece.left,
            backgroundColor: piece.color,
            animationDelay: piece.delay,
            animationDuration: "900ms",
            transform: `rotate(${piece.rotate})`,
          }}
        />
      ))}
    </div>
  );
}
