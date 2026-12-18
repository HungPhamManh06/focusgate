const SFX_STORAGE_KEY = "focusgate:sfx-enabled";

export function isGateSfxEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(SFX_STORAGE_KEY) !== "false";
  } catch {
    return true;
  }
}

export function setGateSfxEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SFX_STORAGE_KEY, enabled ? "true" : "false");
  } catch {
    // ignore
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    return new AudioCtx();
  } catch {
    return null;
  }
}

/**
 * Plays a subtle, solid low-frequency gate latch click when locking today's contract.
 */
export function playGateLockSfx(): void {
  if (!isGateSfxEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.14);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 350);
  } catch {
    // ignore
  }
}

/**
 * Plays a gentle warm triad chime when completing/unlocking today's gate.
 */
export function playGateUnlockSfx(): void {
  if (!isGateSfxEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99]; // C5, E5, G5
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.07;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.09, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.65);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.7);
    });

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1000);
  } catch {
    // ignore
  }
}

/**
 * FocusGate 7.0 Tactile Micro-Sound Pack (Web Audio API, zero external assets).
 */
export function playTaskTickSfx(): void {
  if (!isGateSfxEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(1320, now + 0.06);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.08, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
    window.setTimeout(() => void ctx.close().catch(() => {}), 220);
  } catch {
    // ignore
  }
}

export function playTabSwitchSfx(): void {
  if (!isGateSfxEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.035);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.045, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
    window.setTimeout(() => void ctx.close().catch(() => {}), 150);
  } catch {
    // ignore
  }
}

export function playFocusStartSfx(): void {
  if (!isGateSfxEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    [329.63, 440].forEach((freq, idx) => {
      const start = now + idx * 0.06;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.075, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.4);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.45);
    });
    window.setTimeout(() => void ctx.close().catch(() => {}), 650);
  } catch {
    // ignore
  }
}

/**
 * FocusGate v90.0 Game Juice SFX:
 * 1. Ascending pentatonic pitch chime per daily combo step.
 */
export function playComboTickSfx(comboCount: number, isCrit = false): void {
  if (!isGateSfxEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
    const baseFreq = scale[Math.min(scale.length - 1, Math.max(0, comboCount - 1))] ?? 659.25;
    const notes = isCrit ? [baseFreq, baseFreq * 1.25, baseFreq * 1.5] : [baseFreq, baseFreq * 1.25];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isCrit ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(isCrit ? 0.12 : 0.08, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + (isCrit ? 0.32 : 0.2));
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.35);
    });
    window.setTimeout(() => void ctx.close().catch(() => {}), 550);
  } catch {
    // ignore
  }
}

/**
 * 2. Sparkly arpeggio burst when opening the 7-Day Daily Supply Chest.
 */
export function playChestOpenSfx(): void {
  if (!isGateSfxEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.48);
    });
    window.setTimeout(() => void ctx.close().catch(() => {}), 900);
  } catch {
    // ignore
  }
}

/**
 * 3. Punchy sub-bass impact + metallic shimmer when landing a Boss hit/crit.
 */
export function playBossCritSfx(): void {
  if (!isGateSfxEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = "sine";
    sub.frequency.setValueAtTime(140, now);
    sub.frequency.exponentialRampToValueAtTime(42, now + 0.18);
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.22, now + 0.01);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.26);

    const ring = ctx.createOscillator();
    const ringGain = ctx.createGain();
    ring.type = "triangle";
    ring.frequency.setValueAtTime(987.77, now + 0.04);
    ring.frequency.exponentialRampToValueAtTime(1479.98, now + 0.22);
    ringGain.gain.setValueAtTime(0.001, now + 0.04);
    ringGain.gain.linearRampToValueAtTime(0.09, now + 0.06);
    ringGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    ring.connect(ringGain);
    ringGain.connect(ctx.destination);
    ring.start(now + 0.04);
    ring.stop(now + 0.38);

    window.setTimeout(() => void ctx.close().catch(() => {}), 550);
  } catch {
    // ignore
  }
}

/**
 * 4. Boss Defeat Victory Fanfare (triumphant brass-like chord cascade).
 */
export function playBossDefeatSfx(): void {
  if (!isGateSfxEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx % 2 === 0 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.12, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.62);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.66);
    });
    window.setTimeout(() => void ctx.close().catch(() => {}), 1200);
  } catch {
    // ignore
  }
}

/**
 * 5. Gacha Loot Crate Reveal SFX scaled by rarity.
 */
export function playLootRevealSfx(rarity: "common" | "rare" | "epic" | "legendary"): void {
  if (!isGateSfxEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const scales: Record<typeof rarity, number[]> = {
      common: [440, 554.37, 659.25],
      rare: [523.25, 659.25, 783.99, 1046.5],
      epic: [587.33, 739.99, 880, 1174.66, 1479.98],
      legendary: [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98, 2093],
    };
    const notes = scales[rarity];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = rarity === "legendary" || rarity === "epic" ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(rarity === "legendary" ? 0.13 : 0.09, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.5);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.52);
    });
    window.setTimeout(() => void ctx.close().catch(() => {}), 1200);
  } catch {
    // ignore
  }
}

