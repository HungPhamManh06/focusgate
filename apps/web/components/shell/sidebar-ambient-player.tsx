"use client";
import { useFocusGain } from "@/lib/client/focus-chime";

import { createPortal } from "react-dom";
import { Headphones, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type MiniPreset = "brown" | "rain" | "fireplace" | "stream" | "cafe";

const PRESETS: Array<{ id: MiniPreset; label: string; labelVi: string }> = [
  { id: "brown", label: "Brown", labelVi: "Nâu" },
  { id: "rain", label: "Rain", labelVi: "Mưa" },
  { id: "fireplace", label: "Fire", labelVi: "Lò sưởi" },
  { id: "stream", label: "Stream", labelVi: "Suối rừng" },
  { id: "cafe", label: "Cafe", labelVi: "Quán café" },
];

export function SidebarAmbientPlayer({ isVi }: { isVi: boolean }) {
  const factor = useFocusGain();
  const [playing, setPlaying] = useState(false);
  const [preset, setPreset] = useState<MiniPreset>("brown");
  const [volume, setVolume] = useState<number>(0.25);
  const [bars, setBars] = useState<number[]>([4, 8, 12, 7, 5]);
  const ctxRef = useRef<AudioContext | null>(null);
  const gainRef = useRef<GainNode | null>(null);

  useEffect(() => {
    try {
      const saved = Number(window.localStorage.getItem("focusgate-ambient-volume"));
      if (Number.isFinite(saved) && saved >= 0.05 && saved <= 1) {
        setVolume(saved);
      }
      const savedPreset = window.localStorage.getItem("focusgate-ambient-preset") as MiniPreset | null;
      if (savedPreset && PRESETS.some((p) => p.id === savedPreset)) {
        setPreset(savedPreset);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (gainRef.current) {
      const output = gainRef.current;
      output.gain.cancelScheduledValues(output.context.currentTime);
      output.gain.setValueAtTime(volume * factor, output.context.currentTime);
    }
  }, [volume, factor]);

  const stop = () => {
    if (ctxRef.current) {
      const ctx = ctxRef.current;
      ctxRef.current = null;
      try {
        void ctx.suspend();
        void ctx.close();
      } catch {
        // ignore
      }
    }
  };

  useEffect(() => {
    stop();
    if (!playing) return;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    ctxRef.current = ctx;
    if (ctx.state === "suspended") void ctx.resume();

    const len = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < len; i += 1) {
      const white = Math.random() * 2 - 1;
      if (preset === "brown") {
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = Math.max(-1, Math.min(1, lastOut * 3.0));
      } else if (preset === "rain") {
        data[i] = white * 0.45;
      } else if (preset === "stream") {
        lastOut = (lastOut + 0.08 * white) / 1.08;
        data[i] = Math.max(-1, Math.min(1, (lastOut * 1.8 + white * 0.22) * 0.85));
      } else if (preset === "cafe") {
        lastOut = (lastOut + 0.045 * white) / 1.045;
        const clink = Math.random() < 0.00018 ? (Math.random() * 2 - 1) * 0.35 : 0;
        data[i] = Math.max(-1, Math.min(1, lastOut * 2.1 + clink));
      } else {
        lastOut = (lastOut + 0.03 * white) / 1.03;
        const pop = Math.random() < 0.0005 ? (Math.random() * 2 - 1) * 0.65 : 0;
        data[i] = Math.max(-1, Math.min(1, lastOut * 2.5 + pop));
      }
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    if (preset === "rain") {
      filter.type = "bandpass";
      filter.frequency.value = 1350;
    } else if (preset === "stream") {
      filter.type = "bandpass";
      filter.frequency.value = 780;
      filter.Q.value = 0.7;
    } else if (preset === "cafe") {
      filter.type = "lowpass";
      filter.frequency.value = 620;
    } else {
      filter.type = "lowpass";
      filter.frequency.value = preset === "fireplace" ? 420 : 340;
    }

    // Gentle LFO modulation on forest stream so water flow breathes organically
    let lfo: OscillatorNode | null = null;
    if (preset === "stream") {
      lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.22;
      lfoGain.gain.value = 180;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
    }

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 32;
    const freqData = new Uint8Array(analyser.frequencyBinCount);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(volume * factor, ctx.currentTime + 0.25);
    gainRef.current = gain;

    src.connect(filter);
    filter.connect(analyser);
    analyser.connect(gain);
    gain.connect(ctx.destination);
    src.start();

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let intervalId = 0;
    if (!prefersReduced) {
      intervalId = window.setInterval(() => {
        analyser.getByteFrequencyData(freqData);
        const next = [0, 1, 2, 3, 4].map((idx) => {
          const val = freqData[idx] ?? 0;
          return Math.max(4, Math.min(18, Math.round((val / 255) * 18) + 3));
        });
        setBars(next);
      }, 120);
    }

    return () => {
      if (intervalId) window.clearInterval(intervalId);
      try {
        lfo?.stop();
        lfo?.disconnect();
        src.stop();
        src.disconnect();
      } catch {
        // ignore
      }
      stop();
    };
  }, [playing, preset]);

  const [slot,setSlot] = useState<HTMLElement|null>(null);
  useEffect(()=>{
    const sync=()=>setSlot(document.getElementById("fg-control-audio"));
    sync();
    window.addEventListener("focusgate:audio-slot",sync);
    return ()=>window.removeEventListener("focusgate:audio-slot",sync);
  },[]);
  const player = (
    <div className="rounded-xl border border-line bg-surface-2/70 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setPlaying((p) => !p)}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <span
            className={cn(
              "flex size-6 shrink-0 items-center justify-center rounded-lg border transition-colors",
              playing
                ? "border-accent bg-accent text-accent-ink"
                : "border-line bg-surface text-muted hover:text-ink",
            )}
          >
            {playing ? <Volume2 className="size-3" /> : <Headphones className="size-3" />}
          </span>
          <div className="flex min-w-0 items-baseline gap-1.5">
            <p className="truncate text-[11.5px] font-medium text-ink">
              {playing
                ? isVi
                  ? "Đang phát"
                  : "Playing"
                : isVi
                  ? "Âm thanh nền"
                  : "Ambient"}
            </p>
            <span className="truncate text-[11px] text-muted">
              · {PRESETS.find((p) => p.id === preset)?.[isVi ? "labelVi" : "label"]}
            </span>
          </div>
        </button>

        {playing ? (
          <div className="flex h-4 items-end gap-0.5 pr-0.5" aria-hidden>
            {bars.map((h, idx) => (
              <span
                key={idx}
                className="w-0.5 rounded-full bg-accent transition-all duration-100"
                style={{ height: `${Math.min(14, h)}px` }}
              />
            ))}
          </div>
        ) : (
          <VolumeX className="size-3.5 shrink-0 text-muted/60" />
        )}
      </div>

      {playing ? (
        <>
          <div className="mt-2 flex flex-wrap gap-1">
            {PRESETS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setPreset(item.id);
                  setPlaying(true);
                  try {
                    window.localStorage.setItem("focusgate-ambient-preset", item.id);
                  } catch {
                    // ignore
                  }
                }}
                className={cn(
                  "rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors",
                  preset === item.id
                    ? "border-accent bg-accent-soft text-accent"
                    : "border-line bg-surface text-muted hover:text-ink",
                )}
              >
                {isVi ? item.labelVi : item.label}
              </button>
            ))}
          </div>

          <div className="mt-2 flex items-center gap-2 border-t border-line/60 pt-2">
            <Volume2 className="size-3 shrink-0 text-muted" />
            <input
              type="range"
              min={5}
              max={100}
              step={5}
              value={Math.round(volume * 100)}
              aria-label={isVi ? "Âm lượng nền" : "Ambient volume"}
              onChange={(e) => {
                const next = Number(e.target.value) / 100;
                setVolume(next);
                try {
                  window.localStorage.setItem("focusgate-ambient-volume", String(next));
                } catch {
                  // ignore
                }
              }}
              className="h-1 flex-1 cursor-pointer accent-[var(--accent)]"
            />
            <span className="w-7 text-right font-mono text-[11px] text-muted tabular-nums">
              {Math.round(volume * 100)}%
            </span>
          </div>
        </>
      ) : null}
    </div>
  );
  return slot ? createPortal(player,slot) : player;
}
