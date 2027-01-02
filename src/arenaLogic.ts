// Pure game logic for 蝦米無雙 3D (Game-First Three.js Battle Arena).
// Zero React and zero Three.js dependencies so unit tests run directly in Node via esbuild.

import type { Table } from "./articleText";
import { BOSS_CHARS } from "./dailyChallengeLogic";
import type { HistoryStore } from "./historyLogic";
import { OFFLINE_ARTICLES } from "./offlineArticles";
import { PHRASE_BANK, buildArenaPhrasePool, buildPhrasePool, isArenaPhraseFocus, phraseCategoryLabel, scorePhraseWeakness, type ArenaPhraseFocus, type ResolvedPhrase } from "./phraseLogic";
export type { ArenaPhraseFocus } from "./phraseLogic";
import { filterShortByTierAndGroup, filterShortPool, isShortCodeChar, shortCodesOf, shortMemoryRuleHint, type ShortCharItem, type ShortMemoryGroup } from "./shortLogic";
import { confusableTipForRoot, filterRootsByCategory } from "./rootFilterLogic";
import { formatCodeRoots } from "./simplifiedLogic";

export type ArenaSkin = "fantasy";
export type FantasyHeroClass = "knight" | "mage" | "barbarian" | "rogue";
export type ArenaTrack = "roots" | "chars" | "short" | "phrases" | "weak" | "raid" | "daily";
export type ArenaRootFocus = "all" | "硬背" | "簡速" | "易混";
export type ArenaShortFocus = ShortMemoryGroup;
export type ArenaRuleMode = "arcade" | "zen";
export type ArenaSkillTier = "basic" | "heavy" | "purify" | "iaido" | "arcane" | "ult";
export type ArenaAttackKind =
  | "basic"
  | "heavy"
  | "purify"
  | "iaido"
  | "phrase-step"
  | "arcane"
  | "boss-break"
  | "ult"
  | "hit"
  | "crit";
export type ArenaDdaTier = 1 | 2 | 3 | 4 | 5;
export type ArenaDiffMode = "auto" | "t1" | "t2" | "t3" | "t4" | "t5";

export type ArenaZoneSpec = {
  index: number;
  id: string;
  flag: string;
  name: string;
  icon: string;
};

export type ArenaRelicId =
  | "crit_window"
  | "kill_power"
  | "ult_charge"
  | "aegis_shield"
  | "boss_breaker"
  | "iaido_mastery"
  | "arcane_echo"
  | "life_chalice";

export type ArenaRelicSpec = {
  id: ArenaRelicId;
  icon: string;
  name: string;
  shortEffect: string;
  desc: string;
  maxStacks: number;
};

export type ArenaDdaState = {
  mode: ArenaDiffMode;
  tier: ArenaDdaTier;
  skillScore: number;
  fastStreak: number;
  missStreak: number;
  slowChars: Record<string, number>;
};

export type ArenaDdaTierSpec = {
  tier: ArenaDdaTier;
  name: string;
  icon: string;
  badge: string;
  timeDesktopMs: number;
  critDesktopMs: number;
  timeMobileMs: number;
  critMobileMs: number;
  phraseTimeDesktopMs: number;
  phraseTimeMobileMs: number;
  killMult: number;
  enemySpeedMult: number;
  maxCharRank: number;
  dailyAdvancedRate: number;
  bossHardRate: number;
};

export type ArenaRootSource = {
  key: string;
  glyph: string;
  cat: string;
  memo: string;
};

export type ArenaPhraseChar = {
  ch: string;
  codes: string[];
  selectCodes?: string[];
  shortCodes?: string[];
  displayCode: string;
  hintText: string;
};

export type ArenaBossCategory =
  | "weak"
  | "common"
  | "short"
  | "advanced"
  | "phrase"
  | "idiom"
  | "hard";

export type ArenaQuestion = {
  id: number;
  track: ArenaTrack;
  baseSkillTier: ArenaSkillTier;
  ddaTier: ArenaDdaTier;
  isDailyAdvanced?: boolean;
  isElite?: boolean;
  bossStep?: 1 | 2 | 3;
  bossCategory?: ArenaBossCategory;
  raidRole?: "mob" | "elite" | "weak" | "boss-break" | "boss-phrase" | "boss-ult";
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
  phraseText?: string;
  phraseChars?: ArenaPhraseChar[];
  phraseIndex?: number;
  phraseCatLabel?: string;
};

export type ArenaCombatEvent = {
  id: number;
  type: "hit" | "crit" | "ult" | "boss-spawn" | "boss-ko" | "miss" | "level-up";
  kills: number;
  combo: number;
  isShort?: boolean;
  skillTier?: ArenaSkillTier;
  attackKind?: ArenaAttackKind;
  skillName?: string;
  chargeRatio?: number;
  label: string;
};

export type ArenaPhase = "ready" | "playing" | "paused" | "gameover";

export type ArenaState = {
  phase: ArenaPhase;
  skin: ArenaSkin;
  heroClass: FantasyHeroClass;
  track: ArenaTrack;
  rootFocus?: ArenaRootFocus;
  shortFocus?: ArenaShortFocus;
  phraseFocus?: ArenaPhraseFocus;
  ruleMode: ArenaRuleMode;
  dda: ArenaDdaState;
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
  bossHp: number;
  bossMaxHp: number;
  flags: number;
  maxFlags: number;
  zoneIndex: number;
  feverActive: boolean;
  shieldCharges: number;
  classCounter: number;
  raidStep: number;
  relics: Partial<Record<ArenaRelicId, number>>;
  relicOrder: ArenaRelicId[];
  pendingRelicChoices: ArenaRelicId[];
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
  shortUpgraded: boolean;
  skillTier: ArenaSkillTier;
  attackKind: ArenaAttackKind;
  skillName: string;
  killsGained: number;
  phraseCompleted?: boolean;
  phraseStep?: { index: number; total: number; ch: string };
  nextQuestion?: ArenaQuestion;
  ddaChanged?: { from: ArenaDdaTier; to: ArenaDdaTier };
  bossHit?: { remainingHp: number; maxHp: number; damage: number };
  feverTriggered?: boolean;
  shieldBlocked?: boolean;
  passiveTriggered?: string;
  extraBurst?: boolean;
  zoneChanged?: ArenaZoneSpec;
  relicDraft?: ArenaRelicId[];
  event: ArenaCombatEvent;
  levelUp: boolean;
  bossSpawned: boolean;
};

export const ARENA_SKIN_KEY = "boshiamy-arena-skin-v1";
export const ARENA_HERO_KEY = "boshiamy-arena-hero-v1";
export const ARENA_TRACK_KEY = "boshiamy-arena-track-v1";
export const ARENA_ROOT_FOCUS_KEY = "boshiamy-arena-root-focus-v1";
export const ARENA_SHORT_FOCUS_KEY = "boshiamy-arena-short-focus-v1";
export const ARENA_PHRASE_FOCUS_KEY = "boshiamy-arena-phrase-focus-v1";
export const ARENA_RULE_KEY = "boshiamy-arena-rule-v1";
export const ARENA_DDA_KEY = "boshiamy-arena-dda-v1";
export const ARENA_BGM_KEY = "boshiamy-arena-bgm-v1";
export const ARENA_BOSS_RECENT_KEY = "boshiamy-arena-boss-recent-v1";
export const ARENA_BOSS_RECENT_LIMIT = 30;
export type ArenaAutoFireVerdict = "none" | "immediate" | "delayed";
export const ARENA_AUTOFIRE_KEY = "boshiamy-arena-autofire-v1";
export const ARENA_AUTOFIRE_DELAY_MS = 240;

export const ARENA_ROOT_FOCUSES: readonly { id: ArenaRootFocus; label: string }[] = [
  { id: "all", label: "全部字根" },
  { id: "簡速", label: "簡速字根" },
  { id: "易混", label: "易混淆" },
  { id: "硬背", label: "硬背" },
];

export const ARENA_PHRASE_FOCUSES: readonly { id: ArenaPhraseFocus; label: string }[] = [
  { id: "all", label: "全部詞彙" },
  { id: "weak", label: "弱點優先" },
  { id: "daily", label: "日常詞" },
  { id: "idiom", label: "成語" },
  { id: "tech", label: "科技職場" },
  { id: "custom", label: "自訂詞庫" },
];

export const ARENA_SHORT_FOCUSES: readonly { id: ArenaShortFocus; label: string }[] = [
  { id: "all", label: "全部簡碼" },
  { id: "firstLast", label: "首尾規律" },
  { id: "prefix", label: "兩根免補" },
  { id: "memorize", label: "需背簡碼" },
  { id: "rootKnown", label: "字根既會" },
];

export const ARENA_DIFF_CYCLE: readonly ArenaDiffMode[] = ["auto", "t1", "t3", "t5"];

export const ARENA_DDA_TIERS: Record<ArenaDdaTier, ArenaDdaTierSpec> = {
  1: {
    tier: 1,
    name: "暖身",
    icon: "🌱",
    badge: "🌱 暖身",
    timeDesktopMs: 6500,
    critDesktopMs: 2500,
    timeMobileMs: 8000,
    critMobileMs: 2900,
    phraseTimeDesktopMs: 7000,
    phraseTimeMobileMs: 8500,
    killMult: 1.0,
    enemySpeedMult: 0.85,
    maxCharRank: 150,
    dailyAdvancedRate: 0,
    bossHardRate: 0,
  },
  2: {
    tier: 2,
    name: "見習",
    icon: "⚔️",
    badge: "⚔️ 見習",
    timeDesktopMs: 5500,
    critDesktopMs: 2100,
    timeMobileMs: 6800,
    critMobileMs: 2500,
    phraseTimeDesktopMs: 6000,
    phraseTimeMobileMs: 7400,
    killMult: 1.0,
    enemySpeedMult: 1.0,
    maxCharRank: 300,
    dailyAdvancedRate: 0,
    bossHardRate: 0,
  },
  3: {
    tier: 3,
    name: "精銳",
    icon: "🔥",
    badge: "🔥 精銳",
    timeDesktopMs: 4500,
    critDesktopMs: 1800,
    timeMobileMs: 5800,
    critMobileMs: 2200,
    phraseTimeDesktopMs: 5200,
    phraseTimeMobileMs: 6500,
    killMult: 1.15,
    enemySpeedMult: 1.15,
    maxCharRank: 600,
    dailyAdvancedRate: 0,
    bossHardRate: 0,
  },
  4: {
    tier: 4,
    name: "無雙",
    icon: "⚡",
    badge: "⚡ 無雙",
    timeDesktopMs: 3500,
    critDesktopMs: 1400,
    timeMobileMs: 4700,
    critMobileMs: 1800,
    phraseTimeDesktopMs: 4400,
    phraseTimeMobileMs: 5600,
    killMult: 1.35,
    enemySpeedMult: 1.32,
    maxCharRank: 1000,
    dailyAdvancedRate: 0.15,
    bossHardRate: 0.35,
  },
  5: {
    tier: 5,
    name: "修羅",
    icon: "👹",
    badge: "👹 修羅",
    timeDesktopMs: 2800,
    critDesktopMs: 1200,
    timeMobileMs: 3900,
    critMobileMs: 1550,
    phraseTimeDesktopMs: 3800,
    phraseTimeMobileMs: 4900,
    killMult: 1.6,
    enemySpeedMult: 1.52,
    maxCharRank: 1000,
    dailyAdvancedRate: 0.25,
    bossHardRate: 1.0,
  },
};

const DDA_TIER_MIDPOINTS: Record<ArenaDdaTier, number> = {
  1: 15,
  2: 35,
  3: 55,
  4: 74,
  5: 92,
};

const DDA_UP_THRESHOLDS: Record<Exclude<ArenaDdaTier, 5>, number> = {
  1: 28,
  2: 48,
  3: 68,
  4: 86,
};

const DDA_DOWN_THRESHOLDS: Record<Exclude<ArenaDdaTier, 1>, number> = {
  2: 20,
  3: 40,
  4: 60,
  5: 78,
};

const SLOW_CHARS_LIMIT = 60;
const ARCHAIC_BOSS_EXCLUDE = new Set(["麤", "龘"]);
const TRICKY_KEYS = new Set(["i", "k", "p", "q", "u", "v", "x", "y", "z"]);
const BOSS_CHAR_SET = new Set(BOSS_CHARS);

const DAILY_SOURCE_CHARS: readonly string[] = (() => {
  const out = new Set<string>();
  for (const a of OFFLINE_ARTICLES) {
    for (const ch of Array.from(a.text)) {
      if (/[\u4e00-\u9fff]/.test(ch)) out.add(ch);
    }
  }
  for (const p of PHRASE_BANK) {
    for (const ch of Array.from(p.text)) {
      if (/[\u4e00-\u9fff]/.test(ch)) out.add(ch);
    }
  }
  return [...out];
})();

export const ARENA_TUNING = {
  MAX_HEARTS: 3,
  MAX_HEARTS_CAP: 5,
  MAX_SHIELDS: 2,
  ULT_TARGET: 10,
  CRIT_WINDOW_MS: 2000,
  BASE_TIME_DESKTOP_MS: 5500,
  BASE_TIME_MOBILE_MS: 6800,
  PHRASE_TIME_DESKTOP_MS: 6000,
  PHRASE_TIME_MOBILE_MS: 7400,
  BOSS_TIME_DESKTOP_MS: 8500,
  BOSS_TIME_MOBILE_MS: 10000,
  BOSS_MAX_HP: 3,
  BOSS_BREAK_BASE_KILLS: 22,
  BOSS_BREAK_CRIT_KILLS: 36,
  MAX_FLAGS: 4,
  KILLS_PER_LEVEL: 120,
  PHRASE_STEP_KILLS: 5,
  PHRASE_STEP_CRIT_KILLS: 10,
  PHRASE_SHORT_BONUS_KILLS: 2,
  PHRASE_LONG_KILLS: 42,
  PHRASE_LONG_CRIT_KILLS: 72,
  PHRASE_LONG_ULT_GAIN: 3,
  FEVER_COMBO: 15,
  FEVER_COMBO_CHALICE: 10,
  FEVER_KILL_MULT: 1.35,
  KNIGHT_SHIELD_COMBO: 8,
  RELIC_SHIELD_COMBO: 12,
  ROGUE_CRIT_WINDOW_MULT: 1.35,
  ELITE_BONUS_KILLS: 12,
  RELIC_DRAFT_MS: 8000,
} as const;

export const ARENA_SKILL_TIERS: Record<
  ArenaSkillTier,
  {
    name: string;
    icon: string;
    multLabel: string;
    baseKills: number;
    critKills: number;
    ultGain: number;
  }
