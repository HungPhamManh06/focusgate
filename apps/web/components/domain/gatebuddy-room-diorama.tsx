"use client";

import {
  Bot,
  CloudRain,
  Dumbbell,
  Maximize2,
  Minimize2,
  MoonStar,
  Music,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Snowflake,
  Sparkles,
  Sun,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { type RobotMood } from "@/components/ui/ai-robot-avatar";
import { useRoomMusic } from "@/components/shell/room-music-provider";
import {
  GAME_ACTION_EVENT,
  type GameActionEventDetail,
  type RoomTheme3DId,
} from "@/lib/domain/game-loop-engine";
import {
  ROOM_MUSIC_STATE_EVENT,
  type RoomMusicStateEventDetail,
} from "@/lib/domain/room-music-history";
import {
  ROOM_WEATHER_EVENT,
  type RoomWeatherEventDetail,
} from "@/lib/domain/evening-clutch-engine";
import { cn } from "@/lib/utils";

type WeatherMode = "sunset" | "rain" | "snow" | "galaxy";

interface GateBuddyRoomDioramaProps {
  activeDecorIds: string[];
  activeRelicIds?: string[];
  roomTheme?: RoomTheme3DId;
  hasDroneAlly?: boolean;
  isAwakened?: boolean;
  buddyMood: RobotMood;
  buddyStageLevel: number;
  isVi: boolean;
  onBuddyInteract?: () => void;
}

const WALK_WAYPOINTS: Array<{ x: number; z: number; labelVi: string; labelEn: string }> = [
  { x: 0.45, z: -0.6, labelVi: "Đang cổ vũ bạn học bài!", labelEn: "Cheering your study session!" },
  { x: 1.55, z: -1.45, labelVi: "Ngắm ánh nắng qua cửa sổ...", labelEn: "Enjoying the window light..." },
  { x: 0.75, z: 0.75, labelVi: "Tập tạ 1 hiệp nhé!", labelEn: "Ready for a quick gym set?" },
  { x: -0.1, z: 2.35, labelVi: "Kiểm tra góc chill bên giường", labelEn: "Checking the cozy bed corner" },
  { x: 0.2, z: -1.75, labelVi: "Canh gác bàn 2 màn hình", labelEn: "Guarding the dual-screen desk" },
];

const WEATHER_THEMES: Record<
  WeatherMode,
  {
    bgHex: string;
    skyTop: string;
    skyMid: string;
    skyBot: string;
    sunColor: number;
    sunIntensity: number;
    rayColor: string;
    rayOpacity: number;
    hemiSky: number;
    hemiGround: number;
    wallRight: number;
    wallRim: number;
  }
> = {
  sunset: {
    bgHex: "#06091b",
    skyTop: "#b89cf7",
    skyMid: "#e8a5d8",
    skyBot: "#ffd1e6",
    sunColor: 0xffd4eb,
    sunIntensity: 2.1,
    rayColor: "#ffdcf4",
    rayOpacity: 0.34,
    hemiSky: 0xd8b4fe,
    hemiGround: 0x1e1b4b,
    wallRight: 0xd67c98,
    wallRim: 0xf48fb1,
  },
  rain: {
    bgHex: "#050918",
    skyTop: "#1e3a5f",
    skyMid: "#3b5998",
    skyBot: "#6488b8",
    sunColor: 0x93c5fd,
    sunIntensity: 1.35,
    rayColor: "#93c5fd",
    rayOpacity: 0.22,
    hemiSky: 0x7dd3fc,
    hemiGround: 0x0f172a,
    wallRight: 0x9e6a8c,
    wallRim: 0xd88ca8,
  },
  snow: {
    bgHex: "#070b1f",
    skyTop: "#6d7fc7",
    skyMid: "#9cb5e8",
    skyBot: "#dce8ff",
    sunColor: 0xe0f2fe,
    sunIntensity: 1.85,
    rayColor: "#e0f2fe",
    rayOpacity: 0.3,
    hemiSky: 0xbae6fd,
    hemiGround: 0x1e293b,
    wallRight: 0xc585a4,
    wallRim: 0xf2a2be,
  },
  galaxy: {
    bgHex: "#040514",
    skyTop: "#160a38",
    skyMid: "#3d1666",
    skyBot: "#7e22ce",
    sunColor: 0xd8b4fe,
    sunIntensity: 1.5,
    rayColor: "#e879f9",
    rayOpacity: 0.26,
    hemiSky: 0xc084fc,
    hemiGround: 0x0f0728,
    wallRight: 0xb06896,
    wallRim: 0xf082b4,
  },
};

function createHardwoodTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#122634";
  ctx.fillRect(0, 0, 512, 512);

  const plankCount = 12;
  const plankH = 512 / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const y = i * plankH;
    const shade = (i % 3) * 4 - 4;
    ctx.fillStyle = `rgb(${18 + shade}, ${38 + shade}, ${52 + shade})`;
    ctx.fillRect(0, y + 1, 512, plankH - 2);

    // Subtle wood grain streaks
    ctx.fillStyle = "rgba(255,255,255,0.025)";
    for (let g = 0; g < 5; g++) {
      ctx.fillRect(0, y + 4 + g * 7, 512, 1.5);
    }

    // Staggered vertical plank joints
    const jointX = ((i * 173 + 90) % 440) + 36;
    ctx.fillStyle = "#0a1721";
    ctx.fillRect(jointX, y, 2.5, plankH);
    ctx.fillRect(0, y, 512, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createRugTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#4b2c4e";
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = "#8a5a85";
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, 228, 228);

  ctx.strokeStyle = "rgba(244,143,177,0.35)";
  ctx.lineWidth = 3;
  ctx.strokeRect(28, 28, 200, 200);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createScreenTexture(variant: "code" | "dashboard"): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext("2d")!;

  const grad = ctx.createLinearGradient(0, 0, 256, 160);
  grad.addColorStop(0, "#24f3ff");
  grad.addColorStop(0.6, "#16d9f5");
  grad.addColorStop(1, "#38bdf8");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 160);

  // Subtle glowing UI bars so it feels alive while keeping the iconic bright cyan Chill Corner glow
  ctx.fillStyle = "rgba(255,255,255,0.28)";
  if (variant === "code") {
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(18, 22 + i * 20, 75 + ((i * 37) % 110), 8);
    }
  } else {
    ctx.fillRect(18, 22, 220, 24);
    ctx.fillRect(18, 60, 100, 76);
    ctx.fillRect(134, 60, 104, 76);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGodRayTexture(colorHex: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, colorHex);
  grad.addColorStop(0.55, `${colorHex}66`);
  grad.addColorStop(1, `${colorHex}00`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Soft side fade so edges never look sharp
  ctx.globalCompositeOperation = "destination-in";
  const sideGrad = ctx.createLinearGradient(0, 0, 256, 0);
  sideGrad.addColorStop(0, "rgba(0,0,0,0)");
  sideGrad.addColorStop(0.18, "rgba(0,0,0,1)");
  sideGrad.addColorStop(0.82, "rgba(0,0,0,1)");
  sideGrad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = sideGrad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFloorLightPoolTexture(colorHex: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, 256, 256);

  // Soft 4-pane window sunlight projection lying flat on the hardwood floor
  ctx.filter = "blur(10px)";
  ctx.fillStyle = colorHex;
  const panes = [
    [28, 28, 92, 92],
    [136, 28, 92, 92],
    [28, 136, 92, 92],
    [136, 136, 92, 92],
  ] as const;
  panes.forEach(([x, y, w, h]) => {
    ctx.fillRect(x, y, w, h);
  });
  ctx.filter = "none";

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGlassSheenTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;

  ctx.clearRect(0, 0, 256, 256);
  const sheen = ctx.createLinearGradient(0, 0, 256, 256);
  sheen.addColorStop(0, "rgba(255,255,255,0.14)");
  sheen.addColorStop(0.28, "rgba(255,255,255,0.02)");
  sheen.addColorStop(0.45, "rgba(255,255,255,0.12)");
  sheen.addColorStop(0.55, "rgba(255,255,255,0.01)");
  sheen.addColorStop(1, "rgba(255,255,255,0.06)");
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface ExteriorSceneryRenderer {
  texture: THREE.CanvasTexture;
  update: (mode: WeatherMode, t: number) => number; // returns lightning flash intensity (0..1)
  dispose: () => void;
}

function createExteriorSceneryRenderer(): ExteriorSceneryRenderer {
  const W = 512;
  const H = 512;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  // Pre-seed deterministic skyline buildings, stars, clouds, snow & rain
  const buildings = Array.from({ length: 16 }, (_, i) => ({
    x: i * 34 - 8,
    w: 24 + ((i * 19) % 22),
    h: 72 + ((i * 47 + 23) % 108),
    seed: i * 17 + 5,
  }));
  const stars = Array.from({ length: 64 }, (_, i) => ({
    x: ((i * 79 + 19) % 496) + 8,
    y: ((i * 53 + 11) % 330) + 10,
    r: (i % 3) * 0.75 + 0.9,
    phase: i * 0.9,
    warm: i % 4 === 0,
  }));
  const clouds = Array.from({ length: 6 }, (_, i) => ({
    baseX: i * 105,
    y: 78 + (i % 3) * 58,
    rx: 68 + (i % 3) * 28,
    ry: 22 + (i % 2) * 10,
    speed: 10 + (i % 3) * 6,
  }));
  const rainDrops = Array.from({ length: 48 }, (_, i) => ({
    x: (i * 43 + 13) % W,
    y: (i * 71 + 29) % H,
    len: 22 + (i % 4) * 9,
    speed: 360 + (i % 5) * 65,
  }));
  const snowFlakes = Array.from({ length: 56 }, (_, i) => ({
    x: (i * 37 + 17) % W,
    y: (i * 61 + 23) % H,
    r: 1.5 + (i % 4) * 1.1,
    speed: 32 + (i % 4) * 18,
    sway: 0.8 + (i % 3) * 0.5,
    phase: i * 1.3,
  }));

  const drawSkyline = (mode: WeatherMode, t: number) => {
    // Distant mountain / hill range
    ctx.beginPath();
    ctx.moveTo(0, H);
    ctx.lineTo(0, H - 155);
    ctx.quadraticCurveTo(95, H - 235, 195, H - 165);
    ctx.quadraticCurveTo(310, H - 255, 420, H - 175);
    ctx.quadraticCurveTo(475, H - 210, W, H - 155);
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fillStyle =
      mode === "sunset"
        ? "rgba(88, 28, 135, 0.58)"
        : mode === "snow"
          ? "rgba(51, 65, 115, 0.72)"
          : mode === "galaxy"
            ? "rgba(30, 15, 68, 0.78)"
            : "rgba(15, 23, 42, 0.72)";
    ctx.fill();

    // Snow-capped ridge highlight in snow mode
    if (mode === "snow") {
      ctx.strokeStyle = "rgba(224, 242, 254, 0.45)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, H - 155);
      ctx.quadraticCurveTo(95, H - 235, 195, H - 165);
      ctx.quadraticCurveTo(310, H - 255, 420, H - 175);
      ctx.stroke();
    }

    // Foreground cozy city skyline silhouette + lit apartment windows
    buildings.forEach((b) => {
      const topY = H - b.h;
      ctx.fillStyle =
        mode === "sunset"
          ? "#2a1242"
          : mode === "snow"
            ? "#1e2948"
            : mode === "galaxy"
              ? "#0f0728"
              : "#0b1224";
      ctx.fillRect(b.x, topY, b.w, b.h);

      // Tiny warm / neon apartment windows
      const cols = Math.max(2, Math.floor((b.w - 6) / 8));
      const rows = Math.max(3, Math.floor((b.h - 14) / 14));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const hash = (b.seed + r * 7 + c * 13) % 11;
          if (hash < 5) continue;
          const flicker = 0.72 + 0.28 * Math.sin(t * 0.9 + hash + r);
          if (mode === "rain") {
            ctx.fillStyle =
              hash % 3 === 0
                ? `rgba(56, 189, 248, ${0.8 * flicker})`
                : hash % 3 === 1
                  ? `rgba(244, 114, 182, ${0.75 * flicker})`
                  : `rgba(253, 224, 71, ${0.75 * flicker})`;
          } else {
            ctx.fillStyle = `rgba(254, 240, 138, ${0.78 * flicker})`;
          }
          ctx.fillRect(b.x + 4 + c * 8, topY + 8 + r * 14, 4, 6);
        }
      }
    });
  };

  const update = (mode: WeatherMode, t: number): number => {
    let lightning = 0;

    // 1. Multi-stop atmospheric sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    if (mode === "sunset") {
      sky.addColorStop(0, "#4c1d95");
      sky.addColorStop(0.38, "#a855f7");
      sky.addColorStop(0.72, "#f472b6");
      sky.addColorStop(1, "#fdba74");
    } else if (mode === "rain") {
      sky.addColorStop(0, "#0b132b");
      sky.addColorStop(0.45, "#1c2e4a");
      sky.addColorStop(0.82, "#334e6f");
      sky.addColorStop(1, "#486581");
    } else if (mode === "snow") {
      sky.addColorStop(0, "#1e2761");
      sky.addColorStop(0.45, "#4c63b6");
      sky.addColorStop(0.78, "#93c5fd");
      sky.addColorStop(1, "#dbeafe");
    } else {
      sky.addColorStop(0, "#050217");
      sky.addColorStop(0.45, "#1b0b42");
      sky.addColorStop(0.78, "#4c1d95");
      sky.addColorStop(1, "#701a75");
    }
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // 2. Celestial bodies & atmospheric features
    if (mode === "sunset") {
      // Glowing low twilight sun with soft radial bloom
      const sunX = 335;
      const sunY = 278;
      const sunHalo = ctx.createRadialGradient(sunX, sunY, 12, sunX, sunY, 155);
      sunHalo.addColorStop(0, "rgba(255, 247, 214, 0.98)");
      sunHalo.addColorStop(0.26, "rgba(253, 186, 116, 0.72)");
      sunHalo.addColorStop(0.6, "rgba(244, 114, 182, 0.25)");
      sunHalo.addColorStop(1, "rgba(244, 114, 182, 0)");
      ctx.fillStyle = sunHalo;
      ctx.fillRect(0, 0, W, H);

      // Softly drifting golden-pink clouds
      clouds.forEach((cl) => {
        const cx = ((cl.baseX + t * cl.speed) % (W + cl.rx * 2)) - cl.rx;
        ctx.fillStyle = "rgba(255, 228, 242, 0.34)";
        ctx.beginPath();
        ctx.ellipse(cx, cl.y, cl.rx, cl.ry, -0.06, 0, Math.PI * 2);
        ctx.ellipse(cx + cl.rx * 0.45, cl.y + 8, cl.rx * 0.62, cl.ry * 0.75, 0, 0, Math.PI * 2);
        ctx.fill();
      });
    } else if (mode === "galaxy") {
      // Diagonal Milky Way nebula ribbon
      ctx.save();
      ctx.translate(W * 0.5, H * 0.38);
      ctx.rotate(-0.42);
      const neb = ctx.createLinearGradient(0, -90, 0, 90);
      neb.addColorStop(0, "rgba(192, 132, 252, 0)");
      neb.addColorStop(0.35, "rgba(232, 121, 249, 0.24)");
      neb.addColorStop(0.55, "rgba(56, 189, 248, 0.22)");
      neb.addColorStop(1, "rgba(192, 132, 252, 0)");
      ctx.fillStyle = neb;
      ctx.fillRect(-380, -95, 760, 190);
      ctx.restore();

      // Twinkling stars
      stars.forEach((s) => {
        const alpha = 0.42 + 0.58 * (0.5 + 0.5 * Math.sin(t * 2.4 + s.phase));
        ctx.fillStyle = s.warm ? `rgba(254, 240, 138, ${alpha})` : `rgba(255, 255, 255, ${alpha})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      });

      // Glowing crescent moon
      const mx = 148;
      const my = 122;
      const mGlow = ctx.createRadialGradient(mx, my, 10, mx, my, 78);
      mGlow.addColorStop(0, "rgba(254, 249, 195, 0.55)");
      mGlow.addColorStop(1, "rgba(254, 249, 195, 0)");
      ctx.fillStyle = mGlow;
      ctx.fillRect(mx - 80, my - 80, 160, 160);
      ctx.fillStyle = "#fef9c3";
      ctx.beginPath();
      ctx.arc(mx, my, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#170938";
      ctx.beginPath();
      ctx.arc(mx + 9, my - 6, 21, 0, Math.PI * 2);
      ctx.fill();

      // Occasional shooting star every ~6.5 seconds
      const cycle = t % 6.5;
      if (cycle < 0.85) {
        const p = cycle / 0.85;
        const sx = 460 - p * 360;
        const sy = 50 + p * 175;
        const tail = ctx.createLinearGradient(sx, sy, sx + 78, sy - 38);
        tail.addColorStop(0, "rgba(255,255,255,0.95)");
        tail.addColorStop(1, "rgba(56,189,248,0)");
        ctx.strokeStyle = tail;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + 78, sy - 38);
        ctx.stroke();
      }
    } else if (mode === "snow") {
      // Soft winter moon glow
      const glow = ctx.createRadialGradient(365, 118, 8, 365, 118, 95);
      glow.addColorStop(0, "rgba(241, 245, 249, 0.88)");
      glow.addColorStop(0.32, "rgba(186, 230, 253, 0.42)");
      glow.addColorStop(1, "rgba(186, 230, 253, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(260, 18, 210, 210);
    } else if (mode === "rain") {
      // Storm clouds + gentle distant lightning pulse every ~9s
      const stormCycle = t % 9.2;
      if (stormCycle > 8.65 && stormCycle < 8.85) {
        lightning = Math.sin(((stormCycle - 8.65) / 0.2) * Math.PI) * 0.75;
        ctx.fillStyle = `rgba(186, 230, 253, ${lightning * 0.35})`;
        ctx.fillRect(0, 0, W, H);
      }
      clouds.forEach((cl) => {
        const cx = ((cl.baseX + t * (cl.speed * 1.4)) % (W + cl.rx * 2)) - cl.rx;
        ctx.fillStyle = "rgba(15, 23, 42, 0.5)";
        ctx.beginPath();
        ctx.ellipse(cx, cl.y * 0.85, cl.rx * 1.15, cl.ry * 1.15, 0, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // 3. Distant mountains & cozy glowing city skyline
    drawSkyline(mode, t);

    // 4. Foreground animated weather particles (Rain streaks / Drifting Snow)
    if (mode === "rain") {
      ctx.strokeStyle = "rgba(186, 230, 253, 0.62)";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      rainDrops.forEach((d) => {
        const ry = (d.y + t * d.speed) % (H + 40) - 20;
        const rx = (d.x - t * (d.speed * 0.22) + W * 20) % W;
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - d.len * 0.24, ry + d.len);
      });
      ctx.stroke();
    } else if (mode === "snow") {
      snowFlakes.forEach((f) => {
        const fy = (f.y + t * f.speed) % (H + 20) - 10;
        const fx = (f.x + Math.sin(t * f.sway + f.phase) * 26 + W) % W;
        ctx.fillStyle = f.r > 3 ? "rgba(255,255,255,0.88)" : "rgba(224,242,254,0.68)";
        ctx.beginPath();
        ctx.arc(fx, fy, f.r, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    texture.needsUpdate = true;
    return lightning;
  };

  update("sunset", 0);

  return {
    texture,
    update,
    dispose: () => texture.dispose(),
  };
}

export function GateBuddyRoomDiorama({
  activeDecorIds,
  activeRelicIds = [],
  roomTheme = "classic",
  hasDroneAlly = false,
  isAwakened = true,
  buddyMood,
  buddyStageLevel,
  isVi,
  onBuddyInteract,
}: GateBuddyRoomDioramaProps) {
  const stageWrapRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const {
    activeTrack: musicTrack,
    isPlaying: musicIsPlaying,
    togglePlayPause: toggleMusicPlayPause,
    playNext: playNextMusic,
    playPrev: playPrevMusic,
  } = useRoomMusic();
  const [weather, setWeather] = useState<WeatherMode>(() => {
    if (activeDecorIds.includes("galaxy")) return "galaxy";
    if (activeDecorIds.includes("rain")) return "rain";
    return "sunset";
  });
  const [speech, setSpeech] = useState<string | null>(null);
  const [webglError, setWebglError] = useState(false);
  const [zoomPct, setZoomPct] = useState<number>(108);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  const weatherRef = useRef<WeatherMode>(weather);
  const decorRef = useRef<string[]>(activeDecorIds);
  const relicsRef = useRef<string[]>(activeRelicIds);
  const themeRef = useRef<RoomTheme3DId>(roomTheme);
  const droneRef = useRef<boolean>(hasDroneAlly);
  const awakenedRef = useRef<boolean>(isAwakened);
  const moodRef = useRef<RobotMood>(buddyMood);
  const stageRef = useRef<number>(buddyStageLevel);
  const isViRef = useRef<boolean>(isVi);
  const onInteractRef = useRef(onBuddyInteract);
  const speechTimeoutRef = useRef<number | null>(null);
  const actionTriggerRef = useRef<((mode: "workout" | "celebrate", label?: string) => void) | null>(null);
  const targetZoomRef = useRef<number>(1.08);
  const resetViewRef = useRef<(() => void) | null>(null);
  const musicPlayingRef = useRef<boolean>(false);
  const fullscreenRef = useRef<boolean>(false);
  // The three.js stage renders every frame, so it must not keep burning a core while
  // it is scrolled out of view (the room music panel sits below it) or while the tab
  // is in the background - that starvation is what made music stutter there.
  const stageVisibleRef = useRef<boolean>(true);

  fullscreenRef.current = isFullscreen;
  musicPlayingRef.current = musicIsPlaying;

  weatherRef.current = weather;
  decorRef.current = activeDecorIds;
  relicsRef.current = activeRelicIds;
  themeRef.current = roomTheme;
  droneRef.current = hasDroneAlly;
  awakenedRef.current = isAwakened;
  moodRef.current = buddyMood;
  stageRef.current = buddyStageLevel;
  isViRef.current = isVi;
  onInteractRef.current = onBuddyInteract;

  // Pause the 60 fps WebGL loop when the stage is scrolled out of view or the tab is
  // in the background. The music panel lives below this stage, so while the user is
  // actually listening the room was still rendering shadows on the GPU for nothing.
  useEffect(() => {
    const node = containerRef.current;
    let intersecting = true;
    const apply = () => {
      stageVisibleRef.current = intersecting && !document.hidden;
    };
    const observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(
            (entries) => {
              intersecting = entries.some((entry) => entry.isIntersecting);
              apply();
            },
            { threshold: 0 },
          );
    if (observer && node) observer.observe(node);
    document.addEventListener("visibilitychange", apply);
    apply();
    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", apply);
      stageVisibleRef.current = true;
    };
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // True Isometric Orthographic Camera — framed so the ENTIRE tall room fits cleanly with zero clipping
    const frustumSize = 10.6;
    const width = container.clientWidth || 840;
    const height = container.clientHeight || 480;
    const aspect = width / height;
    const camera = new THREE.OrthographicCamera(
      (-frustumSize * aspect) / 2,
      (frustumSize * aspect) / 2,
      frustumSize / 2,
      -frustumSize / 2,
      0.1,
      100,
    );
    const baseCamTarget = new THREE.Vector3(0, 1.95, 0);
    const camSpherical = { theta: Math.PI / 4, phi: 0.96, radius: 22 };
    const targetSpherical = { theta: Math.PI / 4, phi: 0.96 };
    let currentZoom = targetZoomRef.current;
    camera.zoom = currentZoom;
    camera.updateProjectionMatrix();

    resetViewRef.current = () => {
      targetZoomRef.current = 1.08;
      targetSpherical.theta = Math.PI / 4;
      targetSpherical.phi = 0.96;
      setZoomPct(108);
    };

    const updateCameraPos = () => {
      camera.position.set(
        baseCamTarget.x + camSpherical.radius * Math.sin(camSpherical.phi) * Math.sin(camSpherical.theta),
        baseCamTarget.y + camSpherical.radius * Math.cos(camSpherical.phi),
        baseCamTarget.z + camSpherical.radius * Math.sin(camSpherical.phi) * Math.cos(camSpherical.theta),
      );
      camera.lookAt(baseCamTarget);
    };
    updateCameraPos();
    renderer.setSize(width, height, false);

    // ── LIGHTING ──
    const hemiLight = new THREE.HemisphereLight(0xd8b4fe, 0x161b33, 0.85);
    scene.add(hemiLight);

    // Main sunlight streaming from right-back window (-Z) diagonally toward (+Z, -X)
    const windowSun = new THREE.DirectionalLight(0xffd4eb, 2.1);
    windowSun.position.set(2.5, 7.2, -9.5);
    windowSun.target.position.set(-1.2, 0.5, 0.8);
    windowSun.castShadow = true;
    windowSun.shadow.mapSize.set(1024, 1024);
    windowSun.shadow.camera.near = 1;
    windowSun.shadow.camera.far = 26;
    windowSun.shadow.camera.left = -6;
    windowSun.shadow.camera.right = 6;
    windowSun.shadow.camera.top = 6;
    windowSun.shadow.camera.bottom = -6;
    windowSun.shadow.bias = -0.0008;
    scene.add(windowSun);
    scene.add(windowSun.target);

    // Soft rim fill light from front-left so dark surfaces remain legible & lush
    const rimFill = new THREE.DirectionalLight(0x60a5fa, 0.45);
    rimFill.position.set(-7, 5, 8);
    scene.add(rimFill);

    // Bright Cyan Dual-Monitor PointLight illuminating the boy's hoodie, desk & books!
    const monitorLight = new THREE.PointLight(0x22f3ff, 2.8, 6.5, 1.5);
    monitorLight.position.set(-2.05, 1.85, -1.15);
    scene.add(monitorLight);

    // Optional Neon Shop Light
    const neonLight = new THREE.PointLight(0xe879f9, 0, 7, 1.6);
    neonLight.position.set(-2.6, 3.6, 1.5);
    scene.add(neonLight);

    // Warm soft center bounce light so the hardwood floor looks razor-flat & evenly lit (no dark center dip)
    const centerBounceLight = new THREE.PointLight(0xf9a8d4, 0.55, 6.2, 1.5);
    centerBounceLight.position.set(0.35, 1.35, -0.35);
    scene.add(centerBounceLight);

    // ── ROOT ROOM GROUP ──
    const room = new THREE.Group();
    scene.add(room);

    const floorTex = createHardwoodTexture();
    const rugTex = createRugTexture();
    const screenCodeTex = createScreenTexture("code");
    const screenDashTex = createScreenTexture("dashboard");

    // 1. FLOOR & BEVELLED BASE PLINTH
    const floorGeo = new THREE.BoxGeometry(6.4, 0.24, 6.4);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.52,
      metalness: 0.08,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.set(0, -0.12, 0);
    floorMesh.receiveShadow = true;
    floorMesh.name = "room-floor";
    room.add(floorMesh);

    const plinthMat = new THREE.MeshStandardMaterial({ color: 0x0e2a3f, roughness: 0.7 });
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(6.62, 0.16, 6.62), plinthMat);
    plinth.position.set(-0.08, -0.26, -0.08);
    room.add(plinth);

    // 2. WALLS (Iconic Chill Corner cobalt-blue left wall & coral-pink right wall with glowing pink top rim)
    const wallH = 5.15;
    const wallT = 0.28;

    const leftWallMat = new THREE.MeshStandardMaterial({
      color: 0x2463d8,
      roughness: 0.68,
      metalness: 0.04,
    });
    const rightWallMat = new THREE.MeshStandardMaterial({
      color: 0xd67c98,
      roughness: 0.66,
      metalness: 0.04,
    });
    const wallRimMat = new THREE.MeshStandardMaterial({
      color: 0xf48fb1,
      emissive: 0xd9468f,
      emissiveIntensity: 0.22,
      roughness: 0.45,
    });

    // Left wall (at x = -3.2)
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH, 6.4), leftWallMat);
    leftWall.position.set(-3.2 - wallT / 2, wallH / 2, 0);
    leftWall.receiveShadow = true;
    room.add(leftWall);

    // Right wall (at z = -3.2) built from 4 segments around a TRUE recessed window cutout -> ZERO Z-fighting!
    const winCenterX = 0.85;
    const winCenterY = 2.75;
    const winW = 2.95;
    const winH = 2.55;
    const winMinX = winCenterX - winW / 2;
    const winMaxX = winCenterX + winW / 2;
    const winMinY = winCenterY - winH / 2;
    const winMaxY = winCenterY + winH / 2;
    const rightWallZ = -3.2 - wallT / 2;

    // Left panel of right wall (x from -3.2 - wallT to winMinX)
    const rwLeftW = winMinX - (-3.2 - wallT);
    const rwLeft = new THREE.Mesh(new THREE.BoxGeometry(rwLeftW, wallH, wallT), rightWallMat);
    rwLeft.position.set(-3.2 - wallT + rwLeftW / 2, wallH / 2, rightWallZ);
    rwLeft.receiveShadow = true;
    room.add(rwLeft);

    // Right panel of right wall (x from winMaxX to 3.2)
    const rwRightW = 3.2 - winMaxX;
    const rwRight = new THREE.Mesh(new THREE.BoxGeometry(rwRightW, wallH, wallT), rightWallMat);
    rwRight.position.set(winMaxX + rwRightW / 2, wallH / 2, rightWallZ);
    rwRight.receiveShadow = true;
    room.add(rwRight);

    // Bottom panel below window
    const rwBot = new THREE.Mesh(new THREE.BoxGeometry(winW, winMinY, wallT), rightWallMat);
    rwBot.position.set(winCenterX, winMinY / 2, rightWallZ);
    rwBot.receiveShadow = true;
    room.add(rwBot);

    // Top panel above window
    const rwTopH = wallH - winMaxY;
    const rwTop = new THREE.Mesh(new THREE.BoxGeometry(winW, rwTopH, wallT), rightWallMat);
    rwTop.position.set(winCenterX, winMaxY + rwTopH / 2, rightWallZ);
    rwTop.receiveShadow = true;
    room.add(rwTop);

    // Coral-pink top wall rims & front edge trims (signature Chill Corner look!)
    const leftTopRim = new THREE.Mesh(new THREE.BoxGeometry(wallT + 0.04, 0.12, 6.48), wallRimMat);
    leftTopRim.position.set(-3.2 - wallT / 2, wallH + 0.05, 0);
    room.add(leftTopRim);

    const rightTopRim = new THREE.Mesh(new THREE.BoxGeometry(6.52 + wallT, 0.12, wallT + 0.04), wallRimMat);
    rightTopRim.position.set(-wallT / 2, wallH + 0.05, -3.2 - wallT / 2);
    room.add(rightTopRim);

    const leftFrontTrim = new THREE.Mesh(new THREE.BoxGeometry(wallT + 0.04, wallH + 0.1, 0.1), wallRimMat);
    leftFrontTrim.position.set(-3.2 - wallT / 2, wallH / 2, 3.22);
    room.add(leftFrontTrim);

    const rightFrontTrim = new THREE.Mesh(new THREE.BoxGeometry(0.1, wallH + 0.1, wallT + 0.04), wallRimMat);
    rightFrontTrim.position.set(3.22, wallH / 2, -3.2 - wallT / 2);
    room.add(rightFrontTrim);

    // Baseboard trims
    const baseboardMat = new THREE.MeshStandardMaterial({ color: 0xe688a8, roughness: 0.6 });
    const leftBase = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 6.4), baseboardMat);
    leftBase.position.set(-3.17, 0.11, 0);
    room.add(leftBase);
    const rightBase = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.22, 0.06), baseboardMat);
    rightBase.position.set(0, 0.11, -3.17);
    room.add(rightBase);

    // 3. LARGE RECESSED DOUBLE WINDOW ON RIGHT WALL (true depth cutout) + LIVE EXTERIOR SCENERY + VOLUMETRIC GOD RAYS
    const windowGroup = new THREE.Group();
    windowGroup.position.set(winCenterX, winCenterY, -3.2);
    room.add(windowGroup);

    const winFrameMat = new THREE.MeshStandardMaterial({ color: 0x9b7084, roughness: 0.55 });
    const frameThick = 0.14;

    // Outer frame bars & deep sill (cleanly proud of the wall cutout)
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(winW + frameThick * 2, frameThick, 0.32), winFrameMat);
    topBar.position.set(0, winH / 2 + frameThick / 2, -0.06);
    windowGroup.add(topBar);
    const botBar = new THREE.Mesh(new THREE.BoxGeometry(winW + frameThick * 2, frameThick, 0.38), winFrameMat);
    botBar.position.set(0, -winH / 2 - frameThick / 2, -0.03);
    windowGroup.add(botBar);
    const leftBar = new THREE.Mesh(new THREE.BoxGeometry(frameThick, winH, 0.32), winFrameMat);
    leftBar.position.set(-winW / 2 - frameThick / 2, 0, -0.06);
    windowGroup.add(leftBar);
    const rightBar = new THREE.Mesh(new THREE.BoxGeometry(frameThick, winH, 0.32), winFrameMat);
    rightBar.position.set(winW / 2 + frameThick / 2, 0, -0.06);
    windowGroup.add(rightBar);
    // Center vertical & horizontal mullions
    const midV = new THREE.Mesh(new THREE.BoxGeometry(0.11, winH, 0.16), winFrameMat);
    midV.position.set(0, 0, -0.04);
    windowGroup.add(midV);
    const midH = new THREE.Mesh(new THREE.BoxGeometry(winW, 0.08, 0.14), winFrameMat);
    midH.position.set(0, 0.08, -0.04);
    windowGroup.add(midH);

    // Live Animated Exterior World Backdrop recessed cleanly at z = -0.25 (zero Z-fighting!)
    const exteriorScenery = createExteriorSceneryRenderer();
    const skyBackdropMat = new THREE.MeshBasicMaterial({ map: exteriorScenery.texture });
    const skyBackdrop = new THREE.Mesh(new THREE.PlaneGeometry(winW + 0.04, winH + 0.04), skyBackdropMat);
    skyBackdrop.position.set(0, 0, -0.25);
    windowGroup.add(skyBackdrop);

    // Subtle Glass Reflection Sheen Plane cleanly separated at z = -0.09
    const glassSheenTex = createGlassSheenTexture();
    const glassSheenMat = new THREE.MeshBasicMaterial({
      map: glassSheenTex,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    });
    const glassSheen = new THREE.Mesh(new THREE.PlaneGeometry(winW, winH), glassSheenMat);
    glassSheen.position.set(0, 0, -0.09);
    windowGroup.add(glassSheen);

    // Volumetric God-Rays cleanly trimmed ABOVE the floor (y >= 0.12) so they NEVER slice through the floor!
    let currentRayTex = createGodRayTexture(WEATHER_THEMES[weatherRef.current].rayColor);
    const rayMat = new THREE.MeshBasicMaterial({
      map: currentRayTex,
      transparent: true,
      opacity: WEATHER_THEMES[weatherRef.current].rayOpacity * 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const rayGroup = new THREE.Group();
    const rayOffsets = [
      { x: 0.25, y: 2.38, z: -2.05, w: 1.08, h: 3.05 },
      { x: 1.48, y: 2.32, z: -2.05, w: 1.08, h: 3.05 },
    ];
    rayOffsets.forEach((ro) => {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(ro.w, ro.h), rayMat);
      plane.position.set(ro.x - 0.32, ro.y, ro.z);
      plane.rotation.set(-0.78, -0.22, -0.32);
      plane.renderOrder = 6;
      rayGroup.add(plane);
    });
    room.add(rayGroup);

    // Flat 4-Pane Window Sunlight Projection Decal ON the hardwood floor (makes the floor look razor-flat!)
    let currentFloorPoolTex = createFloorLightPoolTexture(WEATHER_THEMES[weatherRef.current].rayColor);
    const floorLightPoolMat = new THREE.MeshBasicMaterial({
      map: currentFloorPoolTex,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const floorLightPool = new THREE.Mesh(new THREE.PlaneGeometry(2.75, 2.35), floorLightPoolMat);
    floorLightPool.rotation.x = -Math.PI / 2;
    floorLightPool.position.set(0.38, 0.014, -1.05);
    floorLightPool.renderOrder = 2;
    room.add(floorLightPool);

    // 18 Gentle Floating Sunlight Dust Motes inside the window beam
    const dustMotes = Array.from({ length: 18 }, (_, i) => {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(0.022, 6, 6),
        new THREE.MeshBasicMaterial({
          color: 0xfef3c7,
          transparent: true,
          opacity: 0.55,
        }),
      );
      const baseX = -0.3 + ((i * 37) % 100) * 0.024;
      const baseY = 0.75 + ((i * 53) % 100) * 0.028;
      const baseZ = -2.45 + ((i * 29) % 100) * 0.022;
      m.position.set(baseX, baseY, baseZ);
      room.add(m);
      return { mesh: m, baseX, baseY, baseZ, phase: i * 0.85 };
    });

    // Retro 3D Bluetooth Speaker + 4 Glowing Equalizer LED Bars on the Study Desk (dances when YouTube plays!)
    const speakerGroup = new THREE.Group();
    speakerGroup.position.set(-2.05, 1.18, -2.18);
    room.add(speakerGroup);
    const spBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.22, 0.44),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.4 }),
    );
    spBody.position.set(0, 0.11, 0);
    spBody.castShadow = true;
    speakerGroup.add(spBody);
    const eqColors = [0x38f8ff, 0x818cf8, 0xf472b6, 0x34d399];
    const eqBars = eqColors.map((col, idx) => {
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(0.035, 0.14, 0.055),
        new THREE.MeshBasicMaterial({ color: col }),
      );
      bar.position.set(0.165, 0.06, -0.12 + idx * 0.08);
      speakerGroup.add(bar);
      return bar;
    });

    // 6 Glowing 3D Musical Note Orbs rising gently from the Speaker when music is playing!
    const musicNoteOrbs = Array.from({ length: 6 }, (_, i) => {
      const orb = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.045, 0),
        new THREE.MeshBasicMaterial({
          color: eqColors[i % eqColors.length],
          transparent: true,
          opacity: 0,
        }),
      );
      orb.position.set(0, 0.25, 0);
      speakerGroup.add(orb);
      return { mesh: orb, phase: i * 1.05 };
    });

    // 4. WALL DECOR ON LEFT WALL (x = -3.2): FRAMED POSTER + 2 FLOATING BOOKSHELVES FULL OF 3D BOOKS
    const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.3 });

    // Framed wall art (left of bookshelves)
    const posterGroup = new THREE.Group();
    posterGroup.position.set(-3.16, 3.3, 1.55);
    const posterFrame = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.25, 1.45), darkMetalMat);
    posterFrame.castShadow = true;
    posterGroup.add(posterFrame);
    const posterCanvas = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 1.05, 1.25),
      new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.75 }),
    );
    posterCanvas.position.set(0.03, 0, 0);
    posterGroup.add(posterCanvas);
    room.add(posterGroup);

    // Two Floating Bookshelves with tightly packed realistic 3D books!
    const bookColors = [
      0xe67e22, 0xf5d0a9, 0x3b82f6, 0xbe123c, 0x0d9488, 0xeab308, 0x6366f1, 0xd97706, 0xf8fafc, 0x991b1b,
    ];
    const shelfSpecs = [
      { y: 3.72, zCenter: -1.45, length: 2.65, books: 15 },
      { y: 2.82, zCenter: -1.15, length: 3.15, books: 14 },
    ];
    shelfSpecs.forEach((sh, sIdx) => {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, sh.length), darkMetalMat);
      plank.position.set(-2.98, sh.y, sh.zCenter);
      plank.castShadow = true;
      plank.receiveShadow = true;
      room.add(plank);

      let cursorZ = sh.zCenter - sh.length / 2 + 0.14;
      for (let b = 0; b < sh.books; b++) {
        const bw = 0.09 + ((b * 13 + sIdx * 7) % 4) * 0.025;
        const bh = 0.44 + ((b * 17 + sIdx * 11) % 5) * 0.048;
        const bd = 0.28 + ((b * 5) % 3) * 0.025;
        if (cursorZ + bw > sh.zCenter + sh.length / 2 - 0.12) break;

        const bColor = bookColors[(b + sIdx * 4) % bookColors.length];
        const book = new THREE.Mesh(
          new THREE.BoxGeometry(bd, bh, bw),
          new THREE.MeshStandardMaterial({ color: bColor, roughness: 0.65 }),
        );
        book.position.set(-2.98, sh.y + 0.04 + bh / 2, cursorZ + bw / 2);
        // Slightly tilt the last book for natural realism
        if (b === sh.books - 1 && sIdx === 1) {
          book.rotation.x = 0.22;
          book.position.z += 0.06;
        }
        book.castShadow = true;
        room.add(book);
        cursorZ += bw + 0.018;
      }
    });

    // 5. COZY 3D BED (Front-Left, mahogany wood + lavender duvet + indigo throw blanket + plump pillow)
    const bedGroup = new THREE.Group();
    bedGroup.position.set(-1.68, 0, 1.78);
    room.add(bedGroup);

    const woodDarkMat = new THREE.MeshStandardMaterial({ color: 0x451a1d, roughness: 0.58 });
    // Headboard
    const headboard = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.25, 1.88), woodDarkMat);
    headboard.position.set(-1.35, 0.72, 0);
    headboard.castShadow = true;
    headboard.receiveShadow = true;
    bedGroup.add(headboard);
    // Bed frame base
    const bedBase = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.34, 1.88), woodDarkMat);
    bedBase.position.set(0, 0.32, 0);
    bedBase.castShadow = true;
    bedBase.receiveShadow = true;
    bedGroup.add(bedBase);
    // 4 short wooden legs
    const bedLegCoords: Array<[number, number]> = [
      [-1.28, -0.84],
      [-1.28, 0.84],
      [1.28, -0.84],
      [1.28, 0.84],
    ];
    bedLegCoords.forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 0.14), woodDarkMat);
      leg.position.set(lx, 0.1, lz);
      bedGroup.add(leg);
    });
    // Lavender-pink mattress & blanket
    const mattressMat = new THREE.MeshStandardMaterial({ color: 0xc874de, roughness: 0.78 });
    const mattress = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.28, 1.76), mattressMat);
    mattress.position.set(0.04, 0.61, 0);
    mattress.castShadow = true;
    mattress.receiveShadow = true;
    bedGroup.add(mattress);

    // Indigo-violet folded throw blanket across bed
    const throwMat = new THREE.MeshStandardMaterial({ color: 0x5c4be2, roughness: 0.75 });
    const throwBlanket = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.31, 1.82), throwMat);
    throwBlanket.position.set(-0.08, 0.62, 0);
    throwBlanket.castShadow = true;
    bedGroup.add(throwBlanket);

    // Plump sculpted pillow
    const pillowMat = new THREE.MeshStandardMaterial({ color: 0x8d95d9, roughness: 0.8 });
    const pillow = new THREE.Mesh(new THREE.SphereGeometry(0.55, 20, 14), pillowMat);
    pillow.scale.set(0.62, 0.26, 1.25);
    pillow.position.set(-0.85, 0.84, 0);
    pillow.rotation.z = -0.18;
    pillow.castShadow = true;
    bedGroup.add(pillow);

    // 6. STUDY DESK + DUAL GLOWING MONITORS + BOOKS + DESK RUG
    const deskGroup = new THREE.Group();
    deskGroup.position.set(-2.35, 0, -1.25);
    room.add(deskGroup);

    // Patterned rug under desk & chair
    const deskRug = new THREE.Mesh(
      new THREE.BoxGeometry(2.35, 0.03, 2.55),
      new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.9 }),
    );
    deskRug.position.set(0.55, 0.015, 0.05);
    deskRug.receiveShadow = true;
    deskGroup.add(deskRug);

    const deskWoodMat = new THREE.MeshStandardMaterial({ color: 0x6b3e33, roughness: 0.56 });
    // Desk tabletop
    const deskTop = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.1, 2.25), deskWoodMat);
    deskTop.position.set(0, 1.12, 0);
    deskTop.castShadow = true;
    deskTop.receiveShadow = true;
    deskGroup.add(deskTop);
    // Left drawer pedestal
    const deskDrawer = new THREE.Mesh(new THREE.BoxGeometry(1.06, 1.06, 0.64), deskWoodMat);
    deskDrawer.position.set(0, 0.54, 0.74);
    deskDrawer.castShadow = true;
    deskDrawer.receiveShadow = true;
    deskGroup.add(deskDrawer);
    // Drawer handles
    const handleMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.7, roughness: 0.3 });
    [0.32, 0.62, 0.9].forEach((hy) => {
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.2), handleMat);
      h.position.set(0.54, hy, 0.74);
      deskGroup.add(h);
    });
    // Right desk legs
    [-0.48, 0.48].forEach((lx) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.08, 0.1), deskWoodMat);
      leg.position.set(lx, 0.54, -1.02);
      leg.castShadow = true;
      deskGroup.add(leg);
    });

    // Dual Emissive Cyan Monitors (angled toward the boy!)
    const bezelMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.5 });
    const buildMonitor = (zPos: number, rotY: number, tex: THREE.CanvasTexture) => {
      const mg = new THREE.Group();
      mg.position.set(-0.24, 1.18, zPos);
      mg.rotation.y = rotY;

      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.04, 16), bezelMat);
      base.position.set(0, 0.02, 0);
      mg.add(base);
      const neck = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, 0.08), bezelMat);
      neck.position.set(-0.04, 0.2, 0);
      mg.add(neck);
      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.62, 0.96), bezelMat);
      housing.position.set(0.02, 0.46, 0);
      housing.castShadow = true;
      mg.add(housing);
      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(0.9, 0.56),
        new THREE.MeshBasicMaterial({ map: tex }),
      );
      screen.rotation.y = Math.PI / 2;
      screen.position.set(0.056, 0.46, 0);
      mg.add(screen);
      return mg;
    };
    deskGroup.add(buildMonitor(-0.46, 0.16, screenDashTex));
    deskGroup.add(buildMonitor(0.46, -0.18, screenCodeTex));

    // Keyboard & Mouse on desk
    const keyboard = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.03, 0.62),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, emissive: 0x0ea5e9, emissiveIntensity: 0.35 }),
    );
    keyboard.position.set(0.22, 1.185, 0.02);
    deskGroup.add(keyboard);

    const mouse = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.035, 0.05, 6, 10),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.3 }),
    );
    mouse.rotation.z = Math.PI / 2;
    mouse.position.set(0.24, 1.19, -0.45);
    deskGroup.add(mouse);

    // Open Study Notebook & Textbook Stack right on the desk!
    const pageMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.85 });
    const notebookCover = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.025, 0.44),
      new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.7 }),
    );
    notebookCover.position.set(0.18, 1.185, 0.78);
    notebookCover.rotation.y = 0.18;
    deskGroup.add(notebookCover);
    const notebookPages = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.035, 0.4), pageMat);
    notebookPages.position.set(0.18, 1.198, 0.78);
    notebookPages.rotation.y = 0.18;
    deskGroup.add(notebookPages);

    const stackBook1 = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 0.07, 0.38),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.65 }),
    );
    stackBook1.position.set(-0.22, 1.21, -0.92);
    stackBook1.rotation.y = -0.1;
    deskGroup.add(stackBook1);
    const stackBook2 = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.06, 0.34),
      new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.65 }),
    );
    stackBook2.position.set(-0.22, 1.275, -0.92);
    stackBook2.rotation.y = 0.14;
    deskGroup.add(stackBook2);

    // 7. THE BOY (YOU!) IN A COZY WHITE/ICE-BLUE HOODIE SITTING ON A 5-STAR SWIVEL CHAIR
    const boyChairGroup = new THREE.Group();
    boyChairGroup.position.set(-1.32, 0, -1.24);
    room.add(boyChairGroup);

    const chairMat = new THREE.MeshStandardMaterial({ color: 0x332b47, roughness: 0.6 });
    const chairMetal = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.35 });

    // 5-star rolling chair base
    const gasLift = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.45, 12), chairMetal);
    gasLift.position.set(0, 0.32, 0);
    boyChairGroup.add(gasLift);
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.06), chairMetal);
      spoke.position.set(Math.cos(a) * 0.22, 0.1, Math.sin(a) * 0.22);
      spoke.rotation.y = -a;
      boyChairGroup.add(spoke);
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 10), chairMetal);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(Math.cos(a) * 0.42, 0.05, Math.sin(a) * 0.42);
      boyChairGroup.add(wheel);
    }
    // Seat cushion & curved high backrest
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.12, 0.68), chairMat);
    seat.position.set(0, 0.58, 0);
    seat.castShadow = true;
    boyChairGroup.add(seat);
    const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.88, 0.64), chairMat);
    backrest.position.set(0.33, 1.04, 0);
    backrest.rotation.z = -0.08;
    backrest.castShadow = true;
    boyChairGroup.add(backrest);
    // Armrests
    [-0.36, 0.36].forEach((az) => {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.06, 0.07), chairMetal);
      arm.position.set(0.06, 0.88, az);
      boyChairGroup.add(arm);
    });

    // Stylized 3D Boy Character (white-cyan hoodie, rounded head/hood, typing arms, sneakers!)
    const boyGroup = new THREE.Group();
    boyGroup.position.set(-0.04, 0.64, 0);
    boyChairGroup.add(boyGroup);

    const hoodieMat = new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.14,
      roughness: 0.72,
    });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xfbd3b5, roughness: 0.75 });

    // Torso (smooth capsule)
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.36, 10, 16), hoodieMat);
    torso.position.set(0.02, 0.46, 0);
    torso.rotation.z = 0.12;
    torso.castShadow = true;
    boyGroup.add(torso);

    // Head + Hoodie Hood
    const boyHeadGroup = new THREE.Group();
    boyHeadGroup.position.set(-0.04, 0.94, 0);
    boyGroup.add(boyHeadGroup);

    const headSphere = new THREE.Mesh(new THREE.SphereGeometry(0.23, 20, 18), hoodieMat);
    headSphere.castShadow = true;
    boyHeadGroup.add(headSphere);
    // Cute Chill Corner hoodie fold/ears on top of hood
    [-0.12, 0.12].forEach((ez) => {
      const hoodEar = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.13, 10), hoodieMat);
      hoodEar.position.set(-0.02, 0.21, ez);
      hoodEar.rotation.x = ez > 0 ? 0.25 : -0.25;
      boyHeadGroup.add(hoodEar);
    });

    // Left & Right Typing Arms
    const leftArm = new THREE.Group();
    leftArm.position.set(-0.06, 0.58, 0.24);
    const leftArmMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.38, 8, 12), hoodieMat);
    leftArmMesh.rotation.z = Math.PI / 2 - 0.15;
    leftArmMesh.position.set(-0.22, -0.04, -0.05);
    leftArm.add(leftArmMesh);
    const leftHand = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), skinMat);
    leftHand.position.set(-0.44, -0.08, -0.09);
    leftArm.add(leftHand);
    boyGroup.add(leftArm);

    const rightArm = new THREE.Group();
    rightArm.position.set(-0.06, 0.58, -0.24);
    const rightArmMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.38, 8, 12), hoodieMat);
    rightArmMesh.rotation.z = Math.PI / 2 - 0.15;
    rightArmMesh.position.set(-0.22, -0.04, 0.05);
    rightArm.add(rightArmMesh);
    const rightHand = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), skinMat);
    rightHand.position.set(-0.44, -0.08, 0.09);
    rightArm.add(rightHand);
    boyGroup.add(rightArm);

    // Legs & Sneakers
    [-0.14, 0.14].forEach((lz) => {
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.3, 8, 10), pantsMat);
      thigh.rotation.z = Math.PI / 2;
      thigh.position.set(-0.18, 0.08, lz);
      boyGroup.add(thigh);
      const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.34, 8, 10), pantsMat);
      shin.position.set(-0.34, -0.16, lz);
      boyGroup.add(shin);
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 0.13), shoeMat);
      shoe.position.set(-0.38, -0.36, lz);
      boyGroup.add(shoe);
    });

    // 8. SPINNING 3D CEILING FAN (hanging cleanly high above!)
    const fanGroup = new THREE.Group();
    fanGroup.position.set(-0.85, 4.55, -0.85);
    room.add(fanGroup);

    const fanMat = new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.22,
      roughness: 0.35,
      metalness: 0.35,
    });
    const fanRod = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.55, 10), fanMat);
    fanRod.position.set(0, 0.28, 0);
    fanGroup.add(fanRod);

    const fanRotor = new THREE.Group();
    fanGroup.add(fanRotor);
    const fanHub = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.24, 16), fanMat);
    fanRotor.add(fanHub);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.03, 0.22), fanMat);
      blade.position.set(Math.cos(a) * 0.56, -0.02, Math.sin(a) * 0.56);
      blade.rotation.y = -a;
      blade.rotation.x = 0.14;
      fanRotor.add(blade);
    }

    // 9. POTTED PLANT IN RIGHT CORNER (x = +2.45, z = -2.35)
    const plantGroup = new THREE.Group();
    plantGroup.position.set(2.45, 0, -2.35);
    room.add(plantGroup);

    const potMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.24, 0.48, 16),
      new THREE.MeshStandardMaterial({ color: 0x262635, roughness: 0.7 }),
    );
    potMesh.position.set(0, 0.24, 0);
    potMesh.castShadow = true;
    plantGroup.add(potMesh);
    const soil = new THREE.Mesh(
      new THREE.CylinderGeometry(0.29, 0.29, 0.04, 14),
      new THREE.MeshStandardMaterial({ color: 0x5c3627, roughness: 0.9 }),
    );
    soil.position.set(0, 0.46, 0);
    plantGroup.add(soil);

    const leafMat = new THREE.MeshStandardMaterial({ color: 0x4d7c3f, roughness: 0.65 });
    for (let i = 0; i < 9; i++) {
      const a = (i * Math.PI * 2) / 9 + 0.3;
      const h = 0.58 + (i % 3) * 0.24;
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), leafMat);
      leaf.scale.set(1.4, 0.24, 0.85);
      leaf.position.set(Math.cos(a) * 0.24, h, Math.sin(a) * 0.24);
      leaf.rotation.set(0.35, -a, 0.4);
      leaf.castShadow = true;
      plantGroup.add(leaf);
    }

    // 10. HOME GYM / WEIGHT-TRAINING CORNER (Front-Right, real 3D chrome barbell, dumbbell rack & kettlebell!)
    const gymGroup = new THREE.Group();
    gymGroup.position.set(1.62, 0, 1.48);
    room.add(gymGroup);

    // Rubber gym mat
    const gymMatMesh = new THREE.Mesh(
      new THREE.BoxGeometry(2.05, 0.04, 1.75),
      new THREE.MeshStandardMaterial({ color: 0x1e2436, roughness: 0.85 }),
    );
    gymMatMesh.position.set(0, 0.02, 0);
    gymMatMesh.receiveShadow = true;
    gymGroup.add(gymMatMesh);

    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2 });
    const plateMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.4 });
    const accentPlateMat = new THREE.MeshStandardMaterial({
      color: 0x8b5cf6,
      emissive: 0x6d28d9,
      emissiveIntensity: 0.2,
      roughness: 0.45,
    });

    // Chrome Barbell with circular weight plates
    const barbellGroup = new THREE.Group();
    barbellGroup.position.set(-0.22, 0.22, 0.34);
    barbellGroup.rotation.y = 0.28;
    const barRod = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.38, 12), chromeMat);
    barRod.rotation.z = Math.PI / 2;
    barRod.castShadow = true;
    barbellGroup.add(barRod);
    [-0.5, 0.5].forEach((px) => {
      const bigPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.07, 18), plateMat);
      bigPlate.rotation.z = Math.PI / 2;
      bigPlate.position.set(px, 0, 0);
      bigPlate.castShadow = true;
      barbellGroup.add(bigPlate);
      const smPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.06, 18), accentPlateMat);
      smPlate.rotation.z = Math.PI / 2;
      smPlate.position.set(px + (px > 0 ? 0.07 : -0.07), 0, 0);
      smPlate.castShadow = true;
      barbellGroup.add(smPlate);
    });
    gymGroup.add(barbellGroup);

    // 2-Tier Dumbbell Rack with real 3D dumbbells
    const rackGroup = new THREE.Group();
    rackGroup.position.set(0.32, 0.04, -0.42);
    const rackFrame = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.46, 0.36), darkMetalMat);
    rackFrame.position.set(0, 0.23, 0);
    rackFrame.castShadow = true;
    rackGroup.add(rackFrame);
    [-0.34, 0, 0.34].forEach((dx) => {
      const db = new THREE.Group();
      db.position.set(dx, 0.52, 0);
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.22, 10), chromeMat);
      grip.rotation.x = Math.PI / 2;
      db.add(grip);
      [-0.11, 0.11].forEach((dz) => {
        const end = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.07, 6), plateMat);
        end.rotation.x = Math.PI / 2;
        end.position.set(0, 0, dz);
        end.castShadow = true;
        db.add(end);
      });
      rackGroup.add(db);
    });
    gymGroup.add(rackGroup);

    // 3D Kettlebell
    const kettleGroup = new THREE.Group();
    kettleGroup.position.set(-0.66, 0.18, -0.32);
    const kbBody = new THREE.Mesh(
      new THREE.SphereGeometry(0.15, 16, 14),
      new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.4, metalness: 0.3 }),
    );
    kbBody.castShadow = true;
    kettleGroup.add(kbBody);
    const kbHandle = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.024, 10, 18, Math.PI), darkMetalMat);
    kbHandle.position.set(0, 0.12, 0);
    kettleGroup.add(kbHandle);
    gymGroup.add(kettleGroup);

    // 11. OPTIONAL SHOP DECOR OBJECTS (toggled dynamically based on activeDecorIds!)
    // (a) Cute 3D Cat near bed (matching the white cat in Chill Corner!)
    const catGroup = new THREE.Group();
    catGroup.position.set(-0.05, 0, 2.55);
    catGroup.rotation.y = 0.6;
    const catMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.75 });
    const catBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.26, 8, 12), catMat);
    catBody.rotation.z = Math.PI / 2;
    catBody.position.set(0, 0.16, 0);
    catBody.castShadow = true;
    catGroup.add(catBody);
    const catHead = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 12), catMat);
    catHead.position.set(0.2, 0.25, 0);
    catGroup.add(catHead);
    [-0.06, 0.06].forEach((cz) => {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.09, 6), catMat);
      ear.position.set(0.2, 0.36, cz);
      catGroup.add(ear);
    });
    const catTail = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.24, 6, 8), catMat);
    catTail.rotation.z = -0.8;
    catTail.position.set(-0.22, 0.26, 0);
    catGroup.add(catTail);
    room.add(catGroup);

    // (b) Zen Bonsai Tree on desk corner
    const bonsaiGroup = new THREE.Group();
    bonsaiGroup.position.set(-2.35, 1.18, -2.18);
    const bPot = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.12, 0.24),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 }),
    );
    bPot.position.set(0, 0.06, 0);
    bonsaiGroup.add(bPot);
    const bTrunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.045, 0.28, 8),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 }),
    );
    bTrunk.position.set(0, 0.22, 0);
    bTrunk.rotation.z = 0.18;
    bonsaiGroup.add(bTrunk);
    const bCanopy = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.18, 1),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.7 }),
    );
    bCanopy.scale.set(1.25, 0.72, 1.1);
    bCanopy.position.set(-0.04, 0.36, 0);
    bonsaiGroup.add(bCanopy);
    room.add(bonsaiGroup);

    // (c) Matcha Tea Set on desk
    const matchaGroup = new THREE.Group();
    matchaGroup.position.set(-2.05, 1.18, -0.35);
    const teapot = new THREE.Mesh(
      new THREE.SphereGeometry(0.1, 14, 12),
      new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.35 }),
    );
    teapot.scale.set(1, 0.8, 1);
    teapot.position.set(0, 0.08, 0);
    matchaGroup.add(teapot);
    room.add(matchaGroup);

    // (d) Neon Accent Bar on left wall
    const neonMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.45, 0.045, 10, 28),
      new THREE.MeshBasicMaterial({ color: 0xf0abfc }),
    );
    neonMesh.rotation.y = Math.PI / 2;
    neonMesh.position.set(-3.12, 3.3, 1.55);
    room.add(neonMesh);

    // (e) Golden Crystal Trophy on upper shelf
    const trophyGroup = new THREE.Group();
    trophyGroup.position.set(-2.96, 3.76, -0.18);
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xca8a04,
      emissiveIntensity: 0.3,
      metalness: 0.85,
      roughness: 0.2,
    });
    const tBase = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.08, 12), goldMat);
    tBase.position.set(0, 0.04, 0);
    trophyGroup.add(tBase);
    const tCup = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.05, 0.22, 14), goldMat);
    tCup.position.set(0, 0.2, 0);
    trophyGroup.add(tCup);
    room.add(trophyGroup);

    // 11b. 4 LOOT-EXCLUSIVE 3D RELICS (Only dropped from Loot Crates!)
    // (1) Hologram 3D Rotating Globe on Desk
    const holoGlobeGroup = new THREE.Group();
    holoGlobeGroup.position.set(-2.42, 1.48, -0.02);
    const holoBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.14, 0.06, 14),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.7, roughness: 0.3 }),
    );
    holoBase.position.set(0, -0.25, 0);
    holoGlobeGroup.add(holoBase);
    const holoSphere = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.18, 1),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, wireframe: true, transparent: true, opacity: 0.85 }),
    );
    holoGlobeGroup.add(holoSphere);
    const holoCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.1, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0x22f3ff, transparent: true, opacity: 0.35 }),
    );
    holoGlobeGroup.add(holoCore);
    room.add(holoGlobeGroup);

    // (2) Mini Katana Wall Rack on Blue Wall
    const katanaGroup = new THREE.Group();
    katanaGroup.position.set(-3.1, 2.32, 1.55);
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.15 });
    const hiltMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.6 });
    [0, 0.22].forEach((ky) => {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.045, 0.92), bladeMat);
      blade.position.set(0.04, ky, -0.08);
      katanaGroup.add(blade);
      const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.26), hiltMat);
      hilt.position.set(0.04, ky, 0.48);
      katanaGroup.add(hilt);
    });
    room.add(katanaGroup);

    // (3) Levitating Arcane Crystal above upper shelf
    const crystalGroup = new THREE.Group();
    crystalGroup.position.set(-2.85, 4.45, -1.65);
    const crystalMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.22, 0),
      new THREE.MeshStandardMaterial({
        color: 0xc084fc,
        emissive: 0xa855f7,
        emissiveIntensity: 0.75,
        roughness: 0.15,
        metalness: 0.3,
      }),
    );
    crystalGroup.add(crystalMesh);
    room.add(crystalGroup);

    // (4) 24K Golden Dumbbells on Gym Rack
    const goldDumbbellGroup = new THREE.Group();
    goldDumbbellGroup.position.set(1.94, 0.62, 1.06);
    [-0.22, 0.22].forEach((gx) => {
      const gdb = new THREE.Group();
      gdb.position.set(gx, 0, 0);
      const gRod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.24, 10), goldMat);
      gRod.rotation.x = Math.PI / 2;
      gdb.add(gRod);
      [-0.12, 0.12].forEach((gz) => {
        const gPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.08, 8), goldMat);
        gPlate.rotation.x = Math.PI / 2;
        gPlate.position.set(0, 0, gz);
        gdb.add(gPlate);
      });
      goldDumbbellGroup.add(gdb);
    });
    room.add(goldDumbbellGroup);

    // 11c. STANDING WORKOUT BOY ON HOME GYM MAT (appears dynamically when completing STR / Gym tasks!)
    const workoutBoyGroup = new THREE.Group();
    workoutBoyGroup.position.set(1.42, 0.05, 1.72);
    workoutBoyGroup.rotation.y = -Math.PI / 4;
    workoutBoyGroup.visible = false;
    room.add(workoutBoyGroup);

    const wTorso = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.38, 10, 14), hoodieMat);
    wTorso.position.set(0, 0.96, 0);
    wTorso.castShadow = true;
    workoutBoyGroup.add(wTorso);
    const wHead = new THREE.Mesh(new THREE.SphereGeometry(0.21, 18, 16), hoodieMat);
    wHead.position.set(0, 1.44, 0);
    wHead.castShadow = true;
    workoutBoyGroup.add(wHead);
    [-0.13, 0.13].forEach((lx) => {
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.46, 8, 10), pantsMat);
      leg.position.set(lx, 0.38, 0);
      workoutBoyGroup.add(leg);
      const sh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.22), shoeMat);
      sh.position.set(lx, 0.06, 0.04);
      workoutBoyGroup.add(sh);
    });
    const wBarLiftRig = new THREE.Group();
    wBarLiftRig.position.set(0, 1.15, 0.24);
    workoutBoyGroup.add(wBarLiftRig);
    const wBar = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 1.32, 12), chromeMat);
    wBar.rotation.z = Math.PI / 2;
    wBarLiftRig.add(wBar);
    [-0.5, 0.5].forEach((px) => {
      const wp = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.07, 16), accentPlateMat);
      wp.rotation.z = Math.PI / 2;
      wp.position.set(px, 0, 0);
      wBarLiftRig.add(wp);
    });
    [-0.28, 0.28].forEach((ax) => {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.34, 8, 10), hoodieMat);
      arm.position.set(ax, -0.14, -0.12);
      arm.rotation.x = 0.7;
      wBarLiftRig.add(arm);
    });

    // 11d. 3D CELEBRATION FIREWORK SPARKLES (bursts when completing Study/Focus tasks!)
    const fireworkColors = [0x38f8ff, 0xf472b6, 0xfacc15, 0x4ade80, 0xc084fc];
    const fireworkParticles = Array.from({ length: 24 }, (_, idx) => {
      const mesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.08, 0),
        new THREE.MeshBasicMaterial({
          color: fireworkColors[idx % fireworkColors.length],
          transparent: true,
          opacity: 0,
        }),
      );
      mesh.visible = false;
      room.add(mesh);
      return {
        mesh,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
      };
    });

    const triggerFireworks = () => {
      fireworkParticles.forEach((p, idx) => {
        const angle = (idx / fireworkParticles.length) * Math.PI * 2 + Math.random() * 0.3;
        const spd = 1.1 + Math.random() * 1.4;
        p.mesh.position.set(-0.6, 2.35, -0.6);
        p.vx = Math.cos(angle) * spd;
        p.vy = 1.6 + Math.random() * 1.8;
        p.vz = Math.sin(angle) * spd;
        p.life = 1.0;
        p.mesh.visible = true;
      });
    };

    // 12. AUTONOMOUS ROAMING 3D GATEBUDDY ROBOT!
    const buddyGroup = new THREE.Group();
    buddyGroup.position.set(0.55, 0, -0.45);
    buddyGroup.name = "gatebuddy-robot";
    room.add(buddyGroup);

    const buddyShellMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x059669,
      emissiveIntensity: 0.24,
      roughness: 0.3,
      metalness: 0.25,
    });
    const buddyWhiteMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.35,
      metalness: 0.15,
    });
    const visorMat = new THREE.MeshStandardMaterial({
      color: 0x090d1a,
      roughness: 0.15,
      metalness: 0.8,
    });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x38f8ff });

    // Soft floating shadow ring under GateBuddy
    const buddyShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.36, 24),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35 }),
    );
    buddyShadow.rotation.x = -Math.PI / 2;
    buddyShadow.position.set(0, 0.02, 0);
    buddyGroup.add(buddyShadow);

    const buddyRig = new THREE.Group();
    buddyGroup.add(buddyRig);

    // Smooth Capsule Torso + Rounded Helmet Head
    const bBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.22, 12, 20), buddyWhiteMat);
    bBody.position.set(0, 0.48, 0);
    bBody.castShadow = true;
    buddyRig.add(bBody);

    const bChestGlow = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 12), eyeMat);
    bChestGlow.position.set(0, 0.48, 0.21);
    buddyRig.add(bChestGlow);

    const bHead = new THREE.Mesh(new THREE.SphereGeometry(0.27, 22, 18), buddyShellMat);
    bHead.scale.set(1.08, 0.92, 1.0);
    bHead.position.set(0, 0.88, 0);
    bHead.castShadow = true;
    buddyRig.add(bHead);

    // Glossy Dark Visor + Glowing Cyan Eyes
    const bVisor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 0.12), visorMat);
    bVisor.position.set(0, 0.88, 0.22);
    buddyRig.add(bVisor);

    const leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), eyeMat);
    leftEye.position.set(-0.1, 0.89, 0.285);
    buddyRig.add(leftEye);
    const rightEye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), eyeMat);
    rightEye.position.set(0.1, 0.89, 0.285);
    buddyRig.add(rightEye);

    // Cute Antenna with glowing tip
    const antRod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.2, 8), buddyWhiteMat);
    antRod.position.set(0, 1.18, 0);
    buddyRig.add(antRod);
    const antOrb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 12), eyeMat);
    antOrb.position.set(0, 1.3, 0);
    buddyRig.add(antOrb);

    // Little Arms & Feet
    [-0.3, 0.3].forEach((ax) => {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.18, 8, 10), buddyShellMat);
      arm.position.set(ax, 0.48, 0);
      arm.rotation.z = ax > 0 ? -0.3 : 0.3;
      buddyRig.add(arm);
    });
    const bFootL = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.1, 8, 10), buddyShellMat);
    bFootL.position.set(-0.12, 0.16, 0);
    buddyRig.add(bFootL);
    const bFootR = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.1, 8, 10), buddyShellMat);
    bFootR.position.set(0.12, 0.16, 0);
    buddyRig.add(bFootR);

    // 12b. SKILL-TREE COMPANION 3D DRONE orbiting GateBuddy!
    const droneGroup = new THREE.Group();
    droneGroup.visible = false;
    buddyGroup.add(droneGroup);
    const droneCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.1, 14, 12),
      new THREE.MeshBasicMaterial({ color: 0x38f8ff }),
    );
    droneGroup.add(droneCore);
    const droneRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.16, 0.02, 8, 22),
      new THREE.MeshBasicMaterial({ color: 0xf472b6 }),
    );
    droneRing.rotation.x = Math.PI / 2;
    droneGroup.add(droneRing);

    // Summon Floor Ripple Ring (appears when clicking the floor!)
    const rippleMat = new THREE.MeshBasicMaterial({
      color: 0x38f8ff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    const rippleRing = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.28, 28), rippleMat);
    rippleRing.rotation.x = -Math.PI / 2;
    rippleRing.position.set(0, 0.03, 0);
    room.add(rippleRing);

    // ── INTERACTION & ROAMING STATE ──
    const buddyState = {
      x: 0.55,
      z: -0.45,
      tx: 0.55,
      tz: -0.45,
      angle: 0.4,
      waitTimer: 2.2,
      hop: 0,
      rippleLife: 0,
      wpIdx: 0,
      workoutTimer: 0,
      celebrateFlash: 0,
      energyLerp: awakenedRef.current ? 1 : 0,
    };

    const triggerRoomReaction = (mode: "workout" | "celebrate", label?: string) => {
      if (mode === "workout") {
        buddyState.workoutTimer = 8.5;
        buddyState.tx = 0.65;
        buddyState.tz = 1.45;
        buddyState.waitTimer = 8.5;
        buddyState.hop = 1.0;
        showSpeech(
          label ??
            (isViRef.current
              ? "Đang nâng tạ cùng bạn! +STR cực cháy!"
              : "Lifting together! +STR boost!"),
        );
      } else {
        buddyState.celebrateFlash = 1.0;
        buddyState.hop = 1.0;
        triggerFireworks();
        showSpeech(
          label ??
            (isViRef.current
              ? "Tuyệt vời! Pháo hoa chúc mừng xong việc!"
              : "Awesome! Celebration fireworks!"),
        );
      }
    };
    actionTriggerRef.current = triggerRoomReaction;

    const onGameAction = (e: Event) => {
      const detail = (e as CustomEvent<GameActionEventDetail>).detail;
      if (!detail) return;
      const statLabel = detail.stat.toUpperCase();
      if (detail.stat === "str") {
        triggerRoomReaction(
          "workout",
          isViRef.current
            ? `+${detail.statDelta} STR · Boss -${detail.bossDamage} HP!`
            : `+${detail.statDelta} STR · Boss -${detail.bossDamage} HP!`,
        );
      } else {
        triggerRoomReaction(
          "celebrate",
          isViRef.current
            ? `+${detail.statDelta} ${statLabel} · Boss -${detail.bossDamage} HP${detail.isCrit ? " (CRIT!)" : ""}`
            : `+${detail.statDelta} ${statLabel} · Boss -${detail.bossDamage} HP${detail.isCrit ? " (CRIT!)" : ""}`,
        );
      }
    };
    window.addEventListener(GAME_ACTION_EVENT, onGameAction);

    const onMusicState = (e: Event) => {
      const detail = (e as CustomEvent<RoomMusicStateEventDetail>).detail;
      if (!detail) return;
      musicPlayingRef.current = Boolean(detail.playing);
    };
    window.addEventListener(ROOM_MUSIC_STATE_EVENT, onMusicState);

    const onWheel = (e: WheelEvent) => {
      // Only intercept scroll when Ctrl is held OR in Fullscreen so normal page scroll is never hijacked!
      if (!e.ctrlKey && !fullscreenRef.current) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.12 : -0.12;
      targetZoomRef.current = THREE.MathUtils.clamp(targetZoomRef.current + delta, 0.85, 2.2);
      setZoomPct(Math.round(targetZoomRef.current * 100));
    };
    renderer.domElement.addEventListener("wheel", onWheel, { passive: false });

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let isDragging = false;
    let dragMoved = false;
    let lastPtrX = 0;
    let lastPtrY = 0;

    const showSpeech = (text: string) => {
      setSpeech(text);
      if (speechTimeoutRef.current) window.clearTimeout(speechTimeoutRef.current);
      speechTimeoutRef.current = window.setTimeout(() => setSpeech(null), 3200);
    };

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      dragMoved = false;
      lastPtrX = e.clientX;
      lastPtrY = e.clientY;
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (isDragging) {
        const dx = e.clientX - lastPtrX;
        const dy = e.clientY - lastPtrY;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) dragMoved = true;
        targetSpherical.theta = THREE.MathUtils.clamp(
          targetSpherical.theta - dx * 0.0055,
          Math.PI / 4 - 0.42,
          Math.PI / 4 + 0.42,
        );
        targetSpherical.phi = THREE.MathUtils.clamp(targetSpherical.phi - dy * 0.004, 0.74, 1.14);
        lastPtrX = e.clientX;
        lastPtrY = e.clientY;
      } else {
        // Gentle hover parallax when not dragging
        const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
        targetSpherical.theta = Math.PI / 4 + nx * 0.06;
        targetSpherical.phi = 0.96 + ny * 0.04;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const wasClick = !dragMoved;
      isDragging = false;
      if (!wasClick) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);

      // 1. Check click on GateBuddy
      const buddyHits = raycaster.intersectObject(buddyGroup, true);
      if (buddyHits.length > 0) {
        buddyState.hop = 1.0;
        onInteractRef.current?.();
        const isEvening = new Date().getHours() >= 19;
        const msgs = isViRef.current
          ? isEvening
            ? [
                "Chốt nốt 1 việc nhỏ 2 phút thôi, rồi tối nay quẩy thoải mái không áy náy!",
                "Đêm rồi nhưng bật Nước Rút ×1.5 lên là xong trong chớp mắt!",
                "Hehe! Bật nhạc Lofi rồi làm nốt với mình nha",
              ]
            : ["Hehe! Cố lên nhé, xong việc rồi đi tập tạ!", "Mình đang canh góc học 2 màn hình cho bạn đây!", "Chạm vào sàn để gọi mình đi dạo nha"]
          : isEvening
            ? [
                "Just 1 tiny 2-min step, then guilt-free night time!",
                "Evening Clutch ×1.5 is ready — let's finish strong!",
                "Turn on Lofi beats and crush the last task with me",
              ]
            : ["Hehe! Let's crush today's goals!", "Guarding your dual-screen desk!", "Click the floor to walk with me ✨"];
        const picked = msgs[Math.floor(Math.random() * msgs.length)];
        if (picked) showSpeech(picked);
        return;
      }

      // 2. Check click on floor to summon GateBuddy
      const floorHits = raycaster.intersectObject(floorMesh, false);
      const firstFloorHit = floorHits[0];
      if (firstFloorHit) {
        const pt = firstFloorHit.point;
        // Clamp to walkable room bounds
        const wx = THREE.MathUtils.clamp(pt.x, -0.35, 2.55);
        const wz = THREE.MathUtils.clamp(pt.z, -2.35, 2.55);
        buddyState.tx = wx;
        buddyState.tz = wz;
        buddyState.waitTimer = 5.5;
        buddyState.rippleLife = 1.0;
        rippleRing.position.set(wx, 0.035, wz);
        showSpeech(isViRef.current ? "Đang chạy tới ngay!" : "On my way!");
      }
    };

    const onPointerLeave = () => {
      isDragging = false;
      targetSpherical.theta = Math.PI / 4;
      targetSpherical.phi = 0.96;
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("pointerleave", onPointerLeave);

    // ResizeObserver for crisp responsive HiDPI scaling
    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth || 840;
      const h = container.clientHeight || 480;
      const a = w / h;
      camera.left = (-frustumSize * a) / 2;
      camera.right = (frustumSize * a) / 2;
      camera.top = frustumSize / 2;
      camera.bottom = -frustumSize / 2;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    });
    resizeObserver.observe(container);

    // Track weather changes cleanly without recreating the WebGL context
    let appliedWeather: WeatherMode = weatherRef.current;
    let lastExteriorUpdate = -1;

    const clock = new THREE.Clock();
    let rafId = 0;

    const animate = () => {
      rafId = window.requestAnimationFrame(animate);
      // Idle when nobody can see the stage: keep the last frame on screen and skip the
      // whole GPU pass. `getDelta()` is clamped below, so a long pause cannot make the
      // scene jump when it resumes.
      if (!stageVisibleRef.current) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;

      // Sync weather theme dynamically
      const weatherChanged = appliedWeather !== weatherRef.current;
      if (weatherChanged) {
        appliedWeather = weatherRef.current;
        const theme = WEATHER_THEMES[appliedWeather];
        windowSun.color.setHex(theme.sunColor);
        windowSun.intensity = theme.sunIntensity;
        hemiLight.color.setHex(theme.hemiSky);
        hemiLight.groundColor.setHex(theme.hemiGround);
        rightWallMat.color.setHex(theme.wallRight);
        wallRimMat.color.setHex(theme.wallRim);

        currentRayTex.dispose();
        currentRayTex = createGodRayTexture(theme.rayColor);
        rayMat.map = currentRayTex;
        rayMat.opacity = theme.rayOpacity * 0.85;
        rayMat.needsUpdate = true;

        currentFloorPoolTex.dispose();
        currentFloorPoolTex = createFloorLightPoolTexture(theme.rayColor);
        floorLightPoolMat.map = currentFloorPoolTex;
        floorLightPoolMat.needsUpdate = true;
      }

      // Live animated exterior sky, skyline, drifting clouds, rain, snow & shooting stars (~30fps for crisp zero-lag perf)
      if (weatherChanged || t - lastExteriorUpdate >= 0.033) {
        lastExteriorUpdate = t;
        const lightning = exteriorScenery.update(appliedWeather, t);
        const baseTheme = WEATHER_THEMES[appliedWeather];
        // Tamagotchi Room Energy Awakening multiplier (0.45 sleepy dim -> 1.0 full vibrant light)
        const targetEnergy = awakenedRef.current ? 1 : 0;
        buddyState.energyLerp = THREE.MathUtils.lerp(buddyState.energyLerp, targetEnergy, 0.08);
        const energyMult = 0.46 + buddyState.energyLerp * 0.54;
        windowSun.intensity = baseTheme.sunIntensity * energyMult + lightning * 1.4 + buddyState.celebrateFlash * 0.9;
        hemiLight.intensity = 0.42 + buddyState.energyLerp * 0.46;
        rayMat.opacity = baseTheme.rayOpacity * (0.45 + buddyState.energyLerp * 0.55) + lightning * 0.16;
      }

      // Sync Skill-Tree 3D Room Lighting Themes
      const rTheme = themeRef.current;
      if (rTheme === "cyberpunk") {
        leftWallMat.color.setHex(0x2e1065);
        rightWallMat.color.setHex(0x9d174d);
        wallRimMat.color.setHex(0x22d3ee);
        wallRimMat.emissive.setHex(0x06b6d4);
      } else if (rTheme === "kyoto") {
        leftWallMat.color.setHex(0x1f3a36);
        rightWallMat.color.setHex(0xb45309);
        wallRimMat.color.setHex(0xfbbf24);
        wallRimMat.emissive.setHex(0xd97706);
      } else {
        leftWallMat.color.setHex(0x2463d8);
        rightWallMat.color.setHex(WEATHER_THEMES[appliedWeather].wallRight);
        wallRimMat.color.setHex(WEATHER_THEMES[appliedWeather].wallRim);
        wallRimMat.emissive.setHex(0xd9468f);
      }

      // Sync shop decor + Loot-Exclusive 3D Relics + Companion Drone visibility
      const curDecor = decorRef.current;
      const curRelics = relicsRef.current;
      bonsaiGroup.visible = curDecor.includes("bonsai");
      matchaGroup.visible = curDecor.includes("matcha");
      catGroup.visible = curDecor.includes("cat");
      neonMesh.visible = curDecor.includes("neon") || rTheme === "cyberpunk";
      neonLight.intensity = curDecor.includes("neon") || rTheme === "cyberpunk" ? 2.4 : 0;
      trophyGroup.visible = curDecor.includes("trophy");

      holoGlobeGroup.visible = curRelics.includes("holo_globe");
      katanaGroup.visible = curRelics.includes("katana_stand");
      crystalGroup.visible = curRelics.includes("floating_crystal");
      goldDumbbellGroup.visible = curRelics.includes("gold_dumbbell");
      droneGroup.visible = droneRef.current;

      // Animate 3D Relics & Companion Drone
      if (holoGlobeGroup.visible) {
        holoSphere.rotation.y += dt * 1.1;
        holoSphere.rotation.x = Math.sin(t * 0.8) * 0.25;
      }
      if (crystalGroup.visible) {
        crystalMesh.rotation.y += dt * 1.5;
        crystalGroup.position.y = 4.45 + Math.sin(t * 2.4) * 0.1;
      }
      if (droneGroup.visible) {
        droneGroup.position.set(
          Math.cos(t * 2.1) * 0.65,
          1.35 + Math.sin(t * 3.4) * 0.12,
          Math.sin(t * 2.1) * 0.65,
        );
        droneRing.rotation.z += dt * 3.5;
      }

      // Task-Reactive Workout Animation (Boy lifts barbell on Home Gym mat!)
      if (buddyState.workoutTimer > 0) {
        buddyState.workoutTimer = Math.max(0, buddyState.workoutTimer - dt);
        boyGroup.visible = false;
        barbellGroup.visible = false;
        workoutBoyGroup.visible = true;
        const rep = Math.sin(t * 5.2);
        wBarLiftRig.position.y = 1.12 + rep * 0.34;
        wBarLiftRig.position.z = 0.24 - Math.max(0, rep) * 0.1;
      } else {
        boyGroup.visible = true;
        barbellGroup.visible = true;
        workoutBoyGroup.visible = false;
      }

      // 3D Celebration Fireworks Physics
      if (buddyState.celebrateFlash > 0) {
        buddyState.celebrateFlash = Math.max(0, buddyState.celebrateFlash - dt * 1.4);
      }
      fireworkParticles.forEach((p) => {
        if (p.life > 0) {
          p.life = Math.max(0, p.life - dt * 0.72);
          p.vy -= 3.4 * dt;
          p.mesh.position.x += p.vx * dt;
          p.mesh.position.y += p.vy * dt;
          p.mesh.position.z += p.vz * dt;
          p.mesh.rotation.x += dt * 4;
          p.mesh.rotation.y += dt * 5;
          (p.mesh.material as THREE.MeshBasicMaterial).opacity = p.life;
          if (p.life <= 0) p.mesh.visible = false;
        }
      });

      // Evolve GateBuddy shell color slightly by stage level
      const stg = stageRef.current;
      if (stg >= 4) {
        buddyShellMat.color.setHex(0xf59e0b);
        buddyShellMat.emissive.setHex(0xb45309);
      } else if (stg === 3) {
        buddyShellMat.color.setHex(0xa855f7);
        buddyShellMat.emissive.setHex(0x6b21a8);
      } else if (stg === 2) {
        buddyShellMat.color.setHex(0x38bdf8);
        buddyShellMat.emissive.setHex(0x0284c7);
      } else {
        buddyShellMat.color.setHex(0x34d399);
        buddyShellMat.emissive.setHex(0x059669);
      }

      // Smooth camera interpolation + smooth zoom
      camSpherical.theta = THREE.MathUtils.lerp(camSpherical.theta, targetSpherical.theta, dt * 6);
      camSpherical.phi = THREE.MathUtils.lerp(camSpherical.phi, targetSpherical.phi, dt * 6);
      if (Math.abs(currentZoom - targetZoomRef.current) > 0.001) {
        currentZoom = THREE.MathUtils.lerp(currentZoom, targetZoomRef.current, Math.min(1, dt * 9));
        camera.zoom = currentZoom;
        camera.updateProjectionMatrix();
      }
      updateCameraPos();

      // Animate sunlight dust motes & 3D Speaker Equalizer bars
      dustMotes.forEach((dm) => {
        dm.mesh.position.y = dm.baseY + Math.sin(t * 0.7 + dm.phase) * 0.14;
        dm.mesh.position.x = dm.baseX + Math.cos(t * 0.45 + dm.phase) * 0.08;
      });
      eqBars.forEach((bar, idx) => {
        const activeScale = musicPlayingRef.current
          ? 0.35 + Math.abs(Math.sin(t * (5.5 + idx * 1.4) + idx * 1.1)) * 1.15
          : 0.22;
        bar.scale.y = THREE.MathUtils.lerp(bar.scale.y, activeScale, Math.min(1, dt * 14));
      });
      musicNoteOrbs.forEach((no) => {
        const mat = no.mesh.material as THREE.MeshBasicMaterial;
        if (musicPlayingRef.current) {
          const cycle = (t * 0.65 + no.phase) % 1;
          no.mesh.position.set(
            Math.sin(t * 2.2 + no.phase) * 0.18,
            0.26 + cycle * 0.95,
            Math.cos(t * 1.9 + no.phase) * 0.18,
          );
          no.mesh.rotation.y += dt * 3;
          mat.opacity = Math.sin(cycle * Math.PI) * 0.85;
        } else {
          mat.opacity = THREE.MathUtils.lerp(mat.opacity, 0, Math.min(1, dt * 8));
        }
      });

      // 1. Spin ceiling fan smoothly
      fanRotor.rotation.y += dt * 3.1;

      // 2. Subtle monitor glow pulse & boy typing motion
      monitorLight.intensity = 2.6 + Math.sin(t * 2.5) * 0.25 + (curDecor.includes("dual_screen") ? 0.65 : 0);
      leftArm.position.y = 0.58 + Math.sin(t * 10) * 0.015;
      rightArm.position.y = 0.58 + Math.cos(t * 10.5) * 0.015;
      boyHeadGroup.rotation.y = Math.sin(t * 0.7) * 0.1;
      boyHeadGroup.rotation.z = Math.sin(t * 1.4) * 0.03;

      // 3. Autonomous GateBuddy roaming physics
      const dx = buddyState.tx - buddyState.x;
      const dz = buddyState.tz - buddyState.z;
      const dist = Math.hypot(dx, dz);
      const isMoving = dist > 0.06;

      if (isMoving) {
        const speed = 1.25;
        buddyState.x += (dx / dist) * Math.min(dist, speed * dt);
        buddyState.z += (dz / dist) * Math.min(dist, speed * dt);
        const targetAngle = Math.atan2(dx, dz);
        let diff = targetAngle - buddyState.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        buddyState.angle += diff * Math.min(1, dt * 8);
      } else {
        buddyState.waitTimer -= dt;
        if (buddyState.waitTimer <= 0) {
          buddyState.wpIdx = (buddyState.wpIdx + 1 + Math.floor(Math.random() * 2)) % WALK_WAYPOINTS.length;
          const next = WALK_WAYPOINTS[buddyState.wpIdx];
          if (next) {
            buddyState.tx = next.x;
            buddyState.tz = next.z;
          }
          buddyState.waitTimer = 4.2 + Math.random() * 3.0;
        }
      }

      if (buddyState.hop > 0) {
        buddyState.hop = Math.max(0, buddyState.hop - dt * 2.2);
      }
      const hopY = Math.sin(buddyState.hop * Math.PI) * 0.45;
      const walkBob = isMoving ? Math.abs(Math.sin(t * 11)) * 0.09 : Math.sin(t * 2.6) * 0.04;

      buddyGroup.position.set(buddyState.x, 0, buddyState.z);
      buddyRig.position.y = walkBob + hopY;
      buddyRig.rotation.y = buddyState.angle;

      // Stepping feet animation
      bFootL.position.z = isMoving ? Math.sin(t * 11) * 0.09 : 0;
      bFootR.position.z = isMoving ? -Math.sin(t * 11) * 0.09 : 0;

      // Blinking & mood-reactive robot eyes
      const curMood = moodRef.current;
      if (curMood === "petted") {
        eyeMat.color.setHex(0xf472b6);
      } else if (curMood === "success") {
        eyeMat.color.setHex(0x4ade80);
      } else {
        eyeMat.color.setHex(0x38f8ff);
      }
      const blink = Math.sin(t * 1.1) > 0.96 ? 0.15 : 1;
      leftEye.scale.y = blink;
      rightEye.scale.y = blink;

      // Ripple ring animation
      if (buddyState.rippleLife > 0) {
        buddyState.rippleLife = Math.max(0, buddyState.rippleLife - dt * 1.6);
        const s = 1 + (1 - buddyState.rippleLife) * 2.2;
        rippleRing.scale.set(s, s, 1);
        rippleMat.opacity = buddyState.rippleLife * 0.75;
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener(GAME_ACTION_EVENT, onGameAction);
      window.removeEventListener(ROOM_MUSIC_STATE_EVENT, onMusicState);
      renderer.domElement.removeEventListener("wheel", onWheel);
      renderer.domElement.removeEventListener("pointerleave", onPointerLeave);
      if (speechTimeoutRef.current) window.clearTimeout(speechTimeoutRef.current);

      floorTex.dispose();
      rugTex.dispose();
      screenCodeTex.dispose();
      screenDashTex.dispose();
      exteriorScenery.dispose();
      glassSheenTex.dispose();
      currentRayTex.dispose();
      currentFloorPoolTex.dispose();
      renderer.dispose();
    };
  }, []);

  const weatherOptions: Array<{ id: WeatherMode; icon: typeof Sun; labelVi: string; labelEn: string }> = [
    { id: "sunset", icon: Sun, labelVi: "Hoàng hôn", labelEn: "Sunset" },
    { id: "rain", icon: CloudRain, labelVi: "Mưa rơi", labelEn: "Rain" },
    { id: "snow", icon: Snowflake, labelVi: "Tuyết rơi", labelEn: "Snow" },
    { id: "galaxy", icon: MoonStar, labelVi: "Ngân hà", labelEn: "Galaxy" },
  ];

  const adjustZoom = (delta: number) => {
    const next = Math.max(0.85, Math.min(2.2, Number((targetZoomRef.current + delta).toFixed(2))));
    targetZoomRef.current = next;
    setZoomPct(Math.round(next * 100));
  };

  const toggleFullscreen = () => {
    const el = stageWrapRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    } else if (el.requestFullscreen) {
      void el.requestFullscreen().then(() => setIsFullscreen(true)).catch(() => setIsFullscreen((v) => !v));
    } else {
      setIsFullscreen((v) => !v);
    }
  };

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  useEffect(() => {
    const onWeatherChange = (e: Event) => {
      const detail = (e as CustomEvent<RoomWeatherEventDetail>).detail;
      if (detail?.weather) {
        setWeather(detail.weather);
      }
    };
    window.addEventListener(ROOM_WEATHER_EVENT, onWeatherChange);
    return () => window.removeEventListener(ROOM_WEATHER_EVENT, onWeatherChange);
  }, []);

  const bgTheme = WEATHER_THEMES[weather];

  return (
    <div
      ref={stageWrapRef}
      className={cn(
        "relative w-full overflow-hidden border border-white/10 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.75)] select-none",
        isFullscreen ? "fixed inset-0 z-50 rounded-none" : "rounded-2xl",
      )}
      style={{
        background: `radial-gradient(circle at 52% 48%, rgba(236,72,153,0.16) 0%, ${bgTheme.bgHex} 58%, #040612 100%)`,
      }}
    >
      {/* Tall WebGL 3D Isometric Stage — fits entire room with zero top clipping */}
      <div
        ref={containerRef}
        className={cn(
          "w-full cursor-grab active:cursor-grabbing",
          isFullscreen ? "h-screen" : "h-[400px] sm:h-[460px] lg:h-[520px]",
        )}
        aria-label={isVi ? "Phòng 3D Chill Corner của bạn và GateBuddy" : "Your 3D Chill Corner room with GateBuddy"}
      />

      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-xs text-white/75">
          {isVi
            ? "Trình duyệt hiện chưa bật WebGL để hiển thị phòng 3D."
            : "WebGL is unavailable in this browser to render the 3D room."}
        </div>
      )}

      {/* Top-Left Minimal Floating Badge + Interactive Chill Corner Mini Music Dock */}
      <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2">
        <div className="pointer-events-none flex items-center gap-2 rounded-full border border-white/10 bg-[#0b1024]/75 px-3 py-1 text-[11px] font-medium text-white/85 backdrop-blur-md">
          <span
            className={cn(
              "inline-block size-2 rounded-full",
              isAwakened ? "animate-pulse bg-emerald-400" : "bg-amber-400/80",
            )}
          />
          <span className="inline-flex items-center gap-1.5">
            {!isAwakened ? <MoonStar className="size-3 text-amber-300" aria-hidden="true" /> : null}
            {isAwakened
              ? isVi
                ? "Phòng 3D · Kéo xoay · Ctrl+Cuộn để thu phóng"
                : "3D Room · Drag orbit · Ctrl+Scroll to zoom"
              : isVi
                ? "Chờ đánh thức · Xong 1 việc nhỏ để thắp sáng phòng!"
                : "Sleepy Mode · Finish 1 task to light up the room!"}
          </span>
        </div>
        {musicTrack ? (
          <div className="flex items-center gap-1 rounded-full border border-pink-400/40 bg-[#180d29]/88 py-1 pr-1.5 pl-2.5 text-[11px] font-semibold text-pink-100 shadow-lg backdrop-blur-md">
            <Music
              className={cn("size-3 text-pink-400", musicIsPlaying && "animate-pulse")}
              aria-hidden="true"
            />
            <span className="max-w-[140px] truncate sm:max-w-[190px]">{musicTrack.title}</span>
            <button
              type="button"
              onClick={playPrevMusic}
              title={isVi ? "Bài trước" : "Previous"}
              aria-label={isVi ? "Bài trước" : "Previous"}
              className="rounded-full p-1 text-white/75 hover:bg-white/10 hover:text-white"
            >
              <SkipBack className="size-3" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={toggleMusicPlayPause}
              title={musicIsPlaying ? (isVi ? "Tạm dừng" : "Pause") : isVi ? "Tiếp tục" : "Play"}
              aria-label={musicIsPlaying ? (isVi ? "Tạm dừng" : "Pause") : isVi ? "Tiếp tục" : "Play"}
              className="flex size-6 items-center justify-center rounded-full bg-pink-500 text-white hover:bg-pink-400 active:scale-90"
            >
              {musicIsPlaying ? (
                <Pause className="size-3 fill-current" aria-hidden="true" />
              ) : (
                <Play className="size-3 fill-current" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={playNextMusic}
              title={isVi ? "Bài tiếp" : "Next"}
              aria-label={isVi ? "Bài tiếp" : "Next"}
              className="rounded-full p-1 text-white/75 hover:bg-white/10 hover:text-white"
            >
              <SkipForward className="size-3" aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>

      {/* Bottom-Right Floating Zoom & Fullscreen Controls */}
      <div className="absolute right-3 bottom-3 flex items-center gap-1 rounded-full border border-white/15 bg-[#0b1024]/80 p-1 text-white/85 backdrop-blur-md">
        <button
          type="button"
          onClick={() => adjustZoom(-0.18)}
          title={isVi ? "Thu nhỏ" : "Zoom out"}
          aria-label={isVi ? "Thu nhỏ" : "Zoom out"}
          className="flex size-7 items-center justify-center rounded-full transition-colors hover:bg-white/10 active:scale-90"
        >
          <ZoomOut className="size-3.5" />
        </button>
        <button
          type="button"
          onClick={() => resetViewRef.current?.()}
          title={isVi ? "Đặt lại góc nhìn & thu phóng" : "Reset zoom & view"}
          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10.5px] font-semibold tabular-nums transition-colors hover:bg-white/10"
        >
          <RotateCcw className="size-2.5 opacity-75" />
          {zoomPct}%
        </button>
        <button
          type="button"
          onClick={() => adjustZoom(0.18)}
          title={isVi ? "Phóng to" : "Zoom in"}
          aria-label={isVi ? "Phóng to" : "Zoom in"}
          className="flex size-7 items-center justify-center rounded-full transition-colors hover:bg-white/10 active:scale-90"
        >
          <ZoomIn className="size-3.5" />
        </button>
        <span className="mx-0.5 h-4 w-px bg-white/15" />
        <button
          type="button"
          onClick={toggleFullscreen}
          title={isFullscreen ? (isVi ? "Thoát toàn màn hình" : "Exit fullscreen") : (isVi ? "Toàn màn hình" : "Fullscreen")}
          aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
          className="flex size-7 items-center justify-center rounded-full transition-colors hover:bg-white/10 active:scale-90"
        >
          {isFullscreen ? <Minimize2 className="size-3.5 text-pink-300" /> : <Maximize2 className="size-3.5" />}
        </button>
      </div>

      {/* Bottom-Left Quick 3D Action Preview Buttons (Gym / Celebrate) */}
      <div className="absolute bottom-3 left-3 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => actionTriggerRef.current?.("workout")}
          title={isVi ? "Xem nhân vật tập tạ 3D" : "Preview 3D gym workout"}
          className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#0b1024]/75 px-2.5 py-1 text-[10.5px] font-medium text-white/80 backdrop-blur-md transition-all hover:border-cyan-400/50 hover:text-white active:scale-95"
        >
          <Dumbbell className="size-3 text-cyan-300" />
          <span>{isVi ? "Tập tạ" : "Workout"}</span>
        </button>
        <button
          type="button"
          onClick={() => actionTriggerRef.current?.("celebrate")}
          title={isVi ? "Bắn pháo hoa 3D ăn mừng" : "Trigger 3D celebration"}
          className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#0b1024]/75 px-2.5 py-1 text-[10.5px] font-medium text-white/80 backdrop-blur-md transition-all hover:border-pink-400/50 hover:text-white active:scale-95"
        >
          <Sparkles className="size-3 text-pink-300" />
          <span>{isVi ? "Pháo hoa" : "Celebrate"}</span>
        </button>
      </div>

      {/* Interactive GateBuddy Speech Bubble */}
      {speech && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-cyan-300/35 bg-[#0b132b]/90 px-3.5 py-1.5 text-[11.5px] font-medium text-cyan-50 shadow-lg backdrop-blur-md">
          <Bot className="size-3.5 shrink-0 text-cyan-300" aria-hidden="true" />
          <span>{speech}</span>
        </div>
      )}

      {/* Right-side Floating Weather Switcher (Chill Corner Steam signature UI) */}
      <div className="absolute top-1/2 right-3 flex -translate-y-1/2 flex-col gap-1.5 rounded-full border border-white/10 bg-[#0b1024]/75 p-1.5 backdrop-blur-md">
        {weatherOptions.map((opt) => {
          const Icon = opt.icon;
          const active = weather === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setWeather(opt.id)}
              title={isVi ? opt.labelVi : opt.labelEn}
              aria-label={isVi ? opt.labelVi : opt.labelEn}
              className={cn(
                "flex size-8 items-center justify-center rounded-full transition-all active:scale-90",
                active
                  ? "bg-gradient-to-br from-pink-400 to-rose-500 text-white shadow-[0_0_16px_rgba(244,114,182,0.75)]"
                  : "text-white/65 hover:bg-white/10 hover:text-white",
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
