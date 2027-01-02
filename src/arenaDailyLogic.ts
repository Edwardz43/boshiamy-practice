// Pure deterministic Daily Fast-Raid (每日快刷副本) logic for 蝦米無雙 3D (no React, no Three.js).

import {
  ARENA_TUNING,
  buildArenaPool,
  makeCharQuestion,
  makePhraseQuestion,
  type ArenaPoolData,
  type ArenaQuestion,
  type FantasyHeroClass,
} from "./arenaLogic";

export const ARENA_DAILY_TOTAL = 15;
export const MAX_ARENA_DAILY_RUNS = 60;
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_TILES = new Set<ArenaDailyTile>(["crit", "ok", "miss"]);
const VALID_GRADES = new Set<ArenaDailyGrade>(["S+", "S", "A", "B", "C"]);
const VALID_HEROES = new Set<FantasyHeroClass>(["knight", "mage", "barbarian", "rogue"]);
const GRADE_SCORE: Record<ArenaDailyGrade, number> = { C: 1, B: 2, A: 3, S: 4, "S+": 5 };

export type ArenaDailyTile = "crit" | "ok" | "miss";
export type ArenaDailyGrade = "S+" | "S" | "A" | "B" | "C";
export type ArenaDailyStageKind =
  | "warmup"
  | "iaido"
  | "weak"
  | "phrase"
  | "boss1"
  | "boss2"
  | "boss3";

export type ArenaDailyDeckItem = {
  index: number;
  stageKind: ArenaDailyStageKind;
  stageLabel: string;
  question: ArenaQuestion;
};

export type ArenaDailySession = {
  date: string;
  deck: ArenaDailyDeckItem[];
  index: number;
  total: number;
  tiles: ArenaDailyTile[];
  ok: number;
  critCount: number;
  combo: number;
  maxCombo: number;
  kills: number;
  elapsedMs: number;
  bossHp: number;
  bossMaxHp: number;
  bossCleared: boolean;
  finished: boolean;
};

export type ArenaDailyRun = {
  date: string;
  grade: ArenaDailyGrade;
  ok: number;
  total: number;
  critCount: number;
  maxCombo: number;
  kills: number;
  ms: number;
  bossCleared: boolean;
  heroClass: FantasyHeroClass;
  tiles: ArenaDailyTile[];
};

export type ArenaDailyStore = {
  runs: Record<string, ArenaDailyRun>;
  bestStreak: number;
};

