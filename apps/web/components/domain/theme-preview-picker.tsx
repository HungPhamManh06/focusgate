"use client";

import { Check, LayoutGrid, Palette, Sparkles, Sunrise, Type, Volume2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/i18n/language-provider";
import { IslandStudio } from "@/components/shell/island-studio";
import { GlassSettings } from "@/components/shell/glass-settings";
import { WorkspaceBackgroundSettings } from "@/components/shell/workspace-background";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  isGateSfxEnabled,
  playFocusStartSfx,
  playTaskTickSfx,
  setGateSfxEnabled,
} from "@/lib/domain/gate-sfx";
import { cn } from "@/lib/utils";

import { applyThemePreset, readCurrentThemePreset, type ThemePresetId as VisualPreset } from "@/lib/theme-presets";

const PRESETS: Array<{
  id: VisualPreset;
  isDark: boolean;
  nameEn: string;
  nameVi: string;
  descEn: string;
  descVi: string;
  bg: string;
  card: string;
  ink: string;
  accent: string;
  border: string;
}> = [
  {
    id: "mono", isDark: false,
    nameVi: "Kính đen trắng", nameEn: "Monochrome Glass",
    descVi: "Sáng và tối theo hệ thống", descEn: "Follows device appearance",
    bg: "#eeeeef", card: "#fff", ink: "#19191c", accent: "#19191c", border: "#cdced0",
  },
  {
    id: "crimson",
    isDark: false,
    nameEn: "Crimson Editorial",
    nameVi: "Giấy Ấm & Đỏ Thẫm",
    descEn: "Warm paper & classic seal crimson",
    descVi: "Nền giấy ấm cổ điển & ấn đỏ thẫm",
    bg: "#f7f3f3",
    card: "#ffffff",
    ink: "#181213",
    accent: "#b91c1c",
    border: "#e8dede",
  },
  {
    id: "espresso",
    isDark: true,
    nameEn: "Soft Moss Night",
    nameVi: "Xanh Lá Nhạt Đêm",
    descEn: "Moss terrarium depth & soft leaf green glow",
    descVi: "Rêu rừng đêm dịu mắt & ánh xanh lá nhạt",
    bg: "#09120c",
    card: "#111f16",
    ink: "#f1faf3",
    accent: "#86efac",
    border: "rgba(134,239,172,0.22)",
  },
  {
    id: "obsidian",
    isDark: true,
    nameEn: "Obsidian OLED",
    nameVi: "Đen Thuần OLED",
    descEn: "True obsidian black & crisp ruby",
    descVi: "Nền đen thuần OLED & ruby sắc nét",
    bg: "#07070a",
    card: "#111116",
    ink: "#f4f4f6",
    accent: "#f43f5e",
    border: "rgba(255,255,255,0.10)",
  },
  {
    id: "matcha",
    isDark: false,
    nameEn: "Kyoto Matcha",
    nameVi: "Trà Đạo Kyoto",
    descEn: "Washi ivory & serene jade green",
    descVi: "Giấy Washi & xanh lục trà đạo tĩnh tại",
    bg: "#f3f5f0",
    card: "#fcfdf9",
    ink: "#162119",
    accent: "#2d6a4f",
    border: "#d8e2d2",
  },
  {
    id: "nordic",
    isDark: false,
    nameEn: "Nordic Slate",
    nameVi: "Bắc Âu Tối Giản",
    descEn: "Crisp snow & Linear ice blue",
    descVi: "Xám tuyết sắc nét & xanh băng tối giản",
    bg: "#f3f6fa",
    card: "#ffffff",
    ink: "#0f172a",
    accent: "#2563eb",
    border: "#dce5f0",
  },
  {
    id: "wellness",
    isDark: true,
    nameEn: "Wellness Liquid Glass",
    nameVi: "Kính Mờ Liquid Glass",
    descEn: "Cobalt waves, frosted glass & sunlit gold",
    descVi: "Sóng xanh Cobalt, kính mờ & vàng nắng",
    bg: "#133c8a",
    card: "#1b3b7c",
    ink: "#ffffff",
    accent: "#facc15",
    border: "rgba(255,255,255,0.24)",
  },
  {
    id: "velvet",
    isDark: true,
    nameEn: "Velvet Shield",
    nameVi: "Khiên Đêm Nhung",
    descEn: "Midnight navy bento & shield indigo glow",
    descVi: "Xanh đêm sâu, viền khiên tím & điểm nhấn sắc nét",
    bg: "#07071a",
    card: "#0f1026",
    ink: "#ffffff",
    accent: "#7b7cff",
    border: "#24274f",
  },
  {
    id: "smarthome",
    isDark: true,
    nameEn: "Smart Home VisionOS",
    nameVi: "Kính Khói VisionOS",
    descEn: "Warm smoked glass & aqua-mint accent",
    descVi: "Kính khói ấm kiến trúc & sắc xanh ngọc-chanh",
    bg: "#1f1d1b",
    card: "#2c2926",
    ink: "#fafaf9",
    accent: "#2dd4bf",
    border: "rgba(255,255,255,0.14)",
  },
];

