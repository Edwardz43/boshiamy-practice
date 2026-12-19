// Pure logic engine for F11 「落字雨」(arcade falling-character defense typing, no React).

export const RAIN_DIFF_KEY = "boshiamy-rain-diff-v1";
export const RAIN_LANES = 5;
export const RAIN_WAVE_SIZE = 10;

export type RainDifficulty = "chill" | "normal" | "turbo";
export type RainDropKind = "normal" | "short" | "weak";

export type RainCharSource = {
  c: string;
  r: number;
  k: string[];
  a?: string[];
};

export type RainDiffConfig = {
  tier: number;
  maxLives: number;
  baseSpeed: number; // percent of arena height per second
  baseSpawnMs: number;
  minSpawnMs: number;
  maxConcurrent: number;
  label: string;
};

export const RAIN_DIFFS: readonly RainDifficulty[] = ["chill", "normal", "turbo"] as const;

export const RAIN_DIFF_CONFIG: Record<RainDifficulty, RainDiffConfig> = {
  chill: {
    tier: 300,
    maxLives: 4,
    baseSpeed: 7.2,
    baseSpawnMs: 2600,
    minSpawnMs: 1150,
    maxConcurrent: 4,
    label: "悠閒",
  },
  normal: {
    tier: 600,
    maxLives: 3,
    baseSpeed: 9.6,
    baseSpawnMs: 2100,
    minSpawnMs: 880,
    maxConcurrent: 5,
    label: "標準",
  },
  turbo: {
    tier: 1000,
    maxLives: 3,
    baseSpeed: 12.2,
    baseSpawnMs: 1650,
    minSpawnMs: 680,
    maxConcurrent: 6,
    label: "狂風",
  },
};

export type RainDrop = {
  id: number;
  ch: string;
  codes: string[];
  altCodes: string[];
  displayCode: string;
  kind: RainDropKind;
  lane: number;
  y: number;
  speed: number;
  spawnedAt: number;
};

export type RainMissEntry = {
  ch: string;
  displayCode: string;
  allCodes: string[];
  count: number;
};

export type RainPools = {
  normalPool: RainCharSource[];
  shortPool: RainCharSource[];
  weakPool: RainCharSource[];
};

export type RainMatchResult = {
  prefixIds: Set<number>;
  exactIds: Set<number>;
  lockedId: number | null;
};

function normCodes(list: readonly string[] | undefined): string[] {
  if (!list) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const c = raw.trim().toLowerCase();
    if (!c || seen.has(c)) continue;
    seen.add(c);
    out.push(c);
  }
  return out;
}

/** Wave index starting at 1; every RAIN_WAVE_SIZE hits advances 1 wave. */
export function getWaveForHits(hits: number): number {
  const safe = Number.isFinite(hits) && hits > 0 ? Math.floor(hits) : 0;
  return Math.floor(safe / RAIN_WAVE_SIZE) + 1;
}

/** Speed multiplier capped at 2.15x so high waves stay readable. */
export function getWaveSpeedMult(wave: number): number {
  const w = Number.isFinite(wave) ? Math.max(1, Math.floor(wave)) : 1;
  return Math.min(2.15, 1 + (w - 1) * 0.11);
}

/** Spawn interval in ms for given difficulty, wave, and viewport mode. */
export function getSpawnIntervalMs(diff: RainDifficulty, wave: number, isMobile: boolean): number {
  const cfg = RAIN_DIFF_CONFIG[diff];
  const w = Number.isFinite(wave) ? Math.max(1, Math.floor(wave)) : 1;
  const raw = Math.max(cfg.minSpawnMs, cfg.baseSpawnMs * Math.pow(0.93, w - 1));
  return Math.round(raw * (isMobile ? 1.22 : 1));
}

/** Drop vertical speed in % of arena height per second. */
export function getDropSpeed(
  diff: RainDifficulty,
  wave: number,
  kind: RainDropKind,
  isMobile: boolean,
): number {
  const cfg = RAIN_DIFF_CONFIG[diff];
  return (
    cfg.baseSpeed *
    getWaveSpeedMult(wave) *
    (kind === "short" ? 1.18 : 1) *
    (isMobile ? 0.78 : 1)
  );
}

export function getBasePoints(kind: RainDropKind): number {
  if (kind === "short") return 25;
  if (kind === "weak") return 20;
  return 10;
}

export function getComboMultiplier(combo: number): number {
  const c = Number.isFinite(combo) && combo > 0 ? Math.floor(combo) : 0;
  if (c >= 30) return 2.5;
  if (c >= 15) return 2;
  if (c >= 5) return 1.5;
  return 1;
}

