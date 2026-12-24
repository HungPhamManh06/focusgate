"use client";

import { ListChecks, NotebookPen, Plus, Sparkles, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "@/components/i18n/language-provider";
import { useDialogA11y } from "@/components/ui/dialog-shell";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "focusgate:brain-dump-notes";
type DumpKind = "must_do" | "should_do" | "bonus";

export function BrainDumpDrawer() {
  const isVi = useLocale() === "vi";
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [kind, setKind] = useState<DumpKind>("should_do");
  const [converting, setConverting] = useState<"one" | "all" | null>(null);
  const areaRef = useRef<HTMLTextAreaElement | null>(null);
  const dialogRef = useDialogA11y<HTMLDivElement>({
    open,
    onClose: () => setOpen(false),
    initialFocusRef: areaRef,
  });

  const lines = useMemo(
    () =>
      text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean),
    [text],
  );

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) setText(saved);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        setOpen((prev) => !prev);
        window.setTimeout(() => areaRef.current?.focus(), 60);
      }
    };
    const onOpenEvent = () => {
      setOpen(true);
      window.setTimeout(() => areaRef.current?.focus(), 60);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("focusgate:open-brain-dump", onOpenEvent);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("focusgate:open-brain-dump", onOpenEvent);
    };
  }, []);

  function updateText(next: string) {
    setText(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore
    }
  }

  async function convertFirstLineToTask() {
    const first = lines[0];
    if (!first || converting) return;
    setConverting("one");
    try {
      const res = await fetch("/api/agent/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: first.slice(0, 140),
          kind,
          requiredFocusMinutes: 0,
          addToTodayPlan: true,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      const remaining = lines.slice(1).join("\n");
      updateText(remaining);
      toast.push(
        "success",
        isVi ? `Đã biến "${first.slice(0, 40)}" thành nhiệm vụ.` : `Created task "${first.slice(0, 40)}".`,
      );
      router.refresh();
    } catch {
      toast.push("error", isVi ? "Không thể tạo nhiệm vụ từ ghi chú." : "Could not convert note to task.");
    } finally {
      setConverting(null);
    }
  }

  async function convertAllLinesToTasks() {
    const batch = lines.slice(0, 8);
    if (batch.length === 0 || converting) return;
    setConverting("all");
    let created = 0;
    try {
      for (const line of batch) {
        const res = await fetch("/api/agent/tasks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: line.slice(0, 140),
            kind,
            requiredFocusMinutes: 0,
            addToTodayPlan: true,
          }),
        });
        if (res.ok) created += 1;
      }
      if (created === 0) throw new Error("Failed");
      const remaining = lines.slice(created).join("\n");
      updateText(remaining);
      toast.push(
        "success",
        isVi
          ? `Đã chuyển ${created} dòng ghi chú thành nhiệm vụ hôm nay.`
          : `Converted ${created} notes into today's tasks.`,
      );
      router.refresh();
    } catch {
      toast.push("error", isVi ? "Không thể chuyển các ghi chú thành nhiệm vụ." : "Could not convert notes to tasks.");
    } finally {
      setConverting(null);
    }
  }

  if (!open) return null;

  return (
    <div
      ref={dialogRef}
      className="fg-animate-in fixed bottom-24 left-4 z-50 w-[min(92vw,380px)] overflow-hidden rounded-2xl border border-line bg-surface/96 shadow-2xl outline-none backdrop-blur-xl lg:bottom-6 lg:left-[calc(var(--sidebar-w,250px)+16px)]"
      role="dialog"
      aria-modal="true"
      aria-label={isVi ? "Ghi chú nhanh (Brain-Dump)" : "Quick Brain-Dump"}
      tabIndex={-1}
    >
      <div className="flex items-center justify-between border-b border-line bg-surface-2/80 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <NotebookPen className="size-4 text-accent" />
          <span className="text-[12.5px] font-semibold text-ink">
            {isVi ? "Ghi chú nhanh" : "Quick Brain-Dump"}
          </span>
          {lines.length > 0 ? (
            <span className="rounded-full bg-accent-soft px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-accent">
              {lines.length}
            </span>
          ) : null}
          <kbd className="rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[11px] text-muted">
            Alt+N
          </kbd>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close brain dump"
          className="rounded-lg p-1 text-muted hover:bg-surface hover:text-ink"
        >
          <X className="size-3.5" />
        </button>
      </div>

      <div className="p-3">
        <textarea
          ref={areaRef}
          rows={5}
          value={text}
          onChange={(e) => updateText(e.target.value)}
          placeholder={
            isVi
              ? "Trút nhanh ý tưởng chợt lóe lên giữa giờ tập trung (mỗi dòng 1 ý)..."
              : "Park fleeting thoughts mid-focus without losing flow (one per line)..."
          }
          className="w-full resize-none rounded-xl border border-line bg-surface-2/60 p-3 text-[12.5px] leading-relaxed text-ink placeholder:text-muted focus:border-accent focus:outline-none"
        />

        {/* Quick kind selector */}
        <div className="mt-2 flex items-center gap-1">
          {(
            [
              { id: "must_do" as const, label: isVi ? "Bắt buộc" : "Must-do" },
              { id: "should_do" as const, label: isVi ? "Nên làm" : "Should-do" },
              { id: "bonus" as const, label: isVi ? "Thưởng" : "Bonus" },
            ]
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setKind(opt.id)}
              className={cn(
                "rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors",
                kind === opt.id
                  ? "border-accent bg-accent-soft font-semibold text-accent"
                  : "border-line/80 bg-surface-2/60 text-muted hover:text-ink",
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={!text.trim() || converting !== null}
            onClick={() => updateText("")}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-muted hover:bg-surface-2 hover:text-danger disabled:opacity-40"
          >
            <Trash2 className="size-3" />
            {isVi ? "Xóa sạch" : "Clear"}
          </button>

          <div className="flex items-center gap-1.5">
            {lines.length > 1 ? (
              <button
                type="button"
                disabled={converting !== null}
                onClick={() => void convertAllLinesToTasks()}
                className="inline-flex items-center gap-1 rounded-xl border border-accent/35 bg-accent-soft px-2.5 py-1.5 text-[11px] font-semibold text-accent transition hover:bg-accent hover:text-accent-ink disabled:opacity-45"
              >
                {converting === "all" ? (
                  <Sparkles className="size-3 animate-spin" />
                ) : (
                  <ListChecks className="size-3.5" />
                )}
                {isVi ? `Tất cả (${Math.min(8, lines.length)})` : `All (${Math.min(8, lines.length)})`}
              </button>
            ) : null}

            <button
              type="button"
              disabled={converting !== null || lines.length === 0}
              onClick={() => void convertFirstLineToTask()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-[11.5px] font-semibold text-accent-ink transition hover:brightness-110 disabled:opacity-45"
            >
              {converting === "one" ? (
                <Sparkles className="size-3.5 animate-spin" />
              ) : (
                <Plus className="size-3.5" />
              )}
              {isVi ? "Dòng 1 → Việc" : "Line 1 → Task"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
