import { useId } from "react";
import type { PlanStatus } from "@/lib/data/types";
import { type GateThemeId } from "@/lib/domain/gate-themes";
import { cn } from "@/lib/utils";

/**
 * FocusGate 30.0: 3D Illuminated Voussoir Stone Archway Portal.
 * 13 sculpted 3D beveled stone blocks (3 left pillar + 7 arch voussoirs with keystone + 3 right pillar),
 * warm internal stone illumination proportional to Must-do completion, volumetric inner portal glow,
 * pedestal plinths, and soft floor light reflection.
 */
export function LivingGateVisual({
  status,
  mustDoCompleted,
  mustDoTotal,
  isUnlocked,
  locale = "en",
}: {
  status: PlanStatus | null;
  mustDoCompleted: number;
  mustDoTotal: number;
  isUnlocked: boolean;
  locale?: "en" | "vi";
  themeId?: GateThemeId;
}) {
  const uid = useId().replace(/:/g, "");
  const isVi = locale === "vi";
  const isDraft = status === "draft" || status === null;
  const open = isUnlocked || status === "completed";
  const percent =
    mustDoTotal > 0 ? Math.min(100, Math.round((mustDoCompleted / mustDoTotal) * 100)) : 0;

  // 13 architectural stone blocks arranged from bottom-left -> arch keystone -> bottom-right
  const totalBlocks = 13;
  const litBlocks = open
    ? totalBlocks
    : isDraft
      ? 0
      : mustDoTotal > 0
        ? Math.min(totalBlocks, Math.round((mustDoCompleted / mustDoTotal) * totalBlocks))
        : 0;

  // Geometry constants in 176x168 viewBox
  const cx = 88;
  const archCy = 78;
  const archR = 49;

  // 3 left pillar blocks (bottom to top: idx 0, 1, 2)
  const leftPillarBlocks = [
    { idx: 0, x: cx - archR, y: 128, w: 22, h: 17, rot: 0, isKeystone: false },
    { idx: 1, x: cx - archR, y: 109, w: 22, h: 17, rot: 0, isKeystone: false },
    { idx: 2, x: cx - archR, y: 90, w: 22, h: 17, rot: 0, isKeystone: false },
  ];

  // 7 arch voussoir blocks (left to right: idx 3..9, with idx 6 as apex keystone)
  const archBlocks = Array.from({ length: 7 }, (_, i) => {
    const idx = 3 + i;
    const t = i / 6; // 0 -> 1
    const angleDeg = 166 - t * 152; // 166° (left) -> 90° (apex) -> 14° (right)
    const rad = (angleDeg * Math.PI) / 180;
    const bx = cx + Math.cos(rad) * archR;
    const by = archCy - Math.sin(rad) * archR;
    const isKeystone = i === 3;
    // Rotate block so its height points radially along the arch
    const rot = 90 - angleDeg;
    return {
      idx,
      x: bx,
      y: by,
      w: isKeystone ? 22 : 19,
      h: isKeystone ? 24 : 21,
      rot,
      isKeystone,
    };
  });

  // 3 right pillar blocks (top to bottom: idx 10, 11, 12)
  const rightPillarBlocks = [
    { idx: 10, x: cx + archR, y: 90, w: 22, h: 17, rot: 0, isKeystone: false },
    { idx: 11, x: cx + archR, y: 109, w: 22, h: 17, rot: 0, isKeystone: false },
    { idx: 12, x: cx + archR, y: 128, w: 22, h: 17, rot: 0, isKeystone: false },
  ];

  const allBlocks = [...leftPillarBlocks, ...archBlocks, ...rightPillarBlocks];

  const litGradId = `fg-stone-lit-${uid}`;
  const darkGradId = `fg-stone-dark-${uid}`;
  const plinthGradId = `fg-plinth-${uid}`;
  const portalGlowId = `fg-portal-glow-${uid}`;
  const floorGlowId = `fg-floor-glow-${uid}`;
  const glowFilterId = `fg-stone-bloom-${uid}`;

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
          "relative flex items-center justify-center rounded-2xl border px-3.5 py-3 transition-all",
          open
            ? "border-success/45 bg-gradient-to-b from-[#0b231b] via-[#0d1915] to-[#08110e] text-[#faf7f5] shadow-[0_16px_40px_-14px_rgba(16,185,129,0.5)]"
            : isDraft
              ? "border-dashed border-line bg-surface-2/70"
              : "border-white/10 bg-gradient-to-b from-[#211516] via-[#150e0f] to-[#0d090a] text-[#faf7f5] shadow-[0_16px_40px_-16px_rgba(0,0,0,0.65)]",
        )}
      >
        <svg viewBox="0 0 176 164" className="h-[154px] w-[166px] overflow-visible" fill="none">
          <defs>
            {/* Lit 3D stone face gradient: warm ivory-gold (or luminous emerald when unlocked) */}
            <linearGradient id={litGradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={open ? "#ecfdf5" : "#fffbeb"} />
              <stop offset="48%" stopColor={open ? "#6ee7b7" : "#fde68a"} />
              <stop offset="100%" stopColor={open ? "#10b981" : "#d99b52"} />
            </linearGradient>

            {/* Unlit 3D sandstone/basalt face gradient */}
            <linearGradient id={darkGradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={isDraft ? "#9ca3af" : "#73635d"} stopOpacity={isDraft ? "0.45" : "1"} />
              <stop offset="55%" stopColor={isDraft ? "#6b7280" : "#4a3e3a"} stopOpacity={isDraft ? "0.35" : "1"} />
              <stop offset="100%" stopColor={isDraft ? "#4b5563" : "#2c2422"} stopOpacity={isDraft ? "0.4" : "1"} />
            </linearGradient>

            {/* Pedestal plinth 3D gradient */}
            <linearGradient id={plinthGradId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={open ? "#6ee7b7" : isDraft ? "#9ca3af" : "#8a7870"} />
              <stop offset="50%" stopColor={open ? "#10b981" : isDraft ? "#6b7280" : "#544742"} />
              <stop offset="100%" stopColor={open ? "#064e3b" : isDraft ? "#4b5563" : "#2b2321"} />
            </linearGradient>

            {/* Volumetric inner sanctuary glow */}
            <radialGradient id={portalGlowId} cx="88" cy="86" r="56" gradientUnits="userSpaceOnUse">
              <stop
                offset="0%"
                stopColor={open ? "#34d399" : "#fbbf24"}
                stopOpacity={open ? "0.45" : litBlocks > 0 ? "0.26" : "0.08"}
              />
              <stop
                offset="65%"
                stopColor={open ? "#065f46" : "#92400e"}
                stopOpacity={open ? "0.18" : "0.10"}
              />
              <stop offset="100%" stopColor="#000000" stopOpacity="0" />
            </radialGradient>

            {/* Warm floor light spill under archway */}
            <radialGradient id={floorGlowId} cx="88" cy="147" r="68" gradientUnits="userSpaceOnUse">
              <stop
                offset="0%"
                stopColor={open ? "#34d399" : "#fde68a"}
                stopOpacity={open ? "0.42" : litBlocks > 0 ? "0.28" : "0.1"}
              />
              <stop offset="100%" stopColor="#000000" stopOpacity="0" />
            </radialGradient>

            {/* Soft bloom filter for illuminated stones */}
            <filter id={glowFilterId} x="-35%" y="-35%" width="170%" height="170%">
              <feGaussianBlur stdDeviation="3.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Soft floor shadow & warm light reflection */}
          <ellipse cx="88" cy="147" rx="70" ry="10" fill={`url(#${floorGlowId})`} />
          <ellipse cx="88" cy="146" rx="54" ry="4.5" fill="rgba(0,0,0,0.45)" />

          {/* Deep dark portal chamber */}
          <path
            d="M44 142V78a44 44 0 0 1 88 0v64H44Z"
            fill={isDraft ? "rgba(0,0,0,0.08)" : "#0b0708"}
          />
          <path
            d="M44 142V78a44 44 0 0 1 88 0v64H44Z"
            fill={`url(#${portalGlowId})`}
            className={open ? "fg-animate-gate" : undefined}
          />

          {/* Inner carved stone arch shadow rim */}
          <path
            d="M46 142V78a42 42 0 0 1 84 0v64"
            stroke={open ? "rgba(110,231,183,0.4)" : "rgba(253,230,138,0.18)"}
            strokeWidth="2.5"
          />

          {/* 3D Sculpted Voussoir Stone Blocks */}
          {allBlocks.map((b) => {
            const lit = b.idx < litBlocks;
            return (
              <g
                key={b.idx}
                transform={`translate(${b.x.toFixed(1)}, ${b.y.toFixed(1)}) rotate(${b.rot.toFixed(1)})`}
                filter={lit ? `url(#${glowFilterId})` : undefined}
              >
                {/* 3D Extruded shadow bevel underneath */}
                <rect
                  x={-b.w / 2 - 1.2}
                  y={-b.h / 2 + 1.8}
                  width={b.w + 2.4}
                  height={b.h + 1}
                  rx={3.2}
                  fill={lit ? (open ? "#047857" : "#92400e") : "#161110"}
                  opacity={lit ? "0.75" : "0.85"}
                />
                {/* Main sculpted stone block face */}
                <rect
                  x={-b.w / 2}
                  y={-b.h / 2}
                  width={b.w}
                  height={b.h}
                  rx={2.8}
                  fill={`url(#${lit ? litGradId : darkGradId})`}
                  stroke={
                    lit
                      ? open
                        ? "rgba(236,253,245,0.85)"
                        : "rgba(255,251,235,0.88)"
                      : "rgba(255,244,235,0.18)"
                  }
                  strokeWidth={b.isKeystone ? "1.2" : "0.9"}
                />
                {/* Top specular chisel highlight */}
                <line
                  x1={-b.w / 2 + 2.5}
                  y1={-b.h / 2 + 1.8}
                  x2={b.w / 2 - 2.5}
                  y2={-b.h / 2 + 1.8}
                  stroke="#ffffff"
                  strokeOpacity={lit ? "0.65" : "0.18"}
                  strokeWidth="1.1"
                  strokeLinecap="round"
                />
                {/* Subtle inner core gleam on lit stones */}
                {lit ? (
                  <rect
                    x={-b.w / 2 + 3.5}
                    y={-b.h / 2 + 3.5}
                    width={b.w - 7}
                    height={b.h - 7}
                    rx={1.5}
                    fill="#ffffff"
                    opacity="0.24"
                  />
                ) : null}
              </g>
            );
          })}

          {/* 3D Stone Pedestal Plinths (Left & Right Bases) */}
          {[cx - archR, cx + archR].map((px, i) => (
            <g key={i}>
              {/* Upper plinth molding */}
              <rect
                x={px - 14}
                y={136}
                width={28}
                height={5.5}
                rx={1.6}
                fill={`url(#${plinthGradId})`}
                stroke="rgba(255,255,255,0.22)"
                strokeWidth="0.7"
              />
              {/* Lower heavy stone base */}
              <rect
                x={px - 16.5}
                y={141}
                width={33}
                height={6}
                rx={1.8}
                fill={`url(#${plinthGradId})`}
                stroke="rgba(255,255,255,0.18)"
                strokeWidth="0.7"
              />
            </g>
          ))}

          {/* Clean Center Readout inside deep portal chamber */}
          <text
            x="88"
            y="95"
            textAnchor="middle"
            className="font-display tabular-nums"
            fill={isDraft ? "var(--ink)" : "#faf7f5"}
            fontSize="28"
            fontWeight="600"
          >
            {mustDoCompleted}/{mustDoTotal}
          </text>
          <text
            x="88"
            y="114"
            textAnchor="middle"
            fill={open ? "#6ee7b7" : isDraft ? "var(--muted)" : "rgba(253,230,138,0.85)"}
            fontSize="9"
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
