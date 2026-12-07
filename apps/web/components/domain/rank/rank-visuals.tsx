import type { RankTier } from "@focusgate/shared-contracts";
import { cn } from "@/lib/utils";
import { RankCrest } from "./rank-crest";

/**
 * Presentation of the Iron → Grandmaster ladder.
 *
 * Tier *names* and thresholds come from `rank-config.ts`; only the colours and
 * the emblem live here. Nothing in this file decides a rank or an XP amount.
 */

export interface RankTierVisual {
  /** Base colour used for gradients and the aura. */
  hex: string;
  text: string;
  border: string;
  soft: string;
}

const TIER_VISUALS: Record<RankTier, RankTierVisual> = {
  iron: {
    hex: "#71717a",
    text: "text-zinc-600 dark:text-zinc-300",
    border: "border-zinc-400/40",
    soft: "bg-zinc-400/10",
  },
  bronze: {
    hex: "#b45309",
    text: "text-amber-700 dark:text-amber-400",
    border: "border-amber-600/40",
    soft: "bg-amber-500/10",
  },
  silver: {
    hex: "#94a3b8",
    text: "text-slate-600 dark:text-slate-300",
    border: "border-slate-400/40",
    soft: "bg-slate-400/10",
  },
  gold: {
    hex: "#d97706",
    text: "text-amber-600 dark:text-yellow-400",
    border: "border-amber-500/45",
    soft: "bg-amber-400/12",
  },
  platinum: {
    hex: "#0d9488",
    text: "text-teal-700 dark:text-teal-300",
    border: "border-teal-500/40",
    soft: "bg-teal-500/10",
  },
  diamond: {
    hex: "#0284c7",
    text: "text-sky-700 dark:text-sky-300",
    border: "border-sky-500/40",
    soft: "bg-sky-500/10",
  },
  master: {
    hex: "#a21caf",
    text: "text-fuchsia-700 dark:text-fuchsia-300",
    border: "border-fuchsia-500/40",
    soft: "bg-fuchsia-500/10",
  },
  grandmaster: {
    hex: "#e11d48",
    text: "text-rose-700 dark:text-rose-300",
    border: "border-rose-500/40",
    soft: "bg-rose-500/10",
  },
};

export function rankTierVisual(tier: RankTier): RankTierVisual {
  return TIER_VISUALS[tier] ?? TIER_VISUALS.iron;
}

const TIER_ORDER: readonly RankTier[] = [
  "iron",
  "bronze",
  "silver",
  "gold",
  "platinum",
  "diamond",
  "master",
  "grandmaster",
];

/** 0-based ladder position (iron = 0, grandmaster = 7). */
export function rankTierIndexOf(tier: RankTier): number {
  return Math.max(0, TIER_ORDER.indexOf(tier));
}

export type RankMedalState = "locked" | "reached" | "current" | "next";

/**
 * A circular tier medal: the tier colour tints the disc and the shield inside,
 * one pip per reached tier, and an optional ring showing progress towards the
 * next tier. `state` only changes emphasis — the tier itself is still decided
 * by the engine.
 */
export function RankMedal({
  tier,
  size = 72,
  state = "current",
  progress,
  className,
}: {
  tier: RankTier;
  size?: number;
  state?: RankMedalState;
  /** 0–100 towards the next tier. Omit for a plain medal. */
  progress?: number | null;
  className?: string;
}) {
  const visual = rankTierVisual(tier);
  const ringWidth = Math.round(Math.min(6, Math.max(2, size * 0.05)));
  const ringRadius = size / 2 - ringWidth / 2 - 1;
  const circumference = 2 * Math.PI * ringRadius;
  const safeProgress =
    progress === null || progress === undefined ? null : Math.min(100, Math.max(0, progress));
  const swing = safeProgress === null ? circumference : circumference - (safeProgress / 100) * circumference;
  const showRing = safeProgress !== null || state === "reached";
  const locked = state === "locked";
  const inset = ringWidth + 1;
  const tint = (percent: number) => `color-mix(in srgb, ${visual.hex} ${percent}%, transparent)`;

  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center",
        locked && "opacity-70",
        className,
      )}
      style={{ width: size, height: size }}
      aria-hidden
    >
      {showRing ? (
        <svg
          className="absolute inset-0 -rotate-90"
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          fill="none"
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={ringRadius}
            stroke="var(--line)"
            strokeWidth={ringWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={ringRadius}
            stroke={visual.hex}
            strokeWidth={ringWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={swing}
            strokeOpacity={state === "reached" ? 0.5 : 1}
            className="transition-[stroke-dashoffset] duration-700 ease-out"
          />
        </svg>
      ) : null}

      <span
        className={cn(
          "absolute flex items-center justify-center rounded-full",
          state === "next" && "border-dashed",
        )}
        style={{
          inset,
          backgroundImage: `radial-gradient(120% 130% at 32% 12%, ${tint(34)}, var(--surface) 76%)`,
          border: `1px solid ${tint(state === "next" ? 55 : 42)}`,
          boxShadow:
            state === "current"
              ? `inset 0 1px 0 rgba(255,255,255,0.4), 0 10px 22px -14px ${tint(80)}`
              : "inset 0 1px 0 rgba(255,255,255,0.24)",
          color: visual.hex,
        }}
      >
        <span
          className="relative flex items-center justify-center"
          style={{
            width: size * (size < 48 ? 0.92 : 0.8),
            height: size * (size < 48 ? 0.76 : 0.63),
          }}
        >
          <RankCrest tier={tier} className="h-full w-full" />
        </span>
      </span>
    </span>
  );
}
