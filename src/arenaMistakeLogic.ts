// Pure mistake-review & revenge-drill logic for 蝦米無雙 3D.
// Zero React and zero Three.js dependencies so unit tests run directly in Node via esbuild.

import {
  ARENA_DDA_TIERS,
  type ArenaDdaTier,
  type ArenaPhase,
  type ArenaQuestion,
  type ArenaSkillTier,
  type ArenaTrack,
} from "./arenaLogic";
import { formatCodeRoots } from "./simplifiedLogic";

export const ARENA_MISTAKES_KEY = "boshiamy-arena-mistakes-v1";
export const ARENA_MISTAKES_MAX = 60;

const MAX_CODES = 10;
const MAX_CODE_LEN = 8;
const MAX_TEXT_LEN = 80;
const MAX_ID_LEN = 64;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const VALID_TRACKS = new Set<ArenaTrack>(["roots", "chars", "short", "phrases", "weak", "raid", "daily"]);
const VALID_REASONS = new Set<ArenaMistakeReason>(["wrong", "timeout", "skip"]);

export type ArenaMistakeReason = "wrong" | "timeout" | "skip";

export type ArenaMistakeItem = {
  id: string;
  track: ArenaTrack;
  prompt: string;
  sourceChar?: string;
  sourceRootKey?: string;
  codes: string[];
  selectCodes?: string[];
  shortCodes?: string[];
  displayCode: string;
  isShort?: boolean;
  isBossUlt?: boolean;
  phraseText?: string;
  subLabel?: string;
  hintText: string;
  missCount: number;
  lastReason: ArenaMistakeReason;
  lastTyped?: string;
  lastMissedAt: number;
  resolved: boolean;
  resolvedAt?: number;
};

export type ArenaRevengeSession = {
  source: "session" | "recent";
  queue: ArenaMistakeItem[];
  total: number;
  cleared: number;
  clearedIds: string[];
  returnPhase: ArenaPhase;
};

function isForbiddenToken(s: string): boolean {
  return FORBIDDEN_KEYS.has(s);
}

function clampStr(v: unknown, maxLen: number): string | undefined {
  if (typeof v !== "string") return undefined;
  const trimmed = v.slice(0, maxLen).trim();
  if (!trimmed || isForbiddenToken(trimmed)) return undefined;
  return trimmed;
}

function sanitizeCodeList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const code = item.trim().toLowerCase().slice(0, MAX_CODE_LEN);
    if (!code || !/^[a-z]+$/.test(code) || isForbiddenToken(code) || seen.has(code)) continue;
    seen.add(code);
    out.push(code);
    if (out.length >= MAX_CODES) break;
  }
  return out;
}

export function mistakeIdForQuestion(q: ArenaQuestion): string {
  if (q.sourceRootKey) {
    return `root:${q.sourceRootKey}`;
  }
  if (q.track === "short" && q.sourceChar) {
    return `short:${q.sourceChar}`;
  }
  if (q.sourceChar) {
    return `char:${q.sourceChar}`;
  }
  return `q:${q.track}:${q.prompt}`;
}

