// Procedural Web Audio API combat sound effects for 蝦米無雙 3D.
// Reuses the shared AudioContext pipeline in sound.ts (zero external assets, respects mute & iOS audioSession).

import { withAudioContext } from "./sound";
import type { ArenaAttackKind, ArenaSkin, FantasyHeroClass } from "./arenaLogic";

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

export function playArenaAttackSound(
  skin: ArenaSkin,
  kind: ArenaAttackKind,
  isCrit: boolean,
  chargeRatio = 0.5,
  heroClass?: FantasyHeroClass,
): void {
  if (kind === "ult") {
    playArenaUltimateSound(skin);
    return;
  }
  if (kind === "boss-break") {
    playArenaBossBreakSound(2);
    return;
  }

  withAudioContext((ac) => {
    const resolvedKind = kind === "crit" ? "heavy" : kind === "hit" ? "heavy" : kind;
    const crit = isCrit || kind === "crit";

    if (resolvedKind === "basic") {
      if (skin === "fantasy" && heroClass === "rogue") {
        synthTone(ac, 1460, 0.055, "sawtooth", crit ? 0.08 : 0.06, 0, 740);
        synthTone(ac, 1680, 0.055, "triangle", crit ? 0.08 : 0.05, 0.038, 920);
        return;
      }
      if (skin === "fantasy" && heroClass === "barbarian") {
        synthTone(ac, 260, 0.09, "triangle", crit ? 0.16 : 0.13, 0, 96);
        synthTone(ac, 480, 0.06, "sawtooth", 0.05, 0.01, 180);
        return;
      }
      if (skin === "fantasy" && heroClass === "mage") {
        synthTone(ac, 1046.5, 0.08, "sine", crit ? 0.11 : 0.085, 0, 1567.98);
        return;
      }
      // Crisp, rapid dagger/key swipe
      synthTone(ac, skin === "mecha" ? 980 : 860, 0.075, "triangle", crit ? 0.13 : 0.1, 0, 320);
      if (crit) {
        synthTone(ac, 1320, 0.09, "sine", 0.08, 0.025, 1660);
      }
      return;
    }

    if (resolvedKind === "purify") {
      // Sacred purifying chime arpeggio (E5 -> G#5 -> B5)
      synthTone(ac, 659.25, 0.14, "triangle", 0.11, 0, 740);
      synthTone(ac, 830.61, 0.16, "sine", 0.12, 0.045);
      synthTone(ac, 987.77, 0.22, "sine", crit ? 0.14 : 0.11, 0.09);
      if (crit) {
        synthTone(ac, 1318.51, 0.24, "sine", 0.1, 0.13);
      }
      return;
    }

    if (resolvedKind === "iaido") {
      // High-speed metallic unsheath SHING + crisp thunder slap + double harmonic ring
      synthTone(ac, 1480, 0.13, "sawtooth", 0.085, 0, 2600);
      synthTone(ac, 220, 0.12, "triangle", crit ? 0.17 : 0.14, 0.02, 72);
      synthTone(ac, 1174.66, 0.18, "sine", 0.11, 0.055);
      synthTone(ac, 1760, 0.22, "sine", crit ? 0.12 : 0.09, 0.095);
      return;
    }

    if (resolvedKind === "phrase-step") {
      // Ascending pentatonic charge cue (C5 -> D5 -> E5 -> G5)
      const notes = [523.25, 587.33, 659.25, 783.99];
      const idx = Math.max(0, Math.min(notes.length - 1, Math.floor(chargeRatio * notes.length)));
      const freq = notes[idx];
      synthTone(ac, freq, 0.14, "triangle", 0.12, 0, freq * 1.06);
      synthTone(ac, freq * 1.5, 0.16, "sine", crit ? 0.1 : 0.07, 0.03);
      return;
    }

    if (resolvedKind === "arcane") {
      // Grand Arcane Finisher: swell + deep impact boom + Major 9th chord
      synthTone(ac, skin === "mecha" ? 260 : 329.63, 0.16, "sawtooth", 0.09, 0, 1046.5);
      synthTone(ac, 145, 0.34, "triangle", 0.22, 0.09, 44);
      synthTone(ac, 196, 0.24, "sawtooth", 0.11, 0.1, 68);
      synthTone(ac, 523.25, 0.24, "sine", 0.12, 0.12);
      synthTone(ac, 659.25, 0.26, "sine", 0.12, 0.16);
      synthTone(ac, 783.99, 0.28, "sine", 0.12, 0.2);
      synthTone(ac, 987.77, 0.32, "sine", 0.11, 0.24);
      synthTone(ac, 1174.66, 0.38, "sine", crit ? 0.13 : 0.1, 0.28);
      return;
    }

    // Heavy (default chars / full-code hit)
    if (skin === "mecha") {
      synthTone(ac, crit ? 1280 : 1040, 0.11, "sawtooth", crit ? 0.16 : 0.12, 0, 240);
      synthTone(ac, 420, 0.09, "triangle", 0.12, 0.01, 140);
      if (crit) {
        synthTone(ac, 880, 0.07, "square", 0.08, 0.04, 1520);
        synthTone(ac, 180, 0.14, "sawtooth", 0.14, 0.1, 68);
        synthTone(ac, 240, 0.16, "triangle", 0.13, 0.15, 76);
        synthTone(ac, 1046.5, 0.14, "sine", 0.1, 0.16, 1318.5);
      }
      return;
    }

    // Fantasy class signatures
    if (heroClass === "mage") {
      synthTone(ac, crit ? 987.77 : 783.99, 0.14, "sine", crit ? 0.14 : 0.11, 0, 1567.98);
      synthTone(ac, crit ? 1318.5 : 1046.5, 0.18, "triangle", 0.08, 0.035, 1760);
      if (crit) synthTone(ac, 2093, 0.2, "sine", 0.08, 0.08);
      return;
    }
    if (heroClass === "barbarian") {
      synthTone(ac, crit ? 220 : 185, 0.16, "triangle", crit ? 0.22 : 0.18, 0, 62);
      synthTone(ac, crit ? 330 : 260, 0.12, "sawtooth", 0.09, 0.01, 88);
      if (crit) {
        synthTone(ac, 140, 0.24, "triangle", 0.18, 0.06, 42);
      }
      return;
    }
    if (heroClass === "rogue") {
      synthTone(ac, crit ? 1560 : 1320, 0.075, "sawtooth", 0.08, 0, 660);
      synthTone(ac, crit ? 1860 : 1580, 0.085, "triangle", crit ? 0.12 : 0.09, 0.038, 880);
      if (crit) synthTone(ac, 2349, 0.14, "sine", 0.09, 0.08);
      return;
    }

    // Knight (warm sword ring + holy fifth)
    synthTone(ac, crit ? 760 : 580, 0.12, "triangle", crit ? 0.16 : 0.13, 0, 190);
    synthTone(ac, 1240, 0.09, "sawtooth", 0.06, 0.01, 460);
    if (crit) {
      synthTone(ac, 880, 0.18, "sine", 0.14, 0.04, 1174.6);
      synthTone(ac, 1318.5, 0.24, "sine", 0.11, 0.08);
    }
  });
}

