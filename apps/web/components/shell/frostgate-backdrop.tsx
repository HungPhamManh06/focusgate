"use client";

import { useEffect, useRef, useState } from "react";

const SOURCE_BASE =
  "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/";

function proxied(filename: string): string {
  const full = `${SOURCE_BASE}${filename}`;
  return `https://images.higgs.ai/?default=1&output=webp&url=${encodeURIComponent(full)}&w=2688&q=85`;
}

const ASSETS = {
  sky: proxied("hf_20261124_032051_b03be317-55bc-49c0-9643-583fc5604213.png"),
  side: proxied("hf_20261124_032150_6a19ddba-1bad-419f-9e29-dca0828c11eb.png"),
  stairs: proxied("hf_20261124_050711_a8f1e754-6cb0-4763-b6a4-e7acd19f6d16.png"),
  hall: proxied("hf_20261124_032131_a39a98b6-be3d-473c-a0a1-5ad2850557e7.png"),
  people: proxied("hf_20261124_050913_015b6505-badf-4834-b44e-dca4af03c966.png"),
  larch: proxied("hf_20261124_032234_5b1a89ba-826e-4bdd-9416-0faf5b650f82.png"),
  pav: proxied("hf_20261124_032301_6b8aa813-522f-412c-b90d-0bfaf40c7590.png"),
  mid: proxied("hf_20261124_032324_f9cb6fb0-9f9d-4f42-adcb-cfeae0e153da.png"),
  near: proxied("hf_20261124_032346_c94ad70e-0a0f-4a4e-99f8-39e0200da791.png"),
  lake: proxied("hf_20261124_032412_9f658303-9bca-4653-a7e8-7fcb3788f887.png"),
  walls: proxied("hf_20261124_032423_d01ee5a9-9ec6-424c-93bb-9972ecf2f3cf.png"),
  arch: proxied("hf_20261124_025152_784dec8b-ad51-476d-9e19-dbca11ca8d01.png"),
  flags: proxied("hf_20261124_032437_291e3d42-e769-437c-abcf-ecf2965a8feb.png"),
} as const;

const U_B = 0.42;
const H0 = U_B;
const H1 = 1 - U_B;

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/**
 * Monotone cubic Hermite spline through (0, A), (0.42, B), (1, C).
 * Zero tangent at A and C; weighted harmonic mean tangent at B.
 */
function spline3(u: number, a: number, b: number, c: number): number {
  const t = clamp(u, 0, 1);
  const d0 = (b - a) / H0;
  const d1 = (c - b) / H1;
  const m =
    d0 * d1 > 0
      ? (H0 + H1) / (H0 / d0 + H1 / d1)
      : 0;

  if (t <= U_B) {
    const s = t / H0;
    const s2 = s * s;
    const s3 = s2 * s;
    const h00 = 2 * s3 - 3 * s2 + 1;
    const h01 = -2 * s3 + 3 * s2;
    const h11 = s3 - s2;
    return h00 * a + h01 * b + h11 * H0 * m;
  }

  const s = (t - U_B) / H1;
  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  return h00 * b + h10 * H1 * m + h01 * c;
}

function setMask(el: HTMLElement | null, value: string): void {
  if (!el) return;
  el.style.maskImage = value;
  el.style.webkitMaskImage = value;
}

function applyBottomFadeMask(
  el: HTMLElement | null,
  y: number,
  fade: number,
  fadeSpeed = 6,
  bandTopPct?: number,
): void {
  if (!el) return;
  const f = fade * Math.min(1, Math.max(0, -y * fadeSpeed));
  if (bandTopPct !== undefined) {
    const topEnd = (bandTopPct + 1.2).toFixed(2);
    if (f <= 0.01) {
      setMask(
        el,
        `linear-gradient(to bottom, transparent ${bandTopPct}%, #000 ${topEnd}%, #000 100%)`,
      );
    } else {
      const stop = Math.max(bandTopPct + 1.5, 100 - f).toFixed(2);
      setMask(
        el,
        `linear-gradient(to bottom, transparent ${bandTopPct}%, #000 ${topEnd}%, #000 ${stop}%, transparent 100%)`,
      );
    }
    return;
  }

  if (f <= 0.01) {
    setMask(el, "none");
  } else {
    const stop = Math.max(0, 100 - f).toFixed(2);
    setMask(el, `linear-gradient(to bottom, #000 0%, #000 ${stop}%, transparent 100%)`);
  }
}