export function recordArenaMistake(
  list: readonly ArenaMistakeItem[],
  q: ArenaQuestion,
  opts: {
    reason: ArenaMistakeReason;
    typed?: string;
    now?: number;
    maxItems?: number;
  },
): ArenaMistakeItem[] {
  const id = mistakeIdForQuestion(q);
  const now = opts.now ?? Date.now();
  const maxItems = Math.max(1, opts.maxItems ?? ARENA_MISTAKES_MAX);
  const typedClean =
    opts.typed != null
      ? opts.typed.trim().toLowerCase().replace(/[^a-z]/g, "").slice(0, MAX_CODE_LEN)
      : undefined;

  const existing = list.find((it) => it.id === id);
  const codes = sanitizeCodeList(q.codes);
  const selectCodes = sanitizeCodeList(q.selectCodes);
  const shortCodes = sanitizeCodeList(q.shortCodes);

  const nextItem: ArenaMistakeItem = {
    id,
    track: q.track,
    prompt: q.prompt.slice(0, 16),
    sourceChar: q.sourceChar ? q.sourceChar.slice(0, 4) : existing?.sourceChar,
    sourceRootKey: q.sourceRootKey ? q.sourceRootKey.slice(0, 24) : existing?.sourceRootKey,
    codes: codes.length > 0 ? codes : (existing?.codes ?? []),
    selectCodes: selectCodes.length > 0 ? selectCodes : existing?.selectCodes,
    shortCodes: shortCodes.length > 0 ? shortCodes : existing?.shortCodes,
    displayCode: (q.displayCode || codes[0] || existing?.displayCode || "").toUpperCase().slice(0, MAX_CODE_LEN),
    isShort: Boolean(q.isShort || (q.track === "short" && shortCodes.length > 0) || existing?.isShort) || undefined,
    isBossUlt: Boolean(q.isBossUlt || existing?.isBossUlt),
    phraseText: q.phraseText ? q.phraseText.slice(0, 24) : existing?.phraseText,
    subLabel: q.subLabel ? q.subLabel.slice(0, 40) : existing?.subLabel,
    hintText: (q.hintText || existing?.hintText || "").slice(0, MAX_TEXT_LEN),
    missCount: (existing?.missCount ?? 0) + 1,
    lastReason: opts.reason,
    lastTyped: typedClean || (opts.reason === "wrong" ? existing?.lastTyped : undefined),
    lastMissedAt: now,
    resolved: false,
    resolvedAt: undefined,
  };

  if (opts.reason !== "wrong") {
    nextItem.lastTyped = undefined;
  }

  return [nextItem, ...list.filter((it) => it.id !== id)].slice(0, maxItems);
}

export function markArenaMistakeResolved(
  list: readonly ArenaMistakeItem[],
  id: string,
  now = Date.now(),
): ArenaMistakeItem[] {
  let changed = false;
  const next = list.map((it) => {
    if (it.id !== id) return it;
    if (it.resolved && it.resolvedAt === now) return it;
    changed = true;
    return { ...it, resolved: true, resolvedAt: now };
  });
  return changed ? next : [...list];
}

export function removeArenaMistake(
  list: readonly ArenaMistakeItem[],
  id: string,
): ArenaMistakeItem[] {
  return list.filter((it) => it.id !== id);
}

export function clearResolvedArenaMistakes(
  list: readonly ArenaMistakeItem[],
): ArenaMistakeItem[] {
  return list.filter((it) => !it.resolved);
}

export function countUnresolvedMistakes(list: readonly ArenaMistakeItem[]): number {
  let n = 0;
  for (const it of list) {
    if (!it.resolved) n++;
  }
  return n;
}

export function primaryAndAltCodeOfMistake(m: ArenaMistakeItem): {
  primary: string;
  primaryLabel: string;
  alt?: string;
  altLabel?: string;
} {
  const firstShort = m.shortCodes?.[0]?.trim().toLowerCase();
  const firstCode = m.codes[0]?.trim().toLowerCase();
  const fallback = m.displayCode.trim().toLowerCase();

  if (m.isShort && firstShort) {
    const diffFull = m.codes.find((c) => c.toLowerCase() !== firstShort)?.toLowerCase();
    return {
      primary: firstShort,
      primaryLabel: "簡碼",
      alt: diffFull,
      altLabel: diffFull ? "全碼" : undefined,
    };
  }

  const primary = firstCode || firstShort || fallback;
  if (firstShort && firstShort !== primary) {
    return {
      primary,
      primaryLabel: "正解",
      alt: firstShort,
      altLabel: "簡碼",
    };
  }
  const second = m.codes.find((c) => c.toLowerCase() !== primary)?.toLowerCase();
  return {
    primary,
    primaryLabel: "正解",
    alt: second,
    altLabel: second ? "別碼" : undefined,
  };
}

