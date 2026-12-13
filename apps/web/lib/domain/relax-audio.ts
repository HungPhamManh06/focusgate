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

/** Resonant wooden fish (Mokugyo / mõ gỗ) knock with hollow woody harmonics. */
export function playWoodblockKnock(): void {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const body = ctx.createOscillator();
    const click = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    const clickGain = ctx.createGain();

    body.type = "triangle";
    body.frequency.setValueAtTime(410, now);
    body.frequency.exponentialRampToValueAtTime(205, now + 0.11);

    click.type = "sine";
    click.frequency.setValueAtTime(860, now);
    click.frequency.exponentialRampToValueAtTime(520, now + 0.045);

    bodyGain.gain.setValueAtTime(0.001, now);
    bodyGain.gain.linearRampToValueAtTime(0.24, now + 0.005);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

    clickGain.gain.setValueAtTime(0.001, now);
    clickGain.gain.linearRampToValueAtTime(0.11, now + 0.003);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

    body.connect(bodyGain);
    click.connect(clickGain);
    bodyGain.connect(ctx.destination);
    clickGain.connect(ctx.destination);

    body.start(now);
    click.start(now);
    body.stop(now + 0.19);
    click.stop(now + 0.065);
  } catch {
    // ignore
  }
}

let lastSandTickMs = 0;

/** Subtle filtered noise rustle while raking sand in the Zen Garden. */
export function playSandRakeTick(speed = 1): void {
  const nowMs = Date.now();
  if (nowMs - lastSandTickMs < 48) return;
  lastSandTickMs = nowMs;

  const ctx = getCtx();
  if (!ctx) return;
  try {
    const duration = 0.06;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i += 1) {
      data[i] = (Math.random() * 2 - 1) * 0.5;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = Math.min(2400, 950 + speed * 42);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    const peak = Math.min(0.055, 0.018 + speed * 0.0016);
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(now);
  } catch {
    // ignore
  }
}

/** Realistic paper burn crackle + warm rising breeze for Worry Dissolver. */
export function playPaperBurnSfx(): void {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const duration = 2.1;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i += 1) {
      const env = Math.sin((i / bufferSize) * Math.PI);
      const crackle = Math.random() < 0.004 ? (Math.random() * 2 - 1) * 2.8 : 0;
      data[i] = ((Math.random() * 2 - 1) * 0.35 + crackle) * env;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(620, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(1650, ctx.currentTime + duration);
    filter.Q.value = 0.8;

    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.25);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(now);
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