> = {
  basic: { name: "疾風普攻", icon: "⚔️", multLabel: "1.0×", baseKills: 6, critKills: 14, ultGain: 1 },
  heavy: { name: "重擊劍氣", icon: "🔥", multLabel: "1.5×", baseKills: 10, critKills: 24, ultGain: 1 },
  purify: { name: "破邪淨化", icon: "✨", multLabel: "1.8×", baseKills: 14, critKills: 30, ultGain: 2 },
  iaido: { name: "居合瞬斬", icon: "⚡", multLabel: "2.0×", baseKills: 18, critKills: 36, ultGain: 2 },
  arcane: { name: "奧義連攜", icon: "🌟", multLabel: "3.0×", baseKills: 28, critKills: 48, ultGain: 2 },
  ult: { name: "必殺討伐", icon: "💥", multLabel: "MAX", baseKills: 50, critKills: 75, ultGain: 0 },
};

export const ARENA_TRACKS: {
  id: ArenaTrack;
  label: string;
  powerLabel: string;
  skillTier: ArenaSkillTier;
  desc: string;
}[] = [
  { id: "roots", label: "字根", powerLabel: "1×", skillTier: "basic", desc: "疾風普攻 1.0× · 26 鍵單鍵極速連擊" },
  { id: "chars", label: "常用字", powerLabel: "1.5×", skillTier: "heavy", desc: "重擊劍氣 1.5× · 打出簡碼自動升級居合瞬斬" },
  { id: "short", label: "簡碼", powerLabel: "2×", skillTier: "iaido", desc: "居合瞬斬 2.0× · 雙倍集氣＋高階閃斬特效" },
  { id: "phrases", label: "詞彙", powerLabel: "3×", skillTier: "arcane", desc: "奧義連攜 3.0× · 逐字蓄力完詞引爆全場大招" },
  { id: "weak", label: "弱點", powerLabel: "1.8×", skillTier: "purify", desc: "破邪淨化 1.8× · 錯字＋生字本專攻＋雙倍集氣" },
  { id: "raid", label: "副本", powerLabel: "混戰", skillTier: "heavy", desc: "副本混戰 · 常用字清怪 → 菁英簡碼居合 → 魔王詞彙連攜" },
  { id: "daily", label: "每日", powerLabel: "15關", skillTier: "ult", desc: "每日快刷副本 · 固定種子 15 關（暖身→居合→弱點→詞彙→3段魔王）" },
];

export const FANTASY_HEROES: {
  id: FantasyHeroClass;
  label: string;
  shortLabel: string;
  icon: string;
  title: string;
  ultLabel: string;
  passiveName: string;
  passiveShort: string;
  passiveDesc: string;
}[] = [
  {
    id: "knight",
    label: "⚔️ 聖騎士",
    shortLabel: "騎士",
    icon: "⚔️",
    title: "聖光劍氣斬",
    ultLabel: "天降聖光柱",
    passiveName: "聖光護盾",
    passiveShort: "8連斬凝盾擋錯",
    passiveDesc: "每 8 連斬凝結 1 層護盾（抵擋失誤扣心並保留半數連斬；護心滿盾擊破 +15%）。",
  },
  {
    id: "mage",
    label: "🪄 魔導師",
    shortLabel: "魔導",
    icon: "🪄",
    title: "奧術星彈",
    ultLabel: "雙星隕石雨",
    passiveName: "奧術迴響",
    passiveShort: "2次爆擊雙連爆",
    passiveDesc: "爆擊／居合／奧義累積迴響，每 2 次觸發雙連爆（+35% 擊破與額外 +1 氣；完詞必觸發）。",
  },
  {
    id: "barbarian",
    label: "🪓 狂戰士",
    shortLabel: "狂戰",
    icon: "🪓",
    title: "烈焰巨斧斬",
    ultLabel: "360° 熔岩旋風",
    passiveName: "血怒狂擊",
    passiveShort: "連斬最高+40%傷",
    passiveDesc: "每 5 連斬 +8% 擊破（最高 +40%）；剩 1 心或護心 15 連斬再 +25% 狂怒增傷。",
  },
  {
    id: "rogue",
    label: "🗡️ 暗影遊俠",
    shortLabel: "遊俠",
    icon: "🗡️",
    title: "疾風雙影斬",
    ultLabel: "翡翠刃舞",
    passiveName: "疾風破綻",
    passiveShort: "爆擊窗+35%＋影襲",
    passiveDesc: "爆擊窗延長 +35%，每 3 次爆擊觸發影襲追擊（+25% 擊破與額外 +1 氣）。",
  },
];

export const ARENA_ZONES: Record<ArenaSkin, readonly ArenaZoneSpec[]> = {
  fantasy: [
    { index: 0, id: "embers", flag: "聖焰", name: "聖焰中庭", icon: "🔥" },
    { index: 1, id: "arcane", flag: "秘法", name: "秘法星殿", icon: "🔮" },
    { index: 2, id: "frost", flag: "霜盾", name: "霜盾玄廊", icon: "❄️" },
    { index: 3, id: "dawn", flag: "晨曦", name: "晨曦聖域", icon: "🌅" },
  ],
};

export const ARENA_FLAGS: Record<ArenaSkin, readonly string[]> = {
  fantasy: ["聖焰", "秘法", "霜盾", "晨曦"],
};

export const ARENA_BOSS_NAMES: Record<ArenaSkin, readonly string[]> = {
  fantasy: ["骸骨大將軍", "冥炎骨王", "深淵死靈王", "黑曜魔將"],
};

export const ARENA_RELICS: readonly ArenaRelicSpec[] = [
  {
    id: "crit_window",
    icon: "🪶",
    name: "疾風羽毛",
    shortEffect: "爆擊窗 +0.4s",
    desc: "每層爆擊判定窗延長 0.4 秒，更穩定打出高爆發爆擊。",
    maxStacks: 3,
  },
  {
    id: "kill_power",
    icon: "🔥",
    name: "戰神印記",
    shortEffect: "全擊破 +25%",
    desc: "每層讓所有招式擊破數提升 25%。",
    maxStacks: 3,
  },
  {
    id: "ult_charge",
    icon: "💎",
    name: "聚能水晶",
    shortEffect: "加速集氣",
    desc: "1 層每 2 次爆擊 +1 氣；2 層每次爆擊 +1 氣；3 層每次命中 +1 氣。",
    maxStacks: 3,
  },
  {
    id: "aegis_shield",
    icon: "🛡️",
    name: "聖光盾紋",
    shortEffect: "立刻 +1 護盾",
    desc: "立刻補充 1 層聖光護盾（上限 2 層），之後每 12 連斬自動補盾。",
    maxStacks: 3,
  },
  {
    id: "boss_breaker",
    icon: "⚒️",
    name: "破城重錘",
    shortEffect: "爆擊雙倍破盾",
    desc: "魔王戰爆擊造成 2 點破盾傷害；2 層以上連普通破盾也 +20% 擊破。",
    maxStacks: 3,
  },
  {
    id: "iaido_mastery",
    icon: "⚡",
    name: "拔刀古卷",
    shortEffect: "居合 +40%／+1氣",
    desc: "簡碼居合瞬斬擊破每層 +40%，並額外獲得 +1 必殺氣。",
    maxStacks: 3,
  },
  {
    id: "arcane_echo",
    icon: "🌟",
    name: "奧義星盤",
    shortEffect: "奧義／必殺 +40%",
    desc: "詞彙奧義與必殺討伐擊破每層提升 40%。",
    maxStacks: 3,
  },
  {
    id: "life_chalice",
    icon: "💖",
    name: "生命聖杯",
    shortEffect: "回心／升上限",
    desc: "立刻回復 1 心（滿心則上限 +1，最多 5 心）；護心模式覺醒門檻降至 10 連斬。",
    maxStacks: 3,
  },
];

export function zoneForIndex(_skin: ArenaSkin = "fantasy", index = 0): ArenaZoneSpec {
  const list = ARENA_ZONES.fantasy;
  const normalized = ((Math.floor(index) % list.length) + list.length) % list.length;
  return list[normalized];
}

export function getRelicSpec(id: ArenaRelicId): ArenaRelicSpec {
  return ARENA_RELICS.find((r) => r.id === id) ?? ARENA_RELICS[0];
}

export function isArenaSkin(v: string | null | undefined): v is ArenaSkin {
  return v === "fantasy";
}

export function isFantasyHeroClass(v: string | null | undefined): v is FantasyHeroClass {
  return v === "knight" || v === "mage" || v === "barbarian" || v === "rogue";
}

export function isArenaTrack(v: string | null | undefined): v is ArenaTrack {
  return v === "roots" || v === "chars" || v === "short" || v === "phrases" || v === "weak" || v === "raid" || v === "daily";
}

export function isArenaRuleMode(v: string | null | undefined): v is ArenaRuleMode {
  return v === "arcade" || v === "zen";
}

export function isArenaDdaTier(v: unknown): v is ArenaDdaTier {
  return v === 1 || v === 2 || v === 3 || v === 4 || v === 5;
}

export function isArenaDiffMode(v: unknown): v is ArenaDiffMode {
  return v === "auto" || v === "t1" || v === "t2" || v === "t3" || v === "t4" || v === "t5";
}

function tierFromDiffMode(mode: Exclude<ArenaDiffMode, "auto">): ArenaDdaTier {
  return Number(mode.slice(1)) as ArenaDdaTier;
}

function isSafeCharKey(k: string): boolean {
  return (
    k.length > 0 &&
    k.length <= 4 &&
    k !== "__proto__" &&
    k !== "constructor" &&
    k !== "prototype"
  );
}

export function createDefaultDdaState(): ArenaDdaState {
  return {
    mode: "auto",
    tier: 2,
    skillScore: DDA_TIER_MIDPOINTS[2],
    fastStreak: 0,
    missStreak: 0,
    slowChars: {},
  };
}

export function setArenaDiffMode(prev: ArenaDdaState, mode: ArenaDiffMode): ArenaDdaState {
  if (mode === "auto") {
    return {
      ...prev,
      mode: "auto",
      fastStreak: 0,
      missStreak: 0,
    };
  }
  const tier = tierFromDiffMode(mode);
  return {
    ...prev,
    mode,
    tier,
    skillScore: DDA_TIER_MIDPOINTS[tier],
    fastStreak: 0,
    missStreak: 0,
  };
}

export function bossNameForCycle(_skin: ArenaSkin = "fantasy", flags = 0): string {
  const list = ARENA_BOSS_NAMES.fantasy;
  return list[Math.abs(flags) % list.length];
}

export function flagNameForIndex(_skin: ArenaSkin = "fantasy", index = 0): string {
  const list = ARENA_FLAGS.fantasy;
  return list[Math.abs(index) % list.length];
}

export function createArenaState(opts?: {
  phase?: ArenaPhase;
  skin?: ArenaSkin;
  heroClass?: FantasyHeroClass;
  track?: ArenaTrack;
  rootFocus?: ArenaRootFocus;
  shortFocus?: ArenaShortFocus;
  phraseFocus?: ArenaPhraseFocus;
  ruleMode?: ArenaRuleMode;
  dda?: ArenaDdaState;
}): ArenaState {
  const phase = opts?.phase ?? "playing";
  const skin: ArenaSkin = "fantasy";
  const heroClass = opts?.heroClass ?? "knight";
  const track = opts?.track ?? "chars";
  const rootFocus = opts?.rootFocus ?? "all";
  const shortFocus = opts?.shortFocus ?? "all";
  const phraseFocus = opts?.phraseFocus ?? "all";
  const ruleMode = opts?.ruleMode ?? "arcade";
  const dda = opts?.dda
    ? { ...opts.dda, slowChars: { ...opts.dda.slowChars } }
    : createDefaultDdaState();
  return {
    phase,
    skin,
    heroClass,
    track,
    rootFocus,
    shortFocus,
    phraseFocus,
    ruleMode,
    dda,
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
    bossHp: 0,
    bossMaxHp: ARENA_TUNING.BOSS_MAX_HP,
    flags: 0,
    maxFlags: ARENA_TUNING.MAX_FLAGS,
    zoneIndex: 0,
    feverActive: false,
    shieldCharges: 0,
    classCounter: 0,
    raidStep: 0,
    relics: {},
    relicOrder: [],
    pendingRelicChoices: [],
    answered: 0,
    correct: 0,
    critCount: 0,
    ultCount: 0,
    lastFeedback: "",
    lastVerdict: null,
  };
}

export function startArenaBattle(prev: ArenaState): ArenaState {
  return {
    ...prev,
    phase: "playing",
    hearts: prev.maxHearts,
    lastFeedback: "",
    lastVerdict: null,
  };
}

export function getEffectiveCritWindowMs(
  baseCritMs: number,
  timeLimitMs: number,
  opts?: {
    skin?: ArenaSkin;
    heroClass?: FantasyHeroClass;
    relics?: Partial<Record<ArenaRelicId, number>>;
  },
): number {
  let crit = baseCritMs;
  if (opts?.heroClass === "rogue") {
    crit *= ARENA_TUNING.ROGUE_CRIT_WINDOW_MULT;
  }
  const featherStacks = opts?.relics?.crit_window ?? 0;
  if (featherStacks > 0) {
    crit += featherStacks * 400;
  }
  return Math.round(Math.min(crit, timeLimitMs * 0.85));
}

export function drawRelicChoices(
  relics: Partial<Record<ArenaRelicId, number>>,
  rng: () => number = Math.random,
): ArenaRelicId[] {
  const pool = ARENA_RELICS.filter((r) => (relics[r.id] ?? 0) < r.maxStacks).map((r) => r.id);
  const picked: ArenaRelicId[] = [];
  const bag = pool.slice();
  while (picked.length < 3 && bag.length > 0) {
    const idx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * bag.length);
    picked.push(bag.splice(idx, 1)[0]);
  }
  return picked;
}

export function claimArenaRelic(
  prev: ArenaState,
  relicId: ArenaRelicId,
): { state: ArenaState; relic: ArenaRelicSpec; stacks: number } {
  const spec = getRelicSpec(relicId);
  const curStacks = prev.relics[relicId] ?? 0;
  const nextStacks = Math.min(spec.maxStacks, curStacks + 1);
  const nextRelics: Partial<Record<ArenaRelicId, number>> = {
    ...prev.relics,
    [relicId]: nextStacks,
  };
  const nextOrder = prev.relicOrder.includes(relicId)
    ? prev.relicOrder.slice()
    : [...prev.relicOrder, relicId];
  let nextHearts = prev.hearts;
  let nextMaxHearts = prev.maxHearts;
  let nextShields = prev.shieldCharges;
  if (relicId === "aegis_shield") {
    nextShields = Math.min(ARENA_TUNING.MAX_SHIELDS, prev.shieldCharges + 1);
  } else if (relicId === "life_chalice") {
    if (prev.hearts < prev.maxHearts) {
      nextHearts = Math.min(prev.maxHearts, prev.hearts + 1);
    } else if (prev.maxHearts < ARENA_TUNING.MAX_HEARTS_CAP) {
      nextMaxHearts = prev.maxHearts + 1;
      nextHearts = prev.hearts + 1;
    }
  }
  const label = `獲得秘寶「${spec.icon} ${spec.name}」Lv.${nextStacks}（${spec.shortEffect}）`;
  return {
    state: {
      ...prev,
      hearts: nextHearts,
      maxHearts: nextMaxHearts,
      shieldCharges: nextShields,
      relics: nextRelics,
      relicOrder: nextOrder,
      pendingRelicChoices: [],
      lastFeedback: label,
    },
    relic: spec,
    stacks: nextStacks,
  };
}

