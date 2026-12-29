"use client";

/**
 * Shared always-on-top Focus HUD (Document Picture-in-Picture).
 *
 * The HUD never keeps its own stopwatch. Every frame it recomputes the clock
 * and the progress from the session timestamps, so pausing, resuming, closing
 * and reopening the window always lands on the real progress of the session.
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

const RING_RADIUS = 26;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const PAUSED_COLOR = "#fbbf24";

const ICONS = {
  pause:
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.4"/><rect x="14" y="5" width="4" height="14" rx="1.4"/></svg>',
  play: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M8 5.4v13.2a1 1 0 0 0 1.52.85l10.8-6.6a1 1 0 0 0 0-1.7L9.52 4.55A1 1 0 0 0 8 5.4Z"/></svg>',
  check:
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.6l4.6 4.6L19 7.4"/></svg>',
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
  const remaining = Math.max(0, planned - elapsed);

  const progress = source.openEnded
    ? (elapsed % 3600) / 3600
    : Math.min(1, elapsed / planned);

  let subLabel: string;
  if (paused) {
    subLabel = source.isVi ? "Đã tạm dừng" : "Paused";
  } else if (source.openEnded) {
    subLabel = source.isVi ? "Đang tập trung tự do" : "Open focus";
  } else if (remaining > 0) {
    const mins = Math.max(1, Math.ceil(remaining / 60));
    subLabel = source.isVi ? `còn ${mins} phút` : `${mins} min left`;
  } else {
    subLabel = source.isVi ? "Đã đủ mục tiêu" : "Target reached";
  }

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

  const percentLabel = source.openEnded
    ? `${Math.max(0, Math.floor(elapsed / 60))}p`
    : `${Math.round(progress * 100)}%`;

  return {
    paused,
    clock: source.openEnded ? formatClock(elapsed) : formatClock(remaining),
    progress,
    percentLabel,
    subLabel,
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
    radial-gradient(110% 110% at 100% 100%, color-mix(in srgb, var(--fg-accent) 12%, transparent), transparent 60%),
    linear-gradient(165deg, #101613 0%, #090c0b 100%);
}
.fg-root {
  height: 100vh;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 8px;
  padding: 13px 15px 14px;
}
.fg-head { display: flex; align-items: center; gap: 7px; min-width: 0; }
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
  padding: 3px 8px; border-radius: 999px;
  color: var(--fg-accent);
  background: color-mix(in srgb, var(--fg-accent) 16%, transparent);
  border: 1px solid color-mix(in srgb, var(--fg-accent) 32%, transparent);
}
.fg-root[data-paused="true"] .fg-chip {
  color: ${PAUSED_COLOR};
  background: rgba(251, 191, 36, 0.14);
  border-color: rgba(251, 191, 36, 0.32);
}
.fg-main { display: flex; align-items: center; gap: 13px; min-width: 0; }
.fg-ring { position: relative; width: 62px; height: 62px; flex: none; }
.fg-ring svg { width: 62px; height: 62px; display: block; transform: rotate(-90deg); }
.fg-ring-track { stroke: rgba(255, 255, 255, 0.1); }
.fg-ring-fill { transition: stroke-dashoffset 0.5s cubic-bezier(0.16, 1, 0.3, 1); }
.fg-pct {
  position: absolute; inset: 0;
  display: flex; align-items: center; justify-content: center;
  font-size: 13.5px; font-weight: 700; font-variant-numeric: tabular-nums;
  color: #ffffff;
}
.fg-time { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 1px; }
.fg-clock {
  font-size: 37px; font-weight: 700; line-height: 1.04;
  letter-spacing: -0.01em;
  font-variant-numeric: tabular-nums;
  color: #ffffff;
  text-shadow: 0 0 18px color-mix(in srgb, var(--fg-accent) 35%, transparent);
}
.fg-sub {
  font-size: 11.5px; font-weight: 500;
  color: rgba(233, 241, 237, 0.72);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.fg-track {
  height: 5px; border-radius: 999px; overflow: hidden;
  background: rgba(255, 255, 255, 0.1);
}
.fg-bar {
  height: 100%; width: 0%; border-radius: 999px;
  background: linear-gradient(90deg, color-mix(in srgb, var(--fg-accent) 65%, #ffffff 0%), var(--fg-accent));
  box-shadow: 0 0 12px color-mix(in srgb, var(--fg-accent) 55%, transparent);
  transition: width 0.5s cubic-bezier(0.16, 1, 0.3, 1);
}
.fg-root[data-paused="true"] .fg-bar { background: ${PAUSED_COLOR}; box-shadow: none; }
.fg-actions { display: flex; gap: 8px; }
.fg-btn {
  flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  height: 34px; border-radius: 999px;
  font-size: 12.5px; font-weight: 700; letter-spacing: 0.01em;
  cursor: pointer;
  transition: transform 0.14s ease, background-color 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
}
.fg-btn:active { transform: scale(0.97); }
.fg-btn:focus-visible { outline: 2px solid #ffffff; outline-offset: 2px; }
.fg-btn-pause {
  color: #f2f7f4;
  background: rgba(255, 255, 255, 0.09);
  border: 1px solid rgba(255, 255, 255, 0.18);
}
.fg-btn-pause:hover { background: rgba(255, 255, 255, 0.16); border-color: rgba(255, 255, 255, 0.3); }
.fg-btn-finish {
  color: #08120c;
  border: none;
  background: linear-gradient(135deg, color-mix(in srgb, var(--fg-accent) 82%, #ffffff), var(--fg-accent));
  box-shadow: 0 6px 18px -6px color-mix(in srgb, var(--fg-accent) 75%, transparent);
}
.fg-btn-finish:hover { filter: brightness(1.06); }
@media (prefers-reduced-motion: reduce) {
  .fg-dot-ping { animation: none; opacity: 0; }
  .fg-ring-fill, .fg-bar, .fg-btn { transition: none; }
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

  const win = await pip.requestWindow({ width: 348, height: 196 });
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
    <div class="fg-root" data-paused="false">
      <div class="fg-head">
        <span class="fg-dot-wrap"><span class="fg-dot-ping"></span><span class="fg-dot"></span></span>
        <span class="fg-title"></span>
        <span class="fg-chip"></span>
      </div>
      <div class="fg-main">
        <div class="fg-ring">
          <svg viewBox="0 0 64 64" aria-hidden="true">
            <circle class="fg-ring-track" cx="32" cy="32" r="${RING_RADIUS}" fill="none" stroke-width="5.5"/>
            <circle class="fg-ring-fill" cx="32" cy="32" r="${RING_RADIUS}" fill="none" stroke-width="5.5"
              stroke-linecap="round" stroke="${accent}" stroke-dasharray="${RING_CIRCUMFERENCE}" stroke-dashoffset="${RING_CIRCUMFERENCE}"/>
          </svg>
          <span class="fg-pct"></span>
        </div>
        <div class="fg-time">
          <div class="fg-clock" aria-live="off"></div>
          <div class="fg-sub"></div>
        </div>
      </div>
      <div class="fg-track"><div class="fg-bar"></div></div>
      <div class="fg-actions">
        <button type="button" class="fg-btn fg-btn-pause"></button>
        <button type="button" class="fg-btn fg-btn-finish"></button>
      </div>
    </div>
  `;

  const root = doc.querySelector<HTMLElement>(".fg-root")!;
  const titleEl = doc.querySelector<HTMLElement>(".fg-title")!;
  const chipEl = doc.querySelector<HTMLElement>(".fg-chip")!;
  const pctEl = doc.querySelector<HTMLElement>(".fg-pct")!;
  const clockEl = doc.querySelector<HTMLElement>(".fg-clock")!;
  const subEl = doc.querySelector<HTMLElement>(".fg-sub")!;
  const barEl = doc.querySelector<HTMLElement>(".fg-bar")!;
  const ringEl = doc.querySelector<SVGCircleElement>(".fg-ring-fill")!;
  const pauseBtn = doc.querySelector<HTMLButtonElement>(".fg-btn-pause")!;
  const finishBtn = doc.querySelector<HTMLButtonElement>(".fg-btn-finish")!;

  finishBtn.textContent = options.finishLabel;
  finishBtn.insertAdjacentHTML("afterbegin", ICONS.check);
  finishBtn.setAttribute("aria-label", options.finishLabel);

  let source = options.source;
  let closed = false;
  let timer: number | undefined;

  const render = () => {
    if (closed || win.closed) return;
    const view = computeView(source, Date.now());
    root.dataset.paused = view.paused ? "true" : "false";
    titleEl.textContent = source.title;
    titleEl.title = source.title;
    chipEl.textContent = view.statusLabel;
    clockEl.textContent = view.clock;
    subEl.textContent = view.subLabel;
    pctEl.textContent = view.percentLabel;
    const color = view.paused ? PAUSED_COLOR : accent;
    ringEl.setAttribute("stroke", color);
    ringEl.setAttribute("stroke-dashoffset", String(RING_CIRCUMFERENCE * (1 - view.progress)));
    barEl.style.width = `${Math.min(100, Math.max(0, view.progress * 100))}%`;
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