export function ThemePreviewPicker() {
  const isVi = useLocale() === "vi";
  const [preset, setPreset] = useState<VisualPreset>("mono");
  const [density, setDensity] = useState<"comfortable" | "compact">("comfortable");
  const [fontStyle, setFontStyle] = useState<"serif" | "sans">("serif");
  const [accent, setAccent] = useState<string>("default");
  const [radius, setRadius] = useState<"soft" | "sharp">("soft");
  const [texture, setTexture] = useState<"plain" | "dots" | "paper">("plain");
  const [autoSunset, setAutoSunset] = useState(false);
  const [highContrast, setHighContrast] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [textSize, setTextSize] = useState<"sm" | "md" | "lg">("md");
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const [customGreeting, setCustomGreeting] = useState("");
  const [dailyGoalMin, setDailyGoalMin] = useState(120);

  useEffect(() => {
    setPreset(readCurrentThemePreset());
    if (window.localStorage.getItem("focusgate-density") === "compact") {
      setDensity("compact");
    }
    if (window.localStorage.getItem("focusgate-font") === "sans") {
      setFontStyle("sans");
    }
    const savedAccent = window.localStorage.getItem("focusgate-accent");
    if (savedAccent) setAccent(savedAccent);
    if (window.localStorage.getItem("focusgate-radius") === "sharp") {
      setRadius("sharp");
    }
    const savedTex = window.localStorage.getItem("focusgate-texture");
    if (savedTex === "dots" || savedTex === "paper") setTexture(savedTex);
    if (window.localStorage.getItem("focusgate-auto-sunset") === "1") setAutoSunset(true);
    if (window.localStorage.getItem("focusgate-contrast") === "high") setHighContrast(true);
    if (window.localStorage.getItem("focusgate-motion") === "reduced") setReducedMotion(true);
    const savedSize = window.localStorage.getItem("focusgate-text-size");
    if (savedSize === "sm" || savedSize === "lg") setTextSize(savedSize);
    setSfxEnabled(isGateSfxEnabled());
    setCustomGreeting(window.localStorage.getItem("focusgate-custom-greeting") ?? "");
    const savedGoal = Number(window.localStorage.getItem("focusgate-daily-goal-min"));
    if (Number.isFinite(savedGoal) && savedGoal >= 30 && savedGoal <= 480) setDailyGoalMin(savedGoal);
  }, []);

  const toggleReducedMotion = () => {
    setReducedMotion((prev) => {
      const next = !prev;
      if (next) document.documentElement.setAttribute("data-motion", "reduced");
      else document.documentElement.removeAttribute("data-motion");
      try {
        window.localStorage.setItem("focusgate-motion", next ? "reduced" : "normal");
      } catch {
        // ignore
      }
      return next;
    });
  };

  const applyTextSize = (size: "sm" | "md" | "lg") => {
    setTextSize(size);
    if (size === "md") document.documentElement.removeAttribute("data-text-size");
    else document.documentElement.setAttribute("data-text-size", size);
    try {
      window.localStorage.setItem("focusgate-text-size", size);
    } catch {
      // ignore
    }
  };

  const toggleHighContrast = () => {
    setHighContrast((prev) => {
      const next = !prev;
      if (next) document.documentElement.setAttribute("data-contrast", "high");
      else document.documentElement.removeAttribute("data-contrast");
      try {
        window.localStorage.setItem("focusgate-contrast", next ? "high" : "normal");
      } catch {
        // ignore
      }
      return next;
    });
  };

  const applyTexture = (next: "plain" | "dots" | "paper") => {
    setTexture(next);
    if (next === "plain") document.documentElement.removeAttribute("data-texture");
    else document.documentElement.setAttribute("data-texture", next);
    try {
      window.localStorage.setItem("focusgate-texture", next);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    const sync = () => {
      setPreset(readCurrentThemePreset());
      setAutoSunset(false);
    };
    window.addEventListener("focusgate:preset-change", sync);
    return () => window.removeEventListener("focusgate:preset-change", sync);
  }, []);

  useEffect(() => {
    const sync = () => {
      setAccent(document.documentElement.dataset.accent || "default");
      setRadius("soft");
    };
    window.addEventListener("focusgate:glass-restored",sync);
    return () => window.removeEventListener("focusgate:glass-restored",sync);
  },[]);

  const toggleAutoSunset = () => {
    setAutoSunset((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("focusgate-auto-sunset", next ? "1" : "0");
      } catch {
        // ignore
      }
      if (next) {
        const hr = new Date().getHours();
        const isNight = hr >= 19 || hr < 6;
        document.documentElement.classList.toggle("dark", isNight);
        document.documentElement.removeAttribute("data-preset");
      }
      return next;
    });
  };

  const applyAccent = (next: string) => {
    setAccent(next);
    if (next === "default") document.documentElement.removeAttribute("data-accent");
    else document.documentElement.setAttribute("data-accent", next);
    try {
      window.localStorage.setItem("focusgate-accent", next);
    } catch {
      // ignore
    }
  };

  const applyRadius = (next: "soft" | "sharp") => {
    setRadius(next);
    if (next === "sharp") document.documentElement.setAttribute("data-radius", "sharp");
    else document.documentElement.removeAttribute("data-radius");
    try {
      window.localStorage.setItem("focusgate-radius", next);
    } catch {
      // ignore
    }
  };

  const applyDensity = (next: "comfortable" | "compact") => {
    setDensity(next);
    if (next === "compact") {
      document.documentElement.setAttribute("data-density", "compact");
    } else {
      document.documentElement.removeAttribute("data-density");
    }
    try {
      window.localStorage.setItem("focusgate-density", next);
    } catch {
      // ignore
    }
  };

  const applyFont = (next: "serif" | "sans") => {
    setFontStyle(next);
    if (next === "sans") {
      document.documentElement.setAttribute("data-font", "sans");
    } else {
      document.documentElement.removeAttribute("data-font");
    }
    try {
      window.localStorage.setItem("focusgate-font", next);
    } catch {
      // ignore
    }
  };



  return (
    <Card className="mt-6">
      <CardHeader className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle className="flex items-center gap-2">
          <Palette className="size-4 text-accent" />
          {isVi ? `FocusGate Themes Studio (${PRESETS.length} bộ chủ đề)` : `FocusGate Themes Studio (${PRESETS.length} Presets)`}
        </CardTitle>
        {/* FocusGate 11.0: Live Mini-Preview Pill */}
        <div className="flex items-center gap-3 rounded-xl border border-line bg-surface-2/70 px-3 py-1.5 text-[11px]">
          <span className="font-display text-[13px] font-semibold text-ink">25:00</span>
          <div className="h-1.5 w-14 overflow-hidden rounded-full bg-surface">
            <div className="h-full w-2/3 rounded-full bg-accent" />
          </div>
          <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-ink">
            {isVi ? "Xem trước" : "Preview"}
          </span>
        </div>
      </CardHeader>
      <CardContent className="grid gap-3.5 pt-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {PRESETS.map((item) => {
          const active = preset === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-theme-id={item.id}
              aria-pressed={active}
              onClick={() => applyThemePreset(item.id)}
              className={cn(
                "group relative overflow-hidden rounded-2xl border p-3.5 text-left transition-all active:scale-[0.98]",
                active ? "border-accent ring-2 ring-accent/35" : "border-line hover:border-ink/30",
              )}
              style={{ background: item.id === "mono" ? "linear-gradient(118deg,#fafafa 77%,#c2c3c6 77%)" : item.bg, color: item.ink }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[12.5px] font-bold">
                  {isVi ? item.nameVi : item.nameEn}
                </span>
                {active && (
                  <span
                    className="flex size-5 shrink-0 items-center justify-center rounded-full text-white"
                    style={{ background: item.accent, color: item.isDark && item.id !== "obsidian" ? "#09090b" : "#fff" }}
                  >
                    <Check className="size-3" />
                  </span>
                )}
              </div>
              <p className="mt-0.5 truncate text-[11px] opacity-75">
                {isVi ? item.descVi : item.descEn}
              </p>
              <div
                className="mt-3 flex gap-2 rounded-xl border p-2"
                style={{ background: item.card, borderColor: item.border }}
              >
                <div
                  className="h-9 w-8 rounded-lg"
                  style={{ background: item.id === "mono" ? "linear-gradient(135deg,#fff 48%,#101114 49%)" : item.accent, opacity: 0.9 }}
                />
                <div className="flex-1 space-y-1.5 pt-0.5">
                  <div className="h-2 w-3/4 rounded" style={{ background: item.ink, opacity: 0.8 }} />
                  <div className="h-1.5 w-1/2 rounded" style={{ background: item.ink, opacity: 0.35 }} />
                  <div className="h-1.5 w-2/5 rounded" style={{ background: item.accent, opacity: 0.75 }} />
                </div>
              </div>
            </button>
          );
        })}

        <WorkspaceBackgroundSettings />
        <IslandStudio />
        <GlassSettings vi={isVi} />
        <div className="col-span-full mt-2 grid gap-3 border-t border-line pt-4 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2/60 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-[12px] font-medium text-ink">
              <LayoutGrid className="size-3.5 text-accent" />
              <span>{isVi ? "Mật độ hiển thị" : "Display density"}</span>
            </div>
            <div className="inline-flex rounded-full border border-line bg-surface p-0.5 text-[11px]">
              {(
                [
                  { id: "comfortable", label: isVi ? "Thoáng" : "Comfortable" },
                  { id: "compact", label: isVi ? "Gọn" : "Compact" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => applyDensity(opt.id)}
                  className={cn(
                    "rounded-full px-2.5 py-0.5 font-medium transition-colors",
                    density === opt.id ? "bg-ink text-canvas" : "text-muted hover:text-ink",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2/60 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-[12px] font-medium text-ink">
              <Type className="size-3.5 text-accent" />
              <span>{isVi ? "Phong cách tiêu đề" : "Heading typography"}</span>
            </div>
            <div className="inline-flex rounded-full border border-line bg-surface p-0.5 text-[11px]">
              {(
                [
                  { id: "serif", label: "Editorial Serif" },
                  { id: "sans", label: "Modern Sans" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => applyFont(opt.id)}
                  className={cn(
                    "rounded-full px-2.5 py-0.5 font-medium transition-colors",
                    fontStyle === opt.id ? "bg-ink text-canvas" : "text-muted hover:text-ink",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2/60 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-[12px] font-medium text-ink">
              <Palette className="size-3.5 text-accent" />
              <span>{isVi ? "Màu nhấn (Accent)" : "Custom accent"}</span>
            </div>
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: "default", color: "#78716c", label: isVi ? "Mặc định" : "Default" },
                  { id: "ruby", color: "#b91c1c", label: "Ruby" },
                  { id: "emerald", color: "#0d7a58", label: "Emerald" },
                  { id: "sapphire", color: "#2563eb", label: "Sapphire" },
                  { id: "amethyst", color: "#7c3aed", label: "Amethyst" },
                  { id: "amber", color: "#d97706", label: "Amber" },
                ] as const
              ).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => applyAccent(c.id)}
                  title={c.label}
                  aria-label={c.label}
                  className={cn(
                    "size-5 rounded-full border border-white/40 transition-transform hover:scale-115",
                    accent === c.id && "ring-2 ring-ink ring-offset-1 ring-offset-surface",
                  )}
                  style={{ backgroundColor: c.color }}
                />
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2/60 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-[12px] font-medium text-ink">
              <LayoutGrid className="size-3.5 text-accent" />
              <span>{isVi ? "Kiểu bo góc" : "Corner style"}</span>
            </div>
            <div className="inline-flex rounded-full border border-line bg-surface p-0.5 text-[11px]">
              {(
                [
                  { id: "soft", label: isVi ? "Mềm mại" : "Soft" },
                  { id: "sharp", label: isVi ? "Sắc nét" : "Sharp" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => applyRadius(opt.id)}
                  className={cn(
                    "rounded-full px-2.5 py-0.5 font-medium transition-colors",
                    radius === opt.id ? "bg-ink text-canvas" : "text-muted hover:text-ink",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2/60 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-[12px] font-medium text-ink">
              <Sparkles className="size-3.5 text-accent" />
              <span>{isVi ? "Họa tiết nền" : "Canvas texture"}</span>
            </div>
            <div className="inline-flex rounded-full border border-line bg-surface p-0.5 text-[11px]">
              {(
                [
                  { id: "plain", label: isVi ? "Trơn" : "Plain" },
                  { id: "dots", label: "Dot-Grid" },
                  { id: "paper", label: isVi ? "Sổ kẻ" : "Lined" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => applyTexture(opt.id)}
                  className={cn(
                    "rounded-full px-2.5 py-0.5 font-medium transition-colors",
                    texture === opt.id ? "bg-ink text-canvas" : "text-muted hover:text-ink",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2/60 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-[12px] font-medium text-ink">
              <Sunrise className="size-3.5 text-accent" />
              <span>{isVi ? "Tự đổi Đêm (19:00 → 06:00)" : "Auto Sunset Dark (19:00–06:00)"}</span>
            </div>
            <button
              type="button"
              disabled={preset === "mono"}
              onClick={toggleAutoSunset}
              className={cn(
                "rounded-full border px-3 py-0.5 text-[11px] font-semibold transition-colors",
                autoSunset
                  ? "border-accent bg-accent text-accent-ink"
                  : "border-line bg-surface text-muted hover:text-ink",
              )}
            >
              {preset === "mono" ? (isVi ? "Theo hệ thống" : "System") : autoSunset ? (isVi ? "Đang bật" : "On") : isVi ? "Đang tắt" : "Off"}
            </button>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2/60 px-3.5 py-2.5 sm:col-span-2">
            <div className="flex items-center gap-2 text-[12px] font-medium text-ink">
              <Type className="size-3.5 text-accent" />
              <span>{isVi ? "Chế độ Tương phản cao (Dễ đọc)" : "High-Contrast Reading Mode"}</span>
            </div>
            <button
              type="button"
              onClick={toggleHighContrast}
              className={cn(
                "rounded-full border px-3 py-0.5 text-[11px] font-semibold transition-colors",
                highContrast
                  ? "border-accent bg-accent text-accent-ink"
                  : "border-line bg-surface text-muted hover:text-ink",
              )}
            >
              {highContrast ? (isVi ? "Đang bật" : "On") : isVi ? "Đang tắt" : "Off"}
            </button>
          </div>

          {/* FocusGate 7.0: Reduced Motion & Text Scale */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2/60 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-[12px] font-medium text-ink">
              <Sparkles className="size-3.5 text-accent" />
              <span>{isVi ? "Giảm chuyển động (Reduce Motion)" : "Reduce Motion"}</span>
            </div>
            <button
              type="button"
              onClick={toggleReducedMotion}
              className={cn(
                "rounded-full border px-3 py-0.5 text-[11px] font-semibold transition-colors",
                reducedMotion
                  ? "border-accent bg-accent text-accent-ink"
                  : "border-line bg-surface text-muted hover:text-ink",
              )}
            >
              {reducedMotion ? (isVi ? "Đang bật" : "On") : isVi ? "Đang tắt" : "Off"}
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2/60 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-[12px] font-medium text-ink">
              <Type className="size-3.5 text-accent" />
              <span>{isVi ? "Cỡ chữ toàn trang" : "Interface text size"}</span>
            </div>
            <div className="inline-flex rounded-full border border-line bg-surface p-0.5 text-[11px]">
              {(
                [
                  { id: "sm", label: isVi ? "Nhỏ" : "Sm" },
                  { id: "md", label: isVi ? "Chuẩn" : "Std" },
                  { id: "lg", label: isVi ? "Lớn" : "Lg" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => applyTextSize(opt.id)}
                  className={cn(
                    "rounded-full px-2.5 py-0.5 font-medium transition-colors",
                    textSize === opt.id ? "bg-ink text-canvas" : "text-muted hover:text-ink",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* FocusGate 7.0: Tactile Micro-Sound Pack */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-2/60 px-3.5 py-2.5 sm:col-span-2">
            <div className="flex items-center gap-2 text-[12px] font-medium text-ink">
              <Volume2 className="size-3.5 text-accent" />
              <span>{isVi ? "Âm thanh phản hồi xúc giác (Micro-SFX)" : "Tactile Micro-Sound Pack"}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => playTaskTickSfx()}
                className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] font-medium text-muted hover:text-ink"
              >
                {isVi ? "Thử tiếng Tick" : "Test Tick"}
              </button>
              <button
                type="button"
                onClick={() => playFocusStartSfx()}
                className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] font-medium text-muted hover:text-ink"
              >
                {isVi ? "Thử Focus" : "Test Focus"}
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !sfxEnabled;
                  setSfxEnabled(next);
                  setGateSfxEnabled(next);
                  if (next) playTaskTickSfx();
                }}
                className={cn(
                  "rounded-full border px-3 py-0.5 text-[11px] font-semibold transition-colors",
                  sfxEnabled
                    ? "border-accent bg-accent text-accent-ink"
                    : "border-line bg-surface text-muted hover:text-ink",
                )}
              >
                {sfxEnabled ? (isVi ? "Đang bật" : "On") : isVi ? "Đang tắt" : "Off"}
              </button>
            </div>
          </div>

          {/* FocusGate 7.0: Personal Ritual & Greeting Studio */}
          <div className="grid gap-3 rounded-xl border border-line bg-surface-2/60 p-3.5 sm:col-span-2 sm:grid-cols-2">
            <div>
              <label
                htmlFor="fg-custom-greeting"
                className="block text-[11.5px] font-semibold text-ink"
              >
                {isVi ? "Biệt danh lời chào cá nhân" : "Personal greeting nickname"}
              </label>
              <input
                id="fg-custom-greeting"
                type="text"
                value={customGreeting}
                onChange={(e) => {
                  const v = e.target.value;
                  setCustomGreeting(v);
                  try {
                    window.localStorage.setItem("focusgate-custom-greeting", v);
                  } catch {
                    // ignore
                  }
                }}
                placeholder={isVi ? "Để trống để dùng tên tài khoản…" : "Leave blank for account name…"}
                className="mt-1.5 w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[12px] text-ink outline-none focus:border-accent"
              />
            </div>
            <div>
              <div className="flex items-center justify-between text-[11.5px] font-semibold text-ink">
                <label htmlFor="fg-daily-goal">
                  {isVi ? "Mục tiêu tập trung hiển thị" : "Visual daily focus target"}
                </label>
                <span className="font-mono text-accent tabular-nums">{dailyGoalMin}m</span>
              </div>
              <input
                id="fg-daily-goal"
                type="range"
                min={30}
                max={360}
                step={15}
                value={dailyGoalMin}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setDailyGoalMin(val);
                  try {
                    window.localStorage.setItem("focusgate-daily-goal-min", String(val));
                  } catch {
                    // ignore
                  }
                }}
                className="mt-2.5 w-full accent-[var(--accent)]"
              />
            </div>
          </div>
          {/* FocusGate 16.0: Keyboard Shortcuts Quick Reference */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/60 px-3.5 py-2.5 text-[11.5px] sm:col-span-2">
            <span className="font-medium text-ink">
              {isVi ? "Phím tắt điều hướng nhanh" : "Quick keyboard shortcuts"}
            </span>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
              <span className="inline-flex items-center gap-1">
                <kbd className="rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink">Ctrl K</kbd>
                {isVi ? "Lệnh nhanh" : "Command"}
              </span>
              <span className="inline-flex items-center gap-1">
                <kbd className="rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink">[</kbd>
                {isVi ? "Thu gọn thanh bên" : "Toggle sidebar"}
              </span>
              <span className="inline-flex items-center gap-1">
                <kbd className="rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink">Esc</kbd>
                {isVi ? "Thoát Studio" : "Exit Studio"}
              </span>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
