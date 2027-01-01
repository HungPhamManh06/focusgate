"use client";

import { useSyncExternalStore } from "react";
import { newRest, secondsRemaining, toggleRest, type Rest } from "@/lib/domain/rest";

export const BREAK_AUTOSTART_STORAGE_KEY = "focusgate:auto-start-break";
export const BREAK_ACTIVE_ENDS_AT_KEY = "focusgate:break-ends-at";
export const BREAK_START_EVENT = "focusgate:start-break";

type Snapshot = { rest: Rest; left: number } | null;
let current: Snapshot = null;
const events = new Set<() => void>();
function subscribe(cb: () => void) {
  events.add(cb);
  return () => { events.delete(cb); };
}
export function useRest() {
  return useSyncExternalStore(subscribe, () => current, () => null);
}

let storageKey = "";
function publish(rest: Rest | null) {
  current = rest ? { rest, left: secondsRemaining(rest, Date.now()) } : null;
  events.forEach(cb => cb());
}
function save(rest: Rest | null) {
  if (!storageKey) return;
  try {
    if (rest) localStorage.setItem(storageKey, JSON.stringify(rest));
    else localStorage.removeItem(storageKey);
    if (rest && rest.pausedMs === null && rest.endsAt > Date.now())
      localStorage.setItem(BREAK_ACTIVE_ENDS_AT_KEY, String(rest.endsAt));
    else localStorage.removeItem(BREAK_ACTIVE_ENDS_AT_KEY);
  } catch { /* Private mode keeps the timer in memory. */ }
  publish(rest);
  window.dispatchEvent(new Event("focusgate:break-change"));
}
export function pauseOrResume() {
  if (current?.left) save(toggleRest(current.rest, Date.now()));
}
export function clearRest() { save(null); }
export function openRest() { window.dispatchEvent(new Event("focusgate:show-break")); }
export function startRest(minutes: number, endsAt?: number) {
  const next = newRest(minutes, Date.now(), endsAt);
  if (current?.rest.startedAt === next.startedAt) return;
  // A second tab may receive the same server decision after pause or reset.
  if (endsAt !== undefined) {
    try {
      const key = storageKey + ":last-end";
      if (Number(localStorage.getItem(key)) >= endsAt) return;
      localStorage.setItem(key, String(endsAt));
    } catch { /* In-memory duplicate protection above still applies. */ }
  }
  save(next);
  openRest();
}

// The layout owns the timer. Cards and the Island only subscribe.
export function mountRest(owner: string) {
  storageKey = "focusgate:rest:" + owner;
  function restore() {
    try {
      const rest: Rest | null = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (rest && Number.isFinite(rest.endsAt) && Number.isFinite(rest.startedAt) &&
          Number.isFinite(rest.duration) && rest.duration > 0 && rest.duration <= 1800 &&
          (rest.pausedMs === null || Number.isFinite(rest.pausedMs)) &&
          (rest.pausedMs !== null || rest.endsAt > Date.now() - 60000)) {
        publish(rest);
      } else publish(null);
    } catch { /* Private mode */ }
  }
  function storage(e: StorageEvent) {
    if (!e.key || e.key === storageKey) restore();
  }
  function start(e: Event) {
    const request = (e as CustomEvent<{ minutes?: number; endsAt?: number }>).detail;
    try { sessionStorage.removeItem(BREAK_AUTOSTART_STORAGE_KEY); } catch {}
    startRest(request?.minutes ?? 5, request?.endsAt);
  }
  restore();
  try {
    const pending = JSON.parse(sessionStorage.getItem(BREAK_AUTOSTART_STORAGE_KEY) || "null");
    sessionStorage.removeItem(BREAK_AUTOSTART_STORAGE_KEY);
    if (pending && Number.isFinite(pending.requestedAt) && Date.now() - pending.requestedAt < 15000 && !current) {
      const rest = newRest(pending.minutes, pending.requestedAt);
      startRest(pending.minutes, rest.endsAt);
    }
  } catch {}
  window.addEventListener("storage", storage);
  window.addEventListener(BREAK_START_EVENT, start);
  return () => {
    window.removeEventListener("storage", storage);
    window.removeEventListener(BREAK_START_EVENT, start);
    storageKey = "";
    publish(null);
  };
}

export function tickRest() {
  if (!current?.left || current.rest.pausedMs !== null) return;
  const left = secondsRemaining(current.rest, Date.now());
  if (left === current.left) return;
  if (!left) {
    try {
      if (Number(localStorage.getItem(BREAK_ACTIVE_ENDS_AT_KEY)) === current.rest.endsAt)
        localStorage.removeItem(BREAK_ACTIVE_ENDS_AT_KEY);
    } catch {}
  }
  publish(current.rest);
  return !left;
}

export function restClock(left: number) {
  return String(Math.floor(left / 60)).padStart(2, "0") + ":" + String(left % 60).padStart(2, "0");
}
