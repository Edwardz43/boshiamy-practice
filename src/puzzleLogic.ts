// Pure logic for F10 「看碼猜字 / 嘸蝦米謎語」 (no React).

import { lookup, type Table } from "./articleText";
import { shuffle } from "./drawLogic";
import { buildPhrasePool, type ResolvedPhrase } from "./phraseLogic";

export type PuzzleModeKind = "char" | "idiom";
export type PuzzleTier = 300 | 600 | 1000;
export const PUZZLE_TIERS = [300, 600, 1000] as const;
export const FUN_GAME_KEY = "boshiamy-fun-game-v1";

export type PuzzleCharSource = {
  c: string;
  r: number;
  k: string[];
  a?: string[];
};

export type PuzzleOption = {
  c: string;
  code: string;
};

export type PuzzleQuestion = {
  id: string;
  kind: PuzzleModeKind;
  answer: string;
  shownCode: string;
  altCode?: string;
  allCodes: string[];
  options: PuzzleOption[];
  idiom?: { text: string; blankIndex: number };
  rank?: number;
};

export type CodeClueStep = {
  step: number;
  key: string;
  letter: string;
  roots: string;
};

/**
 * Pick the best clue code for reverse-code guessing:
 * prefer 3-4 letter full decomposition codes, then 2-letter codes, else first code.
 * Also returns a distinct shortest alternative code (e.g. a short code) when available.
 */
export function pickClueCode(codes: readonly string[]): { shownCode: string; altCode?: string } {
  const clean = Array.from(
    new Set(codes.map((x) => x.trim().toLowerCase()).filter((x) => x.length > 0)),
  );
  if (clean.length === 0) return { shownCode: "" };

  const full34 = clean.filter((x) => x.length >= 3 && x.length <= 4);
  const len2 = clean.filter((x) => x.length === 2);
  const longer = clean.filter((x) => x.length > 4);
  const shownCode = full34[0] ?? len2[0] ?? longer[0] ?? clean[0];

  const others = clean.filter((x) => x !== shownCode).sort((a, b) => a.length - b.length);
  const altCode = others[0];
  return altCode ? { shownCode, altCode } : { shownCode };
}

/** Whether a char accepts the given code as a direct-commit or select code. */
export function charAcceptsCode(
  item: { k: readonly string[]; a?: readonly string[] },
  code: string,
): boolean {
  const norm = code.trim().toLowerCase();
  if (!norm) return false;
  if (item.k.some((x) => x.toLowerCase() === norm)) return true;
  if (item.a && item.a.some((x) => x.toLowerCase() === norm)) return true;
  return false;
}

/** Filter chars up to rank tier keeping only chars that have at least one >=2-key code. */
export function buildCharPuzzlePool(
  chars: readonly PuzzleCharSource[],
  tier: PuzzleTier,
): PuzzleCharSource[] {
  return chars.filter((item) => item.r <= tier && item.k.some((code) => code.trim().length >= 2));
}

/** Build idiom pool from phraseLogic keeping idioms with at least one >=2-key character. */
export function buildIdiomPuzzlePool(table: Table): ResolvedPhrase[] {
  return buildPhrasePool("idiom", table).filter((phrase) =>
    phrase.chars.some((ch) => ch.k.some((code) => code.trim().length >= 2)),
  );
}

function tableAcceptsCode(table: Table | undefined, ch: string, code: string): boolean {
  if (!table) return false;
  const entry = lookup(table, ch);
  if (!entry) return false;
  return charAcceptsCode(entry, code);
}

/**
 * Pick 3 unambiguous distractors:
 * - Never equal to `answer`
 * - Never in `excludeChars` (e.g. other chars in the same idiom)
 * - Never accept `shownCode` (checked against `allChars` and optional `table`)
 * - Prefer up to 2 distractors sharing the first or last letter with `shownCode`
 */