export function calculateHitPoints(kind: RainDropKind, combo: number): number {
  return Math.round(getBasePoints(kind) * getComboMultiplier(combo));
}

/**
 * Pick one of RAIN_LANES avoiding `lastLane` and lanes occupied near the top (y < 24).
 * If all lanes are busy near the top, pick the lane with the largest top clearance.
 */
export function pickLane(
  drops: readonly RainDrop[],
  lastLane: number | null,
  rand: () => number = Math.random,
): number {
  const minYByLane: number[] = Array.from({ length: RAIN_LANES }, () => Number.POSITIVE_INFINITY);
  for (const d of drops) {
    if (d.lane >= 0 && d.lane < RAIN_LANES && d.y < minYByLane[d.lane]) {
      minYByLane[d.lane] = d.y;
    }
  }

  const open: number[] = [];
  for (let i = 0; i < RAIN_LANES; i++) {
    if (i === lastLane) continue;
    if (minYByLane[i] >= 24) open.push(i);
  }
  if (open.length > 0) {
    return open[Math.floor(rand() * open.length) % open.length];
  }

  const fallbackOpen: number[] = [];
  for (let i = 0; i < RAIN_LANES; i++) {
    if (minYByLane[i] >= 24) fallbackOpen.push(i);
  }
  if (fallbackOpen.length > 0) {
    return fallbackOpen[Math.floor(rand() * fallbackOpen.length) % fallbackOpen.length];
  }

  let bestLane = 0;
  let bestY = -1;
  for (let i = 0; i < RAIN_LANES; i++) {
    if (minYByLane[i] > bestY) {
      bestY = minYByLane[i];
      bestLane = i;
    }
  }
  return bestLane;
}

/** Build normal, short-code, and weak/wordbook candidate pools. */
export function buildRainPools(
  chars: readonly RainCharSource[],
  diff: RainDifficulty,
  missChars?: Readonly<Record<string, number>>,
  wordbook?: readonly string[],
): RainPools {
  const cfg = RAIN_DIFF_CONFIG[diff];
  const normalPool: RainCharSource[] = [];
  const shortPool: RainCharSource[] = [];
  const weakSet = new Set<string>();

  if (missChars) {
    for (const [ch, n] of Object.entries(missChars)) {
      if (typeof n === "number" && n > 0) weakSet.add(ch);
    }
  }
  if (wordbook) {
    for (const ch of wordbook) {
      if (ch) weakSet.add(ch);
    }
  }

  const weakPool: RainCharSource[] = [];
  for (const item of chars) {
    const k = normCodes(item.k);
    if (k.length === 0) continue;
    if (item.r <= cfg.tier) {
      normalPool.push(item);
      if (k.some((code) => code.length >= 1 && code.length <= 2)) {
        shortPool.push(item);
      }
    }
    if (weakSet.has(item.c)) {
      weakPool.push(item);
    }
  }
  return { normalPool, shortPool, weakPool };
}

function shortestCode(codes: readonly string[]): string {
  let best = codes[0] ?? "";
  for (const c of codes) {
    if (c.length < best.length) best = c;
  }
  return best;
}

/** Spawn a new non-duplicate drop if an eligible character exists. */
export function spawnRainDrop(params: {
  id: number;
  pools: RainPools;
  drops: readonly RainDrop[];
  diff: RainDifficulty;
  wave: number;
  lives: number;
  isMobile: boolean;
  lastLane: number | null;
  now: number;
  rand?: () => number;
}): RainDrop | null {
  const { id, pools, drops, diff, wave, lives, isMobile, lastLane, now, rand = Math.random } = params;
  const cfg = RAIN_DIFF_CONFIG[diff];
  const activeChars = new Set(drops.map((d) => d.ch));

  const availWeak = pools.weakPool.filter((x) => !activeChars.has(x.c));
  const availShort = pools.shortPool.filter((x) => !activeChars.has(x.c));
  const availNormal = pools.normalPool.filter((x) => !activeChars.has(x.c));

  const weakChance = lives < cfg.maxLives ? 0.28 : 0.15;
  let kind: RainDropKind = "normal";
  let sourcePool: RainCharSource[] = availNormal;

  const roll = rand();
  if (availWeak.length > 0 && roll < weakChance) {
    kind = "weak";
    sourcePool = availWeak;
  } else if (availShort.length > 0 && roll < weakChance + 0.22 * (1 - weakChance)) {
    kind = "short";
    sourcePool = availShort;
  } else if (availNormal.length === 0) {
    if (availShort.length > 0) {
      kind = "short";
      sourcePool = availShort;
    } else if (availWeak.length > 0) {
      kind = "weak";
      sourcePool = availWeak;
    } else {
      return null;
    }
  }

  if (sourcePool.length === 0) return null;
  const picked = sourcePool[Math.floor(rand() * sourcePool.length) % sourcePool.length];
  const codes = normCodes(picked.k);
  const altCodes = normCodes(picked.a);
  if (codes.length === 0) return null;

  const displayCode = kind === "short" ? shortestCode(codes) : codes[0];
  const lane = pickLane(drops, lastLane, rand);
  const speed = getDropSpeed(diff, wave, kind, isMobile);

  return {
    id,
    ch: picked.c,
    codes,
    altCodes,
    displayCode,
    kind,
    lane,
    y: -6,
    speed,
    spawnedAt: now,
  };
}

