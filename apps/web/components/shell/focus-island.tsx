"use client";
import { useCompanionSurface } from "./use-companion";
import {
  useRest,
  openRest,
  clearRest,
  restClock,
  pauseOrResume,
} from "@/lib/client/rest-clock";
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type CSSProperties,
} from "react";
import {
  Bot,
  ChevronDown,
  Coffee,
  Pause,
  Play,
  ListChecks,
  Headphones,
  PenLine,
  WifiOff,
} from "lucide-react";
import { useIslandSettings } from "./island-studio";
import { useIslandAudio, Wave, Player } from "./island-audio";
import { IslandQuick, Reminder } from "./island-quick";
import { useIslandContext, NextTask } from "./island-context";
import { useWeather, IslandClock, WeatherSettings } from "./island-weather";
import { minutesLeft } from "@/lib/domain/island";

type Props = {
  title: string;
  time: string;
  progress: number;
  vi: boolean;
  paused?: boolean;
  rest?: boolean;
  idle?: boolean;
  children?: ReactNode;
};

function IslandSongTitle({ title }: { title: string }) {
  const viewport = useRef<HTMLSpanElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  const [overflow, setOverflow] = useState(0);

  useEffect(() => {
    const outer = viewport.current;
    const inner = text.current;
    if (!outer || !inner) return;
    const measure = () => setOverflow(Math.max(0, inner.scrollWidth - outer.clientWidth));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(outer);
    observer.observe(inner);
    return () => observer.disconnect();
  }, [title]);

  return (
    <span
      ref={viewport}
      className="di-song-title"
      title={title}
      data-scrolling={overflow > 1 || undefined}
      style={{
        "--song-travel": `-${overflow}px`,
        "--song-duration": `${Math.max(4, overflow / 24 + 2)}s`,
      } as CSSProperties}
    >
      <span ref={text} className="di-song-title-text">{title}</span>
    </span>
  );
}
type Tab = "music" | "focus" | "quick";

function useTint(url: string) {
  const [tint, set] = useState("");
  useEffect(() => {
    set("");
    if (!url) return;
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      try {
        const ctx = document.createElement("canvas").getContext("2d");
        if (!ctx) return;
        ctx.drawImage(image, 0, 0, 1, 1);
        const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
        set(
          "rgb(" +
            [r, g, b].map((n) => Math.round(132 + (n ?? 0) * 0.48)).join(" ") +
            ")",
        );
      } catch {}
    };
    image.src = url;
    return () => {
      image.onload = null;
    };
  }, [url]);
  return tint || "#a1d6ff";
}

