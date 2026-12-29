// Pure typing-driven fantasy Idle RPG engine (no React/DOM), testable via esbuild + node.

export const RPG_STORAGE_KEY = "boshiamy-rpg-v1";
export const RPG_CAPSULE_KEY = "boshiamy-rpg-capsule-v1";
export const RPG_VERSION = 2;
export const MAX_INVENTORY = 24;
export const MAX_ENHANCE_LV = 15;
export const MAX_SKILL_LV = 10;
export const MAX_FORGE_LV = 10;
export const MAX_TRAINING_LV = 999;
export const WEAK_CHARGE_TARGET = 3;
export const MAX_RPG_LOGS = 25;
export const MAX_RPG_LEVEL = 9999;
export const MAX_SAFE_STAT = 1_000_000_000;
const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export type RpgDrillMode =
  | "roots"
  | "chars"
  | "short"
  | "phrases"
  | "timed"
  | "article"
  | "puzzle"
  | "rain"
  | "daily"
  | "arena";

export type ComboTierLike = "idle" | "warm" | "hot" | "fever";
export type EquipSlot = "weapon" | "armor" | "accessory" | "grimoire";
export type Rarity = "common" | "uncommon" | "rare" | "epic" | "legendary";
export type AffixType = "lifesteal" | "critDmg" | "bossDmg" | "goldBonus" | "expBonus" | "thorns" | "regen";
export type TrainingStat = "hp" | "atk" | "def" | "critDmg";
export type SkillId =
  | "flame_slash"
  | "double_strike"
  | "holy_heal"
  | "arcane_shield"
  | "armor_break"
  | "meteor";
export type ChestTier = "wood" | "mithril" | "gold";
/** Reserved for future Option C ("manual-typing" boss battle). */
export type BossBattleMode = "auto" | "manual-typing";

export type MobSpriteId =
  | "slime"
  | "goblin"
  | "wolf"
  | "spider"
  | "fairy"
  | "treant"
  | "kobold"
  | "beetle"
  | "golem"
  | "ember"
  | "imp"
  | "drake"
  | "skeleton"
  | "wraith"
  | "lich"
  | "boss_goblin"
  | "boss_treant"
  | "boss_mithril"
  | "boss_balrog"
  | "boss_dragon"
  | "boss_abyss";

export type EquipAffix = {
  type: AffixType;
  value: number;
};

export type EquipItem = {
  id: string;
  slot: EquipSlot;
  name: string;
  rarity: Rarity;
  level: number;
  basePower: number;
  enhanceLv: number;
  affixes: EquipAffix[];
};

export type RpgLogEntry = {
  id: number;
  text: string;
  kind: "info" | "kill" | "level" | "loot" | "boss" | "skill";
};

export type RpgSessionDelta = {
  hits: number;
  kills: number;
  exp: number;
  gold: number;
  chests: number;
  levelUps: number;
  retreats: number;
};

export type CurrentEnemy = {
  name: string;
  sprite: MobSpriteId;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  isElite: boolean;
};

export type RpgState = {
  version: number;
  level: number;
  exp: number;
  gold: number;
  dust: number;
  chapter: number;
  stage: number; // 1..4 mobs, 5 boss
  stageKills: number;
  bossReady: boolean;
  bossClearedCount: number;
  highestChapter: number;
  highestStage: number;
  totalHits: number;
  totalKills: number;
  heroHp: number;
  weakCharge: number;
  forgeLevel: number;
  training: Record<TrainingStat, number>;
  enemy: CurrentEnemy;
  chests: Record<ChestTier, number>;
  equipped: Record<EquipSlot, EquipItem | null>;
  inventory: EquipItem[];
  skillLevels: Partial<Record<SkillId, number>>;
  equippedSkills: SkillId[];
  dailyChestClaimedDate: string;
  logs: RpgLogEntry[];
  nextItemSeq: number;
  nextLogSeq: number;
  rngState: number;
  sessionDelta: RpgSessionDelta;
};

export type HeroStats = {
  hp: number;
  atk: number;
  def: number;
  critPct: number;
  critDmgPct: number;
  lifesteal: number;
  bossDmg: number;
  goldBonus: number;
  expBonus: number;
  thorns: number;
  regen: number;
  combatPower: number;
};

export type TypingHitEvent = {
  damage: number;
  isCrit: boolean;
  skillTriggered: SkillId | null;
  skillLabel: string | null;
  weakHolySlash: boolean;
  expGained: number;
  goldGained: number;
  killed: boolean;
  enemyName: string;
  enemyCounterDamage: number;
  fieldHeal: number;
  retreated: boolean;
  weakCharge: number;
  droppedChest: ChestTier | null;
  stageChest: ChestTier | null;
  weakChest: boolean;
  levelUps: number;
  stageAdvanced: boolean;
  enteredBossDoor: boolean;
};

export type BattleTurn = {
  round: number;
  actor: "hero" | "boss";
  actionLabel: string;
  damage: number;
  heal: number;
  shieldGained: number;
  thornsDamage: number;
  isCrit: boolean;
  isSpecial: boolean;
  heroHp: number;
  heroMaxHp: number;
  heroShield: number;
  bossHp: number;
  bossMaxHp: number;
  bossDefDownTurns: number;
  bossEnraged: boolean;
  note: string;
};

export type BossBattleResult = {
  mode: BossBattleMode;
  won: boolean;
  bossName: string;
  bossTitle: string;
  bossSprite: MobSpriteId;
  chapter: number;
  heroMaxHp: number;
  bossMaxHp: number;
  turns: BattleTurn[];
  rewards: {
    exp: number;
    gold: number;
    chest: ChestTier | null;
    levelUps: number;
  };
  tips: string[];
};

export const EQUIP_SLOTS: readonly EquipSlot[] = ["weapon", "armor", "accessory", "grimoire"];
export const RARITIES: readonly Rarity[] = ["common", "uncommon", "rare", "epic", "legendary"];
export const CHEST_TIERS: readonly ChestTier[] = ["wood", "mithril", "gold"];
export const SKILL_IDS: readonly SkillId[] = [
  "flame_slash",
  "double_strike",
  "holy_heal",
  "arcane_shield",
  "armor_break",
  "meteor",
];

const VALID_SLOTS = new Set<string>(EQUIP_SLOTS);
const VALID_RARITIES = new Set<string>(RARITIES);
const VALID_AFFIXES = new Set<string>(["lifesteal", "critDmg", "bossDmg", "goldBonus", "expBonus", "thorns", "regen"]);
const VALID_SKILLS = new Set<string>(SKILL_IDS);
const VALID_SPRITES = new Set<string>([
  "slime",
  "goblin",
  "wolf",
  "spider",
  "fairy",
  "treant",
  "kobold",
  "beetle",
  "golem",
  "ember",
  "imp",
  "drake",
  "skeleton",
  "wraith",
  "lich",
  "boss_goblin",
  "boss_treant",
  "boss_mithril",
  "boss_balrog",
  "boss_dragon",
  "boss_abyss",
]);

export const SLOT_META: Record<EquipSlot, { label: string; statLabel: string }> = {
  weapon: { label: "武器", statLabel: "攻擊" },
  armor: { label: "防具", statLabel: "生命" },
  accessory: { label: "飾品", statLabel: "暴擊%" },
  grimoire: { label: "魔導書", statLabel: "魔力攻" },
};

export const TRAINING_STATS: readonly TrainingStat[] = ["hp", "atk", "def", "critDmg"];
const VALID_TRAINING_STATS = new Set<string>(TRAINING_STATS);

export const TRAINING_META: Record<
  TrainingStat,
  { label: string; unitLabel: string; perLv: number; unit: string }
> = {
  hp: { label: "體質鍛鍊", unitLabel: "最大生命", perLv: 18, unit: "" },
  atk: { label: "力量鍛鍊", unitLabel: "攻擊力", perLv: 3, unit: "" },
  def: { label: "鐵壁鍛鍊", unitLabel: "防禦力", perLv: 2, unit: "" },
  critDmg: { label: "會心鍛鍊", unitLabel: "暴擊傷害", perLv: 4, unit: "%" },
};

export const RARITY_META: Record<
  Rarity,
  { label: string; rank: number; affixCount: number; powerMul: number; dust: number; gold: number }
> = {
  common: { label: "普通", rank: 0, affixCount: 0, powerMul: 1.0, dust: 4, gold: 4 },
  uncommon: { label: "精良", rank: 1, affixCount: 1, powerMul: 1.2, dust: 8, gold: 8 },
  rare: { label: "稀有", rank: 2, affixCount: 1, powerMul: 1.44, dust: 16, gold: 16 },
  epic: { label: "史詩", rank: 3, affixCount: 2, powerMul: 1.72, dust: 32, gold: 32 },
  legendary: { label: "傳說", rank: 4, affixCount: 2, powerMul: 2.05, dust: 64, gold: 64 },
};

export const AFFIX_META: Record<
  AffixType,
  { label: string; unit: string; min: number; max: number; scalePerRarity: number }
> = {
  lifesteal: { label: "吸血", unit: "%", min: 2, max: 5, scalePerRarity: 1.2 },
  critDmg: { label: "暴傷", unit: "%", min: 10, max: 24, scalePerRarity: 5 },
  bossDmg: { label: "對王增傷", unit: "%", min: 6, max: 14, scalePerRarity: 3 },
  goldBonus: { label: "金幣", unit: "%", min: 6, max: 15, scalePerRarity: 3 },
  expBonus: { label: "經驗", unit: "%", min: 5, max: 12, scalePerRarity: 2.5 },
  thorns: { label: "反傷", unit: "", min: 3, max: 7, scalePerRarity: 2.5 },
  regen: { label: "每擊回血", unit: "", min: 2, max: 6, scalePerRarity: 2 },
};

export const CHEST_META: Record<ChestTier, { label: string; desc: string }> = {
  wood: { label: "木質寶箱", desc: "小怪稀少掉落（機率受鍛造爐影響）" },
  mithril: { label: "秘銀寶箱", desc: "精良起跳（魔王門前／弱點充能 3 次）" },
  gold: { label: "黃金寶箱", desc: "稀有起跳（日報與魔王獎勵）" },
};

