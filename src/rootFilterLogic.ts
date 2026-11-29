// Pure helpers for 字根分類篩選與反向選擇題抽樣 (no React).
import { shuffle } from "./drawLogic";

export const ROOT_FILTER_CATS = ["all", "硬背", "搖擺", "形", "音", "義", "數字"] as const;
export type RootFilterCat = (typeof ROOT_FILTER_CATS)[number];

export function rootFilterCatLabel(cat: RootFilterCat): string {
  return cat === "all" ? "全部" : cat;
}

export function filterRootsByCategory<T extends { cat: string }>(roots: readonly T[], cat: string): T[] {
  if (cat === "all") return roots.slice();
  return roots.filter((r) => r.cat === cat);
}

type RootLike = ({ key: string } | { k: string }) & { glyph: string };

function keyOfRoot(r: RootLike): string {
  return "key" in r ? r.key : r.k;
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
): T[] {
  const targetKey = keyOfRoot(target);
  const neededOthers = Math.max(0, count - 1);
  const pool = shuffle(
    allRoots.filter((r) => keyOfRoot(r) !== targetKey),
    rand,
  );
  const usedKeys = new Set<string>([targetKey]);
  const others: T[] = [];
  for (const cand of pool) {
    if (others.length >= neededOthers) break;
    const ck = keyOfRoot(cand);
    if (usedKeys.has(ck)) continue;
    usedKeys.add(ck);
    others.push(cand);
  }
  return shuffle([target, ...others], rand);
}
