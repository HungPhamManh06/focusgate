"use client";
import { useState, useRef, useEffect, type DragEvent } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  Sunrise,
  Sun,
  Moon,
  Plus,
  StickyNote,
  Play,
  Settings2,
  Ellipsis,
  Check,
  ArrowUpRight,
  ChevronDown,
  X,
  Route,
  Flag,
} from "lucide-react";
import { Journey, Timing } from "@/components/domain/journey";
import { journey } from "@/lib/domain/roadmap";
import { useRoadmap } from "@/components/shell/roadmap";
import { dayLabel, place, shift, type Item, type Note } from "@/lib/domain/roadmap";
import {
  TaskPinButton,
  TaskPriorityProvider,
} from "@/components/domain/task-priority";
import type { Task, Plan } from "@/lib/data/types";
import type { TaskPriority } from "@/lib/data/task-priority";
import { addSuggestedTaskToTodayPlanAction } from "@/lib/actions/planner";
import { completeTaskAction } from "@/lib/actions/tasks";
import { useToast } from "@/components/ui/toast";
import s from "./board.module.css";

const names = ["Sáng", "Chiều", "Tối"];
const icons = [Sunrise, Sun, Moon];
type Props = {
  tasks: Task[];
  plan: Plan | null;
  priority: TaskPriority | null;
};
type Editor = {
  mode: "pick" | "note" | "promote" | "settings" | "import" | "remove";
  slot: number;
  row?: Item;
  note?: Note;
};
const uuid = () => crypto.randomUUID();
export function Roadmap(props: Props) {
  const state = useRoadmap();
  return state ? (
    <TaskPriorityProvider priority={props.priority} locale="vi">
      <Board {...props} state={state} />
    </TaskPriorityProvider>
  ) : (
    <p className="p-8">Chưa tải được Roadmap. Hãy thử tải lại trang.</p>
  );
}
function Board({
  tasks,
  plan,
  state,
}: { state: NonNullable<ReturnType<typeof useRoadmap>> } & Props) {
  const { board, busy, save, today, slot: current } = state;
  const [dateChoice, setDate] = useState(""),
    [view, setView] = useState(-1),
    [editor, setEditor] = useState<Editor | null>(null),
    [query, setQuery] = useState(""),
    [expanded, setExpanded] = useState<string[]>([]),
    [target, setTarget] = useState(-1);
  const date = dateChoice || today;
  const [hover, setHover] = useState(-1);
  const [others, setOthers] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter(),
    toast = useToast();
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const day = board.items.filter((i) => i.date === date);
  const planned = (id: string) =>
    date === today ? plan?.tasks.find((t) => t.taskId === id) : undefined;
  const done = (i: Item) =>
    i.draft?.done ??
    (byId.get(i.task!)?.status === "completed" ||
      !!planned(i.task!)?.completedAt);
  const route = journey(board, date, today, state.minute, tasks, state.plan);
  const real = route.rows;
  const eligible =
    date === today &&
    plan?.status !== "completed" &&
    plan?.status !== "skipped";
  function open(e: Editor) {
    document
      .querySelectorAll<HTMLDetailsElement>("details[data-road-menu]")
      .forEach((d) => (d.open = false));
    setEditor(e);
    setQuery("");
    setTarget(e.slot);
  }
  useEffect(() => {
    if (editor) dialog.current?.showModal();
    else dialog.current?.close();
  }, [editor]);
  function replace(i: Item) {
    return board.items.map((x) => (x.id === i.id ? i : x));
  }
  function store(items: Item[]) {
    return save({ ...board, items });
  }
  function move(i: Item, slot: number, before?: string) {
    return store(place(board.items, { ...i, slot }, before));
  }
  const available = tasks.filter(
    (t) =>
      ["todo", "in_progress"].includes(t.status) &&
      !planned(t.id)?.completedAt &&
      !day.some((i) => i.task === t.id),
  );
  const forDay = (t: Task) =>
    !!planned(t.id) || t.dueDate === date || (date === today && t.isDailyHabit);
  const pool = available
    .filter((t) => others || forDay(t))
    .sort((a, b) => Number(forDay(b)) - Number(forDay(a)));
  function assign(task: string, slot: number, before?: string) {
    if (busy || !available.some((t) => t.id === task)) return;
    void store(
      place(board.items, { id: uuid(), task, date, slot, steps: [] }, before),
    );
  }
  function drop(e: DragEvent, slot: number, before?: string) {
    e.preventDefault();
    e.stopPropagation();
    setHover(-1);
    const task = e.dataTransfer.getData("application/x-road-task");
    if (task) return assign(task, slot, before);
    const i = day.find(
      (x) => x.id === e.dataTransfer.getData("application/x-roadmap"),
    );
    if (i) void move(i, slot, before);
  }
  async function addPlan(id: string) {
    try {
      const result = await addSuggestedTaskToTodayPlanAction({
        taskId: id,
        planId: plan?.id ?? null,
        kind: byId.get(id)?.kind ?? "should_do",
      });
      if (result.error)
        toast.push(
          "error",
          "Đã xếp lịch. Chưa thêm vào kế hoạch. Thử lại từ menu của việc. " +
            result.error,
        );
      else toast.push("success", "Đã thêm vào kế hoạch hôm nay.");
    } catch {
      toast.push("error", "Hãy kiểm tra kế hoạch hôm nay trước khi thử lại.");
    }
    router.refresh();
  }
  function legacy(row: Item): Note[] {
    try {
      const raw: unknown = JSON.parse(
        localStorage.getItem("focusgate:subtasks:" + row.task) || "[]",
      );
      return Array.isArray(raw)
        ? raw
            .filter(
              (n) =>
                typeof n?.text === "string" &&
                n.text.trim() &&
                n.text.length <= 160 &&
                !row.steps.some(
                  (x) => x.source === String(n.id) || x.text === n.text,
                ),
            )
            .map((n) => ({
              id: uuid(),
              text: n.text,
              done: !!n.done,
              source: String(n.id),
            }))
        : [];
    } catch {
      return [];
    }
  }
  const [waiting, setWaiting] = useState(false);
  async function submit(fd: FormData) {
    if (!editor || waiting || busy) return;
    const { mode, row, note, slot } = editor;
    if (
      row &&
      JSON.stringify(row) !==
        JSON.stringify(board.items.find((i) => i.id === row.id))
    ) {
      setEditor(null);
      toast.push(
        "error",
        "Nội dung đã thay đổi. Hãy mở lại để xem phiên bản mới.",
      );
      return;
    }
    const text = String(fd.get("text") ?? "").trim();
    if ((mode === "note" || mode === "promote") && !text) return;
    let items = board.items,
      create: undefined | { id: string; title: string },
      id = String(fd.get("task") || "");
    let next = { ...board };
    if (mode === "settings") {
      next.noon = String(fd.get("noon"));
      next.evening = String(fd.get("evening"));
      if (next.noon >= next.evening) {
        toast.push("error", "Giờ chiều phải trước giờ tối.");
        return;
      }
    } else if (mode === "pick") {
      if (!byId.has(id)) return;
      const old = day.find((i) => i.task === id);
      items = place(
        items,
        old
          ? { ...old, slot }
          : { id: uuid(), task: id, date, slot, steps: [] },
      );
    } else if (mode === "note") {
      const n = note ? { ...note, text } : { id: uuid(), text, done: false };
      if (!row)
        items = [...items, { id: uuid(), date, slot, draft: n, steps: [] }];
      else if (row.draft) items = replace({ ...row, draft: n });
      else {
        items = replace({
          ...row,
          steps: note
            ? row.steps.map((x) => (x.id === note.id ? n : x))
            : [...row.steps, n],
        });
        setExpanded([...expanded, row.id]);
      }
    } else if (mode === "import" && row)
      items = replace({ ...row, steps: [...row.steps, ...legacy(row)] });
    else if (row) {
      const index = items.findIndex((i) => i.id === row.id);
      items =
        note && !row.draft
          ? replace({
              ...row,
              steps: row.steps.filter((n) => n.id !== note.id),
            })
          : items.filter((i) => i.id !== row.id);
      if (mode === "promote") {
        id = uuid();
        create = { id, title: text };
        if (target >= 0)
          items.splice(
            target === slot ? index + Number(!row.draft) : items.length,
            0,
            { id: uuid(), date, slot: target, task: id, steps: [] },
          );
      }
    }
    setWaiting(true);
    try {
      if (await save({ ...next, items }, create)) {
        setEditor(null);
        if (fd.has("plan") && id && !planned(id)) await addPlan(id);
        if (create) toast.push("success", "Đã tạo nhiệm vụ.");
      }
    } finally {
      setWaiting(false);
    }
  }
  const title =
    editor?.mode === "settings"
      ? "Giờ chuyển buổi"
      : editor?.mode === "pick"
        ? "Xếp nhiệm vụ"
        : editor?.mode === "promote"
          ? "Chuyển thành nhiệm vụ"
          : editor?.mode === "import"
            ? "Nhập bước từ trình duyệt"
            : editor?.mode === "remove"
              ? editor.note
                ? "Xóa nháp?"
                : "Gỡ khỏi Roadmap?"
              : editor?.note
                ? "Sửa nháp"
                : editor?.row
                  ? "Thêm bước nhỏ"
                  : "Ghi nháp";
  function noteLine(n: Note, row: Item, k: number) {
    function change(steps: Note[]) {
      void store(replace({ ...row, steps }));
    }
    return (
      <div className={s.step} key={n.id}>
        <input
          type="checkbox"
          aria-label={n.text}
          checked={n.done}
          onChange={() =>
            change(
              row.steps.map((x) =>
                x.id === n.id ? { ...x, done: !x.done } : x,
              ),
            )
          }
        />
        <button
          className={n.done ? s.strike : ""}
          onClick={() => open({ mode: "note", row, note: n, slot: row.slot })}
        >
          {n.text}
        </button>
        {[-1, 1].map((d) => (
          <button
            key={d}
            disabled={!row.steps[k + d]}
            title={d < 0 ? "Lên" : "Xuống"}
            onClick={() => {
              const a = row.steps.slice();
              a.splice(k, 1);
              a.splice(k + d, 0, n);
              change(a);
            }}
          >
            {d < 0 ? <ArrowUp /> : <ArrowDown />}
          </button>
        ))}
        <button
          title="Chuyển thành nhiệm vụ"
          onClick={() =>
            open({ mode: "promote", row, note: n, slot: row.slot })
          }
        >
          <ArrowUpRight />
        </button>
        <button
          title="Xóa bước"
          onClick={() => open({ mode: "remove", row, note: n, slot: row.slot })}
        >
          <X />
        </button>
      </div>
    );
  }
  return (
    <section className={s.root} aria-busy={busy} onDragEnd={() => setHover(-1)}>
      <header>
        <div>
          <small>
            <Route /> ROADMAP ·{" "}
            {date === today ? "HÔM NAY" : date.split("-").reverse().join("/")}
          </small>
          <h1>
            {new Intl.DateTimeFormat("vi-VN", {
              weekday: "long",
              day: "numeric",
              month: "long",
              timeZone: "UTC",
            }).format(new Date(date))}
          </h1>
        </div>
        <div className={s.actions}>
          <button title="Ngày trước" onClick={() => setDate(shift(date, -1))}>
            <ChevronLeft />
          </button>
          <button
            title="Về hôm nay"
            aria-label={date === today ? "Hôm nay" : `Đang xem ${dayLabel(date, today)}. Về hôm nay`}
            onClick={() => setDate("")}
          >
            {dayLabel(date, today)}
          </button>
          <button title="Ngày sau" onClick={() => setDate(shift(date, 1))}>
            <ChevronRight />
          </button>
          <button
            title="Giờ chuyển buổi"
            onClick={() => open({ mode: "settings", slot: 0 })}
          >
            <Settings2 />
          </button>
        </div>
      </header>
      <div className={s.toolbar}>
        <button
          className={s.all}
          aria-pressed={view === -1}
          onClick={() => setView(-1)}
        >
          <Route /> Cả ngày
        </button>
        <div className={s.progress}>
          <progress max={real.length || 1} value={real.filter(done).length} />
          {real.filter(done).length}/{real.length} việc đã xong ·{" "}
          {day.length - real.length} nháp
        </div>
      </div>
      <Journey
        key={date}
        state={state}
        route={route}
        date={date}
        view={view}
        hover={hover}
        chooseSlot={(j) => setView(view === j ? -1 : j)}
        dragOver={setHover}
        drop={drop}
        jump={(id, j) => {
          if (view !== -1 && view !== j) setView(j);
          requestAnimationFrame(() => {
            const el = document.getElementById("road-" + id);
            el?.focus({ preventScroll: true });
            el?.scrollIntoView({ block: "center", behavior: "smooth" });
          });
        }}
      />
      <div className={s.grid} data-single={view >= 0}>
        {names.map((name, slot) => {
          if (view >= 0 && view !== slot) return null;
          const rows = day.filter((i) => i.slot === slot),
            Icon = icons[slot]!;
          return (
            <section
              key={slot}
              data-current={date === today && current === slot}
              className={s.column}
              data-slot={slot}
              data-over={hover === slot}
              onDragOver={(e) => {
                e.preventDefault();
                setHover(slot);
              }}
              onDrop={(e) => drop(e, slot)}
            >
              <header>
                <div className={s.symbol}>
                  <Icon />
                </div>
                <div>
                  <h2>{name}</h2>
                  <span>
                    {["00:00", board.noon, board.evening][slot]} –{" "}
                    {[board.noon, board.evening, "24:00"][slot]}
                  </span>
                </div>
                <b>
                  {rows.filter((i) => i.task && done(i)).length}/
                  {rows.filter((i) => i.task).length}
                </b>
              </header>
              <Timing stage={route.stages[slot]!} />
              <div className={s.tools}>
                <button onClick={() => open({ mode: "pick", slot })}>
                  <Plus />
                  Thêm việc
                </button>
                <button onClick={() => open({ mode: "note", slot })}>
                  <StickyNote />
                  Ghi nháp
                </button>
              </div>
              {!rows.length && (
                <div className={s.blank}>
                  Kéo việc vào đây hoặc ghi nhanh một ý tưởng.
                </div>
              )}
              {rows.map((row, k) => {
                const t = byId.get(row.task!),
                  n = row.draft,
                  p = planned(row.task!),
                  isDone = done(row),
                  show = expanded.includes(row.id);
                const opts = { row, slot, note: n };
                return (
                  <article
                    id={"road-" + row.id}
                    tabIndex={-1}
                    key={row.id}
                    draggable
                    onDragStart={(e) =>
                      e.dataTransfer.setData("application/x-roadmap", row.id)
                    }
                    onDrop={(e) => drop(e, slot, row.id)}
                    data-goal={route.goal?.id === row.id}
                    data-draft={!!n}
                  >
                    <div className={s.line}>
                      <GripVertical />
                      <button
                        className={s.tick}
                        aria-label="Đánh dấu hoàn thành"
                        aria-pressed={isDone}
                        disabled={!!t && (isDone || date !== today)}
                        onClick={async () => {
                          if (n)
                            await store(
                              replace({
                                ...row,
                                draft: { ...n, done: !n.done },
                              }),
                            );
                          else if (t) {
                            const res = await completeTaskAction(t.id, "vi");
                            if (res.error) toast.push("error", res.error);
                            router.refresh();
                          }
                        }}
                      >
                        {isDone && <Check />}
                      </button>
                      {route.goal?.id === row.id && (
                        <Flag aria-label="Đích đến" />
                      )}
                      <strong className={isDone ? s.strike : ""}>
                        {n?.text ?? t?.title ?? "Đang tải…"}
                      </strong>
                      <details data-road-menu="">
                        <summary aria-label="Thao tác">
                          <Ellipsis />
                        </summary>
                        <div
                          onClick={(e) => {
                            e.currentTarget.parentElement?.removeAttribute(
                              "open",
                            );
                          }}
                        >
                          <button
                            disabled={!k}
                            onClick={() => move(row, slot, rows[k - 1]?.id)}
                          >
                            Lên
                          </button>
                          <button
                            disabled={k === rows.length - 1}
                            onClick={() => move(row, slot, rows[k + 2]?.id)}
                          >
                            Xuống
                          </button>
                          {names.map(
                            (v, j) =>
                              j !== slot && (
                                <button key={j} onClick={() => move(row, j)}>
                                  Chuyển sang {v.toLowerCase()}
                                </button>
                              ),
                          )}
                          {t && eligible && !p && !isDone && (
                            <button onClick={() => addPlan(t.id)}>
                              Thêm vào kế hoạch hôm nay
                            </button>
                          )}
                          {n && (
                            <button
                              onClick={() => open({ ...opts, mode: "note" })}
                            >
                              Sửa nháp
                            </button>
                          )}
                          <button
                            onClick={() => open({ ...opts, mode: "remove" })}
                          >
                            {n ? "Xóa nháp" : "Gỡ khỏi Roadmap"}
                          </button>
                        </div>
                      </details>
                    </div>
                    {n ? (
                      <div className={s.meta}>
                        Nháp
                        <button
                          onClick={() => open({ ...opts, mode: "promote" })}
                        >
                          Tạo Task <ArrowUpRight />
                        </button>
                      </div>
                    ) : (
                      t && (
                        <>
                          <div className={s.meta}>
                            {p ? "Trong kế hoạch" : "Chỉ xếp lịch"} ·{" "}
                            {p?.requiredFocusMinutes
                              ? p.focusDone + "/" + p.requiredFocusMinutes
                              : t.estimatedMinutes}{" "}
                            phút
                          </div>
                          <div className={s.foot}>
                            <button
                              aria-expanded={show}
                              onClick={() =>
                                setExpanded(
                                  show
                                    ? expanded.filter((x) => x !== row.id)
                                    : [...expanded, row.id],
                                )
                              }
                            >
                              <ChevronDown />
                              {row.steps.length
                                ? row.steps.filter((x) => x.done).length +
                                  "/" +
                                  row.steps.length +
                                  " bước"
                                : "Bước nhỏ"}
                            </button>
                            {!isDone && date === today && (
                              <>
                                <TaskPinButton id={t.id} title={t.title} />
                                <a href={"/focus?taskId=" + t.id}>
                                  <Play />
                                  Tập trung
                                </a>
                              </>
                            )}
                          </div>
                          {show && (
                            <div className={s.steps}>
                              {row.steps.map((x, j) => noteLine(x, row, j))}
                              <button
                                onClick={() => open({ ...opts, mode: "note" })}
                              >
                                <Plus />
                                Thêm bước
                              </button>
                              {legacy(row).length > 0 && (
                                <button
                                  onClick={() =>
                                    open({ ...opts, mode: "import" })
                                  }
                                >
                                  Nhập bước cũ
                                </button>
                              )}
                            </div>
                          )}
                        </>
                      )
                    )}
                  </article>
                );
              })}
            </section>
          );
        })}
      </div>
      <section className={s.pool}>
        <header>
          <h2>
            {others
              ? "Tất cả việc đang mở"
              : date === today
                ? "Việc hôm nay"
                : "Việc trong ngày"}{" "}
            · {pool.length} chưa xếp
          </h2>
          <button aria-pressed={others} onClick={() => setOthers(!others)}>
            {others ? "Chỉ việc trong ngày" : "Xem tất cả việc đang mở"}
          </button>
        </header>
        {pool.length ? (
          <>
            <p>Kéo thẻ vào một chặng hoặc chọn buổi ngay trên thẻ.</p>
            <div className={s.cards}>
              {pool.map((t) => (
                <div
                  key={t.id}
                  draggable={!busy}
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("application/x-road-task", t.id);
                  }}
                >
                  <GripVertical />
                  <div>
                    <strong>{t.title}</strong>
                    <p>
                      {planned(t.id)
                        ? "Trong kế hoạch"
                        : t.isDailyHabit
                          ? "Thói quen"
                          : t.dueDate === date
                            ? "Đến hạn"
                            : "Nhiệm vụ"}{" "}
                      · {t.estimatedMinutes} phút
                    </p>
                  </div>
                  <select
                    disabled={busy}
                    aria-label={"Xếp buổi cho " + t.title}
                    value=""
                    onChange={(e) => assign(t.id, Number(e.target.value))}
                  >
                    <option disabled value="">
                      Xếp vào
                    </option>
                    {names.map((name, i) => (
                      <option key={name} value={i}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </>
        ) : (
          <p>Không còn việc chưa xếp trong danh sách này.</p>
        )}
      </section>
      <dialog
        ref={dialog}
        className={s.dialog}
        onCancel={() => setEditor(null)}
      >
        {editor && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit(new FormData(e.currentTarget));
            }}
          >
            <header>
              <h2>{title}</h2>
              <button
                type="button"
                aria-label="Đóng"
                onClick={() => setEditor(null)}
              >
                <X />
              </button>
            </header>
            {editor.mode === "pick" ? (
              <>
                <input
                  placeholder="Tìm nhiệm vụ…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <div className={s.choices}>
                  {tasks
                    .filter(
                      (t) =>
                        ["todo", "in_progress"].includes(t.status) &&
                        t.title.toLowerCase().includes(query.toLowerCase()),
                    )
                    .map((t) => {
                      const existing = day.find((i) => i.task === t.id);
                      return (
                        <label key={t.id}>
                          <input
                            type="radio"
                            required
                            name="task"
                            value={t.id}
                            disabled={existing?.slot === editor.slot}
                          />
                          {t.title}
                          {existing && <small>{names[existing.slot]}</small>}
                        </label>
                      );
                    })}
                </div>
                <a href="/tasks">Quản lý nhiệm vụ</a>
              </>
            ) : editor.mode === "settings" ? (
              <>
                <label>
                  Bắt đầu buổi chiều
                  <input
                    type="time"
                    name="noon"
                    required
                    defaultValue={board.noon}
                  />
                </label>
                <label>
                  Bắt đầu buổi tối
                  <input
                    type="time"
                    name="evening"
                    required
                    defaultValue={board.evening}
                  />
                </label>
              </>
            ) : editor.mode === "remove" ? (
              <p>
                {editor.note
                  ? editor.note.text
                  : "Task gốc vẫn được giữ. Các bước nháp trong thẻ này sẽ bị gỡ cùng lịch."}
              </p>
            ) : editor.mode === "import" ? (
              <>
                {legacy(editor.row!).map((n) => (
                  <p key={n.id}>{n.text}</p>
                ))}
                <p>
                  Nhập vào tài khoản hiện tại và giữ bản cũ trên trình duyệt.
                </p>
              </>
            ) : (
              <input
                name="text"
                required
                maxLength={160}
                defaultValue={editor.note?.text}
                placeholder="Nhập nội dung…"
              />
            )}
            {editor.mode === "promote" && (
              <>
                <p>Nên làm · 25 phút dự kiến</p>
                <select
                  value={target}
                  onChange={(e) => setTarget(Number(e.target.value))}
                >
                  {names.map((v, j) => (
                    <option key={v} value={j}>
                      {j === editor.slot ? "Giữ vị trí · " : "Chuyển sang "}
                      {v}
                    </option>
                  ))}
                  <option value={-1}>Chỉ lưu vào Tasks</option>
                </select>
              </>
            )}
            {eligible &&
              target >= 0 &&
              ["pick", "promote"].includes(editor.mode) && (
                <label>
                  <input type="checkbox" name="plan" /> Thêm vào Kế hoạch hôm
                  nay
                </label>
              )}
            <button className={s.primary} disabled={busy || waiting}>
              {waiting
                ? "Đang lưu…"
                : editor.mode === "remove"
                  ? "Xác nhận"
                  : "Lưu"}
            </button>
          </form>
        )}
      </dialog>
    </section>
  );
}