function up(code: string): string {
  return code.toUpperCase();
}

/** Objective Boshiamy character difficulty score (0..10). */
export function scoreCharDifficulty(item: ShortCharItem): number {
  const minLen = item.k.length > 0 ? Math.min(...item.k.map((x) => x.length)) : 3;
  const hasShort = isShortCodeChar(item);
  const strictSingle = item.k.length === 1;
  const primary = (item.k[0] ?? "").toLowerCase();
  let trickyHits = 0;
  for (const ch of primary) {
    if (TRICKY_KEYS.has(ch)) trickyHits += 1;
  }

  let score = 0;
  if (!hasShort) score += 2.0;
  if (minLen >= 4) score += 3.5;
  else if (minLen === 3) score += 1.5;
  if (strictSingle && minLen >= 3) score += 2.0;
  score += Math.min(1.5, trickyHits * 0.5);
  if (item.r > 600) score += 1.0;
  else if (item.r > 300) score += 0.5;

  return Math.min(10, Math.round(score * 10) / 10);
}

function parseTableItem(table: Table, ch: string, rank: number): ShortCharItem | null {
  const raw = table[ch];
  if (!raw || typeof raw !== "string") return null;
  const [kPart, aPart] = raw.split("|");
  const k = kPart ? kPart.split(" ").filter(Boolean) : [];
  if (k.length === 0) return null;
  const a = aPart ? aPart.split(" ").filter(Boolean) : undefined;
  return { c: ch, r: rank, f: 0, k, a };
}

type ExtraPoolCache = {
  topCount: number;
  dailyAdvanced: ShortCharItem[];
  bossHard: ShortCharItem[];
};
const extraPoolCache = new WeakMap<Table, ExtraPoolCache>();

function getExtraTablePools(table: Table, baseChars: readonly ShortCharItem[]): ExtraPoolCache {
  const cached = extraPoolCache.get(table);
  if (cached && cached.topCount === baseChars.length) return cached;

  const topSet = new Set(baseChars.map((c) => c.c));
  const dailyAdvanced: ShortCharItem[] = [];
  for (const ch of DAILY_SOURCE_CHARS) {
    if (topSet.has(ch) || BOSS_CHAR_SET.has(ch)) continue;
    const item = parseTableItem(table, ch, 1200);
    if (item) dailyAdvanced.push(item);
  }

  const bossHard: ShortCharItem[] = [];
  for (const ch of BOSS_CHARS) {
    if (ARCHAIC_BOSS_EXCLUDE.has(ch)) continue;
    const item = parseTableItem(table, ch, 2000);
    if (item) bossHard.push(item);
  }

  const built: ExtraPoolCache = {
    topCount: baseChars.length,
    dailyAdvanced,
    bossHard,
  };
  extraPoolCache.set(table, built);
  return built;
}

function makeCharHint(
  primary: string,
  reps: Record<string, string>,
  opts: { isShort?: boolean; isBossUlt?: boolean },
): string {
  const first = primary[0] ?? "";
  const firstRep = first ? reps[first] ?? "" : "";
  const rootHint = primary ? formatCodeRoots(primary, reps) : "";
  if (opts.isBossUlt) {
    return `首碼 ${up(first)}${firstRep ? `（${firstRep}）` : ""} · 共 ${primary.length} 碼 · 免扣心必殺題！`;
  }
  if (opts.isShort && primary.length === 1) {
    return `一碼快斬（${firstRep || "單鍵"}）`;
  }
  if (opts.isShort) {
    return `二碼簡碼 · 首碼 ${up(first)}${firstRep ? `（${firstRep}）` : ""}`;
  }
  if (primary.length > 1) {
    return `共 ${primary.length} 碼 · 首碼 ${up(first)}${firstRep ? `（${firstRep}）` : ""}`;
  }
  return rootHint || `鍵位 ${up(primary)}`;
}

function trueShortCodes(item: { c: string; k: string[]; a?: string[] }): string[] {
  const like: ShortCharItem = { c: item.c, r: 0, f: 0, k: item.k, a: item.a };
  if (!isShortCodeChar(like)) return [];
  return shortCodesOf(like).map((c) => c.toLowerCase());
}

export function makeCharQuestion(
  id: number,
  item: ShortCharItem,
  reps: Record<string, string>,
  opts: {
    track: ArenaTrack;
    ddaTier: ArenaDdaTier;
    isMobile: boolean;
    isShort?: boolean;
    isBossUlt?: boolean;
    isDailyAdvanced?: boolean;
  },
): ArenaQuestion {
  const tierSpec = ARENA_DDA_TIERS[opts.ddaTier];
  const detectedShorts = trueShortCodes(item);
  const isShortTrack = Boolean(opts.isShort && detectedShorts.length > 0);
  const primary = ((isShortTrack ? detectedShorts[0] : item.k[0]) ?? "").toLowerCase();
  const displayCode = up(primary);
  const timeLimitMs = opts.isBossUlt
    ? opts.isMobile
      ? ARENA_TUNING.BOSS_TIME_MOBILE_MS
      : ARENA_TUNING.BOSS_TIME_DESKTOP_MS
    : opts.isMobile
      ? tierSpec.timeMobileMs
      : tierSpec.timeDesktopMs;
  const critWindowMs = opts.isMobile ? tierSpec.critMobileMs : tierSpec.critDesktopMs;
  const ruleHint = opts.track === "short" ? shortMemoryRuleHint(item) : null;
  const hintText = ruleHint
    ? `${ruleHint} · ${makeCharHint(primary, reps, { isShort: isShortTrack, isBossUlt: opts.isBossUlt })}`
    : makeCharHint(primary, reps, {
        isShort: isShortTrack,
        isBossUlt: opts.isBossUlt,
      });
  const baseSkillTier: ArenaSkillTier = opts.isBossUlt
    ? "ult"
    : opts.track === "short"
      ? "iaido"
      : opts.track === "weak"
        ? "purify"
        : "heavy";
  const subLabel = opts.isBossUlt
    ? "必殺討伐題"
    : opts.isDailyAdvanced
      ? "進階生活字"
      : opts.track === "short"
        ? (item.k.length > 0 && item.k.every((c) => c.length === 2) ? "字根既會" : "簡碼居合")
        : opts.track === "weak"
          ? "弱點淨化"
          : `常用第 ${item.r} 字`;

  return {
    id,
    track: opts.track,
    baseSkillTier,
    ddaTier: opts.ddaTier,
    isDailyAdvanced: opts.isDailyAdvanced,
    prompt: item.c,
    subLabel,
    codes: item.k.map((c) => c.toLowerCase()),
    selectCodes: (item.a ?? []).map((c) => c.toLowerCase()),
    shortCodes: detectedShorts.length > 0 ? detectedShorts : (opts.track === "short" && item.k.every((c) => c.length === 2) ? item.k.map((c) => c.toLowerCase()) : detectedShorts),
    displayCode,
    isShort: isShortTrack || (opts.track === "short" && item.k.every((c) => c.length === 2)),
    isBossUlt: opts.isBossUlt,
    hintText,
    timeLimitMs,
    critWindowMs,
    sourceChar: item.c,
  };
}

function makeRootQuestion(
  id: number,
  root: ArenaRootSource,
  ddaTier: ArenaDdaTier,
  isMobile: boolean,
  opts?: { isWeak?: boolean },
): ArenaQuestion {
  const tierSpec = ARENA_DDA_TIERS[ddaTier];
  const key = root.key.toLowerCase();
  const isWeak = Boolean(opts?.isWeak);
  const confTip = confusableTipForRoot(key, root.glyph);
  const catLabel = root.cat === "簡速" ? "簡速字根" : root.cat;
  return {
    id,
    track: isWeak ? "weak" : "roots",
    baseSkillTier: isWeak ? "purify" : "basic",
    ddaTier,
    prompt: root.glyph,
    subLabel: isWeak ? `弱點字根・${catLabel}` : `字根・${catLabel}`,
    codes: [key],
    displayCode: up(key),
    isShort: false,
    isBossUlt: false,
    hintText: confTip ? `${root.memo}｜易混：${confTip}` : `${root.memo}`,
    timeLimitMs: isMobile ? tierSpec.timeMobileMs : tierSpec.timeDesktopMs,
    critWindowMs: isMobile ? tierSpec.critMobileMs : tierSpec.critDesktopMs,
    sourceRootKey: `${key}:${root.glyph}`,
  };
}

function makePhraseSubLabel(index: number, total: number, catLabel: string): string {
  if (index >= total - 1) {
    return `終結一擊 ${index + 1}/${total} · ${catLabel}`;
  }
  return `奧義蓄力 ${index + 1}/${total} · ${catLabel}`;
}

export function makePhraseQuestion(
  id: number,
  phrase: ResolvedPhrase,
  index: number,
  reps: Record<string, string>,
  ddaTier: ArenaDdaTier,
  isMobile: boolean,
): ArenaQuestion {
  const tierSpec = ARENA_DDA_TIERS[ddaTier];
  const phraseChars: ArenaPhraseChar[] = phrase.chars.map((rc) => {
    const codes = rc.k.map((c) => c.toLowerCase());
    const selectCodes = (rc.a ?? []).map((c) => c.toLowerCase());
    const shortCodes = trueShortCodes(rc);
    const primary = codes[0] ?? "";
    return {
      ch: rc.c,
      codes,
      selectCodes,
      shortCodes,
      displayCode: up(primary),
      hintText: makeCharHint(primary, reps, { isShort: false, isBossUlt: false }),
    };
  });
  const clampedIdx = Math.max(0, Math.min(phraseChars.length - 1, index));
  const cur = phraseChars[clampedIdx];
  const catLabel = phrase.cat === "custom" ? "自訂詞庫" : phraseCategoryLabel(phrase.cat);

  return {
    id,
    track: "phrases",
    baseSkillTier: "arcane",
    ddaTier,
    prompt: cur.ch,
    subLabel: makePhraseSubLabel(clampedIdx, phraseChars.length, catLabel),
    codes: cur.codes,
    selectCodes: cur.selectCodes,
    shortCodes: cur.shortCodes,
    displayCode: cur.displayCode,
    isShort: false,
    isBossUlt: false,
    hintText: cur.hintText,
    timeLimitMs: isMobile ? tierSpec.phraseTimeMobileMs : tierSpec.phraseTimeDesktopMs,
    critWindowMs: isMobile ? tierSpec.critMobileMs : tierSpec.critDesktopMs,
    sourceChar: cur.ch,
    phraseText: phrase.text,
    phraseChars,
    phraseIndex: clampedIdx,
    phraseCatLabel: catLabel,
  };
}

function buildFallbackPhrases(chars: readonly ShortCharItem[]): ResolvedPhrase[] {
  const charMap = new Map<string, ShortCharItem>();
  for (const item of chars) {
    if (item.k.length > 0 && !charMap.has(item.c)) {
      charMap.set(item.c, item);
    }
  }
  const out: ResolvedPhrase[] = [];
  for (const item of PHRASE_BANK) {
    const resolvedChars = [];
    let ok = true;
    for (const c of Array.from(item.text)) {
      const hit = charMap.get(c);
      if (!hit || hit.k.length === 0) {
        ok = false;
        break;
      }
      resolvedChars.push({ c: hit.c, k: hit.k, a: hit.a });
    }
    if (ok && resolvedChars.length > 0) {
      out.push({ text: item.text, cat: item.cat, chars: resolvedChars });
    }
  }
  return out;
}

export type ArenaPoolData = {
  roots: readonly ArenaRootSource[];
  chars: readonly ShortCharItem[];
  reps: Record<string, string>;
  missChars?: Record<string, number>;
  missRoots?: Record<string, number>;
  slowChars?: Record<string, number>;
  wordbook?: readonly string[];
  customPhrases?: readonly string[];
  phraseTable?: Table | null;
  ddaTier?: ArenaDdaTier;
  track: ArenaTrack;
  rootFocus?: ArenaRootFocus;
  shortFocus?: ArenaShortFocus;
  phraseFocus?: ArenaPhraseFocus;
};

