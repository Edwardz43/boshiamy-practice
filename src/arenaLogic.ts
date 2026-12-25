// Pure game logic for 蝦米無雙 3D (Game-First Three.js Battle Arena).
// Zero React and zero Three.js dependencies so unit tests run directly in Node via esbuild.

import { filterShortPool, shortCodesOf, type ShortCharItem } from "./shortLogic";
import { formatCodeRoots } from "./simplifiedLogic";

export type ArenaSkin = "mecha" | "fantasy";
export type FantasyHeroClass = "knight" | "mage" | "barbarian" | "rogue";
export type ArenaTrack = "roots" | "chars" | "short" | "weak";
export type ArenaRuleMode = "arcade" | "zen";

export type ArenaRootSource = {
  key: string;
  glyph: string;
  cat: string;
  memo: string;
};

export type ArenaQuestion = {
  id: number;
  prompt: string;
  subLabel?: string;
  codes: string[];
  selectCodes?: string[];
  shortCodes?: string[];
  displayCode: string;
  isShort?: boolean;
  isBossUlt?: boolean;
  hintText: string;
  timeLimitMs: number;
  critWindowMs: number;
  sourceChar?: string;
  sourceRootKey?: string;
};

export type ArenaCombatEvent = {
  id: number;
  type: "hit" | "crit" | "ult" | "boss-spawn" | "boss-ko" | "miss" | "level-up";
  kills: number;
  combo: number;
  isShort?: boolean;
  label: string;
};

export type ArenaState = {
  phase: "playing" | "paused" | "gameover";
  skin: ArenaSkin;
  heroClass: FantasyHeroClass;
  track: ArenaTrack;
  ruleMode: ArenaRuleMode;
  hearts: number;
  maxHearts: number;
  level: number;
  totalKills: number;
  combo: number;
  maxCombo: number;
  ultCharge: number;
  ultTarget: number;
  bossActive: boolean;
  bossName: string;
  flags: number;
  maxFlags: number;
  answered: number;
  correct: number;
  critCount: number;
  ultCount: number;
  lastFeedback: string;
  lastVerdict: "ok" | "crit" | "ult" | "bad" | "timeout" | null;
};

export type ArenaResolution = {
  state: ArenaState;
  ok: boolean;
  isCrit: boolean;
  isUlt: boolean;
  usedShort: boolean;
  usedFullOnShort: boolean;
  killsGained: number;
  event: ArenaCombatEvent;
  levelUp: boolean;
  bossSpawned: boolean;
};

export const ARENA_SKIN_KEY = "boshiamy-arena-skin-v1";
export const ARENA_HERO_KEY = "boshiamy-arena-hero-v1";
export const ARENA_TRACK_KEY = "boshiamy-arena-track-v1";
export const ARENA_RULE_KEY = "boshiamy-arena-rule-v1";

export const ARENA_TUNING = {
  MAX_HEARTS: 3,
  ULT_TARGET: 10,
  CRIT_WINDOW_MS: 2000,
  BASE_TIME_DESKTOP_MS: 5000,
  BASE_TIME_MOBILE_MS: 6500,
  BOSS_TIME_DESKTOP_MS: 8500,
  BOSS_TIME_MOBILE_MS: 10000,
  MAX_FLAGS: 4,
  KILLS_PER_LEVEL: 120,
} as const;

export const ARENA_TRACKS: { id: ArenaTrack; label: string; desc: string }[] = [
  { id: "chars", label: "常用字", desc: "前 300 常用字" },
  { id: "short", label: "簡碼", desc: "一碼＋二碼快斬" },
  { id: "roots", label: "字根", desc: "26 鍵字根反應" },
  { id: "weak", label: "弱點", desc: "錯字＋生字本專攻" },
];