export type SkillMeta = {
  id: SkillId;
  name: string;
  unlockLv: number;
  kind: "attack" | "support";
  cadenceLabel: string;
  shortDesc: string;
};

export const SKILLS: readonly SkillMeta[] = [
  {
    id: "flame_slash",
    name: "烈焰斬",
    unlockLv: 1,
    kind: "attack",
    cadenceLabel: "每 3 擊",
    shortDesc: "爆發火焰斬擊（165% 起，每級 +12%）",
  },
  {
    id: "double_strike",
    name: "疾風連擊",
    unlockLv: 2,
    kind: "attack",
    cadenceLabel: "每 4 擊",
    shortDesc: "額外連砍 2 下（每下 70% 起，完整吃暴擊／吸血）",
  },
  {
    id: "holy_heal",
    name: "聖光治癒",
    unlockLv: 4,
    kind: "support",
    cadenceLabel: "HP < 55%",
    shortDesc: "魔王戰回復最大生命 24% 起（冷卻 3 回合；推圖低血救急）",
  },
  {
    id: "arcane_shield",
    name: "奧術護盾",
    unlockLv: 6,
    kind: "support",
    cadenceLabel: "每 4 回合",
    shortDesc: "展開 20% 最大生命護盾並反彈傷害",
  },
  {
    id: "armor_break",
    name: "破甲重擊",
    unlockLv: 8,
    kind: "attack",
    cadenceLabel: "每 5 擊",
    shortDesc: "重擊並削弱敵防 35% 起（持續 3 回合）",
  },
  {
    id: "meteor",
    name: "星隕術",
    unlockLv: 12,
    kind: "attack",
    cadenceLabel: "每 6 擊",
    shortDesc: "召喚隕石降臨（270% 起，每級 +22%）",
  },
];

export const SKILL_MAP: Record<SkillId, SkillMeta> = SKILLS.reduce(
  (acc, s) => {
    acc[s.id] = s;
    return acc;
  },
  {} as Record<SkillId, SkillMeta>,
);

export type MobTemplate = {
  name: string;
  sprite: MobSpriteId;
  hpMul: number;
  atkMul: number;
  defMul: number;
};

export type BossTemplate = {
  name: string;
  title: string;
  sprite: MobSpriteId;
  hpMul: number;
  atkMul: number;
  defMul: number;
  specialName: string;
  specialDesc: string;
  weakTip: string;
};

export type ChapterDef = {
  id: number;
  name: string;
  subtitle: string;
  mobs: readonly MobTemplate[];
  boss: BossTemplate;
};

export const CHAPTERS: readonly ChapterDef[] = [
  {
    id: 1,
    name: "翠綠邊境",
    subtitle: "晨光草原的騷動",
    mobs: [
      { name: "青苔史萊姆", sprite: "slime", hpMul: 0.9, atkMul: 0.85, defMul: 0.8 },
      { name: "斥候哥布林", sprite: "goblin", hpMul: 1.0, atkMul: 1.0, defMul: 1.0 },
      { name: "野林狼", sprite: "wolf", hpMul: 1.08, atkMul: 1.1, defMul: 0.95 },
    ],
    boss: {
      name: "哥布林酋長",
      title: "邊境掠奪者",
      sprite: "boss_goblin",
      hpMul: 1.0,
      atkMul: 0.95,
      defMul: 0.9,
      specialName: "碎骨重劈",
      specialDesc: "高舉戰斧猛劈冒險者",
      weakTip: "換上開箱武器並搭配「烈焰斬／疾風連擊」即可輕鬆擊破！",
    },
  },
  {
    id: 2,
    name: "迷霧幽林",
    subtitle: "沉睡千年的低語",
    mobs: [
      { name: "毒牙蜘蛛", sprite: "spider", hpMul: 0.95, atkMul: 1.1, defMul: 0.95 },
      { name: "幽影妖精", sprite: "fairy", hpMul: 0.92, atkMul: 1.15, defMul: 1.05 },
      { name: "腐化樹精", sprite: "treant", hpMul: 1.15, atkMul: 1.0, defMul: 1.2 },
    ],
    boss: {
      name: "遠古樹王",
      title: "幽林守衛者",
      sprite: "boss_treant",
      hpMul: 1.12,
      atkMul: 1.0,
      defMul: 1.25,
      specialName: "纏繞根須",
      specialDesc: "地底突刺並造成重創",
      weakTip: "樹王防禦厚實，建議裝上「聖光治癒」拉長續航或強化防具。",
    },
  },
  {
    id: 3,
    name: "矮人廢礦",
    subtitle: "爐火熄滅的深坑",
    mobs: [
      { name: "礦道狗頭人", sprite: "kobold", hpMul: 1.0, atkMul: 1.08, defMul: 1.0 },
      { name: "發條甲蟲", sprite: "beetle", hpMul: 1.06, atkMul: 1.05, defMul: 1.3 },
      { name: "花崗石像", sprite: "golem", hpMul: 1.18, atkMul: 1.12, defMul: 1.35 },
    ],
    boss: {
      name: "秘銀傀儡",
      title: "廢礦守護機兵",
      sprite: "boss_mithril",
      hpMul: 1.15,
      atkMul: 1.08,
      defMul: 1.55,
      specialName: "鋼鐵震波",
      specialDesc: "釋放高壓衝擊波",
      weakTip: "傀儡裝甲極高，裝備「破甲重擊」或堆高暴擊能大幅增傷！",
    },
  },
  {
    id: 4,
    name: "灰燼火山",
    subtitle: "熔岩奔湧的裂谷",
    mobs: [
      { name: "餘燼元素", sprite: "ember", hpMul: 1.0, atkMul: 1.2, defMul: 0.95 },
      { name: "灰翼小鬼", sprite: "imp", hpMul: 0.96, atkMul: 1.18, defMul: 1.0 },
      { name: "黑曜石蜥", sprite: "drake", hpMul: 1.18, atkMul: 1.16, defMul: 1.25 },
    ],
    boss: {
      name: "炎魔領主",
      title: "熔核暴君",
      sprite: "boss_balrog",
      hpMul: 1.18,
      atkMul: 1.24,
      defMul: 1.2,
      specialName: "焦熱風暴",
      specialDesc: "捲起烈焰吞噬全場",
      weakTip: "炎魔爆發極高，「奧術護盾」與「吸血」詞綴是過關關鍵。",
    },
  },
  {
    id: 5,
    name: "暗影高塔",
    subtitle: "星辰遮蔽的頂層",
    mobs: [
      { name: "骸骨侍衛", sprite: "skeleton", hpMul: 1.05, atkMul: 1.15, defMul: 1.18 },
      { name: "幽魂法師", sprite: "wraith", hpMul: 0.98, atkMul: 1.26, defMul: 1.0 },
      { name: "暗影巫妖", sprite: "lich", hpMul: 1.16, atkMul: 1.24, defMul: 1.2 },
    ],
    boss: {
      name: "深淵骨龍",
      title: "高塔終焉",
      sprite: "boss_dragon",
      hpMul: 1.26,
      atkMul: 1.28,
      defMul: 1.35,
      specialName: "冥界吐息",
      specialDesc: "漆黑龍焰席捲戰場（無視 35% 防禦）",
      weakTip: "終焉骨龍吐息破防，建議升級鍛造爐、投資體質／鐵壁訓練並裝備「星隕術」與「聖光治癒」！",
    },
  },
];

const EQUIP_PREFIX_BY_RARITY: Record<Rarity, readonly string[]> = {
  common: ["見習", "粗製", "舊式", "行旅"],
  uncommon: ["精鍛", "巡林", "微光", "堅固"],
  rare: ["秘銀", "精靈", "風語", "蒼穹"],
  epic: ["龍鱗", "星辰", "聖焰", "月影"],
  legendary: ["王者", "神諭", "黎明", "永恆"],
};

const EQUIP_NOUNS: Record<EquipSlot, readonly string[]> = {
  weapon: ["鐵劍", "長劍", "短弓", "戰斧", "雙手刃"],
  armor: ["皮甲", "鎖子甲", "胸甲", "斗篷", "聖袍"],
  accessory: ["護符", "指環", "胸針", "羽墜", "星戒"],
  grimoire: ["手札", "法典", "聖書", "魔導書", "預言卷"],
};

