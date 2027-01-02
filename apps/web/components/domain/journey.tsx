"use client";
import { useFocusSessionSnapshot } from "@/lib/client/focus-session-sync";
import { useEffect, useLayoutEffect, useRef, useState, type DragEvent } from "react";
import {
  Sun,
  Sunrise,
  Route as RouteIcon,
  Columns3,
  ListOrdered,
  Moon,
  Flag,
  Medal,
  History,
  Check,
  Target,
  ChevronLeft,
  ChevronRight,
  X,
  Play,
  Pause,
} from "lucide-react";
import { journey, skyAt, nextStop } from "@/lib/domain/roadmap";
import { routeCurve, routeGridPosition } from "@/lib/domain/route-curve";
import type { useRoadmap } from "@/components/shell/roadmap";
import { AiRobotAvatar } from "@/components/ui/ai-robot-avatar";
import s from "./journey.module.css";

type State = NonNullable<ReturnType<typeof useRoadmap>>;
type Route = ReturnType<typeof journey>;

type RouteLine = { path: string; done: boolean };
const layouts = [
  ["path", RouteIcon, "Hành trình", "Journey"],
  ["stages", Columns3, "Theo buổi", "Periods"],
  ["timeline", ListOrdered, "Dòng thời gian", "Timeline"],
] as const;
type Layout = (typeof layouts)[number][0];
const layoutKey = "focusgate:roadmap:layout";
function useRouteLines(compact: boolean, rows: Route["rows"], layout: Layout) {
  const container = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState<RouteLine[]>([]);
  const [columns, setColumns] = useState(1);
  useLayoutEffect(() => {
    const root = container.current;
    if (!root || compact) return;
    const measure = () => {
      const box = root.getBoundingClientRect();
      if (!box.width) return;
      const count = Math.max(1, Math.min(7, Math.floor((box.width - 58) / (box.width < 550 ? 118 : 148))));
      setColumns(count);
      const pins = Array.from(root.querySelectorAll<HTMLElement>("[data-route-pin]")).map((el) => {
        const r = el.getBoundingClientRect();
        return {
          x: r.left + r.width / 2 - box.left,
          y: r.top + r.height / 2 - box.top,
          row: Number(el.closest<HTMLElement>("[data-route-row]")?.dataset.routeRow ?? 0),
          stage: el.closest("[data-period]"),
          done: el.dataset.done === "true",
        };
      });
      const next = pins.slice(1).map((p, i) => {
        const from = pins[i]!;
        let path: string;
        if (layout === "stages" && p.stage !== from.stage && p.x > from.x + 50) {
          // Cross through the gutter, clear of titles and period controls.
          const rect = from.stage!.getBoundingClientRect();
          const gutter = rect.right - box.left + 12;
          const below = rect.bottom - box.top + 10;
          path = routeCurve([from, { x: from.x, y: below }, { x: gutter, y: below },
            { x: gutter, y: p.y }, p], 18);
        } else if (layout !== "path" || Math.abs(from.y - p.y) < 2) {
          path = routeCurve([from, p]);
        } else {
          const edge = from.row % 2 ? 8 : box.width - 8;
          path = routeCurve([from, { x: edge, y: from.y }, { x: edge, y: p.y }, p], 40);
        }
        return { path, done: from.done };
      });
      setLines((old) => JSON.stringify(old) === JSON.stringify(next) ? old : next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    root.querySelectorAll("[data-route-pin], [data-route-row], [data-period]").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [compact, rows, columns, layout]);
  return { container, lines, columns };
}
export function Timing({
  stage,
  vi = true,
}: {
  stage: Route["stages"][number];
  vi?: boolean;
}) {
  if (!stage.entries.length) return null;
  return (
    <div className={s.timing} data-over={!!stage.over}>
      {stage.earned
        ? vi
          ? "✓ Hoàn thành chặng"
          : "✓ Stage complete"
        : !stage.load
          ? vi
            ? "Chờ xác nhận"
            : "Awaiting confirmation"
          : !stage.capacity
            ? vi
              ? "Đã hết buổi · còn " + stage.load + " phút"
              : "Period ended · " + stage.load + " min left"
            : stage.over
              ? vi
                ? "Vượt " + stage.over + " phút · còn " + stage.load + " phút"
                : "Over by " + stage.over + " min · " + stage.load + " min left"
              : (vi ? "Còn " : "") +
                stage.load +
                (vi ? " phút · dự kiến xong " : " min · ETA ") +
                stage.finish}
    </div>
  );
}
export function Journey({
  route,
  state,
  date,
  compact = false,
  vi = true,
  active,
  view = -1,
  chooseSlot,
  jump,
  dragOver,
  drop,
  hover,
}: {
  route: Route;
  state: State;
  date: string;
  compact?: boolean;
  vi?: boolean;
  active?: string | null;
  view?: number;
  chooseSlot?: (slot: number) => void;
  jump?: (id: string, slot: number) => void;
  dragOver?: (slot: number) => void;
  drop?: (event: DragEvent, slot: number, before?: string) => void;
  hover?: number;
}) {
  const { board, minute, today, slot, zone, busy, save } = state;
  const t = (a: string, b: string) => (vi ? a : b);
  const { rows, stages, goal, ratio } = route;
  const [layout, setLayout] = useState<Layout>("path");
  useEffect(() => {
    if (compact) return;
    try {
      const saved = localStorage.getItem(layoutKey);
      const match = layouts.find(([key]) => key === saved);
      if (match) setLayout(match[0]);
    } catch { /* Keep the default when storage is disabled. */ }
  }, [compact]);
  const { container, lines, columns } = useRouteLines(compact, rows, layout);
  const sky = skyAt(minute),
    live = date === today;
  const session = useFocusSessionSnapshot();
  const current = live ? (active ?? session?.taskId) : null;
  const next = nextStop(route, live ? slot : 0, current);
  const currentRow = rows.find((i) => i.task === current && !i.done);
  const marker = currentRow ?? next;
  const [replay, show] = useState(-1),
    [playing, play] = useState(false);
  const badges = [
    t("Bình minh", "Sunrise"),
    t("Nắng vàng", "Sunbeam"),
    t("Trăng sao", "Starlight"),
  ];
  const earned = stages.filter((i) => i.earned).length;
  const [spark, toggle] = useState(false);
  const [selecting, select] = useState(false);
  useEffect(() => {
    if (!playing) return;
    if (replay >= rows.length - 1) {
      play(false);
      return;
    }
    const id = setTimeout(() => show((i) => i + 1), 2400);
    return () => clearTimeout(id);
  }, [replay, playing, rows.length]);
  const frame = rows[replay];
  const names = vi
    ? ["Sáng", "Chiều", "Tối"]
    : ["Morning", "Afternoon", "Evening"];
  const complete = ratio === 1;
  const clock = live ? sky.label : date;
  const Orb = sky.daylight ? Sun : Moon;
  const bounds = [
    0,
    ...[board.noon, board.evening].map(
      (v) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3)),
    ),
    1440,
  ];
  const point = live
    ? (slot + (minute - bounds[slot]!) / (bounds[slot + 1]! - bounds[slot]!)) /
      3
    : 0;
  const sequence = [...rows].sort(
    (a, b) =>
      Number(b.done) - Number(a.done) ||
      (a.completedAt ?? "").localeCompare(b.completedAt ?? ""),
  );
  const entry = sequence[replay];
  const positions = new Map(rows.map((r, index) => [r.id, index]));
  const widths = stages.map(({ entries }) => Math.min(columns, Math.max(1, entries.length)));
  const offsets = stages.map((_, j) => stages.slice(0, j).reduce(
    (total, stage, i) => total + Math.ceil(stage.entries.length / widths[i]!), 0,
  ));
  return (
    <div className={s.journey} data-compact={compact}>
      <div className={s.info}>
        <div className={s.head}>
          <button
            disabled={!rows.length || busy}
            onClick={() => select(!selecting)}
            aria-expanded={selecting}
          >
            <Target size={17} />
            <span>
              {goal
                ? (goal.done ? "✓ " : "") + goal.title
                : rows.length
                  ? t("Chọn đích đến", "Choose a goal")
                  : t("Xếp việc để chọn đích", "Schedule a task first")}
            </span>
          </button>
          <button
            disabled={!rows.length}
            onClick={() => {
              show(frame ? -1 : 0);
              play(!frame);
            }}
          >
            <History size={16} />
            {t("Xem lại", "Replay")}
          </button>
        </div>
        {selecting && (
          <select
            autoFocus
            aria-label={t("Mục tiêu trong ngày", "Daily goal")}
            disabled={busy}
            value={goal?.task ?? ""}
            onChange={async (e) => {
              const goals = { ...board.goals };
              if (e.target.value) goals[date] = e.target.value;
              else delete goals[date];
              if (await save({ ...board, goals })) select(false);
            }}
          >
            <option value="">{t("Không đặt mục tiêu", "Clear goal")}</option>
            {rows.map((r) => (
              <option key={r.id} value={r.task}>
                {r.title}
              </option>
            ))}
          </select>
        )}
        <div className={s.meta}>
          <div>
            {next ? (
              <>
                {t("Tiếp theo", "Next")} · <strong>{next.title}</strong>
              </>
            ) : complete ? (
              t("Đã về đích!", "All done!")
            ) : (
              t("Sẵn sàng lên đường", "Ready to go")
            )}
          </div>
          <div className={s.medals}>
            {stages.map((stage, i) => (
              <span
                key={i}
                data-earned={stage.earned}
                title={badges[i]}
                aria-label={badges[i] + (stage.earned ? " ✓" : "")}
              >
                <Medal size={16} />
                {!compact && badges[i]}
              </span>
            ))}
            {earned > 0 && (
              <button
                aria-pressed={spark}
                title={t("Phần thưởng · Bầu trời sao", "Reward · Starry sky")}
                onClick={() => toggle(!spark)}
              >
                ✦ {spark ? t("Tắt sao", "Hide") : t("Bật sao", "Stars")}
              </button>
            )}
          </div>
        </div>
        {entry && (
          <div className={s.replay}>
            <div>
              {replay + 1}/{rows.length} · {names[entry.slot]} ·{" "}
              {entry.done ? (
                <>
                  <Check size={14} />
                  {entry.completedAt
                    ? new Date(entry.completedAt).toLocaleTimeString("en-GB", {
                        hour: "2-digit",
                        minute: "2-digit",
                        timeZone: zone,
                      })
                    : t("Đã xong", "Done")}
                </>
              ) : (
                t("Còn lại", "Pending")
              )}
              <br />
              <strong>{entry.title}</strong>
            </div>
            <button
              aria-label={t("Trước", "Back")}
              disabled={!replay}
              onClick={() => {
                play(false);
                show(replay - 1);
              }}
            >
              <ChevronLeft />
            </button>
            <button
              aria-label={t("Phát hoặc dừng", "Play or pause")}
              onClick={() => {
                if (replay === rows.length - 1) show(0);
                play(!playing);
              }}
            >
              {playing ? <Pause /> : <Play />}
            </button>
            <button
              aria-label={t("Sau", "Forward")}
              disabled={replay === rows.length - 1}
              onClick={() => {
                play(false);
                show(replay + 1);
              }}
            >
              <ChevronRight />
            </button>
            <button
              aria-label={t("Đóng xem lại", "Close replay")}
              onClick={() => {
                play(false);
                show(-1);
              }}
            >
              <X />
            </button>
          </div>
        )}
      </div>
      {!compact && (
        <div className={s.layouts} role="group" aria-label={t("Kiểu Roadmap", "Roadmap layout")}>
          {layouts.map(([key, Icon, label, en]) => (
            <button key={key} type="button" aria-pressed={layout === key}
              onClick={() => {
                setLayout(key);
                try { localStorage.setItem(layoutKey, key); } catch { /* Session only */ }
              }}>
              <Icon size={16} aria-hidden />{t(label, en)}
            </button>
          ))}
        </div>
      )}
      <div
        role="navigation"
        className={s.map}
        data-layout={compact ? undefined : layout}
        aria-label={t("Lộ trình trong ngày", "Day route")}
        data-spark={earned > 0 && spark}
      >
        {live && (
          <div className={s.sunline} title={zone}>
            <time
              className={s.orb}
              data-day={sky.daylight}
              style={{
                left: point * 100 + "%",
                top: 36 - 104 * point * (1 - point),
              }}
            >
              <Orb size={22} fill="currentColor" />
              {clock}
            </time>
          </div>
        )}
        <div className={s.legs} ref={container}>
          {!compact && (
            <svg className={s.routeLines} aria-hidden="true">
              {lines.map((line, i) => <path key={i} d={line.path} data-done={line.done} />)}
            </svg>
          )}
          {stages.map((stage, j) => {
            const here = live && slot === j;
            const PeriodIcon = [Sunrise, Sun, Moon][j]!;
            const heading = (
              <>
                {!compact && <PeriodIcon aria-hidden size={16} />}
                {names[j]}{" "}
                <b>
                  {stage.entries.filter((r) => r.done).length}/
                  {stage.entries.length}
                </b>
              </>
            );
            return (
              <div
                key={j}
                className={s.leg}
                data-period={j}
                data-here={here}
                data-over={hover === j}
                onDragOver={(e) => {
                  if (dragOver) {
                    e.preventDefault();
                    dragOver(j);
                  }
                }}
                onDrop={(e) => drop?.(e, j)}
              >
                {chooseSlot ? (
                  <button
                    className={s.period}
                    aria-label={names[j]}
                    aria-current={here ? "step" : undefined}
                    aria-pressed={view === j}
                    onClick={() => chooseSlot(j)}
                  >
                    {heading}
                  </button>
                ) : (
                  <div className={s.period}>{heading}</div>
                )}
                <div className={s.nodes} style={!compact ? { "--route-columns": widths[j] } as React.CSSProperties : undefined}>
                  {!compact && stage.entries.length === 0 && (
                    <div className={s.empty}>
                      {t("Chưa xếp việc", "No tasks")}
                    </div>
                  )}
                  {stage.entries.map((row, k) => {
                    const index = positions.get(row.id)!;
                    const stageFirstRow = offsets[j]!;
                    const width = widths[j]!;
                    const routePosition = routeGridPosition(stageFirstRow * width + k, width);
                    const focus = currentRow?.id === row.id;
                    const label = row.done
                      ? t("Đã xong", "Done")
                      : focus
                        ? session?.status === "paused"
                          ? t("Tạm dừng", "Paused")
                          : t("Đang tập trung", "In focus")
                        : row.left === 0
                          ? t("Chờ xác nhận", "Confirm")
                          : date < today || (live && j < slot)
                            ? t("Còn dở", "Unfinished")
                            : row.id === next?.id
                              ? t("Tiếp theo", "Next")
                              : t("Chưa làm", "Pending");
                    return (
                      <button
                        key={row.id}
                        className={s.node}
                        data-side={
                          compact ? (index % 2 ? "right" : "left") : undefined
                        }
                        data-done={row.done}
                        data-marker={row.id === marker?.id}
                        data-route-row={routePosition.row}
                        data-replay={row.id === entry?.id}
                        style={!compact && layout === "path" ? {
                          gridRow: routePosition.row - stageFirstRow + 1,
                          gridColumn: routePosition.column,
                        } : undefined}
                        onClick={() => jump?.(row.id, j)}
                        title={row.title + " · " + label}
                        onDrop={(e) => drop?.(e, j, row.id)}
                      >
                        {compact && (
                          <svg
                            className={s.segment}
                            viewBox="0 0 100 100"
                            preserveAspectRatio="none"
                            aria-hidden="true"
                          >
                            <path
                              d="M0 0 L100 100"
                              vectorEffect="non-scaling-stroke"
                            />
                          </svg>
                        )}
                        <span className={s.pin} data-route-pin data-done={row.done}>
                          {row.done ? (
                            <Check />
                          ) : goal?.id === row.id ? (
                            <Flag />
                          ) : compact ? (
                            index + 1
                          ) : (
                            k + 1
                          )}
                          {row.id === marker?.id && (
                            <span className={s.bot}>
                              <AiRobotAvatar size={40} mood="focus" />
                            </span>
                          )}
                        </span>
                        {!compact && index === rows.length - 1 && (
                          <span className={s.finish} data-route-pin data-reverse={routePosition.row % 2 === 1}
                            title={t("Đích đến", "Finish")}>
                            <Flag size={16} fill={complete ? "currentColor" : "none"} />
                            {complete && <span className={s.bot}><AiRobotAvatar size={36} mood="success" /></span>}
                          </span>
                        )}
                        {compact && <span className={s.part}>{names[j]}</span>}
                        <strong>{row.title}</strong>
                        {!compact && layout === "timeline" && row.left > 0 && (
                          <span className={s.duration}>{row.left} {t("phút", "min")}</span>
                        )}
                        <span className={s.status}>{label}</span>
                      </button>
                    );
                  })}

                </div>
              </div>
            );
          })}
          {compact && !rows.length && (
            <div className={s.blank}>{t("Chưa xếp việc", "No tasks")}</div>
          )}
          {compact && (
            <div
              className={s.finish}
              data-route-pin
              data-side={rows.length % 2 ? "right" : "left"}
              title={t("Đích đến", "Finish")}
            >
              <Flag size={18} fill={complete ? "currentColor" : "none"} />
              {!marker && (
                <span className={s.bot}>
                  <AiRobotAvatar
                    size={40}
                    mood={complete ? "success" : "idle"}
                  />
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
