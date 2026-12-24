"use client";

import { Heart } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type RobotMood = "idle" | "listening" | "thinking" | "success" | "error" | "petted" | "focus" | "sleepy";

interface AiRobotAvatarProps {
  size?: number;
  mood?: RobotMood;
  petted?: boolean;
  className?: string;
  eyeOffset?: { x: number; y: number };
}

/**
 * GateBuddy — Cute Interactive Living Chibi AI Companion (SVG).
 * Articulated breathing torso, swaying head, blinking cursor-tracking eyes,
 * continuous barbell curls, and smooth pet hop + hearts (no hard sprite swaps!).
 */
export function AiRobotAvatar({
  size = 36,
  mood = "idle",
  petted = false,
  className,
  eyeOffset = { x: 0, y: 0 },
}: AiRobotAvatarProps) {
  const uid = useId().replace(/:/g, "");
  const bodyGradId = `gb-chibi-${uid}`;
  const isLifting = mood === "focus" || mood === "thinking";
  const isPetHappy = petted || mood === "petted";
  const isHappy = mood === "success" || isPetHappy;
  const isSleepy = mood === "sleepy" && !isPetHappy;

  const ex = Math.max(-1.6, Math.min(1.6, eyeOffset.x));
  const ey = Math.max(-1.2, Math.min(1.2, eyeOffset.y));

  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center select-none",
        isPetHappy && "fg-buddy-squish",
        className,
      )}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="overflow-visible"
      >
        <defs>
          <linearGradient id={bodyGradId} x1="16" y1="8" x2="48" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#8eb374" />
            <stop offset="55%" stopColor="#779c5f" />
            <stop offset="100%" stopColor="#62854d" />
          </linearGradient>
        </defs>

        {/* Listening side soundwaves */}
        {mood === "listening" && (
          <g stroke="#f43f5e" strokeWidth="2.2" strokeLinecap="round" opacity="0.85">
            <path d="M5 24v6" className="fg-robot-wave" />
            <path d="M9 20v14" className="fg-robot-wave" style={{ animationDelay: "120ms" }} />
            <path d="M55 20v14" className="fg-robot-wave" style={{ animationDelay: "180ms" }} />
            <path d="M59 24v6" className="fg-robot-wave" style={{ animationDelay: "60ms" }} />
          </g>
        )}

        {/* Success celebration sparkles */}
        {mood === "success" && (
          <g fill="#fbbf24">
            <path d="M10 8l1.3 3 3 1.3-3 1.3-1.3 3-1.3-3-3-1.3 3-1.3z" className="animate-pulse" />
            <path d="M54 9l1 2.2 2.2 1-2.2 1-1 2.2-1-2.2-2.2-1 2.2-1z" className="animate-pulse" style={{ animationDelay: "180ms" }} />
          </g>
        )}

        {/* Petted floating hearts */}
        {isPetHappy && (
          <g fill="#fb7185">
            <path
              d="M15 11c0-1.6 2-2.2 2.8-.8.8-1.4 2.8-.8 2.8.8 0 1.8-2.8 3.4-2.8 3.4S15 12.8 15 11z"
              className="fg-buddy-heart"
            />
            <path
              d="M44 9c0-1.4 1.8-2 2.5-.7.7-1.3 2.5-.7 2.5.7 0 1.6-2.5 3-2.5 3S44 10.6 44 9z"
              className="fg-buddy-heart"
              style={{ animationDelay: "140ms" }}
            />
          </g>
        )}

        {/* Sleepy nightcap + Zzz */}
        {isSleepy && (
          <g>
            <path d="M18 14 C22 3 40 3 48 11 L43 16 Z" fill="#4c6b94" />
            <circle cx="49" cy="11" r="2.6" fill="#fef3c7" />
            <text x="48" y="8" fill="#cbd5e1" fontSize="8" fontWeight="700" className="fg-buddy-zzz">
              zZ
            </text>
          </g>
        )}

        {/* Ground shadow */}
        <ellipse cx="32" cy="59.5" rx="14" ry="2.6" fill="#000000" opacity="0.22" />

        {/* Little stubby cream feet */}
        <ellipse cx="25.5" cy="57.2" rx="5.2" ry="3.4" fill="#e5f2d6" />
        <ellipse cx="38.5" cy="57.2" rx="5.2" ry="3.4" fill="#e5f2d6" />

        {/* Chunky rounded chibi torso (gentle continuous breathing) */}
        <g className="fg-buddy-breathe">
          <rect
            x="19.5"
            y="39"
            width="25"
            height="18"
            rx="9"
            fill={`url(#${bodyGradId})`}
          />
        </g>

        {/* Articulated swaying head group */}
        <g className="fg-buddy-head-sway">
        {/* Chunky rounded-square chibi head */}
        <rect
          x="15.5"
          y="10.5"
          width="33"
          height="32.5"
          rx="12.5"
          fill={`url(#${bodyGradId})`}
        />

        {/* Sporty cream headband across forehead */}
        <path
          d="M16.2 19.2 Q32 16.2 47.8 19.2 L47.4 23 Q32 20 16.6 23 Z"
          fill="#e5f2d6"
          opacity="0.94"
        />

        {/* Rosy cheeks */}
        <ellipse
          cx="21.5"
          cy="33.5"
          rx="2.6"
          ry="1.6"
          fill="#fda4af"
          opacity={isHappy ? "0.78" : "0.42"}
        />
        <ellipse
          cx="42.5"
          cy="33.5"
          rx="2.6"
          ry="1.6"
          fill="#fda4af"
          opacity={isHappy ? "0.78" : "0.42"}
        />

        {/* Expressive Eyes */}
        {isHappy ? (
          <g stroke="#1b2416" strokeWidth="2.4" strokeLinecap="round" fill="none">
            <path d="M22.2 30.2 Q25.5 26.2 28.8 30.2" />
            <path d="M35.2 30.2 Q38.5 26.2 41.8 30.2" />
          </g>
        ) : isSleepy ? (
          <g stroke="#1b2416" strokeWidth="2.2" strokeLinecap="round" fill="none">
            <path d="M22.5 29.8 Q25.5 31.8 28.5 29.8" />
            <path d="M35.5 29.8 Q38.5 31.8 41.5 29.8" />
          </g>
        ) : mood === "error" ? (
          <g fill="#1b2416">
            <circle cx="25.5" cy="29.5" r="2.2" />
            <circle cx="38.5" cy="29.5" r="2.2" />
          </g>
        ) : (
          <g className="fg-robot-blink" style={{ transformOrigin: "32px 29.5px" }}>
            <circle cx={25.5 + ex} cy={29.5 + ey} r={mood === "listening" ? 2.8 : 2.4} fill="#1b2416" />
            <circle cx={38.5 + ex} cy={29.5 + ey} r={mood === "listening" ? 2.8 : 2.4} fill="#1b2416" />
            <circle cx={24.8 + ex} cy={28.7 + ey} r="0.85" fill="#ffffff" />
            <circle cx={37.8 + ex} cy={28.7 + ey} r="0.85" fill="#ffffff" />
          </g>
        )}

        {/* Cute tiny cat ω smile */}
        {mood === "error" ? (
          <path
            d="M29.2 36.2 Q32 34.4 34.8 36.2"
            stroke="#1b2416"
            strokeWidth="2"
            strokeLinecap="round"
            fill="none"
          />
        ) : mood === "listening" ? (
          <circle cx="32" cy="35.6" r="2" fill="#1b2416" />
        ) : (
          <path
            d="M28.6 34.8 Q30.3 37.2 32 35.3 Q33.7 37.2 35.4 34.8"
            stroke="#1b2416"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        )}
        </g>

        {/* Props & Stubby Paws */}
        {isLifting ? (
          <g className="fg-buddy-barbell">
            {/* Cute mini barbell inspired by reference */}
            <rect x="7.5" y="45.8" width="49" height="2.6" rx="1.3" fill="#9ca3af" />
            <rect x="9.5" y="42.5" width="3.8" height="9.2" rx="1.6" fill="#6b7280" />
            <rect x="13.8" y="44" width="2.8" height="6.2" rx="1.2" fill="#9ca3af" />
            <rect x="50.7" y="42.5" width="3.8" height="9.2" rx="1.6" fill="#6b7280" />
            <rect x="47.4" y="44" width="2.8" height="6.2" rx="1.2" fill="#9ca3af" />
            {/* Cream paws gripping the bar */}
            <circle cx="23.5" cy="47.1" r="4" fill="#e5f2d6" />
            <circle cx="40.5" cy="47.1" r="4" fill="#e5f2d6" />
          </g>
        ) : (
          <g>
            {/* Resting / waving stubby cream paws */}
            <circle cx="21.5" cy={mood === "success" ? 41.5 : 46.5} r="3.8" fill="#e5f2d6" />
            <circle cx="42.5" cy={mood === "success" ? 41.5 : 46.5} r="3.8" fill="#e5f2d6" />
          </g>
        )}
      </svg>
    </span>
  );
}

