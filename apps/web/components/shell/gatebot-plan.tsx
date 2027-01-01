"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Play, Timer } from "lucide-react";
import { suggest, minutesLeft, type Suggestion } from "@/lib/domain/island";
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
  const [all, expand] = useState(false);
  const [pending, setPending] = useState("");
  const [feedback, say] = useState("");
  const router = useRouter();
  const first = suggest(tasks, pin);
  const t = (vn: string, en: string) => (vi ? vn : en);
  async function finish(task: Suggestion) {
    if (pending || minutesLeft(task) || session?.taskId === task.taskId) return;
    setPending(task.id);
    say("");
    try {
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
        {tasks.length > 1 && (
          <button
            type="button"
            aria-expanded={all}
            className="min-h-9 px-1 text-accent"
            onClick={() => expand(!all)}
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
                  {t("Tập trung", "Focus")}
                </Link>
              )}
              {!left && session?.taskId !== task.taskId && (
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
        <Link
          href="/planner"
          className="block py-2 text-accent"
          onClick={close}
        >
          {t(
            "Không còn việc trong kế hoạch · Mở kế hoạch",
            "No open tasks · View plan",
          )}
        </Link>
      )}
      <div role="status" className="break-words">
        {feedback}
      </div>
    </section>
  );
}
