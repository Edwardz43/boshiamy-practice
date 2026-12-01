export type ComboTier = "idle" | "warm" | "hot" | "fever";

export interface ComboState {
  combo: number;
  sessionMax: number;
  bestCombo: number;
  tier: ComboTier;
  feverProgress: number;
}

export interface ComboStepResult {
  state: ComboState;
  broken: boolean;
  prevCombo: number;
  enteredFever: boolean;
  milestone: number | null;
  isNewBest: boolean;
}

export const COMBO_WARM_THRESHOLD = 5;
export const COMBO_HOT_THRESHOLD = 15;
export const COMBO_FEVER_THRESHOLD = 30;

export const BEST_COMBO_KEY = "boshiamy-best-combo-v1";
export const COMBO_FX_KEY = "boshiamy-combo-fx-v1";

function sanitizeNonNegInt(n: unknown): number {
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0) return 0;
  return Math.floor(n);
}

export function getComboTier(combo: number): ComboTier {
  const c = sanitizeNonNegInt(combo);
  if (c >= COMBO_FEVER_THRESHOLD) return "fever";
  if (c >= COMBO_HOT_THRESHOLD) return "hot";
  if (c >= COMBO_WARM_THRESHOLD) return "warm";
  return "idle";
}

export function getFeverProgress(combo: number): number {
  const c = sanitizeNonNegInt(combo);
  return Math.min(1, c / COMBO_FEVER_THRESHOLD);
}

export function getComboMilestone(combo: number): number | null {
  const c = sanitizeNonNegInt(combo);
  if (c === 10 || c === 20 || c === 30 || c === 50) return c;
  if (c >= 75 && (c - 50) % 25 === 0) return c;
  return null;
}

export function createComboState(bestCombo = 0): ComboState {
  return {
    combo: 0,
    sessionMax: 0,
    bestCombo: sanitizeNonNegInt(bestCombo),
    tier: "idle",
    feverProgress: 0,
  };
}

export function applyComboHit(state: ComboState, correct: boolean): ComboStepResult {
  const prevCombo = sanitizeNonNegInt(state.combo);
  if (correct) {
    const combo = prevCombo + 1;
    const nextTier = getComboTier(combo);
    const sessionMax = Math.max(sanitizeNonNegInt(state.sessionMax), combo);
    const prevBest = sanitizeNonNegInt(state.bestCombo);
    const isNewBest = combo > prevBest;
    const bestCombo = Math.max(prevBest, combo);
    const enteredFever = state.tier !== "fever" && nextTier === "fever";
    const milestone = getComboMilestone(combo);
    const feverProgress = getFeverProgress(combo);

    return {
      state: {
        combo,
        sessionMax,
        bestCombo,
        tier: nextTier,
        feverProgress,
      },
      broken: false,
      prevCombo,
      enteredFever,
      milestone,
      isNewBest,
    };
  }

  const broken = prevCombo >= COMBO_WARM_THRESHOLD;
  return {
    state: {
      combo: 0,
      sessionMax: sanitizeNonNegInt(state.sessionMax),
      bestCombo: sanitizeNonNegInt(state.bestCombo),
      tier: "idle",
      feverProgress: 0,
    },
    broken,
    prevCombo,
    enteredFever: false,
    milestone: null,
    isNewBest: false,
  };
}

export function resetCurrentCombo(state: ComboState, clearBest = false): ComboState {
  return {
    combo: 0,
    sessionMax: clearBest ? 0 : sanitizeNonNegInt(state.sessionMax),
    bestCombo: clearBest ? 0 : sanitizeNonNegInt(state.bestCombo),
    tier: "idle",
    feverProgress: 0,
  };
}

export function loadBestCombo(): number {
  try {
    const raw = localStorage.getItem(BEST_COMBO_KEY);
    if (!raw) return 0;
    const n = Number(raw);
    return sanitizeNonNegInt(n);
  } catch {
    return 0;
  }
}

export function saveBestCombo(bestCombo: number): void {
  try {
    localStorage.setItem(BEST_COMBO_KEY, String(sanitizeNonNegInt(bestCombo)));
  } catch {
    // ignore storage errors
  }
}

export function loadComboFx(): boolean {
  try {
    const raw = localStorage.getItem(COMBO_FX_KEY);
    if (raw === null) return true;
    return raw !== "0";
  } catch {
    return true;
  }
}

export function saveComboFx(enabled: boolean): void {
  try {
    localStorage.setItem(COMBO_FX_KEY, enabled ? "1" : "0");
  } catch {
    // ignore storage errors
  }
}
