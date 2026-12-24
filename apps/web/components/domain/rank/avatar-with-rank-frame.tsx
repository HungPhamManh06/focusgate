import type { RankTier } from "@focusgate/shared-contracts";
import { initials } from "@/lib/data/format";
import { cn } from "@/lib/utils";
import { rankTierVisual } from "./rank-visuals";

const CREST_SRC: Record<RankTier, string> = {
  iron: "/rank/iron.png?v=2",
  bronze: "/rank/bronze.png?v=2",
  silver: "/rank/silver.png?v=2",
  gold: "/rank/gold.png?v=2",
  platinum: "/rank/platinum.png?v=2",
  emerald: "/rank/emerald.png?v=2",
  diamond: "/rank/diamond.png?v=2",
  master: "/rank/master.png?v=2",
  grandmaster: "/rank/grandmaster.png?v=2",
  challenger: "/rank/challenger.png?v=2",
};

const FRAME_GRADIENTS: Record<RankTier, string> = {
  iron: "conic-gradient(from 180deg, #52525b, #a1a1aa, #3f3f46, #71717a, #52525b)",
  bronze: "conic-gradient(from 180deg, #9a5b32, #e09f6d, #6b3b1e, #cd854f, #9a5b32)",
  silver: "conic-gradient(from 180deg, #64748b, #e2e8f0, #475569, #cbd5e1, #64748b)",
  gold: "conic-gradient(from 180deg, #b45309, #fde68a, #d97706, #fef08a, #b45309)",
  platinum: "conic-gradient(from 180deg, #0f766e, #99f6e4, #14b8a6, #5eead4, #0f766e)",
  emerald: "conic-gradient(from 180deg, #047857, #6ee7b7, #10b981, #a7f3d0, #047857)",
  diamond: "conic-gradient(from 180deg, #1d4ed8, #93c5fd, #3b82f6, #dbeafe, #1d4ed8)",
  master: "conic-gradient(from 180deg, #6d28d9, #e9d5ff, #a855f7, #f0abfc, #6d28d9)",
  grandmaster: "conic-gradient(from 180deg, #991b1b, #fca5a5, #ef4444, #f97316, #991b1b)",
  challenger:
    "conic-gradient(from 180deg, #0284c7, #fde68a, #38bdf8, #f59e0b, #7dd3fc, #fde68a, #0284c7)",
};

const SIZE_MAP = {
  sm: {
    wrapper: "size-10",
    ring: "size-8 p-[2px]",
    text: "text-[11px]",
    crest: "w-[46px] h-[46px] -bottom-[11px]",
    tag: "text-[11px] -bottom-2.5 px-1.5",
  },
  md: {
    wrapper: "size-14",
    ring: "size-11 p-[2.5px]",
    text: "text-[14px]",
    crest: "w-[64px] h-[64px] -bottom-[15px]",
    tag: "text-[11px] -bottom-2.5 px-1.5",
  },
  lg: {
    wrapper: "size-24",
    ring: "size-[74px] p-[3.5px]",
    text: "text-[22px]",
    crest: "w-[106px] h-[106px] -bottom-[24px]",
    tag: "text-[11px] -bottom-3 px-2",
  },
} as const;

export function AvatarWithRankFrame({
  displayName,
  avatarUrl,
  frameTier,
  seasonNumber,
  size = "sm",
  showSeasonTag = false,
  className,
}: {
  displayName: string;
  avatarUrl?: string | null;
  frameTier?: RankTier | null;
  seasonNumber?: number | null;
  size?: "sm" | "md" | "lg";
  showSeasonTag?: boolean;
  className?: string;
}) {
  const s = SIZE_MAP[size];
  const visual = frameTier ? rankTierVisual(frameTier) : null;
  const ringGradient = frameTier ? FRAME_GRADIENTS[frameTier] : null;
  const crestSrc = frameTier ? (CREST_SRC[frameTier] ?? CREST_SRC.iron) : null;

  if (!frameTier || !visual || !ringGradient || !crestSrc) {
    return (
      <span
        title={displayName}
        className={cn(
          "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full select-none",
          s.ring,
          avatarUrl ? "bg-surface-2" : "bg-ink font-semibold text-canvas",
          s.text,
          className,
        )}
      >
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt={displayName}
            decoding="async"
            draggable={false}
            className="h-full w-full rounded-full object-cover"
          />
        ) : (
          initials(displayName)
        )}
      </span>
    );
  }

  return (
    <span
      title={displayName}
      aria-label={displayName}
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center select-none",
        s.wrapper,
        className,
      )}
    >
      {/* Subtle tier aura behind the avatar */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-1 rounded-full opacity-55 blur-[5px]"
        style={{ backgroundColor: visual.hex }}
      />

      {/* Metallic circular rank ring + user avatar */}
      <span
        className={cn(
          "relative z-10 inline-flex items-center justify-center rounded-full",
          s.ring,
        )}
        style={{
          background: ringGradient,
          boxShadow: `0 0 14px -3px ${visual.hex}`,
        }}
      >
        <span
          className={cn(
            "relative flex h-full w-full items-center justify-center overflow-hidden rounded-full ring-1 ring-black/55",
            avatarUrl ? "bg-surface-2" : "bg-ink font-semibold text-canvas",
            s.text,
          )}
        >
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={displayName}
              decoding="async"
              draggable={false}
              className="h-full w-full object-cover"
            />
          ) : (
            initials(displayName)
          )}
        </span>
      </span>

      {/* Real winged Rank Crest PNG from /rank framing the bottom & sides */}
      <img
        src={crestSrc}
        alt=""
        aria-hidden="true"
        decoding="async"
        draggable={false}
        className={cn(
          "pointer-events-none absolute left-1/2 z-20 max-w-none -translate-x-1/2 object-contain select-none",
          s.crest,
        )}
        style={{
          filter: `drop-shadow(0 2px 6px rgba(0, 0, 0, 0.72)) drop-shadow(0 0 6px ${visual.hex}66)`,
        }}
      />

      {/* Optional Season badge pill on large showcase */}
      {showSeasonTag && seasonNumber ? (
        <span
          className={cn(
            "pointer-events-none absolute left-1/2 z-30 -translate-x-1/2 rounded-full border border-white/20 bg-black/85 py-px font-mono font-bold leading-tight text-white shadow-sm",
            s.tag,
          )}
        >
          S{seasonNumber}
        </span>
      ) : null}
    </span>
  );
}
