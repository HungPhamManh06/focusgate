export const MOOD_RECOVERY_ANALYTICS_EVENTS = [
  "mood_recovery_impression",
  "mood_recovery_open",
  "random_restart_spin",
  "random_challenge_selected",
  "random_challenge_started",
  "random_challenge_completed",
  "random_challenge_skipped",
  "mood_recovery_dismissed",
  "mood_recovery_return_to_task",
  "mood_recovery_focus_started",
] as const;

export type MoodRecoveryAnalyticsEventName =
  (typeof MOOD_RECOVERY_ANALYTICS_EVENTS)[number];

/**
 * Only non-sensitive product metadata is accepted. Task titles, descriptions,
 * notes, and account identifiers must never be attached here.
 */
export interface MoodRecoveryAnalyticsProps {
  source?: string;
  challengeId?: string;
  category?: string;
  destination?: "task" | "dashboard";
  timeToReturnMs?: number;
}

export interface TrackedMoodRecoveryEvent {
  name: MoodRecoveryAnalyticsEventName;
  atMs: number;
  props: MoodRecoveryAnalyticsProps;
}

export const MOOD_RECOVERY_ANALYTICS_EVENT = "focusgate:mood-recovery-analytics";
export const MOOD_RECOVERY_ANALYTICS_STORAGE_KEY =
  "focusgate:mood-recovery:analytics:v1";
const MAX_STORED_EVENTS = 100;

function isTrackedEvent(value: unknown): value is TrackedMoodRecoveryEvent {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.name === "string" &&
    (MOOD_RECOVERY_ANALYTICS_EVENTS as readonly string[]).includes(record.name) &&
    typeof record.atMs === "number" &&
    Number.isFinite(record.atMs) &&
    Boolean(record.props) &&
    typeof record.props === "object" &&
    !Array.isArray(record.props)
  );
}

export function readMoodRecoveryEvents(): TrackedMoodRecoveryEvent[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(
      MOOD_RECOVERY_ANALYTICS_STORAGE_KEY,
    );
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isTrackedEvent);
  } catch {
    return [];
  }
}

/**
 * Analytics adapter for the current repository, which has no analytics SDK.
 * It emits one DOM event (for a host listener to forward) and keeps a small
 * local ring buffer so the product metrics can be inspected without adding a
 * network dependency or a second backend.
 */
export function trackMoodRecoveryEvent(
  name: MoodRecoveryAnalyticsEventName,
  props: MoodRecoveryAnalyticsProps = {},
): void {
  if (typeof window === "undefined") return;
  const event: TrackedMoodRecoveryEvent = {
    name,
    atMs: Date.now(),
    props: cleanProps(props),
  };
  try {
    window.dispatchEvent(
      new CustomEvent<TrackedMoodRecoveryEvent>(MOOD_RECOVERY_ANALYTICS_EVENT, {
        detail: event,
      }),
    );
  } catch {
    // Ignore event dispatch failures.
  }
  try {
    const next = [...readMoodRecoveryEvents(), event].slice(-MAX_STORED_EVENTS);
    window.localStorage.setItem(
      MOOD_RECOVERY_ANALYTICS_STORAGE_KEY,
      JSON.stringify(next),
    );
  } catch {
    // Analytics must never break the recovery flow.
  }
}

function cleanProps(
  props: MoodRecoveryAnalyticsProps,
): MoodRecoveryAnalyticsProps {
  const clean: MoodRecoveryAnalyticsProps = {};
  if (typeof props.source === "string") clean.source = props.source.slice(0, 40);
  if (typeof props.challengeId === "string") {
    clean.challengeId = props.challengeId.slice(0, 60);
  }
  if (typeof props.category === "string") {
    clean.category = props.category.slice(0, 30);
  }
  if (props.destination === "task" || props.destination === "dashboard") {
    clean.destination = props.destination;
  }
  if (
    typeof props.timeToReturnMs === "number" &&
    Number.isFinite(props.timeToReturnMs) &&
    props.timeToReturnMs >= 0
  ) {
    clean.timeToReturnMs = Math.round(props.timeToReturnMs);
  }
  return clean;
}

export interface MoodRecoveryMetricsSummary {
  impressions: number;
  opens: number;
  spins: number;
  selected: number;
  started: number;
  completed: number;
  skipped: number;
  dismissed: number;
  returnedToTask: number;
  focusStarted: number;
  /**
   * Opens divided by impressions. It can exceed 1 when one browser session
   * opens the hub several times after a single impression.
   */
  recoveryOpenRate: number | null;
  /** Completed challenges divided by challenges the user started. */
  challengeCompletionRate: number | null;
  /** Return-to-task actions divided by completed challenges. */
  returnToTaskRate: number | null;
  /** Average ms between challenge completion and returning to work. */
  averageTimeToReturnMs: number | null;
  /** Focus sessions started from a recovery handoff divided by returns. */
  focusRestartRate: number | null;
}

export function summarizeMoodRecoveryMetrics(
  events: readonly TrackedMoodRecoveryEvent[],
): MoodRecoveryMetricsSummary {
  const count = (name: MoodRecoveryAnalyticsEventName) =>
    events.filter((event) => event.name === name).length;

  const impressions = count("mood_recovery_impression");
  const opens = count("mood_recovery_open");
  const spins = count("random_restart_spin");
  const selected = count("random_challenge_selected");
  const started = count("random_challenge_started");
  const completed = count("random_challenge_completed");
  const skipped = count("random_challenge_skipped");
  const dismissed = count("mood_recovery_dismissed");
  const returnedToTask = count("mood_recovery_return_to_task");
  const focusStarted = count("mood_recovery_focus_started");

  const returnDurations = events
    .filter(
      (event) =>
        event.name === "mood_recovery_return_to_task" &&
        typeof event.props.timeToReturnMs === "number",
    )
    .map((event) => event.props.timeToReturnMs as number);
  const averageTimeToReturnMs =
    returnDurations.length > 0
      ? Math.round(
          returnDurations.reduce((sum, value) => sum + value, 0) /
            returnDurations.length,
        )
      : null;

  const ratio = (numerator: number, denominator: number): number | null =>
    denominator > 0 ? Math.round((numerator / denominator) * 1000) / 1000 : null;

  return {
    impressions,
    opens,
    spins,
    selected,
    started,
    completed,
    skipped,
    dismissed,
    returnedToTask,
    focusStarted,
    recoveryOpenRate: ratio(opens, impressions),
    challengeCompletionRate: ratio(completed, started),
    returnToTaskRate: ratio(returnedToTask, completed),
    averageTimeToReturnMs,
    focusRestartRate: ratio(focusStarted, returnedToTask),
  };
}
