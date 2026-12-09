import type { RankTier } from "@focusgate/shared-contracts";
import { initials } from "@/lib/data/format";
import { cn } from "@/lib/utils";

interface FrameVisual {
  ringGradient: string;
  glow: string;
  gemColor: string;
  hasGem: boolean;
  isApex: boolean;
}

const FRAME_VISUALS: Record<RankTier, FrameVisual> = {
  iron: {
    ringGradient: "conic-gradient(from 180deg, #52525b, #a1a1aa, #3f3f46, #71717a, #52525b)",
    glow: "0 0 0 1px rgba(161,161,170,0.35)",
    gemColor: "#a1a1aa",
    hasGem: false,
    isApex: false,
  },
  bronze: {
    ringGradient: "conic-gradient(from 180deg, #9a5b32, #e09f6d, #6b3b1e, #cd854f, #9a5b32)",
    glow: "0 0 10px -2px rgba(205,133,79,0.5)",
    gemColor: "#e09f6d",
    hasGem: false,
    isApex: false,
  },
  silver: {
    ringGradient: "conic-gradient(from 180deg, #64748b, #e2e8f0, #475569, #cbd5e1, #64748b)",
    glow: "0 0 12px -2px rgba(203,213,225,0.55)",
    gemColor: "#e2e8f0",
    hasGem: false,
    isApex: false,
  },
  gold: {
    ringGradient: "conic-gradient(from 180deg, #b45309, #fde68a, #d97706, #fef08a, #b45309)",
    glow: "0 0 14px -2px rgba(245,158,11,0.6)",
    gemColor: "#fde68a",
    hasGem: true,
    isApex: false,
  },
  platinum: {
    ringGradient: "conic-gradient(from 180deg, #0f766e, #99f6e4, #14b8a6, #5eead4, #0f766e)",
    glow: "0 0 14px -2px rgba(45,212,191,0.6)",
    gemColor: "#99f6e4",
    hasGem: true,
    isApex: false,
  },
  emerald: {
    ringGradient: "conic-gradient(from 180deg, #047857, #6ee7b7, #10b981, #a7f3d0, #047857)",
    glow: "0 0 16px -2px rgba(16,185,129,0.65)",
    gemColor: "#6ee7b7",
    hasGem: true,
    isApex: false,
  },
  diamond: {
    ringGradient: "conic-gradient(from 180deg, #1d4ed8, #93c5fd, #3b82f6, #dbeafe, #1d4ed8)",
    glow: "0 0 16px -2px rgba(96,165,250,0.7)",
    gemColor: "#bfdbfe",
    hasGem: true,
    isApex: false,
  },
  master: {
    ringGradient: "conic-gradient(from 180deg, #6d28d9, #e9d5ff, #a855f7, #f0abfc, #6d28d9)",
    glow: "0 0 18px -1px rgba(168,85,247,0.75)",
    gemColor: "#f0abfc",
    hasGem: true,
    isApex: true,
  },
  grandmaster: {
    ringGradient: "conic-gradient(from 180deg, #991b1b, #fca5a5, #ef4444, #f97316, #991b1b)",
    glow: "0 0 20px -1px rgba(239,68,68,0.8)",
    gemColor: "#fca5a5",
    hasGem: true,
    isApex: true,
  },
  challenger: {
    ringGradient:
      "conic-gradient(from 180deg, #0284c7, #fde68a, #38bdf8, #f59e0b, #7dd3fc, #fde68a, #0284c7)",
    glow: "0 0 22px 0px rgba(56,189,248,0.82), 0 0 10px 0px rgba(245,158,11,0.65)",
    gemColor: "#fde68a",
    hasGem: true,
    isApex: true,
  },
};

const SIZE_MAP = {
  sm: { outer: "size-9", padding: "p-[2.5px]", text: "text-[11px]", gem: "size-2 -top-[3px]" },
  md: { outer: "size-12", padding: "p-[3px]", text: "text-[14px]", gem: "size-2.5 -top-[4px]" },
  lg: { outer: "size-20", padding: "p-[4px]", text: "text-[22px]", gem: "size-3.5 -top-[5px]" },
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
  const frame = frameTier ? FRAME_VISUALS[frameTier] : null;

  return (
    <span
      title={displayName}
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center rounded-full select-none",
        s.outer,
        frame ? s.padding : "",
        className,
      )}
      style={
        frame
          ? {
              background: frame.ringGradient,
              boxShadow: frame.glow,
            }
          : undefined
      }
    >
      {/* Top crest gem accent for Gold+ frames */}
      {frame?.hasGem ? (
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 rotate-45 rounded-[2px] border border-black/35 shadow-xs",
            s.gem,
          )}
          style={{ backgroundColor: frame.gemColor }}
        />
      ) : null}

      {/* Inner circular avatar (real photo or initials fallback) */}
      <span
        className={cn(
          "relative flex h-full w-full items-center justify-center overflow-hidden rounded-full",
          frame ? "ring-1 ring-black/45" : "",
          avatarUrl ? "bg-surface-2" : "bg-ink text-canvas font-semibold",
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

      {/* Optional season tag pill on large showcase */}
      {showSeasonTag && frame && seasonNumber ? (
        <span
          className="pointer-events-none absolute -bottom-1.5 left-1/2 z-10 -translate-x-1/2 rounded-full border border-black/40 bg-canvas px-1.5 py-px font-mono text-[9px] font-bold leading-tight text-ink shadow-xs"
        >
          S{seasonNumber}
        </span>
      ) : null}
    </span>
  );
}
