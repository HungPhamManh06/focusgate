"use client";

import { useEffect, useState } from "react";
import { Check, Pause, Play, RotateCcw } from "lucide-react";
import { FocusIsland } from "@/components/shell/focus-island";

const tasks = ["Học IELTS", "Đọc sách", "Lên kế hoạch ngày mai"];
export function SessionPreview() {
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    if (!demo) return;
    let index = 0,
      playing = true,
      position = 0,
      volume = 0.6,
      stamp = Date.now();
    function emit() {
      window.postMessage(
        {
          type: "fg-media-state",
          payload: {
            title: ["Mây tháng tư", "Sau cơn mưa", "Bên hiên nhà"][index],
            artist: "FocusGate · Mô phỏng",
            playing,
            position,
            volume,
            stamp,
            duration: 300,
            source: "Demo",
          },
        },
        location.origin,
      );
    }
    function command(e: MessageEvent) {
      if (
        e.source !== window ||
        e.origin !== location.origin ||
        e.data?.type !== "fg-media-control"
      )
        return;
      const { command, value } = e.data;
      if (playing) position += (Date.now() - stamp) / 1000;
      stamp = Date.now();
      if (command === "toggle") playing = !playing;
      if (command === "next" || command === "prev") {
        index = (index + (command === "next" ? 1 : 2)) % 3;
        position = 0;
      }
      if (command === "seek") position = value;
      if (command === "volume") volume = value;
      emit();
    }
    window.addEventListener("message", command);
    emit();
    return () => {
      window.removeEventListener("message", command);
      window.postMessage(
        { type: "fg-media-state", payload: null },
        location.origin,
      );
    };
  }, [demo]);
  const [active, setActive] = useState(0);
  const [done, setDone] = useState<number[]>([]);
  const [remaining, setRemaining] = useState(1475);
  const [running, setRunning] = useState(true);
  const [end, setEnd] = useState(() => Date.now() + 1475000);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setRemaining(left);
      if (!left) setRunning(false);
    }, 1000);
    return () => clearInterval(timer);
  }, [end, running]);
  function start(i: number) {
    setActive(i);
    setRemaining(1500);
    setEnd(Date.now() + 1500000);
    setRunning(i >= 0);
  }
  function toggle(i: number) {
    const next = done.includes(i) ? done.filter((x) => x !== i) : [...done, i];
    setDone(next);
    if (i === active || active < 0)
      start(tasks.findIndex((_, j) => !next.includes(j)));
  }
  const time =
    String(Math.floor(remaining / 60)).padStart(2, "0") +
    ":" +
    String(remaining % 60).padStart(2, "0");
  return (
    <>
      {active >= 0 && (
        <FocusIsland
          vi
          title={tasks[active]!}
          time={time}
          paused={!running}
          progress={1 - remaining / 1500}
        >
          <button
            className="rounded-full bg-white px-5 py-3 text-sm font-semibold text-black"
            onClick={() => {
              if (!remaining) return start(active);
              setEnd(Date.now() + remaining * 1000);
              setRunning(!running);
            }}
          >
            {!remaining ? "Làm lại" : running ? "Tạm dừng" : "Tiếp tục"}
          </button>
          <button
            onClick={() => toggle(active)}
            className="rounded-full bg-white/10 px-4 py-3 text-sm"
          >
            Hoàn tất
          </button>
        </FocusIsland>
      )}
      <section className="surface-card mt-5 p-4 sm:p-6" data-zen-hide="true">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">
            Việc hôm nay{" "}
            <span className="ml-1 text-xs font-medium text-muted">
              {done.length}/3
            </span>
          </h2>
          <button
            aria-pressed={demo}
            className="rounded-full bg-accent-soft px-3 py-2 text-xs font-semibold"
            onClick={() => setDemo(!demo)}
          >
            {demo ? "Tắt mô phỏng" : "Thử thanh nhạc"}
          </button>
        </div>
        <div className="grid gap-2 lg:grid-cols-3">
          {tasks.map((task, i) => (
            <div
              key={task}
              className="fg-task relative flex items-center gap-2 px-3 py-2"
            >
              <button
                className="grid size-11 shrink-0 place-items-center"
                aria-label={"Hoàn thành " + task}
                aria-pressed={done.includes(i)}
                onClick={() => toggle(i)}
              >
                <span className="grid size-6 place-items-center rounded-full border border-muted">
                  {done.includes(i) && <Check size={16} />}
                </span>
              </button>
              <span
                className={
                  "flex-1 text-sm font-medium " +
                  (done.includes(i) ? "line-through text-muted" : "")
                }
              >
                {task}
              </span>
              <button
                className="grid size-11 shrink-0 place-items-center rounded-full bg-accent-soft text-accent"
                aria-label={active === i ? "Bật hoặc tạm dừng" : "Chọn " + task}
                onClick={() => {
                  if (done.includes(i)) return toggle(i);
                  if (active !== i || !remaining) return start(i);
                  setEnd(Date.now() + remaining * 1000);
                  setRunning(!running);
                }}
              >
                {done.includes(i) ? (
                  <RotateCcw size={15} />
                ) : active === i && running ? (
                  <Pause size={16} />
                ) : (
                  <Play size={16} />
                )}
              </button>
              {active === i && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 h-0.5 bg-accent"
                  style={{ width: 100 - remaining / 15 + "%" }}
                />
              )}
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
