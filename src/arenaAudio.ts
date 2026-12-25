// Procedural Web Audio API combat sound effects for 蝦米無雙 3D.
// Reuses the shared AudioContext pipeline in sound.ts (zero external assets, respects mute & iOS audioSession).

import { withAudioContext } from "./sound";
import type { ArenaSkin } from "./arenaLogic";

function synthTone(
  ac: AudioContext,
  freq: number,
  durSec: number,
  type: OscillatorType,
  peak: number,
  delaySec = 0,
  endFreq?: number,
): void {
  const now = ac.currentTime + delaySec;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(20, freq), now);
  if (endFreq != null) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + durSec);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peak, now + Math.min(0.01, durSec * 0.25));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durSec);
  osc.connect(gain);
  gain.connect(ac.destination);
  osc.start(now);
  osc.stop(now + durSec + 0.015);
  osc.onended = () => {
    try {
      osc.disconnect();
      gain.disconnect();
    } catch {
      /* ignore disconnect errors */
    }
  };
}

export function playArenaHitSound(skin: ArenaSkin, isCrit: boolean): void {
  withAudioContext((ac) => {
    if (skin === "mecha") {
      // Crisp repulsor zap
      synthTone(ac, isCrit ? 1280 : 1040, 0.11, "sawtooth", isCrit ? 0.16 : 0.12, 0, 240);
      synthTone(ac, 420, 0.09, "triangle", 0.12, 0.01, 140);
      if (isCrit) {
        // Rapid micro-missile lock-on & detonation bursts
        synthTone(ac, 880, 0.07, "square", 0.08, 0.04, 1520);
        synthTone(ac, 180, 0.14, "sawtooth", 0.14, 0.1, 68);
        synthTone(ac, 240, 0.16, "triangle", 0.13, 0.15, 76);
        synthTone(ac, 1046.5, 0.14, "sine", 0.1, 0.16, 1318.5);
      }
      return;
    }

    // Fantasy metallic sword whoosh + bell shimmer
    synthTone(ac, isCrit ? 760 : 580, 0.12, "triangle", isCrit ? 0.16 : 0.13, 0, 190);
    synthTone(ac, 1240, 0.09, "sawtooth", 0.06, 0.01, 460);
    if (isCrit) {
      synthTone(ac, 880, 0.18, "sine", 0.14, 0.04, 1174.6);
      synthTone(ac, 1318.5, 0.24, "sine", 0.11, 0.08);
    }
  });
}

export function playArenaBossSpawnSound(): void {
  withAudioContext((ac) => {
    synthTone(ac, 146.8, 0.42, "sawtooth", 0.14, 0, 92.5);
    synthTone(ac, 220, 0.36, "triangle", 0.11, 0.08, 138.6);
    synthTone(ac, 98, 0.48, "sawtooth", 0.16, 0.22, 65.4);
  });
}

export function playArenaUltimateSound(skin: ArenaSkin): void {
  withAudioContext((ac) => {
    // Charge swell
    synthTone(ac, skin === "mecha" ? 220 : 293.66, 0.22, "sawtooth", 0.1, 0, skin === "mecha" ? 960 : 880);
    // Impact boom
    synthTone(ac, 130, 0.45, "triangle", 0.24, 0.18, 36);
    synthTone(ac, 180, 0.32, "sawtooth", 0.14, 0.2, 52);
    // Triumphant 4-note chord
    synthTone(ac, 523.25, 0.28, "sine", 0.14, 0.24);
    synthTone(ac, 659.25, 0.3, "sine", 0.13, 0.29);
    synthTone(ac, 783.99, 0.34, "sine", 0.14, 0.34);
    synthTone(ac, 1046.5, 0.44, "sine", 0.15, 0.4);
  });
}

export function playArenaMissSound(): void {
  withAudioContext((ac) => {
    synthTone(ac, 240, 0.16, "triangle", 0.15, 0, 140);
    synthTone(ac, 165, 0.18, "sine", 0.1, 0.03, 110);
  });
}
