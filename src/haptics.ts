// Configurable haptic vibration helper (Android-friendly, silent no-op on iOS Safari / desktop).

export const HAPTIC_KEY = "boshiamy-haptic-v1";

export type HapticPattern = "key" | "hit" | "crit" | "ult" | "miss";

const PATTERNS: Record<HapticPattern, number | number[]> = {
  key: 10,
  hit: 14,
  crit: [16, 22, 26],
  ult: [24, 30, 40, 28, 50],
  miss: [30, 40, 30],
};

let hapticEnabled = true;
let hapticInitialized = false;

export function __resetHapticsForTest(): void {
  hapticEnabled = true;
  hapticInitialized = false;
}

export function loadHapticOn(): boolean {
  try {
    if (typeof localStorage === "undefined") return true;
    const raw = localStorage.getItem(HAPTIC_KEY);
    return raw !== "0";
  } catch {
    return true;
  }
}

export function isHapticEnabled(): boolean {
  if (!hapticInitialized) {
    hapticEnabled = loadHapticOn();
    hapticInitialized = true;
  }
  return hapticEnabled;
}

export function setHapticEnabled(enabled: boolean): void {
  hapticEnabled = Boolean(enabled);
  hapticInitialized = true;
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(HAPTIC_KEY, hapticEnabled ? "1" : "0");
    }
  } catch {
    /* ignore storage errors */
  }
}

export function isHapticSupported(): boolean {
  try {
    return typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
  } catch {
    return false;
  }
}

export function triggerHaptic(kind: HapticPattern, overrideEnabled?: boolean): void {
  const on = overrideEnabled !== undefined ? overrideEnabled : isHapticEnabled();
  if (!on) return;
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(PATTERNS[kind]);
    }
  } catch {
    /* some browsers throw if vibration is blocked */
  }
}
