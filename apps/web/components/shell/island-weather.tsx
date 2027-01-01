"use client";
import { useState, useEffect } from "react";
import { ChevronDown, CloudSun, Search } from "lucide-react";

type City = {
  name: string;
  latitude: number;
  longitude: number;
  country?: string;
  admin1?: string;
};
const key = "fg:island-city";
export function useWeather(enabled: boolean) {
  const [city, setCity] = useState<City>();
  const [temp, setTemp] = useState<number>();
  const [failed, fail] = useState(false);
  useEffect(() => {
    try {
      const c = JSON.parse(localStorage.getItem(key) || "null");
      if (
        typeof c?.name === "string" &&
        Number.isFinite(c.latitude) &&
        Number.isFinite(c.longitude)
      )
        setCity(c);
    } catch {}
  }, []);
  function choose(c?: City) {
    setCity(c);
    setTemp(undefined);
    fail(false);
    try {
      if (c) localStorage.setItem(key, JSON.stringify(c));
      else localStorage.removeItem(key);
    } catch {}
  }
  useEffect(() => {
    if (!city || !enabled) return;
    const controller = new AbortController();
    let last = 0;
    async function refresh() {
      if (!city || document.hidden || Date.now() - last < 900000) return;
      last = Date.now();
      try {
        const res = await fetch(
          "https://api.open-meteo.com/v1/forecast?latitude=" +
            city.latitude +
            "&longitude=" +
            city.longitude +
            "&current=temperature_2m",
          {
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(10000),
            ]),
          },
        );
        const value = (await res.json()).current?.temperature_2m;
        if (!res.ok || !Number.isFinite(value)) throw Error();
        if (!controller.signal.aborted) {
          setTemp(Math.round(value));
          fail(false);
        }
      } catch {
        if (!controller.signal.aborted) {
          last = 0;
          fail(true);
          setTemp(undefined);
        }
      }
    }
    void refresh();
    const id = setInterval(refresh, 900000);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(id);
      controller.abort();
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [city, enabled]);
  return {
    city,
    choose,
    failed,
    temperature: temp === undefined ? "—°C" : temp + "°C",
  };
}

export function IslandClock({
  zone,
  vi,
  temperature,
}: {
  zone?: string;
  vi: boolean;
  temperature: string;
}) {
  const [now, set] = useState<Date>();
  useEffect(() => {
    let id: number;
    const tick = () => {
      clearTimeout(id);
      set(new Date());
      id = window.setTimeout(tick, 60000 - (Date.now() % 60000));
    };
    tick();
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  const opts = { timeZone: zone };
  return (
    <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center tabular-nums">
      <span className="justify-self-start text-xs text-white">
        {now?.toLocaleDateString(vi ? "vi-VN" : "en-GB", {
          ...opts,
          day: "2-digit",
          month: "2-digit",
        })}
      </span>
      <strong>
        {now?.toLocaleTimeString("en-GB", {
          ...opts,
          hour: "2-digit",
          minute: "2-digit",
        })}
      </strong>
      <span className="flex items-center justify-end gap-1 whitespace-nowrap">
        {temperature && <CloudSun size={15} />}
        {temperature}
        <ChevronDown size={14} />
      </span>
    </span>
  );
}
export function WeatherSettings({
  weather,
  vi,
}: {
  weather: ReturnType<typeof useWeather>;
  vi: boolean;
}) {
  const [query, set] = useState("");
  const [results, show] = useState<City[]>([]);
  const [message, note] = useState("");
  const [busy, wait] = useState(false);
  const t = (a: string, b: string) => (vi ? a : b);
  return (
    <details className="mt-3 border-t border-white/15 pt-2 text-xs">
      <summary className="cursor-pointer py-2">
        {weather.city?.name ?? t("Chọn thành phố", "Choose city")} ·{" "}
        {weather.temperature}
      </summary>
      <form
        className="flex gap-1"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || query.trim().length < 2) return;
          wait(true);
          note("");
          show([]);
          try {
            const res = await fetch(
              "https://geocoding-api.open-meteo.com/v1/search?count=5&language=" +
                (vi ? "vi" : "en") +
                "&name=" +
                encodeURIComponent(query.trim()),
              { signal: AbortSignal.timeout(10000) },
            );
            if (!res.ok) throw Error();
            const cities = (await res.json()).results ?? [];
            show(
              cities.filter(
                (city: City, index: number, list: City[]) =>
                  index ===
                  list.findIndex(
                    (c) =>
                      c.name === city.name &&
                      c.admin1 === city.admin1 &&
                      c.country === city.country,
                  ),
              ),
            );
            if (!cities.length)
              note(t("Không tìm thấy thành phố", "City not found"));
          } catch {
            note(
              t(
                "Không thể tìm kiếm. Hãy thử lại.",
                "Search unavailable. Retry.",
              ),
            );
          } finally {
            wait(false);
          }
        }}
      >
        <input
          className="rounded-xl bg-white/10 px-3 text-base text-white"
          aria-label={t("Thành phố", "City")}
          placeholder={t("Tên thành phố", "City name")}
          value={query}
          onChange={(e) => set(e.target.value)}
          required
          minLength={2}
          maxLength={80}
        />
        <button aria-label={t("Tìm", "Search")} disabled={busy}>
          <Search size={16} />
        </button>
      </form>
      <div role="status">
        {message ||
          (weather.failed
            ? t("Chưa tải được nhiệt độ", "Weather unavailable")
            : "")}
      </div>
      {results.map((c, i) => (
        <button
          key={i}
          className="w-full"
          onClick={() => {
            weather.choose(c);
            show([]);
            set("");
          }}
        >
          {Array.from(
            new Set([c.name, c.admin1, c.country].filter(Boolean)),
          ).join(", ")}
        </button>
      ))}
      {weather.city && (
        <button className="mx-auto" onClick={() => weather.choose()}>
          {t("Xóa thành phố", "Remove city")}
        </button>
      )}
      <a
        className="underline"
        href="https://open-meteo.com/"
        target="_blank"
        rel="noreferrer"
      >
        Open-Meteo
      </a>
    </details>
  );
}
