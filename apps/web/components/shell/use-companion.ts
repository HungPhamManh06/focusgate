"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { alarmClient } from "@/lib/client/focus-chime";
import type { CompanionPrefs, CompanionReminder, CompanionState } from "@/lib/domain/companion";
import { allowReminder } from "./companion-policy";

export async function companionRequest<T>(body: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const response = await fetch("/api/agent/companion", {
    method: "POST",
    cache: "no-store",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

// The island and Studio live outside the drawer. Only surface flags are shared.
let disabled: string[] = [];
function subscribe(notify: () => void) {
  window.addEventListener("focusgate:companion-surfaces", notify);
  return () => window.removeEventListener("focusgate:companion-surfaces", notify);
}
export function useCompanionSurface(surface: string) {
  return useSyncExternalStore(
    subscribe,
    () => !disabled.includes(surface),
    () => true,
  );
}

export function useCompanion(vi: boolean, privateMode: boolean, occupied: boolean, open: boolean) {
  const [state, set] = useState<CompanionState>();
  const [error, fail] = useState(false);
  const [changing, pending] = useState(false);
  const [reminder, remind] = useState<CompanionReminder>();
  const ticket = useRef(0);
  const lastPulse = useRef(0);
  const reload = useCallback(async () => {
    const seq = ++ticket.current;
    try {
      const next = await companionRequest<CompanionState>({ op: "state" });
      if (seq === ticket.current) {
        set(next);
        fail(false);
      }
    } catch {
      if (seq === ticket.current) fail(true);
    }
  }, []);
  useEffect(() => {
    void reload();
    const refresh = () => {
      if (!document.hidden && !privateMode) void reload();
    };
    document.addEventListener("visibilitychange", refresh);
    return () => {
      ++ticket.current;
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [reload, privateMode, open]);

  async function update(change: Record<string, unknown>) {
    if (changing || !state) return false;
    pending(true);
    ++ticket.current;
    try {
      const next = await companionRequest<CompanionState>({ ...change, epoch: state.epoch });
      ++ticket.current;
      set(next);
      fail(false);
      return true;
    } catch {
      await reload();
      fail(true);
      return false;
    } finally {
      pending(false);
    }
  }

  const prefs = state?.prefs;
  useEffect(() => {
    disabled = prefs?.disabled ?? [];
    window.dispatchEvent(new Event("focusgate:companion-surfaces"));
    return () => {
      disabled = [];
    };
  }, [prefs]);

  useEffect(() => {
    const allowed = () =>
      !document.hidden &&
      document.hasFocus() &&
      !document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]') &&
      allowReminder(prefs, new Date().getHours(), occupied || open, privateMode);
    if (occupied || open || privateMode || prefs?.disabled.includes("mascot")) remind(undefined);
    if (!prefs || occupied || open || privateMode) return;
    const controller = new AbortController();
    function pulse(event: Event) {
      const now = Date.now();
      if (!event.isTrusted || now - lastPulse.current < 120_000 || !allowed()) return;
      lastPulse.current = now;
      void companionRequest<{ reminder?: CompanionReminder; prefs?: CompanionPrefs }>(
        {
          op: "pulse",
          platform: "web",
          clientId: alarmClient(),
          locale: vi ? "vi" : "en",
          activeAt: now,
        },
        controller.signal,
      )
        .then((result) => {
          if (controller.signal.aborted) return;
          if (result.prefs && JSON.stringify(result.prefs) !== JSON.stringify(prefs)) void reload();
          if (result.reminder && allowed() && !result.prefs?.disabled.includes("mascot"))
            remind(result.reminder);
        })
        .catch(() => {
          /* A reminder should never interrupt offline work. */
        });
    }
    window.addEventListener("pointerdown", pulse);
    window.addEventListener("keydown", pulse);
    return () => {
      controller.abort();
      window.removeEventListener("pointerdown", pulse);
      window.removeEventListener("keydown", pulse);
    };
  }, [occupied, open, privateMode, prefs, reload, vi]);

  function feedback(choice: "dismiss" | "later" | "open") {
    if (!reminder) return;
    remind(undefined);
    void companionRequest({ op: "feedback", id: reminder.id, choice, clientId: alarmClient() }).catch(
      () => {},
    );
  }

  return { state, prefs, changing, update, reload, error, reminder, feedback };
}

export type Companion = ReturnType<typeof useCompanion>;
