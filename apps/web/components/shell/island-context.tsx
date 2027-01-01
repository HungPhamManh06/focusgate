"use client";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import {
  useFocusSessionSnapshot,
  broadcastFocusGateSync,
} from "@/lib/client/focus-session-sync";
import { suggest, minutesLeft, type Suggestion } from "@/lib/domain/island";
import { completePlanTaskAction } from "@/lib/actions/planner";
import { canPrompt } from "@/lib/actions/island";

const Context = createContext<{
  owner: string;
  preview: boolean;
  task?: Suggestion;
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
  const candidate = suggest(tasks, pin, last);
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
  const task = tasks.find((t) => t.id === due) ?? candidate;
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
        prompt: !!due && task?.id === due,
        dismiss,
      }}
    >
      {children}
    </Context.Provider>
  );
}

export function NextTask({ vi, masked }: { vi: boolean; masked: boolean }) {
  const { task, dismiss } = useIslandContext();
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
      const res = await completePlanTaskAction(id);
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
      <strong className="block truncate">{masked ? "•••" : task.title}</strong>
      {left ? (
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
          <button onClick={dismiss}>
            {vi ? "Nhắc sau 15 phút" : "In 15 minutes"}
          </button>
        </div>
      )}
      <div role="status">{error}</div>
    </div>
  );
}
