"use client";

import { Circle, Cookie, Heart, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { InteractiveGateBuddy, type RobotMood } from "@/components/ui/ai-robot-avatar";
import { playBuddyChirp } from "@/lib/domain/relax-audio";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const BOND_STORAGE_KEY = "focusgate:relax-buddy-bond";

const CHEER_VI = [
  "Nghỉ một chút thôi rồi tụi mình quay lại chiến tiếp nhé!",
  "Bạn làm rất tốt rồi — uống ngụm nước đi nào!",
  "Hehe thích quá! Xoa đầu nữa đi~",
  "Bánh trà ngon tuyệt! GateBuddy đầy năng lượng rồi!",
  "Bắt được bóng rồi nè! Nhanh như chớp luôn!",
];

const CHEER_EN = [
  "Take a calm breather — we've got the next sprint together!",
  "You're doing great — grab a sip of water!",
  "Hehe that feels nice! More pets please~",
  "Yummy matcha treat! GateBuddy is recharged!",
  "Caught the ball! Lightning fast!",
];

export function GateBuddyPlayPanel({ isVi }: { isVi: boolean }) {
  const [mood, setMood] = useState<RobotMood>("idle");
  const [bond, setBond] = useState(0);
  const [bubble, setBubble] = useState<string>(
    isVi
      ? "Chào bạn! Mình ở đây chơi cùng bạn trong giờ nghỉ ngắn nè"
      : "Hey friend! I'm here to hang out during your short break",
  );
  const [ballPos, setBallPos] = useState<{ x: number; y: number } | null>(null);
  const [treatDrop, setTreatDrop] = useState(false);

  useEffect(() => {
    try {
      const saved = Number(window.localStorage.getItem(BOND_STORAGE_KEY) || "0");
      if (Number.isFinite(saved) && saved > 0) setBond(saved);
    } catch {
      // ignore
    }
  }, []);

  function addBond(amount: number, nextMood: RobotMood, message: string) {
    playBuddyChirp();
    setMood(nextMood);
    setBubble(message);
    setBond((prev) => {
      const updated = prev + amount;
      try {
        window.localStorage.setItem(BOND_STORAGE_KEY, String(updated));
      } catch {
        // ignore
      }
      return updated;
    });
    window.setTimeout(() => setMood("idle"), 1800);
  }

  function handlePet() {
    const list = isVi ? CHEER_VI : CHEER_EN;
    addBond(1, "petted", list[Math.floor(Math.random() * 3)]!);
  }

  function handleFeed() {
    setTreatDrop(true);
    window.setTimeout(() => setTreatDrop(false), 750);
    addBond(2, "success", isVi ? CHEER_VI[3]! : CHEER_EN[3]!);
  }

  function handleThrowBall() {
    const x = 18 + Math.random() * 64;
    const y = 18 + Math.random() * 44;
    setBallPos({ x, y });
    window.setTimeout(() => setBallPos(null), 1300);
    addBond(2, "success", isVi ? CHEER_VI[4]! : CHEER_EN[4]!);
  }

  const level = Math.floor(bond / 10) + 1;
  const bondInLevel = bond % 10;
  const bondPct = bondInLevel * 10;

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-2">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Heart className="size-4 text-accent" aria-hidden />
            {isVi ? "Góc Chơi Cùng GateBuddy" : "GateBuddy Play Corner"}
          </CardTitle>
          <p className="mt-0.5 text-[12px] text-muted">
            {isVi
              ? "Xoa đầu, cho ăn bánh trà hoặc ném bóng với linh vật đồng hành của bạn."
              : "Pet, feed matcha treats, or play fetch with your FocusGate companion."}
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-accent/35 bg-accent/10 px-2.5 py-0.5 text-[11px] font-semibold text-accent tabular-nums">
          {isVi ? `Thân thiết Lv.${level} (${bond})` : `Bond Lv.${level} (${bond})`}
        </span>
      </CardHeader>

      <CardContent className="pt-4">
        <div className="relative flex min-h-[260px] flex-col items-center justify-center overflow-hidden rounded-2xl border border-line bg-gradient-to-b from-surface-2/40 to-surface-2/80 px-4 py-6">
          {/* Speech bubble */}
          <div className="mb-4 max-w-md rounded-2xl border border-line bg-surface px-4 py-2 text-center text-[12.5px] font-medium text-ink shadow-xs">
            {bubble}
          </div>

          {/* Falling matcha treat */}
          {treatDrop ? (
            <span
              aria-hidden
              className="pointer-events-none absolute top-16 animate-bounce text-amber-500"
            >
              <Cookie className="size-6" />
            </span>
          ) : null}

          {/* Bouncing toy ball */}
          {ballPos ? (
            <span
              aria-hidden
              style={{ left: `${ballPos.x}%`, top: `${ballPos.y}%` }}
              className="pointer-events-none absolute animate-bounce text-emerald-500 transition-all duration-300"
            >
              <Circle className="size-6 fill-current" />
            </span>
          ) : null}

          <div className="mb-3 w-full max-w-xs">
            <div className="flex items-center justify-between text-[11px] text-muted tabular-nums">
              <span>{isVi ? `Cấp ${level}` : `Lv.${level}`}</span>
              <span>
                {bondInLevel}/10 → {isVi ? `Cấp ${level + 1}` : `Lv.${level + 1}`}
              </span>
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface">
              <div
                className="h-full rounded-full bg-accent transition-[width] duration-500 ease-out"
                style={{ width: `${bondPct}%` }}
              />
            </div>
          </div>

          <div className={cn("transition-transform duration-300", mood === "success" && "scale-110")}>
            <InteractiveGateBuddy size={124} baseMood={mood} isVi={isVi} />
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <Button type="button" size="sm" variant="primary" onClick={handlePet} className="active:scale-95">
              <Heart className="size-3.5" aria-hidden="true" />
              {isVi ? "Xoa đầu" : "Pet"}
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={handleFeed} className="active:scale-95">
              <Cookie className="size-3.5" aria-hidden="true" />
              {isVi ? "Cho ăn bánh trà" : "Feed treat"}
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={handleThrowBall} className="active:scale-95">
              <Sparkles className="size-3.5" aria-hidden="true" />
              {isVi ? "Ném bóng" : "Play fetch"}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