export function FocusIsland({
  title,
  time,
  progress,
  vi,
  paused,
  rest,
  idle,
  children,
}: Props) {
  const { prefs } = useIslandSettings();
  const { owner, preview, task, prompt, dismiss, clock, zone } =
    useIslandContext();
  const song = useIslandAudio(prefs.external, preview);
  const [expanded, open] = useState(false);
  const [tab, select] = useState<Tab | null>(null);
  const [offline, setOffline] = useState(false);
  const [interaction, touch] = useState(0);
  const host = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const islandBot = useCompanionSurface("island");
  const start = useRef(0);
  const tint = useTint(
    prefs.accent === "album" && !prefs.privacy ? song?.artwork || "" : "",
  );
  const color = (
    {
      album: tint,
      violet: "#c4b5fd",
      gold: "#ffda88",
      theme: "color-mix(in srgb,var(--accent) 52%,white)",
      mint: rest ? "#99d6ff" : paused ? "#ffcb71" : "#9beac6",
    } as Record<string, string>
  )[prefs.accent];
  const active =
    tab === "quick" && expanded
      ? "quick"
      : song && (tab === "music" || (!tab && idle))
        ? "music"
        : "focus";
  const music = active === "music" && song;
  // A suggested task or a paused track is not an active session.
  const quiet = !!idle && !song?.playing && !prompt && !expanded && !preview;
  const [idleElapsed, setIdleElapsed] = useState(false);
  useEffect(() => {
    if (!quiet) {
      setIdleElapsed(false);
      return;
    }
    const timeout = window.setTimeout(() => setIdleElapsed(true), 30_000);
    return () => window.clearTimeout(timeout);
  }, [quiet]);
  const showClock = quiet && (idleElapsed || (clock && !song));
  const weather = useWeather(
    !!idle &&
      !preview &&
      prefs.enabled &&
      !prefs.privacy &&
      (!!showClock || expanded),
  );
  const side = music ? "focus" : "music";
  function close() {
    if (prompt) dismiss?.();
    open(false);
    if (tab === "quick") select(null);
  }
  useEffect(() => {
    const state = () => setOffline(!navigator.onLine);
    state();
    window.addEventListener("online", state);
    window.addEventListener("offline", state);
    return () => {
      window.removeEventListener("online", state);
      window.removeEventListener("offline", state);
    };
  }, []);
  useEffect(() => {
    if (!song && tab === "music") select(null);
  }, [!!song, tab]);
  useEffect(() => {
    if (prompt && idle) {
      select("focus");
      open(true);
    }
  }, [idle, prompt]);
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (e.altKey && e.key.toLowerCase() === "i") {
        e.preventDefault();
        select("quick");
        open(true);
      }
      if (expanded && e.key === "Escape") {
        close();
        trigger.current?.focus();
      }
    }
    function outside(e: PointerEvent) {
      if (expanded && !host.current?.contains(e.target as Node)) close();
    }
    window.addEventListener("keydown", keys);
    document.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("keydown", keys);
      document.removeEventListener("pointerdown", outside);
    };
  }, [expanded, tab, prompt, dismiss]);
  useEffect(() => {
    if (!expanded || prompt || active === "quick" || prefs.delay === "always")
      return;
    const t = setTimeout(
      () => {
        if (
          !host.current?.matches(
            ":has(:focus-visible, input:active,select:focus,details[open])",
          )
        )
          open(false);
      },
      Number(prefs.delay) * 1000,
    );
    return () => clearTimeout(t);
  }, [expanded, prompt, active, prefs.delay, interaction]);
  const Icon = idle ? ListChecks : rest ? Coffee : paused ? Pause : Play;
  const label = idle
    ? vi
      ? "Việc tiếp theo"
      : "Next task"
    : rest
      ? vi
        ? "Nghỉ giải lao"
        : "Break"
      : paused
        ? vi
          ? "Tạm dừng"
          : "Paused"
        : vi
          ? "Đang tập trung"
          : "Focusing";
  const minutes = task ? minutesLeft(task) : 0;
  const timer =
    idle && clock
      ? ""
      : idle
        ? minutes
          ? minutes + "m"
          : task
            ? "✓"
            : ""
        : time;
  const name = prefs.privacy ? label : idle ? task?.title || title : title;
  const reminders = (
    <Reminder owner={owner} hidden={!idle || expanded} masked={prefs.privacy} />
  );
  if (idle && !expanded && !prefs.enabled && !song && !prompt) return reminders;
  return (
    <>
      {reminders}
      <div
        ref={host}
        data-focus-island=""
        data-phase={
          idle ? "idle" : rest ? "break" : paused ? "paused" : "focus"
        }
        data-open={expanded}
        data-clock={showClock || undefined}
        data-skin={prefs.skin}
        data-place={prefs.place}
        data-size={prefs.size}
        data-wave={prefs.wave}
        data-motion={prefs.motion}
        style={
          {
            "--di-color": color,
            "--di-opacity": Math.max(0.65, prefs.opacity / 100),
          } as CSSProperties
        }
        onPointerUp={() => touch((n) => n + 1)}
        onPointerDown={() => touch((n) => n + 1)}
        onKeyDown={() => touch((n) => n + 1)}
        onBlur={(e) => {
          if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))
            close();
        }}
      >
        <div
          className="flex items-center px-1"
          onTouchStart={(e) => (start.current = e.touches[0]!.clientX)}
          onTouchEnd={(e) => {
            if (
              song &&
              Math.abs(e.changedTouches[0]!.clientX - start.current) > 38
            )
              select(side);
          }}
        >
          <button
            className="flex min-h-11 min-w-0 flex-1 items-center gap-2 px-2 py-1 text-sm"
            ref={trigger}
            aria-expanded={expanded}
            onClick={() => (expanded ? close() : open(true))}
          >
            {showClock ? (
              <IslandClock
                temperature={prefs.privacy ? "" : weather.temperature}
                vi={vi}
                zone={zone}
              />
            ) : (
              <>
                {offline ? (
                  <WifiOff size={17} />
                ) : music ? (
                  !prefs.privacy && song.artwork ? (
                    <img
                      alt=""
                      referrerPolicy="no-referrer"
                      src={song.artwork}
                      className={
                        expanded
                          ? "size-9 shrink-0 rounded-xl object-cover"
                          : "size-7 shrink-0 rounded-lg object-cover"
                      }
                    />
                  ) : (
                    <Headphones size={18} />
                  )
                ) : (
                  <span className="relative grid size-7 shrink-0 place-items-center">
                    <svg
                      className="absolute inset-0 -rotate-90"
                      viewBox="0 0 28 28"
                      aria-hidden
                    >
                      <circle
                        cx="14"
                        cy="14"
                        r="12"
                        fill="none"
                        stroke="#ffffff32"
                        strokeWidth="2"
                      />
                      <circle
                        cx="14"
                        cy="14"
                        r="12"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        pathLength="100"
                        strokeDasharray="100"
                        strokeDashoffset={100 - progress * 100}
                        strokeLinecap="round"
                      />
                    </svg>
                    <Icon size={13} />
                  </span>
                )}
                <span className="min-w-0 flex-1 text-left font-medium text-white">
                  {music && !prefs.privacy ? (
                    <IslandSongTitle title={song.title} />
                  ) : (
                    <span className="block truncate">
                      {music ? "•••" : expanded ? label : name}
                    </span>
                  )}
                  {music && expanded && !prefs.privacy && (
                    <span className="block truncate text-xs font-normal opacity-75">
                      {song.artist || song.source}
                    </span>
                  )}
                </span>
                {music ? (
                  <Wave playing={song.playing} />
                ) : (
                  <strong className="tabular-nums">{timer}</strong>
                )}
              </>
            )}
            {!showClock && <ChevronDown size={14} />}
          </button>
          {song && !showClock && (
            <button
              className="di-switch"
              onClick={() => select(side)}
              aria-label={music ? label : vi ? "Nhạc" : "Music"}
            >
              {music ? (
                timer || <ListChecks size={16} />
              ) : prefs.wave === "off" ? (
                <Headphones size={16} />
              ) : (
                <Wave playing={song.playing} />
              )}
            </button>
          )}
        </div>
        {expanded && (
          <div className="di-panel">
            <div className="di-tabs">
              <button
                aria-pressed={active === "focus"}
                onClick={() => select("focus")}
              >
                <Icon size={15} />
                {idle
                  ? vi
                    ? "Việc"
                    : "Task"
                  : rest
                    ? vi
                      ? "Nghỉ"
                      : "Break"
                    : vi
                      ? "Tập trung"
                      : "Focus"}
              </button>
              {song && (
                <button aria-pressed={!!music} onClick={() => select("music")}>
                  <Headphones size={15} />
                  {vi ? "Nhạc" : "Music"}
                </button>
              )}
              <button
                aria-label={vi ? "Ghi nhanh" : "Capture"}
                aria-pressed={active === "quick"}
                onClick={() => select("quick")}
              >
                <PenLine size={16} />
              </button>
              {islandBot && prefs.buddy && !preview && (
                <button
                  aria-label="GateBot"
                  onClick={() => {
                    close();
                    window.dispatchEvent(new CustomEvent("focusgate:open-ai"));
                  }}
                >
                  <Bot size={18} />
                </button>
              )}
            </div>
            {offline && (
              <p role="status">{vi ? "Đang ngoại tuyến" : "Offline"}</p>
            )}
            {active === "quick" ? (
              <IslandQuick owner={owner} vi={vi} preview={preview} />
            ) : music ? (
              <Player song={song} vi={vi} />
            ) : idle ? (
              <>
                <NextTask key={task?.id} vi={vi} masked={prefs.privacy} />
                {!preview && !prefs.privacy && (
                  <WeatherSettings vi={vi} weather={weather} />
                )}
              </>
            ) : (
              <>
                <p className="mb-3 line-clamp-2 text-base font-semibold break-words text-white">
                  {name}
                </p>
                <div className="mb-4 h-1 overflow-hidden rounded-full bg-white/20">
                  <div
                    className="h-full rounded-full bg-current"
                    style={{ width: progress * 100 + "%" }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  {children}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </>
  );
}

export function BreakIsland({ vi }: { vi: boolean }) {
  const state = useRest();
  if (!state?.left)
    return <FocusIsland vi={vi} idle title="FocusGate" time="" progress={0} />;
  const paused = state.rest.pausedMs !== null;
  return (
    <FocusIsland
      rest
      vi={vi}
      paused={paused}
      title={
        paused
          ? vi
            ? "Đã tạm dừng nghỉ"
            : "Break paused"
          : vi
            ? "Nghỉ giải lao"
            : "Break"
      }
      progress={state.left / state.rest.duration}
      time={restClock(state.left)}
    >
      <button type="button" onClick={openRest} className="di-primary">
        GateBot
      </button>
      <button type="button" onClick={pauseOrResume} className="py-2">
        {paused ? (vi ? "Tiếp tục" : "Resume") : vi ? "Tạm dừng" : "Pause"}
      </button>
      <button type="button" className="py-2" onClick={clearRest}>
        {vi ? "Kết thúc" : "End"}
      </button>
    </FocusIsland>
  );
}
