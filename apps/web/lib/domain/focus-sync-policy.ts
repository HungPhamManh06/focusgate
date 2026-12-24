export type FocusSessionSnapshot = {
  id: string;
  status: string;
  mode?: string;
  startedAt: string;
  pausedAt?: string | null;
  pausedSeconds?: number;
  taskTitle?: string | null;
  plannedMinutes: number;
};

export function focusSyncDelay(active: boolean, failed: boolean): number {
  return failed ? 120_000 : active ? 15_000 : 60_000;
}

export function focusSessionSignature(session: FocusSessionSnapshot | null): string {
  return session
    ? JSON.stringify([session.id, session.status, session.mode, session.startedAt,
        session.pausedAt, session.pausedSeconds, session.taskTitle, session.plannedMinutes])
    : "idle";
}
