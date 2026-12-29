// Pure helpers for 簡碼練習 (short-code drill), unit-testable without React.

export type ShortCharItem = {
  c: string;
  r: number;
  f: number;
  k: string[];
  a?: string[];
};

export type ShortTier = "one" | "two100" | "two300" | "all";
export type ShortGradeKind = "short" | "full" | "select" | "wrong";

export type ShortGradeResult = {
  ok: boolean;
  kind: ShortGradeKind;
  shortCodes: string[];
  fullCodes: string[];
};

export const SHORT_TIERS: { v: ShortTier; label: string; key: string; code: string }[] = [
  { v: "one", label: "一碼", key: "Q", code: "KeyQ" },
  { v: "two100", label: "二碼前100", key: "W", code: "KeyW" },
  { v: "two300", label: "二碼前300", key: "E", code: "KeyE" },
  { v: "all", label: "全部簡碼", key: "T", code: "KeyT" },
];

/** Returns true if the character has a 1-2 key short code in addition to a longer code. */
export function isShortCodeChar(item: ShortCharItem): boolean {
  const shorts = item.k.filter((x) => x.length <= 2);
  const longs = item.k.filter((x) => x.length >= 3);
  if (shorts.length === 0) return false;
  if (longs.length > 0) return true;
  return shorts[0].length === 1 && item.k.length > 1;
}

/** Returns the shortest <=2-key direct-commit code(s) for the character. */
export function shortCodesOf(item: ShortCharItem): string[] {
  const shorts = item.k.filter((x) => x.length <= 2);
  if (shorts.length === 0) return [];
  const minLen = Math.min(...shorts.map((x) => x.length));
  return shorts.filter((x) => x.length === minLen);
}

/** Returns all >=3-key direct-commit full codes for the character. */
export function fullCodesOf(item: ShortCharItem): string[] {
  return item.k.filter((x) => x.length >= 3);
}

/** Filters short-code characters by difficulty/length tier. */
export function filterShortPool<T extends ShortCharItem>(chars: T[], tier: ShortTier): T[] {
  const allShort = chars.filter(isShortCodeChar);
  if (tier === "one") {
    return allShort.filter((x) => shortCodesOf(x).some((c) => c.length === 1));
  }
  if (tier === "two100") {
    return allShort.filter((x) => x.r <= 100 && shortCodesOf(x).every((c) => c.length === 2));
  }
  if (tier === "two300") {
    return allShort.filter((x) => x.r <= 300 && shortCodesOf(x).every((c) => c.length === 2));
  }
  return allShort;
}

/** Grades a user's input strictly against short codes while distinguishing full/select codes for coaching. */
export function gradeShortAnswer(item: ShortCharItem, raw: string): ShortGradeResult {
  const code = raw.trim().toLowerCase();
  const shortCodes = shortCodesOf(item);
  const fullCodes = fullCodesOf(item);
  if (shortCodes.includes(code)) {
    return { ok: true, kind: "short", shortCodes, fullCodes };
  }
  if (fullCodes.includes(code)) {
    return { ok: false, kind: "full", shortCodes, fullCodes };
  }
  if ((item.a ?? []).includes(code)) {
    return { ok: false, kind: "select", shortCodes, fullCodes };
  }
  return { ok: false, kind: "wrong", shortCodes, fullCodes };
}

/** Returns a non-spoiler hint for 1-key short codes and a first-letter + root hint for 2-key short codes. */
export function shortHintText(item: ShortCharItem, reps: Record<string, string>): string {
  const shorts = shortCodesOf(item);
  const primary = shorts[0] ?? item.k[0] ?? "";
  const first = primary[0]?.toLowerCase() ?? "";
  const rep = first ? reps[first] : undefined;
  if (primary.length === 1) {
    return rep ? "一碼簡碼（1 鍵），該鍵代表字根：" + rep : "一碼簡碼（1 鍵）";
  }
  if (first) {
    return rep
      ? "二碼簡碼，第一碼是 " + first.toUpperCase() + "（" + rep + "）"
      : "二碼簡碼，第一碼是 " + first.toUpperCase();
  }
  return "請輸入簡碼";
}

