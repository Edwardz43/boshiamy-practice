// Pure slow-character & hesitation-key diagnostics helpers (no React).
// All dynamic maps use null prototypes and strict key/value sanitization to block prototype pollution.

export const SLOW_STATS_KEY = "boshiamy-slow-stats-v1";
export const KB_WEAK_GLOW_KEY = "boshiamy-kb-weak-glow-v1";
export const SLOW_THRESHOLD_MS = 2500;
export const SLOW_RECOVERY_MS = 1800;
export const MAX_SLOW_ENTRIES = 200;
export const SLOW_MS_CAP = 30000;
const SLOW_MIN_MS = 100;
const SLOW_GRADUATE_EMA_MS = 2000;
const SLOW_GRADUATE_MIN_SAMPLES = 3;
const EMA_ALPHA = 0.35;
const MAX_SLOW_COUNT = 99999;
const MAX_SAMPLES = 999999;
const MAX_KEY_LEN = 16;
const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const SINGLE_KEY_RE = /^[a-z]$/;

export type SlowEntry = {
  emaMs: number;
  slowCount: number;
  fastStreak: number;
  samples: number;
};

export type SlowStats = {
  chars: Record<string, SlowEntry>;
  roots: Record<string, SlowEntry>;
};

export type SlowRankItem = {
  char: string;
  emaMs: number;
  slowCount: number;
  samples: number;
  score: number;
};

export type SlowKeyLevel = 1 | 2;

export function emptySlowStats(): SlowStats {
  return {
    chars: Object.create(null) as Record<string, SlowEntry>,
    roots: Object.create(null) as Record<string, SlowEntry>,
  };
}

function isSafeKey(k: string): boolean {
  return k.length > 0 && k.length <= MAX_KEY_LEN && !DANGEROUS_KEYS.has(k);
}

function clampMs(ms: unknown): number | null {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) return null;
  return Math.min(SLOW_MS_CAP, Math.max(SLOW_MIN_MS, Math.round(ms)));
}

function clampBoundedInt(v: unknown, max: number, fallback = 0): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return fallback;
  return Math.min(max, Math.floor(v));
}

function sanitizeEntry(raw: unknown): SlowEntry | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Partial<SlowEntry>;
  const emaMs = clampMs(r.emaMs);
  if (emaMs == null) return null;
  const samples = Math.max(1, clampBoundedInt(r.samples, MAX_SAMPLES, 1));
  const slowCount = clampBoundedInt(r.slowCount, MAX_SLOW_COUNT, 0);
  const fastStreak = clampBoundedInt(r.fastStreak, 100, 0);
  return { emaMs, slowCount, fastStreak, samples };
}

function pruneEntryMap(map: Record<string, SlowEntry>, limit = MAX_SLOW_ENTRIES): Record<string, SlowEntry> {
  const keys = Object.keys(map);
  if (keys.length <= limit) return map;
  keys.sort((a, b) => {
    const ea = map[a];
    const eb = map[b];
    const sa = ea.slowCount * 1200 + ea.emaMs;
    const sb = eb.slowCount * 1200 + eb.emaMs;
    if (sb !== sa) return sb - sa;
    if (eb.samples !== ea.samples) return eb.samples - ea.samples;
    return a.localeCompare(b);
  });
  const out = Object.create(null) as Record<string, SlowEntry>;
  for (const k of keys.slice(0, limit)) {
    out[k] = map[k];
  }
  return out;
}

function sanitizeEntryMap(raw: unknown): Record<string, SlowEntry> {
  const out = Object.create(null) as Record<string, SlowEntry>;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!isSafeKey(k)) continue;
    const entry = sanitizeEntry(v);
    if (entry) out[k] = entry;
  }
  return pruneEntryMap(out);
}

export function sanitizeSlowStats(raw: unknown): SlowStats {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return emptySlowStats();
  const r = raw as { chars?: unknown; roots?: unknown };
  return {
    chars: sanitizeEntryMap(r.chars),
    roots: sanitizeEntryMap(r.roots),
  };
}

function cloneEntryMap(src: Record<string, SlowEntry>): Record<string, SlowEntry> {
  const out = Object.create(null) as Record<string, SlowEntry>;
  for (const [k, v] of Object.entries(src)) {
    if (!isSafeKey(k)) continue;
    out[k] = { ...v };
  }
  return out;
}

