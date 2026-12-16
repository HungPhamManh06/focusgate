"use client";

import { CloudRain, MoonStar, Snowflake, Sun } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { type RobotMood } from "@/components/ui/ai-robot-avatar";
import { cn } from "@/lib/utils";

type WeatherMode = "sunset" | "rain" | "snow" | "galaxy";

interface GateBuddyRoomDioramaProps {
  activeDecorIds: string[];
  buddyMood: RobotMood;
  buddyStageLevel: number;
  isVi: boolean;
  onBuddyInteract?: () => void;
}

interface Vec2 {
  x: number;
  y: number;
}

interface BuddyState {
  x: number; // room grid 0..10
  y: number; // room grid 0..10
  tx: number;
  ty: number;
  waitTimer: number;
  hopPhase: number;
  heartTimer: number;
  bubble: string | null;
  bubbleTimer: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  alpha: number;
}

const WAYPOINTS: Array<{ x: number; y: number; msgVi: string; msgEn: string }> = [
  { x: 4.8, y: 3.3, msgVi: "Cố lên bạn ơi! 💻", msgEn: "You got this! 💻" },
  { x: 7.4, y: 6.4, msgVi: "Làm vài hiệp tạ nào! 💪", msgEn: "Gym break time! 💪" },
  { x: 6.8, y: 2.5, msgVi: "Ngoài cửa sổ đẹp quá ✨", msgEn: "Cozy view outside ✨" },
  { x: 3.2, y: 6.8, msgVi: "Ngủ đủ giấc nha 🌙", msgEn: "Rest well tonight 🌙" },
  { x: 5.2, y: 5.5, msgVi: "Mình đang tuần tra phòng 🤖", msgEn: "Patrolling the room 🤖" },
];

