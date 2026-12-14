"use client";

import { Moon, Sun, Sunrise, Sunset } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { getGateThemeSpec, type GateThemeId } from "@/lib/domain/gate-themes";

type TimePhase = "dawn" | "midday" | "evening" | "bedtime";

function resolvePhase(hour: number): TimePhase {
  if (hour >= 6 && hour < 11) return "dawn";
  if (hour >= 11 && hour < 18) return "midday";
  if (hour >= 18 && hour < 23) return "evening";
  return "bedtime";
}

/**
 * FocusGate 29.0: Architectural Sanctuary Banner with sculpted bronze/stone archway,
 * clipped parting double doors with brass ring knockers, and volumetric light spill.
 */
export function LivingSanctuaryBanner({
  mustDoCompleted,
  mustDoTotal,
  isUnlocked,
  themeId = "stone",
  locale = "en",
}: {
  mustDoCompleted: number;
  mustDoTotal: number;
  isUnlocked: boolean;
  themeId?: GateThemeId;
  locale?: "en" | "vi";
}) {
  const isVi = locale === "vi";
  const uid = useId().replace(/:/g, "");
  const [phase, setPhase] = useState<TimePhase>("midday");

  useEffect(() => {
    const syncPhase = () => setPhase(resolvePhase(new Date().getHours()));
    syncPhase();
    const id = window.setInterval(syncPhase, 15 * 60_000);
    return () => window.clearInterval(id);
  }, []);

  const theme = getGateThemeSpec(themeId);
  const progress = isUnlocked
    ? 1
    : mustDoTotal > 0
      ? Math.max(0, Math.min(1, mustDoCompleted / mustDoTotal))
      : 0;
  // Physical door parting offset inside clipped portal (0px sealed -> 23px wide open)
  const doorOffset = Math.round(progress * 23);

  const skyGradient =
    isUnlocked
      ? "linear-gradient(110deg, #091f19 0%, #103328 52%, #194738 100%)"
      : phase === "dawn"
        ? "linear-gradient(110deg, #241215 0%, #3d1d18 55%, #5c2d1e 100%)"
        : phase === "midday"
          ? "linear-gradient(110deg, #1b1013 0%, #291418 52%, #3a191e 100%)"
          : phase === "evening"
            ? "linear-gradient(110deg, #130c17 0%, #20111a 52%, #301419 100%)"
            : "linear-gradient(110deg, #0a0912 0%, #120f1c 55%, #1c1421 100%)";

  const phaseLabel =
    phase === "dawn"
      ? isVi
        ? "Bình minh khởi động"
        : "Dawn Sanctuary"
      : phase === "midday"
        ? isVi
          ? "Khung giờ tập trung"
          : "Midday Focus"
        : phase === "evening"
          ? isVi
            ? "Đêm tĩnh tại"
            : "Evening Sanctuary"
          : isVi
            ? "Giờ Ngủ bảo vệ"
            : "Bedtime Gate";

  const PhaseIcon =
    phase === "dawn" ? Sunrise : phase === "midday" ? Sun : phase === "evening" ? Sunset : Moon;

  const clipId = `sanctuary-arch-${uid}`;
  const lightGradId = `sanctuary-light-${uid}`;
  const stoneGradId = `sanctuary-stone-${uid}`;
  const doorGradId = `sanctuary-door-${uid}`;

  return (
    <div
      className="relative flex h-[102px] w-full items-center justify-between overflow-hidden border-b border-white/10 px-5 text-[#faf7f5] ring-1 ring-inset ring-white/10 sm:px-7"
      style={{ background: skyGradient }}
    >
      {/* Atmospheric horizon glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-50"
        style={{
          backgroundImage:
            "radial-gradient(circle at 82% 85%, " +
            (isUnlocked ? "rgba(52,211,153,0.45)" : "rgba(251,191,36,0.28)") +
            ", transparent 55%)",
        }}
      />

      <div className="relative z-10 flex items-center gap-3">
        <span className="flex size-9 items-center justify-center rounded-xl border border-white/15 bg-white/10 shadow-inner backdrop-blur-xs">
          <PhaseIcon className="size-4 text-[#fde68a]" />
        </span>
        <div>
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-white/70">
            {phaseLabel} · {isVi ? theme.nameVi : theme.nameEn}
          </p>
          <p className="mt-0.5 text-[13.5px] font-semibold text-white">
            {isUnlocked
              ? isVi
                ? "Cánh cổng đã mở toang — Chào mừng tự do!"
                : "The Gate stands open — Welcome to earned freedom!"
              : mustDoTotal > 0
                ? isVi
                  ? `Cánh cổng đang hé mở ${Math.round(progress * 100)}% (${mustDoCompleted}/${mustDoTotal} việc)`
                  : `Gate parting ${Math.round(progress * 100)}% (${mustDoCompleted}/${mustDoTotal} tasks)`
                : isVi
                  ? "Chốt việc Bắt buộc để dựng cổng hôm nay"
                  : "Commit Must-Do tasks to raise today's gate"}
          </p>
        </div>
      </div>

      {/* Sculpted Architectural Sanctuary Portal SVG */}
      <svg
        aria-hidden
        viewBox="0 0 144 84"
        className="relative z-10 hidden h-[80px] w-[136px] shrink-0 sm:block"
        fill="none"
      >
        <defs>
          <clipPath id={clipId}>
            <path d="M40 74V40a32 32 0 0 1 64 0v34H40Z" />
          </clipPath>
          <radialGradient id={lightGradId} cx="72" cy="56" r="38" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={isUnlocked ? "#6ee7b7" : "#fde68a"} stopOpacity="0.95" />
            <stop offset="55%" stopColor={isUnlocked ? "#10b981" : "#f59e0b"} stopOpacity="0.45" />
            <stop offset="100%" stopColor={isUnlocked ? "#064e3b" : "#451a03"} stopOpacity="0.1" />
          </radialGradient>
          <linearGradient id={stoneGradId} x1="32" y1="8" x2="112" y2="76" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={isUnlocked ? "#a7f3d0" : "#e7ded8"} />
            <stop offset="50%" stopColor={isUnlocked ? "#34d399" : "#b8a79e"} />
            <stop offset="100%" stopColor={isUnlocked ? "#065f46" : "#6b5a54"} />
          </linearGradient>
          <linearGradient id={doorGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#321f22" />
            <stop offset="100%" stopColor="#190e10" />
          </linearGradient>
        </defs>

        {/* Ground light spill reflection */}
        <ellipse
          cx="72"
          cy="76"
          rx={24 + doorOffset * 0.9}
          ry="4.2"
          fill={isUnlocked ? "#34d399" : "#fbbf24"}
          opacity={0.18 + progress * 0.25}
        />

        {/* Interior volumetric light & parting carved doors (strictly clipped inside arch!) */}
        <g clipPath={`url(#${clipId})`}>
          {/* Warm volumetric sanctuary glow */}
          <rect x="38" y="6" width="68" height="70" fill={`url(#${lightGradId})`} />
          {/* Subtle light rays */}
          <path d="M72 20 L52 74 H92 Z" fill="#ffffff" opacity={0.1 + progress * 0.14} />

          {/* Left Carved Sanctuary Door */}
          <g style={{ transform: `translateX(${-doorOffset}px)`, transition: "transform 700ms cubic-bezier(0.22, 1, 0.36, 1)" }}>
            <rect x="40" y="8" width="32" height="66" fill={`url(#${doorGradId})`} stroke="rgba(255,255,255,0.16)" strokeWidth="1" />
            {/* Recessed architectural door molding */}
            <rect x="45" y="24" width="21" height="20" rx="2" fill="none" stroke="rgba(253,230,138,0.28)" strokeWidth="1" />
            <rect x="45" y="48" width="21" height="20" rx="2" fill="none" stroke="rgba(253,230,138,0.22)" strokeWidth="1" />
            {/* Brass ring knocker */}
            <circle cx="67.5" cy="46" r="2.2" fill="none" stroke="#fbbf24" strokeWidth="1.2" />
          </g>

          {/* Right Carved Sanctuary Door */}
          <g style={{ transform: `translateX(${doorOffset}px)`, transition: "transform 700ms cubic-bezier(0.22, 1, 0.36, 1)" }}>
            <rect x="72" y="8" width="32" height="66" fill={`url(#${doorGradId})`} stroke="rgba(255,255,255,0.16)" strokeWidth="1" />
            <rect x="78" y="24" width="21" height="20" rx="2" fill="none" stroke="rgba(253,230,138,0.28)" strokeWidth="1" />
            <rect x="78" y="48" width="21" height="20" rx="2" fill="none" stroke="rgba(253,230,138,0.22)" strokeWidth="1" />
            {/* Brass ring knocker */}
            <circle cx="76.5" cy="46" r="2.2" fill="none" stroke="#fbbf24" strokeWidth="1.2" />
          </g>
        </g>

        {/* 3D Sculpted Voussoir Stone Archway (matches 3D Stone Portal aesthetic) */}
        <path
          d="M36 74V40a36 36 0 0 1 72 0v34"
          stroke={`url(#${stoneGradId})`}
          strokeWidth="8.5"
          strokeLinecap="butt"
        />
        {/* Carved voussoir mortar grooves along the arch & pillars */}
        {Array.from({ length: 9 }, (_, i) => {
          const angleDeg = 172 - (i / 8) * 164;
          const rad = (angleDeg * Math.PI) / 180;
          const x1 = 72 + Math.cos(rad) * 31.5;
          const y1 = 40 - Math.sin(rad) * 31.5;
          const x2 = 72 + Math.cos(rad) * 40.5;
          const y2 = 40 - Math.sin(rad) * 40.5;
          return (
            <line
              key={i}
              x1={x1.toFixed(1)}
              y1={y1.toFixed(1)}
              x2={x2.toFixed(1)}
              y2={y2.toFixed(1)}
              stroke="rgba(12,8,8,0.68)"
              strokeWidth="1.2"
            />
          );
        })}
        {[52, 63].map((py) => (
          <g key={py}>
            <line x1="31.5" y1={py} x2="40.5" y2={py} stroke="rgba(12,8,8,0.65)" strokeWidth="1.2" />
            <line x1="103.5" y1={py} x2="112.5" y2={py} stroke="rgba(12,8,8,0.65)" strokeWidth="1.2" />
          </g>
        ))}
        {/* Illuminated inner arch glow rim */}
        <path
          d="M40 74V40a32 32 0 0 1 64 0v34"
          stroke={isUnlocked ? "#6ee7b7" : "#fde68a"}
          strokeWidth="1.4"
          opacity={0.45 + progress * 0.45}
        />

        {/* Carved 3D Keystone Block at Apex */}
        <polygon
          points="65,1.5 79,1.5 76.5,11.5 67.5,11.5"
          fill={isUnlocked ? "#34d399" : "#fbbf24"}
          stroke="#fffbeb"
          strokeWidth="1"
        />

        {/* 3D Double-Tiered Column Base Plinths & Stone Threshold Steps */}
        <rect x="29" y="69" width="14" height="5.5" rx="1.3" fill={`url(#${stoneGradId})`} stroke="rgba(255,255,255,0.18)" strokeWidth="0.7" />
        <rect x="101" y="69" width="14" height="5.5" rx="1.3" fill={`url(#${stoneGradId})`} stroke="rgba(255,255,255,0.18)" strokeWidth="0.7" />
        <rect x="20" y="74" width="104" height="3.5" rx="1.75" fill="rgba(255,255,255,0.38)" />
      </svg>

      {/* Luminous bottom gate progress filament */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] bg-white/10">
        <div
          className="h-full transition-all duration-700 ease-out"
          style={{
            width: `${Math.max(4, Math.round(progress * 100))}%`,
            background: isUnlocked
              ? "linear-gradient(90deg, #34d399, #6ee7b7)"
              : "linear-gradient(90deg, #d97706, #fbbf24)",
            boxShadow: isUnlocked
              ? "0 0 10px rgba(52,211,153,0.75)"
              : "0 0 10px rgba(251,191,36,0.7)",
          }}
        />
      </div>
    </div>
  );
}