export const FANTASY_HEROES: {
  id: FantasyHeroClass;
  label: string;
  shortLabel: string;
  icon: string;
  title: string;
  ultLabel: string;
}[] = [
  { id: "knight", label: "⚔️ 聖騎士", shortLabel: "騎士", icon: "⚔️", title: "聖光劍氣斬", ultLabel: "天降聖光柱" },
  { id: "mage", label: "🪄 魔導師", shortLabel: "魔導", icon: "🪄", title: "奧術星彈", ultLabel: "雙星隕石雨" },
  { id: "barbarian", label: "🪓 狂戰士", shortLabel: "狂戰", icon: "🪓", title: "烈焰巨斧斬", ultLabel: "360° 熔岩旋風" },
  { id: "rogue", label: "🗡️ 暗影遊俠", shortLabel: "遊俠", icon: "🗡️", title: "疾風雙影斬", ultLabel: "翡翠刃舞" },
];

export const ARENA_FLAGS: Record<ArenaSkin, readonly string[]> = {
  mecha: ["電漿", "烈焰", "超導", "星輝"],
  fantasy: ["聖焰", "秘法", "霜盾", "晨曦"],
};

export const ARENA_BOSS_NAMES: Record<ArenaSkin, readonly string[]> = {
  mecha: ["赤眼泰坦 Mk.I", "軌道攔截艦", "深紅殲滅核", "星環支配者"],
  fantasy: ["骸骨大將軍", "冥炎骨王", "深淵死靈王", "黑曜魔將"],
};

export function isArenaSkin(v: string | null | undefined): v is ArenaSkin {
  return v === "mecha" || v === "fantasy";
}

export function isFantasyHeroClass(v: string | null | undefined): v is FantasyHeroClass {
  return v === "knight" || v === "mage" || v === "barbarian" || v === "rogue";
}

export function isArenaTrack(v: string | null | undefined): v is ArenaTrack {
  return v === "roots" || v === "chars" || v === "short" || v === "weak";
}

export function isArenaRuleMode(v: string | null | undefined): v is ArenaRuleMode {
  return v === "arcade" || v === "zen";
}

export function bossNameForCycle(skin: ArenaSkin, flags: number): string {
  const list = ARENA_BOSS_NAMES[skin];
  return list[Math.abs(flags) % list.length];
}

export function flagNameForIndex(skin: ArenaSkin, index: number): string {
  const list = ARENA_FLAGS[skin];
  return list[Math.abs(index) % list.length];
}

export function createArenaState(opts?: {
  skin?: ArenaSkin;
  heroClass?: FantasyHeroClass;
  track?: ArenaTrack;
  ruleMode?: ArenaRuleMode;
}): ArenaState {
  const skin = opts?.skin ?? "fantasy";
  const heroClass = opts?.heroClass ?? "knight";
  const track = opts?.track ?? "chars";
  const ruleMode = opts?.ruleMode ?? "arcade";
  return {
    phase: "playing",
    skin,
    heroClass,
    track,
    ruleMode,
    hearts: ARENA_TUNING.MAX_HEARTS,
    maxHearts: ARENA_TUNING.MAX_HEARTS,
    level: 1,
    totalKills: 0,
    combo: 0,
    maxCombo: 0,
    ultCharge: 0,
    ultTarget: ARENA_TUNING.ULT_TARGET,
    bossActive: false,
    bossName: bossNameForCycle(skin, 0),
    flags: 0,
    maxFlags: ARENA_TUNING.MAX_FLAGS,
    answered: 0,
    correct: 0,
    critCount: 0,
    ultCount: 0,
    lastFeedback: "",
    lastVerdict: null,
  };
}

function up(code: string): string {
  return code.toUpperCase();
}

