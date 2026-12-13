import { isGateSfxEnabled } from "./gate-sfx";

/**
 * Pentatonic C-major scale (C5 -> E6): any random sequence sounds calm & melodic.
 */
export const KALIMBA_NOTES = [
  { key: "A", label: "C5", freq: 523.25 },
  { key: "S", label: "D5", freq: 587.33 },
  { key: "D", label: "E5", freq: 659.25 },
  { key: "F", label: "G5", freq: 783.99 },
  { key: "G", label: "A5", freq: 880.0 },
  { key: "H", label: "C6", freq: 1046.5 },
  { key: "J", label: "D6", freq: 1174.66 },
  { key: "K", label: "E6", freq: 1318.51 },
] as const;

let sharedCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined" || !isGateSfxEnabled()) return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    if (!sharedCtx || sharedCtx.state === "closed") {
      sharedCtx = new AudioCtx();
    }
    if (sharedCtx.state === "suspended") {
      void sharedCtx.resume().catch(() => {});
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

/** Warm plucked Kalimba / wind-chime note from the 8-note pentatonic scale. */
export function playKalimbaNote(index: number): void {
  const ctx = getCtx();
  if (!ctx) return;
  const note = KALIMBA_NOTES[((index % KALIMBA_NOTES.length) + KALIMBA_NOTES.length) % KALIMBA_NOTES.length]!;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const harmonic = ctx.createOscillator();
    const gain = ctx.createGain();
    const harmGain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(note.freq, now);

    harmonic.type = "triangle";
    harmonic.frequency.setValueAtTime(note.freq * 2, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 1.15);

    harmGain.gain.setValueAtTime(0.001, now);
    harmGain.gain.linearRampToValueAtTime(0.03, now + 0.008);
    harmGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.25);

    osc.connect(gain);
    harmonic.connect(harmGain);
    gain.connect(ctx.destination);
    harmGain.connect(ctx.destination);

    osc.start(now);
    harmonic.start(now);
    osc.stop(now + 1.2);
    harmonic.stop(now + 0.3);
  } catch {
    // ignore
  }
}

/** Crisp, satisfying tactile bubble-wrap pop. */
export function playBubblePop(): void {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const base = 240 + Math.random() * 140;

    osc.type = "sine";
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 2.4, now + 0.045);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  } catch {
    // ignore
  }
}

/** Resonant wooden fish (Mokugyo / mõ gỗ) knock. */
export function playWoodblockKnock(): void {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "triangle";
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(215, now + 0.09);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  } catch {
    // ignore
  }
}

/** Soft singing-bowl chime for breathing phase transitions. */
export function playBreathChime(phase: "inhale" | "hold" | "exhale"): void {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const freq = phase === "inhale" ? 396 : phase === "hold" ? 528 : 330;

    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.075, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.9);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.95);
  } catch {
    // ignore
  }
}

/** Gentle shimmering wind-release sound when worries dissolve into particles. */
export function playWorryDissolveSfx(): void {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const freqs = [392.0, 523.25, 659.25, 783.99];
    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + i * 0.08;
      osc.type = "sine";
      osc.frequency.setValueAtTime(f, start);
      osc.frequency.exponentialRampToValueAtTime(f * 1.12, start + 0.7);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.06, start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0006, start + 0.85);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.9);
    });
  } catch {
    // ignore
  }
}

/** Playful two-note happy chirp for GateBuddy interactions. */
export function playBuddyChirp(): void {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    [660, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + i * 0.075;
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.18, start + 0.09);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.1, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.14);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.16);
    });
  } catch {
    // ignore
  }
}