/** Advance all drops by dtMs (clamped to [0, 100]) and split out drops that reached y >= 100. */
export function advanceRainDrops(
  drops: readonly RainDrop[],
  dtMs: number,
): { remaining: RainDrop[]; landed: RainDrop[] } {
  const safeDt = Number.isFinite(dtMs) ? Math.min(100, Math.max(0, dtMs)) : 0;
  const dtSec = safeDt / 1000;
  const remaining: RainDrop[] = [];
  const landed: RainDrop[] = [];

  for (const d of drops) {
    const nextY = d.y + d.speed * dtSec;
    const nextDrop = nextY === d.y ? d : { ...d, y: nextY };
    if (nextY >= 100) landed.push(nextDrop);
    else remaining.push(nextDrop);
  }

  landed.sort((a, b) => b.y - a.y);
  return { remaining, landed };
}

/** Match drops against current typed prefix and lock onto the lowest matching drop. */
export function findMatchingDrops(drops: readonly RainDrop[], rawTyped: string): RainMatchResult {
  const norm = rawTyped.trim().toLowerCase();
  const prefixIds = new Set<number>();
  const exactIds = new Set<number>();
  if (!norm) return { prefixIds, exactIds, lockedId: null };

  let bestExact: RainDrop | null = null;
  let bestPrefix: RainDrop | null = null;

  for (const d of drops) {
    let hasExact = false;
    let hasPrefix = false;
    for (const c of d.codes) {
      if (c === norm) {
        hasExact = true;
        hasPrefix = true;
        break;
      }
      if (c.startsWith(norm)) {
        hasPrefix = true;
      }
    }
    if (hasPrefix) {
      prefixIds.add(d.id);
      if (!bestPrefix || d.y > bestPrefix.y) bestPrefix = d;
    }
    if (hasExact) {
      exactIds.add(d.id);
      if (!bestExact || d.y > bestExact.y) bestExact = d;
    }
  }

  const lockedId = bestExact ? bestExact.id : bestPrefix ? bestPrefix.id : null;
  return { prefixIds, exactIds, lockedId };
}

/** Resolve a submitted code shot, hitting the lowest drop whose direct codes match `rawTyped`. */
export function resolveRainShot(
  drops: readonly RainDrop[],
  rawTyped: string,
): { hit: RainDrop | null; remaining: RainDrop[] } {
  const norm = rawTyped.trim().toLowerCase();
  if (!norm) return { hit: null, remaining: [...drops] };

  let target: RainDrop | null = null;
  for (const d of drops) {
    if (d.codes.includes(norm)) {
      if (!target || d.y > target.y) target = d;
    }
  }

  if (!target) return { hit: null, remaining: [...drops] };
  return { hit: target, remaining: drops.filter((d) => d.id !== target!.id) };
}

/** Pick the drop to reveal hints for: prefer lockedId, otherwise the lowest drop. */
export function pickPriorityHintDrop(
  drops: readonly RainDrop[],
  lockedId: number | null,
): RainDrop | null {
  if (drops.length === 0) return null;
  if (lockedId != null) {
    const locked = drops.find((d) => d.id === lockedId);
    if (locked) return locked;
  }
  let lowest = drops[0];
  for (let i = 1; i < drops.length; i++) {
    if (drops[i].y > lowest.y) lowest = drops[i];
  }
  return lowest;
}

/** Merge a missed drop into the deduplicated round summary miss list. */
export function recordRainMiss(list: readonly RainMissEntry[], drop: RainDrop): RainMissEntry[] {
  const idx = list.findIndex((x) => x.ch === drop.ch);
  const allCodes = Array.from(new Set([...drop.codes, ...drop.altCodes]));
  if (idx >= 0) {
    const next = list.slice();
    next[idx] = { ...next[idx], count: next[idx].count + 1 };
    return next;
  }
  return [...list, { ch: drop.ch, displayCode: drop.displayCode, allCodes, count: 1 }];
}
