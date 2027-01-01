import type { FocusSessionSnapshot } from "./focus-sync-policy";

export function deadline(s: FocusSessionSnapshot) {
  if (s.mode === "open_ended" || !(s.plannedMinutes > 0)) return null;
  const due =
    Date.parse(s.startedAt) +
    (s.plannedMinutes * 60 + (s.pausedSeconds ?? 0)) * 1000;
  if (!Number.isFinite(due)) return null;
  if (
    s.status === "paused" &&
    (!s.pausedAt || !(Date.parse(s.pausedAt) >= due))
  )
    return null;
  return due;
}
export function alarmGain(ringing: boolean) {
  return ringing ? 0.2 : 1;
}
export function nextCheck(due: number, now: number, confirmed: boolean) {
  const left = due + 30000 - now;
  return confirmed ? 5000 : left > 0 ? Math.min(left, 5000) : 3000;
}