function makeRevengeHint(
  m: ArenaMistakeItem,
  primary: string,
  reps: Record<string, string>,
): string {
  const isRoot = Boolean(m.sourceRootKey) || m.track === "roots";
  if (isRoot) {
    return m.hintText || formatCodeRoots(primary, reps) || `鍵位 ${primary.toUpperCase()}`;
  }
  const first = primary[0] ?? "";
  const firstRep = first ? reps[first] ?? "" : "";
  if (m.isShort && primary.length === 1) {
    return `一碼快斬（${firstRep || "單鍵"}）`;
  }
  if (m.isShort && primary.length === 2) {
    return `二碼簡碼 · 首碼 ${first.toUpperCase()}${firstRep ? `（${firstRep}）` : ""}`;
  }
  if (primary.length > 1) {
    return `共 ${primary.length} 碼 · 首碼 ${first.toUpperCase()}${firstRep ? `（${firstRep}）` : ""}`;
  }
  return m.hintText || formatCodeRoots(primary, reps) || `鍵位 ${primary.toUpperCase()}`;
}

export function mistakeToRevengeQuestion(
  m: ArenaMistakeItem,
  id: number,
  reps: Record<string, string>,
  opts: { ddaTier: ArenaDdaTier; isMobile: boolean },
): ArenaQuestion {
  const tierSpec = ARENA_DDA_TIERS[opts.ddaTier] ?? ARENA_DDA_TIERS[2];
  const pair = primaryAndAltCodeOfMistake(m);
  const primary = pair.primary || m.displayCode.toLowerCase();
  const isRoot = Boolean(m.sourceRootKey) || m.track === "roots";
  const isShort = Boolean(!isRoot && m.isShort && m.shortCodes && m.shortCodes.length > 0);

  let baseSkillTier: ArenaSkillTier = "purify";
  if (isRoot) baseSkillTier = "basic";
  else if (isShort) baseSkillTier = "iaido";

  let subLabel = "錯題復仇";
  if (isRoot) subLabel = "字根復仇";
  else if (m.phraseText) subLabel = `詞彙「${m.phraseText}」復仇`;
  else if (m.isBossUlt) subLabel = "👑 魔王題復仇";
  else if (isShort) subLabel = "簡碼復仇";

  const timeLimitMs = opts.isMobile ? tierSpec.timeMobileMs : tierSpec.timeDesktopMs;
  const critWindowMs = opts.isMobile ? tierSpec.critMobileMs : tierSpec.critDesktopMs;

  return {
    id,
    track: isRoot ? "roots" : isShort ? "short" : "weak",
    baseSkillTier,
    ddaTier: opts.ddaTier,
    prompt: m.prompt,
    subLabel,
    codes: m.codes.length > 0 ? [...m.codes] : primary ? [primary] : [],
    selectCodes: m.selectCodes ? [...m.selectCodes] : undefined,
    shortCodes: m.shortCodes ? [...m.shortCodes] : undefined,
    displayCode: (primary || m.displayCode).toUpperCase(),
    isShort,
    isBossUlt: false,
    hintText: makeRevengeHint(m, primary, reps),
    timeLimitMs,
    critWindowMs,
    sourceChar: m.sourceChar,
    sourceRootKey: m.sourceRootKey,
    phraseText: m.phraseText,
  };
}

export function createRevengeSession(
  items: readonly ArenaMistakeItem[],
  source: "session" | "recent",
  returnPhase: ArenaPhase,
): ArenaRevengeSession | null {
  if (items.length === 0) return null;
  const unresolved = items.filter((it) => !it.resolved);
  const queue = (unresolved.length > 0 ? unresolved : items).map((it) => ({ ...it }));
  return {
    source,
    queue,
    total: queue.length,
    cleared: 0,
    clearedIds: [],
    returnPhase,
  };
}

export function advanceRevengeOnCorrect(rev: ArenaRevengeSession): {
  next: ArenaRevengeSession;
  clearedItem: ArenaMistakeItem;
  completed: boolean;
} {
  const [clearedItem, ...rest] = rev.queue;
  const next: ArenaRevengeSession = {
    ...rev,
    queue: rest,
    cleared: rev.cleared + 1,
    clearedIds: [...rev.clearedIds, clearedItem.id],
  };
  return {
    next,
    clearedItem,
    completed: rest.length === 0,
  };
}

