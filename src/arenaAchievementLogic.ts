// Pure martial ranks, achievement badges, and equippable title helpers for 蝦米無雙 3D (no React).

import type { ArenaBestStats } from "./historyLogic";
import type { ArenaDailyGrade } from "./arenaDailyLogic";
import type { FantasyHeroClass } from "./arenaLogic";

export type ArenaBadgeCategory = "combat" | "skill" | "streak" | "daily";

export type ArenaBadgeSpec = {
  id: string;
  icon: string;
  title: string;
  desc: string;
  category: ArenaBadgeCategory;
  target: number;
  points: number;
};

export type ArenaBadgeStatus = {
  spec: ArenaBadgeSpec;
  unlocked: boolean;
  unlockedDate?: string;
  progress: number;
  target: number;
  pct: number;
};

export type MartialRankInfo = {
  tier: number;
  icon: string;
  title: string;
  points: number;
  nextPoints: number | null;
  pct: number;
};

export const ARENA_BADGES: readonly ArenaBadgeSpec[] = [
  { id: "first_blood", icon: "🌱", title: "初出茅廬", desc: "累計擊破 10 隻敵軍或完成 1 場對局", category: "combat", target: 10, points: 20 },
  { id: "hundred_slayer", icon: "⚔️", title: "百人斬", desc: "累計擊破 100 隻敵軍", category: "combat", target: 100, points: 40 },
  { id: "thousand_musou", icon: "👑", title: "千人無雙", desc: "累計擊破 1,000 隻敵軍", category: "combat", target: 1000, points: 80 },
  { id: "combo_15", icon: "🔥", title: "無雙覺醒者", desc: "單局最高連斬達 15", category: "combat", target: 15, points: 40 },
  { id: "combo_30", icon: "⚡", title: "連斬宗師", desc: "單局最高連斬達 30", category: "combat", target: 30, points: 70 },
  { id: "boss_slayer", icon: "🛡️", title: "破王先鋒", desc: "累計討伐 1 位魔王", category: "combat", target: 1, points: 35 },
  { id: "boss_hunter", icon: "💀", title: "魔王剋星", desc: "累計討伐 10 位魔王", category: "combat", target: 10, points: 75 },
  { id: "flag_conqueror", icon: "🚩", title: "四境征伐", desc: "單局奪旗達 3 面", category: "combat", target: 3, points: 60 },
  { id: "flawless_flag", icon: "💎", title: "不動如山", desc: "無失誤完成 1 次奪旗", category: "skill", target: 1, points: 65 },
  { id: "iaido_master", icon: "🗡️", title: "拔刀居合", desc: "累計以居合瞬斬擊破 20 次", category: "skill", target: 20, points: 55 },
  { id: "shura_ascended", icon: "👹", title: "修羅武神", desc: "達到武道段位 Lv.5 修羅", category: "skill", target: 5, points: 70 },
  { id: "all_classes", icon: "🎭", title: "四職全修", desc: "聖騎士、魔導、狂戰、遊俠各獲勝 1 次", category: "skill", target: 4, points: 75 },
  { id: "weak_purifier", icon: "✨", title: "弱點淨化師", desc: "累計淨化畢業 5 個弱點字或慢字", category: "skill", target: 5, points: 50 },
  { id: "daily_runner", icon: "📅", title: "每日快刷王", desc: "累計完成 3 次每日快刷副本", category: "daily", target: 3, points: 55 },
  { id: "streak_7", icon: "📆", title: "七日連練", desc: "連續練功達 7 天", category: "streak", target: 7, points: 65 },
  { id: "daily_s_plus", icon: "🌟", title: "極速傳說", desc: "每日快刷副本獲得 S+ 評價", category: "daily", target: 1, points: 90 },
];

export const ARENA_BADGE_MAP: ReadonlyMap<string, ArenaBadgeSpec> = new Map(
  ARENA_BADGES.map((b) => [b.id, b]),
);

export const VALID_ARENA_BADGE_IDS: ReadonlySet<string> = new Set(ARENA_BADGES.map((b) => b.id));

