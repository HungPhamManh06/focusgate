"use client";
import {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { readRoadmap, saveRoadmap } from "@/lib/actions/roadmap";
import {
  carry,
  clock,
  empty,
  shift,
  type Board,
  type JourneyPlan,
  journey,
  nextStop,
  type Item,
} from "@/lib/domain/roadmap";
import { useFocusSessionSnapshot } from "@/lib/client/focus-session-sync";
import { AiRobotAvatar } from "@/components/ui/ai-robot-avatar";
import { useToast } from "@/components/ui/toast";
type Snapshot = NonNullable<Awaited<ReturnType<typeof readRoadmap>>>;
type State = Snapshot & {
  minute: number;
  zone: string;
  plan: JourneyPlan[];
  today: string;
  slot: number;
  busy: boolean;
  save: (
    board: Board,
    create?: { id: string; title: string },
    silent?: boolean,
  ) => Promise<boolean>;
};
const Context = createContext<State | null>(null);
export const useRoadmap = () => useContext(Context);
export function RoadmapProvider({
  initial,
  plan,
  owner,
  zone,
  children,
}: {
  initial: Snapshot | null;
  plan: JourneyPlan[];
  owner: string;
  zone: string;
  children: ReactNode;
}) {
  const router = useRouter(),
    path = usePathname(),
    toast = useToast(),
    session = useFocusSessionSnapshot();
  const [data, setData] = useState(initial);
  const board = data?.board ?? empty;
  const [now, setNow] = useState(() => clock(zone, board));
  const [busy, setBusy] = useState(false),
    lock = useRef(false);
  const [prompt, setPrompt] = useState<{ key: string; ids: string[] } | null>(
    null,
  );
  const [checked, setChecked] = useState<string[]>([]);
  const { slot, date: today } = now;
  useEffect(() => {
    if (initial)
      setData((old) => (old && old.version > initial.version ? old : initial));
  }, [initial]);
  useEffect(() => {
    function update() {
      if (document.hidden) return;
      const n = clock(zone, board);
      setNow((old) =>
        old.date === n.date && old.minute === n.minute && old.slot === n.slot
          ? old
          : n,
      );
    }
    update();
    const id = setInterval(update, 5000);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", update);
    };
  }, [zone, board]);
  useEffect(() => {
    if (!data || (!data.version && path !== "/roadmap")) return;
    let active = true;
    async function sync() {
      if (document.hidden || !navigator.onLine || lock.current) return;
      try {
        const latest = await readRoadmap(data!.version);
        if (active && latest && latest.version > data!.version) {
          setData(latest);
          router.refresh();
        }
      } catch {}
    }
    const id = setInterval(sync, path === "/roadmap" ? 30000 : 120000);
    window.addEventListener("focus", sync);
    window.addEventListener("storage", syncEvent);
    function syncEvent(e: StorageEvent) {
      if (e.key === "roadmap:" + owner) void sync();
    }
    return () => {
      active = false;
      clearInterval(id);
      window.removeEventListener("focus", sync);
      window.removeEventListener("storage", syncEvent);
    };
  }, [data, path, owner, router]);
  async function save(
    next: Board,
    create?: { id: string; title: string },
    silent = false,
  ) {
    if (!data || lock.current) return false;
    lock.current = true;
    setBusy(true);
    try {
      const version = await saveRoadmap(owner, data.version, next, create);
      if (version < 0) {
        if (!silent)
          toast.push(
            "error",
            "Lịch vừa thay đổi trên thiết bị khác. Hãy kiểm tra và thử lại.",
          );
        router.refresh();
        return false;
      }
      setData({ ...data, version, board: next });
      try {
        localStorage.setItem("roadmap:" + owner, String(version));
      } catch {}
      if (
        create ||
        next.items.some(
          (i) => i.task && !data.tasks.some((t) => t.id === i.task),
        )
      )
        router.refresh();
      return true;
    } catch {
      toast.push(
        "error",
        "Chưa lưu được Roadmap. Kiểm tra kết nối và thử lại.",
      );
      router.refresh();
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const open = (i: Item) =>
    data?.tasks.some(
      (t) => t.id === i.task && ["todo", "in_progress"].includes(t.status),
    );
  const rows = board.items.filter((i) => prompt?.ids.includes(i.id) && open(i));
  useEffect(() => {
    if (prompt && (!rows.length || !prompt.key.startsWith(today)))
      setPrompt(null);
  }, [prompt, rows.length, today]);
  useEffect(() => {
    if (!data || session || prompt || document.hidden || lock.current) return;
    const morning =
      path === "/roadmap" &&
      !board.seen.includes(today + "-review") &&
      board.items.some((i) => i.date === shift(today, -1) && open(i));
    const key = today + "-" + (morning ? "review" : slot);
    if ((!morning && !slot) || board.seen.includes(key)) return;
    const ids = board.items
      .filter(
        (i) =>
          open(i) &&
          (morning
            ? i.date === shift(today, -1)
            : i.date === today && i.slot === slot - 1),
      )
      .map((i) => i.id);
    if (!ids.length) return;
    void save(
      { ...board, seen: [...board.seen.slice(-20), key] },
      undefined,
      true,
    ).then((ok) => {
      if (ok && ids.length) {
        setChecked([]);
        setPrompt({ key, ids });
      }
    });
  }, [data, session, prompt, today, slot, path]);
  return (
    <Context.Provider
      value={
        data
          ? { ...data, today, slot, save, busy, minute: now.minute, zone, plan }
          : null
      }
    >
      {children}
      {prompt && rows.length > 0 && !session && (
        <aside
          role="dialog"
          aria-label="GateBot"
          className="fixed right-6 bottom-24 z-[100] w-96 max-w-[90vw] rounded-3xl border border-line bg-surface p-5 text-ink shadow-2xl"
        >
          <div className="flex items-center gap-3">
            <AiRobotAvatar size={48} />
            <strong>
              GateBot ·{" "}
              {prompt.key.endsWith("review")
                ? "Việc hôm qua"
                : "Việc buổi trước"}
            </strong>
          </div>
          <p className="my-3 text-sm">
            Chọn việc đưa lên đầu buổi {["sáng", "chiều", "tối"][slot]} hôm nay.
          </p>
          <div className="max-h-56 overflow-auto">
            {rows.map((i) => (
              <label key={i.id} className="flex items-center gap-2 py-2">
                <input
                  type="checkbox"
                  checked={checked.includes(i.id)}
                  onChange={(e) =>
                    setChecked(
                      e.target.checked
                        ? [...checked, i.id]
                        : checked.filter((x) => x !== i.id),
                    )
                  }
                />
                {data?.tasks.find((t) => t.id === i.task)?.title}
              </label>
            ))}
          </div>
          <div className="mt-4 flex justify-between">
            <button onClick={() => setPrompt(null)}>Bỏ qua</button>
            <button
              className="rounded-full bg-accent px-4 py-2 text-accent-ink disabled:opacity-50"
              disabled={busy || !checked.length}
              onClick={async () => {
                if (
                  await save({
                    ...board,
                    items: carry(
                      board.items,
                      rows.filter((i) => checked.includes(i.id)),
                      today,
                      slot,
                    ),
                  })
                )
                  setPrompt(null);
              }}
            >
              Chuyển việc đã chọn
            </button>
          </div>
        </aside>
      )}
    </Context.Provider>
  );
}

export function useNextStop(exclude?: string | null) {
  const state = useRoadmap();
  if (!state) return;
  return nextStop(
    journey(
      state.board,
      state.today,
      state.today,
      state.minute,
      state.tasks,
      state.plan,
    ),
    state.slot,
    exclude,
  );
}