function isValidDateKey(s: string): boolean {
  if (!DATE_KEY_RE.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function addDaysLocal(date: string, delta: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(y, m - 1, d + delta);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

function clampBoundedInt(v: unknown, max: number, fallback = 0): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return fallback;
  return Math.min(max, Math.floor(v));
}

function hashSeed(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickUnique<T>(
  list: readonly T[],
  keyOf: (item: T) => string,
  used: Set<string>,
  rng: () => number,
): T | null {
  if (list.length === 0) return null;
  const fresh = list.filter((x) => !used.has(keyOf(x)));
  const pool = fresh.length > 0 ? fresh : list;
  const idx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * pool.length);
  const chosen = pool[idx];
  used.add(keyOf(chosen));
  return chosen;
}

export function buildArenaDailyDeck(
  date: string,
  poolData: Omit<ArenaPoolData, "track">,
  isMobile: boolean,
): ArenaDailyDeckItem[] {
  const safeDate = isValidDateKey(date) ? date : "2027-01-01";
  const rng = mulberry32(hashSeed(safeDate + ":boshiamy-arena-daily-v1"));
  const used = new Set<string>();
  const deck: ArenaDailyDeckItem[] = [];
  let seq = 10000;

  const baseBuilt = buildArenaPool({
    ...poolData,
    track: "chars",
    ddaTier: 4,
  });
  const shortBuilt = buildArenaPool({
    ...poolData,
    track: "short",
    shortFocus: "all",
    ddaTier: 3,
  });

  const warmupPool = poolData.chars.filter((c) => c.r <= 400);
  const safeWarmup = warmupPool.length >= 4 ? warmupPool : poolData.chars;
  const bossTimeLimitMs = isMobile
    ? ARENA_TUNING.BOSS_TIME_MOBILE_MS
    : ARENA_TUNING.BOSS_TIME_DESKTOP_MS;

  // Stages 0..3: Warmup common chars (rank 1..400)
  for (let i = 0; i < 4; i++) {
    const item = pickUnique(safeWarmup, (c) => c.c, used, rng) ?? poolData.chars[0];
    const q = makeCharQuestion(seq++, item, poolData.reps, {
      track: "daily",
      ddaTier: 2,
      isMobile,
      isShort: false,
      isBossUlt: false,
    });
    deck.push({
      index: deck.length,
      stageKind: "warmup",
      stageLabel: "暖身清兵",
      question: {
        ...q,
        baseSkillTier: "heavy",
        subLabel: `⚡ 每日 ${deck.length + 1}/15 · 暖身清兵`,
      },
    });
  }

  // Stages 4..7: Short-code iaido flash
  const twoKeyShorts = shortBuilt.chars.filter((c) => c.k.some((k) => k.length === 2));
  const safeShorts = twoKeyShorts.length >= 4 ? twoKeyShorts : shortBuilt.chars;
  for (let i = 0; i < 4; i++) {
    const item = pickUnique(safeShorts, (c) => c.c, used, rng) ?? poolData.chars[0];
    const q = makeCharQuestion(seq++, item, poolData.reps, {
      track: "short",
      ddaTier: 3,
      isMobile,
      isShort: true,
      isBossUlt: false,
    });
    deck.push({
      index: deck.length,
      stageKind: "iaido",
      stageLabel: "居合閃襲",
      question: {
        ...q,
        track: "daily",
        baseSkillTier: "iaido",
        subLabel: `⚡ 每日 ${deck.length + 1}/15 · 居合閃襲`,
      },
    });
  }

  // Stages 8..10: Weak / slow / wordbook sniper (deterministic fallback to rank 300..900)
  const slowSet = poolData.slowChars ?? {};
  const missSet = poolData.missChars ?? {};
  const wbSet = new Set(poolData.wordbook ?? []);
  const personalWeak = [...baseBuilt.weakChars]
    .concat(
      poolData.chars.filter((c) => (slowSet[c.c] ?? 0) > 0 && !baseBuilt.weakChars.some((w) => w.c === c.c)),
    )
    .sort((a, b) => {
      const sa = (missSet[a.c] ?? 0) * 3 + (slowSet[a.c] ?? 0) * 2 + (wbSet.has(a.c) ? 2 : 0);
      const sb = (missSet[b.c] ?? 0) * 3 + (slowSet[b.c] ?? 0) * 2 + (wbSet.has(b.c) ? 2 : 0);
      return sb !== sa ? sb - sa : a.c.localeCompare(b.c);
    });
  const trickyPool = poolData.chars.filter((c) => c.r >= 300 && c.r <= 900);
  const safeTricky = trickyPool.length >= 3 ? trickyPool : poolData.chars;
  for (let i = 0; i < 3; i++) {
    const freshWeak = personalWeak.filter((c) => !used.has(c.c));
    const item =
      freshWeak.length > 0
        ? freshWeak[0]
        : pickUnique(safeTricky, (c) => c.c, used, rng) ?? poolData.chars[0];
    used.add(item.c);
    const q = makeCharQuestion(seq++, item, poolData.reps, {
      track: "weak",
      ddaTier: 3,
      isMobile,
      isShort: false,
      isBossUlt: false,
    });
    deck.push({
      index: deck.length,
      stageKind: "weak",
      stageLabel: "弱點狙擊",
      question: {
        ...q,
        track: "daily",
        baseSkillTier: "purify",
        subLabel: `✨ 每日 ${deck.length + 1}/15 · 弱點狙擊`,
      },
    });
  }

  // Stage 11: Phrase arcane combo (or 3-4 key fallback if table unloaded)
  const phrasePool = baseBuilt.phrases.filter((p) => p.chars.length >= 2 && p.chars.length <= 4);
  if (phrasePool.length > 0) {
    const phrase = pickUnique(phrasePool, (p) => `phrase:${p.text}`, used, rng) ?? phrasePool[0];
    const pq = makePhraseQuestion(seq++, phrase, 0, poolData.reps, 3, isMobile);
    deck.push({
      index: deck.length,
      stageKind: "phrase",
      stageLabel: "奧義連攜",
      question: {
        ...pq,
        track: "daily",
        baseSkillTier: "arcane",
        subLabel: `🌟 每日 ${deck.length + 1}/15 · 奧義連攜`,
      },
    });
  } else {
    const item = pickUnique(baseBuilt.bossChars, (c) => c.c, used, rng) ?? poolData.chars[0];
    const q = makeCharQuestion(seq++, item, poolData.reps, {
      track: "daily",
      ddaTier: 4,
      isMobile,
      isShort: false,
      isBossUlt: false,
    });
    deck.push({
      index: deck.length,
      stageKind: "phrase",
      stageLabel: "奧義破軍",
      question: {
        ...q,
        baseSkillTier: "arcane",
        subLabel: `🌟 每日 ${deck.length + 1}/15 · 奧義破軍`,
      },
    });
  }

  // Stages 12..14: 3-stage categorized Boss finale (1/3 armor break -> 2/3 suppress -> 3/3 finisher)
  const boss1Pool = baseBuilt.bossChars.length > 0 ? baseBuilt.bossChars : poolData.chars;
  const b1 = pickUnique(boss1Pool, (c) => c.c, used, rng) ?? poolData.chars[0];
  const b1Q = makeCharQuestion(seq++, b1, poolData.reps, {
    track: "daily",
    ddaTier: 3,
    isMobile,
    isShort: false,
    isBossUlt: true,
  });
  deck.push({
    index: deck.length,
    stageKind: "boss1",
    stageLabel: "魔王破甲 1/3",
    question: {
      ...b1Q,
      bossStep: 1,
      bossCategory: "common",
      raidRole: "boss-break",
      timeLimitMs: bossTimeLimitMs,
      subLabel: `👑 魔王 1/3 破甲 · 每日 13/15`,
    },
  });

  const boss2Pool =
    baseBuilt.dailyAdvancedChars.length > 0
      ? baseBuilt.dailyAdvancedChars
      : baseBuilt.bossShortChars.length > 0
        ? baseBuilt.bossShortChars
        : baseBuilt.bossChars;
  const b2 = pickUnique(boss2Pool, (c) => c.c, used, rng) ?? poolData.chars[0];
  const b2Q = makeCharQuestion(seq++, b2, poolData.reps, {
    track: "daily",
    ddaTier: 4,
    isMobile,
    isShort: false,
    isBossUlt: true,
    isDailyAdvanced: baseBuilt.dailyAdvancedChars.length > 0,
  });
  deck.push({
    index: deck.length,
    stageKind: "boss2",
    stageLabel: "魔王壓制 2/3",
    question: {
      ...b2Q,
      bossStep: 2,
      bossCategory: baseBuilt.dailyAdvancedChars.length > 0 ? "advanced" : "short",
      raidRole: "boss-break",
      timeLimitMs: bossTimeLimitMs,
      subLabel: `👑 魔王 2/3 壓制 · 每日 14/15`,
    },
  });

  const boss3Pool = baseBuilt.bossHardChars.length > 0 ? baseBuilt.bossHardChars : baseBuilt.bossChars;
  const b3 = pickUnique(boss3Pool, (c) => c.c, used, rng) ?? poolData.chars[0];
  const b3Q = makeCharQuestion(seq++, b3, poolData.reps, {
    track: "daily",
    ddaTier: 5,
    isMobile,
    isShort: false,
    isBossUlt: true,
  });
  deck.push({
    index: deck.length,
    stageKind: "boss3",
    stageLabel: "魔王必殺 3/3",
    question: {
      ...b3Q,
      bossStep: 3,
      bossCategory: "hard",
      raidRole: "boss-ult",
      timeLimitMs: bossTimeLimitMs,
      subLabel: `💥 魔王 3/3 必殺 · 每日 15/15`,
    },
  });

  return deck;
}

export function createArenaDailySession(
  date: string,
  deck: ArenaDailyDeckItem[],
): ArenaDailySession {
  return {
    date: isValidDateKey(date) ? date : "2027-01-01",
    deck,
    index: 0,
    total: deck.length,
    tiles: [],
    ok: 0,
    critCount: 0,
    combo: 0,
    maxCombo: 0,
    kills: 0,
    elapsedMs: 0,
    bossHp: 3,
    bossMaxHp: 3,
    bossCleared: false,
    finished: deck.length === 0,
  };
}

export function advanceArenaDailySession(
  session: ArenaDailySession,
  outcome: { ok: boolean; isCrit: boolean; ms: number; killsAdded: number },
): ArenaDailySession {
  if (session.finished || session.index >= session.total) return session;
  const curItem = session.deck[session.index];
  const tile: ArenaDailyTile = outcome.ok ? (outcome.isCrit ? "crit" : "ok") : "miss";
  const nextCombo = outcome.ok ? session.combo + 1 : 0;
  const nextMaxCombo = Math.max(session.maxCombo, nextCombo);
  const nextOk = session.ok + (outcome.ok ? 1 : 0);
  const nextCrit = session.critCount + (outcome.ok && outcome.isCrit ? 1 : 0);
  const nextKills = session.kills + Math.max(0, Math.floor(outcome.killsAdded));
  const safeMs = Number.isFinite(outcome.ms) && outcome.ms > 0 ? Math.min(120000, Math.round(outcome.ms)) : 0;
  const isBossStage =
    curItem?.stageKind === "boss1" ||
    curItem?.stageKind === "boss2" ||
    curItem?.stageKind === "boss3";
  let nextBossHp = session.bossHp;
  if (isBossStage && outcome.ok) {
    nextBossHp = Math.max(0, nextBossHp - 1);
  }
  const nextIndex = session.index + 1;
  const finished = nextIndex >= session.total;
  const nextBossCleared = nextBossHp === 0;
  return {
    ...session,
    index: nextIndex,
    tiles: [...session.tiles, tile],
    ok: nextOk,
    critCount: nextCrit,
    combo: nextCombo,
    maxCombo: nextMaxCombo,
    kills: nextKills,
    elapsedMs: session.elapsedMs + safeMs,
    bossHp: nextBossHp,
    bossCleared: nextBossCleared,
    finished,
  };
}

export function gradeArenaDaily(run: {
  ok: number;
  total: number;
  critCount: number;
  ms: number;
  bossCleared: boolean;
}): ArenaDailyGrade {
  if (run.ok >= run.total && run.total >= ARENA_DAILY_TOTAL && run.bossCleared && (run.critCount >= 8 || run.ms <= 35000)) {
    return "S+";
  }
  if (run.ok >= Math.max(1, run.total - 1) && run.bossCleared) return "S";
  if (run.ok >= Math.max(1, Math.floor(run.total * 0.8))) return "A";
  if (run.ok >= Math.max(1, Math.floor(run.total * 0.6))) return "B";
  return "C";
}

export function finalizeArenaDailyRun(
  session: ArenaDailySession,
  heroClass: FantasyHeroClass,
): ArenaDailyRun {
  const grade = gradeArenaDaily({
    ok: session.ok,
    total: session.total,
    critCount: session.critCount,
    ms: session.elapsedMs,
    bossCleared: session.bossCleared,
  });
  return {
    date: session.date,
    grade,
    ok: session.ok,
    total: session.total,
    critCount: session.critCount,
    maxCombo: session.maxCombo,
    kills: session.kills,
    ms: session.elapsedMs,
    bossCleared: session.bossCleared,
    heroClass,
    tiles: session.tiles.slice(0, ARENA_DAILY_TOTAL),
  };
}

export function formatArenaDailyShareCard(
  run: ArenaDailyRun,
  opts?: { titleBadge?: string; streak?: number },
): string {
  const rows: string[] = [];
  for (let i = 0; i < run.tiles.length; i += 5) {
    rows.push(
      run.tiles
        .slice(i, i + 5)
        .map((t) => (t === "crit" ? "⚡" : t === "ok" ? "🟩" : "🟥"))
        .join(""),
    );
  }
  const sec = (Math.max(0, run.ms) / 1000).toFixed(1);
  const titleLine = opts?.titleBadge ? `｜${opts.titleBadge}` : "";
  const streakLine = opts?.streak && opts.streak > 1 ? `｜連刷 ${opts.streak} 天` : "";
  const bossTag = run.bossCleared ? "👑 魔王已討伐" : "🛡️ 魔王待討伐";
  return [
    `⚔️ 蝦米無雙 3D 每日快刷 ${run.date}${titleLine}`,
    `評級：${run.grade}｜${run.ok}/${run.total}｜暴擊 ${run.critCount}｜${sec}s${streakLine}`,
    ...rows,
    `${bossTag}｜最高 ${run.maxCombo} 連斬｜擊破 ${run.kills}`,
  ].join("\n");
}

export function emptyArenaDailyStore(): ArenaDailyStore {
  return {
    runs: Object.create(null) as Record<string, ArenaDailyRun>,
    bestStreak: 0,
  };
}

export function sanitizeArenaDailyRun(raw: unknown, expectedDate?: string): ArenaDailyRun | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const date = typeof r.date === "string" && isValidDateKey(r.date) ? r.date : expectedDate;
  if (!date || !isValidDateKey(date)) return null;
  if (expectedDate && date !== expectedDate) return null;
  if (!Array.isArray(r.tiles) || r.tiles.length === 0 || r.tiles.length > ARENA_DAILY_TOTAL) return null;
  const tiles: ArenaDailyTile[] = [];
  for (const t of r.tiles) {
    if (typeof t === "string" && VALID_TILES.has(t as ArenaDailyTile)) {
      tiles.push(t as ArenaDailyTile);
    } else {
      return null;
    }
  }
  const total = tiles.length;
  const ok = Math.min(total, clampBoundedInt(r.ok, total, 0));
  const critCount = Math.min(ok, clampBoundedInt(r.critCount, total, 0));
  const maxCombo = Math.min(total, clampBoundedInt(r.maxCombo, total, 0));
  const kills = clampBoundedInt(r.kills, 100000, 0);
  const ms = clampBoundedInt(r.ms, 30 * 60 * 1000, 0);
  const bossCleared = Boolean(r.bossCleared);
  const heroClass: FantasyHeroClass =
    typeof r.heroClass === "string" && VALID_HEROES.has(r.heroClass as FantasyHeroClass)
      ? (r.heroClass as FantasyHeroClass)
      : "knight";
  const grade: ArenaDailyGrade =
    typeof r.grade === "string" && VALID_GRADES.has(r.grade as ArenaDailyGrade)
      ? (r.grade as ArenaDailyGrade)
      : gradeArenaDaily({ ok, total, critCount, ms, bossCleared });
  return { date, grade, ok, total, critCount, maxCombo, kills, ms, bossCleared, heroClass, tiles };
}

function isBetterArenaDailyRun(a: ArenaDailyRun, b: ArenaDailyRun): boolean {
  const ga = GRADE_SCORE[a.grade] ?? 0;
  const gb = GRADE_SCORE[b.grade] ?? 0;
  if (ga !== gb) return ga > gb;
  if (a.ok !== b.ok) return a.ok > b.ok;
  if (a.critCount !== b.critCount) return a.critCount > b.critCount;
  return a.ms < b.ms;
}

function pruneRuns(runs: Record<string, ArenaDailyRun>): Record<string, ArenaDailyRun> {
  const keys = Object.keys(runs).filter(isValidDateKey).sort().slice(-MAX_ARENA_DAILY_RUNS);
  const out = Object.create(null) as Record<string, ArenaDailyRun>;
  for (const k of keys) out[k] = runs[k];
  return out;
}

export function calcArenaDailyStreak(runs: Record<string, ArenaDailyRun>, endDate: string): number {
  if (!isValidDateKey(endDate)) return 0;
  let streak = 0;
  let cur = endDate;
  while (Object.prototype.hasOwnProperty.call(runs, cur) && runs[cur]) {
    streak++;
    cur = addDaysLocal(cur, -1);
  }
  return streak;
}

export function calcMaxArenaDailyStreak(runs: Record<string, ArenaDailyRun>): number {
  const dates = Object.keys(runs).filter(isValidDateKey).sort();
  let best = 0;
  let cur = 0;
  let prev: string | null = null;
  for (const d of dates) {
    if (prev && addDaysLocal(prev, 1) === d) cur++;
    else cur = 1;
    if (cur > best) best = cur;
    prev = d;
  }
  return best;
}

export function sanitizeArenaDailyStore(raw: unknown): ArenaDailyStore | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const runsRaw =
    r.runs && typeof r.runs === "object" && !Array.isArray(r.runs)
      ? (r.runs as Record<string, unknown>)
      : {};
  const temp = Object.create(null) as Record<string, ArenaDailyRun>;
  for (const [k, v] of Object.entries(runsRaw)) {
    if (k === "__proto__" || k === "constructor" || k === "prototype" || !isValidDateKey(k)) continue;
    const rec = sanitizeArenaDailyRun(v, k);
    if (rec) temp[k] = rec;
  }
  const runs = pruneRuns(temp);
  const bestStreak = Math.max(clampBoundedInt(r.bestStreak, 9999, 0), calcMaxArenaDailyStreak(runs));
  if (Object.keys(runs).length === 0 && bestStreak === 0) return undefined;
  return { runs, bestStreak };
}

