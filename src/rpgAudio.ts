// Fantasy RPG Web Audio synthesizer sharing src/sound.ts AudioContext (strict CSP safe).

import { withAudioContext } from "./sound";
import type { Rarity } from "./rpgLogic";

function rpgTone(
  freq: number,
  durSec: number,
  type: OscillatorType,
  gainPeak: number,
  delaySec = 0,
  endFreq?: number,
): void {
  withAudioContext((ac) => {
    const now = ac.currentTime + delaySec;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq != null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(25, endFreq), now + durSec);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + Math.min(0.012, durSec * 0.25));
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
        /* ignore */
      }
    };
  });
}

export function playRpgLevelUpSound(): void {
  rpgTone(523.25, 0.11, "triangle", 0.18, 0);
  rpgTone(659.25, 0.11, "triangle", 0.18, 0.08);
  rpgTone(783.99, 0.13, "triangle", 0.2, 0.16);
  rpgTone(1046.5, 0.3, "sine", 0.22, 0.24);
}

export function playRpgChestOpenSound(rarity: Rarity): void {
  rpgTone(440, 0.08, "triangle", 0.16, 0, 587.33);
  if (rarity === "legendary") {
    rpgTone(587.33, 0.11, "triangle", 0.2, 0.08);
    rpgTone(739.99, 0.11, "triangle", 0.2, 0.16);
    rpgTone(880, 0.13, "sine", 0.22, 0.24);
    rpgTone(1174.66, 0.35, "sine", 0.24, 0.32);
  } else if (rarity === "epic") {
    rpgTone(523.25, 0.1, "triangle", 0.19, 0.08);
    rpgTone(659.25, 0.12, "triangle", 0.19, 0.16);
    rpgTone(987.77, 0.26, "sine", 0.2, 0.24);
  } else if (rarity === "rare") {
    rpgTone(587.33, 0.1, "sine", 0.18, 0.08);
    rpgTone(880, 0.2, "sine", 0.19, 0.16);
  } else {
    rpgTone(659.25, 0.14, "sine", 0.15, 0.08);
  }
}

export function playRpgEnhanceSound(): void {
  rpgTone(920, 0.06, "square", 0.08, 0, 1200);
  rpgTone(1320, 0.18, "sine", 0.16, 0.055, 1180);
}

export function playRpgBossHitSound(isCrit: boolean): void {
  if (isCrit) {
    rpgTone(280, 0.09, "sawtooth", 0.12, 0, 95);
    rpgTone(880, 0.12, "triangle", 0.14, 0.02, 520);
  } else {
    rpgTone(220, 0.075, "triangle", 0.13, 0, 110);
  }
}

export function playRpgBossWinSound(): void {
  // Classic FF-inspired ascending fanfare motif
  rpgTone(523.25, 0.1, "triangle", 0.2, 0);
  rpgTone(523.25, 0.1, "triangle", 0.2, 0.11);
  rpgTone(523.25, 0.1, "triangle", 0.2, 0.22);
  rpgTone(523.25, 0.26, "triangle", 0.22, 0.34);
  rpgTone(415.3, 0.22, "triangle", 0.2, 0.62);
  rpgTone(466.16, 0.22, "triangle", 0.2, 0.86);
  rpgTone(523.25, 0.38, "sine", 0.24, 1.1);
}

export function playRpgBossLoseSound(): void {
  rpgTone(329.63, 0.18, "triangle", 0.15, 0, 293.66);
  rpgTone(261.63, 0.24, "triangle", 0.15, 0.18, 196);
}
