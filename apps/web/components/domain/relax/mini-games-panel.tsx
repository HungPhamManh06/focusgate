"use client";

import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, RotateCcw, Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { playBubblePop, playKalimbaNote } from "@/lib/domain/relax-audio";
import {
  createInitial2048Board,
  createMemoryDeck,
  is2048GameOver,
  slide2048Board,
  spawn2048Tile,
  type Board2048,
  type Direction2048,
  type MemoryCard,
} from "@/lib/domain/relax-games";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const BEST_2048_KEY = "focusgate:relax-2048-best";

function tileStyle(value: number): string {
  if (value === 0) return "bg-surface-2/45 text-transparent border-line/40";
  if (value === 2) return "bg-emerald-500/15 text-ink border-emerald-500/25";
  if (value === 4) return "bg-emerald-500/25 text-ink border-emerald-500/35";
  if (value === 8) return "bg-teal-500/35 text-ink border-teal-400/45";
  if (value === 16) return "bg-sky-500/35 text-ink border-sky-400/45";
  if (value === 32) return "bg-indigo-500/40 text-white border-indigo-400/50";
  if (value === 64) return "bg-violet-500/45 text-white border-violet-400/55";
  if (value === 128) return "bg-amber-500/45 text-white border-amber-400/55";
  return "bg-accent text-accent-ink border-accent";
}

interface Firefly {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  phase: number;
  noteIdx: number;
  trail: Array<{ x: number; y: number }>;
}

