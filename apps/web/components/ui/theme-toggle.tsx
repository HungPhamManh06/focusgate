"use client";

import { Check, Palette } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import {
  THEME_PRESETS,
  applyThemePreset,
  readCurrentThemePreset,
  type ThemePresetId,
} from "@/lib/theme-presets";
import { cn } from "@/lib/utils";

export function ThemeToggle({
  className,
  language = "en",
}: {
  className?: string;
  language?: "en" | "vi";
}) {
  const isVi = language === "vi";
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<ThemePresetId>("espresso");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    setActive(readCurrentThemePreset());
    const sync = () => setActive(readCurrentThemePreset());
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
        THEME_PRESETS.findIndex((preset) => preset.id === readCurrentThemePreset()),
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
  const primaryPresets = THEME_PRESETS.filter((preset) => preset.primary);
  const experimentalPresets = THEME_PRESETS.filter((preset) => !preset.primary);

  const renderPreset = (preset: (typeof THEME_PRESETS)[number]) => {
    const index = THEME_PRESETS.findIndex((p) => p.id === preset.id);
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
          applyThemePreset(preset.id);
          setActive(preset.id);
          setOpen(false);
          triggerRef.current?.focus();
        }}
        className={cn(
          "flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-[13px] transition-colors",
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
            <span className="size-2 rounded-full" style={{ backgroundColor: preset.accent }} />
          </span>
          <span className="truncate">{isVi ? preset.label : preset.labelEn}</span>
        </span>
        {selected ? <Check className="size-4 shrink-0 text-accent" aria-hidden="true" /> : null}
      </button>
    );
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={isVi ? "Đổi giao diện FocusGate" : "Switch FocusGate theme"}
        title={`${isVi ? "Giao diện" : "Theme"}: ${isVi ? activeSpec.label : activeSpec.labelEn}`}
        className={cn(
          "relative flex size-10 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink-soft transition-all hover:border-accent/45 hover:text-ink active:scale-95 pointer-coarse:size-11",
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
          className="fg-theme-menu fg-animate-in absolute right-0 top-12 z-50 max-h-[70dvh] w-64 overflow-y-auto rounded-2xl border border-line/90 bg-surface/96 p-1.5 shadow-2xl ring-1 ring-inset ring-white/10 backdrop-blur-2xl"
        >
          <p className="px-2.5 pb-1 pt-1.5 text-[12px] font-semibold text-muted">
            {isVi ? "Giao diện chính" : "Core themes"}
          </p>
          <div className="space-y-0.5">{primaryPresets.map(renderPreset)}</div>
          <p className="mt-1.5 border-t border-line px-2.5 pb-1 pt-2.5 text-[12px] font-semibold text-muted">
            {isVi ? "Thử nghiệm" : "Experimental"}
          </p>
          <div className="space-y-0.5">{experimentalPresets.map(renderPreset)}</div>
        </div>
      ) : null}
    </div>
  );
}
