"use client";

import {
  Archive,
  Loader2,
  Pin,
  PinOff,
  Plus,
  Shuffle,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import {
  addVictoryNoteAction,
  deleteVictoryNoteAction,
  drawVictoryNoteAction,
  toggleVictoryPinAction,
} from "@/lib/actions/discover";
import { formatDate } from "@/lib/data/format";
import {
  VICTORY_NOTE_BODY_MAX,
  applyVictoryDraw,
  normalizeVictoryNoteBody,
  orderVictoryNotesWith,
  sortVictoryNotes,
  validateVictoryNoteBody,
  victoryNoteValidationMessage,
  type VictoryNote,
} from "@/lib/domain/victory-jar";
import { cn } from "@/lib/utils";

interface VictoryJarClientProps {
  initialNotes: VictoryNote[];
  locale: "en" | "vi";
  timezone: string;
}

export function VictoryJarClient({
  initialNotes,
  locale,
  timezone,
}: VictoryJarClientProps) {
  const isVi = locale === "vi";
  const toast = useToast();
  const [notes, setNotes] = useState<VictoryNote[]>(() => sortVictoryNotes(initialNotes));
  const [body, setBody] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [drawnNote, setDrawnNote] = useState<VictoryNote | null>(null);
  const [shaking, setShaking] = useState(false);
  const [drawKey, setDrawKey] = useState(0);

  const [adding, startAdd] = useTransition();
  const [drawing, startDraw] = useTransition();
  const [, startPin] = useTransition();
  const [busyNoteId, setBusyNoteId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VictoryNote | null>(null);
  const [deletePending, startDelete] = useTransition();

  const length = normalizeVictoryNoteBody(body).length;
  const pinnedCount = useMemo(() => notes.filter((note) => note.isPinned).length, [notes]);

  function handleAdd() {
    if (adding) return;
    setFormError(null);
    const validated = validateVictoryNoteBody(body);
    if (!validated.ok) {
      setFormError(victoryNoteValidationMessage(validated.code, locale));
      return;
    }
    startAdd(async () => {
      const result = await addVictoryNoteAction({ body: validated.body }, locale);
      if (!result.ok) {
        setFormError(result.error);
        toast.push("error", result.error);
        return;
      }
      setNotes((current) => orderVictoryNotesWith(current, result.note));
      setBody("");
      setFormError(null);
      toast.push(
        "success",
        isVi ? "Đã thả ghi chú vào hũ." : "Note dropped into the jar.",
      );
    });
  }

  function handleDraw() {
    if (drawing) return;
    if (notes.length === 0) return;
    setShaking(true);
    startDraw(async () => {
      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      const [result] = await Promise.all([
        drawVictoryNoteAction(locale),
        new Promise((resolve) => window.setTimeout(resolve, reduced ? 0 : 520)),
      ]);
      setShaking(false);
      setDrawKey((key) => key + 1);
      if (!result.ok) {
        toast.push("error", result.error);
        return;
      }
      if (!result.note) {
        setDrawnNote(null);
        toast.push(
          "info",
          isVi ? "Hũ đang trống — hãy thả một chiến thắng nhỏ trước." : "The jar is empty — add a small win first.",
        );
        return;
      }
      const drawn = result.note;
      setDrawnNote(drawn);
      setNotes((current) => applyVictoryDraw(current, drawn));
    });
  }

  function handleTogglePin(note: VictoryNote) {
    if (busyNoteId) return;
    setBusyNoteId(note.id);
    startPin(async () => {
      const result = await toggleVictoryPinAction(note.id, locale);
      setBusyNoteId(null);
      if (!result.ok) {
        toast.push("error", result.error);
        return;
      }
      const updated = result.note;
      setNotes((current) =>
        sortVictoryNotes(current.map((entry) => (entry.id === updated.id ? updated : entry))),
      );
      setDrawnNote((current) => (current && current.id === updated.id ? updated : current));
      toast.push(
        "success",
        updated.isPinned
          ? isVi
            ? "Đã ghim ghi chú."
            : "Note pinned."
          : isVi
            ? "Đã bỏ ghim ghi chú."
            : "Note unpinned.",
      );
    });
  }

  function confirmDelete() {
    const target = deleteTarget;
    if (!target || deletePending) return;
    startDelete(async () => {
      const result = await deleteVictoryNoteAction(target.id, locale);
      if (!result.ok) {
        toast.push("error", result.error);
        return;
      }
      setNotes((current) => current.filter((note) => note.id !== target.id));
      setDrawnNote((current) => (current && current.id === target.id ? null : current));
      setDeleteTarget(null);
      toast.push("success", isVi ? "Đã xóa ghi chú." : "Note deleted.");
    });
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-stretch">
        <Card className="overflow-hidden">
          <CardHeader>
            <div>
              <p className="label-xs text-muted">{isVi ? "HŨ CỦA BẠN" : "YOUR JAR"}</p>
              <CardTitle className="mt-1.5 font-display text-[25px] leading-tight">
                {isVi ? "Một chiến thắng nhỏ cũng đáng được giữ lại" : "Small wins deserve a place to stay"}
              </CardTitle>
            </div>
            <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-success-soft text-success ring-1 ring-success/20">
              <Sparkles className="size-4.5" strokeWidth={1.8} />
            </span>
          </CardHeader>
          <CardContent className="flex flex-col items-center gap-4">
            <div
              key={drawKey}
              aria-hidden="true"
              className={cn(
                "fg-jar relative mt-2 flex h-[190px] w-[168px] flex-col items-center justify-end",
                shaking && "fg-jar-shake",
              )}
            >
              <div className="absolute inset-x-[22px] top-0 h-5 rounded-t-xl border border-b-0 border-warning/40 bg-gradient-to-b from-warning-soft to-[color-mix(in_srgb,var(--warning)_28%,transparent)] shadow-xs" />
              <div className="absolute inset-x-[32px] top-[18px] h-2.5 rounded-full bg-[color-mix(in_srgb,var(--warning)_35%,var(--surface))]" />
              <div className="relative flex h-[160px] w-full flex-col items-center justify-center gap-2 rounded-b-[38px] rounded-t-[20px] border border-accent/25 bg-gradient-to-b from-accent-soft/65 via-surface/80 to-surface px-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_18px_38px_-20px_rgba(0,0,0,0.35)] backdrop-blur-sm">
                <span className="pointer-events-none absolute left-4 top-5 h-16 w-2.5 rotate-[-8deg] rounded-full bg-white/40 blur-[1px]" />
                <span className="pointer-events-none absolute right-5 top-8 h-10 w-2 rotate-[10deg] rounded-full bg-white/25 blur-[1px]" />
                <div className="flex items-center gap-1.5">
                  <span className="h-9 w-5 -rotate-6 rounded-md border border-line bg-warning-soft shadow-xs" />
                  <span className="h-11 w-5 rotate-3 rounded-md border border-line bg-success-soft shadow-xs" />
                  <span className="h-8 w-5 -rotate-2 rounded-md border border-line bg-accent-soft shadow-xs" />
                </div>
                <span className="relative rounded-full border border-line/80 bg-surface/85 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
                  {notes.length} {isVi ? "LÁ" : notes.length === 1 ? "NOTE" : "NOTES"}
                </span>
              </div>
            </div>

            <Button
              type="button"
              variant="accent"
              size="md"
              onClick={handleDraw}
              disabled={drawing || notes.length === 0}
              className="w-full max-w-[280px]"
            >
              {drawing ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Shuffle className="size-4" />
              )}
              {drawing
                ? isVi
                  ? "Đang bốc..."
                  : "Drawing..."
                : isVi
                  ? "Bốc ngẫu nhiên một ghi chú"
                  : "Draw a random note"}
            </Button>
            {notes.length > 1 ? (
              <p className="text-center text-[11.5px] text-muted">
                {isVi
                  ? "Lá vừa bốc sẽ không lặp lại ngay ở lần kế tiếp."
                  : "The note you just drew will not repeat immediately next time."}
              </p>
            ) : null}
          </CardContent>
        </Card>

        <div className="flex flex-col gap-5">
          <Card>
            <CardContent className="space-y-3 p-5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="victory-note-body" className="text-[12.5px] font-semibold text-ink">
                  {isVi ? "Thả một chiến thắng nhỏ vào hũ" : "Drop a small win into the jar"}
                </label>
                <span
                  className={cn(
                    "font-mono text-[11px] tabular-nums",
                    length > VICTORY_NOTE_BODY_MAX
                      ? "text-danger"
                      : length > 0
                        ? "text-success"
                        : "text-muted",
                  )}
                >
                  {length} / {VICTORY_NOTE_BODY_MAX}
                </span>
              </div>
              <textarea
                id="victory-note-body"
                value={body}
                onChange={(event) => {
                  setBody(event.target.value);
                  if (formError) setFormError(null);
                }}
                rows={3}
                maxLength={VICTORY_NOTE_BODY_MAX + 80}
                placeholder={
                  isVi
                    ? "Ví dụ: Mình đã gửi xong email khó và không trì hoãn thêm."
                    : "Example: I sent the hard email instead of putting it off again."
                }
                onKeyDown={(event) => {
                  if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                    event.preventDefault();
                    handleAdd();
                  }
                }}
                className="w-full resize-y rounded-2xl border border-line bg-surface-2/60 px-3.5 py-3 text-[13.5px] leading-relaxed text-ink outline-none transition-colors placeholder:text-muted/70 focus:border-accent/50 focus:ring-2 focus:ring-accent/20"
              />
              {formError ? (
                <p
                  role="alert"
                  className="rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[12.5px] leading-relaxed text-danger"
                >
                  {formError}
                </p>
              ) : null}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-[11.5px] text-muted">
                  {isVi
                    ? "1–280 ký tự. Chỉ bạn mới đọc được hũ này."
                    : "1–280 characters. Only you can read this jar."}
                </p>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={handleAdd}
                  disabled={adding}
                >
                  {adding ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
                  {adding
                    ? isVi
                      ? "Đang thả..."
                      : "Adding..."
                    : isVi
                      ? "Thả vào hũ"
                      : "Add to jar"}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card
            className={cn(
              "min-h-[190px] border-accent/25 bg-gradient-to-br from-accent-soft/50 via-surface to-surface",
              drawnNote && "fg-note-pop",
            )}
          >
            <CardContent className="flex h-full flex-col justify-between gap-4 p-5">
              <div>
                <p className="label-xs text-accent">
                  {drawnNote
                    ? isVi
                      ? "LÁ VỪA BỐC"
                      : "JUST DRAWN"
                    : isVi
                      ? "SẴN SÀNG KHI BẠN CẦN"
                      : "READY WHEN YOU NEED IT"}
                </p>
                {drawnNote ? (
                  <blockquote className="mt-3 whitespace-pre-wrap font-display text-[24px] leading-snug tracking-[-0.01em] text-ink">
                    “{drawnNote.body}”
                  </blockquote>
                ) : (
                  <p className="mt-3 text-[13.5px] leading-relaxed text-muted">
                    {isVi
                      ? "Bấm nút bốc để nhận lại một điều bạn từng làm được — ngẫu nhiên, không lặp lại ngay, không thêm phần thưởng."
                      : "Press draw to get back a small win you already earned — random, no immediate repeat, no extra rewards."}
                  </p>
                )}
              </div>
              {drawnNote ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-muted">
                  <span>
                    {isVi
                      ? `Đã bốc ${drawnNote.drawCount} lần`
                      : `Drawn ${drawnNote.drawCount} time${drawnNote.drawCount === 1 ? "" : "s"}`}
                    {drawnNote.isPinned ? (isVi ? " · Đang ghim" : " · Pinned") : ""}
                  </span>
                  <span>
                    {formatDate(
                      drawnNote.createdAt,
                      { day: "numeric", month: "short", year: "numeric" },
                      timezone,
                      locale,
                    )}
                  </span>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>

      <div>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-[24px] leading-tight text-ink">
              {isVi ? "Ghi chú trong hũ" : "Notes in the jar"}
            </h2>
            <p className="mt-1 text-[12px] text-muted">
              {isVi
                ? `${notes.length} ghi chú · ${pinnedCount} đang ghim · ghim luôn đứng đầu danh sách`
                : `${notes.length} notes · ${pinnedCount} pinned · pinned notes stay on top`}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-[11px] font-medium text-muted">
            <Archive className="size-3.5" />
            {isVi ? "Riêng tư" : "Private"}
          </span>
        </div>

        {notes.length === 0 ? (
          <EmptyState
            icon={Sparkles}
            title={isVi ? "Hũ đang trống" : "The jar is empty"}
            description={
              isVi
                ? "Hãy bắt đầu bằng một điều nhỏ bạn vừa làm được hôm nay. Nó không cần to lớn — chỉ cần thật."
                : "Start with one small thing you got done today. It does not need to be big — just real."
            }
          />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {notes.map((note) => {
              const isBusy = busyNoteId === note.id;
              return (
                <li key={note.id}>
                  <Card
                    className={cn(
                      "h-full transition-colors",
                      note.isPinned && "border-accent/35 bg-accent-soft/25",
                    )}
                  >
                    <CardContent className="flex h-full flex-col justify-between gap-4 p-4">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {note.isPinned ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-accent/30 bg-accent-soft px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-accent">
                                <Pin className="size-2.5" />
                                {isVi ? "Đã ghim" : "Pinned"}
                              </span>
                            ) : null}
                            <span className="text-[11px] text-muted">
                              {formatDate(
                                note.createdAt,
                                { day: "numeric", month: "short", year: "numeric" },
                                timezone,
                                locale,
                              )}
                            </span>
                          </div>
                          <div className="flex items-center gap-0.5">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={
                                note.isPinned
                                  ? isVi
                                    ? "Bỏ ghim ghi chú"
                                    : "Unpin note"
                                  : isVi
                                    ? "Ghim ghi chú"
                                    : "Pin note"
                              }
                              aria-pressed={note.isPinned}
                              disabled={isBusy}
                              onClick={() => handleTogglePin(note)}
                              className={cn(
                                "size-8 text-muted hover:text-accent",
                                note.isPinned && "text-accent",
                              )}
                            >
                              {isBusy ? (
                                <Loader2 className="size-3.5 animate-spin" />
                              ) : note.isPinned ? (
                                <PinOff className="size-3.5" />
                              ) : (
                                <Pin className="size-3.5" />
                              )}
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={isVi ? "Xóa ghi chú" : "Delete note"}
                              onClick={() => setDeleteTarget(note)}
                              className="size-8 text-muted hover:text-danger"
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                        </div>
                        <p className="mt-2.5 whitespace-pre-wrap text-[13.5px] leading-relaxed text-ink">
                          {note.body}
                        </p>
                      </div>
                      <p className="text-[11px] text-muted">
                        {note.drawCount > 0
                          ? isVi
                            ? `Đã bốc ${note.drawCount} lần`
                            : `Drawn ${note.drawCount} time${note.drawCount === 1 ? "" : "s"}`
                          : isVi
                            ? "Chưa bốc lần nào"
                            : "Not drawn yet"}
                      </p>
                    </CardContent>
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => {
          if (!deletePending) setDeleteTarget(null);
        }}
        onConfirm={confirmDelete}
        pending={deletePending}
        title={isVi ? "Xóa ghi chú này?" : "Delete this note?"}
        eyebrow={isVi ? "Xóa vĩnh viễn" : "Permanent delete"}
        description={
          isVi
            ? "Ghi chú sẽ bị xóa khỏi hũ và không thể khôi phục."
            : "This note will be removed from the jar and cannot be recovered."
        }
        confirmLabel={isVi ? "Xóa ghi chú" : "Delete note"}
        cancelLabel={isVi ? "Giữ lại" : "Keep it"}
        confirmVariant="danger-solid"
      />
    </div>
  );
}
