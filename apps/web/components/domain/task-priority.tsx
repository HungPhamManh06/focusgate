"use client";

import { createContext, useContext, useTransition, type ReactNode } from "react";
import { Pin, PinOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/toast";

type Priority = { taskId: string | null; version: number };
const PriorityContext = createContext<{
  priority: Priority | null;
  pending: boolean;
  vi: boolean;
  save: (taskId: string | null) => void;
} | null>(null);

export function TaskPriorityProvider({ priority, locale, children }: {
  priority: Priority | null;
  locale: "vi" | "en";
  children: ReactNode;
}) {
  const vi = locale === "vi";
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();

  function save(taskId: string | null) {
    if (!priority || pending || taskId === priority.taskId) return;
    startTransition(async () => {
      try {
        const response = await fetch("/api/agent/plan/priority", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ taskId, expectedVersion: priority.version }),
        });
        if (response.status === 409) {
          toast.push("error", vi ? "Ưu tiên đã thay đổi. Đang tải lại." : "Priority changed. Refreshing.");
        } else {
          if (!response.ok || (await response.json()).priority?.taskId !== taskId) throw new Error();
          toast.push("success", taskId
            ? vi ? "Đã ghim việc ưu tiên." : "Priority pinned."
            : vi ? "Đã bỏ ghim. Tự động chọn việc tiếp theo." : "Unpinned. Automatic selection restored.");
        }
      } catch {
        toast.push("error", vi ? "Chưa thể đồng bộ việc ưu tiên. Vui lòng thử lại." : "Priority could not sync. Try again.");
      } finally {
        startTransition(() => router.refresh());
      }
    });
  }

  return <PriorityContext.Provider value={{ priority, vi, pending, save }}>{children}</PriorityContext.Provider>;
}

export function usePinnedTaskId() {
  return useContext(PriorityContext)?.priority?.taskId ?? null;
}

export function TaskPinButton({ id, title }: { id: string; title: string }) {
  const state = useContext(PriorityContext);
  if (!state?.priority) return null;
  const { vi, pending, priority, save } = state;
  const pinned = priority.taskId === id;
  const Icon = pinned ? PinOff : Pin;
  const label = (pinned ? vi ? "Bỏ ghim" : "Unpin" : vi ? "Ghim ưu tiên" : "Pin priority") + " · " + title;
  return (
    <button type="button" title={label} aria-label={label} aria-pressed={pinned}
      disabled={pending} onClick={() => save(pinned ? null : id)}
      className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-ink-soft hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent aria-pressed:bg-accent-soft aria-pressed:text-accent">
      <Icon aria-hidden className="size-4" />
    </button>
  );
}

export function TaskPriorityPicker({ tasks }: { tasks: { id: string; title: string }[] }) {
  const state = useContext(PriorityContext);
  if (!state?.priority || !tasks.length) return null;
  const { vi, pending, priority, save } = state;
  return (
    <div className="mt-3 flex min-w-0 items-end gap-1" aria-busy={pending}>
      <label className="min-w-0 flex-1 text-xs font-medium text-ink-soft">
        {vi ? "Ghim việc ưu tiên" : "Pin a priority"}
        <select value={priority.taskId ?? ""} disabled={pending} onChange={e => save(e.target.value || null)}
          className="mt-1 block min-h-11 w-full truncate rounded-xl border border-line bg-surface px-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-accent">
          <option value="">{vi ? "Tự động chọn" : "Automatic selection"}</option>
          {tasks.map(task => <option key={task.id} value={task.id}>{task.title}</option>)}
        </select>
      </label>
      {priority.taskId && (
        <button type="button" onClick={() => save(null)} disabled={pending}
          className="min-h-11 rounded-xl px-2 text-sm font-medium text-accent hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent">
          {vi ? "Bỏ ghim" : "Unpin"}
        </button>
      )}
    </div>
  );
}
