"use client";

import { Check, Palette } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { cn } from "@/lib/utils";

type PresetId =
  | "crimson"
  | "espresso"
  | "obsidian"
  | "matcha"
  | "nordic"
  | "wellness"
  | "velvet"
  | "smarthome";

const THEME_PRESETS: ReadonlyArray<{
  id: PresetId;
  label: string;
  isDark: boolean;
  bg: string;
  accent: string;
}> = [
  { id: "crimson", label: "Giấy Ấm & Đỏ", isDark: false, bg: "#f4efee", accent: "#b91c1c" },
  { id: "espresso", label: "Xanh Lá Nhạt Đêm", isDark: true, bg: "#060a07", accent: "#86efac" },
  { id: "obsidian", label: "Đen Thuần OLED", isDark: true, bg: "#050507", accent: "#f43f5e" },
  { id: "matcha", label: "Trà Đạo Kyoto", isDark: false, bg: "#eef5ea", accent: "#2d6a4f" },
  { id: "nordic", label: "Bắc Âu Tối Giản", isDark: false, bg: "#f3f6fa", accent: "#2563eb" },
  { id: "wellness", label: "Kính Mờ Liquid", isDark: true, bg: "#133c8a", accent: "#facc15" },
  { id: "velvet", label: "Khiên Đêm Nhung", isDark: true, bg: "#14182a", accent: "#8b8dff" },
  { id: "smarthome", label: "Kính Khói VisionOS", isDark: true, bg: "#040507", accent: "#2dd4bf" },
];

function readCurrentPreset(): PresetId {
  if (typeof document === "undefined") return "espresso";
  const attr = document.documentElement.getAttribute("data-preset") as PresetId | null;
  if (attr && THEME_PRESETS.some((p) => p.id === attr)) return attr;
  return document.documentElement.classList.contains("dark") ? "espresso" : "crimson";
}

function applyPreset(preset: PresetId) {
  const spec = THEME_PRESETS.find((p) => p.id === preset);
  if (!spec) return;
  document.documentElement.classList.toggle("dark", spec.isDark);
  if (preset === "crimson" || preset === "espresso") {
    document.documentElement.removeAttribute("data-preset");
  } else {
    document.documentElement.setAttribute("data-preset", preset);
  }
  try {
    window.localStorage.setItem("focusgate-theme", spec.isDark ? "dark" : "light");
    window.localStorage.setItem("focusgate-preset", preset);
    window.localStorage.setItem("focusgate-auto-sunset", "0");
    window.dispatchEvent(new CustomEvent("focusgate:preset-change", { detail: { preset } }));
  } catch {
    // ignore storage errors in private mode
  }
}

export function ThemeToggle({
  className,
  language = "en",
}: {
  className?: string;
  language?: "en" | "vi";
}) {
  const isVi = language === "vi";
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<PresetId>("espresso");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    setActive(readCurrentPreset());
    const sync = () => setActive(readCurrentPreset());
    window.addEventListener("focusgate:preset-change", sync);
    return () => window.removeEventListener("focusgate:preset-change", sync);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const frame = window.requestAnimationFrame(() => {
      const activeIndex = Math.max(
        0,
        THEME_PRESETS.findIndex((preset) => preset.id === readCurrentPreset()),
      );
      itemRefs.current[activeIndex]?.focus();
    });
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const moveFocus = (nextIndex: number) => {
    const count = THEME_PRESETS.length;
    const index = ((nextIndex % count) + count) % count;
    itemRefs.current[index]?.focus();
  };

  const onMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const currentIndex = itemRefs.current.findIndex((item) => item === document.activeElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      moveFocus(currentIndex + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      moveFocus(currentIndex - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      moveFocus(0);
    } else if (event.key === "End") {
      event.preventDefault();
      moveFocus(THEME_PRESETS.length - 1);
    }
  };

  const activeSpec = THEME_PRESETS.find((p) => p.id === active) ?? THEME_PRESETS[1]!;

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={isVi ? "Đổi giao diện FocusGate" : "Switch FocusGate theme"}
        title={`${isVi ? "Giao diện" : "Theme"}: ${activeSpec.label}`}
        className={cn(
          "relative flex size-9 items-center justify-center rounded-full border border-line bg-surface text-ink-soft transition-all hover:border-accent/45 hover:text-ink active:scale-95",
          open && "border-accent/60 bg-accent-soft text-accent",
          className,
        )}
      >
        <Palette className="size-4" aria-hidden="true" />
        <span
          aria-hidden="true"
          className="absolute bottom-1 right-1 size-2 rounded-full ring-1 ring-surface"
          style={{ backgroundColor: activeSpec.accent }}
        />
      </button>

      {open ? (
        <div
          role="menu"
          aria-label={isVi ? "Chọn giao diện" : "Choose a theme"}
          onKeyDown={onMenuKeyDown}
          className="fg-animate-in absolute right-0 top-11 z-50 w-56 overflow-hidden rounded-2xl border border-line/90 bg-surface/96 p-1.5 shadow-2xl ring-1 ring-inset ring-white/10 backdrop-blur-2xl"
        >
          <p className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
            {isVi ? "Giao diện FocusGate (8)" : "FocusGate Themes (8)"}
          </p>
          <div className="space-y-0.5">
            {THEME_PRESETS.map((preset, index) => {
              const selected = active === preset.id;
              return (
                <button
                  key={preset.id}
                  ref={(element) => {
                    itemRefs.current[index] = element;
                  }}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  onClick={() => {
                    applyPreset(preset.id);
                    setActive(preset.id);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex min-h-10 w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-[12px] transition-colors",
                    selected
                      ? "bg-accent-soft font-semibold text-ink"
                      : "text-ink-soft hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="inline-flex size-4 shrink-0 items-center justify-center rounded-full border border-line/80 shadow-xs"
                      style={{ backgroundColor: preset.bg }}
                    >
                      <span
                        className="size-2 rounded-full"
                        style={{ backgroundColor: preset.accent }}
                      />
                    </span>
                    <span className="truncate">{preset.label}</span>
                  </span>
                  {selected ? <Check className="size-3.5 shrink-0 text-accent" /> : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
