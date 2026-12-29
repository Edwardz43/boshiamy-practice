// Pure helpers for 字根分類篩選與反向選擇題抽樣 (no React).
import { shuffle } from "./drawLogic";

export const ROOT_FILTER_CATS = ["all", "硬背", "搖擺", "簡速", "易混", "形", "音", "義", "數字"] as const;
export type RootFilterCat = (typeof ROOT_FILTER_CATS)[number];

export type ConfusableGroup = {
  id: string;
  label: string;
  note: string;
  items: { key: string; glyph: string }[];
};

/** Curated pairs/groups of visually or phonetically confusable roots mapped to distinct keys. */
export const CONFUSABLE_ROOT_GROUPS: readonly ConfusableGroup[] = [
  {
    id: "person",
    label: "人／亻系",
    note: "「人、入、八」屬 B；「亻」取 People 為 P",
    items: [
      { key: "b", glyph: "人" },
      { key: "b", glyph: "入" },
      { key: "b", glyph: "八" },
      { key: "p", glyph: "亻" },
    ],
  },
  {
    id: "cross-bar",
    label: "橫豎十字",
    note: "土/士=Y · 干/千=G · 王=K · 工=I · 丰=F",
    items: [
      { key: "y", glyph: "土" },
      { key: "y", glyph: "士" },
      { key: "g", glyph: "干" },
      { key: "g", glyph: "千" },
      { key: "k", glyph: "王" },
      { key: "i", glyph: "工" },
      { key: "f", glyph: "丰" },
    ],
  },
  {
    id: "boxes",
    label: "方框字根",
    note: "日=D · 目=M · 田/里=Q · 口/囗=O · 四=F",
    items: [
      { key: "d", glyph: "日" },
      { key: "m", glyph: "目" },
      { key: "q", glyph: "田" },
      { key: "o", glyph: "口" },
      { key: "o", glyph: "囗" },
      { key: "f", glyph: "四" },
    ],
  },
  {
    id: "wood-hand",
    label: "木禾手才",
    note: "木=T · 禾=H · 米=M · 才=U · 寸=A · 扌=J · 手=H",
    items: [
      { key: "t", glyph: "木" },
      { key: "h", glyph: "禾" },
      { key: "m", glyph: "米" },
      { key: "u", glyph: "才" },
      { key: "a", glyph: "寸" },
      { key: "j", glyph: "扌" },
      { key: "h", glyph: "手" },
    ],
  },
  {
    id: "cliffs",
    label: "折角偏旁",
    note: "厂=L · 戶=F · 尸=C · 匚=F",
    items: [
      { key: "l", glyph: "厂" },
      { key: "f", glyph: "戶" },
      { key: "c", glyph: "尸" },
      { key: "f", glyph: "匚" },
    ],
  },
  {
    id: "knives",
    label: "刀力几九",
    note: "刀/力=D · 九=K · 乃/几=R",
    items: [
      { key: "d", glyph: "刀" },
      { key: "d", glyph: "力" },
      { key: "k", glyph: "九" },
      { key: "r", glyph: "乃" },
      { key: "r", glyph: "几" },
    ],
  },
  {
    id: "hooks",
    label: "彎鉤字根",
    note: "乙=Z · 乚=L · 了/幺=W",
    items: [
      { key: "z", glyph: "乙" },
      { key: "l", glyph: "乚" },
      { key: "w", glyph: "了" },
      { key: "w", glyph: "幺" },
    ],
  },
  {
    id: "slant",
    label: "夕歹欠",
    note: "夕=C · 歹=D · 欠=I",
    items: [
      { key: "c", glyph: "夕" },
      { key: "d", glyph: "歹" },
      { key: "i", glyph: "欠" },
    ],
  },
  {
    id: "sound-traps",
    label: "易錯音碼",
    note: "尹=E vs 寅=N · 酉=E vs 又=U · 與=E vs 雨=U",
    items: [
      { key: "e", glyph: "尹" },
      { key: "n", glyph: "寅" },
      { key: "e", glyph: "酉" },
      { key: "u", glyph: "又" },
      { key: "e", glyph: "與" },
      { key: "u", glyph: "雨" },
    ],
  },
  {
    id: "enclosures",
    label: "罩框凹角",
    note: "勹/冂/冖=N · 凵/厶=U",
    items: [
      { key: "n", glyph: "勹" },
      { key: "n", glyph: "冂" },
      { key: "n", glyph: "冖" },
      { key: "u", glyph: "凵" },
      { key: "u", glyph: "厶" },
    ],
  },
  {
    id: "ears",
    label: "卩阝卜巴",
    note: "卩/卜=P · 阝=B · 巴=C · 衤=V",
    items: [
      { key: "p", glyph: "卩" },
      { key: "p", glyph: "卜" },
      { key: "b", glyph: "阝" },
      { key: "c", glyph: "巴" },
      { key: "v", glyph: "衤" },
    ],
  },
];

