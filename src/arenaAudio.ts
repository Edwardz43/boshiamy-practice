// Procedural Web Audio API combat SFX & dungeon ambient war-drum BGM for 蝦米無雙 3D.
// Reuses the shared AudioContext pipeline in sound.ts (zero external assets, strict CSP-safe, iOS AudioSession-aware).

import { setBgmAudioActive, withAudioContext, withBgmAudioContext } from "./sound";
import type { ArenaAttackKind, ArenaSkin, FantasyHeroClass } from "./arenaLogic";

export type ArenaBgmIntensity = "standby" | "normal" | "high";

function synthTone(
  ac: AudioContext,
  freq: number,
  durSec: number,
  type: OscillatorType,
  peak: number,
  delaySec = 0,
  endFreq?: number,
  dest?: AudioNode,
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
  gain.connect(dest ?? ac.destination);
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
  _skin: ArenaSkin = "fantasy",
  kind: ArenaAttackKind,
  isCrit: boolean,
  chargeRatio = 0.5,
  heroClass?: FantasyHeroClass,
): void {
  if (kind === "ult") {
    playArenaUltimateSound("fantasy");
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
      if (heroClass === "rogue") {
        synthTone(ac, 1460, 0.055, "sawtooth", crit ? 0.08 : 0.06, 0, 740);
        synthTone(ac, 1680, 0.055, "triangle", crit ? 0.08 : 0.05, 0.038, 920);
        return;
      }
      if (heroClass === "barbarian") {
        synthTone(ac, 260, 0.09, "triangle", crit ? 0.16 : 0.13, 0, 96);
        synthTone(ac, 480, 0.06, "sawtooth", 0.05, 0.01, 180);
        return;
      }
      if (heroClass === "mage") {
        synthTone(ac, 1046.5, 0.08, "sine", crit ? 0.11 : 0.085, 0, 1567.98);
        return;
      }
      // Crisp, rapid sword/key swipe
      synthTone(ac, 860, 0.075, "triangle", crit ? 0.13 : 0.1, 0, 320);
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
      synthTone(ac, 329.63, 0.16, "sawtooth", 0.09, 0, 1046.5);
      synthTone(ac, 145, 0.34, "triangle", 0.22, 0.09, 44);
      synthTone(ac, 196, 0.24, "sawtooth", 0.11, 0.1, 68);
      synthTone(ac, 523.25, 0.24, "sine", 0.12, 0.12);
      synthTone(ac, 659.25, 0.26, "sine", 0.12, 0.16);
      synthTone(ac, 783.99, 0.28, "sine", 0.12, 0.2);
      synthTone(ac, 987.77, 0.32, "sine", 0.11, 0.24);
      synthTone(ac, 1174.66, 0.38, "sine", crit ? 0.13 : 0.1, 0.28);
      return;
    }

    // Fantasy class signatures for heavy / default chars hit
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

export function playArenaHitSound(skin: ArenaSkin = "fantasy", isCrit: boolean): void {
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

export function playArenaAchievementSound(): void {
  withAudioContext((ac) => {
    const notes = [659.25, 783.99, 987.77, 1318.51];
    notes.forEach((n, idx) => {
      synthTone(ac, n, 0.24 + idx * 0.04, idx === 3 ? "sine" : "triangle", 0.1, idx * 0.055);
    });
  });
}

export function playArenaUltimateSound(_skin: ArenaSkin = "fantasy"): void {
  withAudioContext((ac) => {
    // Charge swell
    synthTone(ac, 293.66, 0.22, "sawtooth", 0.1, 0, 880);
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

// ── Procedural Dungeon Ambient Pad & War-Drum BGM Engine ──
// Zero external audio assets; safe with strict CSP and independent of SFX mute.

const ZONE_DRONE_FREQS: readonly { root: number; fifth: number; chime: number }[] = [
  { root: 73.42, fifth: 110.0, chime: 293.66 }, // Zone 0: 聖焰中庭 (D2 / A2)
  { root: 65.41, fifth: 98.0, chime: 261.63 },  // Zone 1: 秘法星殿 (C2 / G2)
  { root: 55.0, fifth: 82.41, chime: 220.0 },   // Zone 2: 霜盾玄廊 (A1 / E2)
  { root: 82.41, fifth: 123.47, chime: 329.63 }, // Zone 3: 晨曦聖域 (E2 / B2)
];

type BgmSession = {
  ac: AudioContext;
  masterGain: GainNode;
  filter: BiquadFilterNode | null;
  droneRoot: OscillatorNode;
  droneFifth: OscillatorNode;
  droneRootGain: GainNode;
  droneFifthGain: GainNode;
  timerId: ReturnType<typeof setInterval> | null;
  zoneIndex: number;
  intensity: ArenaBgmIntensity;
  step: number;
};

let bgmSeq = 0;
let bgmWantPlay = false;
let bgmCurrent: BgmSession | null = null;
let bgmZoneTarget = 0;
let bgmIntensityTarget: ArenaBgmIntensity = "standby";

function zoneFreqs(idx: number): { root: number; fifth: number; chime: number } {
  const n = ((Math.floor(idx) % ZONE_DRONE_FREQS.length) + ZONE_DRONE_FREQS.length) % ZONE_DRONE_FREQS.length;
  return ZONE_DRONE_FREQS[n];
}

function scheduleDrumStep(session: BgmSession): void {
  if (bgmCurrent !== session) return;
  if (session.intensity === "standby") return;
  const { ac, filter, masterGain } = session;
  const dest: AudioNode = filter ?? masterGain;
  const s = session.step;
  session.step = (session.step + 1) % 16;
  const beat = s % 8;

  // Deep muffled taiko / war drum on beats 0 & 4 (and beat 6 in high intensity)
  if (beat === 0 || beat === 4 || (session.intensity === "high" && beat === 6)) {
    const peak = beat === 0 ? 0.28 : 0.22;
    synthTone(ac, 108, 0.24, "sine", peak, 0, 46, dest);
  }
  // Soft wooden rim / tom on offbeats 2 & 7
  if (beat === 2 || beat === 7) {
    synthTone(ac, 210, 0.085, "triangle", 0.11, 0, 125, dest);
  }
  // Quiet pentatonic harmonic pulse on bar 1 beat 0 in high intensity (boss / fever)
  if (session.intensity === "high" && s === 0) {
    const freqs = zoneFreqs(session.zoneIndex);
    synthTone(ac, freqs.chime, 0.42, "sine", 0.075, 0, freqs.chime * 1.005, masterGain);
  }
}

function restartDrumInterval(session: BgmSession): void {
  if (session.timerId != null) {
    clearInterval(session.timerId);
    session.timerId = null;
  }
  if (session.intensity === "standby") return;
  const ms = session.intensity === "high" ? 265 : 320;
  session.timerId = setInterval(() => scheduleDrumStep(session), ms);
}

function teardownBgmSession(session: BgmSession): void {
  if (session.timerId != null) {
    clearInterval(session.timerId);
    session.timerId = null;
  }
  try {
    const now = session.ac.currentTime;
    if (typeof session.masterGain.gain.cancelScheduledValues === "function") {
      session.masterGain.gain.cancelScheduledValues(now);
    }
    session.masterGain.gain.setValueAtTime(0.0001, now);
  } catch {
    /* ignore gain cleanup errors */
  }
  for (const osc of [session.droneRoot, session.droneFifth]) {
    try {
      osc.stop();
    } catch {
      /* ignore if already stopped */
    }
    try {
      osc.disconnect();
    } catch {
      /* ignore disconnect errors */
    }
  }
  for (const node of [session.droneRootGain, session.droneFifthGain, session.filter, session.masterGain]) {
    if (!node) continue;
    try {
      node.disconnect();
    } catch {
      /* ignore disconnect errors */
    }
  }
}

export function isArenaBgmPlaying(): boolean {
  return bgmWantPlay && bgmCurrent !== null;
}

export function startArenaBgm(opts: { zoneIndex: number; intensity: ArenaBgmIntensity }): void {
  bgmZoneTarget = opts.zoneIndex;
  bgmIntensityTarget = opts.intensity;
  bgmWantPlay = true;

  if (bgmCurrent) {
    updateArenaBgm(opts);
    return;
  }

  const mySeq = ++bgmSeq;
  setBgmAudioActive(true);
  withBgmAudioContext((ac) => {
    if (!bgmWantPlay || mySeq !== bgmSeq) return;
    if (bgmCurrent) {
      updateArenaBgm({ zoneIndex: bgmZoneTarget, intensity: bgmIntensityTarget });
      return;
    }

    const now = ac.currentTime;
    const freqs = zoneFreqs(bgmZoneTarget);
    const masterGain = ac.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.exponentialRampToValueAtTime(0.08, now + 0.35);
    masterGain.connect(ac.destination);

    let filter: BiquadFilterNode | null = null;
    if (typeof ac.createBiquadFilter === "function") {
      try {
        filter = ac.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(460, now);
        if (filter.Q && typeof filter.Q.setValueAtTime === "function") {
          filter.Q.setValueAtTime(0.7, now);
        }
        filter.connect(masterGain);
      } catch {
        filter = null;
      }
    }
    const padDest: AudioNode = filter ?? masterGain;

    const droneRoot = ac.createOscillator();
    const droneRootGain = ac.createGain();
    droneRoot.type = "sine";
    droneRoot.frequency.setValueAtTime(freqs.root, now);
    droneRootGain.gain.setValueAtTime(0.32, now);
    droneRoot.connect(droneRootGain);
    droneRootGain.connect(padDest);
    droneRoot.start(now);

    const droneFifth = ac.createOscillator();
    const droneFifthGain = ac.createGain();
    droneFifth.type = "triangle";
    droneFifth.frequency.setValueAtTime(freqs.fifth, now);
    droneFifthGain.gain.setValueAtTime(0.18, now);
    droneFifth.connect(droneFifthGain);
    droneFifthGain.connect(padDest);
    droneFifth.start(now);

    const session: BgmSession = {
      ac,
      masterGain,
      filter,
      droneRoot,
      droneFifth,
      droneRootGain,
      droneFifthGain,
      timerId: null,
      zoneIndex: bgmZoneTarget,
      intensity: bgmIntensityTarget,
      step: 0,
    };
    bgmCurrent = session;
    restartDrumInterval(session);
  });
}

export function updateArenaBgm(opts: { zoneIndex?: number; intensity?: ArenaBgmIntensity }): void {
  if (opts.zoneIndex !== undefined) bgmZoneTarget = opts.zoneIndex;
  if (opts.intensity !== undefined) bgmIntensityTarget = opts.intensity;
  const session = bgmCurrent;
  if (!session) return;

  if (opts.zoneIndex !== undefined && opts.zoneIndex !== session.zoneIndex) {
    session.zoneIndex = opts.zoneIndex;
    const freqs = zoneFreqs(opts.zoneIndex);
    const now = session.ac.currentTime;
    try {
      session.droneRoot.frequency.exponentialRampToValueAtTime(freqs.root, now + 0.65);
      session.droneFifth.frequency.exponentialRampToValueAtTime(freqs.fifth, now + 0.65);
    } catch {
      session.droneRoot.frequency.setValueAtTime(freqs.root, now);
      session.droneFifth.frequency.setValueAtTime(freqs.fifth, now);
    }
  }
  if (opts.intensity !== undefined && opts.intensity !== session.intensity) {
    session.intensity = opts.intensity;
    restartDrumInterval(session);
  }
}

export function stopArenaBgm(): void {
  bgmSeq += 1;
  bgmWantPlay = false;
  const session = bgmCurrent;
  bgmCurrent = null;
  if (session) {
    teardownBgmSession(session);
  }
  setBgmAudioActive(false);
}