export function mergeArenaDailyStores(
  a?: ArenaDailyStore,
  b?: ArenaDailyStore,
): ArenaDailyStore | undefined {
  const ca = sanitizeArenaDailyStore(a);
  const cb = sanitizeArenaDailyStore(b);
  if (!ca) return cb;
  if (!cb) return ca;
  const merged = Object.create(null) as Record<string, ArenaDailyRun>;
  for (const src of [ca.runs, cb.runs]) {
    for (const [date, rec] of Object.entries(src)) {
      const prev = merged[date];
      if (!prev || isBetterArenaDailyRun(rec, prev)) merged[date] = rec;
    }
  }
  const runs = pruneRuns(merged);
  const bestStreak = Math.max(ca.bestStreak, cb.bestStreak, calcMaxArenaDailyStreak(runs));
  if (Object.keys(runs).length === 0 && bestStreak === 0) return undefined;
  return { runs, bestStreak };
}

export function recordArenaDailyRun(
  store: ArenaDailyStore | undefined,
  run: ArenaDailyRun,
): { store: ArenaDailyStore; isNewClearToday: boolean; isBetterToday: boolean; streak: number } {
  const cleanStore = sanitizeArenaDailyStore(store) ?? emptyArenaDailyStore();
  const cleanRun = sanitizeArenaDailyRun(run);
  if (!cleanRun) {
    return {
      store: cleanStore,
      isNewClearToday: false,
      isBetterToday: false,
      streak: calcArenaDailyStreak(cleanStore.runs, run.date),
    };
  }
  const existing = Object.prototype.hasOwnProperty.call(cleanStore.runs, cleanRun.date)
    ? cleanStore.runs[cleanRun.date]
    : undefined;
  const isNewClearToday = !existing;
  const isBetterToday = !existing || isBetterArenaDailyRun(cleanRun, existing);
  const nextRunsRaw = Object.assign(Object.create(null) as Record<string, ArenaDailyRun>, cleanStore.runs);
  if (isBetterToday) {
    nextRunsRaw[cleanRun.date] = cleanRun;
  }
  const runs = pruneRuns(nextRunsRaw);
  const streak = calcArenaDailyStreak(runs, cleanRun.date);
  const bestStreak = Math.max(cleanStore.bestStreak, streak, calcMaxArenaDailyStreak(runs));
  return {
    store: { runs, bestStreak },
    isNewClearToday,
    isBetterToday,
    streak,
  };
}
