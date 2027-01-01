"use client";
import { useEffect, useRef, useState } from "react";
import { Bell, Check, Mic, NotebookPen, Plus } from "lucide-react";
import { createTaskAction } from "@/lib/actions/tasks";
import { useRouter } from "next/navigation";

type Voice = {
  lang: string;
  start: () => void;
  abort: () => void;
  onresult: (e: {
    results: ArrayLike<ArrayLike<{ transcript: string }>>;
  }) => void;
  onerror: () => void;
  onend: () => void;
};
type VoiceWindow = Window & {
  SpeechRecognition?: new () => Voice;
  webkitSpeechRecognition?: new () => Voice;
};
export function IslandQuick({
  vi,
  preview,
  owner,
}: {
  vi: boolean;
  preview: boolean;
  owner: string;
}) {
  const [text, setText] = useState("");
  const [minutes, setMinutes] = useState(15);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [mic, setMic] = useState(false);
  const router = useRouter();
  const voice = useRef<Voice | null>(null);
  useEffect(
    () => () => {
      voice.current?.abort();
    },
    [],
  );
  const w = window as VoiceWindow;
  const VoiceApi = w.SpeechRecognition || w.webkitSpeechRecognition;
  function dictate() {
    if (!VoiceApi) return;
    if (mic) {
      voice.current?.abort();
      return;
    }
    const v = new VoiceApi();
    voice.current = v;
    v.lang = vi ? "vi-VN" : "en-US";
    v.onresult = (e) =>
      setText(e.results[0]?.[0]?.transcript.slice(0, 140) || "");
    v.onerror = () =>
      setMessage(vi ? "Không nhận được giọng nói" : "Voice unavailable");
    v.onend = () => setMic(false);
    try {
      v.start();
      setMic(true);
    } catch {
      setMessage(vi ? "Không thể bật mic" : "Microphone unavailable");
    }
  }
  async function capture(kind: "task" | "note" | "remind") {
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      if (kind === "task" && !preview) {
        const form = new FormData();
        form.set("title", text.trim());
        const result = await createTaskAction({}, form);
        if (result.error) {
          setMessage(result.error);
          return;
        }
        router.refresh();
      } else if (kind === "remind") {
        const key = "fg-remind:" + owner;
        const list = JSON.parse(localStorage.getItem(key) || "[]");
        list.push({ text: text.trim(), at: Date.now() + minutes * 60000 });
        localStorage.setItem(key, JSON.stringify(list));
        window.dispatchEvent(new Event("fg:reminder"));
      } else {
        const key = preview
          ? "fg-preview-notes"
          : "focusgate:scratchpad:" + new Date().toISOString().slice(0, 10);
        localStorage.setItem(
          key,
          [localStorage.getItem(key), text.trim()].filter(Boolean).join("\n"),
        );
      }
      setMessage(
        preview
          ? vi
            ? "Đã lưu thử trên máy"
            : "Saved locally"
          : vi
            ? "Đã lưu"
            : "Saved",
      );
      setText("");
    } catch {
      setMessage(vi ? "Không thể lưu" : "Could not save");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="di-quick">
      <div className="flex items-center gap-1">
        <input
          autoFocus
          aria-label={vi ? "Ghi nhanh" : "Capture"}
          placeholder={vi ? "Ghi lại ý tưởng…" : "New idea…"}
          value={text}
          maxLength={140}
          onChange={(e) => {
            setText(e.target.value);
            setMessage("");
          }}
        />
        {VoiceApi && (
          <button
            title={vi ? "Nhập bằng giọng nói" : "Dictate"}
            onClick={dictate}
            aria-pressed={mic}
          >
            <Mic size={17} />
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1">
        <button disabled={busy || !text.trim()} onClick={() => capture("task")}>
          <Plus size={15} />
          {vi ? "Việc" : "Task"}
        </button>
        <button disabled={busy || !text.trim()} onClick={() => capture("note")}>
          <NotebookPen size={15} />
          {vi ? "Nháp" : "Note"}
        </button>
        <button
          disabled={busy || !text.trim()}
          onClick={() => capture("remind")}
        >
          <Bell size={14} />
          {vi ? "Nhắc" : "Remind"}
        </button>
        <select
          aria-label={vi ? "Nhắc sau" : "Remind in"}
          value={minutes}
          onChange={(e) => setMinutes(+e.target.value)}
        >
          {[1, 5, 15, 30, 60].map((n) => (
            <option key={n} value={n}>
              {n}m
            </option>
          ))}
        </select>
      </div>
      <small role="status">
        {message ||
          (vi
            ? "Lời nhắc hoạt động khi mở Web"
            : "Reminders run while Web is open")}
      </small>
    </div>
  );
}

export function Reminder({
  owner,
  hidden,
  masked,
}: {
  owner: string;
  hidden: boolean;
  masked: boolean;
}) {
  const [text, set] = useState("");
  useEffect(() => {
    if (hidden) return;
    const key = "fg-remind:" + owner;
    let timer: number;
    function check() {
      clearTimeout(timer);
      if (document.hidden) return;
      try {
        const items: { text: string; at: number }[] = JSON.parse(
          localStorage.getItem(key) || "[]",
        );
        items.sort((a, b) => a.at - b.at);
        const next = items[0];
        if (!next || text) return;
        if (next.at <= Date.now()) {
          set(next.text);
          localStorage.setItem(key, JSON.stringify(items.slice(1)));
        } else timer = window.setTimeout(check, next.at - Date.now());
      } catch {}
    }
    check();
    window.addEventListener("fg:reminder", check);
    window.addEventListener("storage", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("fg:reminder", check);
      window.removeEventListener("storage", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [owner, hidden, text]);
  if (!text || hidden) return null;
  return (
    <button className="fg-reward px-3" onClick={() => set("")}>
      <Bell size={16} />
      <span className="truncate">{masked ? "•••" : text}</span>
      <Check size={16} />
    </button>
  );
}