function clampInt(n: unknown, min = 0, max = MAX_SAFE_STAT): number {
  if (typeof n !== "number" || !Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

function nextRand(state: RpgState): number {
  let x = (state.rngState | 0) || 0x9e3779b9;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  state.rngState = x >>> 0;
  return (x >>> 0) / 0x100000000;
}

function pick<T>(arr: readonly T[], r: number): T {
  const idx = Math.min(arr.length - 1, Math.max(0, Math.floor(r * arr.length)));
  return arr[idx];
}

function pushLog(state: RpgState, text: string, kind: RpgLogEntry["kind"]): void {
  const entry: RpgLogEntry = { id: state.nextLogSeq++, text, kind };
  state.logs = [entry, ...state.logs].slice(0, MAX_RPG_LOGS);
}

export function emptySessionDelta(): RpgSessionDelta {
  return { hits: 0, kills: 0, exp: 0, gold: 0, chests: 0, levelUps: 0, retreats: 0 };
}

export function getChapterDef(chapter: number): ChapterDef {
  const ch = Math.max(1, Math.floor(chapter));
  if (ch <= CHAPTERS.length) return CHAPTERS[ch - 1];
  const abyssFloor = ch - CHAPTERS.length;
  return {
    id: ch,
    name: `無盡深淵 第 ${abyssFloor} 層`,
    subtitle: "超越傳說的遠征",
    mobs: CHAPTERS[CHAPTERS.length - 1].mobs,
    boss: {
      name: `深淵領主 Lv.${abyssFloor}`,
      title: "虛空支配者",
      sprite: "boss_abyss",
      hpMul: 1.32 + abyssFloor * 0.08,
      atkMul: 1.34 + abyssFloor * 0.1,
      defMul: 1.38 + abyssFloor * 0.05,
      specialName: "虛空坍縮",
      specialDesc: "扭曲空間造成沉重打擊",
      weakTip: "深淵敵人愈戰愈強，善用鍛造爐、冒險者訓練所與洗詞綴突破極限！",
    },
  };
}

export function stageMeta(chapter: number, stage: number): {
  chapter: number;
  stage: number;
  isBossStage: boolean;
  requiredKills: number;
  label: string;
} {
  const ch = Math.max(1, Math.floor(chapter));
  const st = Math.max(1, Math.min(5, Math.floor(stage)));
  const isBossStage = st === 5;
  return {
    chapter: ch,
    stage: st,
    isBossStage,
    requiredKills: isBossStage ? 0 : 6 + st * 2, // 8, 10, 12, 14
    label: isBossStage ? `${ch}-王` : `${ch}-${st}`,
  };
}

export function expToNextLevel(level: number): number {
  const lv = Math.max(1, Math.floor(level));
  return Math.round(70 + lv * 55 + Math.pow(lv, 1.85) * 18);
}

export function maxSkillSlots(heroLevel: number): number {
  return heroLevel >= 10 ? 3 : 2;
}

export function skillUpgradeCost(currentLv: number): number {
  const lv = Math.max(1, Math.floor(currentLv));
  return Math.round(85 * Math.pow(1.55, lv - 1));
}

export function forgeUpgradeCost(currentLv: number): number {
  const lv = Math.max(1, Math.floor(currentLv));
  return Math.round(250 * Math.pow(1.65, lv - 1));
}

export function forgeChestOdds(tier: ChestTier, forgeLevel: number): Record<Rarity, number> {
  const flv = Math.max(1, Math.min(MAX_FORGE_LV, Math.floor(forgeLevel)));
  const t = (flv - 1) / (MAX_FORGE_LV - 1);
  if (tier === "gold") {
    const legendary = 0.02 + t * 0.23;
    const epic = 0.2 + t * 0.25;
    const rare = Math.max(0, 1 - legendary - epic);
    return { common: 0, uncommon: 0, rare, epic, legendary };
  }
  if (tier === "mithril") {
    const legendary = t < 0.2 ? 0 : ((t - 0.2) / 0.8) * 0.12;
    const epic = 0.03 + t * 0.29;
    const rare = 0.29 + t * 0.09;
    const uncommon = Math.max(0, 1 - legendary - epic - rare);
    return { common: 0, uncommon, rare, epic, legendary };
  }
  const legendary = t < 0.45 ? 0 : ((t - 0.45) / 0.55) * 0.03;
  const epic = t < 0.2 ? 0 : ((t - 0.2) / 0.8) * 0.12;
  const rare = 0.03 + t * 0.24;
  const uncommon = 0.25 + t * 0.13;
  const common = Math.max(0, 1 - legendary - epic - rare - uncommon);
  return { common, uncommon, rare, epic, legendary };
}

export function trainingUpgradeCost(_stat: TrainingStat, currentLv: number): number {
  const lv = Math.max(0, Math.floor(currentLv));
  return Math.round(45 * Math.pow(1.22, lv) + lv * 12);
}

export function reforgeCost(item: EquipItem): { gold: number; dust: number } {
  const meta = RARITY_META[item.rarity];
  return {
    gold: Math.round((70 + item.level * 14) * meta.powerMul),
    dust: 6 + meta.rank * 5,
  };
}

export function skillDesc(skillId: SkillId, lv: number): string {
  const safeLv = Math.max(1, Math.min(MAX_SKILL_LV, Math.floor(lv)));
  switch (skillId) {
    case "flame_slash":
      return `每 3 擊爆發 ${Math.round((1.65 + 0.12 * (safeLv - 1)) * 100)}% 火焰傷害`;
    case "double_strike":
      return `每 4 擊額外連砍 2 下，每下 ${Math.round((0.7 + 0.06 * (safeLv - 1)) * 100)}%（吃暴擊／吸血）`;
    case "holy_heal":
      return `血量低於 55% 回復最大生命 ${Math.round(24 + 2.5 * (safeLv - 1))}%（冷卻 3 回合；推圖低血救急）`;
    case "arcane_shield":
      return `每 4 回合展開 ${Math.round(20 + 2 * (safeLv - 1))}% 最大生命護盾並反彈傷害`;
    case "armor_break":
      return `每 5 擊造成 ${Math.round((1.35 + 0.1 * (safeLv - 1)) * 100)}% 傷害，破防 ${Math.round(35 + 3 * (safeLv - 1))}%（3 回合）`;
    case "meteor":
      return `每 6 擊召喚星隕造成 ${Math.round((2.7 + 0.22 * (safeLv - 1)) * 100)}% 巨額傷害`;
  }
}

export function effectiveEquipPower(item: EquipItem): number {
  const lv = Math.max(0, Math.min(MAX_ENHANCE_LV, Math.floor(item.enhanceLv)));
  return Math.round(item.basePower * (1 + lv * 0.11)) + lv;
}

export function enhanceCost(item: EquipItem): { gold: number; dust: number } {
  const lv = Math.max(0, Math.floor(item.enhanceLv));
  return {
    gold: 24 + lv * 20 + lv * lv * 5,
    dust: 5 + lv * 4 + Math.floor(lv * lv * 0.9),
  };
}

export function equipQuickScore(item: EquipItem): number {
  const p = effectiveEquipPower(item);
  const slotWeight = item.slot === "armor" ? 0.8 : item.slot === "accessory" ? 5 : 4.5;
  const affixScore = item.affixes.reduce((sum, a) => sum + a.value * 1.4, 0);
  return Math.round(p * slotWeight + affixScore);
}

export function salvageReward(item: EquipItem): { dust: number; gold: number } {
  const meta = RARITY_META[item.rarity];
  const bonusDust = item.enhanceLv * 3;
  const bonusGold = item.enhanceLv * 4;
  return {
    dust: meta.dust + Math.floor(item.level * 0.6) + bonusDust,
    gold: meta.gold + item.level + bonusGold,
  };
}

export function computeHeroStats(
  state: Pick<RpgState, "level" | "equipped"> & { training?: Partial<Record<TrainingStat, number>> },
): HeroStats {
  const lv = Math.max(1, Math.floor(state.level));
  const tr = state.training ?? {};
  let hp = 100 + (lv - 1) * 20 + (tr.hp ?? 0) * TRAINING_META.hp.perLv;
  let atk = 14 + (lv - 1) * 3 + (tr.atk ?? 0) * TRAINING_META.atk.perLv;
  let def = 4 + Math.floor((lv - 1) * 1.4) + (tr.def ?? 0) * TRAINING_META.def.perLv;
  let critPct = 8;
  let critDmgPct = 160 + (tr.critDmg ?? 0) * TRAINING_META.critDmg.perLv;
  let lifesteal = 0;
  let bossDmg = 0;
  let goldBonus = 0;
  let expBonus = 0;
  let thorns = 0;
  let regen = 0;

  for (const slot of EQUIP_SLOTS) {
    const item = state.equipped[slot];
    if (!item) continue;
    const p = effectiveEquipPower(item);
    if (slot === "weapon") atk += p;
    else if (slot === "armor") {
      hp += p;
      def += Math.max(1, Math.round(p * 0.08));
    } else if (slot === "accessory") critPct += p;
    else if (slot === "grimoire") atk += p;

    for (const af of item.affixes) {
      if (af.type === "lifesteal") lifesteal += af.value;
      else if (af.type === "critDmg") critDmgPct += af.value;
      else if (af.type === "bossDmg") bossDmg += af.value;
      else if (af.type === "goldBonus") goldBonus += af.value;
      else if (af.type === "expBonus") expBonus += af.value;
      else if (af.type === "thorns") thorns += af.value;
      else if (af.type === "regen") regen += af.value;
    }
  }

  critPct = Math.min(75, critPct);
  const combatPower = Math.round(
    hp * 0.25 +
      atk * 4.5 +
      def * 3.0 +
      Math.max(0, critPct - 8) * 3 +
      Math.max(0, critDmgPct - 160) * 0.6 +
      lifesteal * 6 +
      bossDmg * 1.2 +
      thorns * 2 +
      regen * 3,
  );

  return {
    hp,
    atk,
    def,
    critPct,
    critDmgPct,
    lifesteal,
    bossDmg,
    goldBonus,
    expBonus,
    thorns,
    regen,
    combatPower,
  };
}

function buildEnemyFor(chapter: number, stage: number, isElite: boolean, r: number): CurrentEnemy {
  const chDef = getChapterDef(chapter);
  const mob = pick(chDef.mobs, r);
  const tierScale = Math.pow(1.68, Math.max(0, chapter - 1)) * (1 + (Math.min(stage, 4) - 1) * 0.16);
  const baseHp = chapter === 1 && stage === 1 && !isElite ? 58 : 74 * tierScale;
  const maxHp = Math.max(36, Math.round(baseHp * mob.hpMul * (isElite ? 1.32 : 1)));
  const atk = Math.max(9, Math.round((10 * Math.pow(1.58, chapter - 1) + stage * 2.0) * mob.atkMul * (isElite ? 1.22 : 1)));
  const def = Math.max(2, Math.round((4 * Math.pow(1.36, chapter - 1) + stage * 1.2) * mob.defMul));
  return {
    name: isElite ? `精英・${mob.name}` : mob.name,
    sprite: mob.sprite,
    hp: maxHp,
    maxHp,
    atk,
    def,
    isElite,
  };
}

function buildBossFor(chapter: number): {
  name: string;
  title: string;
  sprite: MobSpriteId;
  maxHp: number;
  atk: number;
  def: number;
  specialName: string;
  specialDesc: string;
  weakTip: string;
} {
  const chDef = getChapterDef(chapter);
  const b = chDef.boss;
  const baseHp = 420 * Math.pow(1.78, Math.max(0, chapter - 1));
  const baseAtk = 34 * Math.pow(1.56, Math.max(0, chapter - 1));
  const baseDef = 12 * Math.pow(1.42, Math.max(0, chapter - 1));
  return {
    name: b.name,
    title: b.title,
    sprite: b.sprite,
    maxHp: Math.round(baseHp * b.hpMul),
    atk: Math.round(baseAtk * b.atkMul),
    def: Math.round(baseDef * b.defMul),
    specialName: b.specialName,
    specialDesc: b.specialDesc,
    weakTip: b.weakTip,
  };
}

export function createInitialRpgState(seed = 20261223): RpgState {
  const starterWeapon: EquipItem = {
    id: "eq_1",
    slot: "weapon",
    name: "見習鐵劍",
    rarity: "common",
    level: 1,
    basePower: 4,
    enhanceLv: 0,
    affixes: [],
  };
  const firstEnemy: CurrentEnemy = {
    name: "青苔史萊姆",
    sprite: "slime",
    hp: 58,
    maxHp: 58,
    atk: 10,
    def: 2,
    isElite: false,
  };
  return {
    version: RPG_VERSION,
    level: 1,
    exp: 0,
    gold: 20,
    dust: 8,
    chapter: 1,
    stage: 1,
    stageKills: 0,
    bossReady: false,
    bossClearedCount: 0,
    highestChapter: 1,
    highestStage: 1,
    totalHits: 0,
    totalKills: 0,
    heroHp: 100,
    weakCharge: 0,
    forgeLevel: 1,
    training: { hp: 0, atk: 0, def: 0, critDmg: 0 },
    enemy: firstEnemy,
    chests: { wood: 1, mithril: 0, gold: 0 },
    equipped: {
      weapon: starterWeapon,
      armor: null,
      accessory: null,
      grimoire: null,
    },
    inventory: [],
    skillLevels: { flame_slash: 1 },
    equippedSkills: ["flame_slash"],
    dailyChestClaimedDate: "",
    logs: [{ id: 1, text: "踏上翠綠邊境，每次打字答對都將揮劍遠征！", kind: "info" }],
    nextItemSeq: 2,
    nextLogSeq: 2,
    rngState: (seed >>> 0) || 20261223,
    sessionDelta: emptySessionDelta(),
  };
}

function cloneRpgState(state: RpgState): RpgState {
  return {
    ...state,
    training: { ...state.training },
    enemy: { ...state.enemy },
    chests: { ...state.chests },
    equipped: {
      weapon: state.equipped.weapon ? { ...state.equipped.weapon, affixes: state.equipped.weapon.affixes.map((a) => ({ ...a })) } : null,
      armor: state.equipped.armor ? { ...state.equipped.armor, affixes: state.equipped.armor.affixes.map((a) => ({ ...a })) } : null,
      accessory: state.equipped.accessory ? { ...state.equipped.accessory, affixes: state.equipped.accessory.affixes.map((a) => ({ ...a })) } : null,
      grimoire: state.equipped.grimoire ? { ...state.equipped.grimoire, affixes: state.equipped.grimoire.affixes.map((a) => ({ ...a })) } : null,
    },
    inventory: state.inventory.map((i) => ({ ...i, affixes: i.affixes.map((a) => ({ ...a })) })),
    skillLevels: { ...state.skillLevels },
    equippedSkills: [...state.equippedSkills],
    logs: state.logs.map((l) => ({ ...l })),
    sessionDelta: { ...state.sessionDelta },
  };
}

function grantExp(state: RpgState, rawAmount: number): number {
  const amount = Math.max(0, Math.round(rawAmount));
  if (amount <= 0) return 0;
  state.exp += amount;
  let ups = 0;
  while (state.level < MAX_RPG_LEVEL) {
    const need = expToNextLevel(state.level);
    if (state.exp < need) break;
    state.exp -= need;
    state.level += 1;
    ups += 1;
    pushLog(state, `升級！冒險者到達 Lv.${state.level}`, "level");

    for (const sk of SKILLS) {
      if (state.level >= sk.unlockLv && !state.skillLevels[sk.id]) {
        state.skillLevels[sk.id] = 1;
        pushLog(state, `領悟新技能「${sk.name}」！`, "skill");
        const slots = maxSkillSlots(state.level);
        if (state.equippedSkills.length < slots && !state.equippedSkills.includes(sk.id)) {
          state.equippedSkills.push(sk.id);
        }
      }
    }
  }
  return ups;
}

function calcPhysDamage(atk: number, targetDef: number): number {
  const mit = Math.round((atk * 100) / (100 + Math.max(0, targetDef) * 1.6));
  const floor = Math.max(1, Math.round(atk * 0.22));
  return Math.max(floor, mit);
}

function comboMultiplier(tier?: ComboTierLike): number {
  if (tier === "fever") return 1.5;
  if (tier === "hot") return 1.25;
  if (tier === "warm") return 1.1;
  return 1.0;
}

function updateHighest(state: RpgState): void {
  if (
    state.chapter > state.highestChapter ||
    (state.chapter === state.highestChapter && state.stage > state.highestStage)
  ) {
    state.highestChapter = state.chapter;
    state.highestStage = state.stage;
  }
}

export function applyTypingHit(
  prevState: RpgState,
  ctx: { mode: RpgDrillMode; comboTier?: ComboTierLike; weakGraduated?: boolean },
): { state: RpgState; event: TypingHitEvent } {
  const state = cloneRpgState(prevState);
  const stats = computeHeroStats(state);
  state.totalHits += 1;
  state.sessionDelta.hits += 1;

  // Determine attack skill proc by hit cadence
  let skillTriggered: SkillId | null = null;
  let skillLabel: string | null = null;
  let dmgMul = 1;
  let hitCount = 1;

  const hasSkill = (id: SkillId): boolean =>
    state.equippedSkills.includes(id) && (state.skillLevels[id] ?? 0) >= 1;

  if (hasSkill("meteor") && state.totalHits % 6 === 0) {
    const lv = state.skillLevels.meteor ?? 1;
    skillTriggered = "meteor";
    skillLabel = "星隕術";
    dmgMul = 2.7 + 0.22 * (lv - 1);
  } else if (hasSkill("armor_break") && state.totalHits % 5 === 0) {
    const lv = state.skillLevels.armor_break ?? 1;
    skillTriggered = "armor_break";
    skillLabel = "破甲重擊";
    dmgMul = 1.35 + 0.1 * (lv - 1);
  } else if (hasSkill("double_strike") && state.totalHits % 4 === 0) {
    const lv = state.skillLevels.double_strike ?? 1;
    skillTriggered = "double_strike";
    skillLabel = "疾風連擊";
    dmgMul = 0.7 + 0.06 * (lv - 1);
    hitCount = 2;
  } else if (hasSkill("flame_slash") && state.totalHits % 3 === 0) {
    const lv = state.skillLevels.flame_slash ?? 1;
    skillTriggered = "flame_slash";
    skillLabel = "烈焰斬";
    dmgMul = 1.65 + 0.12 * (lv - 1);
  }

  const critChance = Math.min(95, stats.critPct + (ctx.mode === "short" ? 20 : 0));
  let isCrit = false;
  let totalDmg = 0;

  for (let i = 0; i < hitCount; i++) {
    const jitter = 0.92 + nextRand(state) * 0.16;
    const hitCrit = nextRand(state) * 100 < critChance;
    if (hitCrit) isCrit = true;
    const base = calcPhysDamage(stats.atk * dmgMul * jitter, state.enemy.def);
    totalDmg += hitCrit ? Math.round((base * stats.critDmgPct) / 100) : base;
  }

  state.heroHp = Math.min(stats.hp, Math.max(1, state.heroHp));

  let weakChest = false;
  if (ctx.weakGraduated) {
    const holyDmg = Math.max(1, Math.round(stats.atk * 2.5));
    totalDmg += holyDmg;
    state.weakCharge += 1;
    if (state.weakCharge >= WEAK_CHARGE_TARGET) {
      state.weakCharge = 0;
      state.chests.mithril += 1;
      state.sessionDelta.chests += 1;
      weakChest = true;
      pushLog(state, "聖光斬！弱點充能滿載，獲贈秘銀寶箱 ×1", "loot");
    } else {
      pushLog(state, `聖光斬！弱點充能 ${state.weakCharge}/${WEAK_CHARGE_TARGET}`, "loot");
    }
  }

  let fieldHeal = 0;
  const hitHeal = Math.round((totalDmg * stats.lifesteal) / 100) + stats.regen;
  if (hitHeal > 0) {
    const before = state.heroHp;
    state.heroHp = Math.min(stats.hp, state.heroHp + hitHeal);
    fieldHeal += state.heroHp - before;
  }

  const comboMul = comboMultiplier(ctx.comboTier);
  const expMul = comboMul * (1 + stats.expBonus / 100);
  const goldMul = comboMul * (1 + stats.goldBonus / 100);

  let expGained = Math.max(1, Math.round(1 * expMul));
  let goldGained = 0;
  let killed = false;
  let enemyCounterDamage = 0;
  let retreated = false;
  let droppedChest: ChestTier | null = null;
  let stageChest: ChestTier | null = null;
  let stageAdvanced = false;
  let enteredBossDoor = false;
  const enemyName = state.enemy.name;

  state.enemy.hp = Math.max(0, state.enemy.hp - totalDmg);

  if (state.enemy.hp <= 0) {
    killed = true;
    state.totalKills += 1;
    state.sessionDelta.kills += 1;
    const eliteExp = state.enemy.isElite ? 1.25 : 1;
    const eliteGold = state.enemy.isElite ? 1.35 : 1;
    const killExp = Math.round((6 + state.chapter * 4 + (Math.min(state.stage, 4) - 1) * 2) * eliteExp * expMul);
    const killGold = Math.round((6 + state.chapter * 4 + (Math.min(state.stage, 4) - 1) * 1.5) * eliteGold * goldMul);
    expGained += killExp;
    goldGained += killGold;
    state.gold += killGold;

    const killHeal = Math.round(stats.hp * 0.14) + stats.regen * 2;
    if (killHeal > 0) {
      const before = state.heroHp;
      state.heroHp = Math.min(stats.hp, state.heroHp + killHeal);
      fieldHeal += state.heroHp - before;
    }

    const dropChance = ctx.comboTier === "fever" ? 0.055 : 0.04;
    if (nextRand(state) < dropChance) {
      state.chests.wood += 1;
      state.sessionDelta.chests += 1;
      droppedChest = "wood";
    }

    pushLog(
      state,
      `擊敗 ${enemyName}（+${killExp} EXP／+${killGold} 金幣${droppedChest ? "／木質寶箱" : ""}）`,
      "kill",
    );

    if (!state.bossReady) {
      const meta = stageMeta(state.chapter, state.stage);
      state.stageKills += 1;
      if (!meta.isBossStage && state.stageKills >= meta.requiredKills) {
        state.stageKills = 0;
        stageAdvanced = true;
        if (state.stage < 4) {
          state.stage += 1;
          const stageGold = Math.round((20 + state.chapter * 12) * goldMul);
          const stageDust = 5 + state.chapter * 2;
          state.gold += stageGold;
          state.dust += stageDust;
          goldGained += stageGold;
          pushLog(state, `通過關卡 ${meta.label}！獲得 +${stageGold} 金幣與 +${stageDust} 粉塵`, "loot");
        } else {
          state.stage = 5;
          state.bossReady = true;
          state.chests.mithril += 1;
          state.sessionDelta.chests += 1;
          stageChest = "mithril";
          enteredBossDoor = true;
          const boss = getChapterDef(state.chapter).boss;
          pushLog(state, `抵達魔王門前：${boss.name}！獲贈秘銀寶箱 ×1`, "boss");
        }
        updateHighest(state);
      }
    }

    state.enemy = buildEnemyFor(state.chapter, state.stage, state.bossReady, nextRand(state));
  } else if (state.totalHits % 2 === 0) {
    const cJitter = 0.92 + nextRand(state) * 0.16;
    enemyCounterDamage = calcPhysDamage(state.enemy.atk * 0.9 * cJitter, stats.def);
    state.heroHp = Math.max(0, state.heroHp - enemyCounterDamage);

    if (
      hasSkill("holy_heal") &&
      state.heroHp > 0 &&
      state.heroHp / stats.hp < 0.45 &&
      state.totalHits % 6 === 0
    ) {
      const emergencyHeal = Math.round(stats.hp * 0.18);
      const before = state.heroHp;
      state.heroHp = Math.min(stats.hp, state.heroHp + emergencyHeal);
      fieldHeal += state.heroHp - before;
    }

    if (state.heroHp <= 0) {
      retreated = true;
      state.heroHp = stats.hp;
      state.enemy.hp = state.enemy.maxHp;
      state.sessionDelta.retreats += 1;
      pushLog(
        state,
        `不敵 ${enemyName}，撤回營地整補滿血（零損失！建議強化防具或訓練體質／鐵壁）`,
        "info",
      );
    }
  }

  const levelUps = grantExp(state, expGained);
  if (levelUps > 0) {
    state.heroHp = computeHeroStats(state).hp;
  }
  state.sessionDelta.exp += expGained;
  state.sessionDelta.gold += goldGained;
  state.sessionDelta.levelUps += levelUps;

  return {
    state,
    event: {
      damage: totalDmg,
      isCrit,
      skillTriggered,
      skillLabel,
      weakHolySlash: !!ctx.weakGraduated,
      expGained,
      goldGained,
      killed,
      enemyName,
      enemyCounterDamage,
      fieldHeal,
      retreated,
      weakCharge: state.weakCharge,
      droppedChest,
      stageChest,
      weakChest,
      levelUps,
      stageAdvanced,
      enteredBossDoor,
    },
  };
}

export function grantDailyRewardChest(
  prevState: RpgState,
  dateKey: string,
): { state: RpgState; granted: boolean } {
  if (!dateKey || prevState.dailyChestClaimedDate === dateKey) {
    return { state: prevState, granted: false };
  }
  const state = cloneRpgState(prevState);
  state.dailyChestClaimedDate = dateKey;
  state.chests.gold += 1;
  state.sessionDelta.chests += 1;
  pushLog(state, "完成蝦米日報！獲得黃金寶箱 ×1", "loot");
  return { state, granted: true };
}

function rollChestRarity(tier: ChestTier, forgeLevel: number, r: number): Rarity {
  const odds = forgeChestOdds(tier, forgeLevel);
  let acc = 0;
  for (const rarity of RARITIES) {
    acc += odds[rarity];
    if (r < acc) return rarity;
  }
  return "legendary";
}

function rollAffixesForRarity(state: RpgState, rarity: Rarity): EquipAffix[] {
  const meta = RARITY_META[rarity];
  const affixPool: AffixType[] = ["lifesteal", "critDmg", "bossDmg", "goldBonus", "expBonus", "thorns", "regen"];
  const affixes: EquipAffix[] = [];
  for (let i = 0; i < meta.affixCount && affixPool.length > 0; i++) {
    const idx = Math.floor(nextRand(state) * affixPool.length);
    const type = affixPool.splice(idx, 1)[0];
    const afMeta = AFFIX_META[type];
    const roll = afMeta.min + nextRand(state) * (afMeta.max - afMeta.min);
    const scaled = roll + afMeta.scalePerRarity * Math.max(0, meta.rank - 1);
    affixes.push({ type, value: Math.max(1, Math.round(scaled)) });
  }
  return affixes;
}

function rollEquipItem(state: RpgState, rarity: Rarity): EquipItem {
  const slot = pick(EQUIP_SLOTS, nextRand(state));
  const prefix = pick(EQUIP_PREFIX_BY_RARITY[rarity], nextRand(state));
  const noun = pick(EQUIP_NOUNS[slot], nextRand(state));
  const meta = RARITY_META[rarity];
  const ch = Math.max(1, state.chapter);
  const chScale = Math.pow(1.48, ch - 1);
  const fMul = 1 + (Math.max(1, Math.min(MAX_FORGE_LV, state.forgeLevel)) - 1) * 0.03;
  const variance = 0.92 + nextRand(state) * 0.18;

  let rawPower: number;
  if (slot === "weapon") {
    rawPower = 7 * chScale * meta.powerMul * fMul * variance;
  } else if (slot === "armor") {
    rawPower = 46 * chScale * meta.powerMul * fMul * variance;
  } else if (slot === "accessory") {
    rawPower = Math.min(24, (3 + (ch - 1) * 1.4) * meta.powerMul * variance);
  } else {
    rawPower = 4.5 * chScale * meta.powerMul * fMul * variance;
  }

  return {
    id: `eq_${state.nextItemSeq++}`,
    slot,
    name: `${prefix}${noun}`,
    rarity,
    level: ch,
    basePower: Math.max(1, Math.round(rawPower)),
    enhanceLv: 0,
    affixes: rollAffixesForRarity(state, rarity),
  };
}

export function openChest(
  prevState: RpgState,
  tier: ChestTier,
): { state: RpgState; ok: boolean; error?: string; item?: EquipItem; gold?: number; dust?: number } {
  if ((prevState.chests[tier] ?? 0) <= 0) {
    return { state: prevState, ok: false, error: `目前沒有${CHEST_META[tier].label}。` };
  }
  if (prevState.inventory.length >= MAX_INVENTORY) {
    return { state: prevState, ok: false, error: "背包已滿（24 件），請先分解舊裝備再開箱。" };
  }
  const state = cloneRpgState(prevState);
  state.chests[tier] -= 1;

  const rarity = rollChestRarity(tier, state.forgeLevel, nextRand(state));
  const item = rollEquipItem(state, rarity);
  state.inventory = [item, ...state.inventory];

  const stats = computeHeroStats(state);
  const goldMul = 1 + stats.goldBonus / 100;
  const baseGold =
    tier === "gold" ? 20 + state.chapter * 6 : tier === "mithril" ? 10 + state.chapter * 3 : 4 + state.chapter * 2;
  const baseDust =
    tier === "gold" ? 12 + state.chapter * 3 : tier === "mithril" ? 6 + state.chapter * 2 : 2 + state.chapter;
  const gold = Math.round(baseGold * goldMul);
  const dust = baseDust;
  state.gold += gold;
  state.dust += dust;

  pushLog(state, `開啟${CHEST_META[tier].label}：獲得【${RARITY_META[item.rarity].label}】${item.name}`, "loot");
  return { state, ok: true, item, gold, dust };
}

export function equipItem(prevState: RpgState, itemId: string): RpgState {
  const idx = prevState.inventory.findIndex((i) => i.id === itemId);
  if (idx < 0) return prevState;
  const state = cloneRpgState(prevState);
  const [target] = state.inventory.splice(idx, 1);
  const prevEq = state.equipped[target.slot];
  state.equipped[target.slot] = target;
  if (prevEq) state.inventory.unshift(prevEq);
  state.heroHp = Math.min(computeHeroStats(state).hp, Math.max(1, state.heroHp));
  pushLog(state, `裝備了 ${target.name}${target.enhanceLv > 0 ? ` +${target.enhanceLv}` : ""}`, "info");
  return state;
}

export function enhanceEquipped(
  prevState: RpgState,
  slot: EquipSlot,
): { state: RpgState; ok: boolean; error?: string; cost?: { gold: number; dust: number } } {
  const cur = prevState.equipped[slot];
  if (!cur) return { state: prevState, ok: false, error: "此欄位尚未裝備物品。" };
  if (cur.enhanceLv >= MAX_ENHANCE_LV) return { state: prevState, ok: false, error: "已達最高強化等級 +15。" };
  const cost = enhanceCost(cur);
  if (prevState.gold < cost.gold || prevState.dust < cost.dust) {
    return {
      state: prevState,
      ok: false,
      error: `素材不足（需 ${cost.gold} 金幣與 ${cost.dust} 粉塵）。`,
      cost,
    };
  }
  const state = cloneRpgState(prevState);
  const target = state.equipped[slot]!;
  state.gold -= cost.gold;
  state.dust -= cost.dust;
  target.enhanceLv += 1;
  pushLog(state, `強化成功！${target.name} 升至 +${target.enhanceLv}`, "info");
  return { state, ok: true, cost };
}

export function reforgeEquipped(
  prevState: RpgState,
  slot: EquipSlot,
): { state: RpgState; ok: boolean; error?: string; cost?: { gold: number; dust: number }; affixes?: EquipAffix[] } {
  const cur = prevState.equipped[slot];
  if (!cur) return { state: prevState, ok: false, error: "此欄位尚未裝備物品。" };
  if (RARITY_META[cur.rarity].affixCount <= 0) {
    return { state: prevState, ok: false, error: "普通品質裝備沒有詞綴，無法重鑄。" };
  }
  const cost = reforgeCost(cur);
  if (prevState.gold < cost.gold || prevState.dust < cost.dust) {
    return {
      state: prevState,
      ok: false,
      error: `素材不足（需 ${cost.gold} 金幣與 ${cost.dust} 粉塵）。`,
      cost,
    };
  }
  const state = cloneRpgState(prevState);
  const target = state.equipped[slot]!;
  state.gold -= cost.gold;
  state.dust -= cost.dust;
  target.affixes = rollAffixesForRarity(state, target.rarity);
  pushLog(state, `重鑄成功！${target.name} 詞綴已刷新`, "info");
  return { state, ok: true, cost, affixes: target.affixes.map((a) => ({ ...a })) };
}

export function upgradeForge(
  prevState: RpgState,
): { state: RpgState; ok: boolean; error?: string; cost?: number } {
  if (prevState.forgeLevel >= MAX_FORGE_LV) {
    return { state: prevState, ok: false, error: `鍛造爐已達最高等級 Lv.${MAX_FORGE_LV}。` };
  }
  const cost = forgeUpgradeCost(prevState.forgeLevel);
  if (prevState.gold < cost) {
    return { state: prevState, ok: false, error: `金幣不足（需 ${cost} 金幣）。`, cost };
  }
  const state = cloneRpgState(prevState);
  state.gold -= cost;
  state.forgeLevel += 1;
  pushLog(state, `鍛造爐升至 Lv.${state.forgeLevel}！開箱高品質機率與基礎品質提升`, "loot");
  return { state, ok: true, cost };
}

export function trainStat(
  prevState: RpgState,
  stat: TrainingStat,
): { state: RpgState; ok: boolean; error?: string; cost?: number } {
  const curLv = prevState.training[stat] ?? 0;
  if (curLv >= MAX_TRAINING_LV) {
    return { state: prevState, ok: false, error: "該項鍛鍊已達上限。" };
  }
  const cost = trainingUpgradeCost(stat, curLv);
  if (prevState.gold < cost) {
    return { state: prevState, ok: false, error: `金幣不足（需 ${cost} 金幣）。`, cost };
  }
  const state = cloneRpgState(prevState);
  state.gold -= cost;
  state.training[stat] = curLv + 1;
  if (stat === "hp") {
    state.heroHp = Math.min(computeHeroStats(state).hp, state.heroHp + TRAINING_META.hp.perLv);
  }
  pushLog(state, `${TRAINING_META[stat].label}升至 Lv.${curLv + 1}`, "info");
  return { state, ok: true, cost };
}

export function salvageItem(
  prevState: RpgState,
  itemId: string,
): { state: RpgState; ok: boolean; dust: number; gold: number } {
  const idx = prevState.inventory.findIndex((i) => i.id === itemId);
  if (idx < 0) return { state: prevState, ok: false, dust: 0, gold: 0 };
  const state = cloneRpgState(prevState);
  const [removed] = state.inventory.splice(idx, 1);
  const reward = salvageReward(removed);
  state.dust += reward.dust;
  state.gold += reward.gold;
  return { state, ok: true, ...reward };
}

export function salvageBulk(
  prevState: RpgState,
  maxRarity: "common" | "uncommon" | "rare" = "uncommon",
): { state: RpgState; count: number; dust: number; gold: number } {
  const maxRank = RARITY_META[maxRarity].rank;
  const toSalvage = prevState.inventory.filter((i) => RARITY_META[i.rarity].rank <= maxRank);
  if (toSalvage.length === 0) return { state: prevState, count: 0, dust: 0, gold: 0 };
  const state = cloneRpgState(prevState);
  let dust = 0;
  let gold = 0;
  state.inventory = state.inventory.filter((i) => {
    if (RARITY_META[i.rarity].rank <= maxRank) {
      const r = salvageReward(i);
      dust += r.dust;
      gold += r.gold;
      return false;
    }
    return true;
  });
  state.dust += dust;
  state.gold += gold;
  pushLog(state, `分解 ${toSalvage.length} 件裝備（+${dust} 粉塵／+${gold} 金幣）`, "info");
  return { state, count: toSalvage.length, dust, gold };
}

export function upgradeSkill(
  prevState: RpgState,
  skillId: SkillId,
): { state: RpgState; ok: boolean; error?: string; cost?: number } {
  const curLv = prevState.skillLevels[skillId] ?? 0;
  if (curLv <= 0) return { state: prevState, ok: false, error: "尚未解鎖此技能。" };
  if (curLv >= MAX_SKILL_LV) return { state: prevState, ok: false, error: "技能已達最高等級 Lv.10。" };
  if (curLv >= prevState.level) {
    return { state: prevState, ok: false, error: `技能等級不可超過冒險者等級（目前 Lv.${prevState.level}）。` };
  }
  const cost = skillUpgradeCost(curLv);
  if (prevState.gold < cost) {
    return { state: prevState, ok: false, error: `金幣不足（需 ${cost} 金幣）。`, cost };
  }
  const state = cloneRpgState(prevState);
  state.gold -= cost;
  state.skillLevels[skillId] = curLv + 1;
  pushLog(state, `技能「${SKILL_MAP[skillId].name}」升至 Lv.${curLv + 1}`, "skill");
  return { state, ok: true, cost };
}

export function toggleEquipSkill(
  prevState: RpgState,
  skillId: SkillId,
): { state: RpgState; ok: boolean; error?: string } {
  if ((prevState.skillLevels[skillId] ?? 0) <= 0) {
    return { state: prevState, ok: false, error: "尚未解鎖此技能。" };
  }
  const state = cloneRpgState(prevState);
  const idx = state.equippedSkills.indexOf(skillId);
  if (idx >= 0) {
    state.equippedSkills.splice(idx, 1);
    return { state, ok: true };
  }
  const slots = maxSkillSlots(state.level);
  if (state.equippedSkills.length >= slots) {
    return { state: prevState, ok: false, error: `目前最多裝備 ${slots} 招技能（Lv.10 解鎖第 3 槽）。` };
  }
  state.equippedSkills.push(skillId);
  return { state, ok: true };
}

export function simulateBossBattle(
  prevState: RpgState,
  mode: BossBattleMode = "auto",
): { state: RpgState; result: BossBattleResult } {
  const state = cloneRpgState(prevState);
  const stats = computeHeroStats(state);
  const boss = buildBossFor(state.chapter);

  let heroHp = stats.hp;
  let heroShield = 0;
  let bossHp = boss.maxHp;
  let bossDefDownTurns = 0;
  let healCooldown = 0;
  let shieldTurns = 0;
  let bossEnraged = false;

  const hasSkill = (id: SkillId): boolean =>
    state.equippedSkills.includes(id) && (state.skillLevels[id] ?? 0) >= 1;

  const turns: BattleTurn[] = [];
  const bossMul = 1 + stats.bossDmg / 100;
  const maxRounds = 35;

  for (let round = 1; round <= maxRounds && heroHp > 0 && bossHp > 0; round++) {
    // Support skills before attack
    let shieldGained = 0;
    let heal = 0;
    if (hasSkill("holy_heal") && heroHp / stats.hp < 0.55 && healCooldown === 0) {
      const lv = state.skillLevels.holy_heal ?? 1;
      heal = Math.round(stats.hp * (0.24 + 0.025 * (lv - 1)));
      heroHp = Math.min(stats.hp, heroHp + heal);
      healCooldown = 3;
      turns.push({
        round,
        actor: "hero",
        actionLabel: "聖光治癒",
        damage: 0,
        heal,
        shieldGained: 0,
        thornsDamage: 0,
        isCrit: false,
        isSpecial: true,
        heroHp,
        heroMaxHp: stats.hp,
        heroShield,
        bossHp,
        bossMaxHp: boss.maxHp,
        bossDefDownTurns,
        bossEnraged,
        note: `聖光治癒回復 ${heal} HP`,
      });
    } else if (hasSkill("arcane_shield") && round % 4 === 1) {
      const lv = state.skillLevels.arcane_shield ?? 1;
      shieldGained = Math.round(stats.hp * (0.2 + 0.02 * (lv - 1)));
      heroShield += shieldGained;
      shieldTurns = 2;
      turns.push({
        round,
        actor: "hero",
        actionLabel: "奧術護盾",
        damage: 0,
        heal: 0,
        shieldGained,
        thornsDamage: 0,
        isCrit: false,
        isSpecial: true,
        heroHp,
        heroMaxHp: stats.hp,
        heroShield,
        bossHp,
        bossMaxHp: boss.maxHp,
        bossDefDownTurns,
        bossEnraged,
        note: `展開 ${shieldGained} 點護盾`,
      });
    }

    // Hero attack
    let actionLabel = "普攻斬擊";
    let dmgMul = 1;
    let hits = 1;
    let isSpecial = false;
    let appliedArmorBreak = false;

    if (hasSkill("meteor") && round % 6 === 0) {
      const lv = state.skillLevels.meteor ?? 1;
      actionLabel = "星隕術";
      dmgMul = 2.7 + 0.22 * (lv - 1);
      isSpecial = true;
    } else if (hasSkill("armor_break") && round % 5 === 0) {
      const lv = state.skillLevels.armor_break ?? 1;
      actionLabel = "破甲重擊";
      dmgMul = 1.35 + 0.1 * (lv - 1);
      isSpecial = true;
      appliedArmorBreak = true;
    } else if (hasSkill("double_strike") && round % 4 === 0) {
      const lv = state.skillLevels.double_strike ?? 1;
      actionLabel = "疾風連擊";
      dmgMul = 0.7 + 0.06 * (lv - 1);
      hits = 2;
      isSpecial = true;
    } else if (hasSkill("flame_slash") && round % 3 === 0) {
      const lv = state.skillLevels.flame_slash ?? 1;
      actionLabel = "烈焰斬";
      dmgMul = 1.65 + 0.12 * (lv - 1);
      isSpecial = true;
    }

    const armorBreakLv = state.skillLevels.armor_break ?? 1;
    const defReduction = bossDefDownTurns > 0 ? 0.35 + 0.03 * (armorBreakLv - 1) : 0;
    const effectiveBossDef = Math.max(0, boss.def * (1 - defReduction));

    let heroDmg = 0;
    let isCrit = false;
    for (let h = 0; h < hits; h++) {
      const jitter = 0.94 + nextRand(state) * 0.12;
      const crit = nextRand(state) * 100 < stats.critPct;
      if (crit) isCrit = true;
      let d = calcPhysDamage(stats.atk * dmgMul * jitter * bossMul, effectiveBossDef);
      if (crit) d = Math.round((d * stats.critDmgPct) / 100);
      heroDmg += d;
    }

    if (appliedArmorBreak) bossDefDownTurns = 3;
    bossHp = Math.max(0, bossHp - heroDmg);

    const lifeHeal = Math.round((heroDmg * stats.lifesteal) / 100) + stats.regen;
    if (lifeHeal > 0 && heroHp > 0) {
      heroHp = Math.min(stats.hp, heroHp + lifeHeal);
    }

    let enrageTriggeredNote = "";
    if (!bossEnraged && bossHp > 0 && bossHp <= boss.maxHp * 0.5) {
      bossEnraged = true;
      enrageTriggeredNote = " · 魔王狂暴！";
    }

    turns.push({
      round,
      actor: "hero",
      actionLabel,
      damage: heroDmg,
      heal: lifeHeal,
      shieldGained: 0,
      thornsDamage: 0,
      isCrit,
      isSpecial,
      heroHp,
      heroMaxHp: stats.hp,
      heroShield,
      bossHp,
      bossMaxHp: boss.maxHp,
      bossDefDownTurns,
      bossEnraged,
      note: `${actionLabel}造成 ${heroDmg}${isCrit ? " 暴擊" : ""} 傷害${lifeHeal > 0 ? `，回復 ${lifeHeal}` : ""}${enrageTriggeredNote}`,
    });

    if (bossHp <= 0) break;

    // Boss turn
    const bossSpecial = round % 3 === 0;
    const specMul = boss.sprite === "boss_balrog" && bossSpecial ? 1.72 : bossSpecial ? 1.52 : 1.0;
    const enrMul = (bossEnraged ? 1.25 : 1.0) * (round > 15 ? 1 + (round - 15) * 0.08 : 1.0);
    const effectiveHeroDef = boss.sprite === "boss_dragon" && bossSpecial ? stats.def * 0.65 : stats.def;
    const bossRaw = calcPhysDamage(
      boss.atk * specMul * enrMul * (0.94 + nextRand(state) * 0.12),
      effectiveHeroDef,
    );
    const shieldAbsorb = Math.min(heroShield, bossRaw);
    heroShield -= shieldAbsorb;
    const hpLost = Math.max(0, bossRaw - shieldAbsorb);
    heroHp = Math.max(0, heroHp - hpLost);

    let thornsDmg = 0;
    if (stats.thorns > 0) thornsDmg += stats.thorns;
    if (shieldTurns > 0 && hasSkill("arcane_shield")) {
      thornsDmg += Math.max(2, Math.round(bossRaw * 0.25));
    }
    if (thornsDmg > 0) {
      bossHp = Math.max(0, bossHp - thornsDmg);
    }

    let bossHealNote = "";
    if (boss.sprite === "boss_treant" && bossSpecial && bossHp > 0) {
      const bHeal = Math.round(boss.maxHp * 0.04);
      bossHp = Math.min(boss.maxHp, bossHp + bHeal);
      bossHealNote = `，回復 ${bHeal}`;
    }

    turns.push({
      round,
      actor: "boss",
      actionLabel: bossSpecial ? boss.specialName : "魔王攻擊",
      damage: hpLost,
      heal: 0,
      shieldGained: 0,
      thornsDamage: thornsDmg,
      isCrit: false,
      isSpecial: bossSpecial,
      heroHp,
      heroMaxHp: stats.hp,
      heroShield,
      bossHp,
      bossMaxHp: boss.maxHp,
      bossDefDownTurns,
      bossEnraged,
      note: `${bossSpecial ? boss.specialName : boss.name}${bossEnraged ? "（狂暴）" : ""}造成 ${bossRaw} 傷害${shieldAbsorb > 0 ? `（護盾擋 ${shieldAbsorb}）` : ""}${thornsDmg > 0 ? `，反傷 ${thornsDmg}` : ""}${bossHealNote}`,
    });

    if (healCooldown > 0) healCooldown -= 1;
    if (bossDefDownTurns > 0) bossDefDownTurns -= 1;
    if (shieldTurns > 0) shieldTurns -= 1;
  }

  const won = bossHp <= 0;
  let rewards = { exp: 0, gold: 0, chest: null as ChestTier | null, levelUps: 0 };
  const tips: string[] = [];

  if (won) {
    const expMul = 1 + stats.expBonus / 100;
    const goldMul = 1 + stats.goldBonus / 100;
    const exp = Math.round((60 + state.chapter * 35) * expMul);
    const gold = Math.round((35 + state.chapter * 22) * goldMul);
    state.gold += gold;
    state.chests.gold += 1;
    state.sessionDelta.gold += gold;
    state.sessionDelta.exp += exp;
    state.sessionDelta.chests += 1;
    const levelUps = grantExp(state, exp);
    state.sessionDelta.levelUps += levelUps;

    state.bossClearedCount += 1;
    const clearedCh = state.chapter;
    state.chapter += 1;
    state.stage = 1;
    state.stageKills = 0;
    state.bossReady = false;
    updateHighest(state);
    state.enemy = buildEnemyFor(state.chapter, 1, false, nextRand(state));

    pushLog(state, `討伐成功！擊敗 ${boss.name}，進軍第 ${state.chapter} 章（+${exp} EXP／黃金寶箱 ×1）`, "boss");
    rewards = { exp, gold, chest: "gold", levelUps };
    if (clearedCh === 5) {
      pushLog(state, "已通關五大章節，開啟無盡深淵遠征！", "boss");
    }
  } else {
    tips.push(boss.weakTip);
    if (!hasSkill("holy_heal") && (state.skillLevels.holy_heal ?? 0) > 0) {
      tips.push("你已解鎖「聖光治癒」，可以裝上它大幅提高續航力。");
    }
    if (!hasSkill("armor_break") && (state.skillLevels.armor_break ?? 0) > 0) {
      tips.push("試著裝備「破甲重擊」來削弱魔王防禦。");
    }
    if (state.chests.wood + state.chests.mithril + state.chests.gold > 0) {
      tips.push("還有未開啟的寶箱，升級鍛造爐後開箱換裝備會更有感！");
    }
    if (state.gold >= trainingUpgradeCost("hp", state.training.hp ?? 0)) {
      tips.push("手頭金幣充裕，可到「冒險者訓練所」投資體質與鐵壁提高容錯。");
    }
    if (state.equipped.weapon && RARITY_META[state.equipped.weapon.rarity].affixCount > 0) {
      tips.push("也可以用鐵匠重鑄洗出「吸血／對王增傷」等關鍵詞綴！");
    }
    tips.push("戰敗完全無懲罰，回到營地滿血整裝後隨時再戰。");
    pushLog(state, `惜敗於 ${boss.name}，無任何損失，整裝後再挑戰！`, "info");
  }

  state.heroHp = computeHeroStats(state).hp;

  return {
    state,
    result: {
      mode,
      won,
      bossName: boss.name,
      bossTitle: boss.title,
      bossSprite: boss.sprite,
      chapter: prevState.chapter,
      heroMaxHp: stats.hp,
      bossMaxHp: boss.maxHp,
      turns,
      rewards,
      tips,
    },
  };
}

export function clearSessionDelta(prevState: RpgState): RpgState {
  if (
    prevState.sessionDelta.hits === 0 &&
    prevState.sessionDelta.kills === 0 &&
    prevState.sessionDelta.exp === 0 &&
    prevState.sessionDelta.gold === 0 &&
    prevState.sessionDelta.chests === 0 &&
    prevState.sessionDelta.levelUps === 0 &&
    prevState.sessionDelta.retreats === 0
  ) {
    return prevState;
  }
  const state = cloneRpgState(prevState);
  state.sessionDelta = emptySessionDelta();
  return state;
}

export function countRpgBadgeAlerts(state: RpgState): {
  chestCount: number;
  bossReady: boolean;
  total: number;
} {
  const chestCount =
    Math.max(0, state.chests.wood) +
    Math.max(0, state.chests.mithril) +
    Math.max(0, state.chests.gold);
  return {
    chestCount,
    bossReady: state.bossReady,
    total: chestCount + (state.bossReady ? 1 : 0),
  };
}

// ---- Sanitization, Persistence & Idempotent Cross-Device Sync ----

function sanitizeEquipItem(raw: unknown): EquipItem | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || !r.id || r.id.length > 32 || DANGEROUS_KEYS.has(r.id)) return null;
  if (typeof r.slot !== "string" || !VALID_SLOTS.has(r.slot)) return null;
  if (typeof r.rarity !== "string" || !VALID_RARITIES.has(r.rarity)) return null;
  const name = typeof r.name === "string" && r.name.trim() ? r.name.trim().slice(0, 24) : "冒險裝備";
  const affixes: EquipAffix[] = [];
  if (Array.isArray(r.affixes)) {
    for (const a of r.affixes) {
      if (!a || typeof a !== "object" || Array.isArray(a)) continue;
      const ar = a as Record<string, unknown>;
      if (typeof ar.type !== "string" || !VALID_AFFIXES.has(ar.type)) continue;
      affixes.push({ type: ar.type as AffixType, value: clampInt(ar.value, 1, 500) });
      if (affixes.length >= 3) break;
    }
  }
  return {
    id: r.id,
    slot: r.slot as EquipSlot,
    name,
    rarity: r.rarity as Rarity,
    level: clampInt(r.level, 1, MAX_RPG_LEVEL),
    basePower: clampInt(r.basePower, 1, 100_000_000),
    enhanceLv: clampInt(r.enhanceLv, 0, MAX_ENHANCE_LV),
    affixes,
  };
}