/**
 * 6. Crisp ascending chime for Skill Tree / Solo Leveling Stat Level-Up.
 */
export function playLevelUpSfx(): void {
  if (!isGateSfxEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const notes = [659.25, 880, 1174.66, 1318.5];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.05;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.1, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.38);
    });
    window.setTimeout(() => void ctx.close().catch(() => {}), 800);
  } catch {
    // ignore
  }
}

/**
 * 7. Realistic Tài Xỉu Dice Pouring + Porcelain Bowl Slam SFX:
 * Multiple staggered acrylic-on-wood clicks followed by a muffled bowl thud at 480ms.
 */
export function playDicePourAndSlamSfx(): void {
  if (!isGateSfxEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;

    // Reusable short noise buffer for crisp acrylic dice clacks
    const bufferSize = Math.floor(ctx.sampleRate * 0.035);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.28));
    }

    // 7 staggered dice-to-dish bounces across 0.07s -> 0.45s
    const clacks = [
      { t: 0.07, freq: 2450, gain: 0.16 },
      { t: 0.13, freq: 2850, gain: 0.13 },
      { t: 0.18, freq: 2200, gain: 0.18 },
      { t: 0.25, freq: 3050, gain: 0.14 },
      { t: 0.31, freq: 2550, gain: 0.12 },
      { t: 0.38, freq: 2900, gain: 0.09 },
      { t: 0.44, freq: 2650, gain: 0.07 },
    ];

    clacks.forEach((c) => {
      const start = now + c.t;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(c.freq, start);
      filter.Q.setValueAtTime(4.2, start);

      const g = ctx.createGain();
      g.gain.setValueAtTime(c.gain, start);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.035);

      src.connect(filter);
      filter.connect(g);
      g.connect(ctx.destination);
      src.start(start);
      src.stop(start + 0.038);

      // Subtle woody body tap beneath the click
      const tap = ctx.createOscillator();
      const tapGain = ctx.createGain();
      tap.type = "triangle";
      tap.frequency.setValueAtTime(420, start);
      tap.frequency.exponentialRampToValueAtTime(140, start + 0.028);
      tapGain.gain.setValueAtTime(c.gain * 0.45, start);
      tapGain.gain.exponentialRampToValueAtTime(0.001, start + 0.03);
      tap.connect(tapGain);
      tapGain.connect(ctx.destination);
      tap.start(start);
      tap.stop(start + 0.032);
    });

    // Heavy porcelain bowl slam onto wood at t = 0.48s (syncs with COVER_MS slam)
    const slamAt = now + 0.48;
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = "triangle";
    thud.frequency.setValueAtTime(145, slamAt);
    thud.frequency.exponentialRampToValueAtTime(44, slamAt + 0.14);
    thudGain.gain.setValueAtTime(0.001, slamAt);
    thudGain.gain.linearRampToValueAtTime(0.24, slamAt + 0.01);
    thudGain.gain.exponentialRampToValueAtTime(0.001, slamAt + 0.17);
    thud.connect(thudGain);
    thudGain.connect(ctx.destination);
    thud.start(slamAt);
    thud.stop(slamAt + 0.18);

    const rim = ctx.createOscillator();
    const rimGain = ctx.createGain();
    rim.type = "sine";
    rim.frequency.setValueAtTime(980, slamAt);
    rim.frequency.exponentialRampToValueAtTime(720, slamAt + 0.06);
    rimGain.gain.setValueAtTime(0.05, slamAt);
    rimGain.gain.exponentialRampToValueAtTime(0.001, slamAt + 0.075);
    rim.connect(rimGain);
    rimGain.connect(ctx.destination);
    rim.start(slamAt);
    rim.stop(slamAt + 0.08);

    window.setTimeout(() => void ctx.close().catch(() => {}), 950);
  } catch {
    // ignore
  }
}

/**
 * 8. Tài Xỉu Round Win SFX: Warm fanfare chord + shimmering coin cascade clinks.
 */
export function playTaiXiuWinSfx(): void {
  if (!isGateSfxEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((freq, idx) => {
      const start = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === chord.length - 1 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.58);
    });

    // Metallic coin shower clinks
    const coinFreqs = [2280, 2650, 2410, 2940, 2720, 3260];
    coinFreqs.forEach((freq, idx) => {
      const start = now + 0.14 + idx * 0.048;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.12, start + 0.09);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.065, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.18);
    });

    window.setTimeout(() => void ctx.close().catch(() => {}), 1100);
  } catch {
    // ignore
  }
}

/**
 * 9. Tài Xỉu Round Settled (Non-win) SFX: Soft descending two-tone settle cue.
 */
export function playTaiXiuLossSfx(): void {
  if (!isGateSfxEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    [
      { t: 0, from: 280, to: 210 },
      { t: 0.11, from: 210, to: 145 },
    ].forEach((n) => {
      const start = now + n.t;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(n.from, start);
      osc.frequency.exponentialRampToValueAtTime(n.to, start + 0.14);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.2);
    });
    window.setTimeout(() => void ctx.close().catch(() => {}), 550);
  } catch {
    // ignore
  }
}