const MARTIAL_RANKS: readonly { tier: number; minPoints: number; icon: string; title: string }[] = [
  { tier: 1, minPoints: 0, icon: "🥋", title: "初階門徒" },
  { tier: 2, minPoints: 80, icon: "⚔️", title: "地城尖兵" },
  { tier: 3, minPoints: 200, icon: "🔥", title: "無雙先鋒" },
  { tier: 4, minPoints: 380, icon: "⚡", title: "破軍統領" },
  { tier: 5, minPoints: 620, icon: "👹", title: "修羅劍豪" },
  { tier: 6, minPoints: 850, icon: "👑", title: "蝦米無雙宗師" },
];

const HERO_CLASSES: readonly FantasyHeroClass[] = ["knight", "mage", "barbarian", "rogue"];
const GRADE_ORDER: Record<ArenaDailyGrade, number> = { C: 1, B: 2, A: 3, S: 4, "S+": 5 };

function safeDateKey(s: string | undefined): string {
  if (s && /^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function isValidArenaBadgeId(id: unknown): id is string {
  return typeof id === "string" && VALID_ARENA_BADGE_IDS.has(id);
}

export function getBadgeSpec(id: string | undefined): ArenaBadgeSpec | null {
  if (!id) return null;
  return ARENA_BADGE_MAP.get(id) ?? null;
}

export function getEquippedTitleSpec(arena?: ArenaBestStats): ArenaBadgeSpec | null {
  if (!arena?.equippedTitleId) return null;
  if (!isValidArenaBadgeId(arena.equippedTitleId)) return null;
  if (!arena.unlockedBadges || !Object.prototype.hasOwnProperty.call(arena.unlockedBadges, arena.equippedTitleId)) {
    return null;
  }
  return ARENA_BADGE_MAP.get(arena.equippedTitleId) ?? null;
}

function progressForBadge(
  id: string,
  arena: ArenaBestStats | undefined,
  streakDays: number,
): { progress: number; met: boolean } {
  const totalKills = arena?.totalKills ?? 0;
  const sessions = arena?.sessions ?? 0;
  const bestCombo = arena?.bestCombo ?? 0;
  const bossKills = arena?.bossKills ?? 0;
  const bestFlags = arena?.bestFlags ?? 0;
  const bestDdaTier = arena?.bestDdaTier ?? 0;
  const noHitFlags = arena?.noHitFlags ?? 0;
  const iaidoKills = arena?.iaidoKills ?? 0;
  const weakGraduated = arena?.weakGraduated ?? 0;
  const dailyClears = arena?.dailyClears ?? 0;
  const dailyBestGrade = arena?.dailyBestGrade;
  const heroWinsCount = HERO_CLASSES.filter((h) => (arena?.heroWins?.[h] ?? 0) > 0).length;

  switch (id) {
    case "first_blood":
      return { progress: sessions >= 1 ? Math.max(10, totalKills) : Math.min(10, totalKills), met: totalKills >= 10 || sessions >= 1 };
    case "hundred_slayer":
      return { progress: Math.min(100, totalKills), met: totalKills >= 100 };
    case "thousand_musou":
      return { progress: Math.min(1000, totalKills), met: totalKills >= 1000 };
    case "combo_15":
      return { progress: Math.min(15, bestCombo), met: bestCombo >= 15 };
    case "combo_30":
      return { progress: Math.min(30, bestCombo), met: bestCombo >= 30 };
    case "boss_slayer":
      return { progress: Math.min(1, bossKills), met: bossKills >= 1 };
    case "boss_hunter":
      return { progress: Math.min(10, bossKills), met: bossKills >= 10 };
    case "flag_conqueror":
      return { progress: Math.min(3, bestFlags), met: bestFlags >= 3 };
    case "flawless_flag":
      return { progress: Math.min(1, noHitFlags), met: noHitFlags >= 1 };
    case "iaido_master":
      return { progress: Math.min(20, iaidoKills), met: iaidoKills >= 20 };
    case "shura_ascended":
      return { progress: Math.min(5, bestDdaTier), met: bestDdaTier >= 5 };
    case "all_classes":
      return { progress: heroWinsCount, met: heroWinsCount >= 4 };
    case "weak_purifier":
      return { progress: Math.min(5, weakGraduated), met: weakGraduated >= 5 };
    case "daily_runner":
      return { progress: Math.min(3, dailyClears), met: dailyClears >= 3 };
    case "streak_7":
      return { progress: Math.min(7, streakDays), met: streakDays >= 7 };
    case "daily_s_plus": {
      const ok = Boolean(dailyBestGrade && GRADE_ORDER[dailyBestGrade] >= GRADE_ORDER["S+"]);
      return { progress: ok ? 1 : 0, met: ok };
    }
    default:
      return { progress: 0, met: false };
  }
}

export function evaluateArenaBadges(input: {
  arena?: ArenaBestStats;
  streakDays: number;
  today?: string;
}): {
  statuses: ArenaBadgeStatus[];
  newlyUnlocked: ArenaBadgeSpec[];
  nextUnlockedMap: Record<string, string>;
} {
  const today = safeDateKey(input.today);
  const existing = input.arena?.unlockedBadges ?? {};
  const nextUnlockedMap = Object.create(null) as Record<string, string>;
  for (const [k, v] of Object.entries(existing)) {
    if (isValidArenaBadgeId(k) && typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
      nextUnlockedMap[k] = v;
    }
  }

  const statuses: ArenaBadgeStatus[] = [];
  const newlyUnlocked: ArenaBadgeSpec[] = [];

  for (const spec of ARENA_BADGES) {
    const { progress, met } = progressForBadge(spec.id, input.arena, Math.max(0, Math.floor(input.streakDays)));
    const prevDate = nextUnlockedMap[spec.id];
    const unlocked = Boolean(prevDate) || met;
    let unlockedDate = prevDate;
    if (met && !prevDate) {
      unlockedDate = today;
      nextUnlockedMap[spec.id] = today;
      newlyUnlocked.push(spec);
    }
    statuses.push({
      spec,
      unlocked,
      ...(unlockedDate ? { unlockedDate } : {}),
      progress: unlocked ? spec.target : Math.min(spec.target, progress),
      target: spec.target,
      pct: unlocked ? 100 : Math.min(100, Math.round((Math.min(spec.target, progress) / Math.max(1, spec.target)) * 100)),
    });
  }

  return { statuses, newlyUnlocked, nextUnlockedMap };
}

export function computeMartialRank(
  arena?: ArenaBestStats,
): MartialRankInfo {
  let badgePoints = 0;
  const unlockedMap = arena?.unlockedBadges ?? {};
  for (const spec of ARENA_BADGES) {
    if (Object.prototype.hasOwnProperty.call(unlockedMap, spec.id)) {
      badgePoints += spec.points;
    }
  }
  // Small baseline XP from kills/bosses so players always feel forward motion
  const killPoints = Math.min(160, Math.floor((arena?.totalKills ?? 0) / 15));
  const bossPoints = Math.min(100, (arena?.bossKills ?? 0) * 10);
  const points = badgePoints + killPoints + bossPoints;

  let current = MARTIAL_RANKS[0];
  let next: (typeof MARTIAL_RANKS)[number] | null = null;
  for (let i = 0; i < MARTIAL_RANKS.length; i++) {
    if (points >= MARTIAL_RANKS[i].minPoints) {
      current = MARTIAL_RANKS[i];
      next = MARTIAL_RANKS[i + 1] ?? null;
    }
  }
  const nextPoints = next ? next.minPoints : null;
  const pct =
    nextPoints == null
      ? 100
      : Math.min(
          100,
          Math.max(0, Math.round(((points - current.minPoints) / Math.max(1, nextPoints - current.minPoints)) * 100)),
        );

  return {
    tier: current.tier,
    icon: current.icon,
    title: current.title,
    points,
    nextPoints,
    pct,
  };
}

export function isBetterDailyGrade(a: ArenaDailyGrade | undefined, b: ArenaDailyGrade | undefined): boolean {
  const va = a ? GRADE_ORDER[a] ?? 0 : 0;
  const vb = b ? GRADE_ORDER[b] ?? 0 : 0;
  return va > vb;
}
