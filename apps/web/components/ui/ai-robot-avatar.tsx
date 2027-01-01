"use client";

import { Heart } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type RobotMood =
  | "idle"
  | "listening"
  | "thinking"
  | "success"
  | "error"
  | "petted"
  | "alarm"
  | "focus"
  | "sleepy";

interface AiRobotAvatarProps {
  size?: number;
  mood?: RobotMood;
  petted?: boolean;
  className?: string;
  eyeOffset?: { x: number; y: number };
}

/** GateBot's translucent planet. All instances share the same mood and gaze API. */
export function AiRobotAvatar({
  size = 36,
  mood = "idle",
  petted = false,
  className,
  eyeOffset = { x: 0, y: 0 },
}: AiRobotAvatarProps) {
  const uid = useId().replace(/:/g, "");
  const happy = petted || mood === "petted" || mood === "success";
  const ex = Math.max(-2, Math.min(2, eyeOffset.x));
  const ey = Math.max(-2, Math.min(2, eyeOffset.y));
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center select-none",
        petted && "fg-buddy-squish",
        className,
      )}
    >
      <svg width={size} height={size} viewBox="0 0 112 100" fill="none">
        <defs>
          <radialGradient id={uid + "orb"} cx=".42" cy=".38" r=".68">
            <stop stopColor="#e3f6ff" stopOpacity=".88" />
            <stop offset=".54" stopColor="#98c7ed" stopOpacity=".9" />
            <stop offset=".85" stopColor="#608dc4" />
            <stop offset="1" stopColor="#c0f1ff" />
          </radialGradient>
          <linearGradient id={uid + "ring"}>
            <stop stopColor="#7ea7de" />
            <stop offset=".46" stopColor="#e0faff" />
            <stop offset="1" stopColor="#91c9f3" />
          </linearGradient>
        </defs>
        <ellipse cx="56" cy="91" rx="32" ry="4" fill="#1d356b" opacity=".22" />
        <g className="motion-safe:animate-[gatebot-orbit_5s_ease-in-out_infinite]">
          <ellipse
            cx="56"
            cy="52"
            rx="52"
            ry="10"
            transform="rotate(-14 56 52)"
            stroke="#a4dcff"
            strokeWidth="2.3"
          />
          <path
            d="M29 55Q2 68 13 73Q20 77 32 66M84 54Q108 64 99 70Q90 73 79 64"
            fill="#a5cff5"
            stroke="#d1f4ff"
            strokeWidth="1.5"
          />
          <path
            d="M19 53C19 28 32 11 56 11S93 29 93 53C93 76 81 85 56 85S19 76 19 53Z"
            fill={"url(#" + uid + "orb)"}
            stroke="#d7f6ff"
            strokeWidth="1.6"
          />
          <ellipse
            cx="39"
            cy="27"
            rx="7.5"
            ry="4.4"
            transform="rotate(-31 39 27)"
            fill="white"
            opacity=".85"
          />
          <circle cx="51" cy="22" r="2" fill="white" opacity=".65" />
          <g transform={"translate(" + ex + " " + ey + ")"} fill="#12132d">
            {[40, 72].map((x) => (
              <g key={x}>
                {happy || mood === "sleepy" ? (
                  <path
                    d={mood === "sleepy" ? "M-5 0q5 5 10 0" : "M-5 1q5-8 10 0"}
                    transform={"translate(" + x + " 48)"}
                    stroke="#12132d"
                    strokeLinecap="round"
                    strokeWidth="3.5"
                    fill="none"
                  />
                ) : (
                  <g>
                    <ellipse cx={x} cy="48" rx="5.7" ry="6.4" />
                    <circle cx={x + 1.5} cy="45.5" r="2" fill="white" />
                    <circle cx={x - 2} cy="50" r="1" fill="white" />
                  </g>
                )}
                <ellipse
                  cx={x}
                  cy="57"
                  rx="5"
                  ry="2.5"
                  fill="#ffaecf"
                  opacity={happy ? 0.95 : 0.4}
                />
              </g>
            ))}
            {mood === "listening" || mood === "alarm" ? (
              <circle cx="56" cy="54" r="3.5" />
            ) : (
              <path d="M49 53Q56 65 63 53Z" />
            )}
          </g>
          <path
            d="M6 64C7 77 108 51 106 39"
            stroke={"url(#" + uid + "ring)"}
            strokeWidth="4"
            strokeLinecap="round"
          />
          <path d="M7 65C18 74 103 50 105 40" stroke="white" opacity=".7" />
          {mood === "focus" && !happy && (
            <path d="M34 37l11 3m22 0 11-3" stroke="#203864" strokeWidth="3" strokeLinecap="round" />
          )}
          {mood === "alarm" && (
            <path d="M17 15l6 8m-14 3 8 4M95 15l-6 8m14 3-8 4" stroke="#ffd15f" strokeWidth="5" strokeLinecap="round" />
          )}
          {mood === "thinking" && (
            <g fill="#fff">
              {[0, 1, 2].map((i) => (
                <circle
                  key={i}
                  cx={76 + 7 * i}
                  cy={15 - i * 3}
                  r="2.5"
                  className="motion-safe:animate-pulse"
                  style={{ animationDelay: i * 150 + "ms" }}
                />
              ))}
            </g>
          )}
        </g>
      </svg>
    </span>
  );
}

export function useBotGaze(hostRef: React.RefObject<HTMLButtonElement | null>) {
  const [eyeOffset, setEyeOffset] = useState({ x: 0, y: 0 });
  useEffect(() => {
    let raf = 0;
    const onMove = (e: MouseEvent) => {
      if (raf || document.hidden || document.documentElement.dataset.motion === "reduced" ||
          window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        const rect = hostRef.current?.getBoundingClientRect();
        if (!rect?.width) return;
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
  }, [hostRef]);

  return eyeOffset;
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
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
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
  const eyeOffset = useBotGaze(hostRef);
  const [isNight, setIsNight] = useState(false);

  useEffect(() => {
    try {
      const saved = Number(
        window.localStorage.getItem("focusgate-buddy-pets") || "0",
      );
      if (Number.isFinite(saved)) setPetCount(saved);
    } catch {
      // ignore
    }
    const hr = new Date().getHours();
    setIsNight(hr >= 22 || hr < 6);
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
    <div
      className={cn("relative inline-flex flex-col items-center", className)}
    >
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
        <AiRobotAvatar
          size={size}
          mood={effectiveMood}
          petted={petted}
          eyeOffset={eyeOffset}
        />
      </button>
    </div>
  );
}