export function buildArenaPool(data: ArenaPoolData): {
  track: ArenaTrack;
  ddaTier: ArenaDdaTier;
  roots: readonly ArenaRootSource[];
  chars: readonly ShortCharItem[];
  weakChars: readonly ShortCharItem[];
  weakRoots: readonly ArenaRootSource[];
  dailyAdvancedChars: readonly ShortCharItem[];
  phrases: readonly ResolvedPhrase[];
  bossChars: readonly ShortCharItem[];
  bossHardChars: readonly ShortCharItem[];
  bossShortChars: readonly ShortCharItem[];
  bossShortMemorizeChars: readonly ShortCharItem[];
  bossTwoCharPhrases: readonly ResolvedPhrase[];
  idiomPhrases: readonly ResolvedPhrase[];
} {
  const ddaTier: ArenaDdaTier = isArenaDdaTier(data.ddaTier) ? data.ddaTier : 2;
  const spec = ARENA_DDA_TIERS[ddaTier];

  const rankedChars = data.chars.filter((c) => c.r <= spec.maxCharRank);
  const safeRanked = rankedChars.length > 0 ? rankedChars : data.chars;
  const top300 = data.chars.filter((c) => c.r <= 300);
  const safeTop300 = top300.length > 0 ? top300 : data.chars;

  const weakSet = new Set<string>();
  if (data.missChars) {
    for (const [ch, cnt] of Object.entries(data.missChars)) {
      if (cnt > 0 && isSafeCharKey(ch)) {
        weakSet.add(ch);
      }
    }
  }
  if (data.wordbook) {
    for (const ch of data.wordbook) {
      if (ch && isSafeCharKey(ch)) weakSet.add(ch);
    }
  }
  const topCharSet = new Set(data.chars.map((c) => c.c));
  const weakChars: ShortCharItem[] = data.chars.filter((c) => weakSet.has(c.c));
  if (data.phraseTable) {
    for (const ch of weakSet) {
      if (topCharSet.has(ch)) continue;
      const item = parseTableItem(data.phraseTable, ch, 1500);
      if (item) weakChars.push(item);
    }
  }

  const weakRoots: ArenaRootSource[] = data.missRoots
    ? data.roots.filter((r) => (data.missRoots?.[`${r.key.toLowerCase()}:${r.glyph}`] ?? 0) > 0)
    : [];

  const dramaticChars = data.chars.filter((c) => {
    const primary = c.k[0] ?? "";
    return primary.length >= 3 && primary.length <= 4;
  });
  // Keep full 3-4 key dramatic common pool; weakChars is exposed separately so small weakness sets never hijack boss pools.
  const bossChars = dramaticChars.length > 0 ? dramaticChars : safeTop300;

  const bossShortMemorizeChars = filterShortByTierAndGroup(data.chars, "all", "memorize");
  const allShortForBoss = filterShortPool([...data.chars], "all");
  const bossShortDedup = new Map<string, ShortCharItem>();
  for (const item of bossShortMemorizeChars) bossShortDedup.set(item.c, item);
  for (const item of allShortForBoss) {
    if (shortCodesOf(item).some((s) => s.length === 2) || (item.k.length > 0 && item.k.every((c) => c.length === 2))) {
      if (!bossShortDedup.has(item.c)) bossShortDedup.set(item.c, item);
    }
  }
  const bossShortChars: readonly ShortCharItem[] =
    bossShortDedup.size > 0
      ? [...bossShortDedup.values()]
      : allShortForBoss.length > 0
        ? allShortForBoss
        : safeTop300;

  const extra = data.phraseTable ? getExtraTablePools(data.phraseTable, data.chars) : null;
  const dailyAdvancedChars = extra ? extra.dailyAdvanced : [];
  const bossHardChars = extra ? extra.bossHard : [];

  const allPhrases = data.phraseTable
    ? buildPhrasePool("all", data.phraseTable)
    : buildFallbackPhrases(data.chars);

  const twoCharAll = allPhrases.filter((p) => p.chars.length === 2);
  const bossTwoCharPhrases = twoCharAll.length > 0 ? twoCharAll : allPhrases;
  const longOrIdiomAll = allPhrases.filter((p) => p.cat === "idiom" || p.chars.length >= 3);
  const idiomPhrases = longOrIdiomAll.length > 0 ? longOrIdiomAll : allPhrases;

  let tierPhrases: ResolvedPhrase[] = allPhrases;
  if (ddaTier === 1) {
    const onlyDaily = allPhrases.filter((p) => p.cat === "daily");
    if (onlyDaily.length > 0) tierPhrases = onlyDaily;
  } else if (ddaTier === 2) {
    const dailyTech = allPhrases.filter((p) => p.cat === "daily" || p.cat === "tech");
    if (dailyTech.length > 0) tierPhrases = dailyTech;
  }

  const sharedBossPools = {
    bossChars,
    bossHardChars,
    bossShortChars,
    bossShortMemorizeChars,
    bossTwoCharPhrases,
    idiomPhrases,
  };

  if (data.track === "short") {
    const shortFocus = data.shortFocus ?? "all";
    let list: ShortCharItem[];
    if (shortFocus !== "all") {
      const fullGroup = filterShortByTierAndGroup(data.chars, "all", shortFocus);
      const rankedGroup = fullGroup.filter((c) => c.r <= spec.maxCharRank);
      const chosen = rankedGroup.length >= 8 ? rankedGroup : fullGroup;
      list = chosen.length > 0 ? chosen.slice() : safeTop300.slice();
    } else {
      const twoPool =
        ddaTier === 1
          ? filterShortPool([...data.chars], "two100")
          : ddaTier <= 3
            ? filterShortPool([...data.chars], "two300")
            : filterShortPool([...data.chars], "all");
      const dedup = new Map<string, ShortCharItem>();
      for (const item of [...filterShortPool([...data.chars], "one"), ...twoPool]) {
        dedup.set(item.c, item);
      }
      list = dedup.size > 0 ? [...dedup.values()] : safeTop300.slice();
    }
    return {
      track: "short",
      ddaTier,
      roots: data.roots,
      chars: list,
      weakChars,
      weakRoots,
      dailyAdvancedChars,
      phrases: tierPhrases,
      ...sharedBossPools,
    };
  }

  if (data.track === "phrases") {
    const pFocus: ArenaPhraseFocus = data.phraseFocus ?? "all";
    let focusedPhrases: ResolvedPhrase[] = tierPhrases;
    if (data.phraseTable) {
      const res = buildArenaPhrasePool(pFocus, data.phraseTable, {
        customPhrases: data.customPhrases,
        missChars: data.missChars,
        slowChars: data.slowChars,
        wordbook: data.wordbook,
      });
      if (res.pool.length > 0) {
        focusedPhrases = pFocus === "all" && ddaTier <= 2 && !(data.customPhrases?.length)
          ? tierPhrases
          : res.pool;
      }
    } else if (pFocus === "daily" || pFocus === "idiom" || pFocus === "tech") {
      const catFiltered = allPhrases.filter((p) => p.cat === pFocus);
      if (catFiltered.length > 0) focusedPhrases = catFiltered;
    }
    return {
      track: "phrases",
      ddaTier,
      roots: data.roots,
      chars: safeRanked,
      weakChars,
      weakRoots,
      dailyAdvancedChars,
      phrases: focusedPhrases,
      ...sharedBossPools,
    };
  }

  if (data.track === "weak") {
    const list = weakChars.length > 0 ? weakChars : safeRanked;
    return {
      track: "weak",
      ddaTier,
      roots: data.roots,
      chars: list,
      weakChars,
      weakRoots,
      dailyAdvancedChars,
      phrases: tierPhrases,
      ...sharedBossPools,
    };
  }

  if (data.track === "roots") {
    const rootFocus = data.rootFocus ?? "all";
    const focusedRoots =
      rootFocus !== "all" ? filterRootsByCategory(data.roots, rootFocus) : data.roots;
    return {
      track: "roots",
      ddaTier,
      roots: focusedRoots.length > 0 ? focusedRoots : data.roots,
      chars: safeRanked,
      weakChars,
      weakRoots,
      dailyAdvancedChars,
      phrases: tierPhrases,
      ...sharedBossPools,
    };
  }

  // Chars track: normal minion wave (NEVER includes BOSS_CHARS)
  let waveChars = safeRanked;
  if (ddaTier === 5) {
    const hardSubset = safeRanked.filter(
      (c) =>
        scoreCharDifficulty(c) >= 6.5 ||
        weakSet.has(c.c) ||
        Boolean(data.slowChars && (data.slowChars[c.c] ?? 0) > 0),
    );
    if (hardSubset.length > 0) waveChars = hardSubset;
  }
  return {
    track: "chars",
    ddaTier,
    roots: data.roots,
    chars: waveChars,
    weakChars,
    weakRoots,
    dailyAdvancedChars,
    phrases: tierPhrases,
    ...sharedBossPools,
  };
}

function buildRecentKeySet(recentKeys: readonly string[]): Set<string> {
  const out = new Set<string>();
  for (const raw of recentKeys) {
    if (!raw) continue;
    out.add(raw);
    if (raw.startsWith("boss-phrase:")) {
      out.add(`phrase:${raw.slice("boss-phrase:".length)}`);
    } else if (
      raw.startsWith("boss:") ||
      raw.startsWith("raid:") ||
      raw.startsWith("elite:") ||
      raw.startsWith("weak:")
    ) {
      out.add(raw.slice(raw.indexOf(":") + 1));
    }
  }
  return out;
}

function pickFromList<T>(
  list: readonly T[],
  keyOf: (item: T) => string,
  recentKeys: readonly string[],
  rng: () => number,
): T {
  if (list.length <= 1) return list[0];
  const recentSet = buildRecentKeySet(recentKeys);
  const candidates = list.filter((item) => !recentSet.has(keyOf(item)));
  const pool = candidates.length > 0 ? candidates : list;
  const idx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * pool.length);
  return pool[idx];
}

function pickFromListWithFallback<T>(
  list: readonly T[],
  keyOf: (item: T) => string,
  primaryRecentKeys: readonly string[],
  shortRecentKeys: readonly string[],
  rng: () => number,
): T {
  if (list.length <= 1) return list[0];
  const primarySet = buildRecentKeySet(primaryRecentKeys);
  let pool: readonly T[] = list.filter((item) => !primarySet.has(keyOf(item)));
  if (pool.length === 0 && shortRecentKeys.length > 0) {
    const shortSet = buildRecentKeySet(shortRecentKeys);
    pool = list.filter((item) => !shortSet.has(keyOf(item)));
  }
  if (pool.length === 0) pool = list;
  const idx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * pool.length);
  return pool[idx];
}

function pickWeighted<T>(
  list: readonly T[],
  keyOf: (item: T) => string,
  weightOf: (item: T) => number,
  recentKeys: readonly string[],
  rng: () => number,
): T {
  if (list.length <= 1) return list[0];
  const recentSet = buildRecentKeySet(recentKeys);
  const candidates = list.filter((item) => !recentSet.has(keyOf(item)));
  const pool = candidates.length > 0 ? candidates : list;
  let total = 0;
  const weights = pool.map((item) => {
    const w = Math.max(0.1, weightOf(item));
    total += w;
    return w;
  });
  let target = Math.max(0, Math.min(0.999999, rng())) * total;
  for (let i = 0; i < pool.length; i++) {
    target -= weights[i];
    if (target <= 0) return pool[i];
  }
  return pool[pool.length - 1];
}

