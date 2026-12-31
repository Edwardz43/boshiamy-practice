// Lightweight Web Audio API sound effects (zero external assets, safe with strict CSP).

let audioCtx: AudioContext | null = null;
let audioUnlocked = false;
let audioEnabled = true;
let bgmAudioActive = false;

export function __resetAudioForTest(): void {
  audioCtx = null;
  audioUnlocked = false;
  audioEnabled = true;
  bgmAudioActive = false;
}

function ensurePlaybackAudioSession(): void {
  if (!audioEnabled && !bgmAudioActive) return;
  try {
    if (typeof navigator === "undefined") return;
    const nav = navigator as unknown as { audioSession?: { type?: string } };
    if (nav.audioSession && nav.audioSession.type !== "playback") {
      nav.audioSession.type = "playback";
    }
  } catch {
    /* ignore browsers without AudioSession API or restricted setter */
  }
}

function releaseAudioSession(): void {
  try {
    if (typeof navigator === "undefined") return;
    const nav = navigator as unknown as { audioSession?: { type?: string } };
    if (nav.audioSession && nav.audioSession.type === "playback") {
      nav.audioSession.type = "ambient";
    }
  } catch {
    /* ignore browsers without AudioSession API or restricted setter */
  }
}

function syncAudioSessionAndContext(): void {
  if (!audioEnabled && !bgmAudioActive) {
    releaseAudioSession();
    try {
      if (audioCtx && (audioCtx.state as string) !== "closed" && typeof audioCtx.suspend === "function") {
        void audioCtx.suspend().catch(() => undefined);
      }
    } catch {
      /* ignore suspend failures */
    }
  }
}

export function setAudioEnabled(enabled: boolean): void {
  audioEnabled = enabled;
  syncAudioSessionAndContext();
}

export function setBgmAudioActive(active: boolean): void {
  bgmAudioActive = active;
  syncAudioSessionAndContext();
}

export function getSharedAudioContext(): AudioContext | null {
  try {
    if (typeof window === "undefined") return null;
    if (audioCtx && (audioCtx.state as string) === "closed") {
      audioCtx = null;
      audioUnlocked = false;
    }
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!audioCtx) {
      audioCtx = new Ctor();
    }
    ensurePlaybackAudioSession();
    return audioCtx;
  } catch {
    return null;
  }
}

export function unlockAudio(force = false): void {
  if (!audioEnabled && !bgmAudioActive && !force) return;
  if (audioCtx && audioCtx.state === "running" && audioUnlocked) return;
  try {
    if (force && typeof navigator !== "undefined") {
      const nav = navigator as unknown as { audioSession?: { type?: string } };
      if (nav.audioSession && nav.audioSession.type !== "playback") {
        nav.audioSession.type = "playback";
      }
    } else {
      ensurePlaybackAudioSession();
    }
    const ac = (() => {
      if (audioCtx && (audioCtx.state as string) === "closed") {
        audioCtx = null;
        audioUnlocked = false;
      }
      const Ctor =
        typeof window !== "undefined"
          ? window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
          : null;
      if (!Ctor) return null;
      if (!audioCtx) audioCtx = new Ctor();
      return audioCtx;
    })();
    if (!ac) return;
    if (ac.state !== "running") {
      void ac.resume().catch(() => undefined);
    }
    if (!audioUnlocked && typeof ac.createBuffer === "function" && typeof ac.createBufferSource === "function") {
      const buf = ac.createBuffer(1, 1, 22050);
      const src = ac.createBufferSource();
      src.buffer = buf;
      src.connect(ac.destination);
      src.start(0);
      src.onended = () => {
        try {
          src.disconnect();
        } catch {
          /* ignore */
        }
      };
      audioUnlocked = true;
    } else if (ac.state === "running") {
      audioUnlocked = true;
    }
  } catch {
    /* ignore unlock failures */
  }
}

function runWithContext(isEnabled: () => boolean, play: (ac: AudioContext) => void): void {
  if (!isEnabled()) return;
  try {
    ensurePlaybackAudioSession();
    const ac = getSharedAudioContext();
    if (!ac) return;
    if (ac.state === "running") {
      audioUnlocked = true;
      try {
        play(ac);
      } catch {
        /* ignore audio failures */
      }
      return;
    }
    void ac
      .resume()
      .then(() => {
        if (!isEnabled()) return;
        if (ac.state === "running") {
          audioUnlocked = true;
          try {
            play(ac);
          } catch {
            /* ignore audio failures */
          }
        }
      })
      .catch(() => undefined);
  } catch {
    /* ignore audio failures */
  }
}

export function withAudioContext(play: (ac: AudioContext) => void): void {
  runWithContext(() => audioEnabled, play);
}

export function withBgmAudioContext(play: (ac: AudioContext) => void): void {
  runWithContext(() => bgmAudioActive, play);
}

function tone(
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
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + durSec);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + Math.min(0.008, durSec * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durSec);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + durSec + 0.01);
    osc.onended = () => {
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        /* ignore disconnect errors */
      }
    };
  });
}

export function playKeySound(): void {
  tone(660, 0.026, "triangle", 0.14, 0, 440);
}

export function playOkSound(): void {
  tone(523.25, 0.085, "sine", 0.22, 0);
  tone(659.25, 0.13, "sine", 0.22, 0.06);
}

export function playBadSound(): void {
  tone(260, 0.16, "triangle", 0.22, 0, 175);
}

export function playComboSound(): void {
  tone(523.25, 0.075, "sine", 0.22, 0);
  tone(659.25, 0.075, "sine", 0.22, 0.055);
  tone(783.99, 0.15, "sine", 0.24, 0.11);
}

export function playFanfareSound(): void {
  tone(523.25, 0.095, "sine", 0.22, 0);
  tone(659.25, 0.095, "sine", 0.22, 0.07);
  tone(783.99, 0.11, "sine", 0.23, 0.14);
  tone(1046.5, 0.24, "sine", 0.25, 0.21);
}
