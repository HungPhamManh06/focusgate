import { isFocusSessionType, type FocusSessionType } from "./focus-tracking";

export const FOCUS_SESSION_ANALYTICS_EVENT = "focusgate:focus-session-analytics";
export const FOCUS_SESSION_ANALYTICS_STORAGE_KEY =
  "focusgate:focus-session-analytics:v1";

export const FOCUS_SESSION_ANALYTICS_EVENTS = [
  "focus_session_started",
  "focus_session_paused",
  "focus_session_resumed",
  "focus_session_completed",
  "focus_session_abandoned",
] as const;

export type FocusSessionAnalyticsEventName =
  (typeof FOCUS_SESSION_ANALYTICS_EVENTS)[number];

export type FocusSessionAnalyticsSource =
  | "focus_mode"
  | "mood_recovery_quick_focus"
  | "focus_2m"
  | "micro_focus"
  | "momentum_focus";

export interface FocusSessionAnalyticsProps {
  source: FocusSessionAnalyticsSource;
  sessionType: FocusSessionType;
  sessionId?: string;
  activeSeconds?: number;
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
