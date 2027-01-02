export type FocusSessionSnapshot = {
  id: string;
  status: string;
  mode?: string;
  sessionType?: string;
  startedAt: string;
  pausedAt?: string | null;
  pausedSeconds?: number;
  taskId?: string | null;
  taskTitle?: string | null;
  plannedMinutes: number;
};

export function focusSyncDelay(active: boolean, failed: boolean): number {
  // Session changes are broadcast immediately between tabs. Poll less often
  // for cross-device changes so idle app tabs do not keep invoking a function.
  return failed ? 300_000 : active ? 30_000 : 120_000;
}

export function focusSessionSignature(session: FocusSessionSnapshot | null): string {
  return session
    ? JSON.stringify([session.id, session.status, session.mode, session.sessionType, session.startedAt,
        session.pausedAt, session.pausedSeconds, session.taskId, session.taskTitle, session.plannedMinutes])
    : "idle";
}
