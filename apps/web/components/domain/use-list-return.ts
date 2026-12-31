"use client";

import { useEffect } from "react";

/** Restore after filters have rendered, without overriding links to a specific item. */
export function useListReturn(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const key = "focusgate:list-scroll:" + location.pathname + location.search;
    let frame = 0;
    try {
      const stored = sessionStorage.getItem(key);
      if (stored && !location.hash) {
        frame = requestAnimationFrame(() => {
          window.scrollTo({ top: Number(stored), behavior: "instant" });
          sessionStorage.removeItem(key);
        });
      }
    } catch {
      // Browser storage may be disabled.
    }
    function remember(event: MouseEvent) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (!link || link.pathname === location.pathname || link.target === "_blank") return;
      try {
        sessionStorage.setItem(key, String(window.scrollY));
      } catch {
        // Let browser history handle restoration.
      }
    }
    document.addEventListener("click", remember, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("click", remember, true);
    };
  }, [ready]);
}
