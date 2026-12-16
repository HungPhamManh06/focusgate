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
