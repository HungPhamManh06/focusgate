import type { RankTier } from "@focusgate/shared-contracts";
import { cn } from "@/lib/utils";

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

/**
 * Shield emblem with one pip per reached tier (1 at Iron … 8 at Grandmaster),
 * drawn with `currentColor` so light and dark themes both work without a
 * per-instance SVG gradient id.
 */
export function RankEmblem({
  tier,
  size = 72,
  className,
}: {
  tier: RankTier;
  size?: number;
  className?: string;
}) {
  const visual = rankTierVisual(tier);
  const pips = tierIndexOf(tier) + 1;
  const spacing = 22 / pips;

  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-[20px] border",
        visual.border,
        visual.soft,
        visual.text,
        className,
      )}
      style={{ width: size, height: size }}
      aria-hidden
    >
      <svg viewBox="0 0 40 44" width={size * 0.55} height={size * 0.6} fill="none">
        <path
          d="M20 2.5 36.5 9v13.4C36.5 33 29.7 40 20 42.5 10.3 40 3.5 33 3.5 22.4V9L20 2.5Z"
          fill="currentColor"
          fillOpacity="0.16"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M20 8.2 31.4 12.9v9.4c0 6.1-4.4 10.8-11.4 12.9-7-2.1-11.4-6.8-11.4-12.9v-9.4L20 8.2Z"
          stroke="currentColor"
          strokeOpacity="0.45"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
        {Array.from({ length: pips }, (_, index) => (
          <circle
            key={index}
            cx={20 - 11 + spacing / 2 + index * spacing}
            cy="30"
            r="1.35"
            fill="currentColor"
          />
        ))}
      </svg>
    </span>
  );
}

function tierIndexOf(tier: RankTier): number {
  const order: RankTier[] = [
    "iron",
    "bronze",
    "silver",
    "gold",
    "platinum",
    "diamond",
    "master",
    "grandmaster",
  ];
  return Math.max(0, order.indexOf(tier));
}