function mergeEntryMaps(
  a: Record<string, SlowEntry>,
  b: Record<string, SlowEntry>,
): Record<string, SlowEntry> {
  const out = Object.create(null) as Record<string, SlowEntry>;
  const keys = new Set<string>([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (!isSafeKey(k)) continue;
    const ea = sanitizeEntry(a[k]);
    const eb = sanitizeEntry(b[k]);
    if (ea && eb) {
      // Idempotent merge: keep higher sample record as base, max slowCount, weighted/max emaMs
      const primary = eb.samples > ea.samples ? eb : ea;
      const secondary = eb.samples > ea.samples ? ea : eb;
      out[k] = {
        emaMs: Math.max(primary.emaMs, Math.round(primary.emaMs * 0.7 + secondary.emaMs * 0.3)),
        slowCount: Math.max(ea.slowCount, eb.slowCount),
        fastStreak: primary.fastStreak,
        samples: Math.max(ea.samples, eb.samples),
      };
    } else if (ea) {
      out[k] = { ...ea };
    } else if (eb) {
      out[k] = { ...eb };
    }
  }
  return pruneEntryMap(out);
}

export function mergeSlowStats(a: SlowStats, b: SlowStats): SlowStats {
  const ca = sanitizeSlowStats(a);
  const cb = sanitizeSlowStats(b);
  return {
    chars: mergeEntryMaps(ca.chars, cb.chars),
    roots: mergeEntryMaps(ca.roots, cb.roots),
  };
}

function updateEntry(
  map: Record<string, SlowEntry>,
  key: string,
  ms: number,
  ok: boolean,
  thresholdMs: number,
  recoveryMs: number,
  graduateEmaMs: number,
): void {
  if (!isSafeKey(key)) return;
  const existing = map[key];
  let emaMs = existing ? Math.round(existing.emaMs * (1 - EMA_ALPHA) + ms * EMA_ALPHA) : ms;
  let slowCount = existing ? existing.slowCount : 0;
  let fastStreak = existing ? existing.fastStreak : 0;
  const samples = Math.min(MAX_SAMPLES, (existing ? existing.samples : 0) + 1);

  if (ms >= thresholdMs) {
    slowCount = Math.min(MAX_SLOW_COUNT, slowCount + 1);
    fastStreak = 0;
  } else if (ok && ms < recoveryMs) {
    fastStreak += 1;
    if (fastStreak >= 2) {
      slowCount = Math.max(0, slowCount - 1);
      emaMs = Math.round(emaMs * 0.8 + ms * 0.2);
      fastStreak = 0;
    }
  } else if (!ok) {
    fastStreak = 0;
  }

  if (slowCount === 0 && emaMs < graduateEmaMs && samples >= SLOW_GRADUATE_MIN_SAMPLES) {
    delete map[key];
    return;
  }
  map[key] = { emaMs, slowCount, fastStreak, samples };
}

export function recordSlowSample(
  prev: SlowStats,
  sample: {
    kind: "char" | "root";
    key: string;
    ms: number;
    ok: boolean;
    primaryCode?: string;
  },
): SlowStats {
  const ms = clampMs(sample.ms);
  if (ms == null) return prev;
  const rawKey = typeof sample.key === "string" ? sample.key.trim() : "";
  if (!rawKey) return prev;

  const chars = cloneEntryMap(prev.chars);
  const roots = cloneEntryMap(prev.roots);

  if (sample.kind === "char") {
    if (!isSafeKey(rawKey)) return prev;
    updateEntry(chars, rawKey, ms, sample.ok, SLOW_THRESHOLD_MS, SLOW_RECOVERY_MS, SLOW_GRADUATE_EMA_MS);
    // Attribute constituent keys of the primary code with per-key timing
    if (sample.primaryCode && typeof sample.primaryCode === "string") {
      const letters = Array.from(sample.primaryCode.toLowerCase()).filter((ch) => SINGLE_KEY_RE.test(ch));
      const uniqueLetters = Array.from(new Set(letters));
      if (uniqueLetters.length > 0) {
        const perKeyMs = Math.min(
          SLOW_MS_CAP,
          Math.max(SLOW_MIN_MS, Math.round(ms / Math.max(1, letters.length))),
        );
        // Scale hesitation proportionally when a multi-key char exceeds threshold
        const isSlowChar = ms >= SLOW_THRESHOLD_MS;
        const effectiveKeyMs = isSlowChar ? Math.max(perKeyMs, Math.round(ms * 0.85)) : perKeyMs;
        for (const ch of uniqueLetters) {
          updateEntry(
            roots,
            "key:" + ch,
            effectiveKeyMs,
            sample.ok,
            SLOW_THRESHOLD_MS,
            SLOW_RECOVERY_MS,
            SLOW_GRADUATE_EMA_MS,
          );
        }
      }
    }
  } else {
    const colon = rawKey.indexOf(":");
    const letterRaw = (colon > 0 ? rawKey.slice(0, colon) : rawKey).toLowerCase();
    const letter = letterRaw.startsWith("key:") ? letterRaw.slice(4) : letterRaw;
    if (!SINGLE_KEY_RE.test(letter)) return prev;
    updateEntry(
      roots,
      "key:" + letter,
      ms,
      sample.ok,
      SLOW_THRESHOLD_MS,
      SLOW_RECOVERY_MS,
      SLOW_GRADUATE_EMA_MS,
    );
  }

  return {
    chars: pruneEntryMap(chars),
    roots: pruneEntryMap(roots),
  };
}

export function topSlowChars(stats: SlowStats, limit = 10): SlowRankItem[] {
  const items: SlowRankItem[] = [];
  for (const [char, entry] of Object.entries(stats.chars)) {
    if (!isSafeKey(char)) continue;
    if (entry.slowCount < 1 && entry.emaMs < SLOW_THRESHOLD_MS) continue;
    const score = entry.slowCount * 1200 + entry.emaMs;
    items.push({
      char,
      emaMs: entry.emaMs,
      slowCount: entry.slowCount,
      samples: entry.samples,
      score,
    });
  }
  items.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.char.localeCompare(b.char)));
  return items.slice(0, Math.max(0, limit));
}

