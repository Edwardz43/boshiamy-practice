// Pure logic for F7 每日一局「蝦米日報（Daily Challenge）」.
// Unit-testable without React or DOM.

import { filterShortPool, gradeShortAnswer, type ShortGradeResult } from "./shortLogic";
import type { DailyRunRecord, DailyTile } from "./historyLogic";

export const DAILY_TOTAL = 15;
export const DAILY_COMMON_COUNT = 6;
export const DAILY_SHORT_COUNT = 5;
export const DAILY_WEAK_COUNT = 3;
export const DAILY_BOSS_COUNT = 1;
export const DAILY_FAST_MS = 3000;

/** Curated Traditional Chinese multi-stroke boss characters verified against public/liu-table.json (>= 3-key direct codes). */
export const BOSS_CHARS: readonly string[] = [
  "鬱", "龜", "麤", "龘", "鑿", "鑲", "鷹", "釁", "囊", "罐", "鑰", "癱", "躊", "躇", "馨", "攝", "灘", "霸", "鱗", "鸞",
  "饒", "驅", "騷", "纖", "纜", "戀", "蠻", "疊", "巔", "攀", "攔", "攜", "攤", "攢", "曦", "朦", "朧", "欄", "灑", "瀰",
  "爛", "爍", "爐", "獻", "瓣", "疇", "癡", "癢", "癮", "瞭", "礦", "礫", "禱", "籠", "籤", "籌", "纂", "糯", "絮", "纏",
  "纓", "耀", "聳", "肅", "肆", "膨", "膩", "膳", "臂", "臆", "臟", "騰", "艱", "藤", "蘊", "蘇", "蘋", "蘑", "菇", "螞",
  "蟻", "蟹", "蠕", "蠢", "蠟", "蠶", "襲", "襯", "羈", "譽", "豔", "豫", "貌", "貓", "贈", "贖", "躍", "躑", "躅", "蹤",
  "蹲", "軀", "轟", "辯", "辨", "辣", "辱", "遼", "邏", "釐", "鑄", "鑼", "鑽", "閃", "閉", "闊", "闖", "闡", "闢", "隴",
  "隸", "雕", "雛", "零", "雷", "霧", "霰", "霹", "靂", "霾", "靖", "靡", "靴", "鞋", "鞭", "鞠", "韓", "韻", "頃", "頑",
  "頓", "頒", "頌", "頗", "頻", "顆", "顛", "顫", "顱", "飄", "飆", "饗", "駁", "駛", "駝", "駕", "駿", "騎", "騙", "驛",
  "髓", "髮", "鬍", "鬧", "魂", "魅", "魔", "魯", "鯉", "鯨", "鱷", "鳳", "鳴", "鴉", "鴨", "鴻", "鵝", "鵬", "鶴", "鸚",
  "鵡", "鹽", "鹿", "麟", "麥", "黛", "黯", "鼎", "鼠", "鼻", "齊", "齋", "齒", "齡", "龐", "龔",
];

export type DailyCharSource = {
  c: string;
  r: number;
  f?: number;
  k: string[];
  a?: string[];
};

export type DailyQuestionKind = "common" | "short" | "weak" | "boss";

export type DailyQuestion = {
  index: number;
  kind: DailyQuestionKind;
  c: string;
  k: string[];
  a?: string[];
  r?: number;
};

export type DailyGradeResult = {
  ok: boolean;
  usedSelect: boolean;
  shortResult?: ShortGradeResult;
};

