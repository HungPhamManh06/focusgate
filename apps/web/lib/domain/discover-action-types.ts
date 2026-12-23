import type { OpenedTimeCapsule, TimeCapsuleSummary } from "./time-capsule";
import type { VictoryNote } from "./victory-jar";

export interface DiscoverActionFailure {
  ok: false;
  error: string;
  code?: string;
}

export type SimpleDiscoverActionResult = { ok: true } | DiscoverActionFailure;

export type CreateTimeCapsuleActionResult =
  | { ok: true; capsule: TimeCapsuleSummary }
  | DiscoverActionFailure;

export type OpenTimeCapsuleActionResult =
  | { ok: true; capsule: OpenedTimeCapsule }
  | DiscoverActionFailure;

export type AddVictoryNoteActionResult =
  | { ok: true; note: VictoryNote }
  | DiscoverActionFailure;

export type DrawVictoryNoteActionResult =
  | { ok: true; note: VictoryNote | null }
  | DiscoverActionFailure;

export type ToggleVictoryPinActionResult =
  | { ok: true; note: VictoryNote }
  | DiscoverActionFailure;