const PET_WHISPERS_VI = [
  "Hihi nhột quá! Cố thêm chút nữa nhé 💚",
  "Xoa đầu lấy năng lượng nè! ✨",
  "Bạn làm tốt lắm, mình luôn ở đây cổ vũ!",
  "Cố lên! Hoàn thành nốt việc rồi nghỉ nhé 🌿",
  "Hehe thích quá! Bấm 1 phiên 25p nào 🏋️",
];

const PET_WHISPERS_EN = [
  "Hehe that tickles! Keep going 💚",
  "Head-pat energy boost! ✨",
  "You're doing great, I'm cheering for you!",
  "Finish one more task and earn your break 🌿",
  "Yay! Ready for a 25m sprint? 🏋️",
];

function playSoftBoop() {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(520, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(780, ctx.currentTime + 0.09);
    gain.gain.setValueAtTime(0.05, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.15);
    window.setTimeout(() => void ctx.close(), 220);
  } catch {
    // Ignore audio errors
  }
}

/**
 * Interactive Perched GateBuddy — tracks mouse cursor, squishes & floats hearts
 * when petted, plays a tiny soft boop, and shows a playful cheer whisper.
 */
export function InteractiveGateBuddy({
  size = 56,
  baseMood = "idle",
  isVi = true,
  className,
}: {
  size?: number;
  baseMood?: RobotMood;
  isVi?: boolean;
  className?: string;
}) {
  const hostRef = useRef<HTMLButtonElement | null>(null);
  const [petted, setPetted] = useState(false);
  const [whisper, setWhisper] = useState<string | null>(null);
  const [petCount, setPetCount] = useState(0);
  const [eyeOffset, setEyeOffset] = useState({ x: 0, y: 0 });
  const [isNight, setIsNight] = useState(false);

  useEffect(() => {
    try {
      const saved = Number(window.localStorage.getItem("focusgate-buddy-pets") || "0");
      if (Number.isFinite(saved)) setPetCount(saved);
    } catch {
      // ignore
    }
    const hr = new Date().getHours();
    setIsNight(hr >= 22 || hr < 6);
  }, []);

  useEffect(() => {
    let raf = 0;
    const onMove = (e: MouseEvent) => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        const rect = hostRef.current?.getBoundingClientRect();
        if (!rect) return;
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dx = (e.clientX - cx) / 140;
        const dy = (e.clientY - cy) / 140;
        setEyeOffset({
          x: Math.max(-1.4, Math.min(1.4, dx)),
          y: Math.max(-1.0, Math.min(1.0, dy)),
        });
      });
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => {
      window.removeEventListener("mousemove", onMove);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, []);

  function handlePet() {
    playSoftBoop();
    setPetted(true);
    const next = petCount + 1;
    setPetCount(next);
    try {
      window.localStorage.setItem("focusgate-buddy-pets", String(next));
    } catch {
      // ignore
    }
    const pool = isVi ? PET_WHISPERS_VI : PET_WHISPERS_EN;
    setWhisper(pool[next % pool.length] ?? pool[0]!);
    window.setTimeout(() => setPetted(false), 620);
    window.setTimeout(() => setWhisper(null), 3200);
  }

  const effectiveMood: RobotMood =
    baseMood === "idle" && isNight ? "sleepy" : baseMood;

  return (
    <div className={cn("relative inline-flex flex-col items-center", className)}>
      {whisper ? (
        <div
          role="status"
          className="fg-animate-in pointer-events-none absolute bottom-full right-0 z-30 mb-1.5 w-max max-w-[220px] rounded-2xl rounded-br-sm border border-line bg-surface/96 px-3 py-1.5 text-[11px] font-medium text-ink shadow-lift backdrop-blur-md"
        >
          {whisper}
          {petCount > 0 ? (
            <span className="ml-1.5 inline-flex items-center gap-1 font-mono text-[11px] text-rose-400">
              <Heart className="size-3" aria-hidden="true" />
              {petCount}
            </span>
          ) : null}
        </div>
      ) : null}
      <button
        ref={hostRef}
        type="button"
        onClick={handlePet}
        title={
          isVi
            ? `Xoa đầu GateBuddy (đã xoa ${petCount} lần)`
            : `Pet GateBuddy (${petCount} pets)`
        }
        aria-label={isVi ? "Xoa đầu GateBuddy" : "Pet GateBuddy"}
        className="group cursor-pointer rounded-full p-0.5 transition-transform hover:scale-105 focus:outline-none"
      >
        <AiRobotAvatar size={size} mood={effectiveMood} petted={petted} eyeOffset={eyeOffset} />
      </button>
    </div>
  );
}
