"use client";

import { NotebookPen, Plus, Sparkles, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useLocale } from "@/components/i18n/language-provider";
import { useToast } from "@/components/ui/toast";

const STORAGE_KEY = "focusgate:brain-dump-notes";

export function BrainDumpDrawer() {
  const isVi = useLocale() === "vi";
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [converting, setConverting] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement | null>(null);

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
      } else if (e.key === "Escape" && open) {
        setOpen(false);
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
  }, [open]);

  function updateText(next: string) {
    setText(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore
    }
  }

  async function convertFirstLineToTask() {
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const first = lines[0];
    if (!first || converting) return;
    setConverting(true);
    try {
      const res = await fetch("/api/agent/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: first.slice(0, 140),
          kind: "should_do",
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
      setConverting(false);
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed bottom-24 left-4 z-50 w-[min(92vw,360px)] overflow-hidden rounded-2xl border border-line bg-surface/96 shadow-2xl backdrop-blur-xl lg:bottom-6 lg:left-[calc(var(--sidebar-w,250px)+16px)]"
      role="dialog"
      aria-label={isVi ? "Ghi chú nhanh (Brain-Dump)" : "Quick Brain-Dump"}
    >
      <div className="flex items-center justify-between border-b border-line bg-surface-2/80 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <NotebookPen className="size-4 text-accent" />
          <span className="text-[12.5px] font-semibold text-ink">
            {isVi ? "Ghi chú nhanh" : "Quick Brain-Dump"}
          </span>
          <kbd className="rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[9.5px] text-muted">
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

        <div className="mt-2.5 flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={!text.trim()}
            onClick={() => updateText("")}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-muted hover:bg-surface-2 hover:text-danger disabled:opacity-40"
          >
            <Trash2 className="size-3" />
            {isVi ? "Xóa sạch" : "Clear"}
          </button>

          <button
            type="button"
            disabled={converting || !text.trim()}
            onClick={() => void convertFirstLineToTask()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-[11.5px] font-semibold text-accent-ink transition hover:brightness-110 disabled:opacity-45"
          >
            {converting ? <Sparkles className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
            {isVi ? "Dòng 1 → Nhiệm vụ" : "Line 1 → Task"}
          </button>
        </div>
      </div>
    </div>
  );
}