export function drawNextArenaQuestion(opts: {
  id: number;
  data: ArenaPoolData;
  isMobile: boolean;
  isBossUlt: boolean;
  recentKeys?: readonly string[];
  recentBossKeys?: readonly string[];
  rng?: () => number;
  skin?: ArenaSkin;
  heroClass?: FantasyHeroClass;
  relics?: Partial<Record<ArenaRelicId, number>>;
  bossHp?: number;
  bossMaxHp?: number;
  raidStep?: number;
  isElite?: boolean;
}): { question: ArenaQuestion; key: string } {
  const rng = opts.rng ?? Math.random;
  const recent = opts.recentKeys ?? [];
  const built = buildArenaPool(opts.data);
  const ddaTier = built.ddaTier;
  const spec = ARENA_DDA_TIERS[ddaTier];
  const slowChars = opts.data.slowChars ?? {};
  const missChars = opts.data.missChars ?? {};
  const missRoots = opts.data.missRoots ?? {};
  const critOpts = {
    skin: opts.skin ?? "fantasy",
    heroClass: opts.heroClass,
    relics: opts.relics,
  };
  const applyCrit = (q: ArenaQuestion): ArenaQuestion => ({
    ...q,
    critWindowMs: getEffectiveCritWindowMs(q.critWindowMs, q.timeLimitMs, critOpts),
  });

  // Boss Battle (3-stage categorized shield break -> finish)
  if (opts.isBossUlt) {
    const recentBoss = opts.recentBossKeys ?? [];
    const bossAllRecent = [...recentBoss, ...recent];
    const bossAllRecentSet = buildRecentKeySet(bossAllRecent);
    const bossShortRecent = recentBoss.slice(0, 3);
    const maxHp = Math.max(1, opts.bossMaxHp ?? ARENA_TUNING.BOSS_MAX_HP);
    const curHp = opts.bossHp != null && opts.bossHp > 0 ? Math.min(maxHp, opts.bossHp) : maxHp;
    const rawStep = maxHp - curHp + 1;
    const bossStep: 1 | 2 | 3 = rawStep >= 3 ? 3 : rawStep === 2 ? 2 : 1;
    const bossTimeLimitMs = opts.isMobile
      ? ARENA_TUNING.BOSS_TIME_MOBILE_MS
      : ARENA_TUNING.BOSS_TIME_DESKTOP_MS;

    const buildBossPhrase = (
      phrase: ResolvedPhrase,
      bossCategory: ArenaBossCategory,
      subLabel: string,
      raidRole: "boss-phrase" | "boss-ult",
    ): { question: ArenaQuestion; key: string } => {
      const pq = makePhraseQuestion(opts.id, phrase, 0, opts.data.reps, ddaTier, opts.isMobile);
      return {
        question: applyCrit({
          ...pq,
          isBossUlt: true,
          bossStep,
          bossCategory,
          raidRole,
          baseSkillTier: "arcane",
          subLabel,
          timeLimitMs: bossTimeLimitMs,
        }),
        key: `boss-phrase:${phrase.text}`,
      };
    };

    const buildBossChar = (
      item: ShortCharItem,
      bossCategory: ArenaBossCategory,
      subLabel: string,
      extraOpts?: { isShort?: boolean; isDailyAdvanced?: boolean },
    ): { question: ArenaQuestion; key: string } => {
      const baseQ = makeCharQuestion(opts.id, item, opts.data.reps, {
        track: opts.data.track,
        ddaTier,
        isMobile: opts.isMobile,
        isShort: Boolean(extraOpts?.isShort),
        isBossUlt: true,
        isDailyAdvanced: Boolean(extraOpts?.isDailyAdvanced),
      });
      return {
        question: applyCrit({
          ...baseQ,
          bossStep,
          bossCategory,
          raidRole: bossStep === 3 ? "boss-ult" : "boss-break",
          subLabel,
        }),
        key: `boss:${item.c}`,
      };
    };

    // Stage 1: Armor break (track-specialized or fresh weak / 3-4 key common char)
    if (bossStep === 1) {
      if (opts.data.track === "short" && built.bossShortChars.length > 0) {
        const freshMemorize = built.bossShortMemorizeChars.filter((c) => !bossAllRecentSet.has(c.c));
        const item =
          freshMemorize.length > 0
            ? pickFromList(freshMemorize, (c) => c.c, bossAllRecent, rng)
            : pickFromListWithFallback(built.bossShortChars, (c) => c.c, bossAllRecent, bossShortRecent, rng);
        const isShort =
          trueShortCodes(item).length > 0 || (item.k.length > 0 && item.k.every((c) => c.length === 2));
        return buildBossChar(item, "short", `👑 1/${maxHp} 破甲 · 簡碼快斬（免扣心）`, { isShort });
      }
      if (opts.data.track === "phrases" && built.bossTwoCharPhrases.length > 0) {
        const phrase = pickFromListWithFallback(
          built.bossTwoCharPhrases,
          (p) => `phrase:${p.text}`,
          bossAllRecent,
          bossShortRecent,
          rng,
        );
        return buildBossPhrase(phrase, "phrase", `👑 1/${maxHp} 破甲 · 二字詞（免扣心）`, "boss-phrase");
      }
      const freshWeak = built.weakChars.filter((c) => !bossAllRecentSet.has(c.c));
      if (freshWeak.length > 0 && (opts.data.track === "weak" || rng() < 0.5)) {
        const item = pickWeighted(
          freshWeak,
          (c) => c.c,
          (c) => 1 + (missChars[c.c] ?? 0) * 3,
          bossAllRecent,
          rng,
        );
        return buildBossChar(item, "weak", `👑 1/${maxHp} 破甲 · 弱點狙擊（免扣心）`);
      }
      const item = pickFromListWithFallback(built.bossChars, (c) => c.c, bossAllRecent, bossShortRecent, rng);
      return buildBossChar(item, "common", `👑 1/${maxHp} 破甲 · 常用破甲（免扣心）`);
    }

    // Stage 2: Suppression shield break (phrase combo / 2-key short / daily advanced char)
    if (bossStep === 2) {
      if ((opts.data.track === "raid" || opts.data.track === "phrases") && built.bossTwoCharPhrases.length > 0) {
        const phrase = pickFromListWithFallback(
          built.bossTwoCharPhrases,
          (p) => `phrase:${p.text}`,
          bossAllRecent,
          bossShortRecent,
          rng,
        );
        return buildBossPhrase(phrase, "phrase", `👑 2/${maxHp} 壓制 · 二字詞連擊（免扣心）`, "boss-phrase");
      }
      if (opts.data.track === "short" && built.bossShortChars.length > 0) {
        const item = pickFromListWithFallback(
          built.bossShortChars,
          (c) => c.c,
          bossAllRecent,
          bossShortRecent,
          rng,
        );
        const isShort =
          trueShortCodes(item).length > 0 || (item.k.length > 0 && item.k.every((c) => c.length === 2));
        return buildBossChar(item, "short", `👑 2/${maxHp} 壓制 · 二碼簡碼（免扣心）`, { isShort });
      }
      if (built.dailyAdvancedChars.length > 0) {
        const item = pickFromListWithFallback(
          built.dailyAdvancedChars,
          (c) => c.c,
          bossAllRecent,
          bossShortRecent,
          rng,
        );
        return buildBossChar(item, "advanced", `👑 2/${maxHp} 壓制 · 進階生活字（免扣心）`, {
          isDailyAdvanced: true,
        });
      }
      const advFallback = built.bossChars.filter((c) => c.r > 300);
      const item = pickFromListWithFallback(
        advFallback.length > 0 ? advFallback : built.bossChars,
        (c) => c.c,
        bossAllRecent,
        bossShortRecent,
        rng,
      );
      return buildBossChar(item, "advanced", `👑 2/${maxHp} 壓制 · 進階壓制（免扣心）`);
    }

    // Stage 3: Ultimate finisher (idiom arcane combo on phrases track / curated hard Boss kanji elsewhere)
    if (opts.data.track === "phrases" && built.idiomPhrases.length > 0) {
      const phrase = pickFromListWithFallback(
        built.idiomPhrases,
        (p) => `phrase:${p.text}`,
        bossAllRecent,
        bossShortRecent,
        rng,
      );
      return buildBossPhrase(phrase, "idiom", `👑 3/${maxHp} 必殺 · 成語奧義（免扣心）`, "boss-ult");
    }
    const hardFallback = built.bossChars.filter((c) => scoreCharDifficulty(c) >= 6.0);
    const hardPool =
      built.bossHardChars.length > 0
        ? built.bossHardChars
        : hardFallback.length > 0
          ? hardFallback
          : built.bossChars;
    const item = pickFromListWithFallback(hardPool, (c) => c.c, bossAllRecent, bossShortRecent, rng);
    return buildBossChar(item, "hard", `👑 3/${maxHp} 必殺 · 魔王漢字（免扣心）`);
  }

  // Raid track wave rhythm: mob chars -> weak (if any) -> mob -> elite short-code iaido
  if (opts.data.track === "raid") {
    const step = Math.max(0, Math.floor(opts.raidStep ?? 0));
    const wantElite = Boolean(opts.isElite) || step % 4 === 3;
    const wantWeak = !wantElite && step % 4 === 1 && (built.weakChars.length > 0 || built.weakRoots.length > 0);
    if (wantElite) {
      const shortBuilt = buildArenaPool({ ...opts.data, track: "short" });
      const eliteItem = pickFromList(shortBuilt.chars, (c) => c.c, recent, rng);
      const isShort =
        trueShortCodes(eliteItem).length > 0 ||
        (eliteItem.k.length > 0 && eliteItem.k.every((c) => c.length === 2));
      const baseQ = makeCharQuestion(opts.id, eliteItem, opts.data.reps, {
        track: "short",
        ddaTier,
        isMobile: opts.isMobile,
        isShort,
        isBossUlt: false,
      });
      return {
        question: applyCrit({
          ...baseQ,
          track: "raid",
          isElite: true,
          raidRole: "elite",
          subLabel: "⚡ 菁英破綻 · 簡碼居合",
        }),
        key: `elite:${eliteItem.c}`,
      };
    }
    if (wantWeak) {
      const weakBuilt = buildArenaPool({ ...opts.data, track: "weak" });
      if (weakBuilt.weakChars.length > 0) {
        const wItem = pickWeighted(
          weakBuilt.weakChars,
          (c) => c.c,
          (c) => 1 + (missChars[c.c] ?? 0) * 4,
          recent,
          rng,
        );
        const baseQ = makeCharQuestion(opts.id, wItem, opts.data.reps, {
          track: "weak",
          ddaTier,
          isMobile: opts.isMobile,
          isShort: false,
          isBossUlt: false,
        });
        return {
          question: applyCrit({
            ...baseQ,
            track: "raid",
            raidRole: "weak",
            subLabel: "✨ 副本弱點 · 破邪淨化",
          }),
          key: `weak:${wItem.c}`,
        };
      }
      if (weakBuilt.weakRoots.length > 0) {
        const r = pickWeighted(
          weakBuilt.weakRoots,
          (x) => `${x.key.toLowerCase()}:${x.glyph}`,
          (x) => 1 + (missRoots[`${x.key.toLowerCase()}:${x.glyph}`] ?? 0) * 3,
          recent,
          rng,
        );
        const rq = makeRootQuestion(opts.id, r, ddaTier, opts.isMobile, { isWeak: true });
        return {
          question: applyCrit({
            ...rq,
            track: "raid",
            raidRole: "weak",
            subLabel: "✨ 副本弱點字根",
          }),
          key: `${r.key.toLowerCase()}:${r.glyph}`,
        };
      }
    }
    const mobPool = built.chars;
    const item =
      spec.dailyAdvancedRate > 0 && built.dailyAdvancedChars.length > 0 && rng() < spec.dailyAdvancedRate
        ? pickFromList(built.dailyAdvancedChars, (c) => c.c, recent, rng)
        : pickFromList(mobPool, (c) => c.c, recent, rng);
    const baseQ = makeCharQuestion(opts.id, item, opts.data.reps, {
      track: "chars",
      ddaTier,
      isMobile: opts.isMobile,
      isShort: false,
      isBossUlt: false,
    });
    return {
      question: applyCrit({
        ...baseQ,
        track: "raid",
        raidRole: "mob",
        subLabel: `🏰 副本清怪 · 常用第 ${item.r} 字`,
      }),
      key: `raid:${item.c}`,
    };
  }

  if (opts.data.track === "roots" && built.roots.length > 0) {
    const r = pickWeighted(
      built.roots,
      (x) => `${x.key.toLowerCase()}:${x.glyph}`,
      (x) => 1 + (missRoots[`${x.key.toLowerCase()}:${x.glyph}`] ?? 0) * 2.5,
      recent,
      rng,
    );
    return {
      question: applyCrit(makeRootQuestion(opts.id, r, ddaTier, opts.isMobile)),
      key: `${r.key.toLowerCase()}:${r.glyph}`,
    };
  }

  if (opts.data.track === "phrases" && built.phrases.length > 0) {
    const pFocus = opts.data.phraseFocus ?? "all";
    const wbSet = opts.data.wordbook ? new Set(opts.data.wordbook) : undefined;
    const idioms = built.phrases.filter((p) => p.cat === "idiom");
    const phrase =
      pFocus === "weak"
        ? pickWeighted(
            built.phrases,
            (p) => `phrase:${p.text}`,
            (p) => 1 + scorePhraseWeakness(p, { missChars, slowChars, wordbook: wbSet }) * 0.8,
            recent,
            rng,
          )
        : pFocus === "custom"
          ? pickFromList(built.phrases, (p) => `phrase:${p.text}`, recent, rng)
          : ddaTier === 5 && idioms.length > 0 && rng() < 0.75
            ? pickFromList(idioms, (p) => `phrase:${p.text}`, recent, rng)
            : ddaTier >= 4
              ? pickWeighted(
                  built.phrases,
                  (p) => `phrase:${p.text}`,
                  (p) => (p.cat === "idiom" || p.chars.length >= 3 ? 2.6 : 1.0),
                  recent,
                  rng,
                )
              : pickFromList(built.phrases, (p) => `phrase:${p.text}`, recent, rng);
    const pq = makePhraseQuestion(opts.id, phrase, 0, opts.data.reps, ddaTier, opts.isMobile);
    return {
      question: applyCrit({
        ...pq,
        ...(pFocus === "weak" ? { subLabel: pq.subLabel ? pq.subLabel + " · 弱點" : "弱點詞彙" } : {}),
      }),
      key: `phrase:${phrase.text}`,
    };
  }

  if (opts.data.track === "weak" && built.weakRoots.length > 0) {
    const rootTotalW = built.weakRoots.reduce(
      (s, r) => s + 1 + (missRoots[`${r.key.toLowerCase()}:${r.glyph}`] ?? 0) * 3,
      0,
    );
    const charTotalW = built.weakChars.reduce(
      (s, c) => s + 1 + (missChars[c.c] ?? 0) * 4,
      0,
    );
    if (built.weakChars.length === 0 || rng() < rootTotalW / (rootTotalW + charTotalW)) {
      const r = pickWeighted(
        built.weakRoots,
        (x) => `${x.key.toLowerCase()}:${x.glyph}`,
        (x) => 1 + (missRoots[`${x.key.toLowerCase()}:${x.glyph}`] ?? 0) * 3,
        recent,
        rng,
      );
      return {
        question: applyCrit(makeRootQuestion(opts.id, r, ddaTier, opts.isMobile, { isWeak: true })),
        key: `${r.key.toLowerCase()}:${r.glyph}`,
      };
    }
  }

  const effectiveTrack: ArenaTrack = opts.data.track === "phrases" ? "chars" : opts.data.track;

  // Chars track: Lv.4 (15%) and Lv.5 (25%) blend in everyday advanced chars from articles/phrases
  if (
    effectiveTrack === "chars" &&
    spec.dailyAdvancedRate > 0 &&
    built.dailyAdvancedChars.length > 0 &&
    rng() < spec.dailyAdvancedRate
  ) {
    const item = pickFromList(built.dailyAdvancedChars, (c) => c.c, recent, rng);
    return {
      question: applyCrit(
        makeCharQuestion(opts.id, item, opts.data.reps, {
          track: "chars",
          ddaTier,
          isMobile: opts.isMobile,
          isShort: false,
          isBossUlt: false,
          isDailyAdvanced: true,
        }),
      ),
      key: item.c,
    };
  }

  const item =
    effectiveTrack === "weak"
      ? pickWeighted(
          built.chars,
          (c) => c.c,
          (c) => 1 + (missChars[c.c] ?? 0) * 4 + ((slowChars[c.c] ?? 0) > 0 ? 1.2 : 0),
          recent,
          rng,
        )
      : effectiveTrack === "short" && ddaTier === 5
      ? pickWeighted(
          built.chars,
          (c) => c.c,
          (c) => (shortCodesOf(c).some((s) => s.length === 2) ? 2.5 : 1.0),
          recent,
          rng,
        )
      : effectiveTrack === "chars" && ddaTier >= 3
        ? pickWeighted(
            built.chars,
            (c) => c.c,
            (c) => {
              const score = scoreCharDifficulty(c);
              let w = 1.0;
              if (ddaTier === 3 && score >= 5.5) w = 2.2;
              else if (ddaTier === 4) {
                if (!isShortCodeChar(c) && c.k.length === 1) w = 3.0;
                else if (score >= 6.0) w = 2.4;
              } else if (ddaTier === 5) {
                w = 1.0 + Math.max(0, score - 5.0) * 0.6;
              }
              if ((slowChars[c.c] ?? 0) > 0) w += 1.6;
              if ((missChars[c.c] ?? 0) > 0) w += 1.8;
              return w;
            },
            recent,
            rng,
          )
        : pickFromList(built.chars, (c) => c.c, recent, rng);

  const isShort =
    effectiveTrack === "short" &&
    (trueShortCodes(item).length > 0 || (item.k.length > 0 && item.k.every((c) => c.length === 2)));
  return {
    question: applyCrit(
      makeCharQuestion(opts.id, item, opts.data.reps, {
        track: effectiveTrack,
        ddaTier,
        isMobile: opts.isMobile,
        isShort,
        isBossUlt: false,
      }),
    ),
    key: item.c,
  };
}

function perfScoreFromNormMs(normMs: number): number {
  if (normMs <= 900) return 98;
  if (normMs <= 1300) return 98 - ((normMs - 900) / 400) * 12;
  if (normMs <= 1900) return 86 - ((normMs - 1300) / 600) * 18;
  if (normMs <= 2800) return 68 - ((normMs - 1900) / 900) * 20;
  if (normMs <= 4200) return 48 - ((normMs - 2800) / 1400) * 20;
  if (normMs <= 6000) return 28 - ((normMs - 4200) / 1800) * 16;
  return 12;
}

function pruneSlowChars(map: Record<string, number>): Record<string, number> {
  const entries = Object.entries(map).filter(([k, v]) => isSafeCharKey(k) && v > 0);
  if (entries.length <= SLOW_CHARS_LIMIT) {
    const out: Record<string, number> = {};
    for (const [k, v] of entries) out[k] = Math.min(5, Math.round(v));
    return out;
  }
  entries.sort((a, b) => b[1] - a[1]);
  const out: Record<string, number> = {};
  for (const [k, v] of entries.slice(0, SLOW_CHARS_LIMIT)) out[k] = Math.min(5, Math.round(v));
  return out;
}

function updateSlowChars(
  prev: Record<string, number>,
  ch: string | undefined,
  correct: boolean,
  elapsedMs: number,
  isBossUlt?: boolean,
): Record<string, number> {
  if (!ch || isBossUlt || !isSafeCharKey(ch)) return prev;
  const cur = prev[ch] ?? 0;
  let nextVal = cur;
  if (!correct) {
    nextVal = Math.min(5, cur + 2);
  } else if (elapsedMs > 2500) {
    nextVal = Math.min(5, cur + 1);
  } else if (elapsedMs <= 1600 && cur > 0) {
    nextVal = Math.max(0, cur - 1);
  } else {
    return prev;
  }
  if (nextVal === cur) return prev;
  const next = { ...prev };
  if (nextVal <= 0) delete next[ch];
  else next[ch] = nextVal;
  return pruneSlowChars(next);
}

function resolveTierUp(score: number, currentTier: ArenaDdaTier, allowMultiJump: boolean): ArenaDdaTier {
  let tier: ArenaDdaTier = currentTier;
  if (allowMultiJump) {
    while (tier < 5 && score >= DDA_UP_THRESHOLDS[tier as Exclude<ArenaDdaTier, 5>]) {
      tier = (tier + 1) as ArenaDdaTier;
    }
    return tier;
  }
  if (tier < 5 && score >= DDA_UP_THRESHOLDS[tier as Exclude<ArenaDdaTier, 5>]) {
    return (tier + 1) as ArenaDdaTier;
  }
  return tier;
}