function makeCharQuestion(
  id: number,
  item: ShortCharItem,
  reps: Record<string, string>,
  opts: { isMobile: boolean; isShort?: boolean; isBossUlt?: boolean },
): ArenaQuestion {
  const shorts = opts.isShort ? shortCodesOf(item) : [];
  const primary = (shorts[0] ?? item.k[0] ?? "").toLowerCase();
  const displayCode = up(primary);
  const timeLimitMs = opts.isBossUlt
    ? opts.isMobile
      ? ARENA_TUNING.BOSS_TIME_MOBILE_MS
      : ARENA_TUNING.BOSS_TIME_DESKTOP_MS
    : opts.isMobile
      ? ARENA_TUNING.BASE_TIME_MOBILE_MS
      : ARENA_TUNING.BASE_TIME_DESKTOP_MS;
  const first = primary[0] ?? "";
  const firstRep = first ? reps[first] ?? "" : "";
  const rootHint = primary ? formatCodeRoots(primary, reps) : "";
  const hintText = opts.isBossUlt
    ? `首碼 ${up(first)}${firstRep ? `（${firstRep}）` : ""} · 共 ${primary.length} 碼 · 免扣心必殺題！`
    : opts.isShort && primary.length === 1
      ? `一碼快斬（${firstRep || "單鍵"}）`
      : opts.isShort
        ? `二碼簡碼 · 首碼 ${up(first)}${firstRep ? `（${firstRep}）` : ""}`
        : primary.length > 1
          ? `共 ${primary.length} 碼 · 首碼 ${up(first)}${firstRep ? `（${firstRep}）` : ""}`
          : rootHint || `鍵位 ${displayCode}`;

  return {
    id,
    prompt: item.c,
    subLabel: opts.isBossUlt ? "必殺討伐題" : opts.isShort ? "簡碼快斬" : `常用第 ${item.r} 字`,
    codes: item.k.map((c) => c.toLowerCase()),
    selectCodes: (item.a ?? []).map((c) => c.toLowerCase()),
    shortCodes: shorts.map((c) => c.toLowerCase()),
    displayCode,
    isShort: opts.isShort && shorts.length > 0,
    isBossUlt: opts.isBossUlt,
    hintText,
    timeLimitMs,
    critWindowMs: ARENA_TUNING.CRIT_WINDOW_MS,
    sourceChar: item.c,
  };
}

function makeRootQuestion(
  id: number,
  root: ArenaRootSource,
  isMobile: boolean,
): ArenaQuestion {
  const key = root.key.toLowerCase();
  return {
    id,
    prompt: root.glyph,
    subLabel: `字根・${root.cat}`,
    codes: [key],
    displayCode: up(key),
    isShort: false,
    isBossUlt: false,
    hintText: `${root.memo}`,
    timeLimitMs: isMobile ? ARENA_TUNING.BASE_TIME_MOBILE_MS : ARENA_TUNING.BASE_TIME_DESKTOP_MS,
    critWindowMs: ARENA_TUNING.CRIT_WINDOW_MS,
    sourceRootKey: `${key}:${root.glyph}`,
  };
}

export type ArenaPoolData = {
  roots: readonly ArenaRootSource[];
  chars: readonly ShortCharItem[];
  reps: Record<string, string>;
  missChars?: Record<string, number>;
  wordbook?: readonly string[];
  track: ArenaTrack;
};

export function buildArenaPool(data: ArenaPoolData): {
  track: ArenaTrack;
  roots: readonly ArenaRootSource[];
  chars: readonly ShortCharItem[];
  bossChars: readonly ShortCharItem[];
} {
  const top300 = data.chars.filter((c) => c.r <= 300);
  const safeTop300 = top300.length > 0 ? top300 : data.chars;

  const weakSet = new Set<string>();
  if (data.missChars) {
    for (const [ch, cnt] of Object.entries(data.missChars)) {
      if (cnt > 0 && ch !== "__proto__" && ch !== "constructor" && ch !== "prototype") {
        weakSet.add(ch);
      }
    }
  }
  if (data.wordbook) {
    for (const ch of data.wordbook) {
      if (ch) weakSet.add(ch);
    }
  }
  const weakChars = data.chars.filter((c) => weakSet.has(c.c));

  const dramaticChars = data.chars.filter((c) => {
    const primary = c.k[0] ?? "";
    return primary.length >= 3 && primary.length <= 4;
  });
  const bossChars =
    weakChars.length > 0
      ? weakChars
      : dramaticChars.length > 0
        ? dramaticChars
        : safeTop300;

  if (data.track === "short") {
    const oneAndTwo = [
      ...filterShortPool([...data.chars], "one"),
      ...filterShortPool([...data.chars], "two300"),
    ];
    const dedup = new Map<string, ShortCharItem>();
    for (const item of oneAndTwo) dedup.set(item.c, item);
    const list = dedup.size > 0 ? [...dedup.values()] : safeTop300;
    return { track: "short", roots: data.roots, chars: list, bossChars };
  }

  if (data.track === "weak") {
    const list = weakChars.length > 0 ? weakChars : safeTop300;
    return { track: "weak", roots: data.roots, chars: list, bossChars };
  }

  if (data.track === "roots") {
    return { track: "roots", roots: data.roots, chars: safeTop300, bossChars };
  }

  return { track: "chars", roots: data.roots, chars: safeTop300, bossChars };
}

