"use server";

import { revalidatePath } from "next/cache";
import {
  MotivationError,
  archiveMotivationItem,
  getMotivationNudge,
  getMotivationStation,
  markMotivationViewed,
  randomMotivationItem,
  setMotivationNudge,
  setMotivationPinned,
  upsertMotivationItem,
  type MotivationErrorCode,
  type MotivationQuery,
  type UpsertMotivationInput,
} from "@/lib/data/motivation";
import {
  motivationErrorMessage,
  validateMotivationInput,
  type MotivationItem,
  type MotivationKind,
  type MotivationNudge,
  type MotivationSnapshot,
} from "@/lib/domain/motivation-station";
import { revalidateWorkspace } from "./shared";

export type MotivationActionResult =
  | { ok: true; snapshot: MotivationSnapshot; item?: MotivationItem; locale: "vi" | "en" }
  | { ok: false; error: string; code?: MotivationErrorCode };

export type MotivationNudgeResult =
  | { ok: true; nudge: MotivationNudge }
  | { ok: false; error: string; code?: MotivationErrorCode };

export type MotivationRandomResult =
  | { ok: true; item: MotivationItem | null }
  | { ok: false; error: string; code?: MotivationErrorCode };

function toFailure(error: unknown): { ok: false; error: string; code?: MotivationErrorCode } {
  if (error instanceof MotivationError) {
    return { ok: false, error: error.message, code: error.code };
  }
  const message = error instanceof Error ? error.message : String(error);
  return { ok: false, error: message.split("\n")[0] ?? "Motivation request failed" };
}

function touchStation(): void {
  revalidateWorkspace();
  revalidatePath("/motivation");
}

export async function motivationLoadAction(
  options?: MotivationQuery,
): Promise<MotivationActionResult> {
  try {
    return { ok: true, snapshot: await getMotivationStation(options ?? {}), locale: "vi" };
  } catch (error) {
    return toFailure(error);
  }
}

export async function motivationUpsertAction(
  input: UpsertMotivationInput & { isVi?: boolean },
): Promise<MotivationActionResult> {
  const isVi = input.isVi !== false;
  const problem = validateMotivationInput({
    title: input.title,
    url: input.url ?? null,
    storagePath: input.storagePath ?? null,
    note: input.note ?? null,
    tags: input.tags ?? [],
    kind: input.kind ?? null,
    provider: input.provider ?? null,
  });
  if (problem) {
    return { ok: false, error: motivationErrorMessage(problem, isVi), code: problem };
  }

  try {
    const { snapshot, item } = await upsertMotivationItem({
      id: input.id ?? null,
      title: input.title.trim(),
      url: input.url ?? null,
      storagePath: input.storagePath ?? null,
      kind: input.kind ?? null,
      provider: input.provider ?? null,
      note: input.note ?? null,
      tags: input.tags ?? [],
      pinned: input.pinned ?? null,
    });
    touchStation();
    return { ok: true, snapshot, item, locale: isVi ? "vi" : "en" };
  } catch (error) {
    return toFailure(error);
  }
}

export async function motivationArchiveAction(
  id: string,
  archived = true,
): Promise<MotivationActionResult> {
  try {
    const snapshot = await archiveMotivationItem(id, archived);
    touchStation();
    return { ok: true, snapshot, locale: "vi" };
  } catch (error) {
    return toFailure(error);
  }
}

export async function motivationPinAction(id: string, pinned: boolean): Promise<MotivationActionResult> {
  try {
    const snapshot = await setMotivationPinned(id, pinned);
    touchStation();
    return { ok: true, snapshot, locale: "vi" };
  } catch (error) {
    return toFailure(error);
  }
}

export async function motivationViewedAction(
  id: string,
): Promise<MotivationActionResult & { viewCount?: number }> {
  try {
    const { snapshot, viewCount } = await markMotivationViewed(id);
    return { ok: true, snapshot, locale: "vi", viewCount };
  } catch (error) {
    return toFailure(error);
  }
}

export async function motivationRandomAction(
  kind?: MotivationKind | null,
): Promise<MotivationRandomResult> {
  try {
    return { ok: true, item: await randomMotivationItem(kind ?? null) };
  } catch (error) {
    return toFailure(error);
  }
}

export async function motivationNudgeAction(): Promise<MotivationNudgeResult> {
  try {
    return { ok: true, nudge: await getMotivationNudge() };
  } catch (error) {
    return toFailure(error);
  }
}

export async function motivationSetNudgeAction(enabled: boolean): Promise<MotivationActionResult> {
  try {
    const { snapshot } = await setMotivationNudge(enabled);
    touchStation();
    return { ok: true, snapshot, locale: "vi" };
  } catch (error) {
    return toFailure(error);
  }
}