function isVelvetPresetActive(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.getAttribute("data-preset") === "velvet";
}

/**
 * Full-screen 13-layer (19-image) Frostgate Kitchen scroll-dive parallax scene
 * rendered exclusively when the "Khiên Đêm Nhung" (`velvet`) preset is active.
 */
export function FrostgateBackdrop() {
  const [active, setActive] = useState(false);
  const [ready, setReady] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const skyRef = useRef<HTMLImageElement | null>(null);
  const sideRef = useRef<HTMLImageElement | null>(null);
  const stairsBaseRef = useRef<HTMLImageElement | null>(null);
  const hallRef = useRef<HTMLImageElement | null>(null);
  const stairs2Ref = useRef<HTMLImageElement | null>(null);
  const people2Ref = useRef<HTMLImageElement | null>(null);
  const stairs3Ref = useRef<HTMLImageElement | null>(null);
  const people3Ref = useRef<HTMLImageElement | null>(null);
  const larchLRef = useRef<HTMLImageElement | null>(null);
  const larchRRef = useRef<HTMLImageElement | null>(null);
  const pavRef = useRef<HTMLImageElement | null>(null);
  const midLRef = useRef<HTMLImageElement | null>(null);
  const midRRef = useRef<HTMLImageElement | null>(null);
  const nearLRef = useRef<HTMLImageElement | null>(null);
  const nearRRef = useRef<HTMLImageElement | null>(null);
  const caveRef = useRef<HTMLDivElement | null>(null);
  const caveInRef = useRef<HTMLDivElement | null>(null);
  const archRef = useRef<HTMLImageElement | null>(null);
  const flagsRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const sync = () => setActive(isVelvetPresetActive());
    sync();

    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-preset", "class"],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!active) {
      setReady(false);
      return;
    }

    let cancelled = false;
    const reducedMotion =
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.getAttribute("data-motion") === "reduced";

    const renderScene = (rawP: number) => {
      const p = clamp(rawP, 0, 1);
      const u = clamp((p - 0.03) / 0.94, 0, 1);

      const frame = frameRef.current;
      if (frame) {
        const spare = window.innerHeight - frame.offsetHeight;
        const k = spline3(u, 0, 1, 1);
        const panPx = spare < 0 ? spare * 0.6 * k : 0;
        frame.style.transform = `translate3d(-50%, ${panPx.toFixed(2)}px, 0)`;
      }

      const ySky = spline3(u, 0, 0, -0.12);
      const ySide = spline3(u, 0, -0.15, -0.6);
      const yStairsBase = spline3(u, 0, -0.1, -0.6);
      const yHall = spline3(u, 0, -0.1, -0.6);
      const yBand2 = spline3(u, 0, -0.15, -0.63);
      const yBand3 = spline3(u, 0, -0.2, -0.66);
      const yLarch = spline3(u, 0, -0.2, -0.8);
      const yPav = spline3(u, 0, -0.2, -0.85);
      const yMid = spline3(u, 0, -0.27, -0.95);
      const yNear = spline3(u, 0, -0.36, -1.2);
      const yFlags = spline3(u, 0.14, 0.14, 0);

      if (skyRef.current) {
        skyRef.current.style.transform = `translate3d(0, ${(ySky * 100).toFixed(3)}%, 0)`;
      }
      if (sideRef.current) {
        sideRef.current.style.transform = `translate3d(0, ${(ySide * 100).toFixed(3)}%, 0)`;
        applyBottomFadeMask(sideRef.current, ySide, 10, 6);
      }
      if (stairsBaseRef.current) {
        stairsBaseRef.current.style.transform = `translate3d(0, ${(yStairsBase * 100).toFixed(3)}%, 0)`;
      }
      if (hallRef.current) {
        hallRef.current.style.transform = `translate3d(0, ${(yHall * 100).toFixed(3)}%, 0)`;
      }
      if (stairs2Ref.current) {
        stairs2Ref.current.style.transform = `translate3d(0, ${(yBand2 * 100).toFixed(3)}%, 0)`;
        applyBottomFadeMask(stairs2Ref.current, yBand2, 5, 40, 66);
      }
      if (people2Ref.current) {
        people2Ref.current.style.transform = `translate3d(0, ${(yBand2 * 100).toFixed(3)}%, 0)`;
      }
      if (stairs3Ref.current) {
        stairs3Ref.current.style.transform = `translate3d(0, ${(yBand3 * 100).toFixed(3)}%, 0)`;
        applyBottomFadeMask(stairs3Ref.current, yBand3, 7, 30, 72);
      }
      if (people3Ref.current) {
        people3Ref.current.style.transform = `translate3d(0, ${(yBand3 * 100).toFixed(3)}%, 0)`;
      }
      if (larchLRef.current) {
        larchLRef.current.style.transform = `translate3d(-7%, ${(yLarch * 100).toFixed(3)}%, 0)`;
        applyBottomFadeMask(larchLRef.current, yLarch, 30, 6);
      }
      if (larchRRef.current) {
        larchRRef.current.style.transform = `translate3d(7%, ${(yLarch * 100).toFixed(3)}%, 0)`;
        applyBottomFadeMask(larchRRef.current, yLarch, 30, 6);
      }
      if (pavRef.current) {
        pavRef.current.style.transform = `translate3d(0, ${(yPav * 100).toFixed(3)}%, 0)`;
        applyBottomFadeMask(pavRef.current, yPav, 14, 6);
      }
      if (midLRef.current) {
        midLRef.current.style.transform = `translate3d(-5%, ${(yMid * 100).toFixed(3)}%, 0)`;
        applyBottomFadeMask(midLRef.current, yMid, 18, 6);
      }
      if (midRRef.current) {
        midRRef.current.style.transform = `translate3d(5%, ${(yMid * 100).toFixed(3)}%, 0)`;
        applyBottomFadeMask(midRRef.current, yMid, 18, 6);
      }
      if (nearLRef.current) {
        nearLRef.current.style.transform = `translate3d(-6%, ${(yNear * 100).toFixed(3)}%, 0)`;
        applyBottomFadeMask(nearLRef.current, yNear, 34, 6);
      }
      if (nearRRef.current) {
        nearRRef.current.style.transform = `translate3d(6%, ${(yNear * 100).toFixed(3)}%, 0)`;
        applyBottomFadeMask(nearRRef.current, yNear, 34, 6);
      }

      // Arch
      const ay = spline3(u, 1.0, 0.16, -0.07);
      const as = spline3(u, 1, 1, 1.75);
      if (archRef.current) {
        archRef.current.style.transform = `translate3d(0, ${(ay * 100).toFixed(3)}%, 0) scale(${as.toFixed(4)})`;
        if (u > U_B) {
          const tC = clamp((u - U_B) / H1, 0, 1);
          const fb = 26 * clamp(tC / 0.35, 0, 1);
          const stop = Math.max(0, 100 - fb).toFixed(2);
          setMask(
            archRef.current,
            `linear-gradient(to bottom, #000 0%, #000 ${stop}%, transparent 100%)`,
          );
        } else {
          setMask(archRef.current, "none");
        }
      }

      // Cave & interior lake
      const caveY = spline3(u, 0.22, 0.2, 0);
      const caveS = spline3(u, 0.8, 0.8, 1);
      if (caveInRef.current) {
        caveInRef.current.style.transform = `translate3d(0, ${(caveY * 100).toFixed(3)}%, 0) scale(${caveS.toFixed(4)})`;
      }
      if (caveRef.current) {
        const seal = (1 + (0.6 - 1) * as + ay) * 100;
        const feather = 11 * as;
        if (seal - feather >= 100) {
          caveRef.current.style.visibility = "hidden";
        } else {
          caveRef.current.style.visibility = "visible";
          const start = (seal - feather).toFixed(2);
          const end = seal.toFixed(2);
          setMask(
            caveRef.current,
            `linear-gradient(to bottom, transparent ${start}%, #000 ${end}%)`,
          );
        }
      }

      // Flags
      if (flagsRef.current) {
        flagsRef.current.style.transform = `translate3d(0, ${(yFlags * 100).toFixed(3)}%, 0)`;
        const flagOpacity = clamp((u - 0.55) / (0.9 - 0.55), 0, 1);
        flagsRef.current.style.opacity = flagOpacity.toFixed(4);
      }
    };

    const readTargetProgress = (): number => {
      const maxScroll = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight,
      );
      if (maxScroll <= 40) return 0;
      return clamp(window.scrollY / maxScroll, 0, 1);
    };

    if (reducedMotion) {
      setReady(true);
      renderScene(0.42);
      const onResize = () => renderScene(0.42);
      window.addEventListener("resize", onResize, { passive: true });
      return () => {
        cancelled = true;
        window.removeEventListener("resize", onResize);
      };
    }

    // Decode all 19 images up front (with 5s failsafe)
    const imgs = stageRef.current
      ? Array.from(stageRef.current.querySelectorAll("img"))
      : [];
    const decodeAll = Promise.allSettled(
      imgs.map((img) =>
        typeof img.decode === "function" ? img.decode() : Promise.resolve(),
      ),
    );
    const failsafe = window.setTimeout(() => {
      if (!cancelled) setReady(true);
    }, 5000);
    void decodeAll.then(() => {
      if (!cancelled) {
        window.clearTimeout(failsafe);
        setReady(true);
      }
    });

    let currentP = readTargetProgress();
    let lastRenderedP = -1;
    renderScene(currentP);
    lastRenderedP = currentP;

    let rafId = 0;
    const tick = () => {
      if (cancelled) return;
      const targetP = readTargetProgress();
      currentP += (targetP - currentP) * 0.085;
      if (Math.abs(targetP - currentP) < 0.00001) {
        currentP = targetP;
      }
      if (Math.abs(currentP - lastRenderedP) > 0.00001) {
        renderScene(currentP);
        lastRenderedP = currentP;
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);

    const onResize = () => {
      renderScene(currentP);
      lastRenderedP = currentP;
    };
    window.addEventListener("resize", onResize, { passive: true });

    return () => {
      cancelled = true;
      window.clearTimeout(failsafe);
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
    };
  }, [active]);

  if (!active) return null;

  const layerClass =
    "pointer-events-none absolute top-0 left-0 block h-full w-full select-none will-change-transform";

  return (
    <div
      ref={stageRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      style={{
        background: "linear-gradient(to bottom, #E1DEDF 0%, #C3C3CD 50%, #AFB8CA 100%)",
      }}
    >
      <div
        className="absolute inset-0 overflow-hidden"
        style={{
          backgroundColor: "#C3C3CD",
          opacity: ready ? 1 : 0,
          transition: "opacity 0.9s ease-out",
        }}
      >
        {/* Shared 16:9 picture frame covering every viewport aspect ratio */}
        <div
          ref={frameRef}
          className="absolute top-0 left-1/2 aspect-video"
          style={{
            width: "max(100%, 177.78vh)",
            transform: "translate3d(-50%, 0, 0)",
          }}
        >
          {/* 1. Sky */}
          <img
            ref={skyRef}
            src={ASSETS.sky}
            alt=""
            decoding="async"
            draggable={false}
            className={layerClass}
          />
          {/* 2. Side halls */}
          <img
            ref={sideRef}
            src={ASSETS.side}
            alt=""
            decoding="async"
            draggable={false}
            className={layerClass}
          />
          {/* 3. Stairs base */}
          <img
            ref={stairsBaseRef}
            src={ASSETS.stairs}
            alt=""
            decoding="async"
            draggable={false}
            className={layerClass}
          />
          {/* 4. Main hall */}
          <img
            ref={hallRef}
            src={ASSETS.hall}
            alt=""
            decoding="async"
            draggable={false}
            className={layerClass}
          />
          {/* 5. Stairs band 2 */}
          <img
            ref={stairs2Ref}
            src={ASSETS.stairs}
            alt=""
            decoding="async"
            draggable={false}
            className={layerClass}
            style={{
              maskImage:
                "linear-gradient(to bottom, transparent 66%, #000 67.2%, #000 100%)",
              WebkitMaskImage:
                "linear-gradient(to bottom, transparent 66%, #000 67.2%, #000 100%)",
            }}
          />
          {/* 6. People band 2 */}
          <img
            ref={people2Ref}
            src={ASSETS.people}
            alt=""
            decoding="async"
            draggable={false}
            className={layerClass}
            style={{
              maskImage:
                "linear-gradient(to bottom, transparent 66.8%, #000 66.9%, #000 67.9%, transparent 68%)",
              WebkitMaskImage:
                "linear-gradient(to bottom, transparent 66.8%, #000 66.9%, #000 67.9%, transparent 68%)",
            }}
          />
          {/* 7. Stairs band 3 */}
          <img
            ref={stairs3Ref}
            src={ASSETS.stairs}
            alt=""
            decoding="async"
            draggable={false}
            className={layerClass}
            style={{
              maskImage:
                "linear-gradient(to bottom, transparent 72%, #000 73.2%, #000 100%)",
              WebkitMaskImage:
                "linear-gradient(to bottom, transparent 72%, #000 73.2%, #000 100%)",
            }}
          />
          {/* 8. People band 3 */}
          <img
            ref={people3Ref}
            src={ASSETS.people}
            alt=""
            decoding="async"
            draggable={false}
            className={layerClass}
            style={{
              maskImage:
                "linear-gradient(to bottom, transparent 67.5%, #000 68%, #000 100%)",
              WebkitMaskImage:
                "linear-gradient(to bottom, transparent 67.5%, #000 68%, #000 100%)",
            }}
          />
          {/* 9-10. Larch (left & right halves) */}
          <img
            ref={larchLRef}
            src={ASSETS.larch}
            alt=""
            decoding="async"
            draggable={false}
            className={layerClass}
            style={{ clipPath: "inset(0 50% 0 0)" }}
          />
          <img
            ref={larchRRef}
            src={ASSETS.larch}
            alt=""
            decoding="async"
            draggable={false}
            className={layerClass}
            style={{ clipPath: "inset(0 0 0 50%)" }}
          />
          {/* 11. Pavilion towers */}
          <img
            ref={pavRef}
            src={ASSETS.pav}
            alt=""
            decoding="async"
            draggable={false}
            className={layerClass}
          />
          {/* 12-13. Mid pines (left & right halves) */}
          <img
            ref={midLRef}
            src={ASSETS.mid}
            alt=""
            decoding="async"
            draggable={false}
            className={layerClass}
            style={{ clipPath: "inset(0 50% 0 0)" }}
          />
          <img
            ref={midRRef}
            src={ASSETS.mid}
            alt=""
            decoding="async"
            draggable={false}
            className={layerClass}
            style={{ clipPath: "inset(0 0 0 50%)" }}
          />
          {/* 14-15. Near pine boughs (left & right halves) */}
          <img
            ref={nearLRef}
            src={ASSETS.near}
            alt=""
            decoding="async"
            draggable={false}
            className={layerClass}
            style={{ clipPath: "inset(0 50% 0 0)" }}
          />
          <img
            ref={nearRRef}
            src={ASSETS.near}
            alt=""
            decoding="async"
            draggable={false}
            className={layerClass}
            style={{ clipPath: "inset(0 0 0 50%)" }}
          />
          {/* 16-17. Cave group (lake zooms inside cave-in, walls stay pinned) */}
          <div
            ref={caveRef}
            className="pointer-events-none absolute inset-0"
            style={{ visibility: "hidden" }}
          >
            <div
              ref={caveInRef}
              className="pointer-events-none absolute inset-0 will-change-transform"
              style={{ transformOrigin: "50% 50%" }}
            >
              <img
                src={ASSETS.lake}
                alt=""
                decoding="async"
                draggable={false}
                className={layerClass}
              />
            </div>
            <img
              src={ASSETS.walls}
              alt=""
              decoding="async"
              draggable={false}
              className={layerClass}
            />
          </div>
          {/* 18. Ice-rock arch */}
          <img
            ref={archRef}
            src={ASSETS.arch}
            alt=""
            decoding="async"
            draggable={false}
            className={layerClass}
            style={{ transformOrigin: "50% 100%" }}
          />
          {/* 19. Hanging pale violet prayer flags */}
          <img
            ref={flagsRef}
            src={ASSETS.flags}
            alt=""
            decoding="async"
            draggable={false}
            className={layerClass}
            style={{
              opacity: 0,
              maskImage:
                "linear-gradient(to bottom, transparent 1%, #000 13%, #000 100%)",
              WebkitMaskImage:
                "linear-gradient(to bottom, transparent 1%, #000 13%, #000 100%)",
            }}
          />
        </div>
      </div>

      {/* Subtle velvet twilight glaze so dark-glass cards stay effortlessly readable */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "linear-gradient(to bottom, rgba(14, 16, 36, 0.26) 0%, rgba(12, 14, 34, 0.34) 55%, rgba(10, 12, 30, 0.44) 100%)",
        }}
      />
    </div>
  );
}
