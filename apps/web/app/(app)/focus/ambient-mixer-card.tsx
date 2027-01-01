"use client";
import { useFocusGain } from "@/lib/client/focus-chime";

import { Sliders, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocale } from "@/components/i18n/language-provider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type LayerId = "rain" | "brown" | "fireplace";

const LAYERS: Array<{ id: LayerId; labelEn: string; labelVi: string }> = [
  { id: "rain", labelEn: "Soft Rain", labelVi: "Tiếng mưa" },
  { id: "brown", labelEn: "Brown Noise", labelVi: "Ồn nâu sâu" },
  { id: "fireplace", labelEn: "Fireplace", labelVi: "Lò sưởi ấm" },
];

export function AmbientMixerCard() {
  const isVi = useLocale() === "vi";
  const [levels, setLevels] = useState<Record<LayerId, number>>({
    rain: 0,
    brown: 0,
    fireplace: 0,
  });

  const ctxRef = useRef<AudioContext | null>(null);
  const gainsRef = useRef<Partial<Record<LayerId, GainNode>>>({});
  const sourcesRef = useRef<Partial<Record<LayerId, AudioBufferSourceNode>>>({});

  const factor = useFocusGain();
  useEffect(() => {
    for (const { id } of LAYERS) {
      const output = gainsRef.current[id];
      if (output) output.gain.value = (levels[id] / 100) * 0.35 * factor;
    }
  }, [levels, factor]);

  const anyActive = levels.rain > 0 || levels.brown > 0 || levels.fireplace > 0;

  function ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!ctxRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      ctxRef.current = new AudioCtx();
    }
    if (ctxRef.current.state === "suspended") {
      void ctxRef.current.resume();
    }
    return ctxRef.current;
  }

  function startLayer(id: LayerId, initialVol: number) {
    const ctx = ensureContext();
    if (!ctx || sourcesRef.current[id]) return;

    const len = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < len; i += 1) {
      const white = Math.random() * 2 - 1;
      if (id === "brown") {
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = Math.max(-1, Math.min(1, lastOut * 3.0));
      } else if (id === "rain") {
        data[i] = white * 0.45;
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
    filter.type = id === "rain" ? "bandpass" : "lowpass";
    filter.frequency.value = id === "rain" ? 1350 : id === "fireplace" ? 420 : 340;

    const gain = ctx.createGain();
    gain.gain.value = (initialVol / 100) * 0.35 * factor;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();

    sourcesRef.current[id] = src;
    gainsRef.current[id] = gain;
  }

  function stopLayer(id: LayerId) {
    const src = sourcesRef.current[id];
    if (src) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore
      }
      delete sourcesRef.current[id];
    }
    delete gainsRef.current[id];
  }

  function updateLevel(id: LayerId, value: number) {
    setLevels((prev) => ({ ...prev, [id]: value }));
    if (value <= 0) {
      stopLayer(id);
    } else if (!gainsRef.current[id]) {
      startLayer(id, value);
    }
  }

  function muteAll() {
    (["rain", "brown", "fireplace"] as LayerId[]).forEach((id) => stopLayer(id));
    setLevels({ rain: 0, brown: 0, fireplace: 0 });
  }

  useEffect(() => {
    return () => {
      (["rain", "brown", "fireplace"] as LayerId[]).forEach((id) => stopLayer(id));
      if (ctxRef.current) {
        try {
          void ctxRef.current.close();
        } catch {
          // ignore
        }
        ctxRef.current = null;
      }
    };
  }, []);

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-[13px]">
          <Sliders className="size-3.5 text-accent" />
          {isVi ? "Bộ trộn đa Âm thanh" : "Multi-Layer Sound Mixer"}
        </CardTitle>
        {anyActive ? (
          <button
            type="button"
            onClick={muteAll}
            className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-muted hover:border-danger/40 hover:text-danger"
          >
            <VolumeX className="size-3" />
            {isVi ? "Tắt hết" : "Mute"}
          </button>
        ) : (
          <Volume2 className="size-3.5 text-muted/60" />
        )}
      </CardHeader>
      <CardContent className="space-y-2.5 pt-2">
        {LAYERS.map((layer) => {
          const val = levels[layer.id];
          return (
            <div key={layer.id} className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-ink-soft">
                  {isVi ? layer.labelVi : layer.labelEn}
                </span>
                <span className="font-mono text-[11px] text-muted tabular-nums">{val}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={val}
                aria-label={isVi ? layer.labelVi : layer.labelEn}
                onChange={(e) => updateLevel(layer.id, Number(e.target.value))}
                className="h-1.5 w-full cursor-pointer accent-[var(--accent)]"
              />
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
