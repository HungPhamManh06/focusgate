/**
 * "Hũ Chiến Thắng" / Victory Jar pure rules.
 *
 * A private jar of small wins. Validation mirrors migration 0048, while the
 * database RPC remains authoritative for scoping, random draws and draw counts.
 */

export const VICTORY_NOTE_BODY_MAX = 280;

export interface VictoryNote {
  id: string;
  body: string;
  isPinned: boolean;
  drawCount: number;
  lastDrawnAt: string | null;
  createdAt: string;
}

export type VictoryNoteValidationErrorCode = "empty" | "too_long";

export type VictoryNoteValidationResult =
  | { ok: true; body: string }
  | { ok: false; code: VictoryNoteValidationErrorCode };

export function normalizeVictoryNoteBody(raw: string): string {
  return typeof raw === "string" ? raw.trim() : "";
}

export function validateVictoryNoteBody(raw: string): VictoryNoteValidationResult {
  const body = normalizeVictoryNoteBody(raw);
  if (body.length < 1) return { ok: false, code: "empty" };
  if (body.length > VICTORY_NOTE_BODY_MAX) return { ok: false, code: "too_long" };
  return { ok: true, body };
}

export function victoryNoteValidationMessage(
  code: VictoryNoteValidationErrorCode,
  locale: "en" | "vi",
): string {
  if (code === "empty") {
    return locale === "vi"
      ? "Hãy viết một điều nhỏ bạn vừa làm được."
      : "Write down one small win you just had.";
  }
  return locale === "vi"
    ? `Mỗi ghi chú ngắn gọn trong vòng ${VICTORY_NOTE_BODY_MAX} ký tự.`
    : `Keep each note within ${VICTORY_NOTE_BODY_MAX} characters.`;
}

function timestampValue(value: string): number {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Pinned notes first, then newest first, then id descending as a stable tie-breaker. */
export function sortVictoryNotes(notes: ReadonlyArray<VictoryNote>): VictoryNote[] {
  return [...notes].sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    const timeDiff = timestampValue(b.createdAt) - timestampValue(a.createdAt);
    if (timeDiff !== 0) return timeDiff;
    return b.id.localeCompare(a.id);
  });
}

export function orderVictoryNotesWith(notes: ReadonlyArray<VictoryNote>, next: VictoryNote): VictoryNote[] {
  const exists = notes.some((note) => note.id === next.id);
  const merged = exists ? notes.map((note) => (note.id === next.id ? next : note)) : [...notes, next];
  return sortVictoryNotes(merged);
}

export function applyVictoryDraw(notes: ReadonlyArray<VictoryNote>, drawn: VictoryNote): VictoryNote[] {
  return orderVictoryNotesWith(notes, drawn);
}

/**
 * Mirrors the server's draw rule: if more than one note exists, skip the note
 * with the latest `lastDrawnAt` (which the server just returned last time).
 */
export function pickVictoryNote(
  notes: ReadonlyArray<VictoryNote>,
  random: () => number = Math.random,
): VictoryNote | null {
  if (notes.length === 0) return null;
  let candidates = [...notes];
  if (candidates.length > 1) {
    let lastDrawn: VictoryNote | null = null;
    for (const note of candidates) {
      if (!note.lastDrawnAt) continue;
      if (
        !lastDrawn ||
        timestampValue(note.lastDrawnAt) > timestampValue(lastDrawn.lastDrawnAt ?? "") ||
        (timestampValue(note.lastDrawnAt) === timestampValue(lastDrawn.lastDrawnAt ?? "") &&
          note.id > lastDrawn.id)
      ) {
        lastDrawn = note;
      }
    }
    if (lastDrawn) candidates = candidates.filter((note) => note.id !== lastDrawn.id);
  }
  if (candidates.length === 0) candidates = [...notes];
  const rawIndex = Math.floor(random() * candidates.length);
  const index = Math.min(candidates.length - 1, Math.max(0, Number.isFinite(rawIndex) ? rawIndex : 0));
  return candidates[index] ?? null;
}
