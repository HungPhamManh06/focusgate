"use client";
import { useEffect, useState } from "react";
import { Pause, Play, SkipBack, SkipForward, Volume2 } from "lucide-react";
import { useRoomMusic } from "./room-music-provider";

type Media = {
  title: string;
  artist: string;
  playing: boolean;
  duration: number;
  position: number;
  volume: number | null;
  artwork: string;
  stamp: number;
  source: string;
};
function command(command: string, value?: number) {
  window.postMessage(
    { type: "fg-media-control", command, value },
    location.origin,
  );
}
export function useIslandAudio(enabled: boolean, preview = false) {
  const room = useRoomMusic();
  const [external, setExternal] = useState<Media | null>(null);
  const [local, setLocal] = useState({ duration: 0, position: 0, stamp: 0 });
  useEffect(() => {
    const time = (e: Event) => setLocal((e as CustomEvent).detail);
    window.addEventListener("fg:track-time", time);
    return () => window.removeEventListener("fg:track-time", time);
  }, []);
  useEffect(() => {
    if (!enabled && !preview) {
      setExternal(null);
      return;
    }
    function receive(e: MessageEvent) {
      if (
        e.source !== window ||
        e.origin !== location.origin ||
        e.data?.type !== "fg-media-state"
      )
        return;
      const p = e.data.payload;
      if (!p) return setExternal(null);
      if (!enabled && p.source !== "Demo") return;
      if (
        typeof p.title !== "string" ||
        typeof p.artist !== "string" ||
        typeof p.source !== "string" ||
        !Number.isFinite(p.stamp)
      )
        return;
      const artwork =
        typeof p.artwork === "string" &&
        /^https:\/\/(i\d?\.ytimg\.com|i\.scdn\.co|lh3\.googleusercontent\.com)\//.test(
          p.artwork,
        )
          ? p.artwork
          : "";
      setExternal({
        playing: p.playing === true,
        stamp: Math.min(Date.now(), p.stamp),
        duration: Number.isFinite(p.duration) ? Math.max(0, p.duration) : 0,
        position: Number.isFinite(p.position) ? Math.max(0, p.position) : 0,
        volume: Number.isFinite(p.volume)
          ? Math.max(0, Math.min(1, p.volume))
          : null,
        artwork,
        title: p.title.slice(0, 160),
        artist: p.artist.slice(0, 100),
        source: p.source.slice(0, 50),
      });
    }
    const read = () => command("read");
    window.addEventListener("message", receive);
    window.addEventListener("focus", read);
    read();
    return () => {
      window.removeEventListener("message", receive);
      window.removeEventListener("focus", read);
    };
  }, [enabled, preview]);
  const song = room.activeTrack;
  if (
    (enabled || preview) &&
    external &&
    (!song || (external.playing && !room.isPlaying))
  )
    return { ...external, control: command };
  if (!song) return null;
  return {
    ...local,
    title: song.title,
    artist: song.author || "",
    artwork: song.thumbnailUrl,
    volume: room.prefs.muted ? 0 : room.prefs.volume / 100,
    playing: room.isPlaying,
    source: "FocusGate",
    control: (key: string, value = 0) => {
      if (key === "prev") room.playPrev();
      if (key === "next") room.playNext();
      if (key === "toggle") room.togglePlayPause();
      if (key === "volume") {
        if (room.prefs.muted) room.toggleMute();
        room.setVolume(Math.round(value * 100));
      }
      if (key === "seek") room.seek(value);
    },
  };
}
export type IslandAudio = NonNullable<ReturnType<typeof useIslandAudio>>;
export function Wave({ playing }: { playing: boolean }) {
  return (
    <span className="di-wave" data-playing={playing} aria-hidden>
      {[0, 1, 2, 3, 4].map((i) => (
        <i key={i} style={{ animationDelay: -i * 0.17 + "s" }} />
      ))}
    </span>
  );
}
export function Player({
  song,
  vi,
  masked,
}: {
  song: IslandAudio;
  vi: boolean;
  masked: boolean;
}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!song.playing || !song.duration) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [song.playing, song.duration]);
  const elapsed =
    song.position + (song.playing ? Math.max(0, now - song.stamp) / 1000 : 0);
  const toggle = song.playing
    ? vi
      ? "Tạm dừng nhạc"
      : "Pause music"
    : vi
      ? "Phát nhạc"
      : "Play music";
  return (
    <div className="di-player">
      <div className="flex items-center gap-3">
        {!masked && song.artwork && (
          <img
            alt=""
            referrerPolicy="no-referrer"
            className="size-12 rounded-xl object-cover"
            src={song.artwork}
          />
        )}
        <div className="min-w-0 flex-1">
          <strong className="block truncate">
            {masked ? "♫ •••" : song.title}
          </strong>
          <span className="block truncate text-xs opacity-75">
            {masked ? "•••" : song.artist || song.source}
          </span>
        </div>
        <Wave playing={song.playing} />
      </div>
      {song.duration > 0 && (
        <input
          aria-label={vi ? "Tua nhạc" : "Seek"}
          type="range"
          min="0"
          max={song.duration}
          value={Math.min(song.duration, elapsed)}
          onChange={(e) => song.control("seek", +e.target.value)}
        />
      )}
      <div className="flex justify-center gap-3">
        <button
          aria-label={vi ? "Bài trước" : "Previous"}
          onClick={() => song.control("prev")}
        >
          <SkipBack size={17} />
        </button>
        <button
          aria-label={toggle}
          className="di-primary"
          onClick={() => song.control("toggle")}
        >
          {song.playing ? <Pause size={19} /> : <Play size={19} />}
        </button>
        <button
          aria-label={vi ? "Bài tiếp" : "Next"}
          onClick={() => song.control("next")}
        >
          <SkipForward size={17} />
        </button>
      </div>
      {song.volume !== null && (
        <label className="flex items-center gap-3">
          <Volume2 size={16} />
          <input
            aria-label={vi ? "Âm lượng" : "Volume"}
            type="range"
            min="0"
            max="1"
            step=".01"
            value={song.volume}
            onChange={(e) => song.control("volume", +e.target.value)}
          />
        </label>
      )}
    </div>
  );
}