export function GateBuddyRoomDiorama({
  activeDecorIds,
  buddyMood,
  buddyStageLevel,
  isVi,
  onBuddyInteract,
}: GateBuddyRoomDioramaProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [weather, setWeather] = useState<WeatherMode>(() => {
    if (activeDecorIds.includes("galaxy")) return "galaxy";
    if (activeDecorIds.includes("rain")) return "rain";
    return "sunset";
  });

  // Sync weather automatically if user toggles Rain or Galaxy decor in shop
  useEffect(() => {
    if (activeDecorIds.includes("galaxy")) setWeather("galaxy");
    else if (activeDecorIds.includes("rain")) setWeather("rain");
  }, [activeDecorIds]);

  const buddyRef = useRef<BuddyState>({
    x: 5.4,
    y: 5.4,
    tx: 4.8,
    ty: 3.3,
    waitTimer: 1.4,
    hopPhase: 0,
    heartTimer: 0,
    bubble: null,
    bubbleTimer: 0,
  });

  const pointerTiltRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const weatherRef = useRef<WeatherMode>(weather);
  weatherRef.current = weather;
  const decorRef = useRef<string[]>(activeDecorIds);
  decorRef.current = activeDecorIds;
  const moodRef = useRef<RobotMood>(buddyMood);
  moodRef.current = buddyMood;
  const stageRef = useRef<number>(buddyStageLevel);
  stageRef.current = buddyStageLevel;
  const isViRef = useRef<boolean>(isVi);
  isViRef.current = isVi;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Weather particles
    const particles: Particle[] = Array.from({ length: 46 }, () => ({
      x: Math.random() * 900,
      y: Math.random() * 440,
      vx: -1.4 - Math.random() * 1.2,
      vy: 3.2 + Math.random() * 3.5,
      len: 8 + Math.random() * 10,
      alpha: 0.25 + Math.random() * 0.55,
    }));

    let rafId = 0;
    let lastTs = performance.now();

    const W = 920;
    const H = 430;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = W * dpr;
    canvas.height = H * dpr;

    const tileW = 28;
    const tileH = 14.5;

    function getOrigin(): Vec2 {
      return {
        x: W * 0.5 + pointerTiltRef.current.x * 10,
        y: 122 + pointerTiltRef.current.y * 6,
      };
    }

    // True Isometric 3D projection: x goes down-right (along right wall), y goes down-left (along left wall), z goes UP
    function iso(x: number, y: number, z = 0): Vec2 {
      const origin = getOrigin();
      return {
        x: origin.x + (x - y) * tileW,
        y: origin.y + (x + y) * tileH - z * 24,
      };
    }

    function poly(pts: Vec2[], fill: string, stroke?: string, lineWidth = 1) {
      if (!ctx) return;
      ctx.beginPath();
      ctx.moveTo(pts[0]!.x, pts[0]!.y);
      for (let i = 1; i < pts.length; i += 1) {
        ctx.lineTo(pts[i]!.x, pts[i]!.y);
      }
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lineWidth;
        ctx.stroke();
      }
    }

    // Draws an extruded 3D isometric box from (x, y, z) with dimensions (dx, dy, dz)
    function drawBox(
      x: number,
      y: number,
      z: number,
      dx: number,
      dy: number,
      dz: number,
      topColor: string,
      leftColor: string,
      rightColor: string,
      strokeColor?: string,
    ) {
      // Top face (z + dz)
      const t0 = iso(x, y, z + dz);
      const t1 = iso(x + dx, y, z + dz);
      const t2 = iso(x + dx, y + dy, z + dz);
      const t3 = iso(x, y + dy, z + dz);

      // Bottom visible corners
      const b1 = iso(x + dx, y, z);
      const b2 = iso(x + dx, y + dy, z);
      const b3 = iso(x, y + dy, z);

      // Left-front face (facing +y)
      poly([t3, t2, b2, b3], leftColor, strokeColor, 0.7);
      // Right-front face (facing +x)
      poly([t1, t2, b2, b1], rightColor, strokeColor, 0.7);
      // Top face
      poly([t0, t1, t2, t3], topColor, strokeColor, 0.7);
    }

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const t = now * 0.001;

      const curWeather = weatherRef.current;
      const curDecor = decorRef.current;
      const hasNeon = curDecor.includes("neon");
      const hasBonsai = curDecor.includes("bonsai");
      const hasMatcha = curDecor.includes("matcha");
      const hasCat = curDecor.includes("cat");
      const hasTrophy = curDecor.includes("trophy");

      ctx.save();
      ctx.scale(dpr, dpr);

      // 0. Atmospheric Deep Twilight Backdrop (Chill Corner Steam vibe)
      const bgGrad = ctx.createRadialGradient(W * 0.52, H * 0.48, 40, W * 0.5, H * 0.5, 520);
      if (curWeather === "galaxy") {
        bgGrad.addColorStop(0, "#241345");
        bgGrad.addColorStop(0.55, "#110a24");
        bgGrad.addColorStop(1, "#070412");
      } else if (curWeather === "rain") {
        bgGrad.addColorStop(0, "#19213c");
        bgGrad.addColorStop(0.55, "#0e1226");
        bgGrad.addColorStop(1, "#070914");
      } else if (curWeather === "snow") {
        bgGrad.addColorStop(0, "#202344");
        bgGrad.addColorStop(0.55, "#111328");
        bgGrad.addColorStop(1, "#080917");
      } else {
        bgGrad.addColorStop(0, "#2c1744");
        bgGrad.addColorStop(0.52, "#150b28");
        bgGrad.addColorStop(1, "#090514");
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      // Subtle floating outer glow halo behind the isometric room
      const halo = ctx.createRadialGradient(W * 0.53, H * 0.48, 30, W * 0.53, H * 0.48, 290);
      halo.addColorStop(0, curWeather === "rain" ? "rgba(56,189,248,0.22)" : "rgba(232,121,249,0.24)");
      halo.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, W, H);

      const S = 10; // Room size 10 x 10
      const wallH = 5.4;

      // 1. Room Base Slab & Floor Shadow
      const f0 = iso(0, 0, 0);
      const f1 = iso(S, 0, 0);
      const f2 = iso(S, S, 0);
      const f3 = iso(0, S, 0);

      // Outer floor drop shadow
      const sh0 = iso(0.1, 0.1, -0.55);
      const sh1 = iso(S + 0.2, 0.1, -0.55);
      const sh2 = iso(S + 0.2, S + 0.2, -0.55);
      const sh3 = iso(0.1, S + 0.2, -0.55);
      poly([sh0, sh1, sh2, sh3], "rgba(0, 0, 0, 0.52)");

      // Room Floor Thickness (3D floating diorama cut-out)
      drawBox(0, 0, -0.45, S, S, 0.45, "#241b35", "#181026", "#130c1f");

      // Hardwood Plank Floor Lines
      for (let i = 1; i < S; i += 1) {
        ctx.beginPath();
        const pA = iso(i, 0, 0.01);
        const pB = iso(i, S, 0.01);
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pB.x, pB.y);
        ctx.strokeStyle = "rgba(10, 6, 18, 0.42)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // 2. Back-Left Wall (along x=0, y: 0..S) & Back-Right Wall (along y=0, x: 0..S)
      const wl0 = iso(0, 0, 0);
      const wl1 = iso(0, S, 0);
      const wl2 = iso(0, S, wallH);
      const wl3 = iso(0, 0, wallH);
      poly([wl0, wl1, wl2, wl3], hasNeon ? "#291c48" : "#251c42", "#3b2c63", 1);

      const wr0 = iso(0, 0, 0);
      const wr1 = iso(S, 0, 0);
      const wr2 = iso(S, 0, wallH);
      const wr3 = iso(0, 0, wallH);
      poly([wr0, wr1, wr2, wr3], "#332250", "#46316b", 1);

      // Thick 3D Coral-Pink Wall Top Caps (signature Chill Corner diorama rim!)
      drawBox(-0.35, -0.35, 0, 0.35, S + 0.35, wallH, "#f3a2b2", "#201738", "#18112a");
      drawBox(0, -0.35, 0, S + 0.35, 0.35, wallH, "#f7b2be", "#24193f", "#1d1433");

      // 3. Large Glowing Panoramic Window on Back-Right Wall (y=0, x: 3.2..8.6, z: 1.5..4.6)
      const wX1 = 3.4;
      const wX2 = 8.6;
      const wZ1 = 1.45;
      const wZ2 = 4.6;
      const wp0 = iso(wX1, 0.02, wZ2);
      const wp1 = iso(wX2, 0.02, wZ2);
      const wp2 = iso(wX2, 0.02, wZ1);
      const wp3 = iso(wX1, 0.02, wZ1);

      // Window outer frame
      poly(
        [iso(wX1 - 0.18, 0.01, wZ2 + 0.16), iso(wX2 + 0.18, 0.01, wZ2 + 0.16), iso(wX2 + 0.18, 0.01, wZ1 - 0.16), iso(wX1 - 0.18, 0.01, wZ1 - 0.16)],
        "#4d3363",
      );

      // Window sky gradient
      const winGrad = ctx.createLinearGradient(wp0.x, wp0.y, wp2.x, wp2.y);
      if (curWeather === "galaxy") {
        winGrad.addColorStop(0, "#1e1b4b");
        winGrad.addColorStop(0.5, "#7e22ce");
        winGrad.addColorStop(1, "#38bdf8");
      } else if (curWeather === "rain") {
        winGrad.addColorStop(0, "#1e3a5f");
        winGrad.addColorStop(0.6, "#38bdf8");
        winGrad.addColorStop(1, "#818cf8");
      } else if (curWeather === "snow") {
        winGrad.addColorStop(0, "#312e81");
        winGrad.addColorStop(0.5, "#60a5fa");
        winGrad.addColorStop(1, "#e0e7ff");
      } else {
        winGrad.addColorStop(0, "#f472b6");
        winGrad.addColorStop(0.45, "#c084fc");
        winGrad.addColorStop(1, "#60a5fa");
      }
      poly([wp0, wp1, wp2, wp3], winGrad as unknown as string);

      // Stars/clouds inside window
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(wp0.x, wp0.y);
      ctx.lineTo(wp1.x, wp1.y);
      ctx.lineTo(wp2.x, wp2.y);
      ctx.lineTo(wp3.x, wp3.y);
      ctx.closePath();
      ctx.clip();

      if (curWeather === "galaxy" || curWeather === "sunset") {
        for (let i = 0; i < 12; i += 1) {
          const sx = wp0.x + ((i * 23) % 140);
          const sy = wp0.y + ((i * 19) % 95);
          const tw = 0.4 + 0.6 * Math.abs(Math.sin(t * 2 + i));
          ctx.fillStyle = `rgba(255,255,255,${tw})`;
          ctx.beginPath();
          ctx.arc(sx, sy, i % 3 === 0 ? 1.8 : 1.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (curWeather === "rain" || curWeather === "snow") {
        for (const p of particles) {
          p.x += p.vx * (curWeather === "snow" ? 0.35 : 1);
          p.y += p.vy * (curWeather === "snow" ? 0.32 : 1.15);
          if (p.y > wp2.y + 30) {
            p.y = wp0.y - 10;
            p.x = wp0.x + Math.random() * 170;
          }
          if (curWeather === "rain") {
            ctx.strokeStyle = `rgba(224,242,254,${p.alpha})`;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x - 4, p.y + p.len);
            ctx.stroke();
          } else {
            ctx.fillStyle = `rgba(255,255,255,${p.alpha})`;
            ctx.beginPath();
            ctx.arc(p.x, p.y, 1.8, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      ctx.restore();

      // Window mullions (crossbars)
      const wmTop = iso((wX1 + wX2) / 2, 0.03, wZ2);
      const wmBot = iso((wX1 + wX2) / 2, 0.03, wZ1);
      const wmL = iso(wX1, 0.03, (wZ1 + wZ2) / 2);
      const wmR = iso(wX2, 0.03, (wZ1 + wZ2) / 2);
      ctx.strokeStyle = "#4d3363";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(wmTop.x, wmTop.y);
      ctx.lineTo(wmBot.x, wmBot.y);
      ctx.moveTo(wmL.x, wmL.y);
      ctx.lineTo(wmR.x, wmR.y);
      ctx.stroke();

      // Volumetric Window Light Spill Across Floor! (signature Chill Corner magic)
      const beamColor =
        curWeather === "rain"
          ? "rgba(56, 189, 248, 0.14)"
          : curWeather === "snow"
            ? "rgba(191, 219, 254, 0.15)"
            : "rgba(232, 121, 249, 0.18)";
      poly([iso(wX1, 0.1, 0.02), iso(wX2, 0.1, 0.02), iso(wX2 - 1.2, 6.4, 0.02), iso(wX1 - 1.8, 6.4, 0.02)], beamColor);

      // 4. Wall Decor on Back-Left Wall (Bookshelves + Framed Poster + Neon Sign)
      // Framed minimalist art poster (left side of back-left wall)
      poly(
        [iso(0.06, 6.6, 4.3), iso(0.06, 8.7, 4.3), iso(0.06, 8.7, 2.7), iso(0.06, 6.6, 2.7)],
        "#1b1530",
        "#6d5494",
        2.4,
      );
      poly(
        [iso(0.08, 6.9, 4.05), iso(0.08, 8.4, 4.05), iso(0.08, 8.4, 2.95), iso(0.08, 6.9, 2.95)],
        "#312352",
      );

      // Two Floating Wooden Bookshelves packed with 3D Books above the desk!
      const shelfLevels = [3.65, 2.65];
      const bookColors = ["#f59e0b", "#38bdf8", "#a855f7", "#34d399", "#fb7185", "#fbbf24", "#60a5fa"];
      shelfLevels.forEach((sz, sIdx) => {
        drawBox(0.05, 1.0, sz, 0.55, 4.5, 0.14, "#5d406e", "#3c274a", "#2b1b36");
        for (let b = 0; b < 9; b += 1) {
          const by = 1.2 + b * 0.44;
          const bh = 0.52 + ((b + sIdx * 2) % 3) * 0.14;
          const col = bookColors[(b + sIdx * 3) % bookColors.length]!;
          drawBox(0.08, by, sz + 0.14, 0.42, 0.34, bh, col, col, "#1e1633");
        }
      });

      // Crystal Trophy on Top Shelf (when trophy decor active)
      if (hasTrophy) {
        drawBox(0.15, 5.1, 3.79, 0.34, 0.34, 0.18, "#d97706", "#b45309", "#78350f");
        drawBox(0.18, 5.14, 3.97, 0.28, 0.28, 0.42, "#fef08a", "#facc15", "#eab308");
      }

      // Violet Neon Sign on Back-Left Wall (when neon decor active)
      if (hasNeon) {
        const np = iso(0.12, 7.65, 4.75);
        ctx.save();
        ctx.shadowColor = "#e879f9";
        ctx.shadowBlur = 16;
        ctx.fillStyle = "#f5d0fe";
        ctx.font = "700 12px monospace";
        ctx.fillText("⚡ FOCUS", np.x - 24, np.y);
        ctx.restore();
      }

      // 5. Desk Area Rug (under desk & boy)
      poly([iso(0.4, 0.8, 0.02), iso(4.1, 0.8, 0.02), iso(4.1, 4.7, 0.02), iso(0.4, 4.7, 0.02)], "#382454", "#6d459e", 1.2);

      // 6. Cozy 3D Study Desk (Back-Left corner: x 0.2..2.2, y 1.0..4.4)
      // Desk legs
      drawBox(0.3, 1.1, 0, 0.18, 0.18, 1.45, "#4a2c22", "#351e17", "#261510");
      drawBox(1.85, 1.1, 0, 0.18, 0.18, 1.45, "#4a2c22", "#351e17", "#261510");
      drawBox(0.3, 4.1, 0, 0.18, 0.18, 1.45, "#4a2c22", "#351e17", "#261510");
      drawBox(1.85, 4.1, 0, 0.18, 0.18, 1.45, "#4a2c22", "#351e17", "#261510");
      // Desk drawer cabinet
      drawBox(0.3, 3.5, 0.1, 1.65, 0.8, 1.35, "#5c392d", "#452920", "#331d16");
      // Desk tabletop
      drawBox(0.2, 1.0, 1.45, 1.95, 3.45, 0.18, "#7d5140", "#59372a", "#42271d");

      // Books & Open Notebook on the Desk!
      drawBox(1.15, 3.65, 1.63, 0.65, 0.55, 0.14, "#fbbf24", "#d97706", "#b45309");
      drawBox(1.22, 3.7, 1.77, 0.52, 0.45, 0.12, "#f8fafc", "#cbd5e1", "#94a3b8"); // Open white notebook

      // Zen Bonsai on Desk (when bonsai decor active)
      if (hasBonsai) {
        drawBox(0.45, 3.9, 1.63, 0.5, 0.45, 0.26, "#b45309", "#9a3412", "#7c2d12");
        drawBox(0.62, 4.05, 1.89, 0.16, 0.16, 0.35, "#451a03", "#451a03", "#290f02");
        drawBox(0.36, 3.82, 2.2, 0.68, 0.62, 0.36, "#4ade80", "#22c55e", "#15803d");
      }

      // Matcha Tea Set on Desk (when matcha decor active)
      if (hasMatcha) {
        drawBox(1.35, 1.22, 1.63, 0.42, 0.42, 0.22, "#334155", "#1e293b", "#0f172a");
        const steamP = iso(1.55, 1.42, 1.95 + ((t * 0.6) % 0.55));
        ctx.fillStyle = `rgba(226,232,240,${0.6 - ((t * 0.6) % 0.55)})`;
        ctx.beginPath();
        ctx.arc(steamP.x, steamP.y, 3, 0, Math.PI * 2);
        ctx.fill();
      }

      // DUAL MONITORS (Always on the Study Desk — glowing cyan-sky screens!)
      // Monitor stands
      drawBox(0.55, 1.85, 1.63, 0.22, 0.22, 0.32, "#334155", "#1e293b", "#0f172a");
      drawBox(0.55, 2.95, 1.63, 0.22, 0.22, 0.32, "#334155", "#1e293b", "#0f172a");
      // Screen 1 (left/back)
      drawBox(0.42, 1.35, 1.92, 0.16, 1.15, 0.85, "#1e293b", "#0f172a", "#38bdf8");
      // Screen 2 (right/front)
      drawBox(0.42, 2.6, 1.92, 0.16, 1.15, 0.85, "#1e293b", "#0f172a", "#7dd3fc");

      // Bright Cyan Monitor Glow Spill onto desk & boy
      const monGlowP = iso(1.1, 2.55, 2.2);
      const monGlow = ctx.createRadialGradient(monGlowP.x, monGlowP.y, 6, monGlowP.x, monGlowP.y, 68);
      monGlow.addColorStop(0, "rgba(56, 189, 248, 0.42)");
      monGlow.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = monGlow;
      ctx.beginPath();
      ctx.arc(monGlowP.x, monGlowP.y, 68, 0, Math.PI * 2);
      ctx.fill();

      // Mechanical Keyboard & Mouse
      drawBox(1.15, 2.05, 1.63, 0.42, 0.95, 0.08, "#1e293b", "#0f172a", "#38bdf8");
      drawBox(1.22, 3.18, 1.63, 0.26, 0.18, 0.08, "#334155", "#1e293b", "#0f172a");

      // 7. THE BOY (YOU!) Sitting at the Dual-Monitor Desk in a Cozy Hoodie!
      const sway = Math.sin(t * 2.2) * 0.04;
      // Swivel chair base & seat
      drawBox(2.45, 2.35, 0, 0.72, 0.72, 0.12, "#334155", "#1e293b", "#0f172a");
      drawBox(2.72, 2.62, 0.12, 0.18, 0.18, 0.65, "#475569", "#334155", "#1e293b");
      drawBox(2.3, 2.2, 0.77, 0.95, 0.95, 0.18, "#4c1d95", "#3b0764", "#2e1065");
      // Boy's legs / pants
      drawBox(2.05, 2.35, 0.35, 0.45, 0.65, 0.55, "#1e293b", "#0f172a", "#172033");
      // Boy's cozy white-lilac hoodie torso (leaning slightly toward monitors)
      drawBox(2.25 + sway, 2.32, 0.95, 0.72, 0.78, 0.98, "#f1f5f9", "#cbd5e1", "#e2e8f0");
      // Typing arms reaching to keyboard
      drawBox(1.65, 2.25, 1.48 + Math.sin(t * 8) * 0.03, 0.65, 0.22, 0.22, "#e2e8f0", "#cbd5e1", "#94a3b8");
      drawBox(1.65, 2.85, 1.48 + Math.cos(t * 8) * 0.03, 0.65, 0.22, 0.22, "#e2e8f0", "#cbd5e1", "#94a3b8");
      // Boy's head + dark hair + cozy headphones
      drawBox(2.28 + sway, 2.4, 1.93, 0.62, 0.62, 0.62, "#2e1f3a", "#fde6d2", "#1e162b");
      // Headphones band
      drawBox(2.44 + sway, 2.36, 2.08, 0.24, 0.72, 0.32, "#a855f7", "#7e22ce", "#6b21a8");
      // Chair backrest behind the boy
      drawBox(3.05, 2.25, 0.92, 0.18, 0.88, 1.05, "#6d28d9", "#5b21b6", "#4c1d95");

      // 8. COZY 3D BED (Front-Left Corner: x 0.3..3.4, y 5.8..9.5)
      // Headboard against left wall
      drawBox(0.2, 5.75, 0, 0.28, 3.85, 1.95, "#5c3728", "#42251a", "#301911");
      // Bed wooden frame
      drawBox(0.45, 5.8, 0, 3.25, 3.75, 0.65, "#4a2c20", "#381f16", "#29160f");
      // Soft mattress
      drawBox(0.55, 5.9, 0.65, 3.05, 3.55, 0.35, "#e2e8f0", "#cbd5e1", "#94a3b8");
      // Cozy Violet-Pink Blanket (lit by window glow!)
      drawBox(1.4, 5.88, 0.68, 2.25, 3.58, 0.38, "#c084fc", "#9333ea", "#7e22ce");
      // Folded blanket cuff
      drawBox(1.25, 5.88, 0.72, 0.32, 3.58, 0.38, "#e9d5ff", "#c084fc", "#a855f7");
      // Plush Pillow
      drawBox(0.62, 6.45, 1.0, 0.65, 2.35, 0.28, "#f8fafc", "#cbd5e1", "#94a3b8");

      // 9. HOME GYM / WEIGHT-TRAINING CORNER (Front-Right Floor: x 6.4..9.4, y 5.2..9.2)
      // Dark rubber gym mat
      drawBox(6.35, 5.25, 0, 3.15, 3.9, 0.08, "#1e293b", "#0f172a", "#090f1d", "#334155");
      // Dumbbell Rack against front-right edge
      drawBox(8.65, 5.55, 0.08, 0.65, 1.95, 0.85, "#334155", "#1e293b", "#0f172a");
      // 3 Pairs of 3D Dumbbells on Rack
      [5.75, 6.3, 6.85].forEach((dy) => {
        drawBox(8.72, dy, 0.93, 0.48, 0.16, 0.16, "#94a3b8", "#64748b", "#475569");
        drawBox(8.66, dy - 0.04, 0.89, 0.16, 0.24, 0.24, "#111827", "#030712", "#38bdf8");
        drawBox(9.1, dy - 0.04, 0.89, 0.16, 0.24, 0.24, "#111827", "#030712", "#38bdf8");
      });
      // 3D Barbell with heavy weight plates resting on the Gym Mat!
      drawBox(6.8, 7.65, 0.24, 2.0, 0.12, 0.12, "#cbd5e1", "#94a3b8", "#64748b");
      // Left & Right weight plates
      drawBox(6.92, 7.42, 0.08, 0.22, 0.58, 0.58, "#334155", "#0f172a", "#a855f7");
      drawBox(8.42, 7.42, 0.08, 0.22, 0.58, 0.58, "#334155", "#0f172a", "#a855f7");
      // Kettlebell next to barbell
      drawBox(7.2, 6.05, 0.08, 0.42, 0.42, 0.42, "#1e293b", "#0f172a", "#34d399");
      drawBox(7.28, 6.13, 0.5, 0.26, 0.26, 0.16, "#34d399", "#059669", "#047857");

      // Corner Potted Plant (back-right corner x 8.4, y 1.0)
      drawBox(8.45, 0.85, 0, 0.78, 0.78, 0.72, "#9a4b32", "#7c2d12", "#5c200d");
      drawBox(8.35, 0.75, 0.72, 0.98, 0.98, 0.95, "#22c55e", "#16a34a", "#15803d");
      drawBox(8.5, 0.9, 1.5, 0.68, 0.68, 0.55, "#4ade80", "#22c55e", "#16a34a");

      // Sleepy Cat on Floor (when cat decor active)
      if (hasCat) {
        const breathe = Math.sin(t * 2.4) * 0.03;
        drawBox(4.5, 7.8, 0, 0.85, 0.75, 0.14, "#581c87", "#3b0764", "#2e1065");
        drawBox(4.65, 7.95, 0.14, 0.55, 0.45, 0.28 + breathe, "#f59e0b", "#d97706", "#b45309");
      }

      // 10. AUTONOMOUS ROAMING ROBOT GATEBUDDY!
      const b = buddyRef.current;
      const distX = b.tx - b.x;
      const distY = b.ty - b.y;
      const dist = Math.hypot(distX, distY);

      if (dist > 0.08) {
        const speed = 1.45;
        b.x += (distX / dist) * speed * dt;
        b.y += (distY / dist) * speed * dt;
        b.hopPhase += dt * 11;
      } else {
        b.waitTimer -= dt;
        if (b.waitTimer <= 0) {
          const nextWp = WAYPOINTS[Math.floor(Math.random() * WAYPOINTS.length)]!;
          b.tx = nextWp.x;
          b.ty = nextWp.y;
          b.waitTimer = 3.2 + Math.random() * 3.5;
          if (Math.random() < 0.65) {
            b.bubble = isViRef.current ? nextWp.msgVi : nextWp.msgEn;
            b.bubbleTimer = 3.2;
          }
        }
      }
      if (b.heartTimer > 0) b.heartTimer = Math.max(0, b.heartTimer - dt);
      if (b.bubbleTimer > 0) b.bubbleTimer = Math.max(0, b.bubbleTimer - dt);

      const walkBounce = dist > 0.08 ? Math.abs(Math.sin(b.hopPhase)) * 0.22 : Math.sin(t * 3.2) * 0.06;
      const heartHop = b.heartTimer > 0 ? Math.abs(Math.sin(t * 14)) * 0.35 : 0;
      const bz = 0.08 + walkBounce + heartHop;

      // Grounded shadow under roaming GateBuddy
      const bShadow = iso(b.x + 0.35, b.y + 0.35, 0.03);
      ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
      ctx.beginPath();
      ctx.ellipse(bShadow.x, bShadow.y, 13, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Evolution golden aura for Stage 3+
      if (stageRef.current >= 3) {
        const auraP = iso(b.x + 0.35, b.y + 0.35, bz + 0.45);
        const aura = ctx.createRadialGradient(auraP.x, auraP.y, 4, auraP.x, auraP.y, 32);
        aura.addColorStop(0, "rgba(134, 239, 172, 0.45)");
        aura.addColorStop(1, "rgba(134, 239, 172, 0)");
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(auraP.x, auraP.y, 32, 0, Math.PI * 2);
        ctx.fill();
      }

      // GateBuddy 3D Chibi Robot Body
      drawBox(b.x, b.y, bz, 0.66, 0.66, 0.68, "#86efac", "#4ade80", "#22c55e");
      // Headband
      drawBox(b.x - 0.02, b.y - 0.02, bz + 0.48, 0.7, 0.7, 0.14, "#f8fafc", "#e2e8f0", "#cbd5e1");
      // Antenna
      drawBox(b.x + 0.28, b.y + 0.28, bz + 0.68, 0.1, 0.1, 0.24, "#fde047", "#eab308", "#ca8a04");

      // Cute Glowing Eyes on front face of GateBuddy
      const eyeL = iso(b.x + 0.67, b.y + 0.22, bz + 0.34);
      const eyeR = iso(b.x + 0.67, b.y + 0.46, bz + 0.34);
      ctx.fillStyle = "#062011";
      ctx.beginPath();
      ctx.arc(eyeL.x, eyeL.y, 2.3, 0, Math.PI * 2);
      ctx.arc(eyeR.x, eyeR.y, 2.3, 0, Math.PI * 2);
      ctx.fill();

      // Floating Heart or Speech Bubble above GateBuddy
      const headTop = iso(b.x + 0.33, b.y + 0.33, bz + 1.25);
      if (b.heartTimer > 0) {
        ctx.font = "700 15px sans-serif";
        ctx.fillStyle = "#fb7185";
        ctx.fillText("♥", headTop.x - 6, headTop.y - (1.4 - b.heartTimer) * 14);
      } else if (b.bubble && b.bubbleTimer > 0) {
        ctx.font = "600 10.5px Inter, system-ui, sans-serif";
        const tw = ctx.measureText(b.bubble).width + 14;
        const bx = headTop.x - tw / 2;
        const by = headTop.y - 18;
        ctx.fillStyle = "rgba(15, 10, 30, 0.85)";
        ctx.strokeStyle = "rgba(167, 139, 250, 0.55)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(bx, by, tw, 20, 99);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#f8fafc";
        ctx.fillText(b.bubble, bx + 7, by + 13.5);
      }

      // 11. Spinning 3D Ceiling Fan (Top Center, signature Chill Corner detail!)
      const fanCenter = iso(4.2, 4.2, 5.2);
      const fanSpeed = moodRef.current === "focus" ? 3.2 : 1.8;
      ctx.save();
      ctx.translate(fanCenter.x, fanCenter.y);
      ctx.strokeStyle = "rgba(226, 232, 240, 0.82)";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      for (let i = 0; i < 4; i += 1) {
        const ang = t * fanSpeed + (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(ang) * 44, Math.sin(ang) * 20);
        ctx.stroke();
      }
      ctx.fillStyle = "#f8fafc";
      ctx.beginPath();
      ctx.ellipse(0, 0, 7, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.restore();
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  function handleCanvasClick(e: React.MouseEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cx = ((e.clientX - rect.left) / rect.width) * 920;
    const cy = ((e.clientY - rect.top) / rect.height) * 430;

    // Inverse isometric transform to find clicked floor tile (x, y)
    const ox = 920 * 0.5 + pointerTiltRef.current.x * 10;
    const oy = 122 + pointerTiltRef.current.y * 6;
    const dx = (cx - ox) / 28;
    const dy = (cy - oy) / 14.5;
    const gx = Math.max(1.2, Math.min(8.4, (dx + dy) / 2));
    const gy = Math.max(1.2, Math.min(8.4, (dy - dx) / 2));

    const b = buddyRef.current;
    const nearBuddy = Math.hypot(gx - b.x, gy - b.y) < 1.5;
    if (nearBuddy) {
      b.heartTimer = 1.4;
      b.bubble = isVi ? "Hehe cảm ơn bạn! 💚" : "Hehe thanks friend! 💚";
      b.bubbleTimer = 2.6;
      onBuddyInteract?.();
    } else {
      b.tx = gx;
      b.ty = gy;
      b.waitTimer = 4.0;
      b.bubble = isVi ? "Tới ngay đây! 🤖" : "On my way! 🤖";
      b.bubbleTimer = 2.0;
      onBuddyInteract?.();
    }
  }

  return (
    <div
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        pointerTiltRef.current = {
          x: ((e.clientX - rect.left) / rect.width - 0.5) * 2,
          y: ((e.clientY - rect.top) / rect.height - 0.5) * 2,
        };
      }}
      onMouseLeave={() => {
        pointerTiltRef.current = { x: 0, y: 0 };
      }}
      className="relative w-full overflow-hidden rounded-2xl border border-line/80 bg-[#0b0718] shadow-inner select-none"
    >
      <canvas
        ref={canvasRef}
        onClick={handleCanvasClick}
        className="block h-[260px] w-full cursor-pointer sm:h-[340px] md:h-[385px]"
      />

      {/* Top-Left Room Legend Pill */}
      <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-1.5 rounded-full border border-white/15 bg-black/45 px-2.5 py-1 text-[10.5px] font-medium text-white/85 backdrop-blur-md">
        <span className="size-1.5 animate-pulse rounded-full bg-emerald-400" />
        {isVi
          ? "Phòng 3D Chill Corner · Bấm sàn để gọi GateBuddy"
          : "3D Chill Corner · Click floor to call GateBuddy"}
      </div>

      {/* Right-Side Weather Switcher (Chill Corner Steam style!) */}
      <div
        role="group"
        aria-label={isVi ? "Thời tiết cửa sổ" : "Window weather"}
        className="absolute right-3 top-1/2 flex -translate-y-1/2 flex-col gap-1.5 rounded-2xl border border-white/15 bg-black/45 p-1.5 backdrop-blur-md"
      >
        {(
          [
            { id: "sunset", icon: Sun, labelVi: "Hoàng hôn tím", labelEn: "Sunset" },
            { id: "rain", icon: CloudRain, labelVi: "Mưa rơi", labelEn: "Rain" },
            { id: "snow", icon: Snowflake, labelVi: "Tuyết rơi", labelEn: "Snow" },
            { id: "galaxy", icon: MoonStar, labelVi: "Dải ngân hà", labelEn: "Galaxy" },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = weather === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setWeather(item.id)}
              title={isVi ? item.labelVi : item.labelEn}
              aria-label={isVi ? item.labelVi : item.labelEn}
              aria-pressed={active}
              className={cn(
                "flex size-8 items-center justify-center rounded-xl border transition-all active:scale-90",
                active
                  ? "border-accent bg-accent text-accent-ink shadow-sm"
                  : "border-transparent text-white/70 hover:bg-white/10 hover:text-white",
              )}
            >
              <Icon className="size-4" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