function pickFromList<T>(
  list: readonly T[],
  keyOf: (item: T) => string,
  recentKeys: readonly string[],
  rng: () => number,
): T {
  if (list.length <= 1) return list[0];
  const recentSet = new Set(recentKeys);
  const candidates = list.filter((item) => !recentSet.has(keyOf(item)));
  const pool = candidates.length > 0 ? candidates : list;
  const idx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * pool.length);
  return pool[idx];
}

export function drawNextArenaQuestion(opts: {
  id: number;
  data: ArenaPoolData;
  isMobile: boolean;
  isBossUlt: boolean;
  recentKeys?: readonly string[];
  rng?: () => number;
}): { question: ArenaQuestion; key: string } {
  const rng = opts.rng ?? Math.random;
  const recent = opts.recentKeys ?? [];
  const built = buildArenaPool(opts.data);

  if (opts.isBossUlt) {
    const item = pickFromList(built.bossChars, (c) => c.c, recent, rng);
    return {
      question: makeCharQuestion(opts.id, item, opts.data.reps, {
        isMobile: opts.isMobile,
        isShort: false,
        isBossUlt: true,
      }),
      key: `boss:${item.c}`,
    };
  }

  if (opts.data.track === "roots" && built.roots.length > 0) {
    const r = pickFromList(built.roots, (x) => `${x.key}:${x.glyph}`, recent, rng);
    return {
      question: makeRootQuestion(opts.id, r, opts.isMobile),
      key: `${r.key}:${r.glyph}`,
    };
  }

  const item = pickFromList(built.chars, (c) => c.c, recent, rng);
  const isShort = opts.data.track === "short" && shortCodesOf(item).length > 0;
  return {
    question: makeCharQuestion(opts.id, item, opts.data.reps, {
      isMobile: opts.isMobile,
      isShort,
      isBossUlt: false,
    }),
    key: item.c,
  };
}

let nextEventSeq = 1;