export function rotateRevengeOnMissOrSkip(rev: ArenaRevengeSession): ArenaRevengeSession {
  if (rev.queue.length <= 1) return rev;
  const [head, ...tail] = rev.queue;
  return {
    ...rev,
    queue: [...tail, head],
  };
}

function sanitizeMistakeItem(raw: unknown): ArenaMistakeItem | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const id = clampStr(obj.id, MAX_ID_LEN);
  const prompt = clampStr(obj.prompt, 16);
  const track = obj.track;
  if (!id || !prompt || typeof track !== "string" || !VALID_TRACKS.has(track as ArenaTrack)) {
    return null;
  }
  const codes = sanitizeCodeList(obj.codes);
  const selectCodes = sanitizeCodeList(obj.selectCodes);
  const shortCodes = sanitizeCodeList(obj.shortCodes);
  const rawDisplay = typeof obj.displayCode === "string"
    ? obj.displayCode.trim().toUpperCase().replace(/[^A-Z]/g, "").slice(0, MAX_CODE_LEN)
    : "";
  const displayCode = rawDisplay || (codes[0]?.toUpperCase() ?? "");
  if (codes.length === 0 && !displayCode) return null;

  const reason: ArenaMistakeReason =
    typeof obj.lastReason === "string" && VALID_REASONS.has(obj.lastReason as ArenaMistakeReason)
      ? (obj.lastReason as ArenaMistakeReason)
      : "wrong";
  const missCountRaw = typeof obj.missCount === "number" && Number.isFinite(obj.missCount) ? Math.round(obj.missCount) : 1;
  const missCount = Math.max(1, Math.min(999, missCountRaw));
  const lastMissedAt =
    typeof obj.lastMissedAt === "number" && Number.isFinite(obj.lastMissedAt) && obj.lastMissedAt > 0
      ? Math.round(obj.lastMissedAt)
      : 0;
  const resolved = obj.resolved === true;
  const resolvedAt =
    resolved && typeof obj.resolvedAt === "number" && Number.isFinite(obj.resolvedAt) && obj.resolvedAt > 0
      ? Math.round(obj.resolvedAt)
      : undefined;
  const lastTyped =
    typeof obj.lastTyped === "string"
      ? obj.lastTyped.trim().toLowerCase().replace(/[^a-z]/g, "").slice(0, MAX_CODE_LEN) || undefined
      : undefined;

  return {
    id,
    track: track as ArenaTrack,
    prompt,
    sourceChar: clampStr(obj.sourceChar, 4),
    sourceRootKey: clampStr(obj.sourceRootKey, 24),
    codes: codes.length > 0 ? codes : [displayCode.toLowerCase()],
    selectCodes: selectCodes.length > 0 ? selectCodes : undefined,
    shortCodes: shortCodes.length > 0 ? shortCodes : undefined,
    displayCode,
    isShort: obj.isShort === true ? true : undefined,
    isBossUlt: obj.isBossUlt === true ? true : undefined,
    phraseText: clampStr(obj.phraseText, 24),
    subLabel: clampStr(obj.subLabel, 40),
    hintText: clampStr(obj.hintText, MAX_TEXT_LEN) ?? "",
    missCount,
    lastReason: reason,
    lastTyped,
    lastMissedAt,
    resolved,
    resolvedAt,
  };
}

export function loadArenaMistakes(getItem: (k: string) => string | null): ArenaMistakeItem[] {
  try {
    const raw = getItem(ARENA_MISTAKES_KEY);
    if (!raw || raw.length > 200_000) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: ArenaMistakeItem[] = [];
    const seen = new Set<string>();
    for (const entry of parsed) {
      const clean = sanitizeMistakeItem(entry);
      if (!clean || seen.has(clean.id)) continue;
      seen.add(clean.id);
      out.push(clean);
      if (out.length >= ARENA_MISTAKES_MAX) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function saveArenaMistakes(
  setItem: (k: string, v: string) => void,
  list: readonly ArenaMistakeItem[],
): void {
  const safe = list.slice(0, ARENA_MISTAKES_MAX);
  setItem(ARENA_MISTAKES_KEY, JSON.stringify(safe));
}
