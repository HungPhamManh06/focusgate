"use client";

import { useEffect, useRef, useState } from "react";

const BG_IMAGE_1 =
  "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20260713_140344_79e1296a-86d7-43fd-9b5f-63ffe560f291.png&w=1280&q=85";
const FRONT_VIDEO =
  "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260713_162101_0d7498c5-29bb-47bf-a99f-2773c0a880a9.mp4";

function isSoftMossDarkActive(): boolean {
  if (typeof document === "undefined") return false;
  const root = document.documentElement;
  return root.classList.contains("dark") && !root.hasAttribute("data-preset");
}

/**
 * Full-viewport 5-layer Moss Terrarium backdrop with cursor-following spotlight
 * video reveal, rendered exclusively when the Soft Leaf Green Night theme
 * (`.dark` without a separate `data-preset`) is active.
 */
export function MossTerrariumBackdrop() {
  const [still,setStill]=useState(false);
  const [active, setActive] = useState(false);

  const gridRef = useRef<HTMLDivElement | null>(null);
  const spotlightRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const motion=window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      setActive(isSoftMossDarkActive());
      setStill(motion.matches || document.documentElement.matches('[data-motion=reduced],[data-glass-motion="0"]'));
    };
    motion.addEventListener("change",sync);
    sync();

    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-preset", "class","data-motion","data-glass-motion"],
    });
    return () => { observer.disconnect(); motion.removeEventListener("change",sync); };
  }, []);

  useEffect(() => {
    if (!active) return;

    const reducedMotion = still;

    const video = videoRef.current;
    if (video) {
      if (reducedMotion) {
        video.pause();
      } else {
        void video.play().catch(() => undefined);
      }
    }

    if (reducedMotion) {
      if (spotlightRef.current) {
        spotlightRef.current.style.maskImage = "none";
        spotlightRef.current.style.webkitMaskImage = "none";
        spotlightRef.current.style.opacity = "0";
      }
      return;
    }

    let targetX = window.innerWidth * 0.5;
    let targetY = window.innerHeight * 0.72;
    let smoothX = targetX;
    let smoothY = targetY;
    let gridX = 0;
    let gridY = 0;
    let pointerActive = false;

    const onPointerMove = (event: PointerEvent) => {
      targetX = event.clientX;
      targetY = event.clientY;
      pointerActive = true;
    };

    const onPointerLeave = () => {
      pointerActive = false;
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerleave", onPointerLeave, { passive: true });

    let rafId = 0;
    let opacity = 0;

    const tick = () => {
      smoothX += (targetX - smoothX) * 0.1;
      smoothY += (targetY - smoothY) * 0.1;

      const targetOpacity = pointerActive ? 1 : 0;
      opacity += (targetOpacity - opacity) * 0.08;

      const cx = window.innerWidth * 0.5;
      const cy = window.innerHeight * 0.5;
      const desiredGridX = cx > 0 ? ((targetX - cx) / cx) * 16 : 0;
      const desiredGridY = cy > 0 ? ((targetY - cy) / cy) * 16 : 0;
      gridX += (desiredGridX - gridX) * 0.06;
      gridY += (desiredGridY - gridY) * 0.06;

      if (gridRef.current) {
        gridRef.current.style.transform = `translate3d(${gridX.toFixed(2)}px, ${gridY.toFixed(2)}px, 0)`;
      }

      if (spotlightRef.current) {
        const mask = `radial-gradient(260px circle at ${smoothX.toFixed(1)}px ${smoothY.toFixed(1)}px, rgba(255,255,255,1) 0%, rgba(255,255,255,1) 40%, rgba(255,255,255,0.75) 60%, rgba(255,255,255,0.4) 75%, rgba(255,255,255,0.12) 88%, rgba(255,255,255,0) 100%)`;
        spotlightRef.current.style.maskImage = mask;
        spotlightRef.current.style.webkitMaskImage = mask;
        spotlightRef.current.style.opacity = opacity.toFixed(3);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", onPointerLeave);
    };
  }, [active,still]);

  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#060a07]"
    >
      {/* Layer 1 — Subtle parallax 48px SVG L-grid */}
      <div
        ref={gridRef}
        className="pointer-events-none absolute -inset-6 z-0 opacity-10 will-change-transform"
      >
        <svg className="h-full w-full" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern
              id="fg-moss-grid-48"
              width="48"
              height="48"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 48 0 L 0 0 0 48"
                fill="none"
                stroke="#64748b"
                strokeWidth="0.6"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#fg-moss-grid-48)" />
        </svg>
      </div>

      {/* Layer 2 — Base moss terrarium photography */}
      <div
        className="pointer-events-none absolute inset-0 z-10 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: `url("${BG_IMAGE_1}")` }}
      />

      {/* Layer 3 — Giant serif MEASURED behind the glass dome overlay */}
      <div className="pointer-events-none absolute inset-x-0 top-16 z-20 flex justify-center sm:top-24 md:top-28">
        <span
          className="select-none text-center text-[4.5rem] leading-[0.9] font-normal tracking-tight text-white uppercase sm:text-[10rem] md:text-[13rem] lg:text-[16rem]"
          style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
        >
          MEASURED
        </span>
      </div>

      {/* Depth and edge reflections stay local even when offline. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-25"
        style={{background: "radial-gradient(ellipse 45% 82% at 50% 68%, transparent 60%, rgb(211 255 225 / 10%) 76%, transparent 77%), linear-gradient(180deg, rgb(3 10 7 / 15%), rgb(3 10 7 / 52%))"}} />

      {/* Layer 5 — Cursor-following 260px spotlight reveal (bottom 60% clip) */}
      <div
        ref={spotlightRef}
        className="pointer-events-none absolute inset-0 z-30 will-change-transform"
        style={{ opacity: 0 }}
      >
        <video
          ref={videoRef}
          src={FRONT_VIDEO}
          autoPlay={!still}
          loop
          muted
          playsInline
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          style={{ clipPath: "inset(40% 0 0 0)" }}
        />
      </div>
    </div>
  );
}