export function resolveArenaAnswer(
  prev: ArenaState,
  q: ArenaQuestion,
  rawInput: string,
  elapsedMs: number,
): ArenaResolution {
  const code = rawInput.trim().toLowerCase();
  const isCorrect =
    code.length > 0 && (q.codes.includes(code) || (q.selectCodes?.includes(code) ?? false));

  if (!isCorrect) {
    return applyArenaFailure(prev, q, "bad", code ? `未命中（正解 ${q.displayCode}）` : `請輸入字碼（正解 ${q.displayCode}）`);
  }

  const isCrit = elapsedMs <= q.critWindowMs;
  const usedShort = Boolean(q.isShort && q.shortCodes?.includes(code));
  const usedFullOnShort = Boolean(q.isShort && !usedShort);
  const nextAnswered = prev.answered + 1;
  const nextCorrect = prev.correct + 1;
  const nextCombo = prev.combo + 1;
  const nextMaxCombo = Math.max(prev.maxCombo, nextCombo);
  const nextCritCount = prev.critCount + (isCrit ? 1 : 0);

  if (q.isBossUlt) {
    const killsGained = isCrit ? 60 : 45;
    const nextKills = prev.totalKills + killsGained;
    const nextLevel = 1 + Math.floor(nextKills / ARENA_TUNING.KILLS_PER_LEVEL);
    const levelUp = nextLevel > prev.level;
    const nextFlags = prev.flags + 1;
    const flagName = flagNameForIndex(prev.skin, nextFlags - 1);
    const label = isCrit
      ? `必殺爆擊！撃破 ${killsGained} 體 · 討伐 ${prev.bossName} · 奪得「${flagName}」旗！`
      : `必殺發動！撃破 ${killsGained} 體 · 討伐 ${prev.bossName} · 奪得「${flagName}」旗！`;
    const nextState: ArenaState = {
      ...prev,
      totalKills: nextKills,
      level: nextLevel,
      combo: nextCombo,
      maxCombo: nextMaxCombo,
      ultCharge: 0,
      bossActive: false,
      bossName: bossNameForCycle(prev.skin, nextFlags),
      flags: nextFlags,
      answered: nextAnswered,
      correct: nextCorrect,
      critCount: nextCritCount,
      ultCount: prev.ultCount + 1,
      lastFeedback: label,
      lastVerdict: "ult",
    };
    return {
      state: nextState,
      ok: true,
      isCrit,
      isUlt: true,
      usedShort: false,
      usedFullOnShort: false,
      killsGained,
      event: {
        id: nextEventSeq++,
        type: "ult",
        kills: killsGained,
        combo: nextCombo,
        label,
      },
      levelUp,
      bossSpawned: false,
    };
  }

  const killsGained = isCrit
    ? usedShort
      ? 30
      : 24
    : usedShort
      ? 12
      : 8;
  const ultGain = usedShort ? 2 : 1;
  const nextCharge = Math.min(prev.ultTarget, prev.ultCharge + ultGain);
  const bossSpawned = !prev.bossActive && nextCharge >= prev.ultTarget;
  const nextKills = prev.totalKills + killsGained;
  const nextLevel = 1 + Math.floor(nextKills / ARENA_TUNING.KILLS_PER_LEVEL);
  const levelUp = nextLevel > prev.level;

  const feedbackParts: string[] = [];
  if (isCrit) {
    feedbackParts.push(`爆擊！擊破 ${killsGained} 體`);
  } else {
    feedbackParts.push(`命中！擊破 ${killsGained} 體`);
  }
  if (usedShort) feedbackParts.push("簡碼雙倍集氣");
  else if (usedFullOnShort && q.shortCodes?.[0]) feedbackParts.push(`提示：簡碼 ${up(q.shortCodes[0])} 更猛`);
  if (bossSpawned) feedbackParts.push(`👑 ${prev.bossName} 現身！`);
  else if (levelUp) feedbackParts.push(`升級 Lv.${nextLevel}！`);

  const label = feedbackParts.join(" · ");
  const nextState: ArenaState = {
    ...prev,
    totalKills: nextKills,
    level: nextLevel,
    combo: nextCombo,
    maxCombo: nextMaxCombo,
    ultCharge: nextCharge,
    bossActive: prev.bossActive || bossSpawned,
    answered: nextAnswered,
    correct: nextCorrect,
    critCount: nextCritCount,
    lastFeedback: label,
    lastVerdict: isCrit ? "crit" : "ok",
  };

  return {
    state: nextState,
    ok: true,
    isCrit,
    isUlt: false,
    usedShort,
    usedFullOnShort,
    killsGained,
    event: {
      id: nextEventSeq++,
      type: isCrit ? "crit" : "hit",
      kills: killsGained,
      combo: nextCombo,
      isShort: usedShort,
      label,
    },
    levelUp,
    bossSpawned,
  };
}

