"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

export function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);
  const trickleRef = useRef<number | null>(null);
  const hideRef = useRef<number | null>(null);
  const failsafeRef = useRef<number | null>(null);
  const activeRef = useRef(false);

  const clearTimers = () => {
    if (trickleRef.current !== null) {
      window.clearInterval(trickleRef.current);
      trickleRef.current = null;
    }
    if (hideRef.current !== null) {
      window.clearTimeout(hideRef.current);
      hideRef.current = null;
    }
    if (failsafeRef.current !== null) {
      window.clearTimeout(failsafeRef.current);
      failsafeRef.current = null;
    }
  };

  // Finish the bar cleanly whenever the route changes
  useEffect(() => {
    if (!activeRef.current) return;
    activeRef.current = false;
    clearTimers();
    setProgress(100);
    hideRef.current = window.setTimeout(() => {
      setVisible(false);
      setProgress(0);
    }, 220);
  }, [pathname, searchParams]);

  useEffect(() => {
    const start = () => {
      clearTimers();
      activeRef.current = true;
      setVisible(true);
      setProgress(18);
      trickleRef.current = window.setInterval(() => {
        setProgress((prev) => {
          if (prev >= 84) return prev;
          const step = Math.max(1.5, (86 - prev) * 0.18);
          return Math.min(84, prev + step);
        });
      }, 160);
      failsafeRef.current = window.setTimeout(() => {
        activeRef.current = false;
        clearTimers();
        setVisible(false);
        setProgress(0);
      }, 8000);
    };

    const onClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!target) return;
      const anchor = target as HTMLAnchorElement;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) {
        return;
      }

      try {
        const dest = new URL(anchor.href, window.location.origin);
        if (dest.origin !== window.location.origin) return;
        const current = window.location.pathname + window.location.search;
        const next = dest.pathname + dest.search;
        if (next === current) return;
        start();
      } catch {
        // ignore malformed href
      }
    };

    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      clearTimers();
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-[75] h-[2.5px] bg-transparent"
    >
      <div
        className="h-full bg-gradient-to-r from-accent via-accent-strong to-accent shadow-[0_0_10px_var(--accent)] transition-[width,opacity] duration-200 ease-out"
        style={{
          width: `${progress}%`,
          opacity: progress >= 100 ? 0 : 1,
        }}
      />
    </div>
  );
}