/** FNV-1a 32-bit unsigned hash for deterministic date seeding. */
export function hashSeed(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Deterministic PRNG returning floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle<T>(items: readonly T[], rng: () => number): T[] {
  const arr = items.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function parseTableEntry(raw: string): { k: string[]; a: string[] } {
  const [left = "", right = ""] = raw.split("|");
  const k = left
    .split(" ")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const a = right
    .split(" ")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return { k, a };
}

export function generateDailyQuestions(opts: {
  date: string;
  chars: readonly DailyCharSource[];
  table?: Record<string, string> | null;
  missChars?: Record<string, number>;
  wordbook?: readonly string[];
}): DailyQuestion[] {
  const { date, chars, table, missChars, wordbook } = opts;
  const charMap = new Map<string, DailyCharSource>();
  for (const item of chars) {
    if (!charMap.has(item.c)) charMap.set(item.c, item);
  }

  const used = new Set<string>();
  const questions: Omit<DailyQuestion, "index">[] = [];

  const pushChar = (kind: DailyQuestionKind, item: DailyCharSource): void => {
    used.add(item.c);
    questions.push({
      kind,
      c: item.c,
      k: item.k.slice(),
      a: item.a && item.a.length > 0 ? item.a.slice() : undefined,
      r: item.r,
    });
  };

  // Independent sub-seeds so personal weaknesses never shift the shared daily questions.
  const rngBase = mulberry32(hashSeed("bsm-daily:base:" + date));
  const commonShuffled = seededShuffle(chars, rngBase);
  for (const item of commonShuffled) {
    if (questions.length >= DAILY_COMMON_COUNT) break;
    if (used.has(item.c)) continue;
    pushChar("common", item);
  }

  const shortPool = filterShortPool(
    chars.map((x) => ({ ...x, f: x.f ?? 0 })),
    "all",
  );
  const shortShuffled = seededShuffle(shortPool, rngBase);
  let shortAdded = 0;
  for (const item of shortShuffled) {
    if (shortAdded >= DAILY_SHORT_COUNT) break;
    if (used.has(item.c)) continue;
    pushChar("short", item);
    shortAdded++;
  }

  // Personal weakness pool (3 slots, auto-filled from rank 301-1000).
  const rngWeak = mulberry32(hashSeed("bsm-daily:weak:" + date));
  const wbSet = new Set(wordbook ?? []);
  const weakKeys = new Set<string>();
  if (missChars) {
    for (const [ch, n] of Object.entries(missChars)) {
      if (typeof n === "number" && n > 0 && !used.has(ch)) weakKeys.add(ch);
    }
  }
  for (const ch of wbSet) {
    if (!used.has(ch)) weakKeys.add(ch);
  }

  type WeakCandidate = {
    c: string;
    k: string[];
    a?: string[];
    r?: number;
    weight: number;
    tie: number;
  };
  const weakCandidates: WeakCandidate[] = [];
  for (const ch of weakKeys) {
    const missCount = missChars && typeof missChars[ch] === "number" && missChars[ch] > 0 ? missChars[ch] : 0;
    const weight = missCount * 2 + (wbSet.has(ch) ? 2 : 0);
    const fromChars = charMap.get(ch);
    if (fromChars) {
      weakCandidates.push({
        c: fromChars.c,
        k: fromChars.k.slice(),
        a: fromChars.a && fromChars.a.length > 0 ? fromChars.a.slice() : undefined,
        r: fromChars.r,
        weight,
        tie: rngWeak(),
      });
    } else if (table && table[ch]) {
      const parsed = parseTableEntry(table[ch]);
      if (parsed.k.length > 0) {
        weakCandidates.push({
          c: ch,
          k: parsed.k,
          a: parsed.a.length > 0 ? parsed.a : undefined,
          weight,
          tie: rngWeak(),
        });
      }
    }
  }
  weakCandidates.sort((a, b) => b.weight - a.weight || a.tie - b.tie);

  let weakAdded = 0;
  for (const cand of weakCandidates) {
    if (weakAdded >= DAILY_WEAK_COUNT) break;
    if (used.has(cand.c)) continue;
    used.add(cand.c);
    questions.push({
      kind: "weak",
      c: cand.c,
      k: cand.k,
      a: cand.a,
      r: cand.r,
    });
    weakAdded++;
  }

  if (weakAdded < DAILY_WEAK_COUNT) {
    const fallbackPool = seededShuffle(
      chars.filter((x) => x.r >= 301 && !used.has(x.c)),
      rngBase,
    );
    for (const item of fallbackPool) {
      if (weakAdded >= DAILY_WEAK_COUNT) break;
      if (used.has(item.c)) continue;
      pushChar("weak", item);
      weakAdded++;
    }
  }

  // Boss #15: curated Traditional Chinese multi-stroke character from liu-table.json (or hard CHARS fallback).
  const rngBoss = mulberry32(hashSeed("bsm-daily:boss:" + date));
  let bossAdded = false;
  if (table) {
    const validBoss = BOSS_CHARS.filter((ch) => {
      if (used.has(ch)) return false;
      const raw = table[ch];
      if (!raw) return false;
      const parsed = parseTableEntry(raw);
      return parsed.k.length > 0;
    });
    if (validBoss.length > 0) {
      const ch = validBoss[Math.floor(rngBoss() * validBoss.length)];
      const parsed = parseTableEntry(table[ch]);
      used.add(ch);
      questions.push({
        kind: "boss",
        c: ch,
        k: parsed.k,
        a: parsed.a.length > 0 ? parsed.a : undefined,
      });
      bossAdded = true;
    }
  }
  if (!bossAdded) {
    const hardFallback = chars.filter((x) => !used.has(x.c) && x.r >= 601 && x.k.some((c) => c.length >= 3));
    const pool = hardFallback.length > 0 ? hardFallback : chars.filter((x) => !used.has(x.c));
    if (pool.length > 0) {
      const pick = pool[Math.floor(rngBoss() * pool.length)];
      pushChar("boss", pick);
    }
  }

  return questions.slice(0, DAILY_TOTAL).map((q, index) => ({ ...q, index }));
}

export function gradeDailyAnswer(q: DailyQuestion, raw: string): DailyGradeResult {
  if (q.kind === "short") {
    const res = gradeShortAnswer({ c: q.c, r: q.r ?? 0, f: 0, k: q.k, a: q.a }, raw);
    return {
      ok: res.ok,
      usedSelect: res.kind === "select",
      shortResult: res,
    };
  }
  const code = raw.trim().toLowerCase();
  if (!code) return { ok: false, usedSelect: false };
  const inK = q.k.includes(code);
  const inA = (q.a ?? []).includes(code);
  return {
    ok: inK || inA,
    usedSelect: !inK && inA,
  };
}

export function classifyDailyTile(params: { correct: boolean; usedHint: boolean; ms: number }): DailyTile {
  if (!params.correct) return "miss";
  if (!params.usedHint && params.ms <= DAILY_FAST_MS) return "fast";
  return "ok";
}

export function tileToEmoji(tile: DailyTile, isBoss: boolean): string {
  if (isBoss && tile !== "miss") return "👑";
  if (tile === "fast") return "🟩";
  if (tile === "ok") return "🟨";
  return "🟥";
}

export function formatElapsedMmSs(ms: number): string {
  const totalSec = Math.max(0, Math.round((Number.isFinite(ms) ? ms : 0) / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function formatDailyShareText(run: DailyRunRecord, streak: number): string {
  const header =
    streak >= 2
      ? `🦐 蝦米日報 ${run.date}（連續 ${streak} 天）`
      : `🦐 蝦米日報 ${run.date}`;
  const emojis = run.tiles.map((t, i) => tileToEmoji(t, i === run.tiles.length - 1));
  const groups: string[] = [];
  for (let i = 0; i < emojis.length; i += 5) {
    groups.push(emojis.slice(i, i + 5).join(""));
  }
  const summary = `${run.ok}/${run.total} 正確｜${formatElapsedMmSs(run.ms)}｜最高 ${run.maxCombo} 連擊`;
  return `${header}\n${groups.join(" ")}\n${summary}`;
}

export function dailyKindLabel(kind: DailyQuestionKind): string {
  switch (kind) {
    case "common":
      return "常用字";
    case "short":
      return "⚡ 簡碼題";
    case "weak":
      return "🎯 弱點特訓";
    case "boss":
      return "👑 壓軸魔王";
  }
}