export function pickDistractors(params: {
  answer: string;
  shownCode: string;
  allChars: readonly PuzzleCharSource[];
  table?: Table;
  excludeChars?: ReadonlySet<string>;
  rand?: () => number;
}): PuzzleOption[] {
  const { answer, shownCode, allChars, table, excludeChars, rand = Math.random } = params;
  const norm = shownCode.trim().toLowerCase();
  const firstKey = norm[0] ?? "";
  const lastKey = norm[norm.length - 1] ?? "";

  const seen = new Set<string>([answer]);
  if (excludeChars) {
    for (const ch of excludeChars) seen.add(ch);
  }

  const near: PuzzleOption[] = [];
  const rest: PuzzleOption[] = [];

  for (const item of allChars) {
    if (seen.has(item.c)) continue;
    if (charAcceptsCode(item, norm)) continue;
    if (tableAcceptsCode(table, item.c, norm)) continue;
    const picked = pickClueCode(item.k);
    if (!picked.shownCode) continue;
    seen.add(item.c);
    const opt: PuzzleOption = { c: item.c, code: picked.shownCode };
    const code = picked.shownCode;
    const sharesEdge =
      (firstKey.length > 0 && code[0] === firstKey) ||
      (lastKey.length > 0 && code[code.length - 1] === lastKey);
    if (sharesEdge) near.push(opt);
    else rest.push(opt);
  }

  const shuffledNear = shuffle(near, rand);
  const shuffledRest = shuffle(rest, rand);
  const chosen: PuzzleOption[] = [];

  for (const opt of shuffledNear) {
    if (chosen.length >= 2) break;
    chosen.push(opt);
  }
  for (const opt of shuffledRest) {
    if (chosen.length >= 3) break;
    chosen.push(opt);
  }
  if (chosen.length < 3) {
    for (const opt of shuffledNear) {
      if (chosen.length >= 3) break;
      if (!chosen.some((x) => x.c === opt.c)) chosen.push(opt);
    }
  }
  return chosen.slice(0, 3);
}

/** Create a single-char reverse-code puzzle question with 4 shuffled options. */
export function createCharPuzzleQuestion(
  target: PuzzleCharSource,
  allChars: readonly PuzzleCharSource[],
  rand: () => number = Math.random,
  table?: Table,
): PuzzleQuestion {
  const { shownCode, altCode } = pickClueCode(target.k);
  const allCodes = Array.from(new Set([...target.k, ...(target.a ?? [])]));
  const distractors = pickDistractors({
    answer: target.c,
    shownCode,
    allChars,
    table,
    rand,
  });
  const options = shuffle([{ c: target.c, code: shownCode }, ...distractors], rand);
  return {
    id: `char:${target.c}:${shownCode}`,
    kind: "char",
    answer: target.c,
    shownCode,
    altCode,
    allCodes,
    options,
    rank: target.r,
  };
}

/** Create an idiom fill-in-the-blank puzzle question with 4 shuffled options. */
export function createIdiomPuzzleQuestion(
  phrase: ResolvedPhrase,
  allChars: readonly PuzzleCharSource[],
  table: Table,
  preferChars?: ReadonlySet<string>,
  rand: () => number = Math.random,
): PuzzleQuestion | null {
  const eligible: number[] = [];
  for (let i = 0; i < phrase.chars.length; i++) {
    if (phrase.chars[i].k.some((code) => code.trim().length >= 2)) {
      eligible.push(i);
    }
  }
  if (eligible.length === 0) return null;

  const preferred =
    preferChars && preferChars.size > 0
      ? eligible.filter((idx) => preferChars.has(phrase.chars[idx].c))
      : [];
  const pickPool = preferred.length > 0 ? preferred : eligible;
  const blankIndex = pickPool[Math.floor(rand() * pickPool.length)];
  const target = phrase.chars[blankIndex];
  const { shownCode, altCode } = pickClueCode(target.k);
  if (!shownCode) return null;

  const allCodes = Array.from(new Set([...target.k, ...(target.a ?? [])]));
  const excludeChars = new Set(phrase.chars.map((ch) => ch.c));
  const distractors = pickDistractors({
    answer: target.c,
    shownCode,
    allChars,
    table,
    excludeChars,
    rand,
  });
  if (distractors.length < 3) return null;

  const rankMatch = allChars.find((item) => item.c === target.c)?.r;
  const options = shuffle([{ c: target.c, code: shownCode }, ...distractors], rand);
  return {
    id: `idiom:${phrase.text}:${blankIndex}:${shownCode}`,
    kind: "idiom",
    answer: target.c,
    shownCode,
    altCode,
    allCodes,
    options,
    idiom: { text: phrase.text, blankIndex },
    rank: rankMatch,
  };
}

/** Grade a chosen character against the puzzle question. */
export function gradePuzzleChoice(
  q: PuzzleQuestion,
  chosenChar: string,
): { ok: boolean; answer: string } {
  return { ok: chosenChar === q.answer, answer: q.answer };
}

/** Expand a code string into per-key root clue items. */
export function formatCodeClues(
  shownCode: string,
  reps: Record<string, string>,
): CodeClueStep[] {
  const letters = shownCode.trim().toLowerCase().split("");
  return letters.map((key, idx) => ({
    step: idx + 1,
    key,
    letter: key.toUpperCase(),
    roots: reps[key] ?? "",
  }));
}
