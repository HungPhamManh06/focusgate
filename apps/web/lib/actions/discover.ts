"use server";

import { revalidatePath } from "next/cache";
import { isDiscoverUnavailableError } from "@/lib/data/discover-errors";
import { getWorkspace } from "@/lib/data/workspace";
import {
  createTimeCapsule,
  deleteTimeCapsule,
  openTimeCapsule,
} from "@/lib/data/time-capsules";
import {
  addVictoryNote,
  deleteVictoryNote,
  drawVictoryNote,
  toggleVictoryPin,
} from "@/lib/data/victory-jar";
import { localDateInTimezone } from "@/lib/supabase/data-client";
import {
  timeCapsuleValidationMessage,
  validateTimeCapsuleDraft,
  type TimeCapsuleUnlockKind,
} from "@/lib/domain/time-capsule";
import {
  validateVictoryNoteBody,
  victoryNoteValidationMessage,
} from "@/lib/domain/victory-jar";
import type {
  AddVictoryNoteActionResult,
  CreateTimeCapsuleActionResult,
  DrawVictoryNoteActionResult,
  OpenTimeCapsuleActionResult,
  SimpleDiscoverActionResult,
  ToggleVictoryPinActionResult,
} from "@/lib/domain/discover-action-types";

type Locale = "en" | "vi";

function normalizeLocale(locale: unknown): Locale {
  return locale === "vi" ? "vi" : "en";
}

function revalidateDiscover(): void {
  revalidatePath("/discover");
  revalidatePath("/discover/replay");
  revalidatePath("/discover/letters");
  revalidatePath("/discover/jar");
}

function failure(locale: Locale, code: string): { ok: false; error: string; code: string } {
  const copy: Record<string, { en: string; vi: string }> = {
    discover_sync_unavailable: {
      en: "This feature is waiting for database sync. Please try again once the sync finishes.",
      vi: "Tính năng đang chờ đồng bộ cơ sở dữ liệu. Vui lòng thử lại khi đồng bộ hoàn tất.",
    },
    invalid_capsule_body: {
      en: "Letters need between 20 and 1200 characters.",
      vi: "Lá thư cần từ 20 đến 1200 ký tự.",
    },
    invalid_unlock_date: {
      en: "Choose an unlock date after today and within 730 days.",
      vi: "Ngày mở thư phải sau hôm nay và trong vòng 730 ngày.",
    },
    invalid_focus_target: {
      en: "Focus minutes must be between 30 and 5000.",
      vi: "Số phút tập trung phải từ 30 đến 5000.",
    },
    invalid_unlock_condition: {
      en: "A letter can only have one unlock condition.",
      vi: "Mỗi lá thư chỉ dùng một điều kiện mở.",
    },
    invalid_unlock_kind: {
      en: "Choose a valid unlock condition.",
      vi: "Hãy chọn một điều kiện mở thư hợp lệ.",
    },
    time_capsule_locked: {
      en: "This letter is still sealed. Come back when its unlock condition is complete.",
      vi: "Lá thư vẫn đang niêm phong. Hãy quay lại khi điều kiện mở đã hoàn tất.",
    },
    time_capsule_not_found: {
      en: "That letter could not be found.",
      vi: "Không tìm thấy lá thư này.",
    },
    invalid_victory_note_body: {
      en: "Victory notes need between 1 and 280 characters.",
      vi: "Lời ghi nhớ cần từ 1 đến 280 ký tự.",
    },
    victory_note_not_found: {
      en: "That victory note could not be found.",
      vi: "Không tìm thấy ghi chú này.",
    },
    unauthorized: {
      en: "Your session has expired. Please sign in again.",
      vi: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
    },
    generic: {
      en: "Could not complete that action. Please try again.",
      vi: "Không thể hoàn tất thao tác. Vui lòng thử lại.",
    },
  };
  const resolved = copy[code] ?? copy.generic!;
  return { ok: false, code, error: resolved[locale] };
}

function classifyError(error: unknown): string {
  if (isDiscoverUnavailableError(error)) return "discover_sync_unavailable";
  const raw = error instanceof Error ? error.message : String(error);
  const tokens = [
    "invalid_capsule_body",
    "invalid_unlock_kind",
    "invalid_unlock_date",
    "invalid_unlock_condition",
    "invalid_focus_target",
    "time_capsule_locked",
    "time_capsule_not_found",
    "invalid_victory_note_body",
    "victory_note_not_found",
    "not_authenticated",
    "permission denied",
  ];
  for (const token of tokens) {
    if (raw.includes(token)) {
      if (token === "not_authenticated" || token === "permission denied") return "unauthorized";
      return token;
    }
  }
  if (/could not find the function|does not exist|schema cache|42P01|42883|PGRST20[245]/i.test(raw)) {
    return "discover_sync_unavailable";
  }
  return "generic";
}