/** Formats the display title for a short-code tier and its current question count. */
export function shortTierTitle(tier: ShortTier, count: number): string {
  if (tier === "one") return "一碼簡碼（" + count + " 字）";
  if (tier === "two100") return "二碼簡碼・前 100 常用字（" + count + " 字）";
  if (tier === "two300") return "二碼簡碼・前 300 常用字（" + count + " 字）";
  return "全部簡碼・前 1000 常用字（" + count + " 字）";
}

export type ShortMemoryGroup = "all" | "rootKnown" | "prefix" | "firstLast" | "memorize";

export const SHORT_MEMORY_GROUPS: readonly { v: ShortMemoryGroup; label: string; desc: string }[] = [
  { v: "all", label: "全部", desc: "目前級距全部二碼簡碼" },
  { v: "firstLast", label: "首尾規律", desc: "取全碼首碼＋尾碼（例如 XIY → XY）" },
  { v: "prefix", label: "兩根免補", desc: "取全碼前兩碼免補根（例如 TOO → TO）" },
  { v: "memorize", label: "需背簡碼", desc: "特殊配碼或簡體聯想（例如 DEZ → JN）" },
  { v: "rootKnown", label: "字根既會", desc: "原碼本身就是二碼（無須另外背簡碼）" },
];

/** True when every direct-commit code of the character is already 2 keys (no longer full code). */
export function isRootKnownTwoCodeChar(item: ShortCharItem): boolean {
  return item.k.length > 0 && item.k.every((c) => c.length === 2);
}

/** Classifies a short-code or pure 2-code character by memory rule. */
export function classifyShortMemoryGroup(
  item: ShortCharItem,
): "one" | "rootKnown" | "prefix" | "firstLast" | "memorize" {
  const shorts = shortCodesOf(item);
  if (shorts.some((c) => c.length === 1)) return "one";
  if (isRootKnownTwoCodeChar(item)) return "rootKnown";
  const two = shorts.find((c) => c.length === 2);
  const fulls = fullCodesOf(item);
  if (!two || fulls.length === 0) return "memorize";
  if (fulls.some((f) => f.startsWith(two))) return "prefix";
  if (fulls.some((f) => f[0] === two[0] && f[f.length - 1] === two[1])) return "firstLast";
  return "memorize";
}

export function shortMemoryGroupLabel(group: ShortMemoryGroup): string {
  return SHORT_MEMORY_GROUPS.find((g) => g.v === group)?.label ?? "全部";
}

/** Returns a concise memory rule note for a character, e.g. "首尾規律 · XIY → XY". */
export function shortMemoryRuleHint(item: ShortCharItem): string | null {
  const kind = classifyShortMemoryGroup(item);
  if (kind === "one") return "一碼簡碼 · 單鍵空白出字";
  if (kind === "rootKnown") return "字根既會 · 原碼即二碼";
  const two = shortCodesOf(item).find((c) => c.length === 2);
  const fulls = fullCodesOf(item);
  if (!two || fulls.length === 0) return null;
  if (kind === "prefix") {
    const match = fulls.find((f) => f.startsWith(two)) ?? fulls[0];
    return `兩根免補根 · ${match.toUpperCase()} → ${two.toUpperCase()}`;
  }
  if (kind === "firstLast") {
    const match = fulls.find((f) => f[0] === two[0] && f[f.length - 1] === two[1]) ?? fulls[0];
    return `首尾規律 · ${match.toUpperCase()} → ${two.toUpperCase()}`;
  }
  return `需背簡碼 · ${fulls[0].toUpperCase()} → ${two.toUpperCase()}`;
}

/** Filter characters by short-code tier and optional 2-code memory group. */
export function filterShortByTierAndGroup<T extends ShortCharItem>(
  chars: readonly T[],
  tier: ShortTier,
  group: ShortMemoryGroup,
): T[] {
  if (tier === "one" || group === "all") {
    return filterShortPool(chars as T[], tier);
  }
  if (group === "rootKnown") {
    const rankCap = tier === "two100" ? 100 : tier === "two300" ? 300 : Infinity;
    return chars.filter((x) => x.r <= rankCap && isRootKnownTwoCodeChar(x));
  }
  return filterShortPool(chars as T[], tier).filter((x) => classifyShortMemoryGroup(x) === group);
}