function updateArenaDda(
  prev: ArenaDdaState,
  q: ArenaQuestion,
  ok: boolean,
  elapsedMs: number,
  usedShort: boolean,
  isMobile: boolean,
): { dda: ArenaDdaState; changed?: { from: ArenaDdaTier; to: ArenaDdaTier } } {
  const nextSlowChars = updateSlowChars(prev.slowChars, q.sourceChar, ok, elapsedMs, q.isBossUlt);
  if (prev.mode !== "auto" || q.isBossUlt) {
    return { dda: { ...prev, slowChars: nextSlowChars } };
  }

  if (ok) {
    const mobileAdj = isMobile ? elapsedMs * 0.78 : elapsedMs;
    const normMs = mobileAdj * (q.sourceRootKey ? 1.35 : 1.0);
    const perfScore = Math.min(100, perfScoreFromNormMs(normMs) + (usedShort ? 6 : 0));
    const fastStreak = normMs <= 1350 ? prev.fastStreak + 1 : 0;
    const isFastJump = fastStreak >= 4 && perfScore > prev.skillScore + 18;
    const alpha = isFastJump ? 0.55 : 0.22;
    const nextScore = Math.max(0, Math.min(100, Math.round((prev.skillScore + alpha * (perfScore - prev.skillScore)) * 10) / 10));
    const nextTier = resolveTierUp(nextScore, prev.tier, isFastJump);
    const changed = nextTier !== prev.tier ? { from: prev.tier, to: nextTier } : undefined;
    return {
      dda: {
        ...prev,
        tier: nextTier,
        skillScore: nextScore,
        fastStreak: isFastJump ? 0 : fastStreak,
        missStreak: 0,
        slowChars: nextSlowChars,
      },
      changed,
    };
  }

  // Miss / timeout relief
  const missStreak = prev.missStreak + 1;
  let nextScore = prev.skillScore + 0.24 * (8 - prev.skillScore);
  if (missStreak >= 2) nextScore -= 8;
  nextScore = Math.max(0, Math.min(100, Math.round(nextScore * 10) / 10));

  let nextTier = prev.tier;
  if (nextTier > 1 && nextScore < DDA_DOWN_THRESHOLDS[nextTier as Exclude<ArenaDdaTier, 1>]) {
    nextTier = (nextTier - 1) as ArenaDdaTier;
  }
  const changed = nextTier !== prev.tier ? { from: prev.tier, to: nextTier } : undefined;
  return {
    dda: {
      ...prev,
      tier: nextTier,
      skillScore: nextScore,
      fastStreak: 0,
      missStreak: changed ? 0 : missStreak,
      slowChars: nextSlowChars,
    },
    changed,
  };
}

let nextEventSeq = 1;

function applyKillMult(rawKills: number, tier: ArenaDdaTier): number {
  return Math.round(rawKills * ARENA_DDA_TIERS[tier].killMult);
}

type BuildModifierResult = {
  kills: number;
  extraUltGain: number;
  shieldGain: number;
  nextClassCounter: number;
  feverActive: boolean;
  feverTriggered: boolean;
  passiveTriggered?: string;
  extraBurst: boolean;
};

function getFeverThreshold(state: ArenaState): number {
  return state.ruleMode === "zen" && (state.relics?.life_chalice ?? 0) > 0
    ? ARENA_TUNING.FEVER_COMBO_CHALICE
    : ARENA_TUNING.FEVER_COMBO;
}

function applyBuildModifiers(
  prev: ArenaState,
  opts: {
    baseKills: number;
    nextCombo: number;
    isCrit: boolean;
    skillTier: ArenaSkillTier;
    isElite?: boolean;
    isUlt?: boolean;
    isBossHit?: boolean;
    phraseCompleted?: boolean;
    usedShort?: boolean;
  },
): BuildModifierResult {
  let kills = opts.baseKills;
  if (opts.isElite) {
    kills += ARENA_TUNING.ELITE_BONUS_KILLS;
  }

  let mult = 1;
  let extraUltGain = 0;
  let shieldGain = 0;
  let nextClassCounter = prev.classCounter;
  let extraBurst = false;
  const triggers: string[] = [];

  // Fever awakening
  const feverThreshold = getFeverThreshold(prev);
  const feverActive = opts.nextCombo >= feverThreshold;
  const feverTriggered = !prev.feverActive && feverActive;
  if (feverActive) {
    mult *= ARENA_TUNING.FEVER_KILL_MULT;
  }

  // Class passives
  if (prev.heroClass === "knight") {
    if (
      opts.nextCombo > 0 &&
      opts.nextCombo % ARENA_TUNING.KNIGHT_SHIELD_COMBO === 0 &&
      prev.shieldCharges < ARENA_TUNING.MAX_SHIELDS
    ) {
      shieldGain += 1;
      triggers.push("🛡️ 凝結聖光護盾");
    }
    if (prev.ruleMode === "zen" && prev.shieldCharges >= ARENA_TUNING.MAX_SHIELDS) {
      mult *= 1.15;
    }
  } else if (prev.heroClass === "mage") {
    const chargesMage =
      opts.isCrit || opts.skillTier === "iaido" || opts.skillTier === "arcane" || opts.phraseCompleted;
    if (opts.phraseCompleted) {
      mult *= 1.35;
      extraUltGain += 1;
      extraBurst = true;
      triggers.push("✨ 奧術雙連爆");
      nextClassCounter = 0;
    } else if (chargesMage) {
      nextClassCounter = prev.classCounter + 1;
      if (nextClassCounter >= 2) {
        nextClassCounter = 0;
        mult *= 1.35;
        extraUltGain += 1;
        extraBurst = true;
        triggers.push("✨ 奧術雙連爆");
      }
    }
  } else if (prev.heroClass === "barbarian") {
    const rampSteps = Math.min(5, Math.floor(opts.nextCombo / 5));
    if (rampSteps > 0) {
      mult *= 1 + rampSteps * 0.08;
    }
    const enraged =
      (prev.ruleMode === "arcade" && prev.hearts <= 1) ||
      (prev.ruleMode === "zen" && opts.nextCombo >= 15);
    if (enraged) {
      mult *= 1.25;
      triggers.push("🔥 血怒狂擊");
    }
  } else if (prev.heroClass === "rogue") {
    if (opts.isCrit) {
      nextClassCounter = prev.classCounter + 1;
      if (nextClassCounter >= 3) {
        nextClassCounter = 0;
        mult *= 1.25;
        extraUltGain += 1;
        extraBurst = true;
        triggers.push("🗡️ 影襲追擊");
      }
    }
  }

  // Relics
  const r = prev.relics ?? {};
  const killPowerStacks = r.kill_power ?? 0;
  if (killPowerStacks > 0) {
    mult *= 1 + killPowerStacks * 0.25;
  }
  const iaidoStacks = r.iaido_mastery ?? 0;
  if (iaidoStacks > 0 && (opts.skillTier === "iaido" || opts.usedShort)) {
    mult *= 1 + iaidoStacks * 0.4;
    extraUltGain += iaidoStacks;
  }
  const arcaneStacks = r.arcane_echo ?? 0;
  if (arcaneStacks > 0 && (opts.skillTier === "arcane" || opts.isUlt || opts.phraseCompleted)) {
    mult *= 1 + arcaneStacks * 0.4;
  }
  const hammerStacks = r.boss_breaker ?? 0;
  if (hammerStacks >= 2 && opts.isBossHit) {
    mult *= 1.2;
  }
  const ultCrystalStacks = r.ult_charge ?? 0;
  if (ultCrystalStacks >= 3) {
    extraUltGain += 1;
  } else if (ultCrystalStacks === 2 && opts.isCrit) {
    extraUltGain += 1;
  } else if (ultCrystalStacks === 1 && opts.isCrit && opts.nextCombo % 2 === 0) {
    extraUltGain += 1;
  }
  const aegisStacks = r.aegis_shield ?? 0;
  if (
    aegisStacks > 0 &&
    shieldGain === 0 &&
    opts.nextCombo > 0 &&
    opts.nextCombo % ARENA_TUNING.RELIC_SHIELD_COMBO === 0 &&
    prev.shieldCharges < ARENA_TUNING.MAX_SHIELDS
  ) {
    shieldGain += 1;
    triggers.push("🛡️ 盾紋補盾");
  }

  return {
    kills: Math.round(kills * mult),
    extraUltGain,
    shieldGain,
    nextClassCounter,
    feverActive,
    feverTriggered,
    passiveTriggered: triggers.length > 0 ? triggers.join(" · ") : undefined,
    extraBurst,
  };
}

