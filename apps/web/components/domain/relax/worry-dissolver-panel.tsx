"use client";

import { Flame, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { playPaperBurnSfx, playWorryDissolveSfx } from "@/lib/domain/relax-audio";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface AshEmber {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  heat: number; // 1 = glowing ember, 0 = dark ash flake
  rot: number;
  vrot: number;
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const paragraphs = text.split(/\r?\n/);
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let current = words[0]!;
    for (let i = 1; i < words.length; i += 1) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i]!;
      }
    }
    lines.push(current);
  }
  return lines.slice(0, 8);
}

export function WorryDissolverPanel({ isVi }: { isVi: boolean }) {
  const [text, setText] = useState("");
  const [burningText, setBurningText] = useState<string | null>(null);
  const [releasedCount, setReleasedCount] = useState(0);
  const [calmMessage, setCalmMessage] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!burningText) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const paperX = 56;
    const paperY = 26;
    const paperW = w - 112;
    const paperH = h - 52;

    // Pre-render the paper sheet with the user's real text onto an offscreen canvas
    const paperCanvas = document.createElement("canvas");
    paperCanvas.width = w;
    paperCanvas.height = h;
    const pctx = paperCanvas.getContext("2d");
    if (pctx) {
      const pGrad = pctx.createLinearGradient(paperX, paperY, paperX, paperY + paperH);
      pGrad.addColorStop(0, "#f5efe2");
      pGrad.addColorStop(1, "#e7dcc5");
      pctx.fillStyle = pGrad;
      pctx.beginPath();
      pctx.roundRect(paperX, paperY, paperW, paperH, 14);
      pctx.fill();

      // Subtle ruled stationery lines
      pctx.strokeStyle = "rgba(120, 100, 72, 0.14)";
      pctx.lineWidth = 1;
      for (let ly = paperY + 42; ly < paperY + paperH - 14; ly += 26) {
        pctx.beginPath();
        pctx.moveTo(paperX + 20, ly);
        pctx.lineTo(paperX + paperW - 20, ly);
        pctx.stroke();
      }

      // Draw the user's exact words
      pctx.fillStyle = "#2b2118";
      pctx.font = "500 16px Inter, system-ui, sans-serif";
      const lines = wrapLines(pctx, burningText, paperW - 48);
      lines.forEach((line, idx) => {
        pctx.fillText(line, paperX + 24, paperY + 38 + idx * 26);
      });
    }

    const particles: AshEmber[] = [];
    const startTime = performance.now();
    const burnDuration = 2250;
    const totalDuration = 3400;
    let raf = 0;

    const burnWave = (x: number, progress: number) => {
      const baseLine = paperY + paperH - progress * (paperH + 34);
      return (
        baseLine +
        Math.sin(x * 0.032 + progress * 9) * 10 +
        Math.cos(x * 0.078 - progress * 6) * 5
      );
    };

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const burnProgress = Math.min(1, elapsed / burnDuration);

      ctx.clearRect(0, 0, w, h);

      if (burnProgress < 1) {
        // Clip the unburned upper portion of the paper
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(w, 0);
        ctx.lineTo(w, burnWave(w, burnProgress));
        for (let x = w; x >= 0; x -= 8) {
          ctx.lineTo(x, burnWave(x, burnProgress));
        }
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(paperCanvas, 0, 0);

        // Charred dark-brown scorch band right above the flame front
        ctx.beginPath();
        ctx.moveTo(paperX, burnWave(paperX, burnProgress));
        for (let x = paperX; x <= paperX + paperW; x += 8) {
          ctx.lineTo(x, burnWave(x, burnProgress));
        }
        ctx.strokeStyle = "rgba(38, 18, 8, 0.92)";
        ctx.lineWidth = 14;
        ctx.stroke();

        // Glowing orange-gold ember edge
        ctx.strokeStyle = "#f97316";
        ctx.shadowColor = "#fb923c";
        ctx.shadowBlur = 16;
        ctx.lineWidth = 5;
        ctx.stroke();

        ctx.strokeStyle = "#fef08a";
        ctx.shadowBlur = 8;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();

        // Spawn rising embers & ash flakes along the active burn line
        for (let i = 0; i < 6; i += 1) {
          const sx = paperX + Math.random() * paperW;
          const sy = burnWave(sx, burnProgress);
          if (sy >= paperY - 6 && sy <= paperY + paperH + 6) {
            particles.push({
              x: sx,
              y: sy,
              vx: (Math.random() - 0.5) * 1.3,
              vy: -0.9 - Math.random() * 2.1,
              size: 1.6 + Math.random() * 3.4,
              alpha: 0.95,
              heat: Math.random() < 0.62 ? 1 : 0.15,
              rot: Math.random() * Math.PI * 2,
              vrot: (Math.random() - 0.5) * 0.14,
            });
          }
        }
      }

      // Update & draw embers and ash flakes
      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i]!;
        p.x += p.vx + Math.sin(elapsed * 0.006 + p.rot) * 0.45;
        p.y += p.vy;
        p.vy -= 0.018;
        p.rot += p.vrot;
        p.heat = Math.max(0, p.heat - 0.015);
        p.alpha -= 0.011;

        if (p.alpha <= 0.01) {
          particles.splice(i, 1);
          continue;
        }

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = p.alpha;
        if (p.heat > 0.35) {
          ctx.fillStyle = p.heat > 0.7 ? "#fde047" : "#fb923c";
          ctx.shadowColor = "#f97316";
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.75, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = "#57534e";
          ctx.fillRect(-p.size * 0.7, -p.size * 0.45, p.size * 1.4, p.size * 0.9);
        }
        ctx.restore();
      }

      if (elapsed < totalDuration || particles.length > 0) {
        raf = window.requestAnimationFrame(tick);
      } else {
        setBurningText(null);
        setCalmMessage(true);
        window.setTimeout(() => setCalmMessage(false), 3200);
      }
    };

    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [burningText]);

  function handleBurn() {
    const trimmed = text.trim();
    if (!trimmed || burningText) return;
    playPaperBurnSfx();
    playWorryDissolveSfx();
    setCalmMessage(false);
    setBurningText(trimmed);
    setText("");
    setReleasedCount((c) => c + 1);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Flame className="size-4 text-orange-400" aria-hidden />
          {isVi ? "Hũ Đốt Nỗi Lo (Worry Dissolver)" : "Worry Dissolver"}
        </CardTitle>
        <p className="mt-0.5 text-[12px] text-muted">
          {isVi
            ? "Viết ra điều đang làm bạn căng thẳng — tờ giấy sẽ bốc cháy thật từ dưới lên thành than hồng và tro bay."
            : "Write down what is weighing on you — watch the actual note burn from bottom to top into glowing embers & ash."}
        </p>
      </CardHeader>

      <CardContent className="pt-3">
        <div className="relative overflow-hidden rounded-2xl border border-orange-500/20 bg-gradient-to-b from-black/45 via-surface-2/40 to-orange-950/25 p-4">
          {burningText ? (
            <div className="relative flex h-[230px] w-full items-center justify-center">
              <canvas
                ref={canvasRef}
                width={680}
                height={230}
                className="h-full w-full"
              />
            </div>
          ) : (
            <div className="mx-auto max-w-2xl">
              {text.length === 0 ? (
                <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-muted">
                    {isVi ? "Gợi ý nhanh:" : "Quick prompts:"}
                  </span>
                  {(isVi
                    ? ["Áp lực deadline hôm nay", "Đầu óc đang hơi quá tải", "Lo lắng vẩn vơ khó tập trung"]
                    : ["Overwhelmed by today's deadline", "Mind feels noisy and scattered", "Anxious about unfinished work"]
                  ).map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => setText(prompt)}
                      className="rounded-full border border-orange-500/25 bg-surface/75 px-2.5 py-0.5 text-[11px] text-ink-soft transition-colors hover:border-orange-400/60 hover:text-ink"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              ) : null}
              <textarea
                rows={4}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                    e.preventDefault();
                    handleBurn();
                  }
                }}
                placeholder={
                  isVi
                    ? "Ví dụ: Mình đang hơi áp lực với deadline tối nay… (Ctrl+Enter để đốt ngay)"
                    : "Example: Feeling overwhelmed by this afternoon's deadline… (Ctrl+Enter to burn)"
                }
                className="w-full resize-none rounded-xl border border-line/70 bg-surface/85 p-3.5 text-[13.5px] leading-relaxed text-ink placeholder:text-muted outline-none focus:border-orange-400/70"
              />
              {calmMessage ? (
                <p className="mt-2.5 text-center text-[12.5px] font-medium text-amber-300">
                  {isVi
                    ? "Nỗi lo đã hóa tro tàn và tan vào gió nhẹ. Hít thở sâu nhé!"
                    : "Released into warm ash and light. Take a calm breath."}
                </p>
              ) : null}
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-muted">
              <ShieldCheck className="size-3.5 text-success" aria-hidden />
              {isVi
                ? "Riêng tư tuyệt đối · không gửi lên máy chủ, không lưu trữ."
                : "100% private · never sent to a server or stored anywhere."}
            </span>

            <div className="flex items-center gap-2.5">
              {releasedCount > 0 ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-300">
                  <Flame className="size-3.5" aria-hidden="true" />
                  {isVi
                    ? `Đã đốt ${releasedCount} nỗi lo`
                    : `Burned ${releasedCount} ${releasedCount === 1 ? "note" : "notes"}`}
                </span>
              ) : null}
              <Button
                type="button"
                size="sm"
                variant="primary"
                disabled={text.trim().length === 0 || Boolean(burningText)}
                onClick={handleBurn}
                className="bg-gradient-to-r from-orange-500 to-amber-500 text-black font-semibold hover:opacity-95"
              >
                <Flame className="size-3.5" />
                {isVi ? "Đốt thành tro & Thả trôi" : "Burn & Let Go"}
              </Button>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