export function slowCharsWeightMap(stats: SlowStats, limit = 60): Record<string, number> {
  const out = Object.create(null) as Record<string, number>;
  for (const item of topSlowChars(stats, limit)) {
    out[item.char] = Math.max(1, item.slowCount);
  }
  return out;
}

export function computeSlowKeyLevels(
  stats: SlowStats,
  missRoots?: Record<string, number>,
): Record<string, SlowKeyLevel> {
  const missByKey = Object.create(null) as Record<string, number>;
  if (missRoots) {
    for (const [rawKey, count] of Object.entries(missRoots)) {
      if (!isSafeKey(rawKey) || typeof count !== "number" || !Number.isFinite(count) || count <= 0) continue;
      const colon = rawKey.indexOf(":");
      const letter = (colon > 0 ? rawKey.slice(0, colon) : rawKey).toLowerCase();
      if (!SINGLE_KEY_RE.test(letter)) continue;
      missByKey[letter] = (missByKey[letter] ?? 0) + count;
    }
  }

  const out: Record<string, SlowKeyLevel> = Object.create(null) as Record<string, SlowKeyLevel>;
  for (let i = 0; i < 26; i++) {
    const letter = String.fromCharCode(97 + i);
    const entry = stats.roots["key:" + letter];
    const missCount = missByKey[letter] ?? 0;
    const emaMs = entry?.emaMs ?? 0;
    const slowCount = entry?.slowCount ?? 0;
    if (emaMs >= 3000 || slowCount >= 3 || missCount >= 4) {
      out[letter] = 2;
    } else if (emaMs >= 2300 || slowCount >= 1 || missCount >= 2) {
      out[letter] = 1;
    }
  }
  return out;
}

export function hasSlowStatsData(stats: SlowStats | undefined): boolean {
  if (!stats) return false;
  return Object.keys(stats.chars).length > 0 || Object.keys(stats.roots).length > 0;
}

export function loadSlowStats(getItem: (k: string) => string | null): SlowStats {
  try {
    const raw = getItem(SLOW_STATS_KEY);
    if (!raw) return emptySlowStats();
    return sanitizeSlowStats(JSON.parse(raw) as unknown);
  } catch {
    return emptySlowStats();
  }
}

export function saveSlowStats(setItem: (k: string, v: string) => void, stats: SlowStats): void {
  try {
    setItem(SLOW_STATS_KEY, JSON.stringify(sanitizeSlowStats(stats)));
  } catch {
    /* ignore storage quota / private mode */
  }
}

export function loadKbWeakGlow(getItem: (k: string) => string | null): boolean {
  try {
    return getItem(KB_WEAK_GLOW_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveKbWeakGlow(setItem: (k: string, v: string) => void, on: boolean): void {
  try {
    setItem(KB_WEAK_GLOW_KEY, on ? "1" : "0");
  } catch {
    /* ignore storage quota / private mode */
  }
}