export function resolveArenaAnswer(
  prev: ArenaState,
  q: ArenaQuestion,
  rawInput: string,
  elapsedMs: number,
  opts?: { isMobile?: boolean; rng?: () => number },
): ArenaResolution {
  const isMobile = Boolean(opts?.isMobile);
  const code = rawInput.trim().toLowerCase();
  const isCorrect =
    code.length > 0 && (q.codes.includes(code) || (q.selectCodes?.includes(code) ?? false));

  if (!isCorrect) {
    return applyArenaFailure(
      prev,
      q,
      "bad",
      code ? `未命中（正解 ${q.displayCode}）` : `請輸入字碼（正解 ${q.displayCode}）`,
      elapsedMs,
      isMobile,
    );
  }

  const isCrit = elapsedMs <= q.critWindowMs;
  const nextAnswered = prev.answered + 1;
  const nextCorrect = prev.correct + 1;
  const nextCombo = prev.combo + 1;
  const nextMaxCombo = Math.max(prev.maxCombo, nextCombo);
  const nextCritCount = prev.critCount + (isCrit ? 1 : 0);

  // 1. Boss Battle (3-segment shield break; supports mid-phrase step on Raid Step 2)
  if (q.isBossUlt) {
    // Mid-phrase charge step during Raid Boss Step 2
    if (q.phraseChars && q.phraseChars.length > 0 && (q.phraseIndex ?? 0) < q.phraseChars.length - 1) {
      const nextIdx = (q.phraseIndex ?? 0) + 1;
      const total = q.phraseChars.length;
      const nextChar = q.phraseChars[nextIdx];
      const usedShort = Boolean(q.shortCodes && q.shortCodes.includes(code));
      const baseKills = applyKillMult(
        (isCrit ? ARENA_TUNING.PHRASE_STEP_CRIT_KILLS : ARENA_TUNING.PHRASE_STEP_KILLS) +
          (usedShort ? ARENA_TUNING.PHRASE_SHORT_BONUS_KILLS : 0),
        prev.dda.tier,
      );
      const mods = applyBuildModifiers(prev, {
        baseKills,
        nextCombo,
        isCrit,
        skillTier: "arcane",
        usedShort,
        isBossHit: true,
      });
      const nextKills = prev.totalKills + mods.kills;
      const nextLevel = 1 + Math.floor(nextKills / ARENA_TUNING.KILLS_PER_LEVEL);
      const levelUp = nextLevel > prev.level;
      const label = `魔王壓制蓄力 ${nextIdx}/${total}${isCrit ? "（疾風）" : ""} +${mods.kills} 體`;
      const nextQuestion: ArenaQuestion = {
        ...q,
        prompt: nextChar.ch,
        subLabel:
          q.bossStep === 3
            ? `👑 3/${prev.bossMaxHp} 必殺 · 成語蓄力 ${nextIdx + 1}/${total}（免扣心）`
            : q.bossStep === 1
              ? `👑 1/${prev.bossMaxHp} 破甲 · 詞彙蓄力 ${nextIdx + 1}/${total}（免扣心）`
              : `👑 ${q.bossStep ?? 2}/${prev.bossMaxHp} 壓制 · 詞彙蓄力 ${nextIdx + 1}/${total}（免扣心）`,
        codes: nextChar.codes,
        selectCodes: nextChar.selectCodes,
        shortCodes: nextChar.shortCodes,
        displayCode: nextChar.displayCode,
        hintText: nextChar.hintText,
        sourceChar: nextChar.ch,
        phraseIndex: nextIdx,
      };
      return {
        state: {
          ...prev,
          totalKills: nextKills,
          level: nextLevel,
          combo: nextCombo,
          maxCombo: nextMaxCombo,
          feverActive: mods.feverActive,
          shieldCharges: Math.min(ARENA_TUNING.MAX_SHIELDS, prev.shieldCharges + mods.shieldGain),
          classCounter: mods.nextClassCounter,
          answered: nextAnswered,
          correct: nextCorrect,
          critCount: nextCritCount,
          lastFeedback: label,
          lastVerdict: isCrit ? "crit" : "ok",
        },
        ok: true,
        isCrit,
        isUlt: false,
        usedShort,
        usedFullOnShort: false,
        shortUpgraded: usedShort,
        skillTier: "arcane",
        attackKind: "phrase-step",
        skillName: "壓制蓄力",
        killsGained: mods.kills,
        phraseCompleted: false,
        phraseStep: { index: nextIdx, total, ch: nextChar.ch },
        nextQuestion,
        feverTriggered: mods.feverTriggered,
        passiveTriggered: mods.passiveTriggered,
        extraBurst: mods.extraBurst,
        event: {
          id: nextEventSeq++,
          type: isCrit ? "crit" : "hit",
          kills: mods.kills,
          combo: nextCombo,
          isShort: usedShort,
          skillTier: "arcane",
          attackKind: "phrase-step",
          skillName: "壓制蓄力",
          chargeRatio: nextIdx / total,
          label,
        },
        levelUp,
        bossSpawned: false,
      };
    }

    const curMaxHp = Math.max(1, prev.bossMaxHp || ARENA_TUNING.BOSS_MAX_HP);
    const curHp = prev.bossHp > 0 ? prev.bossHp : curMaxHp;
    const bossBreakerStacks = prev.relics?.boss_breaker ?? 0;
    const damage = bossBreakerStacks > 0 && isCrit ? 2 : 1;
    const nextBossHp = Math.max(0, curHp - damage);
    const usedShort = Boolean(q.shortCodes && q.shortCodes.includes(code));

    if (nextBossHp > 0) {
      const baseKills = applyKillMult(
        isCrit ? ARENA_TUNING.BOSS_BREAK_CRIT_KILLS : ARENA_TUNING.BOSS_BREAK_BASE_KILLS,
        prev.dda.tier,
      );
      const mods = applyBuildModifiers(prev, {
        baseKills,
        nextCombo,
        isCrit,
        skillTier: q.phraseChars ? "arcane" : "heavy",
        isBossHit: true,
        phraseCompleted: Boolean(q.phraseChars),
        usedShort,
      });
      const nextKills = prev.totalKills + mods.kills;
      const nextLevel = 1 + Math.floor(nextKills / ARENA_TUNING.KILLS_PER_LEVEL);
      const levelUp = nextLevel > prev.level;
      const parts = [
        `⚔️ 破盾 -${damage}！${prev.bossName} 剩餘 ${nextBossHp}/${curMaxHp} · 擊破 ${mods.kills} 體`,
      ];
      if (damage >= 2) parts.push("重錘雙倍破盾");
      if (mods.passiveTriggered) parts.push(mods.passiveTriggered);
      if (levelUp) parts.push(`升級 Lv.${nextLevel}！`);
      const label = parts.join(" · ");
      const nextState: ArenaState = {
        ...prev,
        totalKills: nextKills,
        level: nextLevel,
        combo: nextCombo,
        maxCombo: nextMaxCombo,
        bossActive: true,
        bossHp: nextBossHp,
        bossMaxHp: curMaxHp,
        feverActive: mods.feverActive,
        shieldCharges: Math.min(ARENA_TUNING.MAX_SHIELDS, prev.shieldCharges + mods.shieldGain),
        classCounter: mods.nextClassCounter,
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
        usedFullOnShort: false,
        shortUpgraded: usedShort,
        skillTier: q.phraseChars ? "arcane" : "heavy",
        attackKind: "boss-break",
        skillName: damage >= 2 ? "重錘破盾" : "破盾斬",
        killsGained: mods.kills,
        phraseCompleted: q.phraseChars ? true : undefined,
        bossHit: { remainingHp: nextBossHp, maxHp: curMaxHp, damage },
        feverTriggered: mods.feverTriggered,
        passiveTriggered: mods.passiveTriggered,
        extraBurst: mods.extraBurst,
        event: {
          id: nextEventSeq++,
          type: isCrit ? "crit" : "hit",
          kills: mods.kills,
          combo: nextCombo,
          skillTier: q.phraseChars ? "arcane" : "heavy",
          attackKind: "boss-break",
          skillName: damage >= 2 ? "重錘破盾" : "破盾斬",
          label,
        },
        levelUp,
        bossSpawned: false,
      };
    }

    // Boss HP reached 0: Ultimate Kill + Flag + Zone Transition + Relic Draft!
    const tierSpec = ARENA_SKILL_TIERS.ult;
    const rawKills = isCrit ? tierSpec.critKills : tierSpec.baseKills;
    const baseKills = applyKillMult(rawKills, prev.dda.tier);
    const mods = applyBuildModifiers(prev, {
      baseKills,
      nextCombo,
      isCrit,
      skillTier: "ult",
      isUlt: true,
      isBossHit: true,
      usedShort,
    });
    const nextKills = prev.totalKills + mods.kills;
    const nextLevel = 1 + Math.floor(nextKills / ARENA_TUNING.KILLS_PER_LEVEL);
    const levelUp = nextLevel > prev.level;
    const nextFlags = prev.flags + 1;
    const nextZone = zoneForIndex(prev.skin, nextFlags);
    const flagName = flagNameForIndex(prev.skin, nextFlags - 1);
    const relicDraft = drawRelicChoices(prev.relics, opts?.rng);
    const parts = [
      isCrit
        ? `必殺爆擊！擊破 ${mods.kills} 體 · 討伐 ${prev.bossName} · 奪得「${flagName}」旗！`
        : `必殺發動！擊破 ${mods.kills} 體 · 討伐 ${prev.bossName} · 奪得「${flagName}」旗！`,
      `進入「${nextZone.icon} ${nextZone.name}」`,
    ];
    if (mods.passiveTriggered) parts.push(mods.passiveTriggered);
    const label = parts.join(" · ");
    const nextState: ArenaState = {
      ...prev,
      totalKills: nextKills,
      level: nextLevel,
      combo: nextCombo,
      maxCombo: nextMaxCombo,
      ultCharge: 0,
      bossActive: false,
      bossHp: 0,
      bossMaxHp: curMaxHp,
      bossName: bossNameForCycle(prev.skin, nextFlags),
      flags: nextFlags,
      zoneIndex: nextZone.index,
      feverActive: mods.feverActive,
      shieldCharges: Math.min(ARENA_TUNING.MAX_SHIELDS, prev.shieldCharges + mods.shieldGain),
      classCounter: mods.nextClassCounter,
      pendingRelicChoices: relicDraft,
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
      usedShort,
      usedFullOnShort: false,
      shortUpgraded: false,
      skillTier: "ult",
      attackKind: "ult",
      skillName: tierSpec.name,
      killsGained: mods.kills,
      zoneChanged: nextZone,
      relicDraft,
      feverTriggered: mods.feverTriggered,
      passiveTriggered: mods.passiveTriggered,
      extraBurst: mods.extraBurst,
      event: {
        id: nextEventSeq++,
        type: "ult",
        kills: mods.kills,
        combo: nextCombo,
        skillTier: "ult",
        attackKind: "ult",
        skillName: tierSpec.name,
        label,
      },
      levelUp,
      bossSpawned: false,
    };
  }

  // 2. Phrase Chain (奧義蓄力 → 完詞引爆 3.0× / 3.5×)
  if (q.phraseChars && q.phraseChars.length > 0) {
    const idx = q.phraseIndex ?? 0;
    const total = q.phraseChars.length;
    const usedShort = Boolean(q.shortCodes && q.shortCodes.includes(code));
    const ddaRes = updateArenaDda(prev.dda, q, true, elapsedMs, usedShort, isMobile);

    if (idx < total - 1) {
      const nextIdx = idx + 1;
      const nextChar = q.phraseChars[nextIdx];
      const chargeRatio = nextIdx / total;
      const rawKills =
        (isCrit ? ARENA_TUNING.PHRASE_STEP_CRIT_KILLS : ARENA_TUNING.PHRASE_STEP_KILLS) +
        (usedShort ? ARENA_TUNING.PHRASE_SHORT_BONUS_KILLS : 0);
      const baseKills = applyKillMult(rawKills, prev.dda.tier);
      const mods = applyBuildModifiers(prev, {
        baseKills,
        nextCombo,
        isCrit,
        skillTier: "arcane",
        usedShort,
      });
      const nextKills = prev.totalKills + mods.kills;
      const nextLevel = 1 + Math.floor(nextKills / ARENA_TUNING.KILLS_PER_LEVEL);
      const levelUp = nextLevel > prev.level;
      const parts = [
        `奧義蓄力 ${nextIdx}/${total}${isCrit ? "（疾風）" : ""} +${mods.kills} 體`,
      ];
      if (usedShort) parts.push("簡碼加碼");
      if (mods.passiveTriggered) parts.push(mods.passiveTriggered);
      if (levelUp) parts.push(`升級 Lv.${nextLevel}！`);
      const label = parts.join(" · ");

      const nextTierSpec = ARENA_DDA_TIERS[ddaRes.dda.tier];
      const baseCritMs = isMobile ? nextTierSpec.critMobileMs : nextTierSpec.critDesktopMs;
      const timeLimitMs = isMobile ? nextTierSpec.phraseTimeMobileMs : nextTierSpec.phraseTimeDesktopMs;
      const nextQuestion: ArenaQuestion = {
        ...q,
        ddaTier: ddaRes.dda.tier,
        timeLimitMs,
        critWindowMs: getEffectiveCritWindowMs(baseCritMs, timeLimitMs, {
          skin: prev.skin,
          heroClass: prev.heroClass,
          relics: prev.relics,
        }),
        prompt: nextChar.ch,
        subLabel: makePhraseSubLabel(nextIdx, total, q.phraseCatLabel ?? "詞彙"),
        codes: nextChar.codes,
        selectCodes: nextChar.selectCodes,
        shortCodes: nextChar.shortCodes,
        displayCode: nextChar.displayCode,
        hintText: nextChar.hintText,
        sourceChar: nextChar.ch,
        phraseIndex: nextIdx,
      };

      const nextState: ArenaState = {
        ...prev,
        dda: ddaRes.dda,
        totalKills: nextKills,
        level: nextLevel,
        combo: nextCombo,
        maxCombo: nextMaxCombo,
        feverActive: mods.feverActive,
        shieldCharges: Math.min(ARENA_TUNING.MAX_SHIELDS, prev.shieldCharges + mods.shieldGain),
        classCounter: mods.nextClassCounter,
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
        usedFullOnShort: false,
        shortUpgraded: usedShort,
        skillTier: "arcane",
        attackKind: "phrase-step",
        skillName: "奧義蓄力",
        killsGained: mods.kills,
        phraseCompleted: false,
        phraseStep: { index: nextIdx, total, ch: nextChar.ch },
        nextQuestion,
        ddaChanged: ddaRes.changed,
        feverTriggered: mods.feverTriggered,
        passiveTriggered: mods.passiveTriggered,
        extraBurst: mods.extraBurst,
        event: {
          id: nextEventSeq++,
          type: isCrit ? "crit" : "hit",
          kills: mods.kills,
          combo: nextCombo,
          isShort: usedShort,
          skillTier: "arcane",
          attackKind: "phrase-step",
          skillName: "奧義蓄力",
          chargeRatio,
          label,
        },
        levelUp,
        bossSpawned: false,
      };
    }

    // Final character completes the phrase and unleashes Arcane Finisher
    const isLongPhrase = total >= 3;
    const skillName = isLongPhrase ? "絕世奧義" : "奧義連攜";
    const baseArcane = isLongPhrase
      ? isCrit
        ? ARENA_TUNING.PHRASE_LONG_CRIT_KILLS
        : ARENA_TUNING.PHRASE_LONG_KILLS
      : isCrit
        ? ARENA_SKILL_TIERS.arcane.critKills
        : ARENA_SKILL_TIERS.arcane.baseKills;
    const shortBonus = usedShort ? (isLongPhrase ? 6 : 4) : 0;
    const baseKills = applyKillMult(baseArcane + shortBonus, prev.dda.tier);
    const mods = applyBuildModifiers(prev, {
      baseKills,
      nextCombo,
      isCrit,
      skillTier: "arcane",
      phraseCompleted: true,
      usedShort,
    });
    const ultGain =
      (isLongPhrase ? ARENA_TUNING.PHRASE_LONG_ULT_GAIN : ARENA_SKILL_TIERS.arcane.ultGain) +
      mods.extraUltGain;
    const nextCharge = Math.min(prev.ultTarget, prev.ultCharge + ultGain);
    const bossSpawned = !prev.bossActive && nextCharge >= prev.ultTarget;
    const nextKills = prev.totalKills + mods.kills;
    const nextLevel = 1 + Math.floor(nextKills / ARENA_TUNING.KILLS_PER_LEVEL);
    const levelUp = nextLevel > prev.level;

    const parts = [
      `🌟 ${skillName}「${q.phraseText ?? q.prompt}」！${isCrit ? "爆擊" : ""}擊破 ${mods.kills} 體`,
    ];
    if (usedShort) parts.push("簡碼加碼");
    if (mods.passiveTriggered) parts.push(mods.passiveTriggered);
    if (bossSpawned) parts.push(`👑 ${prev.bossName} 現身！`);
    else if (levelUp) parts.push(`升級 Lv.${nextLevel}！`);
    const label = parts.join(" · ");

    const nextState: ArenaState = {
      ...prev,
      dda: ddaRes.dda,
      totalKills: nextKills,
      level: nextLevel,
      combo: nextCombo,
      maxCombo: nextMaxCombo,
      ultCharge: nextCharge,
      bossActive: prev.bossActive || bossSpawned,
      bossHp: bossSpawned ? prev.bossMaxHp : prev.bossHp,
      feverActive: mods.feverActive,
      shieldCharges: Math.min(ARENA_TUNING.MAX_SHIELDS, prev.shieldCharges + mods.shieldGain),
      classCounter: mods.nextClassCounter,
      raidStep: prev.track === "raid" ? prev.raidStep + 1 : prev.raidStep,
      answered: nextAnswered,
      correct: nextCorrect,
      critCount: nextCritCount,
      lastFeedback: label,
      lastVerdict: "crit",
    };

    return {
      state: nextState,
      ok: true,
      isCrit,
      isUlt: false,
      usedShort,
      usedFullOnShort: false,
      shortUpgraded: usedShort,
      skillTier: "arcane",
      attackKind: "arcane",
      skillName,
      killsGained: mods.kills,
      phraseCompleted: true,
      phraseStep: { index: total, total, ch: q.prompt },
      ddaChanged: ddaRes.changed,
      feverTriggered: mods.feverTriggered,
      passiveTriggered: mods.passiveTriggered,
      extraBurst: mods.extraBurst,
      event: {
        id: nextEventSeq++,
        type: "crit",
        kills: mods.kills,
        combo: nextCombo,
        isShort: usedShort,
        skillTier: "arcane",
        attackKind: "arcane",
        skillName,
        chargeRatio: 1,
        label,
      },
      levelUp,
      bossSpawned,
    };
  }

  // 3. Single-key / Single-char skill tiers
  const hasShortCodes = Boolean(q.shortCodes && q.shortCodes.length > 0);
  const hitShortCode = Boolean(hasShortCodes && q.shortCodes!.includes(code));
  const usedShort = hitShortCode;
  const usedFullOnShort = Boolean(q.isShort && !hitShortCode);
  let shortUpgraded = false;
  let skillTier: ArenaSkillTier;

  if (q.raidRole === "elite" || q.track === "short") {
    skillTier = usedShort ? "iaido" : "heavy";
  } else if (q.raidRole === "weak") {
    skillTier = hitShortCode ? "iaido" : "purify";
    shortUpgraded = hitShortCode;
  } else if ((q.track === "chars" || q.track === "weak" || q.track === "raid") && hitShortCode) {
    skillTier = "iaido";
    shortUpgraded = true;
  } else if (q.track === "roots") {
    skillTier = "basic";
  } else if (q.track === "weak") {
    skillTier = "purify";
  } else {
    skillTier = "heavy";
  }

  const ddaRes = updateArenaDda(prev.dda, q, true, elapsedMs, usedShort, isMobile);
  const spec = ARENA_SKILL_TIERS[skillTier];
  const rawKills = isCrit ? spec.critKills : spec.baseKills;
  const baseKills = applyKillMult(rawKills, prev.dda.tier);
  const mods = applyBuildModifiers(prev, {
    baseKills,
    nextCombo,
    isCrit,
    skillTier,
    isElite: q.isElite,
    usedShort,
  });
  const ultGain = spec.ultGain + mods.extraUltGain;
  const nextCharge = Math.min(prev.ultTarget, prev.ultCharge + ultGain);
  const bossSpawned = !prev.bossActive && nextCharge >= prev.ultTarget;
  const nextKills = prev.totalKills + mods.kills;
  const nextLevel = 1 + Math.floor(nextKills / ARENA_TUNING.KILLS_PER_LEVEL);
  const levelUp = nextLevel > prev.level;

  const feedbackParts: string[] = [];
  feedbackParts.push(
    `${spec.icon} ${q.isElite ? "菁英破綻・" : ""}${spec.name}${isCrit ? "爆擊" : ""}！擊破 ${mods.kills} 體`,
  );
  if (shortUpgraded) {
    feedbackParts.push("⚡ 簡碼觸發居合瞬斬！雙倍集氣");
  } else if (usedShort && (q.track === "short" || q.raidRole === "elite")) {
    feedbackParts.push("簡碼雙倍集氣");
  } else if (usedFullOnShort && q.shortCodes?.[0]) {
    feedbackParts.push(`提示：簡碼 ${up(q.shortCodes[0])} 更猛`);
  }
  if (mods.passiveTriggered) feedbackParts.push(mods.passiveTriggered);
  if (bossSpawned) feedbackParts.push(`👑 ${prev.bossName} 現身！`);
  else if (levelUp) feedbackParts.push(`升級 Lv.${nextLevel}！`);

  const label = feedbackParts.join(" · ");
  const nextState: ArenaState = {
    ...prev,
    dda: ddaRes.dda,
    totalKills: nextKills,
    level: nextLevel,
    combo: nextCombo,
    maxCombo: nextMaxCombo,
    ultCharge: nextCharge,
    bossActive: prev.bossActive || bossSpawned,
    bossHp: bossSpawned ? prev.bossMaxHp : prev.bossHp,
    feverActive: mods.feverActive,
    shieldCharges: Math.min(ARENA_TUNING.MAX_SHIELDS, prev.shieldCharges + mods.shieldGain),
    classCounter: mods.nextClassCounter,
    raidStep: prev.track === "raid" ? prev.raidStep + 1 : prev.raidStep,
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
    shortUpgraded,
    skillTier,
    attackKind: skillTier,
    skillName: spec.name,
    killsGained: mods.kills,
    ddaChanged: ddaRes.changed,
    feverTriggered: mods.feverTriggered,
    passiveTriggered: mods.passiveTriggered,
    extraBurst: mods.extraBurst,
    event: {
      id: nextEventSeq++,
      type: isCrit ? "crit" : "hit",
      kills: mods.kills,
      combo: nextCombo,
      isShort: usedShort,
      skillTier,
      attackKind: skillTier,
      skillName: spec.name,
      label,
    },
    levelUp,
    bossSpawned,
  };
}

