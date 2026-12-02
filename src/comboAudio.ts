import type { ComboTier } from "./comboLogic";
import { withAudioContext } from "./sound";

// C major pentatonic scale: C5, D5, E5, G5, A5, C6, D6, E6
const PENTATONIC_SCALE = [
  523.25,
  587.33,
  659.25,
  783.99,
  880.0,
  1046.5,
  1174.66,
  1318.51,
];

// Fever / milestone arpeggio: C5 -> E5 -> G5 -> C6
const FEVER_ARPEGGIO = [523.25, 659.25, 783.99, 1046.5];

function scheduleTone(
  ctx: AudioContext,
  freq: number,
  type: OscillatorType,
  startTime: number,
  attackSec: number,
  decaySec: number,
  peakGain: number
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, startTime);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(peakGain, startTime + attackSec);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + attackSec + decaySec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  const stopTime = startTime + attackSec + decaySec + 0.01;
  osc.start(startTime);
  osc.stop(stopTime);
  osc.onended = () => {
    try {
      osc.disconnect();
      gain.disconnect();
    } catch {
      // ignore disconnect errors
    }
  };
}

export function playComboHitSound(combo: number, tier: ComboTier): void {
  withAudioContext((ctx) => {
    const now = ctx.currentTime;
    const idx = (Math.max(1, Math.floor(combo)) - 1) % PENTATONIC_SCALE.length;
    const baseFreq = PENTATONIC_SCALE[idx];

    if (tier === "fever" || combo >= 30) {
      // Fever: main triangle + bright octave harmonic shimmer
      scheduleTone(ctx, baseFreq, "triangle", now, 0.008, 0.11, 0.26);
      scheduleTone(ctx, baseFreq * 2, "sine", now, 0.006, 0.12, 0.09);
    } else if (tier === "hot" || combo >= 15) {
      // Hot: main triangle + subtle fifth harmonic
      scheduleTone(ctx, baseFreq, "triangle", now, 0.008, 0.1, 0.25);
      scheduleTone(ctx, baseFreq * 1.5, "sine", now, 0.008, 0.095, 0.08);
    } else {
      // Idle / Warm: clean triangle wave, short envelope
      scheduleTone(ctx, baseFreq, "triangle", now, 0.008, 0.095, 0.24);
    }
  });
}

export function playFeverTriggerSound(): void {
  withAudioContext((ctx) => {
    const now = ctx.currentTime;
    FEVER_ARPEGGIO.forEach((freq, i) => {
      const start = now + i * 0.035;
      scheduleTone(ctx, freq, "triangle", start, 0.008, 0.17, 0.22);
      scheduleTone(ctx, freq * 2, "sine", start, 0.008, 0.15, 0.07);
    });
  });
}

export function playComboBreakSound(): void {
  withAudioContext((ctx) => {
    const now = ctx.currentTime;
    // Soft descending two-note audible on phone speakers: E4 (329.63 Hz) -> A3 (220.0 Hz)
    scheduleTone(ctx, 329.63, "triangle", now, 0.01, 0.12, 0.2);
    scheduleTone(ctx, 220.0, "triangle", now + 0.085, 0.01, 0.16, 0.18);
  });
}
