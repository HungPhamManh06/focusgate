"use client";

import { Minimize2, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/i18n/language-provider";
import { cn } from "@/lib/utils";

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
    const root = document.documentElement;
    const watch = new MutationObserver(()=>setZen(root.dataset.zenMode==="true"));
    watch.observe(root,{attributes:true,attributeFilter:["data-zen-mode"]});
    function onKeyDown(e: KeyboardEvent) {
      if (e.defaultPrevented || !e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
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
    return () => { watch.disconnect(); window.removeEventListener("keydown", onKeyDown); };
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

  const label = zen
    ? isVi
      ? "Đang ở chế độ gọn"
      : "Compact view on"
    : isVi
      ? "Chế độ gọn"
      : "Compact view";

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={zen}
      title={
        zen
          ? isVi
            ? "Tắt chế độ gọn để hiện đầy đủ tiện ích (Shift+Z)"
            : "Show all widgets (Shift+Z)"
          : isVi
            ? "Bật chế độ gọn — chỉ giữ Cổng & Việc ưu tiên (Shift+Z)"
            : "Compact view — show only today's gate & next move (Shift+Z)"
      }
      className={cn(
        "inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-[12px] font-medium leading-none transition-all active:scale-95 pointer-coarse:h-11",
        zen
          ? "bg-accent text-accent-ink shadow-xs"
          : "text-ink-soft hover:bg-surface-2 hover:text-ink",
      )}
    >
      {zen ? (
        <Sparkles className="size-3.5" aria-hidden="true" />
      ) : (
        <Minimize2 className="size-3.5" aria-hidden="true" />
      )}
      <span>{label}</span>
    </button>
  );
}