const CONFUSABLE_KEY_SET = new Set<string>();
const CONFUSABLE_TIP_MAP = new Map<string, string>();
const CONFUSABLE_PEERS_MAP = new Map<string, Set<string>>();

for (const grp of CONFUSABLE_ROOT_GROUPS) {
  for (const it of grp.items) {
    const id = `${it.key.toLowerCase()}:${it.glyph}`;
    CONFUSABLE_KEY_SET.add(id);
    if (!CONFUSABLE_TIP_MAP.has(id)) {
      CONFUSABLE_TIP_MAP.set(id, grp.note);
    }
    let peers = CONFUSABLE_PEERS_MAP.get(id);
    if (!peers) {
      peers = new Set<string>();
      CONFUSABLE_PEERS_MAP.set(id, peers);
    }
    for (const other of grp.items) {
      if (other.key.toLowerCase() !== it.key.toLowerCase()) {
        peers.add(`${other.key.toLowerCase()}:${other.glyph}`);
      }
    }
  }
}

export function rootFilterCatLabel(cat: RootFilterCat): string {
  if (cat === "all") return "全部";
  if (cat === "簡速") return "簡速字根";
  if (cat === "易混") return "易混淆";
  return cat;
}

type RootLike = ({ key: string } | { k: string }) & { glyph: string };

function keyOfRoot(r: RootLike): string {
  return "key" in r ? r.key : r.k;
}

export function isConfusableRoot(r: RootLike): boolean {
  return CONFUSABLE_KEY_SET.has(`${keyOfRoot(r).toLowerCase()}:${r.glyph}`);
}

export function confusableTipForRoot(key: string, glyph: string): string | null {
  return CONFUSABLE_TIP_MAP.get(`${key.toLowerCase()}:${glyph}`) ?? null;
}

export function filterRootsByCategory<T extends { cat: string } & Partial<{ key: string; k: string; glyph: string }>>(
  roots: readonly T[],
  cat: string,
): T[] {
  if (cat === "all") return roots.slice();
  if (cat === "易混") {
    return roots.filter((r) => {
      const k = r.key ?? r.k ?? "";
      return r.glyph ? CONFUSABLE_KEY_SET.has(`${k.toLowerCase()}:${r.glyph}`) : false;
    });
  }
  return roots.filter((r) => r.cat === cat);
}

/**
 * Sample reverse-choice options from `allRoots` so even small categories yield
 * `count` choices with distinct keys and always include `target`.
 */
export function pickReverseChoices<T extends RootLike>(
  target: T,
  allRoots: readonly T[],
  count = 4,
  rand: () => number = Math.random,
  opts?: { preferConfusable?: boolean },
): T[] {
  const targetKey = keyOfRoot(target);
  const targetId = `${targetKey.toLowerCase()}:${target.glyph}`;
  const neededOthers = Math.max(0, count - 1);
  const usedKeys = new Set<string>([targetKey]);
  const others: T[] = [];

  if (opts?.preferConfusable) {
    const peerIds = CONFUSABLE_PEERS_MAP.get(targetId);
    if (peerIds && peerIds.size > 0) {
      const peerPool = shuffle(
        allRoots.filter((r) => peerIds.has(`${keyOfRoot(r).toLowerCase()}:${r.glyph}`) && keyOfRoot(r) !== targetKey),
        rand,
      );
      for (const cand of peerPool) {
        if (others.length >= neededOthers) break;
        const ck = keyOfRoot(cand);
        if (usedKeys.has(ck)) continue;
        usedKeys.add(ck);
        others.push(cand);
      }
    }
  }

  if (others.length < neededOthers) {
    const pool = shuffle(
      allRoots.filter((r) => keyOfRoot(r) !== targetKey),
      rand,
    );
    for (const cand of pool) {
      if (others.length >= neededOthers) break;
      const ck = keyOfRoot(cand);
      if (usedKeys.has(ck)) continue;
      usedKeys.add(ck);
      others.push(cand);
    }
  }
  return shuffle([target, ...others], rand);
}