export function sanitizeRpgState(raw: unknown): RpgState {
  const base = createInitialRpgState();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  const r = raw as Record<string, unknown>;

  const chapter = clampInt(r.chapter, 1, 999);
  const stage = clampInt(r.stage, 1, 5);
  const level = clampInt(r.level, 1, MAX_RPG_LEVEL);
  const bossReady = !!r.bossReady || stage === 5;
  const highestChapter = Math.max(chapter, clampInt(r.highestChapter, 1, 999));
  const highestStage =
    highestChapter === chapter ? Math.max(stage, clampInt(r.highestStage, 1, 5)) : clampInt(r.highestStage, 1, 5);

  const chestsRaw =
    r.chests && typeof r.chests === "object" && !Array.isArray(r.chests)
      ? (r.chests as Record<string, unknown>)
      : {};
  const chests: Record<ChestTier, number> = {
    wood: clampInt(chestsRaw.wood, 0, 9999),
    mithril: clampInt(chestsRaw.mithril, 0, 9999),
    gold: clampInt(chestsRaw.gold, 0, 9999),
  };

  const eqRaw =
    r.equipped && typeof r.equipped === "object" && !Array.isArray(r.equipped)
      ? (r.equipped as Record<string, unknown>)
      : {};
  const equipped: Record<EquipSlot, EquipItem | null> = {
    weapon: sanitizeEquipItem(eqRaw.weapon),
    armor: sanitizeEquipItem(eqRaw.armor),
    accessory: sanitizeEquipItem(eqRaw.accessory),
    grimoire: sanitizeEquipItem(eqRaw.grimoire),
  };

  const inventory: EquipItem[] = [];
  if (Array.isArray(r.inventory)) {
    for (const item of r.inventory) {
      const clean = sanitizeEquipItem(item);
      if (clean) inventory.push(clean);
      if (inventory.length >= MAX_INVENTORY) break;
    }
  }

  const skillLevels: Partial<Record<SkillId, number>> = {};
  if (r.skillLevels && typeof r.skillLevels === "object" && !Array.isArray(r.skillLevels)) {
    for (const [k, v] of Object.entries(r.skillLevels as Record<string, unknown>)) {
      if (DANGEROUS_KEYS.has(k) || !VALID_SKILLS.has(k)) continue;
      const lv = clampInt(v, 0, MAX_SKILL_LV);
      if (lv > 0) skillLevels[k as SkillId] = lv;
    }
  }
  if (!skillLevels.flame_slash) skillLevels.flame_slash = 1;
  for (const sk of SKILLS) {
    if (level >= sk.unlockLv && !skillLevels[sk.id]) skillLevels[sk.id] = 1;
  }

  const slots = maxSkillSlots(level);
  const equippedSkills: SkillId[] = [];
  if (Array.isArray(r.equippedSkills)) {
    for (const s of r.equippedSkills) {
      if (typeof s !== "string" || !VALID_SKILLS.has(s)) continue;
      const sid = s as SkillId;
      if (!skillLevels[sid] || equippedSkills.includes(sid)) continue;
      equippedSkills.push(sid);
      if (equippedSkills.length >= slots) break;
    }
  }
  if (equippedSkills.length === 0) equippedSkills.push("flame_slash");

  const enemyRaw =
    r.enemy && typeof r.enemy === "object" && !Array.isArray(r.enemy)
      ? (r.enemy as Record<string, unknown>)
      : null;
  const fallbackEnemy = buildEnemyFor(chapter, stage, bossReady, 0.1);
  const enemyMaxHp = enemyRaw ? clampInt(enemyRaw.maxHp, 10, MAX_SAFE_STAT) : fallbackEnemy.maxHp;
  const enemy: CurrentEnemy = enemyRaw
    ? {
        name:
          typeof enemyRaw.name === "string" && enemyRaw.name.trim()
            ? enemyRaw.name.trim().slice(0, 24)
            : fallbackEnemy.name,
        sprite:
          typeof enemyRaw.sprite === "string" && VALID_SPRITES.has(enemyRaw.sprite)
            ? (enemyRaw.sprite as MobSpriteId)
            : fallbackEnemy.sprite,
        maxHp: enemyMaxHp,
        hp: clampInt(enemyRaw.hp, 1, enemyMaxHp),
        atk: clampInt(enemyRaw.atk, 1, MAX_SAFE_STAT),
        def: clampInt(enemyRaw.def, 0, MAX_SAFE_STAT),
        isElite: !!enemyRaw.isElite,
      }
    : fallbackEnemy;

  const logs: RpgLogEntry[] = [];
  if (Array.isArray(r.logs)) {
    for (const entry of r.logs) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const lr = entry as Record<string, unknown>;
      if (typeof lr.text !== "string" || !lr.text.trim()) continue;
      const kind =
        lr.kind === "kill" || lr.kind === "level" || lr.kind === "loot" || lr.kind === "boss" || lr.kind === "skill"
          ? lr.kind
          : "info";
      logs.push({ id: clampInt(lr.id, 1, MAX_SAFE_STAT), text: lr.text.slice(0, 80), kind });
      if (logs.length >= MAX_RPG_LOGS) break;
    }
  }

  const dRaw =
    r.sessionDelta && typeof r.sessionDelta === "object" && !Array.isArray(r.sessionDelta)
      ? (r.sessionDelta as Record<string, unknown>)
      : {};
  const sessionDelta: RpgSessionDelta = {
    hits: clampInt(dRaw.hits),
    kills: clampInt(dRaw.kills),
    exp: clampInt(dRaw.exp),
    gold: clampInt(dRaw.gold),
    chests: clampInt(dRaw.chests),
    levelUps: clampInt(dRaw.levelUps, 0, MAX_RPG_LEVEL),
    retreats: clampInt(dRaw.retreats),
  };

  const dailyDate =
    typeof r.dailyChestClaimedDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.dailyChestClaimedDate)
      ? r.dailyChestClaimedDate
      : "";

  const training: Record<TrainingStat, number> = { hp: 0, atk: 0, def: 0, critDmg: 0 };
  if (r.training && typeof r.training === "object" && !Array.isArray(r.training)) {
    for (const [k, v] of Object.entries(r.training as Record<string, unknown>)) {
      if (DANGEROUS_KEYS.has(k) || !VALID_TRAINING_STATS.has(k)) continue;
      training[k as TrainingStat] = clampInt(v, 0, MAX_TRAINING_LV);
    }
  }
  const forgeLevel = clampInt(r.forgeLevel, 1, MAX_FORGE_LV);
  const weakCharge = clampInt(r.weakCharge, 0, WEAK_CHARGE_TARGET - 1);
  const maxHeroHp = computeHeroStats({ level, equipped, training }).hp;
  const heroHp =
    typeof r.heroHp === "number" && Number.isFinite(r.heroHp)
      ? clampInt(r.heroHp, 1, maxHeroHp)
      : maxHeroHp;

  return {
    version: RPG_VERSION,
    level,
    exp: clampInt(r.exp),
    gold: clampInt(r.gold),
    dust: clampInt(r.dust),
    chapter,
    stage,
    stageKills: clampInt(r.stageKills, 0, 100),
    bossReady,
    bossClearedCount: clampInt(r.bossClearedCount),
    highestChapter,
    highestStage,
    totalHits: clampInt(r.totalHits),
    totalKills: clampInt(r.totalKills),
    heroHp,
    weakCharge,
    forgeLevel,
    training,
    enemy,
    chests,
    equipped,
    inventory,
    skillLevels,
    equippedSkills,
    dailyChestClaimedDate: dailyDate,
    logs: logs.length > 0 ? logs : base.logs,
    nextItemSeq: clampInt(r.nextItemSeq, 2, MAX_SAFE_STAT),
    nextLogSeq: clampInt(r.nextLogSeq, 2, MAX_SAFE_STAT),
    rngState: (clampInt(r.rngState, 1, 0xffffffff) >>> 0) || 20261223,
    sessionDelta,
  };
}

