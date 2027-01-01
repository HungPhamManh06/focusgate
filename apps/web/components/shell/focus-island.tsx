"use client";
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
  const { owner, preview, task, prompt, dismiss } = useIslandContext();
  const song = useIslandAudio(prefs.external, preview);
  const [expanded, open] = useState(false);
  const [tab, select] = useState<Tab | null>(null);
  const [offline, setOffline] = useState(false);
  const [interaction, touch] = useState(0);
  const host = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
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
        if (!host.current?.matches(":has(:focus-visible, input:active)"))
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
  const timer = idle ? (minutes ? minutes + "m" : task ? "✓" : "") : time;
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
              <span
                className="block truncate"
                title={music && !prefs.privacy ? song.title : undefined}
              >
                {music
                  ? prefs.privacy
                    ? "•••"
                    : song.title
                  : expanded
                    ? label
                    : name}
              </span>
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
            <ChevronDown size={14} />
          </button>
          {song && (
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
              {prefs.buddy && !preview && (
                <button
                  aria-label="GateBuddy"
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
              <NextTask key={task?.id} vi={vi} masked={prefs.privacy} />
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
  const [left, setLeft] = useState(0);
  const [total, setTotal] = useState(1);
  useEffect(() => {
    let timer: number | undefined;
    function sync() {
      clearInterval(timer);
      let end = 0;
      try {
        end = Number(localStorage.getItem("focusgate:break-ends-at"));
      } catch {}
      const tick = () => {
        const seconds = Math.max(0, Math.ceil((end - Date.now()) / 1000));
        setLeft(seconds);
        if (!seconds) clearInterval(timer);
      };
      tick();
      if (end > Date.now()) {
        setTotal(Math.ceil((end - Date.now()) / 1000));
        timer = window.setInterval(tick, 1000);
      }
    }
    const storage = (e: StorageEvent) => {
      if (e.key === "focusgate:break-ends-at") sync();
    };
    sync();
    window.addEventListener("storage", storage);
    window.addEventListener("focusgate:break-change", sync);
    return () => {
      clearInterval(timer);
      window.removeEventListener("storage", storage);
      window.removeEventListener("focusgate:break-change", sync);
    };
  }, []);
  if (!left)
    return <FocusIsland vi={vi} idle title="FocusGate" time="" progress={0} />;
  return (
    <FocusIsland
      rest
      vi={vi}
      title={vi ? "Nghỉ giải lao" : "Break"}
      progress={left / total}
      time={Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0")}
    >
      <a href="/focus" className="py-2">
        {vi ? "Mở phòng tập trung" : "Open Focus"}
      </a>
    </FocusIsland>
  );
}
