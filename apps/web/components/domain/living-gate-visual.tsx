import type { PlanStatus } from "@/lib/data/types";
import { getGateThemeSpec, type GateThemeId } from "@/lib/domain/gate-themes";
import { cn } from "@/lib/utils";

/**
 * FocusGate 29.0: Monumental Sculpted FocusGate Portal.
 * Layered stone/bronze pillars, volumetric inner sanctuary glow,
 * faceted crystal progress gems, engraved keystone crest, and crisp typography.
 */
export function LivingGateVisual({
  status,
  mustDoCompleted,
  mustDoTotal,
  isUnlocked,
  locale = "en",
  themeId = "stone",
}: {
  status: PlanStatus | null;
  mustDoCompleted: number;
  mustDoTotal: number;
  isUnlocked: boolean;
  locale?: "en" | "vi";
  themeId?: GateThemeId;
}) {
  const isVi = locale === "vi";
  const theme = getGateThemeSpec(themeId);
  const isDraft = status === "draft" || status === null;
  const open = isUnlocked || status === "completed";
  const percent = mustDoTotal > 0 ? Math.min(100, Math.round((mustDoCompleted / mustDoTotal) * 100)) : 0;

  // Faceted gemstone crystals evenly spaced along the upper stone arch
  const pinCount = Math.min(Math.max(mustDoTotal, 0), 10);
  const completedPins =
    mustDoTotal > 0 ? Math.round((mustDoCompleted / mustDoTotal) * pinCount) : 0;
  const pins = Array.from({ length: pinCount }, (_, idx) => {
    const t = pinCount === 1 ? 0.5 : idx / (pinCount - 1);
    const angleDeg = 175 - t * 170;
    const rad = (angleDeg * Math.PI) / 180;
    const cx = 80 + Math.cos(rad) * 53;
    const cy = 76 - Math.sin(rad) * 53;
    return { cx, cy, lit: open || idx < completedPins };
  });

  const archLength = 294;
  const dashOffset = archLength * (1 - (open ? 1 : percent / 100));

  return (
    <div
      className="flex flex-col items-center"
      role="img"
      aria-label={
        open
          ? isVi
            ? "Cổng FocusGate đã mở khóa"
            : "FocusGate unlocked"
          : isVi
            ? `Cổng FocusGate: đã hoàn thành ${mustDoCompleted} trên ${mustDoTotal} việc Bắt buộc`
            : `FocusGate: ${mustDoCompleted} of ${mustDoTotal} must-do tasks completed`
      }
    >
      <div
        className={cn(
          "relative flex items-center justify-center rounded-2xl border px-4 py-3.5 transition-colors",
          open
            ? "border-success/40 bg-gradient-to-b from-[#0b231b] via-[#0e1b17] to-[#0a1412] text-[#faf7f5] shadow-[0_14px_36px_-14px_rgba(16,185,129,0.5)]"
            : isDraft
              ? "border-dashed border-line bg-surface-2/60"
              : "border-white/10 bg-gradient-to-b from-[#1f1215] via-[#150d0f] to-[#0f090a] text-[#faf7f5] shadow-[0_14px_36px_-16px_rgba(185,28,28,0.45)]",
        )}
      >
        <svg viewBox="0 0 160 156" className="h-[144px] w-[150px] overflow-visible" fill="none">
          <defs>
            <radialGradient id="fg-portal-sanctuary" cx="80" cy="78" r="56" gradientUnits="userSpaceOnUse">
              <stop
                offset="0%"
                stopColor={open ? "#34d399" : theme.accentHex}
                stopOpacity={open ? "0.42" : isDraft ? "0.08" : "0.34"}
              />
              <stop
                offset="65%"
                stopColor={open ? "#065f46" : "#450a0a"}
                stopOpacity={isDraft ? "0" : "0.18"}
              />
              <stop offset="100%" stopColor="#000000" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="fg-stone-arch" x1="26" y1="18" x2="134" y2="138" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={open ? "#a7f3d0" : "#e5d5cf"} stopOpacity={isDraft ? "0.4" : "0.75"} />
              <stop offset="50%" stopColor={open ? "#10b981" : "#9c827b"} stopOpacity={isDraft ? "0.25" : "0.45"} />
              <stop offset="100%" stopColor={open ? "#064e3b" : "#473432"} stopOpacity="0.65" />
            </linearGradient>
            <linearGradient id="fg-progress-beam" x1="26" y1="136" x2="134" y2="24" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={open ? "#10b981" : "#f59e0b"} />
              <stop offset="50%" stopColor={open ? "#34d399" : "#ef4444"} />
              <stop offset="100%" stopColor={open ? "#6ee7b7" : "#fb7185"} />
            </linearGradient>
          </defs>

          {/* Deep Sanctuary Inner Arch Backdrop */}
          <path
            d="M32 136V76a48 48 0 0 1 96 0v60H32Z"
            fill={isDraft ? "transparent" : "rgba(0,0,0,0.34)"}
          />
          <path
            d="M32 136V76a48 48 0 0 1 96 0v60H32Z"
            fill="url(#fg-portal-sanctuary)"
            className={open ? "fg-animate-gate" : undefined}
          />

          {/* Subtle carved outer stone molding */}
          <path
            d="M27 136V76a53 53 0 0 1 106 0v60"
            stroke="url(#fg-stone-arch)"
            strokeWidth="10"
            strokeLinecap="butt"
            strokeDasharray={isDraft ? "6 6" : undefined}
          />

          {/* Metallic inner trim line */}
          <path
            d="M32.5 136V76a47.5 47.5 0 0 1 95 0v60"
            stroke={open ? "rgba(110,231,183,0.45)" : isDraft ? "var(--line)" : "rgba(255,255,255,0.14)"}
            strokeWidth="1.2"
          />

          {/* Glowing Progress Energy Arc */}
          {!isDraft ? (
            <path
              d="M27 136V76a53 53 0 0 1 106 0v60"
              stroke="url(#fg-progress-beam)"
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeDasharray={archLength}
              strokeDashoffset={dashOffset}
              style={{ transition: "stroke-dashoffset 700ms cubic-bezier(0.22, 1, 0.36, 1)" }}
            />
          ) : null}

          {/* Sculpted Stone Plinths & Ground Threshold */}
          <rect
            x="20"
            y="131"
            width="14"
            height="6"
            rx="1.5"
            fill={open ? "#10b981" : isDraft ? "var(--line)" : "#5c4542"}
          />
          <rect
            x="126"
            y="131"
            width="14"
            height="6"
            rx="1.5"
            fill={open ? "#10b981" : isDraft ? "var(--line)" : "#5c4542"}
          />
          <rect
            x="14"
            y="136"
            width="132"
            height="3.2"
            rx="1.6"
            fill={open ? "#34d399" : isDraft ? "var(--line)" : "rgba(255,255,255,0.28)"}
          />

          {/* Engraved Diamond Keystone Seal at Apex */}
          <polygon
            points="80,15 86,23 80,31 74,23"
            fill={open ? "#34d399" : isDraft ? "var(--muted)" : "#fbbf24"}
            stroke="#fffbeb"
            strokeWidth="1.1"
          />

          {/* Faceted Gemstone Progress Crystals */}
          {pins.map((pin, idx) => (
            <g key={idx}>
              {pin.lit ? (
                <circle
                  cx={pin.cx}
                  cy={pin.cy}
                  r="6.5"
                  fill={open ? "#34d399" : "#fbbf24"}
                  opacity="0.22"
                />
              ) : null}
              <circle
                cx={pin.cx}
                cy={pin.cy}
                r={pin.lit ? 3.8 : 2.8}
                fill={
                  pin.lit
                    ? open
                      ? "#34d399"
                      : "#fbbf24"
                    : isDraft
                      ? "var(--surface)"
                      : "#2a191b"
                }
                stroke={pin.lit ? "#fffbeb" : isDraft ? "var(--muted)" : "rgba(255,255,255,0.3)"}
                strokeWidth="1.1"
              />
              {pin.lit ? (
                <circle cx={pin.cx - 1.1} cy={pin.cy - 1.1} r="1" fill="#ffffff" opacity="0.85" />
              ) : null}
            </g>
          ))}

          {/* Clean Center Readout (no colliding lines behind text!) */}
          <text
            x="80"
            y="92"
            textAnchor="middle"
            className="font-display tabular-nums"
            fill={isDraft ? "var(--ink)" : "#faf7f5"}
            fontSize="29"
            fontWeight="600"
          >
            {mustDoCompleted}/{mustDoTotal}
          </text>
          <text
            x="80"
            y="112"
            textAnchor="middle"
            fill={open ? "#6ee7b7" : isDraft ? "var(--muted)" : "rgba(250,247,245,0.72)"}
            fontSize="9.5"
            fontWeight="700"
            letterSpacing="1.8"
          >
            {open
              ? isVi
                ? "ĐÃ MỞ CỔNG"
                : "GATE OPEN"
              : isDraft
                ? isVi
                  ? "BẢN NHÁP"
                  : "DRAFT GATE"
                : isVi
                  ? "BẮT BUỘC"
                  : "MUST-DO"}
          </text>
        </svg>
      </div>

      <p
        className={cn(
          "mt-2 text-[11px] font-medium tabular-nums",
          open ? "text-success" : "text-muted",
        )}
      >
        {open
          ? isVi
            ? "Tự do giải trí đã mở"
            : "Leisure time unlocked"
          : isDraft
            ? isVi
              ? "Sẵn sàng khóa cổng"
              : "Ready to lock gate"
            : isVi
              ? `Hoàn thành ${percent}% cổng hôm nay`
              : `${percent}% of today's gate`}
      </p>
    </div>
  );
}
