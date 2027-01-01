"use client";

import { subscribeStudioAccent } from "./studio-accent";

/**
 * Shared always-on-top Focus HUD (Document Picture-in-Picture).
 *
 * The HUD never keeps its own stopwatch. Every frame it recomputes the clock
 * and the progress from the session timestamps, so pausing, resuming, closing
 * and reopening the window always lands on the real progress of the session.
 * Timed sessions count down. Open sessions show elapsed time.
 */

export type FocusPipSource = {
  title: string;
  isVi: boolean;
  startedAtMs: number;
  plannedSeconds: number;
  status: "running" | "paused";
  pausedAtMs: number | null;
  pausedSeconds: number;
  openEnded?: boolean;
};

export type FocusPipController = {
  win: Window;
  update: (source: FocusPipSource) => void;
  close: () => void;
};

type DocumentPiP = {
  requestWindow: (opts: { width: number; height: number }) => Promise<Window>;
};

const RING_RADIUS = 29;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;


export function isFocusPipSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean((window as Window & { documentPictureInPicture?: DocumentPiP }).documentPictureInPicture)
  );
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function computeView(source: FocusPipSource, nowMs: number) {
  const paused = source.status === "paused";
  const pausedAt = paused && source.pausedAtMs !== null && Number.isFinite(source.pausedAtMs) ? source.pausedAtMs : null;
  const refMs = pausedAt ?? nowMs;
  const startedAt = Number.isFinite(source.startedAtMs) ? source.startedAtMs : nowMs;
  const elapsed = Math.max(
    0,
    Math.floor((refMs - startedAt) / 1000) - Math.max(0, Math.round(source.pausedSeconds)),
  );
  const planned = Math.max(1, source.plannedSeconds);

  // Open focus has no target, so there is no percent to show.
  // The ring stays full while the clock counts up.
  const progress = source.openEnded ? 1 : Math.min(1, elapsed / planned);

  return {
    paused,
    openEnded: Boolean(source.openEnded),
    clock: formatClock(source.openEnded ? elapsed : Math.max(0, planned - elapsed)),
    progress,
    statusLabel: source.openEnded ? (source.isVi ? "Tự do" : "Open") : (source.isVi ? "Tập trung" : "Focus"),
  };
}

const HUD_CSS = `
* {box-sizing:border-box}
body {
  margin:0; color:white; background:linear-gradient(#100d29,#120e30);
  font:600 12px StudioSans,system-ui,sans-serif;
}
.fg-root {
  min-height:100dvh; display:flex; flex-direction:column; align-items:center;
  justify-content:center; gap:7vmin; padding-top:4vmin;
}
.fg-ring {
  position:relative; width:min(53vmin,320px); aspect-ratio:1; container-type:inline-size;
  display:flex; flex-direction:column; align-items:center; justify-content:center; gap:min(2.65vmin,16px);
}
.fg-ring svg {position:absolute; inset:0; width:100%; transform:rotate(-90deg); overflow:visible}
.fg-ring-glow {filter:drop-shadow(0 0 1.5px color-mix(in srgb,var(--fg-accent) 65%,transparent))}
.fg-clock {
  font-size:25cqi; font-weight:700; line-height:1; letter-spacing:-.055em;
  font-variant-numeric:tabular-nums; text-shadow:0 0 .55em #bbbaff55;
}
.fg-clock[data-long=true] {font-size:17cqi}
[data-paused=true] .fg-clock {opacity:.6}
.fg-chip {
  display:flex; align-items:center; gap:4cqi; font-size:7.2cqi; line-height:1;
  padding:3.5cqi 7cqi; background:#ffffff0f; border:1px solid #ffffff1c; border-radius:99px; color:#ffffffc4;
}
.fg-chip::before {content:""; width:3.7cqi; aspect-ratio:1; border-radius:50%; background:var(--fg-accent); box-shadow:0 0 8px var(--fg-accent)}
.fg-actions {display:flex; align-items:center; gap:min(3vmin,18px)}
button {
  display:grid; place-items:center; padding:0; cursor:pointer; border-radius:99px;
  border:1px solid #ffffff26; background:#ffffff10; color:#ffffffdd;
  width:clamp(32px,11.5vmin,58px); aspect-ratio:1;
}
button svg {width:46%}
button:hover {filter:brightness(1.12); border-color:#ffffff70}
button:focus-visible {outline:2px solid white; outline-offset:3px}
.fg-btn-pause {
  width:clamp(98px,43vmin,260px); aspect-ratio:3.45; min-height:36px; border:0;
  color:#142337; background:var(--fg-accent); text-transform:uppercase;
  font:700 clamp(11px,4.3vmin,25px) StudioSans,system-ui,sans-serif; letter-spacing:.11em;
  box-shadow:0 10px 25px color-mix(in srgb,var(--fg-accent) 35%,transparent);
}
@media(min-aspect-ratio:3/2) {
  .fg-root {flex-direction:row;gap:5vmin;padding:0}
  .fg-ring {width:min(42vw,82vh)}
  .fg-actions {flex-wrap:wrap;justify-content:center;width:48vw}
}
`;