function progressTuple(s: RpgState): number[] {
  return [s.highestChapter, s.highestStage, s.bossClearedCount, s.totalHits, s.level, s.exp];
}

function isBetterProgress(a: RpgState, b: RpgState): boolean {
  const ta = progressTuple(a);
  const tb = progressTuple(b);
  for (let i = 0; i < ta.length; i++) {
    if (ta[i] !== tb[i]) return ta[i] > tb[i];
  }
  return false;
}

/** Idempotent cross-device sync: keeps the further-progressed save to prevent resource duplication. */
export function mergeRpgStates(a: RpgState, b: RpgState): RpgState {
  const cleanA = sanitizeRpgState(a);
  const cleanB = sanitizeRpgState(b);
  const winner = isBetterProgress(cleanB, cleanA) ? cloneRpgState(cleanB) : cloneRpgState(cleanA);
  if (cleanA.dailyChestClaimedDate > winner.dailyChestClaimedDate) {
    winner.dailyChestClaimedDate = cleanA.dailyChestClaimedDate;
  }
  if (cleanB.dailyChestClaimedDate > winner.dailyChestClaimedDate) {
    winner.dailyChestClaimedDate = cleanB.dailyChestClaimedDate;
  }
  return winner;
}

export function loadRpgState(getItem: (k: string) => string | null): RpgState {
  try {
    const raw = getItem(RPG_STORAGE_KEY);
    if (!raw) return createInitialRpgState();
    return sanitizeRpgState(JSON.parse(raw) as unknown);
  } catch {
    return createInitialRpgState();
  }
}

export function saveRpgState(setItem: (k: string, v: string) => void, state: RpgState): void {
  try {
    setItem(RPG_STORAGE_KEY, JSON.stringify(sanitizeRpgState(state)));
  } catch {
    /* ignore quota / private mode */
  }
}

export function loadRpgCapsuleVisible(getItem: (k: string) => string | null): boolean {
  try {
    const raw = getItem(RPG_CAPSULE_KEY);
    if (raw === "0") return false;
    return true;
  } catch {
    return true;
  }
}

export function saveRpgCapsuleVisible(setItem: (k: string, v: string) => void, visible: boolean): void {
  try {
    setItem(RPG_CAPSULE_KEY, visible ? "1" : "0");
  } catch {
    /* ignore quota / private mode */
  }
}
