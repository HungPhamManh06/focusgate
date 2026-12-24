"use client";

import { useSyncExternalStore } from "react";

export const LIVE_SYNC_CHANNEL = "focusgate-live-sync";
const LOCAL_SYNC_EVENT = "focusgate:focus-session-sync";

import { focusSessionSignature, focusSyncDelay, type FocusSessionSnapshot } from "../domain/focus-sync-policy";
export type { FocusSessionSnapshot } from "../domain/focus-sync-policy";

const MIN_RESUME_FETCH_MS = 5_000;

let snapshot: FocusSessionSnapshot | null | undefined;
let signature: string | undefined;
let timer: number | undefined;
let inFlight = false;
let requestedAgain = false;
let lastAttemptAt = 0;
let failed = false;
let channel: BroadcastChannel | null = null;
const listeners = new Set<() => void>();

function schedule() {
  if (timer !== undefined) window.clearTimeout(timer);
  timer = undefined;
  if (!listeners.size || document.hidden || !navigator.onLine) return;
  const delay = focusSyncDelay(Boolean(snapshot), failed);
  timer = window.setTimeout(() => void load(), delay);
}

async function load(force = false) {
  if (!listeners.size || document.hidden || !navigator.onLine) return;
  if (inFlight) {
    if (force) requestedAgain = true;
    return;
  }
  if (!force && Date.now() - lastAttemptAt < MIN_RESUME_FETCH_MS) {
    schedule();
    return;
  }
  inFlight = true;
  lastAttemptAt = Date.now();
  try {
    const response = await fetch("/api/agent/focus-session", { cache: "no-store" });
    if (!response.ok) {
      failed = true;
      return;
    }
    const data = (await response.json()) as { active: boolean; session?: FocusSessionSnapshot | null };
    const session = data.active ? data.session ?? null : null;
    // The response also contains clock values that change on every request.
    const nextSignature = focusSessionSignature(session);
    failed = false;
    if (signature !== nextSignature) {
      signature = nextSignature;
      snapshot = session;
      listeners.forEach((listener) => listener());
    }
  } catch {
    failed = true;
  } finally {
    inFlight = false;
    if (requestedAgain) {
      requestedAgain = false;
      void load(true);
    } else {
      schedule();
    }
  }
}

function onVisible() {
  if (document.hidden) {
    if (timer !== undefined) window.clearTimeout(timer);
    timer = undefined;
  } else {
    void load();
  }
}

function onSync() { void load(true); }

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    window.addEventListener("online", onVisible);
    window.addEventListener(LOCAL_SYNC_EVENT, onSync);
    if (typeof BroadcastChannel !== "undefined") {
      try {
        channel = new BroadcastChannel(LIVE_SYNC_CHANNEL);
        channel.onmessage = onSync;
      } catch { channel = null; }
    }
    void load();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size) return;
    if (timer !== undefined) window.clearTimeout(timer);
    timer = undefined;
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("focus", onVisible);
    window.removeEventListener("online", onVisible);
    window.removeEventListener(LOCAL_SYNC_EVENT, onSync);
    channel?.close();
    channel = null;
    snapshot = undefined;
    signature = undefined;
    lastAttemptAt = 0;
  };
}

const getSnapshot = () => snapshot;
const getServerSnapshot = () => undefined;

export function useFocusSessionSnapshot() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function broadcastFocusGateSync() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(LOCAL_SYNC_EVENT));
  if (typeof BroadcastChannel === "undefined") return;
  try {
    const channel = new BroadcastChannel(LIVE_SYNC_CHANNEL);
    channel.postMessage({ ts: Date.now() });
    channel.close();
  } catch { /* BroadcastChannel is optional. */ }
}
