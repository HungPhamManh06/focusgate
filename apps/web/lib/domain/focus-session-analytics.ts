import { isFocusSessionType, type FocusSessionType } from "./focus-tracking.ts";

export const FOCUS_SESSION_ANALYTICS_EVENT = "focusgate:focus-session-analytics";
export const FOCUS_SESSION_ANALYTICS_STORAGE_KEY =
  "focusgate:focus-session-analytics:v1";

export const FOCUS_SESSION_ANALYTICS_EVENTS = [
  "focus_session_started",
  "focus_session_paused",
  "focus_session_resumed",
  "focus_session_completed",
  "focus_session_abandoned",
  "micro_focus_started",
  "micro_focus_completed",
  "micro_focus_abandoned",
  "momentum_session_started",
  "momentum_session_completed",
  "momentum_level_up",
  "momentum_chain_finished",
  "momentum_chain_stopped",
  "mood_recovery_to_micro_focus",
] as const;

export type FocusSessionAnalyticsEventName =
  (typeof FOCUS_SESSION_ANALYTICS_EVENTS)[number];

export type FocusSessionAnalyticsSource =
  | "focus_mode"
  | "mood_recovery_quick_focus"
  | "focus_2m"
  | "micro_focus"
  | "momentum_focus"
  | "momentum_ladder"
  | "mood_recovery"
  | "random_restart_complete";

export const FOCUS_SESSION_ANALYTICS_OUTCOMES = [
  "started",
  "paused",
  "resumed",
  "completed",
  "abandoned",
  "level_up",
  "chain_finished",
  "chain_stopped",
  "handoff",
  "returned_to_task",
] as const;

export type FocusSessionAnalyticsOutcome =
  (typeof FOCUS_SESSION_ANALYTICS_OUTCOMES)[number];

export interface FocusSessionAnalyticsProps {
  source: FocusSessionAnalyticsSource;
  sessionType: FocusSessionType;
  sessionId?: string;
  /** Planned duration of the session, in minutes. */
  plannedMinutes?: number;
  /** Actual active duration recorded by the server, in seconds. */
  activeSeconds?: number;
  /** Next ladder stage in minutes, when the user moves to it. */
  nextPlannedMinutes?: number | null;
  /** Outcome or transition label. Never task content. */
  outcome?: FocusSessionAnalyticsOutcome;
}

export interface TrackedFocusSessionEvent {
  name: FocusSessionAnalyticsEventName;
  atMs: number;
  props: FocusSessionAnalyticsProps;
}

const MAX_STORED_EVENTS = 100;

function sanitizeProps(props: FocusSessionAnalyticsProps): FocusSessionAnalyticsProps {
  const clean: FocusSessionAnalyticsProps = {
    source: props.source,
    sessionType: isFocusSessionType(props.sessionType)
      ? props.sessionType
      : "standard_focus",
  };
  if (typeof props.sessionId === "string" && props.sessionId.length <= 80) {
    clean.sessionId = props.sessionId;
  }
  if (typeof props.activeSeconds === "number" && Number.isFinite(props.activeSeconds)) {
    clean.activeSeconds = Math.max(0, Math.floor(props.activeSeconds));
  }
  if (typeof props.plannedMinutes === "number" && Number.isFinite(props.plannedMinutes)) {
    const planned = Math.min(600, Math.max(1, Math.round(props.plannedMinutes)));
    clean.plannedMinutes = planned;
  }
  if (props.nextPlannedMinutes === null) {
    clean.nextPlannedMinutes = null;
  } else if (
    typeof props.nextPlannedMinutes === "number" &&
    Number.isFinite(props.nextPlannedMinutes)
  ) {
    clean.nextPlannedMinutes = Math.min(
      600,
      Math.max(1, Math.round(props.nextPlannedMinutes)),
    );
  }
  if (
    typeof props.outcome === "string" &&
    (FOCUS_SESSION_ANALYTICS_OUTCOMES as readonly string[]).includes(props.outcome)
  ) {
    clean.outcome = props.outcome;
  }
  return clean;
}

/**
 * Lightweight analytics adapter: DOM event + bounded local ring buffer.
 * Only metadata is recorded; task titles and other private content are never sent.
 */
export function trackFocusSessionEvent(
  name: FocusSessionAnalyticsEventName,
  props: FocusSessionAnalyticsProps,
): void {
  if (typeof window === "undefined") return;
  const event: TrackedFocusSessionEvent = {
    name,
    atMs: Date.now(),
    props: sanitizeProps(props),
  };
  try {
    window.dispatchEvent(
      new CustomEvent(FOCUS_SESSION_ANALYTICS_EVENT, { detail: event }),
    );
  } catch {
    // Event dispatch must never break focus flows.
  }
  try {
    const raw = window.localStorage.getItem(FOCUS_SESSION_ANALYTICS_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    const existing = Array.isArray(parsed)
      ? parsed.filter(
          (item): item is TrackedFocusSessionEvent =>
            Boolean(item) &&
            typeof item === "object" &&
            typeof (item as { name?: unknown }).name === "string",
        )
      : [];
    window.localStorage.setItem(
      FOCUS_SESSION_ANALYTICS_STORAGE_KEY,
      JSON.stringify([...existing, event].slice(-MAX_STORED_EVENTS)),
    );
  } catch {
    // Storage may be blocked; the DOM event above still works.
  }
}
