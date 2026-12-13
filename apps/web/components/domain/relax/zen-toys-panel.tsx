"use client";

import { RotateCcw, Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  playBubblePop,
  playSandRakeTick,
  playWoodblockKnock,
} from "@/lib/domain/relax-audio";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface Stone {
  x: number;
  y: number;
  rx: number;
  ry: number;
  rot: number;
  mossOffset: number;
}

type RakeTool = "5-prong" | "3-prong" | "finger";

const BUBBLE_COUNT = 30;
const BUBBLE_STORAGE_KEY = "focusgate:relax-bubbles-popped";
const WOODBLOCK_STORAGE_KEY = "focusgate:relax-woodblock-count";

export function ZenToysPanel({ isVi }: { isVi: boolean }) {
  // --- 1. Photorealistic Zen Sand Garden ---
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const grainCacheRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPosRef = useRef<{ x: number; y: number } | null>(null);
  const [rakeTool, setRakeTool] = useState<RakeTool>("5-prong");
  const [shaking, setShaking] = useState(false);
  const [stones, setStones] = useState<Stone[]>([
    { x: 0.28, y: 0.42, rx: 28, ry: 20, rot: -0.22, mossOffset: 0.35 },
    { x: 0.72, y: 0.62, rx: 20, ry: 15, rot: 0.34, mossOffset: -0.25 },
  ]);

  const ensureGrainCanvas = useCallback((w: number, h: number) => {
    if (
      grainCacheRef.current &&
      grainCacheRef.current.width === w &&
      grainCacheRef.current.height === h
    ) {
      return grainCacheRef.current;
    }
    const off = document.createElement("canvas");
    off.width = w;
    off.height = h;
    const octx = off.getContext("2d");
    if (!octx) return off;

    const grad = octx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "#ebe3d2");
    grad.addColorStop(0.5, "#e0d6c2");
    grad.addColorStop(1, "#d3c6ae");
    octx.fillStyle = grad;
    octx.fillRect(0, 0, w, h);

    // Procedural fine sand grain texture
    const imgData = octx.getImageData(0, 0, w, h);
    const px = imgData.data;
    for (let i = 0; i < px.length; i += 4) {
      const noise = (Math.random() - 0.5) * 20;
      px[i] = Math.min(255, Math.max(0, px[i]! + noise));
      px[i + 1] = Math.min(255, Math.max(0, px[i + 1]! + noise));
      px[i + 2] = Math.min(255, Math.max(0, px[i + 2]! + noise));
    }
    octx.putImageData(imgData, 0, 0);

    // Subtle Kyoto horizontal base grooves
    for (let y = 12; y < h; y += 12) {
      octx.strokeStyle = "rgba(255, 252, 244, 0.42)";
      octx.lineWidth = 1.6;
      octx.beginPath();
      octx.moveTo(0, y - 0.8);
      octx.lineTo(w, y - 0.8);
      octx.stroke();

      octx.strokeStyle = "rgba(115, 99, 76, 0.16)";
      octx.lineWidth = 1.2;
      octx.beginPath();
      octx.moveTo(0, y + 0.8);
      octx.lineTo(w, y + 0.8);
      octx.stroke();
    }

    grainCacheRef.current = off;
    return off;
  }, []);

  const drawBaseSand = useCallback(
    (stoneList: Stone[]) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const w = canvas.width;
      const h = canvas.height;
      const grain = ensureGrainCanvas(w, h);
      ctx.drawImage(grain, 0, 0);

      // Draw concentric Kyoto sand rings around each stone, then the 3D stone + moss
      for (const s of stoneList) {
        const cx = s.x * w;
        const cy = s.y * h;

        for (let ring = 1; ring <= 3; ring += 1) {
          const pad = ring * 11;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(s.rot);
          ctx.strokeStyle = "rgba(255, 252, 245, 0.55)";
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.ellipse(0, -1, s.rx + pad, s.ry + pad * 0.85, 0, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = "rgba(105, 90, 68, 0.28)";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.ellipse(0, 1, s.rx + pad, s.ry + pad * 0.85, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Ground shadow
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(s.rot);
        ctx.fillStyle = "rgba(32, 28, 22, 0.34)";
        ctx.beginPath();
        ctx.ellipse(5, 7, s.rx * 1.04, s.ry * 1.02, 0, 0, Math.PI * 2);
        ctx.fill();

        // Sculpted stone body
        const stoneGrad = ctx.createRadialGradient(
          -s.rx * 0.35,
          -s.ry * 0.35,
          2,
          0,
          0,
          s.rx * 1.15,
        );
        stoneGrad.addColorStop(0, "#8f8b84");
        stoneGrad.addColorStop(0.55, "#54514c");
        stoneGrad.addColorStop(1, "#2a2926");
        ctx.fillStyle = stoneGrad;
        ctx.beginPath();
        ctx.ellipse(0, 0, s.rx, s.ry, 0, 0, Math.PI * 2);
        ctx.fill();

        // Soft moss patch on stone shoulder
        const mossGrad = ctx.createRadialGradient(
          s.rx * s.mossOffset,
          -s.ry * 0.15,
          1,
          s.rx * s.mossOffset,
          -s.ry * 0.15,
          s.rx * 0.48,
        );
        mossGrad.addColorStop(0, "rgba(74, 124, 68, 0.82)");
        mossGrad.addColorStop(1, "rgba(45, 82, 42, 0)");
        ctx.fillStyle = mossGrad;
        ctx.beginPath();
        ctx.ellipse(
          s.rx * s.mossOffset,
          -s.ry * 0.15,
          s.rx * 0.48,
          s.ry * 0.38,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();
        ctx.restore();
      }
    },
    [ensureGrainCanvas],
  );

  useEffect(() => {
    drawBaseSand(stones);
  }, [drawBaseSand, stones]);

  function getCanvasCoords(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function rakeStroke(from: { x: number; y: number }, to: { x: number; y: number }) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy);
    if (len < 1.2) return;
    const nx = -dy / len;
    const ny = dx / len;

    playSandRakeTick(len);

    const offsets =
      rakeTool === "5-prong"
        ? [-16, -8, 0, 8, 16]
        : rakeTool === "3-prong"
          ? [-10, 0, 10]
          : [0];
    const ridgeWidth = rakeTool === "finger" ? 9 : 4.2;
    const grooveWidth = rakeTool === "finger" ? 6 : 2.5;

    for (const offset of offsets) {
      const ox = nx * offset;
      const oy = ny * offset;

      // Lit ridge above the groove
      ctx.strokeStyle = "rgba(255, 252, 245, 0.72)";
      ctx.lineWidth = ridgeWidth;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(from.x + ox - 1.3, from.y + oy - 1.3);
      ctx.lineTo(to.x + ox - 1.3, to.y + oy - 1.3);
      ctx.stroke();

      // Shadowed sand trough
      ctx.strokeStyle = "rgba(104, 88, 65, 0.44)";
      ctx.lineWidth = grooveWidth;
      ctx.beginPath();
      ctx.moveTo(from.x + ox + 1.2, from.y + oy + 1.2);
      ctx.lineTo(to.x + ox + 1.2, to.y + oy + 1.2);
      ctx.stroke();
    }

    // Tiny displaced sand specks along stroke edge
    ctx.fillStyle = "rgba(255, 250, 238, 0.65)";
    for (let i = 0; i < 3; i += 1) {
      const sx = to.x + (Math.random() - 0.5) * 28;
      const sy = to.y + (Math.random() - 0.5) * 28;
      ctx.fillRect(sx, sy, 1.5, 1.5);
    }
  }

  function handleSmoothSand() {
    setShaking(true);
    playSandRakeTick(18);
    window.setTimeout(() => {
      drawBaseSand(stones);
      setShaking(false);
    }, 320);
  }

  // --- 2. 3D Glossy Swipe-to-Pop Bubble Wrap ---
  const [popped, setPopped] = useState<boolean[]>(() => Array(BUBBLE_COUNT).fill(false));
  const [justPoppedIdx, setJustPoppedIdx] = useState<number | null>(null);
  const [totalPopped, setTotalPopped] = useState(0);
  const swipingBubblesRef = useRef(false);

  // --- 3. Sculpted SVG Wooden Fish + Swinging Mallet ---
  const [woodCount, setWoodCount] = useState(0);
  const [woodHit, setWoodHit] = useState(false);
  const [ripples, setRipples] = useState<number[]>([]);
  const [floaters, setFloaters] = useState<Array<{ id: number; text: string }>>([]);

  useEffect(() => {
    try {
      const b = Number(window.localStorage.getItem(BUBBLE_STORAGE_KEY) || "0");
      if (Number.isFinite(b) && b > 0) setTotalPopped(b);
      const w = Number(window.localStorage.getItem(WOODBLOCK_STORAGE_KEY) || "0");
      if (Number.isFinite(w) && w > 0) setWoodCount(w);
    } catch {
      // ignore
    }
  }, []);

  function popBubble(idx: number) {
    if (popped[idx]) return;
    playBubblePop();
    setJustPoppedIdx(idx);
    window.setTimeout(() => {
      setJustPoppedIdx((curr) => (curr === idx ? null : curr));
    }, 260);

    const next = [...popped];
    next[idx] = true;
    const allDone = next.every(Boolean);
    setPopped(allDone ? Array(BUBBLE_COUNT).fill(false) : next);
    setTotalPopped((prev) => {
      const updated = prev + 1;
      try {
        window.localStorage.setItem(BUBBLE_STORAGE_KEY, String(updated));
      } catch {
        // ignore
      }
      return updated;
    });
  }

  function knockWoodblock() {
    playWoodblockKnock();
    setWoodHit(true);
    window.setTimeout(() => setWoodHit(false), 150);

    const rid = Date.now() + Math.random();
    setRipples((prev) => [...prev.slice(-3), rid]);
    window.setTimeout(() => {
      setRipples((prev) => prev.filter((id) => id !== rid));
    }, 650);

    setWoodCount((prev) => {
      const next = prev + 1;
      try {
        window.localStorage.setItem(WOODBLOCK_STORAGE_KEY, String(next));
      } catch {
        // ignore
      }
      return next;
    });

    const phrases = isVi
      ? ["+1 Bình An", "+1 Tĩnh Tâm", "+1 Nhẹ Nhàng", "+1 Thả Lỏng"]
      : ["+1 Calm", "+1 Peace", "+1 Clarity", "+1 Ease"];
    const id = Date.now() + Math.random();
    const text = phrases[Math.floor(Math.random() * phrases.length)]!;
    setFloaters((prev) => [...prev.slice(-3), { id, text }]);
    window.setTimeout(() => {
      setFloaters((prev) => prev.filter((f) => f.id !== id));
    }, 850);
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      {/* 1. Photorealistic Zen Sand Garden */}
      <Card>
        <CardHeader className="flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>{isVi ? "Vườn Cát Thiền (Karesansui)" : "Zen Sand Garden"}</CardTitle>
            <p className="mt-0.5 text-[12px] text-muted">
              {isVi
                ? "Kéo tay cào từng đường cát 3D — có hạt cát mịn & tiếng cát sột soạt."
                : "Drag to rake 3D sand grooves with real procedural grain & soft rustle."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "5-prong", vi: "5 răng", en: "5-prong" },
                { id: "3-prong", vi: "3 răng", en: "3-prong" },
                { id: "finger", vi: "Ngón tay", en: "Finger" },
              ] as const
            ).map((tool) => (
              <button
                key={tool.id}
                type="button"
                onClick={() => setRakeTool(tool.id)}
                className={cn(
                  "rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors",
                  rakeTool === tool.id
                    ? "border-accent bg-accent/20 text-accent"
                    : "border-line bg-surface-2/60 text-muted hover:text-ink",
                )}
              >
                {isVi ? tool.vi : tool.en}
              </button>
            ))}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                setStones([
                  {
                    x: 0.22 + Math.random() * 0.24,
                    y: 0.28 + Math.random() * 0.44,
                    rx: 22 + Math.random() * 10,
                    ry: 16 + Math.random() * 7,
                    rot: (Math.random() - 0.5) * 1.1,
                    mossOffset: 0.25,
                  },
                  {
                    x: 0.58 + Math.random() * 0.24,
                    y: 0.28 + Math.random() * 0.44,
                    rx: 17 + Math.random() * 9,
                    ry: 13 + Math.random() * 6,
                    rot: (Math.random() - 0.5) * 1.1,
                    mossOffset: -0.25,
                  },
                ])
              }
            >
              <Sparkles className="size-3.5" />
              {isVi ? "Đổi đá" : "Stones"}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={handleSmoothSand}>
              <RotateCcw className="size-3.5" />
              {isVi ? "Lắc phẳng" : "Smooth"}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="pt-3">
          {/* Hinoki Japanese wood frame */}
          <div
            className={cn(
              "rounded-[22px] p-[7px] shadow-[0_12px_32px_-12px_rgba(0,0,0,0.65)] transition-transform duration-150",
              shaking && "translate-x-1 -rotate-[0.4deg]",
            )}
            style={{
              background:
                "linear-gradient(145deg, #b88c5a 0%, #8b6239 48%, #654322 100%)",
            }}
          >
            <div className="relative overflow-hidden rounded-2xl shadow-[inset_0_4px_14px_rgba(45,32,16,0.45)]">
              <canvas
                ref={canvasRef}
                width={680}
                height={380}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  drawingRef.current = true;
                  lastPosRef.current = getCanvasCoords(e);
                }}
                onPointerMove={(e) => {
                  if (!drawingRef.current || !lastPosRef.current) return;
                  const next = getCanvasCoords(e);
                  rakeStroke(lastPosRef.current, next);
                  lastPosRef.current = next;
                }}
                onPointerUp={() => {
                  drawingRef.current = false;
                  lastPosRef.current = null;
                }}
                className="block h-[270px] w-full cursor-crosshair touch-none sm:h-[340px]"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Right Column: 3D Swipe-to-Pop Bubble Wrap + Sculpted SVG Wooden Fish */}
      <div className="space-y-4">
        <Card>
          <CardHeader className="flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>{isVi ? "Bóp Bóng Xốp 3D" : "3D Bubble Wrap"}</CardTitle>
              <p className="mt-0.5 text-[11.5px] text-muted">
                {isVi
                  ? `Đã bóp ${totalPopped.toLocaleString("vi-VN")} quả · bấm hoặc giữ quẹt lướt nổ liên thanh.`
                  : `${totalPopped.toLocaleString("en-US")} popped · tap or hold & swipe to rapid-pop.`}
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setPopped(Array(BUBBLE_COUNT).fill(false))}
            >
              <RotateCcw className="size-3.5" />
            </Button>
          </CardHeader>
          <CardContent className="pt-2">
            <div
              onPointerUp={() => {
                swipingBubblesRef.current = false;
              }}
              onPointerLeave={() => {
                swipingBubblesRef.current = false;
              }}
              className="grid grid-cols-6 gap-2.5 rounded-2xl border border-line/60 bg-surface-2/35 p-3 select-none"
            >
              {popped.map((isPopped, idx) => {
                const bursting = justPoppedIdx === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    onPointerDown={() => {
                      swipingBubblesRef.current = true;
                      popBubble(idx);
                    }}
                    onPointerEnter={() => {
                      if (swipingBubblesRef.current) popBubble(idx);
                    }}
                    aria-label={isVi ? `Bóng ${idx + 1}` : `Bubble ${idx + 1}`}
                    className={cn(
                      "relative aspect-square rounded-full transition-all duration-150",
                      isPopped
                        ? "scale-[0.9] border border-white/10 bg-black/25 shadow-[inset_0_2px_6px_rgba(0,0,0,0.45)]"
                        : "border border-white/30 shadow-[inset_0_-4px_8px_rgba(0,0,0,0.28),0_3px_8px_rgba(0,0,0,0.22)] hover:scale-[1.06] active:scale-90",
                    )}
                    style={
                      isPopped
                        ? undefined
                        : {
                            background:
                              "radial-gradient(circle at 32% 28%, rgba(255,255,255,0.58) 0%, rgba(167,243,208,0.26) 34%, rgba(74,222,128,0.12) 72%, rgba(255,255,255,0.22) 100%)",
                          }
                    }
                  >
                    {/* Curved glassy specular highlight */}
                    {!isPopped ? (
                      <span
                        aria-hidden
                        className="pointer-events-none absolute top-[14%] left-[18%] h-[28%] w-[42%] -rotate-25 rounded-full bg-white/65 blur-[0.8px]"
                      />
                    ) : (
                      /* Wrinkled deflated plastic crease */
                      <span
                        aria-hidden
                        className="pointer-events-none absolute inset-[26%] rounded-full border border-dashed border-white/15"
                      />
                    )}
                    {/* Burst shockwave ring */}
                    {bursting ? (
                      <span
                        aria-hidden
                        className="pointer-events-none absolute -inset-1 animate-ping rounded-full border-2 border-accent/80"
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Sculpted SVG Wooden Fish + Swinging Mallet */}
        <Card>
          <CardHeader className="flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>{isVi ? "Mõ Gỗ Tĩnh Tâm" : "Sculpted Calm Woodblock"}</CardTitle>
              <p className="mt-0.5 text-[11.5px] text-muted">
                {isVi
                  ? `Gõ nhịp trầm ấm xả căng thẳng · Tổng ${woodCount.toLocaleString("vi-VN")} nhịp.`
                  : `Resonant hollow woodblock · ${woodCount.toLocaleString("en-US")} taps.`}
              </p>
            </div>
          </CardHeader>
          <CardContent className="relative flex flex-col items-center justify-center overflow-hidden py-5">
            <div className="pointer-events-none absolute top-2 flex flex-col items-center gap-0.5">
              {floaters.map((f) => (
                <span
                  key={f.id}
                  className="animate-bounce text-[12px] font-semibold text-amber-300 drop-shadow"
                >
                  {f.text}
                </span>
              ))}
            </div>

            <button
              type="button"
              onClick={knockWoodblock}
              aria-label={isVi ? "Gõ mõ gỗ" : "Tap wooden fish"}
              className="group relative mt-2 flex h-32 w-48 items-center justify-center focus-visible:outline-none"
            >
              {/* Expanding sound ripple rings */}
              {ripples.map((rid) => (
                <span
                  key={rid}
                  aria-hidden
                  className="pointer-events-none absolute size-24 animate-ping rounded-full border border-amber-400/60"
                />
              ))}

              {/* Swinging wooden mallet */}
              <svg
                viewBox="0 0 120 60"
                className={cn(
                  "pointer-events-none absolute -top-2 right-1 z-20 h-14 w-24 origin-[85%_80%] transition-transform duration-100",
                  woodHit ? "-rotate-[28deg]" : "rotate-[6deg] group-hover:rotate-[10deg]",
                )}
              >
                <line
                  x1="108"
                  y1="48"
                  x2="34"
                  y2="24"
                  stroke="#b47b44"
                  strokeWidth="6"
                  strokeLinecap="round"
                />
                <circle cx="28" cy="22" r="11" fill="#d97706" stroke="#78350f" strokeWidth="2" />
                <circle cx="25" cy="18" r="3.5" fill="#fde68a" opacity="0.6" />
              </svg>

              {/* Sculpted Mokugyo wooden fish on red silk cushion */}
              <svg
                viewBox="0 0 180 125"
                className={cn(
                  "relative z-10 h-28 w-40 drop-shadow-[0_10px_18px_rgba(0,0,0,0.48)] transition-transform duration-100",
                  woodHit && "scale-[0.94]",
                )}
              >
                <defs>
                  <radialGradient id="fg-wood-body" cx="38%" cy="28%" r="68%">
                    <stop offset="0%" stopColor="#d69553" />
                    <stop offset="55%" stopColor="#9a5624" />
                    <stop offset="100%" stopColor="#52290d" />
                  </radialGradient>
                  <linearGradient id="fg-cushion" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#7f1d1d" />
                    <stop offset="50%" stopColor="#b91c1c" />
                    <stop offset="100%" stopColor="#7f1d1d" />
                  </linearGradient>
                </defs>
                {/* Red silk cushion */}
                <ellipse cx="90" cy="108" rx="64" ry="11" fill="url(#fg-cushion)" />
                <ellipse cx="90" cy="105" rx="58" ry="7" fill="rgba(254,202,202,0.18)" />
                {/* Carved wooden body */}
                <path
                  d="M32 72 C32 34, 62 18, 94 18 C128 18, 152 38, 152 72 C152 94, 132 104, 92 104 C54 104, 32 94, 32 72 Z"
                  fill="url(#fg-wood-body)"
                  stroke="#3b1d09"
                  strokeWidth="2.5"
                />
                {/* Glossy highlight arc */}
                <path
                  d="M54 36 C72 24, 108 24, 126 36"
                  fill="none"
                  stroke="rgba(254,243,199,0.42)"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                {/* Acoustic resonant slit + circular eye */}
                <path
                  d="M42 74 C68 68, 110 68, 140 76"
                  fill="none"
                  stroke="#231004"
                  strokeWidth="6"
                  strokeLinecap="round"
                />
                <circle cx="52" cy="73" r="6" fill="#1e0e04" />
                <circle cx="132" cy="75" r="5" fill="#1e0e04" />
              </svg>
            </button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