export function MiniGamesPanel({ isVi }: { isVi: boolean }) {
  const [game, setGame] = useState<"2048" | "memory" | "firefly">("2048");

  // --- 2048 Zen ---
  const [board, setBoard] = useState<Board2048>(() => createInitial2048Board());
  const [score, setScore] = useState(0);
  const [bestScore, setBestScore] = useState(0);

  useEffect(() => {
    try {
      const saved = Number(window.localStorage.getItem(BEST_2048_KEY) || "0");
      if (Number.isFinite(saved) && saved > 0) setBestScore(saved);
    } catch {
      // ignore
    }
  }, []);

  const move2048 = useCallback((dir: Direction2048) => {
    setBoard((prev) => {
      const res = slide2048Board(prev, dir);
      if (!res.moved) return prev;
      if (res.gained > 0) playKalimbaNote(Math.min(7, Math.floor(Math.log2(res.gained))));
      setScore((s) => {
        const nextScore = s + res.gained;
        setBestScore((b) => {
          const nextBest = Math.max(b, nextScore);
          try {
            window.localStorage.setItem(BEST_2048_KEY, String(nextBest));
          } catch {
            // ignore
          }
          return nextBest;
        });
        return nextScore;
      });
      return spawn2048Tile(res.board);
    });
  }, []);

  useEffect(() => {
    if (game !== "2048") return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea") return;
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
        e.preventDefault();
        move2048("left");
      } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
        e.preventDefault();
        move2048("right");
      } else if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
        e.preventDefault();
        move2048("up");
      } else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
        e.preventDefault();
        move2048("down");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [game, move2048]);

  const gameOver2048 = is2048GameOver(board);

  // --- Memory Flip ---
  const [deck, setDeck] = useState<MemoryCard[]>(() => createMemoryDeck());
  const [flippedIds, setFlippedIds] = useState<string[]>([]);
  const [moves, setMoves] = useState(0);
  const lockFlipRef = useRef(false);

  function flipCard(card: MemoryCard) {
    if (lockFlipRef.current || card.matched || flippedIds.includes(card.id)) return;
    playBubblePop();
    const nextFlipped = [...flippedIds, card.id];
    setFlippedIds(nextFlipped);

    if (nextFlipped.length === 2) {
      setMoves((m) => m + 1);
      const first = deck.find((c) => c.id === nextFlipped[0]);
      const second = deck.find((c) => c.id === nextFlipped[1]);
      if (first && second && first.symbol === second.symbol) {
        playKalimbaNote(4);
        setDeck((prev) =>
          prev.map((c) =>
            c.id === first.id || c.id === second.id ? { ...c, matched: true } : c,
          ),
        );
        setFlippedIds([]);
      } else {
        lockFlipRef.current = true;
        window.setTimeout(() => {
          setFlippedIds([]);
          lockFlipRef.current = false;
        }, 650);
      }
    }
  }

  const allMatched = deck.every((c) => c.matched);

  // --- Firefly Catch Canvas ---
  const fireflyCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const firefliesRef = useRef<Firefly[]>([]);
  const burstsRef = useRef<Array<{ x: number; y: number; r: number; alpha: number }>>([]);
  const [caughtCount, setCaughtCount] = useState(0);

  useEffect(() => {
    if (game !== "firefly") return;
    const canvas = fireflyCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    if (firefliesRef.current.length === 0) {
      firefliesRef.current = Array.from({ length: 14 }, (_, i) => ({
        x: 40 + Math.random() * (w - 80),
        y: 40 + Math.random() * (h - 90),
        vx: (Math.random() - 0.5) * 0.95,
        vy: (Math.random() - 0.5) * 0.85,
        r: 7 + Math.random() * 4.5,
        phase: Math.random() * Math.PI * 2,
        noteIdx: i % 8,
        trail: [],
      }));
    }

    let raf = 0;
    const tick = (t: number) => {
      // Moonlit night sky gradient
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, "#050914");
      sky.addColorStop(0.65, "#0b1526");
      sky.addColorStop(1, "#0c1d1e");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // Crescent moon glow
      const moonGrad = ctx.createRadialGradient(w - 92, 56, 8, w - 92, 56, 70);
      moonGrad.addColorStop(0, "rgba(254, 249, 195, 0.35)");
      moonGrad.addColorStop(1, "rgba(254, 249, 195, 0)");
      ctx.fillStyle = moonGrad;
      ctx.beginPath();
      ctx.arc(w - 92, 56, 70, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#fef9c3";
      ctx.beginPath();
      ctx.arc(w - 92, 56, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#060c19";
      ctx.beginPath();
      ctx.arc(w - 85, 52, 14, 0, Math.PI * 2);
      ctx.fill();

      // Distant mountain silhouettes
      ctx.fillStyle = "rgba(12, 22, 36, 0.92)";
      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.lineTo(0, h - 68);
      ctx.quadraticCurveTo(w * 0.22, h - 118, w * 0.48, h - 72);
      ctx.quadraticCurveTo(w * 0.76, h - 126, w, h - 62);
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();

      // Swaying foreground grass silhouette
      ctx.strokeStyle = "rgba(18, 42, 34, 0.95)";
      ctx.lineWidth = 2;
      for (let gx = 8; gx < w; gx += 16) {
        const sway = Math.sin(t * 0.0018 + gx * 0.05) * 5;
        const gh = 18 + (gx % 3) * 8;
        ctx.beginPath();
        ctx.moveTo(gx, h);
        ctx.quadraticCurveTo(gx + sway * 0.5, h - gh * 0.5, gx + sway, h - gh);
        ctx.stroke();
      }

      for (const f of firefliesRef.current) {
        f.x += f.vx;
        f.y += f.vy;
        if (f.x < 24 || f.x > w - 24) f.vx *= -1;
        if (f.y < 24 || f.y > h - 42) f.vy *= -1;
        f.trail.push({ x: f.x, y: f.y });
        if (f.trail.length > 10) f.trail.shift();

        // Soft luminous motion trail
        for (let i = 0; i < f.trail.length; i += 1) {
          const pt = f.trail[i]!;
          const frac = (i + 1) / f.trail.length;
          ctx.fillStyle = `rgba(190, 242, 100, ${frac * 0.22})`;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, f.r * 0.45 * frac, 0, Math.PI * 2);
          ctx.fill();
        }

        const glow = 0.55 + 0.45 * Math.sin(t * 0.004 + f.phase);
        const grad = ctx.createRadialGradient(f.x, f.y, 1, f.x, f.y, f.r * 3.4);
        grad.addColorStop(0, `rgba(253, 224, 71, ${glow})`);
        grad.addColorStop(0.4, `rgba(134, 239, 172, ${glow * 0.55})`);
        grad.addColorStop(1, "rgba(134, 239, 172, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r * 3.4, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#fef08a";
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r * 0.52, 0, Math.PI * 2);
        ctx.fill();
      }

      burstsRef.current = burstsRef.current
        .map((b) => ({ ...b, r: b.r + 2.2, alpha: b.alpha - 0.035 }))
        .filter((b) => b.alpha > 0);
      for (const b of burstsRef.current) {
        ctx.strokeStyle = `rgba(253, 224, 71, ${b.alpha})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.stroke();
      }

      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [game]);

  function handleFireflyClick(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = fireflyCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;

    for (const f of firefliesRef.current) {
      if (Math.hypot(f.x - x, f.y - y) <= f.r * 3.4) {
        playKalimbaNote(f.noteIdx);
        burstsRef.current.push({ x: f.x, y: f.y, r: 8, alpha: 0.95 });
        f.x = 40 + Math.random() * (canvas.width - 80);
        f.y = 40 + Math.random() * (canvas.height - 80);
        f.noteIdx = (f.noteIdx + 1) % 8;
        setCaughtCount((c) => c + 1);
        return;
      }
    }
  }

  return (
    <Card>
      <CardHeader className="flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle>{isVi ? "Mini-Game Thư Giãn Nhẹ" : "Light Chill Mini-Games"}</CardTitle>
          <p className="mt-0.5 text-[12px] text-muted">
            {isVi
              ? "3 trò chơi giải trí ngắn, không quảng cáo, không gây nghiện."
              : "Three calm mini-games designed for quick 3-minute mental resets."}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "2048", vi: "2048 Zen", en: "2048 Zen" },
              { id: "memory", vi: "Lật Thẻ", en: "Memory Flip" },
              { id: "firefly", vi: "Bắt Đom Đóm", en: "Firefly Catch" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setGame(item.id)}
              className={cn(
                "rounded-full border px-3 py-1 text-[11.5px] font-medium transition-colors",
                game === item.id
                  ? "border-accent bg-accent/15 text-accent"
                  : "border-line bg-surface-2/50 text-muted hover:text-ink",
              )}
            >
              {isVi ? item.vi : item.en}
            </button>
          ))}
        </div>
      </CardHeader>

      <CardContent className="pt-4">
        {game === "2048" ? (
          <div className="mx-auto max-w-[360px]">
            <div className="mb-3 flex items-center justify-between gap-2 text-[12px]">
              <div className="flex gap-2 tabular-nums">
                <span className="rounded-xl border border-line bg-surface-2/60 px-3 py-1 font-semibold text-ink">
                  {isVi ? "Điểm" : "Score"}: {score}
                </span>
                <span className="rounded-xl border border-line bg-surface-2/60 px-3 py-1 text-muted">
                  {isVi ? "Cao nhất" : "Best"}: {bestScore}
                </span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setBoard(createInitial2048Board());
                  setScore(0);
                }}
              >
                <RotateCcw className="size-3.5" />
                {isVi ? "Ván mới" : "New"}
              </Button>
            </div>

            <div className="grid grid-cols-4 gap-2 rounded-2xl border border-line bg-surface-2/50 p-2.5">
              {board.flat().map((val, idx) => (
                <div
                  key={idx}
                  className={cn(
                    "flex aspect-square items-center justify-center rounded-xl border font-mono text-[20px] font-bold tabular-nums transition-all",
                    tileStyle(val),
                  )}
                >
                  {val > 0 ? val : ""}
                </div>
              ))}
            </div>

            {gameOver2048 ? (
              <p className="mt-2.5 text-center text-[12px] font-semibold text-accent">
                {isVi ? "Hết nước đi — bấm Ván mới để chơi tiếp!" : "No moves left — start a new board!"}
              </p>
            ) : null}

            {/* Mobile/Mouse directional pad */}
            <div className="mt-3 flex flex-col items-center gap-1.5">
              <Button type="button" size="sm" variant="outline" onClick={() => move2048("up")}>
                <ArrowUp className="size-4" />
              </Button>
              <div className="flex gap-1.5">
                <Button type="button" size="sm" variant="outline" onClick={() => move2048("left")}>
                  <ArrowLeft className="size-4" />
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => move2048("down")}>
                  <ArrowDown className="size-4" />
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => move2048("right")}>
                  <ArrowRight className="size-4" />
                </Button>
              </div>
              <p className="mt-1 text-[11px] text-muted">
                {isVi ? "Hỗ trợ phím mũi tên hoặc W A S D" : "Supports Arrow keys or W A S D"}
              </p>
            </div>
          </div>
        ) : game === "memory" ? (
          <div className="mx-auto max-w-[400px]">
            <div className="mb-3 flex items-center justify-between text-[12px]">
              <span className="font-medium text-ink-soft tabular-nums">
                {isVi ? `Số lượt lật: ${moves}` : `Moves: ${moves}`}
              </span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setDeck(createMemoryDeck());
                  setFlippedIds([]);
                  setMoves(0);
                }}
              >
                <RotateCcw className="size-3.5" />
                {isVi ? "Trộn lại" : "Shuffle"}
              </Button>
            </div>

            <div className="grid grid-cols-4 gap-2.5">
              {deck.map((card) => {
                const open = card.matched || flippedIds.includes(card.id);
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => flipCard(card)}
                    className={cn(
                      "flex aspect-square items-center justify-center rounded-2xl border text-[26px] transition-all duration-200",
                      card.matched
                        ? "border-success/45 bg-success-soft/45"
                        : open
                          ? "border-accent/55 bg-accent/15 scale-[1.02]"
                          : "border-line bg-surface-2/65 hover:border-accent/40",
                    )}
                  >
                    {open ? card.symbol : <Sparkles className="size-4 text-muted/60" />}
                  </button>
                );
              })}
            </div>

            {allMatched ? (
              <p className="mt-3 text-center text-[12.5px] font-semibold text-success">
                {isVi
                  ? `Hoàn thành sau ${moves} lượt lật!`
                  : `All 8 pairs matched in ${moves} moves!`}
              </p>
            ) : null}
          </div>
        ) : (
          <div>
            <div className="mb-2.5 flex items-center justify-between text-[12px]">
              <p className="text-muted">
                {isVi
                  ? "Chạm vào những chú đom đóm phát sáng để tạo giai điệu ngũ cung êm dịu."
                  : "Tap glowing fireflies to chime soft pentatonic notes."}
              </p>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line bg-surface-2 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-accent tabular-nums">
                <Sparkles className="size-3" aria-hidden="true" />
                {caughtCount}
              </span>
            </div>
            <canvas
              ref={fireflyCanvasRef}
              width={680}
              height={320}
              onPointerDown={handleFireflyClick}
              className="h-[280px] w-full cursor-pointer touch-none rounded-2xl border border-line/70 sm:h-[320px]"
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
