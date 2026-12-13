"use client";

import { RotateCcw, Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { playBubblePop, playWoodblockKnock } from "@/lib/domain/relax-audio";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface Stone {
  x: number;
  y: number;
  rx: number;
  ry: number;
  rot: number;
}

const BUBBLE_COUNT = 30;
const BUBBLE_STORAGE_KEY = "focusgate:relax-bubbles-popped";
const WOODBLOCK_STORAGE_KEY = "focusgate:relax-woodblock-count";

export function ZenToysPanel({ isVi }: { isVi: boolean }) {
  // --- 1. Zen Sand Garden ---
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPosRef = useRef<{ x: number; y: number } | null>(null);
  const [stones, setStones] = useState<Stone[]>([
    { x: 0.3, y: 0.42, rx: 22, ry: 16, rot: -0.25 },
    { x: 0.72, y: 0.62, rx: 16, ry: 12, rot: 0.35 },
  ]);

  const drawBaseSand = useCallback((stoneList: Stone[]) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "#e9e3d5");
    grad.addColorStop(0.5, "#dfd7c6");
    grad.addColorStop(1, "#d5cbb8");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Soft horizontal Zen base ripples
    ctx.strokeStyle = "rgba(120, 108, 88, 0.14)";
    ctx.lineWidth = 1.5;
    for (let y = 14; y < h; y += 14) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Draw zen stones
    for (const s of stoneList) {
      ctx.save();
      ctx.translate(s.x * w, s.y * h);
      ctx.rotate(s.rot);
      ctx.fillStyle = "rgba(45, 42, 38, 0.22)";
      ctx.beginPath();
      ctx.ellipse(3, 5, s.rx, s.ry, 0, 0, Math.PI * 2);
      ctx.fill();

      const stoneGrad = ctx.createRadialGradient(-s.rx * 0.3, -s.ry * 0.3, 2, 0, 0, s.rx);
      stoneGrad.addColorStop(0, "#75716b");
      stoneGrad.addColorStop(1, "#3b3936");
      ctx.fillStyle = stoneGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, s.rx, s.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }, []);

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
    if (len < 1) return;
    const nx = -dy / len;
    const ny = dx / len;

    // 3-prong zen rake grooves
    for (const offset of [-8, 0, 8]) {
      const ox = nx * offset;
      const oy = ny * offset;

      ctx.strokeStyle = "rgba(255, 250, 240, 0.65)";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(from.x + ox - 1, from.y + oy - 1);
      ctx.lineTo(to.x + ox - 1, to.y + oy - 1);
      ctx.stroke();

      ctx.strokeStyle = "rgba(112, 98, 76, 0.38)";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(from.x + ox + 1, from.y + oy + 1);
      ctx.lineTo(to.x + ox + 1, to.y + oy + 1);
      ctx.stroke();
    }
  }

  // --- 2. Infinite Bubble Wrap ---
  const [popped, setPopped] = useState<boolean[]>(() => Array(BUBBLE_COUNT).fill(false));
  const [totalPopped, setTotalPopped] = useState(0);

  // --- 3. Wooden Fish (Mõ gỗ tĩnh tâm) ---
  const [woodCount, setWoodCount] = useState(0);
  const [woodBounce, setWoodBounce] = useState(false);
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
    setWoodBounce(true);
    window.setTimeout(() => setWoodBounce(false), 120);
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
    setFloaters((prev) => [...prev.slice(-4), { id, text }]);
    window.setTimeout(() => {
      setFloaters((prev) => prev.filter((f) => f.id !== id));
    }, 900);
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      {/* Zen Sand Garden */}
      <Card>
        <CardHeader className="flex-row items-center justify-between gap-2">
          <div>
            <CardTitle>{isVi ? "Vườn Cát Thiền (Zen Sand)" : "Zen Sand Garden"}</CardTitle>
            <p className="mt-0.5 text-[12px] text-muted">
              {isVi
                ? "Kéo chuột hoặc ngón tay để cào từng đường cát mượt mà."
                : "Drag your cursor or finger to rake calming sand ripples."}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                setStones([
                  {
                    x: 0.2 + Math.random() * 0.25,
                    y: 0.25 + Math.random() * 0.5,
                    rx: 18 + Math.random() * 8,
                    ry: 13 + Math.random() * 6,
                    rot: (Math.random() - 0.5) * 1.2,
                  },
                  {
                    x: 0.58 + Math.random() * 0.25,
                    y: 0.25 + Math.random() * 0.5,
                    rx: 14 + Math.random() * 8,
                    ry: 11 + Math.random() * 5,
                    rot: (Math.random() - 0.5) * 1.2,
                  },
                ])
              }
            >
              <Sparkles className="size-3.5" />
              {isVi ? "Đổi đá" : "Stones"}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => drawBaseSand(stones)}>
              <RotateCcw className="size-3.5" />
              {isVi ? "Lắc phẳng" : "Smooth"}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="pt-3">
          <canvas
            ref={canvasRef}
            width={640}
            height={360}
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
            className="h-[260px] w-full cursor-crosshair touch-none rounded-2xl border border-line/70 shadow-inner sm:h-[320px]"
          />
        </CardContent>
      </Card>

      {/* Right Column: Bubble Wrap + Wooden Fish */}
      <div className="space-y-4">
        <Card>
          <CardHeader className="flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>{isVi ? "Bóp Bóng Xốp Vô Cực" : "Infinite Bubble Wrap"}</CardTitle>
              <p className="mt-0.5 text-[11.5px] text-muted">
                {isVi
                  ? `Đã bóp ${totalPopped.toLocaleString("vi-VN")} quả · tự bơm lại khi nổ hết.`
                  : `${totalPopped.toLocaleString("en-US")} popped · auto-refills when cleared.`}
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
            <div className="grid grid-cols-6 gap-2">
              {popped.map((isPopped, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => popBubble(idx)}
                  aria-label={isVi ? `Bóng ${idx + 1}` : `Bubble ${idx + 1}`}
                  className={cn(
                    "aspect-square rounded-full border transition-all duration-150",
                    isPopped
                      ? "scale-90 border-line/40 bg-surface-2/30 shadow-inner"
                      : "border-accent/40 bg-gradient-to-br from-white/35 via-accent/20 to-accent/5 shadow-sm hover:scale-105 active:scale-90",
                  )}
                />
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>{isVi ? "Mõ Gỗ Tĩnh Tâm" : "Calm Woodblock"}</CardTitle>
              <p className="mt-0.5 text-[11.5px] text-muted">
                {isVi
                  ? `Gõ nhẹ để giải tỏa căng thẳng · Tổng ${woodCount.toLocaleString("vi-VN")} nhịp.`
                  : `Tap rhythmically to unwind · ${woodCount.toLocaleString("en-US")} taps.`}
              </p>
            </div>
          </CardHeader>
          <CardContent className="relative flex flex-col items-center justify-center py-4">
            <div className="pointer-events-none absolute top-1 flex flex-col items-center gap-0.5">
              {floaters.map((f) => (
                <span
                  key={f.id}
                  className="animate-bounce text-[12px] font-semibold text-accent"
                >
                  {f.text}
                </span>
              ))}
            </div>
            <button
              type="button"
              onClick={knockWoodblock}
              className={cn(
                "mt-3 flex size-24 flex-col items-center justify-center rounded-full border-2 border-amber-500/45 bg-gradient-to-b from-amber-500/20 to-amber-700/25 shadow-md transition-transform duration-100 hover:border-amber-400/70",
                woodBounce && "scale-92",
              )}
            >
              <span className="text-[32px] leading-none" aria-hidden>
                🪵
              </span>
              <span className="mt-1 text-[10.5px] font-semibold text-ink">
                {isVi ? "Gõ nhẹ" : "Tap"}
              </span>
            </button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
