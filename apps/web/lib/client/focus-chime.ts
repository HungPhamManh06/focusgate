"use client";
import { useSyncExternalStore } from "react";
import { alarmGain } from "../domain/focus-deadline";
let audio: AudioContext | undefined;
let source: AudioBufferSourceNode | undefined;
let client = "";
export function alarmClient() {
  if (!client) {
    const key = "focusgate:alarm-client";
    client = crypto.randomUUID();
    // A duplicated tab may inherit sessionStorage, so only reuse the ID on reload.
    try {
      const nav = performance.getEntriesByType("navigation")[0] as
        | PerformanceNavigationTiming
        | undefined;
      if (nav?.type === "reload")
        client = sessionStorage.getItem(key) || client;
      sessionStorage.setItem(key, client);
    } catch {}
  }
  return client;
}
export function unlockChime() {
  try {
    audio ??= new AudioContext();
    if (audio.state !== "running") void audio.resume().catch(() => {});
  } catch {}
}
function subscribe(cb: () => void) {
  window.addEventListener("fg-chime", cb);
  return () => window.removeEventListener("fg-chime", cb);
}
export function focusGain() {
  return alarmGain(!!source);
}
export function useFocusGain() {
  return useSyncExternalStore(subscribe, focusGain, () => 1);
}
export function stopChime() {
  if (!source) return;
  source.stop();
  source.disconnect();
  source = undefined;
  window.dispatchEvent(new Event("fg-chime"));
}
export function playChime() {
  if (source) return audio?.state === "running";
  unlockChime();
  if (!audio || audio.state !== "running") return false;
  let prefs = { volume: 70, tone: 3 };
  try {
    prefs = {
      ...prefs,
      ...JSON.parse(localStorage.getItem("studio:options") ?? "{}"),
    };
  } catch {}
  const hz = [1047, 659, 880, 523, 392][prefs.tone] ?? 523;
  const volume = Math.max(0.03, Math.min(1, prefs.volume / 100));
  // A looping Web Audio buffer avoids gaps from throttled background timers.
  const rate = audio.sampleRate;
  const buffer = audio.createBuffer(1, Math.floor(rate * 2.5), rate);
  const out = buffer.getChannelData(0);
  for (const [offset, ratio] of [
    [0, 1],
    [0.32, 1.5],
    [0.64, 2],
  ] as const) {
    for (let n = 0; n < rate * 1.4; n++) {
      const t = n / rate,
        phi = t * Math.PI * 2 * hz * ratio;
      const i = Math.floor(offset * rate) + n;
      out[i] =
        (out[i] ?? 0) +
        volume *
          0.38 *
          Math.min(1, t * 100) *
          Math.exp(-4 * t) *
          (Math.sin(phi) + 0.2 * Math.sin(2 * phi));
    }
  }
  const node = audio.createBufferSource();
  node.buffer = buffer;
  node.loop = true;
  node.connect(audio.destination);
  node.start();
  source = node;
  window.dispatchEvent(new Event("fg-chime"));
  return true;
}