function applyArenaFailure(
  prev: ArenaState,
  q: ArenaQuestion,
  verdict: "bad" | "timeout",
  reason: string,
): ArenaResolution {
  const nextAnswered = prev.answered + 1;
  if (q.isBossUlt) {
    const keepCharge = Math.floor(prev.ultTarget / 2);
    const label = `${reason}（必殺題免扣心，保留 ${keepCharge}/${prev.ultTarget} 能量）`;
    return {
      state: {
        ...prev,
        combo: 0,
        ultCharge: keepCharge,
        bossActive: false,
        answered: nextAnswered,
        lastFeedback: label,
        lastVerdict: verdict,
      },
      ok: false,
      isCrit: false,
      isUlt: false,
      usedShort: false,
      usedFullOnShort: false,
      killsGained: 0,
      event: {
        id: nextEventSeq++,
        type: "miss",
        kills: 0,
        combo: 0,
        label,
      },
      levelUp: false,
      bossSpawned: false,
    };
  }

  const loseHeart = prev.ruleMode === "arcade";
  const nextHearts = loseHeart ? Math.max(0, prev.hearts - 1) : prev.hearts;
  const isOver = loseHeart && nextHearts === 0;
  const label = loseHeart
    ? isOver
      ? `${reason} · 防線失守！`
      : `${reason} · 護盾受損`
    : `${reason}（護心模式不扣心）`;

  return {
    state: {
      ...prev,
      phase: isOver ? "gameover" : prev.phase,
      hearts: nextHearts,
      combo: 0,
      answered: nextAnswered,
      lastFeedback: label,
      lastVerdict: verdict,
    },
    ok: false,
    isCrit: false,
    isUlt: false,
    usedShort: false,
    usedFullOnShort: false,
    killsGained: 0,
    event: {
      id: nextEventSeq++,
      type: "miss",
      kills: 0,
      combo: 0,
      label,
    },
    levelUp: false,
    bossSpawned: false,
  };
}

export function resolveArenaTimeout(prev: ArenaState, q: ArenaQuestion): ArenaResolution {
  return applyArenaFailure(prev, q, "timeout", `時間到（正解 ${q.displayCode}）`);
}

export function resolveArenaSkip(prev: ArenaState, q: ArenaQuestion): ArenaResolution {
  if (q.isBossUlt) {
    const keepCharge = Math.floor(prev.ultTarget / 2);
    const label = `已略過必殺題（正解 ${q.displayCode} · 免扣心）`;
    return {
      state: {
        ...prev,
        combo: 0,
        ultCharge: keepCharge,
        bossActive: false,
        lastFeedback: label,
        lastVerdict: "bad",
      },
      ok: false,
      isCrit: false,
      isUlt: false,
      usedShort: false,
      usedFullOnShort: false,
      killsGained: 0,
      event: {
        id: nextEventSeq++,
        type: "miss",
        kills: 0,
        combo: 0,
        label,
      },
      levelUp: false,
      bossSpawned: false,
    };
  }
  const label = `略過（正解 ${q.displayCode}）`;
  return {
    state: {
      ...prev,
      combo: 0,
      lastFeedback: label,
      lastVerdict: "bad",
    },
    ok: false,
    isCrit: false,
    isUlt: false,
    usedShort: false,
    usedFullOnShort: false,
    killsGained: 0,
    event: {
      id: nextEventSeq++,
      type: "miss",
      kills: 0,
      combo: 0,
      label,
    },
    levelUp: false,
    bossSpawned: false,
  };
}

export function loadArenaPrefs(getItem: (k: string) => string | null): {
  skin: ArenaSkin;
  heroClass: FantasyHeroClass;
  track: ArenaTrack;
  ruleMode: ArenaRuleMode;
} {
  const s = getItem(ARENA_SKIN_KEY);
  const h = getItem(ARENA_HERO_KEY);
  const t = getItem(ARENA_TRACK_KEY);
  const r = getItem(ARENA_RULE_KEY);
  return {
    skin: isArenaSkin(s) ? s : "fantasy",
    heroClass: isFantasyHeroClass(h) ? h : "knight",
    track: isArenaTrack(t) ? t : "chars",
    ruleMode: isArenaRuleMode(r) ? r : "arcade",
  };
}

export function saveArenaPref(
  setItem: (k: string, v: string) => void,
  key: typeof ARENA_SKIN_KEY | typeof ARENA_HERO_KEY | typeof ARENA_TRACK_KEY | typeof ARENA_RULE_KEY,
  value: string,
): void {
  setItem(key, value);
}