function reportActionError(scope: string, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[discover] ${scope} failed:`, message);
}

export async function createTimeCapsuleAction(
  input: {
    body: string;
    unlockKind: TimeCapsuleUnlockKind;
    unlockDate?: string | null;
    targetFocusMinutes?: number | null;
  },
  locale: unknown = "en",
): Promise<CreateTimeCapsuleActionResult> {
  const safeLocale = normalizeLocale(locale);
  try {
    const workspace = await getWorkspace();
    const today = localDateInTimezone(workspace.profile.timezone);
    const validated = validateTimeCapsuleDraft(
      {
        body: input.body,
        unlockKind: input.unlockKind,
        unlockDate: input.unlockDate ?? null,
        targetFocusMinutes: input.targetFocusMinutes ?? null,
      },
      today,
    );
    if (!validated.ok) {
      return {
        ok: false,
        code: validated.code,
        error: timeCapsuleValidationMessage(validated.code, safeLocale),
      };
    }
    const capsule = await createTimeCapsule(validated.value);
    revalidateDiscover();
    return { ok: true, capsule };
  } catch (error) {
    reportActionError("createTimeCapsule", error);
    return failure(safeLocale, classifyError(error));
  }
}

export async function openTimeCapsuleAction(
  id: string,
  locale: unknown = "en",
): Promise<OpenTimeCapsuleActionResult> {
  const safeLocale = normalizeLocale(locale);
  if (!id) return failure(safeLocale, "time_capsule_not_found");
  try {
    const capsule = await openTimeCapsule(id);
    revalidateDiscover();
    return { ok: true, capsule };
  } catch (error) {
    reportActionError("openTimeCapsule", error);
    return failure(safeLocale, classifyError(error));
  }
}

export async function deleteTimeCapsuleAction(
  id: string,
  locale: unknown = "en",
): Promise<SimpleDiscoverActionResult> {
  const safeLocale = normalizeLocale(locale);
  if (!id) return failure(safeLocale, "time_capsule_not_found");
  try {
    await deleteTimeCapsule(id);
    revalidateDiscover();
    return { ok: true };
  } catch (error) {
    reportActionError("deleteTimeCapsule", error);
    return failure(safeLocale, classifyError(error));
  }
}

export async function addVictoryNoteAction(
  input: { body: string },
  locale: unknown = "en",
): Promise<AddVictoryNoteActionResult> {
  const safeLocale = normalizeLocale(locale);
  const validated = validateVictoryNoteBody(input?.body ?? "");
  if (!validated.ok) {
    return {
      ok: false,
      code: validated.code,
      error: victoryNoteValidationMessage(validated.code, safeLocale),
    };
  }
  try {
    const note = await addVictoryNote(validated.body);
    revalidateDiscover();
    return { ok: true, note };
  } catch (error) {
    reportActionError("addVictoryNote", error);
    return failure(safeLocale, classifyError(error));
  }
}

export async function drawVictoryNoteAction(
  locale: unknown = "en",
): Promise<DrawVictoryNoteActionResult> {
  const safeLocale = normalizeLocale(locale);
  try {
    const note = await drawVictoryNote();
    revalidateDiscover();
    return { ok: true, note };
  } catch (error) {
    reportActionError("drawVictoryNote", error);
    return failure(safeLocale, classifyError(error));
  }
}

export async function toggleVictoryPinAction(
  id: string,
  locale: unknown = "en",
): Promise<ToggleVictoryPinActionResult> {
  const safeLocale = normalizeLocale(locale);
  if (!id) return failure(safeLocale, "victory_note_not_found");
  try {
    const note = await toggleVictoryPin(id);
    revalidateDiscover();
    return { ok: true, note };
  } catch (error) {
    reportActionError("toggleVictoryPin", error);
    return failure(safeLocale, classifyError(error));
  }
}

export async function deleteVictoryNoteAction(
  id: string,
  locale: unknown = "en",
): Promise<SimpleDiscoverActionResult> {
  const safeLocale = normalizeLocale(locale);
  if (!id) return failure(safeLocale, "victory_note_not_found");
  try {
    await deleteVictoryNote(id);
    revalidateDiscover();
    return { ok: true };
  } catch (error) {
    reportActionError("deleteVictoryNote", error);
    return failure(safeLocale, classifyError(error));
  }
}