function bossRetainedCharge(prev: ArenaState): number {
  const maxHp = Math.max(1, prev.bossMaxHp || ARENA_TUNING.BOSS_MAX_HP);
  const broken = prev.bossHp > 0 ? Math.max(0, maxHp - prev.bossHp) : 0;
  return Math.min(prev.ultTarget - 1, Math.floor(prev.ultTarget / 2) + broken * 2);
}

function applyArenaFailure(
  prev: ArenaState,
  q: ArenaQuestion,
  verdict: "bad" | "timeout",
  reason: string,
  elapsedMs: number,
  isMobile: boolean,
): ArenaResolution {
  const nextAnswered = prev.answered + 1;
  if (q.isBossUlt) {
    const keepCharge = bossRetainedCharge(prev);
    const label = `${reason}（魔王題免扣心，保留 ${keepCharge}/${prev.ultTarget} 能量）`;
    return {
      state: {
        ...prev,
        combo: 0,
        feverActive: false,
        ultCharge: keepCharge,
        bossActive: false,
        bossHp: 0,
        answered: nextAnswered,
        lastFeedback: label,
        lastVerdict: verdict,
      },
      ok: false,
      isCrit: false,
      isUlt: false,
      usedShort: false,
      usedFullOnShort: false,
      shortUpgraded: false,
      skillTier: q.baseSkillTier,
      attackKind: q.baseSkillTier,
      skillName: ARENA_SKILL_TIERS[q.baseSkillTier].name,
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

  const ddaRes = updateArenaDda(prev.dda, q, false, elapsedMs, false, isMobile);
  if (prev.ruleMode === "arcade" && prev.shieldCharges > 0) {
    const nextCombo = Math.floor(prev.combo / 2);
    const nextFever = nextCombo >= getFeverThreshold(prev);
    const label = `${reason} · 🛡️ 聖光護盾抵擋扣心（保留 ${nextCombo} 連斬）`;
    return {
      state: {
        ...prev,
        dda: ddaRes.dda,
        shieldCharges: prev.shieldCharges - 1,
        combo: nextCombo,
        feverActive: nextFever,
        answered: nextAnswered,
        lastFeedback: label,
        lastVerdict: verdict,
      },
      ok: false,
      isCrit: false,
      isUlt: false,
      usedShort: false,
      usedFullOnShort: false,
      shortUpgraded: false,
      skillTier: q.baseSkillTier,
      attackKind: q.baseSkillTier,
      skillName: ARENA_SKILL_TIERS[q.baseSkillTier].name,
      killsGained: 0,
      shieldBlocked: true,
      ddaChanged: ddaRes.changed,
      event: {
        id: nextEventSeq++,
        type: "miss",
        kills: 0,
        combo: nextCombo,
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
      dda: ddaRes.dda,
      phase: isOver ? "gameover" : prev.phase,
      hearts: nextHearts,
      combo: 0,
      feverActive: false,
      answered: nextAnswered,
      lastFeedback: label,
      lastVerdict: verdict,
    },
    ok: false,
    isCrit: false,
    isUlt: false,
    usedShort: false,
    usedFullOnShort: false,
    shortUpgraded: false,
    skillTier: q.baseSkillTier,
    attackKind: q.baseSkillTier,
    skillName: ARENA_SKILL_TIERS[q.baseSkillTier].name,
    killsGained: 0,
    ddaChanged: ddaRes.changed,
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

export function resolveArenaTimeout(
  prev: ArenaState,
  q: ArenaQuestion,
  opts?: { isMobile?: boolean },
): ArenaResolution {
  return applyArenaFailure(
    prev,
    q,
    "timeout",
    `時間到（正解 ${q.displayCode}）`,
    q.timeLimitMs,
    Boolean(opts?.isMobile),
  );
}

export function resolveArenaSkip(prev: ArenaState, q: ArenaQuestion): ArenaResolution {
  if (q.isBossUlt) {
    const keepCharge = bossRetainedCharge(prev);
    const label = `已略過魔王題（正解 ${q.displayCode} · 免扣心）`;
    return {
      state: {
        ...prev,
        combo: 0,
        feverActive: false,
        ultCharge: keepCharge,
        bossActive: false,
        bossHp: 0,
        lastFeedback: label,
        lastVerdict: "bad",
      },
      ok: false,
      isCrit: false,
      isUlt: false,
      usedShort: false,
      usedFullOnShort: false,
      shortUpgraded: false,
      skillTier: q.baseSkillTier,
      attackKind: q.baseSkillTier,
      skillName: ARENA_SKILL_TIERS[q.baseSkillTier].name,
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
      feverActive: false,
      lastFeedback: label,
      lastVerdict: "bad",
    },
    ok: false,
    isCrit: false,
    isUlt: false,
    usedShort: false,
    usedFullOnShort: false,
    shortUpgraded: false,
    skillTier: q.baseSkillTier,
    attackKind: q.baseSkillTier,
    skillName: ARENA_SKILL_TIERS[q.baseSkillTier].name,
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

export function estimateInitialDdaFromHistory(history?: HistoryStore | null): ArenaDdaState {
  const base = createDefaultDdaState();
  if (!history || !history.days) return base;

  const recentKeys = Object.keys(history.days).sort().reverse().slice(0, 7);
  let tried = 0;
  let ok = 0;
  let ms = 0;
  const modes = ["roots", "chars", "short", "phrases"] as const;
  for (const dayKey of recentKeys) {
    const rec = history.days[dayKey];
    if (!rec) continue;
    for (const m of modes) {
      const s = rec[m];
      if (!s) continue;
      tried += s.tried;
      ok += s.ok;
      ms += s.ms;
    }
  }
  if (tried < 15 || ok <= 0) return base;

  const avgMs = ms / ok;
  const acc = ok / tried;
  let tier: ArenaDdaTier = 2;
  if (avgMs < 1300 && acc >= 0.9) tier = 4;
  else if (avgMs < 1900 && acc >= 0.85) tier = 3;
  else if (avgMs > 3600 || acc < 0.65) tier = 1;

  return {
    ...base,
    mode: "auto",
    tier,
    skillScore: DDA_TIER_MIDPOINTS[tier],
  };
}

export function loadArenaDda(
  getItem: (k: string) => string | null,
  history?: HistoryStore | null,
): ArenaDdaState {
  try {
    const raw = getItem(ARENA_DDA_KEY);
    if (!raw) return estimateInitialDdaFromHistory(history);
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return estimateInitialDdaFromHistory(history);
    const mode: ArenaDiffMode = isArenaDiffMode(parsed.mode) ? parsed.mode : "auto";
    const tier: ArenaDdaTier =
      mode !== "auto"
        ? tierFromDiffMode(mode)
        : isArenaDdaTier(parsed.tier)
          ? parsed.tier
          : 2;
    const rawScore = typeof parsed.skillScore === "number" && Number.isFinite(parsed.skillScore)
      ? parsed.skillScore
      : DDA_TIER_MIDPOINTS[tier];
    const skillScore = Math.max(0, Math.min(100, Math.round(rawScore * 10) / 10));
    const slowRaw = parsed.slowChars;
    const slowChars: Record<string, number> = {};
    if (slowRaw && typeof slowRaw === "object" && !Array.isArray(slowRaw)) {
      for (const [k, v] of Object.entries(slowRaw as Record<string, unknown>)) {
        if (isSafeCharKey(k) && typeof v === "number" && Number.isFinite(v) && v > 0) {
          slowChars[k] = Math.min(5, Math.round(v));
        }
      }
    }
    return {
      mode,
      tier,
      skillScore,
      fastStreak: 0,
      missStreak: 0,
      slowChars: pruneSlowChars(slowChars),
    };
  } catch {
    return estimateInitialDdaFromHistory(history);
  }
}

export function saveArenaDda(setItem: (k: string, v: string) => void, dda: ArenaDdaState): void {
  const payload = {
    mode: dda.mode,
    tier: dda.tier,
    skillScore: dda.skillScore,
    slowChars: pruneSlowChars(dda.slowChars),
  };
  setItem(ARENA_DDA_KEY, JSON.stringify(payload));
}

const VALID_ROOT_FOCUSES = new Set<ArenaRootFocus>(["all", "硬背", "簡速", "易混"]);
const VALID_SHORT_FOCUSES = new Set<ArenaShortFocus>(["all", "firstLast", "prefix", "memorize", "rootKnown"]);

export function loadArenaPrefs(getItem: (k: string) => string | null): {
  skin: ArenaSkin;
  heroClass: FantasyHeroClass;
  track: ArenaTrack;
  rootFocus: ArenaRootFocus;
  shortFocus: ArenaShortFocus;
  phraseFocus: ArenaPhraseFocus;
  ruleMode: ArenaRuleMode;
} {
  const h = getItem(ARENA_HERO_KEY);
  const t = getItem(ARENA_TRACK_KEY);
  const rf = getItem(ARENA_ROOT_FOCUS_KEY);
  const sf = getItem(ARENA_SHORT_FOCUS_KEY);
  const pf = getItem(ARENA_PHRASE_FOCUS_KEY);
  const r = getItem(ARENA_RULE_KEY);
  return {
    skin: "fantasy",
    heroClass: isFantasyHeroClass(h) ? h : "knight",
    track: isArenaTrack(t) ? t : "chars",
    rootFocus: rf && VALID_ROOT_FOCUSES.has(rf as ArenaRootFocus) ? (rf as ArenaRootFocus) : "all",
    shortFocus: sf && VALID_SHORT_FOCUSES.has(sf as ArenaShortFocus) ? (sf as ArenaShortFocus) : "all",
    phraseFocus: isArenaPhraseFocus(pf) ? pf : "all",
    ruleMode: isArenaRuleMode(r) ? r : "arcade",
  };
}

export function loadArenaBgmOn(getItem: (k: string) => string | null): boolean {
  try {
    return getItem(ARENA_BGM_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveArenaBgmOn(setItem: (k: string, v: string) => void, on: boolean): void {
  setItem(ARENA_BGM_KEY, on ? "1" : "0");
}

export function saveArenaPref(
  setItem: (k: string, v: string) => void,
  key:
    | typeof ARENA_SKIN_KEY
    | typeof ARENA_HERO_KEY
    | typeof ARENA_TRACK_KEY
    | typeof ARENA_ROOT_FOCUS_KEY
    | typeof ARENA_SHORT_FOCUS_KEY
    | typeof ARENA_PHRASE_FOCUS_KEY
    | typeof ARENA_RULE_KEY
    | typeof ARENA_BGM_KEY,
  value: string,
): void {
  setItem(key, value);
}

function sanitizeBossRecentList(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of input) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed || trimmed.length > 24 || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= ARENA_BOSS_RECENT_LIMIT) break;
  }
  return out;
}

export function pushArenaBossRecent(prev: readonly string[], key: string): string[] {
  const trimmed = key.trim();
  if (!trimmed || trimmed.length > 24) return sanitizeBossRecentList(prev);
  return sanitizeBossRecentList([trimmed, ...prev]);
}

export function loadArenaBossRecent(getItem: (k: string) => string | null): string[] {
  try {
    const raw = getItem(ARENA_BOSS_RECENT_KEY);
    if (!raw) return [];
    return sanitizeBossRecentList(JSON.parse(raw) as unknown);
  } catch {
    return [];
  }
}

export function saveArenaBossRecent(
  setItem: (k: string, v: string) => void,
  keys: readonly string[],
): void {
  setItem(ARENA_BOSS_RECENT_KEY, JSON.stringify(sanitizeBossRecentList(keys)));
}

/** Evaluates whether typed input should auto-fire immediately, wait briefly for a longer self-prefix code, or stay idle. */
export function evaluateArenaAutoFire(
  q: Pick<ArenaQuestion, "codes" | "selectCodes" | "isShort">,
  rawTyped: string,
): ArenaAutoFireVerdict {
  const code = rawTyped.trim().toLowerCase();
  if (!code) return "none";
  const allValid =
    q.selectCodes && q.selectCodes.length > 0 ? [...q.codes, ...q.selectCodes] : q.codes;
  if (!allValid.includes(code)) return "none";
  if (q.isShort) return "immediate";
  const hasLongerPrefix = allValid.some((c) => c.length > code.length && c.startsWith(code));
  return hasLongerPrefix ? "delayed" : "immediate";
}

export function loadArenaAutoFire(
  getItem: (k: string) => string | null,
  defaultOn: boolean,
): boolean {
  try {
    const raw = getItem(ARENA_AUTOFIRE_KEY);
    if (raw === "1") return true;
    if (raw === "0") return false;
    return defaultOn;
  } catch {
    return defaultOn;
  }
}

export function saveArenaAutoFire(setItem: (k: string, v: string) => void, on: boolean): void {
  setItem(ARENA_AUTOFIRE_KEY, on ? "1" : "0");
}
