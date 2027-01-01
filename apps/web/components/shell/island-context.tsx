"use client";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Clock3, ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useFocusSessionSnapshot,
  broadcastFocusGateSync,
} from "@/lib/client/focus-session-sync";
import { suggest, minutesLeft, type Suggestion } from "@/lib/domain/island";
import { completePlanTaskAction } from "@/lib/actions/planner";
import { useRoadmap } from "./roadmap";
import { completeTaskAction } from "@/lib/actions/tasks";
import { canPrompt } from "@/lib/actions/island";

const Context = createContext<{
  owner: string;
  preview: boolean;
  task?: Suggestion;
  choices?: Suggestion[];
  choose?: (id: string) => void;
  clock?: boolean;
  zone?: string;
  prompt?: boolean;
  dismiss?: () => void;
}>({ owner: "preview", preview: true });
export const useIslandContext = () => useContext(Context);

export function IslandContext({
  owner,
  tasks,
  pin,
  children,
}: {
  owner: string;
  tasks: Suggestion[];
  pin: string | null;
  children: ReactNode;
}) {
  const session = useFocusSessionSnapshot();
  const previous = useRef(session);
  const router = useRouter();
  const [last, setLast] = useState<string | null>(null);
  const [due, setDue] = useState("");
  const [revision, bump] = useState(0);
  const roadmap = useRoadmap();
  const scheduled =
    roadmap?.board.items.filter((i) => i.task && i.date === roadmap.today) ??
    [];
  function lookup(id: string | null): Suggestion | undefined {
    const planned = tasks.find((t) => t.taskId === id);
    if (planned) return planned;
    const t = roadmap?.tasks.find(
      (t) => t.id === id && (t.status === "todo" || t.status === "in_progress"),
    );
    return t && { ...t, taskId: t.id, focusDone: 0 };
  }
  const selectionKey = "fg:island-next:" + owner;
  const [picked, setPicked] = useState("");
  useEffect(() => {
    try {
      setPicked(sessionStorage.getItem(selectionKey) ?? "");
    } catch {}
  }, [selectionKey]);
  const choices = [...tasks];
  for (const item of scheduled) {
    const match = lookup(item.task!);
    if (match && !choices.some((t) => t.taskId === match.taskId))
      choices.push(match);
  }
  const selected = choices.find((t) => t.taskId === picked);
  const recent = tasks.find((t) => t.taskId === last && !minutesLeft(t));
  const priority =
    recent ??
    lookup(pin) ??
    scheduled
      .filter((i) => i.slot === roadmap?.slot)
      .map((i) => lookup(i.task!))
      .find(Boolean);
  const candidate =
    priority ??
    suggest(
      tasks.filter((t) => !scheduled.some((i) => i.task === t.taskId)),
      null,
    );
  useEffect(() => {
    if (previous.current && session === null) {
      setLast(previous.current.taskId ?? null);
      router.refresh();
    }
    previous.current = session;
  }, [session, router]);
  const key = "fg:confirm:" + owner;
  useEffect(() => {
    if (session !== null) {
      setDue("");
      setLast(null);
      return;
    }
    let timer: number,
      disposed = false,
      busy = false;
    async function check() {
      clearTimeout(timer);
      if (disposed || busy || document.hidden || !navigator.onLine) return;
      let pending: { id: string; at: number } | null = null;
      try {
        pending = JSON.parse(localStorage.getItem(key) || "null");
      } catch {}
      const ended =
        last &&
        candidate?.taskId === last &&
        candidate.requiredFocusMinutes > 0 &&
        !minutesLeft(candidate)
          ? candidate.id
          : "";
      const id = ended || pending?.id;
      if (!id || due) return;
      if (pending && !ended && pending.at > Date.now()) {
        timer = window.setTimeout(check, pending.at - Date.now());
        return;
      }
      busy = true;
      try {
        const valid = await canPrompt(id);
        if (disposed) return;
        if (valid === "busy") {
          timer = window.setTimeout(check, 60000);
          return;
        }
        if (valid && !document.hidden) {
          setDue(id);
          if (pending?.id === id) localStorage.removeItem(key);
        } else if (!valid) {
          if (pending?.id === id) localStorage.removeItem(key);
          setLast(null);
          router.refresh();
        }
      } catch {
        if (!disposed) timer = window.setTimeout(check, 60000);
      } finally {
        busy = false;
      }
    }
    void check();
    window.addEventListener("online", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      disposed = true;
      clearTimeout(timer);
      window.removeEventListener("online", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [
    key,
    last,
    due,
    candidate?.id,
    candidate?.focusDone,
    session,
    revision,
    router,
  ]);
  useEffect(() => {
    if (due && !tasks.some((t) => t.id === due)) {
      setDue("");
      setLast(null);
    }
  }, [due, tasks]);
  const task =
    tasks.find((t) => t.id === due) ?? selected ?? candidate ?? choices[0];
  function dismiss() {
    if (!task) return;
    try {
      localStorage.setItem(
        key,
        JSON.stringify({ id: task.id, at: Date.now() + 900000 }),
      );
    } catch {}
    setDue("");
    setLast(null);
    bump((n) => n + 1);
  }
  return (
    <Context.Provider
      value={{
        owner,
        preview: false,
        task,
        choices,
        zone: roadmap?.zone,
        clock: !due && (picked === "clock" || (!selected && !priority)),
        choose: (id) => {
          if (due && id !== task?.taskId) dismiss();
          setPicked(id);
          try {
            sessionStorage.setItem(selectionKey, id);
          } catch {}
        },
        prompt: !!due && task?.id === due,
        dismiss,
      }}
    >
      {children}
    </Context.Provider>
  );
}

export function NextTask({ vi, masked }: { vi: boolean; masked: boolean }) {
  const { task, dismiss, choices, choose, clock } = useIslandContext();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!task)
    return (
      <a className="di-primary" href="/tasks">
        {vi ? "Chọn nhiệm vụ" : "Choose task"}
      </a>
    );
  const left = minutesLeft(task);
  async function confirm(id: string) {
    setBusy(true);
    try {
      const res =
        task?.taskId === id
          ? await completeTaskAction(id, vi ? "vi" : "en")
          : await completePlanTaskAction(id);
      if (res.error) setError(res.error);
      else {
        broadcastFocusGateSync();
        router.refresh();
      }
    } catch {
      setError(vi ? "Thử lại khi có mạng" : "Retry when online");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2">
      {choices && choose && !masked ? (
        <div className="flex items-center gap-1">
          <label className="relative flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 rounded-xl bg-white/10 px-3 py-2 text-left text-sm text-white focus-within:ring-1">
            <span className="min-w-0 break-words">
              {clock
                ? vi
                  ? "Chọn việc tiếp theo"
                  : "Choose next task"
                : task.title}
            </span>
            <ChevronDown className="shrink-0" size={15} />
            <select
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              aria-label={vi ? "Chọn việc tiếp theo" : "Choose next task"}
              disabled={busy}
              value={clock ? "" : task.taskId}
              onChange={(e) => choose(e.target.value)}
            >
              <option disabled value="" className="bg-zinc-900">
                {vi ? "Chọn việc tiếp theo" : "Choose next task"}
              </option>
              {choices.map((t) => (
                <option className="bg-zinc-900" key={t.taskId} value={t.taskId}>
                  {t.title} · {minutesLeft(t) ? minutesLeft(t) + " min" : "✓"}
                </option>
              ))}
            </select>
          </label>
          {!clock && (
            <button
              disabled={busy}
              onClick={() => choose("clock")}
              aria-label={vi ? "Hiển thị đồng hồ" : "Show clock"}
              title={vi ? "Hiển thị đồng hồ" : "Show clock"}
            >
              <Clock3 size={17} />
            </button>
          )}
        </div>
      ) : (
        <strong className="block truncate">
          {masked ? "•••" : task.title}
        </strong>
      )}
      {clock && !masked ? null : left ? (
        <a
          className="di-primary"
          href={
            "/focus?taskId=" +
            encodeURIComponent(task.taskId) +
            "&minutes=" +
            left
          }
        >
          {vi ? "Tập trung" : "Focus"} · {left} min
        </a>
      ) : (
        <div className="flex flex-wrap justify-center gap-2">
          <button
            className="di-primary"
            disabled={busy}
            onClick={() => confirm(task.id)}
          >
            {vi ? "Xác nhận xong" : "Confirm done"}
          </button>
          <button disabled={busy} onClick={dismiss}>
            {vi ? "Nhắc sau 15 phút" : "In 15 minutes"}
          </button>
        </div>
      )}
      <div role="status">{error}</div>
    </div>
  );
}
