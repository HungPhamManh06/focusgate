export type Rest = {
  startedAt: number;
  duration: number;
  endsAt: number;
  pausedMs: number | null;
};

export function newRest(minutes: number, now: number, endsAt?: number): Rest {
  const duration = (Number.isFinite(minutes) && minutes >= 1 && minutes <= 30 ? Math.round(minutes) : 5) * 60;
  const end = typeof endsAt === "number" && Number.isFinite(endsAt) ? endsAt : now + duration * 1000;
  return { duration, startedAt: end - duration * 1000, endsAt: end, pausedMs: null };
}

export function secondsRemaining(rest: Rest, now: number) {
  return Math.min(rest.duration, Math.max(0, Math.ceil((rest.pausedMs ?? (rest.endsAt - now)) / 1000)));
}

export function toggleRest(rest: Rest, now: number): Rest {
  if (!secondsRemaining(rest, now)) return rest;
  return rest.pausedMs === null
    ? { ...rest, pausedMs: rest.endsAt - now }
    : { ...rest, endsAt: now + rest.pausedMs, pausedMs: null };
}
