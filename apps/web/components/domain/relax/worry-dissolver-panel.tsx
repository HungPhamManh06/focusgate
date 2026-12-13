"use client";

import { Flame, ShieldCheck, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { playWorryDissolveSfx } from "@/lib/domain/relax-audio";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  color: string;
}

export function WorryDissolverPanel({ isVi }: { isVi: boolean }) {
  const [text, setText] = useState("");
  const [dissolving, setDissolving] = useState(false);
  const [releasedCount, setReleasedCount] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);

  useEffect(() => {
    if (!dissolving) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    const tick = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const alive: Particle[] = [];
      for (const p of particlesRef.current) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy -= 0.025;
        p.vx += (Math.random() - 0.5) * 0.08;
        p.alpha -= 0.012;
        if (p.alpha > 0.01) {
          alive.push(p);
          ctx.globalAlpha = p.alpha;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      particlesRef.current = alive;
      if (alive.length > 0) {
        raf = window.requestAnimationFrame(tick);
      } else {
        setDissolving(false);
      }
    };

    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [dissolving]);

  function handleDissolve() {
    const trimmed = text.trim();
    if (!trimmed) return;
    playWorryDissolveSfx();

    const w = 640;
    const h = 220;
    const colors = ["#fde68a", "#86efac", "#93c5fd", "#f0abfc", "#ffffff"];
    const count = Math.min(260, Math.max(110, trimmed.length * 5));
    particlesRef.current = Array.from({ length: count }, () => ({
      x: 110 + Math.random() * (w - 220),
      y: 70 + Math.random() * 85,
      vx: (Math.random() - 0.5) * 1.4,
      vy: -0.6 - Math.random() * 1.8,
      size: 1.5 + Math.random() * 3,
      alpha: 0.75 + Math.random() * 0.25,
      color: colors[Math.floor(Math.random() * colors.length)]!,
    }));

    setText("");
    setReleasedCount((c) => c + 1);
    setDissolving(true);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Flame className="size-4 text-accent" aria-hidden />
          {isVi ? "Hũ Đốt Nỗi Lo (Worry Dissolver)" : "Worry Dissolver"}
        </CardTitle>
        <p className="mt-0.5 text-[12px] text-muted">
          {isVi
            ? "Viết ra điều đang làm bạn bực bội hay phân tâm, rồi thả nó tan thành ánh sáng."
            : "Type out whatever is stressing or distracting you, then watch it dissolve into light."}
        </p>
      </CardHeader>

      <CardContent className="pt-3">
        <div className="relative overflow-hidden rounded-2xl border border-line bg-surface-2/45 p-4">
          <canvas
            ref={canvasRef}
            width={640}
            height={220}
            className="pointer-events-none absolute inset-0 h-full w-full"
          />

          <textarea
            rows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              isVi
                ? "Ví dụ: Mình đang hơi áp lực với deadline tối nay…"
                : "Example: Feeling overwhelmed by this afternoon's deadline…"
            }
            className="relative z-10 w-full resize-none rounded-xl border border-line/70 bg-surface/80 p-3 text-[13px] text-ink placeholder:text-muted outline-none focus:border-accent"
          />

          <div className="relative z-10 mt-3 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-muted">
              <ShieldCheck className="size-3.5 text-success" aria-hidden />
              {isVi
                ? "Riêng tư tuyệt đối · không gửi lên máy chủ, không lưu trữ."
                : "100% private · never sent to a server or stored anywhere."}
            </span>

            <div className="flex items-center gap-2">
              {releasedCount > 0 ? (
                <span className="text-[11px] font-medium text-accent">
                  {isVi
                    ? `✨ Đã thả trôi ${releasedCount} nỗi lo`
                    : `✨ Released ${releasedCount} ${releasedCount === 1 ? "worry" : "worries"}`}
                </span>
              ) : null}
              <Button
                type="button"
                size="sm"
                variant="primary"
                disabled={text.trim().length === 0}
                onClick={handleDissolve}
              >
                <Sparkles className="size-3.5" />
                {isVi ? "Hoá tro & Thả trôi" : "Dissolve & Let Go"}
              </Button>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
