"use client";

import { useEffect, useRef, useState } from "react";

const MATCHA_BACKDROP_VIDEO_URL =
  "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260801_001207_ec20d138-aa45-4b2b-ab8c-bdc71607f240.mp4";

function isMatchaPresetActive(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.getAttribute("data-preset") === "matcha";
}

/**
 * Full-viewport ambient MP4 video backdrop rendered exclusively when the
 * "Trà Đạo Kyoto" (`matcha`) preset is active. Pure video at 100% opacity,
 * with no logo, overlay, or tint.
 */
export function MatchaVideoBackdrop() {
  const [active, setActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const sync = () => setActive(isMatchaPresetActive());
    sync();

    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-preset", "class"],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!active) return;
    const video = videoRef.current;
    if (!video) return;

    const reducedMotion =
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.getAttribute("data-motion") === "reduced";

    if (reducedMotion) {
      video.pause();
    } else {
      void video.play().catch(() => undefined);
    }
  }, [active]);

  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-black"
    >
      <video
        ref={videoRef}
        src={MATCHA_BACKDROP_VIDEO_URL}
        autoPlay
        loop
        muted
        playsInline
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-100"
      />
    </div>
  );
}
