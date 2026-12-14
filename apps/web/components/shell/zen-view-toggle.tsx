"use client";

import { useEffect, useState } from "react";
import { useLocale } from "@/components/i18n/language-provider";

const ZEN_STORAGE_KEY = "focusgate-zen-view";

export function ZenViewToggle() {
  const isVi = useLocale() === "vi";
  const [zen, setZen] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(ZEN_STORAGE_KEY) === "1";
      setZen(saved);
      document.documentElement.dataset.zenMode = saved ? "true" : "false";
    } catch {
      // Ignore storage access errors
    }
  }, []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.toLowerCase() !== "z") return;
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      setZen((prev) => {
        const next = !prev;
        document.documentElement.dataset.zenMode = next ? "true" : "false";
        try {
          window.localStorage.setItem(ZEN_STORAGE_KEY, next ? "1" : "0");
        } catch {
          // Ignore
        }
        return next;
      });
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function toggle() {
    setZen((prev) => {
      const next = !prev;
      document.documentElement.dataset.zenMode = next ? "true" : "false";
      try {
        window.localStorage.setItem(ZEN_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignore
      }
      return next;
    });
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={zen}
      title={
        zen
          ? isVi
            ? "Tắt chế độ Zen để hiện đầy đủ tiện ích (Shift+Z)"
            : "Exit Zen view to show all widgets (Shift+Z)"
          : isVi
            ? "Bật chế độ Zen tối giản — chỉ giữ Cổng & Việc ưu tiên (Shift+Z)"
            : "Enable Zen view — show only Gate & Next Move (Shift+Z)"
      }
      className={`inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-[12px] font-medium leading-none transition-all active:scale-95 ${
        zen
          ? "bg-accent text-accent-ink shadow-xs"
          : "text-ink-soft hover:bg-surface-2 hover:text-ink"
      }`}
    >
      <span>{zen ? "✦" : "○"}</span>
      <span>{isVi ? (zen ? "Zen BẬT" : "Zen") : zen ? "Zen ON" : "Zen"}</span>
    </button>
  );
}
