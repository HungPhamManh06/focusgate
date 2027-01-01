"use client";
import { useState, useEffect, useRef } from "react";
import {
  Check,
  Pin,
  Sun,
  Moon,
  ChevronDown,
  Expand,
  SlidersHorizontal,
} from "lucide-react";
import { AiRobotAvatar } from "@/components/ui/ai-robot-avatar";
import type { useRoadmap } from "@/components/shell/roadmap";
import { journey, nextStop, skyAt } from "@/lib/domain/roadmap";
import { useSaved } from "./studio-tools";
import s from "./studio-roadmap.module.css";

export function MiniRoadmap({
  state,
  taskId,
  vi,
  hidden,
  running,
  open,
}: {
  state: NonNullable<ReturnType<typeof useRoadmap>>;
  taskId?: string | null;
  vi: boolean;
  hidden: boolean;
  running: boolean;
  open: (id: string) => void;
}) {
  const [mini, fold] = useSaved("roadMini", false);
  const [pin, setPin] = useSaved("roadPin", false);
  const [opacity, setOpacity] = useSaved("roadOpacity", 75);
  const [settings, adjust] = useState(false);
  const [hover, peek] = useState("");
  const [idle, setIdle] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const { board, today, minute, slot, tasks, plan } = state;
  const route = journey(board, today, today, minute, tasks, plan);
  const { rows, stages, count, ratio } = route;
  const active = rows.find((r) => !r.done && r.task === taskId);
  const next = nextStop(route, slot, taskId);
  const current = active ?? next;
  const preview = rows.find((r) => r.id === hover) ?? current;
  const t = (a: string, b: string) => (vi ? a : b);
  const status = (r: (typeof rows)[number]) =>
    r.done
      ? t("Đã xong", "Done")
      : r === active
        ? t("Đang tập trung", "In focus")
        : r === next
          ? t("Tiếp theo", "Next")
          : r.slot < slot
            ? t("Qua buổi", "Overdue")
            : t("Chưa xong", "Open");
  const score =
    count + "/" + rows.length + " · " + Math.round(ratio * 100) + "%";
  const sky = skyAt(minute);
  const bounds = [
    0,
    ...[board.noon, board.evening].map(
      (v) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3)),
    ),
    1440,
  ];
  const time =
    (slot + (minute - bounds[slot]!) / (bounds[slot + 1]! - bounds[slot]!)) / 3;
  const group = stages[current?.slot ?? slot]!.entries;
  const position = current
    ? (current.slot + (group.indexOf(current) + 0.5) / group.length) / 3
    : rows.length
      ? 1
      : time;
  const finished = ratio === 1;
  const bot = <AiRobotAvatar size={30} mood={finished ? "success" : "focus"} />;
  const auto = running && !pin && !settings && !hidden;
  useEffect(() => {
    setIdle(0);
    if (!auto) return;
    let last = Date.now();
    const wake = () => {
      last = Date.now();
      setIdle(0);
    };
    const id = setInterval(() => {
      const ms = Date.now() - last;
      setIdle(ms >= 15000 ? 2 : ms >= 5000 ? 1 : 0);
    }, 500);
    const events = [
      "pointermove",
      "pointerdown",
      "keydown",
      "focus",
      "touchstart",
    ];
    events.forEach((e) => window.addEventListener(e, wake, { passive: true }));
    return () => {
      clearInterval(id);
      events.forEach((e) => window.removeEventListener(e, wake));
    };
  }, [auto, current?.id, finished]);
  const centerPosition = current ? position : null;
  useEffect(() => {
    const el = track.current;
    if (!el || hidden) return;
    const center = () => {
      el.scrollLeft =
        el.scrollWidth * (centerPosition ?? 0) - el.clientWidth / 2;
    };
    const observer = new ResizeObserver(center);
    observer.observe(el);
    return () => observer.disconnect();
  }, [mini, hidden, current?.id, rows.length, finished, centerPosition]);
  const expand = t("Mở rộng Roadmap", "Expand roadmap");
  return (
    <div
      className={s.wrap}
      style={{ visibility: hidden ? "hidden" : "visible" }}
      data-idle={idle}
    >
      <div
        className={s.bar}
        data-mini={mini}
        style={{ backgroundColor: "rgb(19 14 39 / " + opacity + "%)" }}
      >
        {mini ? (
          <button className={s.pill} onClick={() => fold(false)}>
            {bot} {score}
          </button>
        ) : (
          <>
            <div className={s.top}>
              <button
                title={t("Thu gọn", "Minimize")}
                aria-label={t("Thu gọn", "Minimize")}
                onClick={() => {
                  fold(true);
                  adjust(false);
                }}
              >
                <ChevronDown size={17} />
              </button>
              <button
                className={s.title}
                onClick={() => open(preview?.id ?? "")}
              >
                {preview
                  ? status(preview) + " · " + preview.title
                  : finished
                    ? t("Đã về đích!", "All done!")
                    : t("Xếp việc hôm nay", "Plan today")}
              </button>
              <span>{score}</span>
              <button
                aria-label={t("Độ trong suốt", "Opacity")}
                aria-pressed={settings}
                onClick={() => adjust(!settings)}
              >
                <SlidersHorizontal size={15} />
              </button>
            </div>
            <div className={s.track} ref={track}>
              <div
                className={s.line}
                style={{
                  minWidth:
                    Math.max(...stages.map((g) => g.entries.length)) * 3 * 36,
                }}
              >
                {stages.map(({ entries }, j) => (
                  <div key={j} className={s.group}>
                    <button
                      className={s.name}
                      aria-current={slot === j ? "time" : undefined}
                      onClick={() => open("")}
                    >
                      {
                        (vi
                          ? ["Sáng", "Chiều", "Tối"]
                          : ["Morning", "Afternoon", "Evening"])[j]
                      }
                    </button>
                    <div className={s.nodes}>
                      {entries.map((r, i) => {
                        const label = r.title + " · " + status(r);
                        return (
                          <button
                            key={r.id}
                            title={label}
                            aria-label={label}
                            aria-current={r === active ? "step" : undefined}
                            data-done={r.done}
                            data-late={!r.done && r.slot < slot}
                            onMouseEnter={() => peek(r.id)}
                            onMouseLeave={() => peek("")}
                            onFocus={() => peek(r.id)}
                            onBlur={() => peek("")}
                            onClick={() => {
                              peek("");
                              open(r.id);
                            }}
                          >
                            <span>{r.done ? <Check size={13} /> : i + 1}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
                <span
                  className={s.sky}
                  title={sky.label}
                  style={{
                    left: "clamp(26px," + time * 100 + "%,100% - 26px)",
                  }}
                >
                  {sky.daylight ? <Sun size={15} /> : <Moon size={15} />}{" "}
                  {sky.label}
                </span>
                <span
                  className={s.bot}
                  data-won={finished}
                  style={{
                    left: "clamp(16px," + position * 100 + "%,100% - 16px)",
                  }}
                >
                  {bot}
                </span>
              </div>
            </div>
            {settings && (
              <label className={s.options}>
                {t("Độ đậm nền", "Opacity")}{" "}
                <input
                  type="range"
                  min="30"
                  max="100"
                  value={opacity}
                  onChange={(e) => setOpacity(Number(e.target.value))}
                />{" "}
                {opacity}%
              </label>
            )}
          </>
        )}
        <div className={s.tools}>
          <button
            aria-pressed={pin}
            aria-label={t("Ghim Roadmap", "Pin roadmap")}
            onClick={() => setPin(!pin)}
          >
            <Pin size={15} />
          </button>
          <button aria-label={expand} title={expand} onClick={() => open("")}>
            <Expand size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}
