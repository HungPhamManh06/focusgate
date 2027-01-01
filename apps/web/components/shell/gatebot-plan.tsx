"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Play, Timer } from "lucide-react";
import { suggest, minutesLeft, type Suggestion } from "@/lib/domain/island";
import { canPrompt } from "@/lib/actions/island";
import { completePlanTaskAction } from "@/lib/actions/planner";
import {
  useFocusSessionSnapshot,
  broadcastFocusGateSync,
} from "@/lib/client/focus-session-sync";

export function GateBotPlan({
  tasks,
  pin,
  vi,
  close,
}: {
  tasks: Suggestion[];
  pin: string | null;
  vi: boolean;
  close: () => void;
}) {
  const session = useFocusSessionSnapshot();
  const [dismissed, dismiss] = useState<string[]>([]);
  const skipKey = "fg:skipped-plan-tasks";
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(skipKey) || "[]");
      if (Array.isArray(saved)) dismiss(saved);
    } catch { /* In-memory only. */ }
  }, []);
  function skip(ids: string[]) {
    dismiss(ids);
    try {
      sessionStorage.setItem(skipKey, JSON.stringify(ids));
    } catch { /* In-memory only. */ }
  }
  const [all, expand] = useState(false);
  const [pending, setPending] = useState("");
  const [feedback, say] = useState("");
  const router = useRouter();
  const first = suggest(tasks.filter(t => !dismissed.includes(t.id + "/" + t.focusDone)), pin);
  const t = (vn: string, en: string) => (vi ? vn : en);
  async function finish(task: Suggestion) {
    if (pending || minutesLeft(task) || session?.taskId === task.taskId) return;
    setPending(task.id);
    say("");
    try {
      const valid = await canPrompt(task.id);
      if (valid !== true) {
        say(valid === "busy" ? t("Hãy lưu phiên trước khi xác nhận.", "Save the current session first.") :
          t("Kế hoạch đã thay đổi. Đang cập nhật…", "Plan changed. Refreshing…"));
        router.refresh();
        return;
      }
      const res = await completePlanTaskAction(task.id);
      if (res.error) {
        say(res.error);
        return;
      }
      say(t("Đã hoàn thành · ", "Completed · ") + task.title);
      broadcastFocusGateSync();
      router.refresh();
    } catch {
      say(t("Chưa lưu được. Hãy thử lại.", "Could not save. Try again."));
    } finally {
      setPending("");
    }
  }
  return (
    <section className="rounded-2xl border border-line bg-surface-2/60 p-3 text-ink">
      {session && (
        <Link
          href="/focus"
          onClick={close}
          className="mb-2 flex min-h-10 items-center gap-2 rounded-xl bg-accent-soft px-3 text-accent"
        >
          <Timer size={16} />
          <span className="truncate">
            {t("Về phiên", "Return to focus")} ·{" "}
            {session.taskTitle || t("Tự do", "Free focus")}
          </span>
        </Link>
      )}
      <div className="flex flex-wrap items-center justify-between gap-1">
        <strong>
          {t("Việc còn lại hôm nay", "Open today")} · {tasks.length}
        </strong>
        {(tasks.length > 1 || dismissed.length > 0) && (
          <button
            type="button"
            aria-expanded={all}
            className="min-h-9 px-1 text-accent"
            onClick={() => { skip([]); expand(!all); }}
          >
            {all ? t("Thu gọn", "Show less") : t("Xem tất cả", "Show all")}
          </button>
        )}
      </div>
      {first ? (
        [
          first,
          ...(all ? tasks.filter((task) => task.id !== first.id) : []),
        ].map((task) => {
          const left = minutesLeft(task);
          return (
            <div
              key={task.id}
              className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-2"
            >
              <div className="min-w-0 flex-1 basis-32">
                <strong className="block [overflow-wrap:anywhere]">
                  {task.title}
                </strong>
                <span className="text-muted">
                  {task.taskId === pin ? t("Đã ghim · ", "Pinned · ") : ""}
                  {left
                    ? t("Còn " + left + " phút", left + " min left")
                    : t("Chờ xác nhận", "Ready to confirm")}
                </span>
              </div>
              {!all && !session && (
                <button type="button" disabled={!!pending}
                  className="min-h-10 px-2 text-muted hover:text-ink"
                  onClick={() => skip([...dismissed, task.id + "/" + task.focusDone])}>
                  {t("Bỏ qua", "Skip")}
                </button>
              )}
              {!session && left > 0 && (
                <Link
                  className="inline-flex min-h-10 items-center gap-1 rounded-full bg-accent px-3 font-semibold text-accent-ink"
                  href={
                    "/focus?taskId=" +
                    encodeURIComponent(task.taskId) +
                    "&minutes=" +
                    left
                  }
                  onClick={close}
                >
                  <Play size={13} />
                  {task.focusDone > 0 ? t("Làm tiếp", "Resume") : t("Tập trung", "Focus")}
                </Link>
              )}
              {!left && !session && (
                <button
                  type="button"
                  disabled={!!pending}
                  className="inline-flex min-h-10 items-center gap-1 rounded-full bg-accent px-3 font-semibold text-accent-ink"
                  onClick={() => void finish(task)}
                >
                  <Check size={14} />
                  {t("Xác nhận xong", "Confirm done")}
                </button>
              )}
            </div>
          );
        })
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
        {!session && <Link href="/focus?taskId=free" onClick={close}
          className="inline-flex min-h-10 items-center gap-1 rounded-full bg-accent px-3 font-semibold text-accent-ink">
          <Play size={13} />{t("Tập trung tự do", "Free focus")}
        </Link>}
        <Link
          href="/planner"
          className="block py-2 text-accent"
          onClick={close}
        >
          {t("Mở kế hoạch", "View plan")}
        </Link>
        </div>
      )}
      <div role="status" className="break-words">
        {feedback}
      </div>
    </section>
  );
}
