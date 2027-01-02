"use client";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/i18n/language-provider";

const options = {
  skin: ["black", "glass", "minimal", "theme"],
  size: ["small", "medium", "large"],
  place: ["center", "left", "right", "bottom"],
  motion: ["spring", "smooth", "minimal"],
  wave: ["bars", "wave", "spectrum", "off"],
  accent: ["theme", "album", "mint", "violet", "gold"],
  delay: ["3", "5", "10", "always"],
} as const;
const labels = {
  skin: ["Kiểu dáng", "Black", "Liquid Glass", "Tối giản", "Theo theme"],
  size: ["Kích thước", "Nhỏ", "Vừa", "Lớn"],
  place: ["Vị trí", "Trên giữa", "Trên trái", "Trên phải", "Dưới giữa"],
  motion: ["Chuyển động", "Đàn hồi", "Mượt", "Tối giản"],
  wave: ["Sóng âm", "Cột", "Sóng", "Phổ màu", "Tắt"],
  accent: ["Màu nhấn", "Theo theme", "Theo album", "Bạc hà", "Tím", "Vàng"],
  delay: ["Thu gọn sau", "3 giây", "5 giây", "10 giây", "Giữ mở"],
};
const defaults = {
  skin: "black",
  size: "medium",
  place: "center",
  motion: "spring",
  wave: "bars",
  accent: "theme",
  delay: "5",
  privacy: false,
  buddy: true,
  enabled: true,
  external: false,
  opacity: 91,
};
const key = "focusgate:island:v1";
const themeMigration = "focusgate:island:theme-default-v1";
export function useIslandSettings() {
  const [prefs, set] = useState(defaults);
  useEffect(() => {
    function read() {
      try {
        const raw = JSON.parse(localStorage.getItem(key) || "{}");
        // Earlier versions used mint as the default. Adopt theme sync once
        // for that default while allowing later manual accent choices.
        if (!localStorage.getItem(themeMigration) && Object.keys(raw).length) {
          if (raw.accent === "mint") {
            raw.accent = "theme";
            localStorage.setItem(key, JSON.stringify(raw));
          }
          localStorage.setItem(themeMigration, "1");
        }
        const next = { ...defaults };
        for (const k of Object.keys(options) as (keyof typeof options)[]) {
          if ((options[k] as readonly string[]).includes(raw[k]))
            next[k] = raw[k];
        }
        for (const k of ["enabled", "privacy", "buddy", "external"] as const)
          if (typeof raw[k] === "boolean") next[k] = raw[k];
        if (Number.isFinite(raw.opacity))
          next.opacity = Math.min(100, Math.max(0, raw.opacity));
        set(next);
      } catch {}
    }
    read();
    window.addEventListener("focusgate:island-settings", read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener("focusgate:island-settings", read);
      window.removeEventListener("storage", read);
    };
  }, []);
  function save(change: Partial<typeof defaults>) {
    const next = { ...prefs, ...change };
    set(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      window.dispatchEvent(new Event("focusgate:island-settings"));
    } catch {}
  }
  return { prefs, save };
}
export function IslandStudio() {
  const { prefs, save } = useIslandSettings();
  const vi = useLocale() === "vi";
  return (
    <section className="col-span-full rounded-3xl border border-line bg-surface p-4">
      <h3 className="mb-3 font-semibold">Dynamic Island Studio</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        {(Object.keys(options) as (keyof typeof options)[]).map((k) => (
          <label
            key={k}
            className="flex items-center justify-between gap-1 text-sm capitalize"
          >
            {vi ? labels[k][0] : k}
            <select
              className="min-h-11 rounded-xl border border-line bg-surface-2 px-2"
              value={prefs[k]}
              onChange={(e) => save({ [k]: e.target.value })}
            >
              {options[k].map((v, i) => (
                <option key={v} value={v}>
                  {vi ? labels[k][i + 1] : v}
                </option>
              ))}
            </select>
          </label>
        ))}
        <label className="grid text-sm">
          {vi ? "Độ đậm" : "Opacity"} · {prefs.opacity}%
          <input
            type="range"
            value={prefs.opacity}
            onChange={(e) => save({ opacity: +e.target.value })}
          />
        </label>
        {(["enabled", "buddy", "privacy", "external"] as const).map((k, i) => (
          <label key={k} className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={prefs[k]}
              onChange={(e) => save({ [k]: e.target.checked })}
            />
            {vi
              ? [
                  "Gợi ý khi rảnh",
                  "GateBuddy",
                  "Ẩn tên bài hát và nhiệm vụ",
                  "Nhận nhạc từ Extension",
                ][i]
              : [
                  "Idle suggestions",
                  "GateBuddy",
                  "Hide track and task names",
                  "Receive extension media",
                ][i]}
          </label>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">
        {vi
          ? "Nhấn Alt + I để ghi nhanh. Với nhạc ngoài, bật Dynamic Island trong tiện ích rồi tải lại tab YouTube hoặc Spotify."
          : "Alt + I opens capture. Enable Dynamic Island in the extension, then reload YouTube or Spotify."}
      </p>
      <button
        type="button"
        className="mt-2 min-h-11 text-sm text-accent"
        onClick={() => save(defaults)}
      >
        {vi ? "Đặt lại Island" : "Reset Island"}
      </button>
    </section>
  );
}
