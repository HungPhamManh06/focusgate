"use client";
import { useState } from "react";
import { ArrowLeft, ArrowUp, ArrowDown } from "lucide-react";
import type { useRoadmap } from "@/components/shell/roadmap";
import { Journey, Timing } from "@/components/domain/journey";
import { journey, place, type Item } from "@/lib/domain/roadmap";
import styles from "./studio.module.css";

export function StudioRoadmap({
  initial,
  state,
  taskId,
  vi,
}: {
  initial: string;
  state: NonNullable<ReturnType<typeof useRoadmap>>;
  taskId?: string | null;
  vi: boolean;
}) {
  const { board, slot, today, tasks, busy, save } = state;
  const [draft, setDraft] = useState("");
  const route = journey(board, today, today, state.minute, tasks, state.plan);
  const rows = board.items.filter((i) => i.date === today);
  const [selected, select] = useState(initial);
  const [step, setStep] = useState("");
  const [period, setPeriod] = useState<number | null>(null);
  const row = route.rows.find((r) => r.id === selected);
  const names = vi
    ? ["Sáng", "Chiều", "Tối"]
    : ["Morning", "Afternoon", "Evening"];
  const entries = row ? route.stages[row.slot]!.entries : [];
  const index = entries.findIndex((i) => i.id === selected);
  const move = (i: Item, before?: string) =>
    save({ ...board, items: place(board.items, i, before) });
  const picker = (value: number, change: (slot: number) => void) => (
    <select
      disabled={busy}
      aria-label={vi ? "Buổi" : "Period"}
      value={value}
      onChange={(e) => change(Number(e.target.value))}
    >
      {names.map((name, j) => (
        <option key={j} value={j}>
          {name}
        </option>
      ))}
    </select>
  );
  const update = (row: Item) =>
    save({
      ...board,
      items: board.items.map((i) => (i.id === row.id ? row : i)),
    });
  return (
    <div className={styles.journey}>
      {row ? (
        <section>
          <button
            onClick={() => {
              select("");
              setStep("");
            }}
          >
            <ArrowLeft size={16} /> Roadmap
          </button>
          <h3>{row.title}</h3>
          <small>
            {row.done
              ? vi
                ? "Đã xong"
                : "Done"
              : row.task === taskId
                ? vi
                  ? "Đang tập trung"
                  : "In focus"
                : vi
                  ? "Chưa xong"
                  : "Unfinished"}{" "}
            · {row.left} {vi ? "phút còn lại" : "min left"}
          </small>
          <div>
            <div>
              {picker(row.slot, (slot) => move({ ...row, slot }))}
              <button
                aria-label={vi ? "Lên" : "Up"}
                disabled={busy || index <= 0}
                onClick={() => move(row, entries[index - 1]?.id)}
              >
                <ArrowUp size={16} />
              </button>
              <button
                aria-label={vi ? "Xuống" : "Down"}
                disabled={busy || index >= entries.length - 1}
                onClick={() => move(row, entries[index + 2]?.id)}
              >
                <ArrowDown size={16} />
              </button>
            </div>
          </div>
          <Timing stage={route.stages[row.slot]!} vi={vi} />
          {row.steps.map((n) => (
            <label key={n.id}>
              <input
                type="checkbox"
                disabled={busy}
                checked={n.done}
                onChange={() =>
                  update({
                    ...row,
                    steps: row.steps.map((x) =>
                      x.id === n.id ? { ...x, done: !x.done } : x,
                    ),
                  })
                }
              />{" "}
              {n.text}
            </label>
          ))}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                !busy &&
                step.trim() &&
                (await update({
                  ...row,
                  steps: [
                    ...row.steps,
                    { id: crypto.randomUUID(), text: step.trim(), done: false },
                  ],
                }))
              )
                setStep("");
            }}
          >
            <input
              disabled={busy}
              maxLength={160}
              value={step}
              onChange={(e) => setStep(e.target.value)}
              placeholder={vi ? "Thêm bước nhỏ" : "New step"}
            />
            <button disabled={busy || !step.trim()}>
              {vi ? "Thêm" : "Add"}
            </button>
          </form>
        </section>
      ) : (
        <>
          <Journey
            key={today}
            state={state}
            route={route}
            date={today}
            vi={vi}
            compact
            jump={select}
            active={taskId}
          />
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!draft.trim() || busy) return;
              const text = draft;
              const row: Item = {
                id: crypto.randomUUID(),
                slot: period ?? slot,
                date: today,
                draft: { id: crypto.randomUUID(), text, done: false },
                steps: [],
              };
              if (await save({ ...board, items: [...board.items, row] }))
                setDraft((prev) => (prev === text ? "" : prev));
            }}
          >
            {picker(period ?? slot, setPeriod)}
            <input
              maxLength={160}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                vi ? "Ghi nháp cho buổi này" : "Draft for this period"
              }
              aria-label={vi ? "Ghi nháp" : "Draft"}
            />
            <button disabled={busy || !draft.trim()}>
              {vi ? "Thêm" : "Add"}
            </button>
          </form>
          {rows.map(
            (i) =>
              i.draft && (
                <label key={i.id}>
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={i.draft.done}
                    onChange={() =>
                      update({
                        ...i,
                        draft: { ...i.draft!, done: !i.draft!.done },
                      })
                    }
                  />{" "}
                  {names[i.slot]} · {i.draft.text}
                </label>
              ),
          )}
        </>
      )}
    </div>
  );
}
