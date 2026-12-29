"use client";

/**
 * Shared always-on-top Focus HUD (Document Picture-in-Picture).
 *
 * The HUD never keeps its own stopwatch. Every frame it recomputes the clock
 * and the progress from the session timestamps, so pausing, resuming, closing
 * and reopening the window always lands on the real progress of the session.
 * The clock counts UP the time already focused, not the time left.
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
const PAUSED_COLOR = "#fbbf24";

const ICONS = {
  pause:
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.4"/><rect x="14" y="5" width="4" height="14" rx="1.4"/></svg>',
  play: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M8 5.4v13.2a1 1 0 0 0 1.52.85l10.8-6.6a1 1 0 0 0 0-1.7L9.52 4.55A1 1 0 0 0 8 5.4Z"/></svg>',
  check:
    '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.6l4.6 4.6L19 7.4"/></svg>',
} as const;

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
  const pausedAt = paused && source.pausedAtMs && Number.isFinite(source.pausedAtMs) ? source.pausedAtMs : null;
  const refMs = pausedAt ?? nowMs;
  const startedAt = Number.isFinite(source.startedAtMs) ? source.startedAtMs : nowMs;
  const elapsed = Math.max(
    0,
    Math.floor((refMs - startedAt) / 1000) - Math.max(0, Math.round(source.pausedSeconds)),
  );
  const planned = Math.max(1, source.plannedSeconds);

  // Open focus has no target, so there is no percent to show.
  // The ring stays full and the center shows the focused minutes instead.
  const progress = source.openEnded ? 1 : Math.min(1, elapsed / planned);

  const openMinutes = Math.floor(elapsed / 60);

  const statusLabel = paused
    ? source.isVi
      ? "Tạm dừng"
      : "Paused"
    : source.openEnded
      ? source.isVi
        ? "Tự do"
        : "Open"
      : source.isVi
        ? "Đang tập trung"
        : "Focusing";

  return {
    paused,
    openEnded: Boolean(source.openEnded),
    clock: formatClock(elapsed),
    progress,
    centerValue: source.openEnded ? String(openMinutes) : `${Math.round(progress * 100)}%`,
    centerUnit: source.openEnded ? (source.isVi ? "phút" : "min") : "",
    statusLabel,
  };
}

const HUD_CSS = `
* { box-sizing: border-box; }
html, body { height: 100%; }
body {
  margin: 0;
  overflow: hidden;
  user-select: none;
  -webkit-user-select: none;
  color: #f2f7f4;
  background:
    radial-gradient(120% 95% at 0% 0%, color-mix(in srgb, var(--fg-accent) 22%, transparent), transparent 58%),
    radial-gradient(110% 110% at 100% 100%, color-mix(in srgb, var(--fg-accent) 13%, transparent), transparent 60%),
    linear-gradient(165deg, #101613 0%, #090c0b 100%);
}
.fg-root {
  position: relative;
  isolation: isolate;
  height: 100vh;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 10px;
  padding: 14px 16px 15px;
}
.fg-root::before {
  content: "";
  position: absolute;
  inset: 0 0 auto;
  height: 1px;
  background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--fg-accent) 45%, transparent), transparent);
  opacity: 0.65;
  pointer-events: none;
}
.fg-head { display: flex; align-items: center; gap: 8px; min-width: 0; }
.fg-dot-wrap { position: relative; display: inline-flex; width: 8px; height: 8px; flex: none; }
.fg-dot {
  position: relative;
  width: 8px; height: 8px; border-radius: 999px;
  background: var(--fg-accent);
  box-shadow: 0 0 10px color-mix(in srgb, var(--fg-accent) 80%, transparent);
}
.fg-dot-ping {
  position: absolute; inset: 0; border-radius: 999px;
  background: var(--fg-accent); opacity: 0.6;
  animation: fg-ping 1.9s cubic-bezier(0, 0, 0.2, 1) infinite;
}
.fg-root[data-paused="true"] .fg-dot { background: ${PAUSED_COLOR}; box-shadow: none; }
.fg-root[data-paused="true"] .fg-dot-ping { display: none; }
@keyframes fg-ping { 75%, 100% { transform: scale(2.4); opacity: 0; } }
.fg-title {
  flex: 1; min-width: 0;
  font-size: 12.5px; font-weight: 600; letter-spacing: 0.01em;
  color: #e9f1ed;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.fg-chip {
  flex: none;
  font-size: 10px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase;
  padding: 3px 9px; border-radius: 999px;
  color: var(--fg-accent);
  background: color-mix(in srgb, var(--fg-accent) 14%, transparent);
  border: 1px solid color-mix(in srgb, var(--fg-accent) 30%, transparent);
}
.fg-root[data-paused="true"] .fg-chip {
  color: ${PAUSED_COLOR};
  background: rgba(251, 191, 36, 0.14);
  border-color: rgba(251, 191, 36, 0.32);
}
.fg-main { display: flex; align-items: center; gap: 16px; min-width: 0; padding: 2px 1px; }
.fg-ring { position: relative; width: 70px; height: 70px; flex: none; }
.fg-ring svg { width: 70px; height: 70px; display: block; overflow: visible; transform: rotate(-90deg); }
.fg-ring-glow { filter: drop-shadow(0 0 6px color-mix(in srgb, var(--fg-accent) 55%, transparent)); }
.fg-root[data-paused="true"] .fg-ring-glow { filter: none; }
.fg-ring-track { stroke: rgba(255, 255, 255, 0.09); }
.fg-ring-fill { transition: stroke-dashoffset 0.5s cubic-bezier(0.16, 1, 0.3, 1), stroke 0.2s ease; }
.fg-pct {
  position: absolute; inset: 0;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  font-size: 15px; font-weight: 800; letter-spacing: -0.01em; line-height: 1;
  font-variant-numeric: tabular-nums;
  color: #ffffff;
}
.fg-pct-unit {
  margin-top: 2px;
  font-size: 8px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase;
  color: rgba(233, 241, 237, 0.62);
}
.fg-pct-unit:empty { display: none; }
.fg-root[data-open="true"] .fg-pct-value { font-size: 21px; }
.fg-root[data-open="true"] .fg-ring-glow { animation: fg-breathe 3.4s ease-in-out infinite; }
@keyframes fg-breathe { 0%, 100% { opacity: 1; } 50% { opacity: 0.72; } }
.fg-time { min-width: 0; flex: 1; }
.fg-clock {
  font-size: 46px; font-weight: 800; line-height: 1;
  letter-spacing: -0.025em;
  font-variant-numeric: tabular-nums;
  color: #ffffff;
  text-shadow: 0 0 22px color-mix(in srgb, var(--fg-accent) 32%, transparent);
}
.fg-root[data-paused="true"] .fg-clock {
  color: #fde9b4;
  text-shadow: 0 0 18px rgba(251, 191, 36, 0.22);
}
.fg-track {
  position: relative;
  height: 6px; border-radius: 999px; overflow: hidden;
  background: rgba(255, 255, 255, 0.09);
}
.fg-track::after {
  content: "";
  position: absolute; inset: 0;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.14), transparent 60%);
  pointer-events: none;
}
.fg-bar {
  height: 100%; width: 0%; border-radius: 999px;
  background: linear-gradient(90deg, color-mix(in srgb, var(--fg-accent) 55%, #ffffff 0%), var(--fg-accent));
  box-shadow: 0 0 14px color-mix(in srgb, var(--fg-accent) 70%, transparent);
  transition: width 0.5s cubic-bezier(0.16, 1, 0.3, 1), background 0.2s ease;
}
.fg-root[data-paused="true"] .fg-bar { background: ${PAUSED_COLOR}; box-shadow: none; }
.fg-actions { display: flex; gap: 9px; }
.fg-btn {
  flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  height: 36px; border-radius: 999px;
  font-size: 12.5px; font-weight: 700; letter-spacing: 0.01em;
  cursor: pointer;
  transition: transform 0.14s ease, background-color 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease, filter 0.18s ease;
}
.fg-btn:active { transform: scale(0.97); }
.fg-btn:focus-visible { outline: 2px solid #ffffff; outline-offset: 2px; }
.fg-btn-pause {
  color: #f2f7f4;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.16);
  backdrop-filter: blur(8px);
}
.fg-btn-pause:hover { background: rgba(255, 255, 255, 0.15); border-color: rgba(255, 255, 255, 0.28); }
.fg-btn-finish {
  color: #07120b;
  border: none;
  background: linear-gradient(135deg, color-mix(in srgb, var(--fg-accent) 78%, #ffffff), var(--fg-accent) 70%);
  box-shadow: 0 8px 20px -8px color-mix(in srgb, var(--fg-accent) 80%, transparent), inset 0 1px 0 rgba(255, 255, 255, 0.35);
}
.fg-btn-finish:hover { filter: brightness(1.06); }
@media (prefers-reduced-motion: reduce) {
  .fg-dot-ping { animation: none; opacity: 0; }
  .fg-root[data-open="true"] .fg-ring-glow { animation: none; }
  .fg-ring-fill, .fg-ring-glow, .fg-bar, .fg-btn { transition: none; }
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

  const win = await pip.requestWindow({ width: 348, height: 184 });
  const doc = win.document;
  const rootStyle = getComputedStyle(document.documentElement);
  const accent = rootStyle.getPropertyValue("--accent").trim() || "#86efac";
  const fontFamily = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";

  doc.documentElement.style.setProperty("--fg-accent", accent);
  doc.documentElement.style.setProperty("color-scheme", "dark");

  const styleEl = doc.createElement("style");
  styleEl.textContent = HUD_CSS;
  doc.head.appendChild(styleEl);
  doc.body.style.fontFamily = fontFamily;
  doc.body.style.margin = "0";

  doc.body.innerHTML = `
    <div class="fg-root" data-paused="false" data-open="false">
      <div class="fg-head">
        <span class="fg-dot-wrap"><span class="fg-dot-ping"></span><span class="fg-dot"></span></span>
        <span class="fg-title"></span>
        <span class="fg-chip"></span>
      </div>
      <div class="fg-main">
        <div class="fg-ring">
          <svg viewBox="0 0 72 72" aria-hidden="true">
            <defs>
              <linearGradient id="fg-ring-grad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="#ffffff" stop-opacity="0.95"/>
                <stop offset="45%" style="stop-color: {{ACCENT}}"/>
                <stop offset="100%" style="stop-color: {{ACCENT}}"/>
              </linearGradient>
            </defs>
            <circle class="fg-ring-track" cx="36" cy="36" r="${RING_RADIUS}" fill="none" stroke-width="6"/>
            <circle class="fg-ring-glow" cx="36" cy="36" r="${RING_RADIUS}" fill="none" stroke-width="6"
              stroke-linecap="round" stroke="url(#fg-ring-grad)"
              stroke-dasharray="${RING_CIRCUMFERENCE}" stroke-dashoffset="${RING_CIRCUMFERENCE}"/>
          </svg>
          <span class="fg-pct"><span class="fg-pct-value"></span><span class="fg-pct-unit"></span></span>
        </div>
        <div class="fg-time">
          <div class="fg-clock" aria-live="off"></div>
        </div>
      </div>
      <div class="fg-track"><div class="fg-bar"></div></div>
      <div class="fg-actions">
        <button type="button" class="fg-btn fg-btn-pause"></button>
        <button type="button" class="fg-btn fg-btn-finish"></button>
      </div>
    </div>
  `.replace(/\{\{ACCENT\}\}/g, accent);

  const root = doc.querySelector<HTMLElement>(".fg-root")!;
  const titleEl = doc.querySelector<HTMLElement>(".fg-title")!;
  const chipEl = doc.querySelector<HTMLElement>(".fg-chip")!;
  const pctValueEl = doc.querySelector<HTMLElement>(".fg-pct-value")!;
  const pctUnitEl = doc.querySelector<HTMLElement>(".fg-pct-unit")!;
  const clockEl = doc.querySelector<HTMLElement>(".fg-clock")!;
  const barEl = doc.querySelector<HTMLElement>(".fg-bar")!;
  const ringEl = doc.querySelector<SVGCircleElement>(".fg-ring-glow")!;
  const pauseBtn = doc.querySelector<HTMLButtonElement>(".fg-btn-pause")!;
  const finishBtn = doc.querySelector<HTMLButtonElement>(".fg-btn-finish")!;

  finishBtn.textContent = options.finishLabel;
  finishBtn.insertAdjacentHTML("afterbegin", ICONS.check);
  finishBtn.setAttribute("aria-label", options.finishLabel);

  let source = options.source;
  let closed = false;
  let timer: number | undefined;
  let lastPauseKey = "";

  const render = () => {
    if (closed || win.closed) return;
    const view = computeView(source, Date.now());
    root.dataset.paused = view.paused ? "true" : "false";
    root.dataset.open = view.openEnded ? "true" : "false";
    titleEl.textContent = source.title;
    titleEl.title = source.title;
    chipEl.textContent = view.statusLabel;
    clockEl.textContent = view.clock;
    pctValueEl.textContent = view.centerValue;
    pctUnitEl.textContent = view.centerUnit;
    ringEl.setAttribute("stroke", view.paused ? PAUSED_COLOR : "url(#fg-ring-grad)");
    ringEl.setAttribute("stroke-dashoffset", String(RING_CIRCUMFERENCE * (1 - view.progress)));
    barEl.style.width = `${Math.min(100, Math.max(0, view.progress * 100))}%`;

    const pauseKey = `${view.paused ? "p" : "r"}:${source.isVi ? "vi" : "en"}`;
    if (pauseKey !== lastPauseKey) {
      lastPauseKey = pauseKey;
      const pauseLabel = view.paused
        ? source.isVi
          ? "Tiếp tục"
          : "Resume"
        : source.isVi
          ? "Tạm dừng"
          : "Pause";
      pauseBtn.innerHTML = `${view.paused ? ICONS.play : ICONS.pause}<span></span>`;
      pauseBtn.querySelector("span")!.textContent = pauseLabel;
      pauseBtn.setAttribute("aria-label", pauseLabel);
    }
  };

  pauseBtn.addEventListener("click", () => options.onTogglePause());
  finishBtn.addEventListener("click", () => options.onFinish());

  const cleanup = () => {
    if (closed) return;
    closed = true;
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