export async function openFocusPipWindow(options: {
  source: FocusPipSource;
  finishLabel: string;
  onTogglePause: () => void;
  onFinish: () => void;
  onClosed?: () => void;
}): Promise<FocusPipController | null> {
  const pip = (window as Window & { documentPictureInPicture?: DocumentPiP }).documentPictureInPicture;
  if (!pip) return null;

  const win = await pip.requestWindow({ width: 320, height: 320 });
  const doc = win.document;
  const fonts = doc.createElement("link");
  fonts.rel = "stylesheet";
  fonts.href = new URL("/studio-fonts/fonts.css", window.location.origin).href;
  doc.head.appendChild(fonts);

  doc.documentElement.style.setProperty("color-scheme", "dark");

  const styleEl = doc.createElement("style");
  styleEl.textContent = HUD_CSS;
  doc.head.appendChild(styleEl);
  doc.body.innerHTML = `
    <div class="fg-root">
      <div class="fg-ring">
        <svg viewBox="0 0 61 61" aria-hidden="true" fill="none" stroke-width="2.8">
          <circle cx="30.5" cy="30.5" r="${RING_RADIUS}" stroke="#ffffff1f"/>
          <circle class="fg-ring-glow" cx="30.5" cy="30.5" r="${RING_RADIUS}"
            stroke-linecap="round" stroke="var(--fg-accent)" stroke-dasharray="${RING_CIRCUMFERENCE}"/>
        </svg>
        <div class="fg-clock" role="timer"></div>
        <span class="fg-chip"></span>
      </div>
      <div class="fg-actions">
        <button type="button" class="fg-btn-finish">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4" fill="currentColor"/></svg>
        </button>
        <button type="button" class="fg-btn-pause"></button>
        <button type="button" class="fg-btn-return">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M7 7h10v10" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
      </div>
    </div>
  `;

  const root = doc.querySelector<HTMLElement>(".fg-root")!;
  const chipEl = doc.querySelector<HTMLElement>(".fg-chip")!;
  const clockEl = doc.querySelector<HTMLElement>(".fg-clock")!;
  const ringEl = doc.querySelector<SVGCircleElement>(".fg-ring-glow")!;
  const pauseBtn = doc.querySelector<HTMLButtonElement>(".fg-btn-pause")!;
  const finishBtn = doc.querySelector<HTMLButtonElement>(".fg-btn-finish")!;

  const returnBtn = doc.querySelector<HTMLButtonElement>(".fg-btn-return")!;
  returnBtn.addEventListener("click", () => {
    window.focus();
    win.close();
  });
  finishBtn.title = options.finishLabel;
  finishBtn.setAttribute("aria-label", options.finishLabel);

  let source = options.source;
  let closed = false;
  let timer: number | undefined;
  let lastPauseKey = "";

  const render = () => {
    if (closed || win.closed) return;
    const view = computeView(source, Date.now());
    root.dataset.paused = view.paused ? "true" : "false";
    root.title = source.title;
    chipEl.textContent = view.statusLabel;
    clockEl.textContent = view.clock;
    clockEl.dataset.long = String(view.clock.length > 5);
    ringEl.setAttribute("stroke-dashoffset", String(RING_CIRCUMFERENCE * (view.openEnded ? 0 : view.progress)));


    const alarm=document.documentElement.dataset.focusAlarm;
    finishBtn.disabled=!!alarm;
    const pauseKey = String(alarm)+ `${view.paused ? "p" : "r"}:${source.isVi ? "vi" : "en"}`;
    if (pauseKey !== lastPauseKey) {
      lastPauseKey = pauseKey;
      const pauseLabel = alarm?(alarm==="ring"?(source.isVi?"Tắt chuông":"Silence"):(source.isVi?"Mở":"Open")):view.paused
        ? source.isVi
          ? "Tiếp tục"
          : "Resume"
        : source.isVi
          ? "Tạm dừng"
          : "Pause";
      doc.documentElement.lang = source.isVi ? "vi" : "en";
      returnBtn.title = source.isVi ? "Về cửa sổ chính" : "Return to main window";
      returnBtn.setAttribute("aria-label", returnBtn.title);
      pauseBtn.textContent = pauseLabel;
      pauseBtn.setAttribute("aria-label", pauseLabel);
    }
  };

  pauseBtn.addEventListener("click", () => {if(document.documentElement.dataset.focusAlarm){window.dispatchEvent(new Event("fg-alarm-dismiss"));window.focus()}else options.onTogglePause()});
  finishBtn.addEventListener("click", () => options.onFinish());

  const unsubscribe = subscribeStudioAccent(color => {
    doc.documentElement.style.setProperty("--fg-accent", color);
  });
  const cleanup = () => {
    if (closed) return;
    closed = true;
    unsubscribe();
    if (timer !== undefined) win.clearInterval(timer);
    options.onClosed?.();
  };
  win.addEventListener("pagehide", cleanup);

  render();
  timer = win.setInterval(render, 500);

  return {
    win,
    update(next: FocusPipSource) {
      source = next;
      render();
    },
    close() {
      cleanup();
      try {
        win.close();
      } catch {
        // The window can already be closed by the browser.
      }
    },
  };
}
