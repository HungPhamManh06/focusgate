/**
 * Focus Relay and Effort Recap domain helpers.
 *
 * The database stays the source of truth for session verification, credited
 * minutes, task completion, XP and rank. These helpers only turn that server
 * state into explicit next-step choices.
 */

export interface FocusRelayTaskInfo {
  id: string;
  title: string;
  /** Verified credited focus for this task (server focus_sessions rows). */
  focusDone: number;
  /** Focus requirement snapshot for the task/plan. */
  focusRequired: number;
  isCompleted: boolean;
  inTodayPlan: boolean;
}

export interface FocusRelayQueueTask {
  id: string;
  title: string;
  requiredFocusMinutes: number;
  inTodayPlan: boolean;
}

export interface FocusRelayState {
  sessionId: string;
  sessionIsValid: boolean;
  sessionCreditedMinutes: number;
  sessionActiveSeconds: number;
  minValidMinutes: number;
  currentTask: FocusRelayTaskInfo | null;
  nextTask: FocusRelayQueueTask | null;
}

export interface EffortRecap {
  taskId: string;
  taskTitle: string;
  focusDone: number;
  focusRequired: number;
  remainingMinutes: number;
  percent: number;
  resumeMinutes: number;
  sessionCreditedMinutes: number;
}

export interface FocusRelayAction {
  taskId: string;
  taskTitle: string;
  minutes: number;
}

export interface FocusRelayViewModel {
  shortBlockMinutes: number;
  nextBlockMinutes: number;
  breakMinutes: number;
  currentAction: FocusRelayAction | null;
  nextAction: FocusRelayAction | null;
  effortRecap: EffortRecap | null;
}

export const FOCUS_RELAY_SHORT_BLOCK_MINUTES = 10;
export const FOCUS_RELAY_NEXT_BLOCK_MINUTES = 25;
export const FOCUS_RELAY_BREAK_MINUTES = 5;

/**
 * Picks a planned block that can meet the session's minimum valid threshold.
 * Credit is capped at 2x planned minutes, so the block must be at least
 * ceil(minValid / 2). Never returns less than the requested base duration.
 */
export function getRelayBlockMinutes(
  minValidMinutes: number,
  baseMinutes: number,
): number {
  const safeMinValid = Math.max(1, Math.round(minValidMinutes || 1));
  const safeBase = Math.max(1, Math.round(baseMinutes || 1));
  return Math.max(safeBase, Math.ceil(safeMinValid / 2));
}

/**
 * Effort recap appears only when a linked task is still open and has partial
 * verified progress: at least 1 credited minute, below its focus requirement.
 * It never changes credit, reward, completion or rank rules.
 */
export function buildEffortRecap(
  state: FocusRelayState | null,
): EffortRecap | null {
  if (!state?.currentTask) return null;
  const task = state.currentTask;
  if (task.isCompleted) return null;
  if (task.focusRequired <= 0) return null;
  const focusDone = Math.max(0, Math.floor(task.focusDone));
  const focusRequired = Math.max(0, Math.floor(task.focusRequired));
  if (focusDone <= 0 || focusDone >= focusRequired) return null;

  return {
    taskId: task.id,
    taskTitle: task.title,
    focusDone,
    focusRequired,
    remainingMinutes: focusRequired - focusDone,
    percent: Math.min(100, Math.round((focusDone / focusRequired) * 100)),
    resumeMinutes: getRelayBlockMinutes(
      state.minValidMinutes,
      FOCUS_RELAY_SHORT_BLOCK_MINUTES,
    ),
    sessionCreditedMinutes: Math.max(0, state.sessionCreditedMinutes),
  };
}

export function buildFocusRelayViewModel(
  state: FocusRelayState | null,
): FocusRelayViewModel | null {
  if (!state) return null;
  const shortBlockMinutes = getRelayBlockMinutes(
    state.minValidMinutes,
    FOCUS_RELAY_SHORT_BLOCK_MINUTES,
  );
  const nextBlockMinutes = getRelayBlockMinutes(
    state.minValidMinutes,
    FOCUS_RELAY_NEXT_BLOCK_MINUTES,
  );

  const currentAction =
    state.currentTask && !state.currentTask.isCompleted
      ? {
          taskId: state.currentTask.id,
          taskTitle: state.currentTask.title,
          minutes: shortBlockMinutes,
        }
      : null;

  const nextAction =
    state.nextTask && state.nextTask.id !== state.currentTask?.id
      ? {
          taskId: state.nextTask.id,
          taskTitle: state.nextTask.title,
          minutes: nextBlockMinutes,
        }
      : null;

  return {
    shortBlockMinutes,
    nextBlockMinutes,
    breakMinutes: FOCUS_RELAY_BREAK_MINUTES,
    currentAction,
    nextAction,
    effortRecap: buildEffortRecap(state),
  };
}