export function playArenaHitSound(skin: ArenaSkin, isCrit: boolean): void {
  playArenaAttackSound(skin, "heavy", isCrit);
}

export function playArenaBossSpawnSound(): void {
  withAudioContext((ac) => {
    synthTone(ac, 146.8, 0.42, "sawtooth", 0.14, 0, 92.5);
    synthTone(ac, 220, 0.36, "triangle", 0.11, 0.08, 138.6);
    synthTone(ac, 98, 0.48, "sawtooth", 0.16, 0.22, 65.4);
  });
}

export function playArenaBossBreakSound(remainingHp: number): void {
  withAudioContext((ac) => {
    const pitchLift = remainingHp <= 1 ? 1.25 : 1.0;
    synthTone(ac, 165 * pitchLift, 0.24, "triangle", 0.22, 0, 52);
    synthTone(ac, 980 * pitchLift, 0.12, "sawtooth", 0.1, 0.02, 2200 * pitchLift);
    synthTone(ac, 659.25 * pitchLift, 0.18, "sine", 0.13, 0.06);
    synthTone(ac, 987.77 * pitchLift, 0.24, "sine", 0.12, 0.11);
  });
}

export function playArenaFeverSound(): void {
  withAudioContext((ac) => {
    const notes = [523.25, 587.33, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      synthTone(ac, n, 0.18 + idx * 0.03, "triangle", 0.11, idx * 0.045);
    });
  });
}

export function playArenaRelicSound(): void {
  withAudioContext((ac) => {
    const notes = [587.33, 739.99, 880, 1174.66];
    notes.forEach((n, idx) => {
      synthTone(ac, n, 0.22 + idx * 0.04, "sine", 0.11, idx * 0.05);
    });
  });
}

export function playArenaShieldBlockSound(): void {
  withAudioContext((ac) => {
    synthTone(ac, 440, 0.16, "triangle", 0.14, 0, 659.25);
    synthTone(ac, 880, 0.22, "sine", 0.13, 0.03, 987.77);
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
