// Pure helpers for daily practice history and backup (no React), so they can be unit-tested with plain node.

import { mergeWordbook, sanitizeWordbook } from "./wordbookLogic";
import { mergeRpgStates, sanitizeRpgState, type RpgState } from "./rpgLogic";
import { mergeSlowStats, sanitizeSlowStats, hasSlowStatsData, type SlowStats } from "./slowLogic";
import { mergeCustomPhrases, sanitizeCustomPhrases } from "./phraseLogic";
import { mergeArenaDailyStores, recordArenaDailyRun, sanitizeArenaDailyStore, type ArenaDailyGrade, type ArenaDailyRun, type ArenaDailyStore } from "./arenaDailyLogic";
import { isBetterDailyGrade, isValidArenaBadgeId } from "./arenaAchievementLogic";
import type { FantasyHeroClass } from "./arenaLogic";

export const STATS_KEY = "boshiamy-practice-stats-v1";
export const HISTORY_KEY = "boshiamy-practice-history-v1";
export const AUTO_NEXT_KEY = "boshiamy-auto-next-v2";
export const DAILY_GOAL_KEY = "boshiamy-daily-goal-v1";
export const BESTS_KEY = "boshiamy-bests-v1";
export const SOUND_KEY = "boshiamy-sound-v1";
export const DEVICE_ID_KEY = "boshiamy-device-id-v1";
export const DAILY_GOAL_OPTIONS = [30, 50, 100, 200] as const;
export const DEFAULT_DAILY_GOAL = 50;
export const BACKUP_VERSION = 1;
export const MAX_HISTORY_DAYS = 400;
export const MAX_SYNC_DEVICES = 16;
export const MAX_ITEM_MS = 5 * 60 * 1000;
export const MAX_BACKUP_BYTES = 2 * 1024 * 1024;
export const MAX_MAP_KEYS = 5000;
export const MAX_MAP_KEY_LEN = 16;
export const MAX_INT = 1_000_000_000;
export const MAX_BEST_COMBO = 1_000_000;
const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const DEVICE_ID_RE = /^dev_[a-z0-9]{6,16}$/;
const DEVICE_ID_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";

export function isValidDeviceId(s: unknown): s is string {
  return typeof s === "string" && !DANGEROUS_KEYS.has(s) && DEVICE_ID_RE.test(s);
}

function generateDeviceId(): string {
  let suffix = "";
  const cryptoObj = typeof globalThis !== "undefined" ? globalThis.crypto : undefined;
  if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
    const buf = new Uint8Array(8);
    cryptoObj.getRandomValues(buf);
    for (let i = 0; i < buf.length; i++) {
      suffix += DEVICE_ID_ALPHABET[buf[i] % DEVICE_ID_ALPHABET.length];
    }
  } else {
    for (let i = 0; i < 8; i++) {
      suffix += DEVICE_ID_ALPHABET[Math.floor(Math.random() * DEVICE_ID_ALPHABET.length)];
    }
  }
  return "dev_" + suffix;
}

export function getOrCreateDeviceId(
  getItem: (k: string) => string | null,
  setItem: (k: string, v: string) => void,
): string {
  try {
    const existing = getItem(DEVICE_ID_KEY);
    if (isValidDeviceId(existing)) return existing;
  } catch {
    /* ignore storage read failure */
  }
  const id = generateDeviceId();
  try {
    setItem(DEVICE_ID_KEY, id);
  } catch {
    /* ignore quota / private mode */
  }
  return id;
}

export type DrillMode = "roots" | "chars" | "short" | "phrases" | "timed" | "article" | "puzzle" | "rain" | "daily" | "arena";
export const DRILL_MODES: DrillMode[] = ["roots", "chars", "short", "phrases", "timed", "article", "puzzle", "rain", "daily", "arena"];
export const MODE_LABEL: Record<DrillMode, string> = {
  roots: "字根",
  chars: "常用字",
  short: "簡碼",
  phrases: "詞彙",
  timed: "限時",
  article: "文章",
  puzzle: "猜字",
  rain: "落字雨",
  daily: "日報",
  arena: "無雙",
};

export type ModeStats = {
  tried: number;
  ok: number;
  ms: number;
};

export type DayRecord = {
  date: string;
  roots?: ModeStats;
  chars?: ModeStats;
  short?: ModeStats;
  phrases?: ModeStats;
  timed?: ModeStats;
  article?: ModeStats;
  puzzle?: ModeStats;
  rain?: ModeStats;
  daily?: ModeStats;
  arena?: ModeStats;
};

export type HistoryStore = {
  days: Record<string, DayRecord>;
  byDevice?: Record<string, Record<string, DayRecord>>;
};

export type SavedStats = {
  ok: number;
  tried: number;
  streak: number;
  missChars: Record<string, number>;
  missRoots: Record<string, number>;
};

export type BackupSettings = {
  autoNext: boolean;
  theme?: string;
  colorMode?: string;
  dailyGoal?: number;
  sound?: boolean;
  drawOrder?: "random" | "weighted";
  comboFx?: boolean;
  glyphFont?: "sans" | "kai";
  glyphSize?: "md" | "lg";
  rpgCapsule?: boolean;
};

export type TimedRecord = {
  score: number;
  tried: number;
  diff: number;
  date: string;
};

export type ArticleBest = {
  cpm: number;
  accuracy: number;
  date: string;
};

export type RainBest = {
  score: number;
  wave: number;
  hits: number;
  date: string;
};

export const MAX_DAILY_RUNS = 60;
export type DailyTile = "fast" | "ok" | "miss";
export type DailyRunRecord = {
  date: string;
  ok: number;
  total: number;
  ms: number;
  maxCombo: number;
  tiles: DailyTile[];
  bossOk: boolean;
};

export type DailyChallengeStore = {
  runs: Record<string, DailyRunRecord>;
  bestStreak: number;
};

export type ArenaBestStats = {
  bestKills: number;
  totalKills: number;
  bestCombo: number;
  bossKills: number;
  bestFlags: number;
  bestDdaTier: number; // 0..5 (0 = unset, 1..5 = DDA tier)
  bestLevel: number;
  sessions: number;
  lastPlayedDate?: string;
  iaidoKills?: number;
  noHitFlags?: number;
  weakGraduated?: number;
  heroWins?: Partial<Record<FantasyHeroClass, number>>;
  dailyClears?: number;
  dailyBestGrade?: ArenaDailyGrade;
  unlockedBadges?: Record<string, string>;
  equippedTitleId?: string;
};

export type PersonalBests = {
  timedBestByDiff: Record<string, TimedRecord>;
  timedRecent: TimedRecord[];
  articleBestCpm?: ArticleBest;
  rainBest?: RainBest;
  dailyChallenge?: DailyChallengeStore;
  arena?: ArenaBestStats;
  arenaDaily?: ArenaDailyStore;
};

const VALID_THEMES = new Set(["ink", "studio", "playful", "minimal"]);
const VALID_COLOR_MODES = new Set(["system", "light", "dark"]);
const VALID_DIFFS = new Set(["100", "300", "600", "1000"]);
const VALID_DRAW_ORDERS = new Set(["random", "weighted"]);
const VALID_GLYPH_FONTS = new Set(["sans", "kai"]);
const VALID_GLYPH_SIZES = new Set(["md", "lg"]);

export function sanitizeDailyGoal(raw: unknown): number | undefined {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return undefined;
  const n = Math.floor(raw);
  if (n < 10 || n > 1000) return undefined;
  return n;
}

export function sanitizeBestCombo(raw: unknown): number | undefined {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 0) return undefined;
  return Math.min(MAX_BEST_COMBO, Math.floor(raw));
}

export function sanitizeSettings(raw: unknown): BackupSettings {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out: BackupSettings = { autoNext: !!r.autoNext };
  if (typeof r.theme === "string" && VALID_THEMES.has(r.theme)) out.theme = r.theme;
  if (typeof r.colorMode === "string" && VALID_COLOR_MODES.has(r.colorMode)) out.colorMode = r.colorMode;
  const g = sanitizeDailyGoal(r.dailyGoal);
  if (g != null) out.dailyGoal = g;
  if (typeof r.sound === "boolean") out.sound = r.sound;
  if (typeof r.drawOrder === "string" && VALID_DRAW_ORDERS.has(r.drawOrder)) {
    out.drawOrder = r.drawOrder as "random" | "weighted";
  }
  if (typeof r.comboFx === "boolean") out.comboFx = r.comboFx;
  if (typeof r.glyphFont === "string" && VALID_GLYPH_FONTS.has(r.glyphFont)) {
    out.glyphFont = r.glyphFont as "sans" | "kai";
  }
  if (typeof r.glyphSize === "string" && VALID_GLYPH_SIZES.has(r.glyphSize)) {
    out.glyphSize = r.glyphSize as "md" | "lg";
  }
  if (typeof r.rpgCapsule === "boolean") out.rpgCapsule = r.rpgCapsule;
  return out;
}

export type BackupFile = {
  version: number;
  exportedAt: string;
  stats: SavedStats;
  history: HistoryStore;
  settings: BackupSettings;
  bests?: PersonalBests;
  wordbook?: string[];
  bestCombo?: number;
  rpg?: RpgState;
  slowStats?: SlowStats;
  customPhrases?: string[];
};

export function localDate(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return y + "-" + m + "-" + day;
}

export function isDateKey(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function emptyMode(): ModeStats {
  return { tried: 0, ok: 0, ms: 0 };
}

export function emptyHistory(): HistoryStore {
  return { days: Object.create(null) as Record<string, DayRecord> };
}

export function emptyCountMap(): Record<string, number> {
  return Object.create(null) as Record<string, number>;
}

export function emptyStats(): SavedStats {
  return { ok: 0, tried: 0, streak: 0, missChars: emptyCountMap(), missRoots: emptyCountMap() };
}

export function oversizedBackupMessage(byteLength: number): string | null {
  if (typeof byteLength === "number" && Number.isFinite(byteLength) && byteLength > MAX_BACKUP_BYTES) {
    return "備份檔太大（上限 2 MB），請確認檔案是否正確。";
  }
  return null;
}

function isSafeMapKey(k: string): boolean {
  return k.length > 0 && k.length <= MAX_MAP_KEY_LEN && !DANGEROUS_KEYS.has(k);
}

export function addMode(a: ModeStats | undefined, b: ModeStats | undefined): ModeStats {
  const x = a ?? emptyMode();
  const y = b ?? emptyMode();
  return { tried: x.tried + y.tried, ok: x.ok + y.ok, ms: x.ms + y.ms };
}

function clampInt(n: unknown, fallback = 0): number {
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0) return fallback;
  return Math.min(MAX_INT, Math.floor(n));
}

export function sanitizeModeStats(raw: unknown): ModeStats | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Partial<ModeStats>;
  const tried = clampInt(p.tried);
  const ok = Math.min(tried, clampInt(p.ok));
  const ms = clampInt(p.ms);
  return { tried, ok, ms };
}

export function sanitizeDay(date: string, raw: unknown): DayRecord | null {
  if (!isDateKey(date) || !raw || typeof raw !== "object") return null;
  const p = raw as Partial<DayRecord>;
  const day: DayRecord = { date };
  let any = false;
  for (const m of DRILL_MODES) {
    const s = sanitizeModeStats(p[m]);
    if (s && s.tried > 0) {
      day[m] = s;
      any = true;
    }
  }
  return any ? day : { date };
}

export function sanitizeHistory(raw: unknown): HistoryStore {
  const out = emptyHistory();
  if (!raw || typeof raw !== "object") return out;
  const days = (raw as { days?: unknown }).days;
  if (days && typeof days === "object" && !Array.isArray(days)) {
    for (const [k, v] of Object.entries(days as Record<string, unknown>)) {
      const day = sanitizeDay(k, v);
      if (day && DRILL_MODES.some((m) => (day[m]?.tried ?? 0) > 0)) out.days[k] = day;
    }
  }
  const rawByDevice = (raw as { byDevice?: unknown }).byDevice;
  if (rawByDevice && typeof rawByDevice === "object" && !Array.isArray(rawByDevice)) {
    const byDevice = Object.create(null) as Record<string, Record<string, DayRecord>>;
    let devCount = 0;
    for (const [devId, devRaw] of Object.entries(rawByDevice as Record<string, unknown>)) {
      if (!isValidDeviceId(devId)) continue;
      if (devCount >= MAX_SYNC_DEVICES) break;
      if (!devRaw || typeof devRaw !== "object" || Array.isArray(devRaw)) continue;
      const devDays = Object.create(null) as Record<string, DayRecord>;
      for (const [dateKey, dayRaw] of Object.entries(devRaw as Record<string, unknown>)) {
        const day = sanitizeDay(dateKey, dayRaw);
        if (day && DRILL_MODES.some((m) => (day[m]?.tried ?? 0) > 0)) {
          devDays[dateKey] = day;
        }
      }
      if (Object.keys(devDays).length > 0) {
        byDevice[devId] = devDays;
        devCount += 1;
      }
    }
    if (Object.keys(byDevice).length > 0) {
      out.byDevice = byDevice;
    }
  }
  pruneHistory(out);
  return out;
}

export function countMap(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return emptyCountMap();
  const out = emptyCountMap();
  let size = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!isSafeMapKey(k)) continue;
    const n = clampInt(v);
    if (n <= 0) continue;
    if (!(k in out) && size >= MAX_MAP_KEYS) continue;
    if (!(k in out)) size += 1;
    out[k] = n;
  }
  return out;
}

export function sanitizeStats(raw: unknown): SavedStats {
  if (!raw || typeof raw !== "object") return emptyStats();
  const p = raw as Partial<SavedStats>;
  return {
    ok: clampInt(p.ok),
    tried: clampInt(p.tried),
    streak: clampInt(p.streak),
    missChars: countMap(p.missChars),
    missRoots: countMap(p.missRoots),
  };
}

export function pruneHistory(store: HistoryStore, keep = MAX_HISTORY_DAYS): HistoryStore {
  const keys = Object.keys(store.days).sort();
  if (keys.length > keep) {
    const drop = keys.slice(0, keys.length - keep);
    for (const k of drop) delete store.days[k];
  }
  if (store.byDevice) {
    const keptDevices: { id: string; latest: string }[] = [];
    for (const devId of Object.keys(store.byDevice)) {
      if (!isValidDeviceId(devId)) {
        delete store.byDevice[devId];
        continue;
      }
      const devDays = store.byDevice[devId];
      const dKeys = Object.keys(devDays).sort();
      if (dKeys.length > keep) {
        const drop = dKeys.slice(0, dKeys.length - keep);
        for (const k of drop) delete devDays[k];
      }
      const remaining = Object.keys(devDays).sort();
      if (remaining.length === 0) {
        delete store.byDevice[devId];
      } else {
        keptDevices.push({ id: devId, latest: remaining[remaining.length - 1] });
      }
    }
    if (keptDevices.length > MAX_SYNC_DEVICES) {
      keptDevices.sort((a, b) => {
        const cmp = b.latest.localeCompare(a.latest);
        return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
      });
      const keepSet = new Set(keptDevices.slice(0, MAX_SYNC_DEVICES).map((d) => d.id));
      for (const devId of Object.keys(store.byDevice)) {
        if (!keepSet.has(devId)) delete store.byDevice[devId];
      }
    }
    if (Object.keys(store.byDevice).length === 0) {
      delete store.byDevice;
    }
  }
  return store;
}

export function recordAttempt(
  history: HistoryStore,
  mode: DrillMode,
  inc: { tried?: number; ok?: number; ms?: number },
  date = localDate(),
  deviceId?: string,
): HistoryStore {
  if (!isDateKey(date) || !DRILL_MODES.includes(mode)) return history;
  const tried = clampInt(inc.tried ?? 1);
  const ok = Math.min(tried, clampInt(inc.ok ?? 0));
  const ms = Math.min(MAX_ITEM_MS * Math.max(tried, 1), clampInt(inc.ms ?? 0));
  if (tried <= 0 && ok <= 0 && ms <= 0) return history;
  const prevDay = history.days[date] ?? { date };
  const next: DayRecord = {
    ...prevDay,
    date,
    [mode]: addMode(prevDay[mode], { tried, ok, ms }),
  };
  const days = { ...history.days, [date]: next };

  if (isValidDeviceId(deviceId)) {
    const byDevice = Object.create(null) as Record<string, Record<string, DayRecord>>;
    if (history.byDevice) {
      for (const [id, d] of Object.entries(history.byDevice)) {
        if (!isValidDeviceId(id)) continue;
        byDevice[id] = Object.assign(Object.create(null) as Record<string, DayRecord>, d);
      }
    }
    const prevDevDays = byDevice[deviceId] ?? (Object.create(null) as Record<string, DayRecord>);
    const prevDevDay = prevDevDays[date] ?? { date };
    const nextDevDay: DayRecord = {
      ...prevDevDay,
      date,
      [mode]: addMode(prevDevDay[mode], { tried, ok, ms }),
    };
    byDevice[deviceId] = Object.assign(
      Object.create(null) as Record<string, DayRecord>,
      prevDevDays,
      { [date]: nextDevDay },
    );
    return pruneHistory({ days, byDevice });
  }

  if (history.byDevice && Object.keys(history.byDevice).length > 0) {
    const byDevice = Object.create(null) as Record<string, Record<string, DayRecord>>;
    for (const [id, d] of Object.entries(history.byDevice)) {
      if (!isValidDeviceId(id)) continue;
      byDevice[id] = Object.assign(Object.create(null) as Record<string, DayRecord>, d);
    }
    return pruneHistory(Object.keys(byDevice).length > 0 ? { days, byDevice } : { days });
  }

  return pruneHistory({ days });
}

export function dayTotals(day: DayRecord | undefined, mode: DrillMode | "all" = "all"): ModeStats {
  if (!day) return emptyMode();
  if (mode !== "all") return day[mode] ?? emptyMode();
  return DRILL_MODES.reduce((acc, m) => addMode(acc, day[m]), emptyMode());
}

export function addDays(date: string, delta: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(y, m - 1, d + delta);
  return localDate(dt);
}

export function dateRange(endDate: string, length: number): string[] {
  const n = Math.max(1, Math.floor(length));
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(addDays(endDate, -i));
  return out;
}

export function seriesFor(
  history: HistoryStore,
  endDate: string,
  length: number,
  mode: DrillMode | "all" = "all",
): { date: string; stats: ModeStats; accuracy: number | null; secPerItem: number | null; cpm: number | null }[] {
  return dateRange(endDate, length).map((date) => {
    const stats = dayTotals(history.days[date], mode);
    return {
      date,
      stats,
      accuracy: accuracyOf(stats),
      secPerItem: secPerItemOf(stats),
      cpm: cpmOf(stats),
    };
  });
}

export function rangeTotals(
  history: HistoryStore,
  endDate: string,
  length: number,
  mode: DrillMode | "all" = "all",
): ModeStats {
  return dateRange(endDate, length).reduce((acc, d) => addMode(acc, dayTotals(history.days[d], mode)), emptyMode());
}

export function accuracyOf(s: ModeStats): number | null {
  if (s.tried <= 0) return null;
  return s.ok / s.tried;
}

export function secPerItemOf(s: ModeStats): number | null {
  if (s.tried <= 0 || s.ms <= 0) return null;
  return s.ms / 1000 / s.tried;
}

export function cpmOf(s: ModeStats): number | null {
  if (s.ok <= 0 || s.ms <= 0) return null;
  return (s.ok / s.ms) * 60000;
}

export function formatDuration(ms: number): string {
  const sec = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m <= 0) return s + " 秒";
  return m + " 分 " + s + " 秒";
}

export function formatPct(s: ModeStats): string {
  const a = accuracyOf(s);
  if (a == null) return "—";
  return Math.round(a * 100) + "%";
}

export function formatSecPerItem(s: ModeStats): string {
  const v = secPerItemOf(s);
  if (v == null) return "—";
  return (Math.round(v * 10) / 10).toFixed(1) + " 秒/題";
}

export function formatCpm(s: ModeStats): string {
  const v = cpmOf(s);
  if (v == null) return "—";
  return Math.round(v) + " 字/分";
}

export function formatSpeed(s: ModeStats, mode: DrillMode | "all"): string {
  if (mode === "article") return formatCpm(s);
  if (mode === "all") {
    const sec = formatSecPerItem(s);
    const art = s.tried > 0 && s.ms > 0 ? formatCpm(s) : "—";
    if (sec === "—" && art === "—") return "—";
    if (art === "—") return sec;
    return sec + "（文章 " + art + "）";
  }
  return formatSecPerItem(s);
}

export function recentDays(history: HistoryStore, limit = 30): DayRecord[] {
  return Object.keys(history.days)
    .sort()
    .reverse()
    .slice(0, limit)
    .map((d) => history.days[d]);
}

export function mergeCountMaps(a: Record<string, number>, b: Record<string, number>): Record<string, number> {
  const out = emptyCountMap();
  let size = 0;
  for (const src of [a, b]) {
    for (const [k, v] of Object.entries(src)) {
      if (!isSafeMapKey(k)) continue;
      const n = clampInt((out[k] ?? 0) + clampInt(v));
      if (n <= 0) continue;
      if (!(k in out) && size >= MAX_MAP_KEYS) continue;
      if (!(k in out)) size += 1;
      out[k] = n;
    }
  }
  return out;
}

export function syncCountMaps(a: Record<string, number>, b: Record<string, number>): Record<string, number> {
  const out = emptyCountMap();
  let size = 0;
  for (const src of [a, b]) {
    for (const [k, v] of Object.entries(src)) {
      if (!isSafeMapKey(k)) continue;
      const n = clampInt(v);
      if (n <= 0) continue;
      if (!(k in out) && size >= MAX_MAP_KEYS) continue;
      if (!(k in out)) {
        size += 1;
        out[k] = n;
      } else if (n > out[k]) {
        out[k] = n;
      }
    }
  }
  return out;
}

function clampModeStats(s: ModeStats): ModeStats {
  const tried = clampInt(s.tried);
  const ok = Math.min(tried, clampInt(s.ok));
  const ms = clampInt(s.ms);
  return { tried, ok, ms };
}

function pickNewerMode(a: ModeStats | undefined, b: ModeStats | undefined): ModeStats {
  if (!a || a.tried <= 0) return b ? clampModeStats(b) : emptyMode();
  if (!b || b.tried <= 0) return clampModeStats(a);
  if (a.tried > b.tried) return clampModeStats(a);
  if (b.tried > a.tried) return clampModeStats(b);
  return clampModeStats({
    tried: a.tried,
    ok: Math.max(a.ok, b.ok),
    ms: Math.max(a.ms, b.ms),
  });
}

function subNonNeg(total: ModeStats | undefined, covered: ModeStats | undefined): ModeStats {
  if (!total || total.tried <= 0) return emptyMode();
  if (!covered || covered.tried <= 0) return clampModeStats(total);
  const tried = Math.max(0, total.tried - covered.tried);
  const ok = Math.min(tried, Math.max(0, total.ok - covered.ok));
  const ms = Math.max(0, total.ms - covered.ms);
  return { tried, ok, ms };
}

function sumDeviceModeForDate(
  byDevice: Record<string, Record<string, DayRecord>> | undefined,
  date: string,
  mode: DrillMode,
): ModeStats {
  if (!byDevice) return emptyMode();
  let sum = emptyMode();
  for (const devDays of Object.values(byDevice)) {
    const s = devDays[date]?.[mode];
    if (s && s.tried > 0) sum = addMode(sum, s);
  }
  return clampModeStats(sum);
}

export function syncHistory(current: HistoryStore, incoming: HistoryStore): HistoryStore {
  const cur = sanitizeHistory(current);
  const inc = sanitizeHistory(incoming);

  const mergedByDevice = Object.create(null) as Record<string, Record<string, DayRecord>>;
  const devIds = new Set<string>([
    ...Object.keys(cur.byDevice ?? {}),
    ...Object.keys(inc.byDevice ?? {}),
  ]);
  for (const devId of devIds) {
    if (!isValidDeviceId(devId)) continue;
    const curDevDays = cur.byDevice?.[devId] ?? {};
    const incDevDays = inc.byDevice?.[devId] ?? {};
    const devDates = new Set<string>([...Object.keys(curDevDays), ...Object.keys(incDevDays)]);
    const mergedDevDays = Object.create(null) as Record<string, DayRecord>;
    for (const date of devDates) {
      if (!isDateKey(date)) continue;
      const day: DayRecord = { date };
      let any = false;
      for (const m of DRILL_MODES) {
        const picked = pickNewerMode(curDevDays[date]?.[m], incDevDays[date]?.[m]);
        if (picked.tried > 0) {
          day[m] = picked;
          any = true;
        }
      }
      if (any) mergedDevDays[date] = day;
    }
    if (Object.keys(mergedDevDays).length > 0) {
      mergedByDevice[devId] = mergedDevDays;
    }
  }

  const allDates = new Set<string>([...Object.keys(cur.days), ...Object.keys(inc.days)]);
  for (const devDays of Object.values(mergedByDevice)) {
    for (const date of Object.keys(devDays)) allDates.add(date);
  }

  const mergedDays = Object.create(null) as Record<string, DayRecord>;
  for (const date of allDates) {
    if (!isDateKey(date)) continue;
    const day: DayRecord = { date };
    let any = false;
    for (const m of DRILL_MODES) {
      const curByDevSum = sumDeviceModeForDate(cur.byDevice, date, m);
      const incByDevSum = sumDeviceModeForDate(inc.byDevice, date, m);
      const curLegacy = subNonNeg(cur.days[date]?.[m], curByDevSum);
      const incLegacy = subNonNeg(inc.days[date]?.[m], incByDevSum);
      const legacyPart = pickNewerMode(curLegacy, incLegacy);
      const mergedByDevSum = sumDeviceModeForDate(mergedByDevice, date, m);
      const combined = clampModeStats(addMode(mergedByDevSum, legacyPart));
      if (combined.tried > 0) {
        day[m] = combined;
        any = true;
      }
    }
    if (any) mergedDays[date] = day;
  }

  const out: HistoryStore = { days: mergedDays };
  if (Object.keys(mergedByDevice).length > 0) {
    out.byDevice = mergedByDevice;
  }
  return pruneHistory(out);
}

function sumHistoryTotals(history: HistoryStore): { tried: number; ok: number } {
  let tried = 0;
  let ok = 0;
  for (const day of Object.values(history.days)) {
    const t = dayTotals(day, "all");
    tried += t.tried;
    ok += t.ok;
  }
  return { tried: clampInt(tried), ok: clampInt(ok) };
}

export function mergeHistory(a: HistoryStore, b: HistoryStore): HistoryStore {
  const days: Record<string, DayRecord> = { ...a.days };
  for (const [date, day] of Object.entries(b.days)) {
    const prev = days[date];
    if (!prev) {
      days[date] = { ...day, date };
      continue;
    }
    const next: DayRecord = { date };
    for (const m of DRILL_MODES) {
      const s = addMode(prev[m], day[m]);
      if (s.tried > 0) next[m] = s;
    }
    days[date] = next;
  }
  return pruneHistory({ days });
}

export function mergeStats(a: SavedStats, b: SavedStats): SavedStats {
  return {
    ok: a.ok + b.ok,
    tried: a.tried + b.tried,
    streak: a.streak,
    missChars: mergeCountMaps(a.missChars, b.missChars),
    missRoots: mergeCountMaps(a.missRoots, b.missRoots),
  };
}

export function makeBackup(input: {
  stats: SavedStats;
  history: HistoryStore;
  settings: BackupSettings;
  bests?: PersonalBests;
  wordbook?: string[];
  bestCombo?: number;
  rpg?: RpgState;
  slowStats?: SlowStats;
  customPhrases?: string[];
  exportedAt?: string;
}): BackupFile {
  const out: BackupFile = {
    version: BACKUP_VERSION,
    exportedAt: input.exportedAt ?? new Date().toISOString(),
    stats: sanitizeStats(input.stats),
    history: sanitizeHistory(input.history),
    settings: sanitizeSettings(input.settings),
  };
  if (input.bests) {
    const cleanBests = sanitizeBests(input.bests);
    if (
      Object.keys(cleanBests.timedBestByDiff).length > 0 ||
      cleanBests.timedRecent.length > 0 ||
      cleanBests.articleBestCpm != null ||
      cleanBests.rainBest != null ||
      cleanBests.dailyChallenge != null ||
      cleanBests.arena != null ||
      cleanBests.arenaDaily != null
    ) {
      out.bests = cleanBests;
    }
  }
  if (input.wordbook) {
    const cleanWordbook = sanitizeWordbook(input.wordbook);
    if (cleanWordbook.length > 0) {
      out.wordbook = cleanWordbook;
    }
  }
  if (input.bestCombo !== undefined) {
    const cleanBestCombo = sanitizeBestCombo(input.bestCombo);
    if (cleanBestCombo !== undefined) {
      out.bestCombo = cleanBestCombo;
    }
  }
  if (input.rpg !== undefined) {
    out.rpg = sanitizeRpgState(input.rpg);
  }
  if (input.slowStats !== undefined) {
    const cleanSlow = sanitizeSlowStats(input.slowStats);
    if (hasSlowStatsData(cleanSlow)) out.slowStats = cleanSlow;
  }
  if (input.customPhrases !== undefined) {
    const cleanPhrases = sanitizeCustomPhrases(input.customPhrases);
    if (cleanPhrases.length > 0) out.customPhrases = cleanPhrases;
  }
  return out;
}

export function parseBackup(raw: string): { ok: true; data: BackupFile } | { ok: false; error: string } {
  if (typeof raw !== "string") {
    return { ok: false, error: "這不是有效的 JSON 檔。" };
  }
  const tooBig = oversizedBackupMessage(raw.length);
  if (tooBig) return { ok: false, error: tooBig };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return { ok: false, error: "這不是有效的 JSON 檔。" };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "備份檔格式不正確。" };
  }
  const p = parsed as Partial<BackupFile> & {
    history?: unknown;
    stats?: unknown;
    settings?: unknown;
    bests?: unknown;
    wordbook?: unknown;
    bestCombo?: unknown;
    rpg?: unknown;
    slowStats?: unknown;
    customPhrases?: unknown;
  };
  if (typeof p.version !== "number" || p.version < 1 || p.version > BACKUP_VERSION) {
    return { ok: false, error: "這個備份檔版本無法匯入。" };
  }
  if (!p.stats || typeof p.stats !== "object") {
    return { ok: false, error: "備份檔缺少練習紀錄。" };
  }
  const data = makeBackup({
    stats: sanitizeStats(p.stats),
    history: sanitizeHistory(p.history ?? emptyHistory()),
    settings: sanitizeSettings(p.settings),
    bests: p.bests !== undefined ? sanitizeBests(p.bests) : undefined,
    wordbook: p.wordbook !== undefined ? sanitizeWordbook(p.wordbook) : undefined,
    bestCombo: p.bestCombo !== undefined ? sanitizeBestCombo(p.bestCombo) : undefined,
    rpg: p.rpg !== undefined ? sanitizeRpgState(p.rpg) : undefined,
    slowStats: p.slowStats !== undefined ? sanitizeSlowStats(p.slowStats) : undefined,
    customPhrases: p.customPhrases !== undefined ? sanitizeCustomPhrases(p.customPhrases) : undefined,
    exportedAt: typeof p.exportedAt === "string" ? p.exportedAt : new Date().toISOString(),
  });
  return { ok: true, data };
}

export type ImportMode = "sync" | "merge" | "replace";

export function applyBackup(
  current: {
    stats: SavedStats;
    history: HistoryStore;
    settings: BackupSettings;
    bests?: PersonalBests;
    wordbook?: string[];
    bestCombo?: number;
    rpg?: RpgState;
    slowStats?: SlowStats;
    customPhrases?: string[];
  },
  incoming: BackupFile,
  mode: ImportMode,
): {
  stats: SavedStats;
  history: HistoryStore;
  settings: BackupSettings;
  bests: PersonalBests;
  wordbook: string[];
  bestCombo: number;
  rpg?: RpgState;
  slowStats?: SlowStats;
  customPhrases?: string[];
} {
  const curBests = sanitizeBests(current.bests);
  const incBests = sanitizeBests(incoming.bests);
  const curWordbook = sanitizeWordbook(current.wordbook);
  const incWordbook = sanitizeWordbook(incoming.wordbook);
  const curBestCombo = sanitizeBestCombo(current.bestCombo) ?? 0;
  const incBestCombo = sanitizeBestCombo(incoming.bestCombo) ?? 0;
  const curRpg = current.rpg !== undefined ? sanitizeRpgState(current.rpg) : undefined;
  const incRpg = incoming.rpg !== undefined ? sanitizeRpgState(incoming.rpg) : undefined;
  const curSlow = current.slowStats !== undefined ? sanitizeSlowStats(current.slowStats) : undefined;
  const incSlow = incoming.slowStats !== undefined ? sanitizeSlowStats(incoming.slowStats) : undefined;
  const curPhrases = current.customPhrases !== undefined ? sanitizeCustomPhrases(current.customPhrases) : undefined;
  const incPhrases = incoming.customPhrases !== undefined ? sanitizeCustomPhrases(incoming.customPhrases) : undefined;
  if (mode === "replace") {
    return {
      stats: sanitizeStats(incoming.stats),
      history: sanitizeHistory(incoming.history),
      settings: sanitizeSettings(incoming.settings),
      bests: incBests,
      wordbook: incWordbook,
      bestCombo: incBestCombo,
      ...(incRpg !== undefined ? { rpg: incRpg } : {}),
      ...(incSlow !== undefined ? { slowStats: incSlow } : {}),
      ...(incPhrases !== undefined ? { customPhrases: incPhrases } : {}),
    };
  }
  const mergedRpg =
    curRpg && incRpg ? mergeRpgStates(curRpg, incRpg) : incRpg ?? curRpg;
  const mergedSlow =
    curSlow && incSlow ? mergeSlowStats(curSlow, incSlow) : incSlow ?? curSlow;
  const mergedPhrases =
    curPhrases && incPhrases ? mergeCustomPhrases(curPhrases, incPhrases) : incPhrases ?? curPhrases;
  if (mode === "sync") {
    const syncedHistory = syncHistory(current.history, incoming.history);
    const histTotals = sumHistoryTotals(syncedHistory);
    const curStats = sanitizeStats(current.stats);
    const incStats = sanitizeStats(incoming.stats);
    const tried = clampInt(Math.max(curStats.tried, incStats.tried, histTotals.tried));
    const ok = Math.min(tried, clampInt(Math.max(curStats.ok, incStats.ok, histTotals.ok)));
    return {
      stats: {
        ok,
        tried,
        streak: curStats.streak,
        missChars: syncCountMaps(curStats.missChars, incStats.missChars),
        missRoots: syncCountMaps(curStats.missRoots, incStats.missRoots),
      },
      history: syncedHistory,
      settings: current.settings,
      bests: mergeBests(curBests, incBests),
      wordbook: mergeWordbook(curWordbook, incWordbook),
      bestCombo: Math.max(curBestCombo, incBestCombo),
      ...(mergedRpg !== undefined ? { rpg: mergedRpg } : {}),
      ...(mergedSlow !== undefined ? { slowStats: mergedSlow } : {}),
      ...(mergedPhrases !== undefined ? { customPhrases: mergedPhrases } : {}),
    };
  }
  return {
    stats: mergeStats(current.stats, incoming.stats),
    history: mergeHistory(current.history, incoming.history),
    settings: current.settings,
    bests: mergeBests(curBests, incBests),
    wordbook: mergeWordbook(curWordbook, incWordbook),
    bestCombo: Math.max(curBestCombo, incBestCombo),
    ...(mergedRpg !== undefined ? { rpg: mergedRpg } : {}),
    ...(mergedSlow !== undefined ? { slowStats: mergedSlow } : {}),
    ...(mergedPhrases !== undefined ? { customPhrases: mergedPhrases } : {}),
  };
}

export function backupToJson(backup: BackupFile): string {
  return JSON.stringify(backup, null, 2);
}

export function backupFilename(date = localDate()): string {
  return "boshiamy-backup-" + date + ".json";
}

export function loadHistoryFromStorage(getItem: (k: string) => string | null): HistoryStore {
  try {
    const raw = getItem(HISTORY_KEY);
    if (!raw) return emptyHistory();
    return sanitizeHistory(JSON.parse(raw) as unknown);
  } catch {
    return emptyHistory();
  }
}

export function saveHistoryToStorage(setItem: (k: string, v: string) => void, history: HistoryStore): void {
  setItem(HISTORY_KEY, JSON.stringify(pruneHistory(sanitizeHistory(history))));
}

/** Trigger a JSON file download. Works in a user-gesture click on Safari / installed PWA. */
export function downloadJsonFile(filename: string, text: string, doc: Document = document): void {
  const blob = new Blob([text], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = doc.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  a.style.display = "none";
  doc.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function canShareBackupFiles(): boolean {
  try {
    const file = new File(["{}"], "boshiamy-backup.json", { type: "application/json" });
    return typeof navigator.share === "function" && (!navigator.canShare || navigator.canShare({ files: [file] }));
  } catch {
    return false;
  }
}

export async function shareBackupFile(filename: string, text: string): Promise<boolean> {
  try {
    const file = new File([text], filename, { type: "application/json" });
    if (!navigator.share) return false;
    await navigator.share({ files: [file], title: "嘸蝦米練功紀錄" });
    return true;
  } catch (e) {
    if (e && typeof e === "object" && (e as { name?: string }).name === "AbortError") return false;
    return false;
  }
}

export function clipMs(ms: number): number {
  if (!Number.isFinite(ms) || ms < 0) return 0;
  return Math.min(MAX_ITEM_MS, Math.round(ms));
}

export function practiceStreakDays(history: HistoryStore, today = localDate()): number {
  if (!isDateKey(today)) return 0;
  const todayStats = dayTotals(history.days[today], "all");
  let cur = todayStats.tried > 0 ? today : addDays(today, -1);
  let days = 0;
  for (let i = 0; i < MAX_HISTORY_DAYS; i++) {
    if (dayTotals(history.days[cur], "all").tried <= 0) break;
    days += 1;
    cur = addDays(cur, -1);
  }
  return days;
}

export type TodaySummary = {
  tried: number;
  ok: number;
  ms: number;
  goal: number;
  pct: number;
  done: boolean;
};

export function todaySummary(
  history: HistoryStore,
  today = localDate(),
  goal = DEFAULT_DAILY_GOAL,
): TodaySummary {
  const safeGoal = Math.max(1, Math.floor(Number.isFinite(goal) ? goal : DEFAULT_DAILY_GOAL));
  const stats = isDateKey(today) ? dayTotals(history.days[today], "all") : emptyMode();
  return {
    tried: stats.tried,
    ok: stats.ok,
    ms: stats.ms,
    goal: safeGoal,
    pct: Math.min(100, Math.round((stats.tried / safeGoal) * 100)),
    done: stats.tried >= safeGoal,
  };
}

// ---- Personal bests (timed challenge & article CPM) ----

export const MAX_TIMED_RECENT = 5;

export function emptyBests(): PersonalBests {
  return {
    timedBestByDiff: Object.create(null) as Record<string, TimedRecord>,
    timedRecent: [],
  };
}

function sanitizeTimedRecord(raw: unknown): TimedRecord | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Partial<TimedRecord>;
  if (typeof r.date !== "string" || !isDateKey(r.date)) return null;
  const diffNum = typeof r.diff === "number" && Number.isFinite(r.diff) ? Math.floor(r.diff) : 0;
  if (!VALID_DIFFS.has(String(diffNum))) return null;
  const tried = clampInt(r.tried);
  const score = Math.min(tried, clampInt(r.score));
  return { score, tried, diff: diffNum, date: r.date };
}

function sanitizeArticleBest(raw: unknown): ArticleBest | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Partial<ArticleBest>;
  if (typeof r.date !== "string" || !isDateKey(r.date)) return undefined;
  const cpm = clampInt(r.cpm);
  if (cpm <= 0) return undefined;
  const accRaw = typeof r.accuracy === "number" && Number.isFinite(r.accuracy) ? r.accuracy : 0;
  const accuracy = Math.max(0, Math.min(100, Math.round(accRaw)));
  return { cpm, accuracy, date: r.date };
}

function sanitizeRainBest(raw: unknown): RainBest | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Partial<RainBest>;
  if (typeof r.date !== "string" || !isDateKey(r.date)) return undefined;
  const score = clampInt(r.score);
  if (score <= 0) return undefined;
  const wave = Math.max(1, clampInt(r.wave, 1));
  const hits = clampInt(r.hits);
  return { score, wave, hits, date: r.date };
}

function isBetterRain(a: RainBest, b: RainBest): boolean {
  if (a.score !== b.score) return a.score > b.score;
  if (a.wave !== b.wave) return a.wave > b.wave;
  return a.hits > b.hits;
}

function isBetterTimed(a: TimedRecord, b: TimedRecord): boolean {
  if (a.score !== b.score) return a.score > b.score;
  const accA = a.tried > 0 ? a.score / a.tried : 0;
  const accB = b.tried > 0 ? b.score / b.tried : 0;
  return accA > accB;
}

const VALID_DAILY_TILES = new Set<DailyTile>(["fast", "ok", "miss"]);

export function calcDailyStreak(runs: Record<string, DailyRunRecord>, endDate: string): number {
  if (!isDateKey(endDate)) return 0;
  let streak = 0;
  let cur = endDate;
  while (Object.prototype.hasOwnProperty.call(runs, cur) && runs[cur]) {
    streak++;
    cur = addDays(cur, -1);
  }
  return streak;
}

export function calcActiveDailyStreak(runs: Record<string, DailyRunRecord>, today: string): number {
  if (!isDateKey(today)) return 0;
  const atToday = calcDailyStreak(runs, today);
  if (atToday > 0) return atToday;
  return calcDailyStreak(runs, addDays(today, -1));
}

export function calcMaxDailyStreak(runs: Record<string, DailyRunRecord>): number {
  const dates = Object.keys(runs).filter(isDateKey).sort();
  let best = 0;
  let cur = 0;
  let prev: string | null = null;
  for (const d of dates) {
    if (prev && addDays(prev, 1) === d) cur++;
    else cur = 1;
    if (cur > best) best = cur;
    prev = d;
  }
  return best;
}

function sanitizeDailyRun(raw: unknown, expectedDate?: string): DailyRunRecord | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const date = typeof r.date === "string" && isDateKey(r.date) ? r.date : expectedDate;
  if (!date || !isDateKey(date)) return undefined;
  if (expectedDate && date !== expectedDate) return undefined;
  if (!Array.isArray(r.tiles) || r.tiles.length === 0 || r.tiles.length > 30) return undefined;
  const tiles: DailyTile[] = [];
  for (const t of r.tiles) {
    if (typeof t === "string" && VALID_DAILY_TILES.has(t as DailyTile)) {
      tiles.push(t as DailyTile);
    } else {
      return undefined;
    }
  }
  const total = tiles.length;
  const ok = Math.min(total, clampInt(r.ok));
  const ms = clampInt(r.ms);
  const maxCombo = Math.min(total, clampInt(r.maxCombo));
  const bossOk = Boolean(r.bossOk);
  return { date, ok, total, ms, maxCombo, tiles, bossOk };
}

function pruneDailyRuns(runs: Record<string, DailyRunRecord>): Record<string, DailyRunRecord> {
  const keys = Object.keys(runs).filter(isDateKey).sort().slice(-MAX_DAILY_RUNS);
  const out = Object.create(null) as Record<string, DailyRunRecord>;
  for (const k of keys) {
    out[k] = runs[k];
  }
  return out;
}

function sanitizeDailyChallenge(raw: unknown): DailyChallengeStore | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const runsRaw = r.runs && typeof r.runs === "object" && !Array.isArray(r.runs)
    ? (r.runs as Record<string, unknown>)
    : {};
  const temp = Object.create(null) as Record<string, DailyRunRecord>;
  for (const [k, v] of Object.entries(runsRaw)) {
    if (!isSafeMapKey(k) || !isDateKey(k)) continue;
    const rec = sanitizeDailyRun(v, k);
    if (rec) temp[k] = rec;
  }
  const runs = pruneDailyRuns(temp);
  const bestStreak = Math.max(clampInt(r.bestStreak), calcMaxDailyStreak(runs));
  if (Object.keys(runs).length === 0 && bestStreak === 0) return undefined;
  return { runs, bestStreak };
}

function isBetterDailyRun(a: DailyRunRecord, b: DailyRunRecord): boolean {
  if (a.ok !== b.ok) return a.ok > b.ok;
  return a.ms < b.ms;
}

const VALID_HERO_CLASSES = new Set<FantasyHeroClass>(["knight", "mage", "barbarian", "rogue"]);
const VALID_DAILY_GRADES = new Set<ArenaDailyGrade>(["S+", "S", "A", "B", "C"]);

function sanitizeHeroWins(raw: unknown): Partial<Record<FantasyHeroClass, number>> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Partial<Record<FantasyHeroClass, number>> = Object.create(null) as Partial<Record<FantasyHeroClass, number>>;
  let any = false;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!VALID_HERO_CLASSES.has(k as FantasyHeroClass)) continue;
    const n = clampInt(v);
    if (n > 0) {
      out[k as FantasyHeroClass] = n;
      any = true;
    }
  }
  return any ? out : undefined;
}

function sanitizeUnlockedBadges(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out = Object.create(null) as Record<string, string>;
  let any = false;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!isSafeMapKey(k) || !isValidArenaBadgeId(k)) continue;
    if (typeof v === "string" && isDateKey(v)) {
      out[k] = v;
      any = true;
    }
  }
  return any ? out : undefined;
}

export function sanitizeArenaBests(raw: unknown): ArenaBestStats | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Partial<ArenaBestStats>;
  const bestKills = clampInt(r.bestKills);
  const totalKills = clampInt(r.totalKills);
  const bestCombo = clampInt(r.bestCombo);
  const bossKills = clampInt(r.bossKills);
  const bestFlags = clampInt(r.bestFlags);
  const rawTier = typeof r.bestDdaTier === "number" && Number.isFinite(r.bestDdaTier) ? Math.floor(r.bestDdaTier) : 0;
  const bestDdaTier = Math.max(0, Math.min(5, rawTier));
  const bestLevel = clampInt(r.bestLevel);
  const sessions = clampInt(r.sessions);
  const lastPlayedDate =
    typeof r.lastPlayedDate === "string" && isDateKey(r.lastPlayedDate) ? r.lastPlayedDate : undefined;
  const iaidoKills = clampInt(r.iaidoKills);
  const noHitFlags = clampInt(r.noHitFlags);
  const weakGraduated = clampInt(r.weakGraduated);
  const heroWins = sanitizeHeroWins(r.heroWins);
  const dailyClears = clampInt(r.dailyClears);
  const dailyBestGrade =
    typeof r.dailyBestGrade === "string" && VALID_DAILY_GRADES.has(r.dailyBestGrade as ArenaDailyGrade)
      ? (r.dailyBestGrade as ArenaDailyGrade)
      : undefined;
  const unlockedBadges = sanitizeUnlockedBadges(r.unlockedBadges);
  const equippedTitleId =
    typeof r.equippedTitleId === "string" &&
    isValidArenaBadgeId(r.equippedTitleId) &&
    unlockedBadges &&
    Object.prototype.hasOwnProperty.call(unlockedBadges, r.equippedTitleId)
      ? r.equippedTitleId
      : undefined;

  if (
    bestKills === 0 &&
    totalKills === 0 &&
    bestCombo === 0 &&
    bossKills === 0 &&
    bestFlags === 0 &&
    bestDdaTier === 0 &&
    bestLevel === 0 &&
    sessions === 0 &&
    iaidoKills === 0 &&
    noHitFlags === 0 &&
    weakGraduated === 0 &&
    !heroWins &&
    dailyClears === 0 &&
    !dailyBestGrade &&
    !unlockedBadges
  ) {
    return undefined;
  }
  const out: ArenaBestStats = {
    bestKills,
    totalKills,
    bestCombo,
    bossKills,
    bestFlags,
    bestDdaTier,
    bestLevel,
    sessions,
  };
  if (lastPlayedDate) out.lastPlayedDate = lastPlayedDate;
  if (iaidoKills > 0) out.iaidoKills = iaidoKills;
  if (noHitFlags > 0) out.noHitFlags = noHitFlags;
  if (weakGraduated > 0) out.weakGraduated = weakGraduated;
  if (heroWins) out.heroWins = heroWins;
  if (dailyClears > 0) out.dailyClears = dailyClears;
  if (dailyBestGrade) out.dailyBestGrade = dailyBestGrade;
  if (unlockedBadges) out.unlockedBadges = unlockedBadges;
  if (equippedTitleId) out.equippedTitleId = equippedTitleId;
  return out;
}

export function mergeArenaBests(a?: ArenaBestStats, b?: ArenaBestStats): ArenaBestStats | undefined {
  const ca = sanitizeArenaBests(a);
  const cb = sanitizeArenaBests(b);
  if (!ca) return cb;
  if (!cb) return ca;
  const heroWins = Object.create(null) as Partial<Record<FantasyHeroClass, number>>;
  let anyHero = false;
  for (const h of VALID_HERO_CLASSES) {
    const v = Math.max(ca.heroWins?.[h] ?? 0, cb.heroWins?.[h] ?? 0);
    if (v > 0) {
      heroWins[h] = v;
      anyHero = true;
    }
  }
  const unlockedBadges = Object.create(null) as Record<string, string>;
  let anyBadge = false;
  for (const src of [ca.unlockedBadges, cb.unlockedBadges]) {
    if (!src) continue;
    for (const [k, d] of Object.entries(src)) {
      if (!isValidArenaBadgeId(k) || !isDateKey(d)) continue;
      if (!unlockedBadges[k] || d < unlockedBadges[k]) {
        unlockedBadges[k] = d;
        anyBadge = true;
      }
    }
  }
  const dailyBestGrade = isBetterDailyGrade(cb.dailyBestGrade, ca.dailyBestGrade)
    ? cb.dailyBestGrade
    : ca.dailyBestGrade;
  const equippedRaw = ca.equippedTitleId ?? cb.equippedTitleId;
  const equippedTitleId =
    equippedRaw && anyBadge && Object.prototype.hasOwnProperty.call(unlockedBadges, equippedRaw)
      ? equippedRaw
      : undefined;

  const out: ArenaBestStats = {
    bestKills: Math.max(ca.bestKills, cb.bestKills),
    totalKills: Math.max(ca.totalKills, cb.totalKills),
    bestCombo: Math.max(ca.bestCombo, cb.bestCombo),
    bossKills: Math.max(ca.bossKills, cb.bossKills),
    bestFlags: Math.max(ca.bestFlags, cb.bestFlags),
    bestDdaTier: Math.max(ca.bestDdaTier, cb.bestDdaTier),
    bestLevel: Math.max(ca.bestLevel, cb.bestLevel),
    sessions: Math.max(ca.sessions, cb.sessions),
  };
  if (ca.lastPlayedDate && cb.lastPlayedDate) {
    out.lastPlayedDate = ca.lastPlayedDate >= cb.lastPlayedDate ? ca.lastPlayedDate : cb.lastPlayedDate;
  } else if (ca.lastPlayedDate || cb.lastPlayedDate) {
    out.lastPlayedDate = ca.lastPlayedDate ?? cb.lastPlayedDate;
  }
  const iaidoKills = Math.max(ca.iaidoKills ?? 0, cb.iaidoKills ?? 0);
  const noHitFlags = Math.max(ca.noHitFlags ?? 0, cb.noHitFlags ?? 0);
  const weakGraduated = Math.max(ca.weakGraduated ?? 0, cb.weakGraduated ?? 0);
  const dailyClears = Math.max(ca.dailyClears ?? 0, cb.dailyClears ?? 0);
  if (iaidoKills > 0) out.iaidoKills = iaidoKills;
  if (noHitFlags > 0) out.noHitFlags = noHitFlags;
  if (weakGraduated > 0) out.weakGraduated = weakGraduated;
  if (anyHero) out.heroWins = heroWins;
  if (dailyClears > 0) out.dailyClears = dailyClears;
  if (dailyBestGrade) out.dailyBestGrade = dailyBestGrade;
  if (anyBadge) out.unlockedBadges = unlockedBadges;
  if (equippedTitleId) out.equippedTitleId = equippedTitleId;
  return out;
}

export function sanitizeBests(raw: unknown): PersonalBests {
  const out = emptyBests();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const r = raw as Partial<PersonalBests>;
  if (r.timedBestByDiff && typeof r.timedBestByDiff === "object" && !Array.isArray(r.timedBestByDiff)) {
    for (const [k, v] of Object.entries(r.timedBestByDiff as Record<string, unknown>)) {
      if (!isSafeMapKey(k) || !VALID_DIFFS.has(k)) continue;
      const rec = sanitizeTimedRecord(v);
      if (rec && String(rec.diff) === k) out.timedBestByDiff[k] = rec;
    }
  }
  if (Array.isArray(r.timedRecent)) {
    for (const item of r.timedRecent) {
      const rec = sanitizeTimedRecord(item);
      if (rec) out.timedRecent.push(rec);
      if (out.timedRecent.length >= MAX_TIMED_RECENT) break;
    }
  }
  const art = sanitizeArticleBest(r.articleBestCpm);
  if (art) out.articleBestCpm = art;
  const rain = sanitizeRainBest(r.rainBest);
  if (rain) out.rainBest = rain;
  const daily = sanitizeDailyChallenge(r.dailyChallenge);
  if (daily) out.dailyChallenge = daily;
  const arena = sanitizeArenaBests(r.arena);
  if (arena) out.arena = arena;
  const arenaDaily = sanitizeArenaDailyStore(r.arenaDaily);
  if (arenaDaily) out.arenaDaily = arenaDaily;
  return out;
}

export function mergeBests(a: PersonalBests, b: PersonalBests): PersonalBests {
  const cleanA = sanitizeBests(a);
  const cleanB = sanitizeBests(b);
  const timedBestByDiff = Object.create(null) as Record<string, TimedRecord>;
  for (const src of [cleanA.timedBestByDiff, cleanB.timedBestByDiff]) {
    for (const [k, rec] of Object.entries(src)) {
      const prev = timedBestByDiff[k];
      if (!prev || isBetterTimed(rec, prev)) timedBestByDiff[k] = rec;
    }
  }
  const seen = new Set<string>();
  const timedRecent: TimedRecord[] = [];
  for (const rec of [...cleanA.timedRecent, ...cleanB.timedRecent]) {
    const sig = `${rec.date}|${rec.diff}|${rec.score}|${rec.tried}`;
    if (seen.has(sig)) continue;
    seen.add(sig);
    timedRecent.push(rec);
    if (timedRecent.length >= MAX_TIMED_RECENT) break;
  }
  let articleBestCpm = cleanA.articleBestCpm;
  if (cleanB.articleBestCpm && (!articleBestCpm || cleanB.articleBestCpm.cpm > articleBestCpm.cpm)) {
    articleBestCpm = cleanB.articleBestCpm;
  }
  let rainBest = cleanA.rainBest;
  if (cleanB.rainBest && (!rainBest || isBetterRain(cleanB.rainBest, rainBest))) {
    rainBest = cleanB.rainBest;
  }
  let dailyChallenge: DailyChallengeStore | undefined;
  if (cleanA.dailyChallenge || cleanB.dailyChallenge) {
    const mergedTemp = Object.create(null) as Record<string, DailyRunRecord>;
    for (const src of [cleanA.dailyChallenge?.runs, cleanB.dailyChallenge?.runs]) {
      if (!src) continue;
      for (const [k, rec] of Object.entries(src)) {
        const prev = mergedTemp[k];
        if (!prev || isBetterDailyRun(rec, prev)) mergedTemp[k] = rec;
      }
    }
    const runs = pruneDailyRuns(mergedTemp);
    const bestStreak = Math.max(
      cleanA.dailyChallenge?.bestStreak ?? 0,
      cleanB.dailyChallenge?.bestStreak ?? 0,
      calcMaxDailyStreak(runs),
    );
    if (Object.keys(runs).length > 0 || bestStreak > 0) {
      dailyChallenge = { runs, bestStreak };
    }
  }
  const arena = mergeArenaBests(cleanA.arena, cleanB.arena);
  const arenaDaily = mergeArenaDailyStores(cleanA.arenaDaily, cleanB.arenaDaily);
  const next: PersonalBests = { timedBestByDiff, timedRecent };
  if (articleBestCpm) next.articleBestCpm = articleBestCpm;
  if (rainBest) next.rainBest = rainBest;
  if (dailyChallenge) next.dailyChallenge = dailyChallenge;
  if (arena) next.arena = arena;
  if (arenaDaily) next.arenaDaily = arenaDaily;
  return next;
}

export function recordArenaProgress(
  bests: PersonalBests,
  update: {
    sessionStart?: boolean;
    killsDelta?: number;
    runKills?: number;
    combo?: number;
    bossDelta?: number;
    flags?: number;
    ddaTier?: number;
    level?: number;
    iaidoKillsDelta?: number;
    noHitFlagDelta?: number;
    weakGraduatedDelta?: number;
    heroWinClass?: FantasyHeroClass;
    dailyClearDelta?: number;
    dailyGrade?: ArenaDailyGrade;
    unlockedBadges?: Record<string, string>;
    equippedTitleId?: string | null;
    date?: string;
  },
): PersonalBests {
  const clean = sanitizeBests(bests);
  const prev = clean.arena ?? {
    bestKills: 0,
    totalKills: 0,
    bestCombo: 0,
    bossKills: 0,
    bestFlags: 0,
    bestDdaTier: 0,
    bestLevel: 0,
    sessions: 0,
  };
  const date = update.date && isDateKey(update.date) ? update.date : localDate();
  const rawTier =
    typeof update.ddaTier === "number" && Number.isFinite(update.ddaTier)
      ? Math.max(0, Math.min(5, Math.floor(update.ddaTier)))
      : 0;
  const heroWins = Object.create(null) as Partial<Record<FantasyHeroClass, number>>;
  if (prev.heroWins) {
    for (const h of VALID_HERO_CLASSES) {
      if ((prev.heroWins[h] ?? 0) > 0) heroWins[h] = prev.heroWins[h];
    }
  }
  if (update.heroWinClass && VALID_HERO_CLASSES.has(update.heroWinClass)) {
    heroWins[update.heroWinClass] = clampInt((heroWins[update.heroWinClass] ?? 0) + 1);
  }
  const unlockedBadges = Object.create(null) as Record<string, string>;
  if (prev.unlockedBadges) {
    for (const [k, d] of Object.entries(prev.unlockedBadges)) {
      if (isValidArenaBadgeId(k) && isDateKey(d)) unlockedBadges[k] = d;
    }
  }
  if (update.unlockedBadges) {
    for (const [k, d] of Object.entries(update.unlockedBadges)) {
      if (!isValidArenaBadgeId(k) || !isDateKey(d)) continue;
      if (!unlockedBadges[k] || d < unlockedBadges[k]) unlockedBadges[k] = d;
    }
  }
  const nextDailyBestGrade = isBetterDailyGrade(update.dailyGrade, prev.dailyBestGrade)
    ? update.dailyGrade
    : prev.dailyBestGrade;
  const nextEquipped =
    update.equippedTitleId === null
      ? undefined
      : update.equippedTitleId !== undefined
        ? update.equippedTitleId
        : prev.equippedTitleId;

  const nextArenaRaw: ArenaBestStats = {
    bestKills: Math.max(prev.bestKills, clampInt(update.runKills)),
    totalKills: clampInt(prev.totalKills + clampInt(update.killsDelta)),
    bestCombo: Math.max(prev.bestCombo, clampInt(update.combo)),
    bossKills: clampInt(prev.bossKills + clampInt(update.bossDelta)),
    bestFlags: Math.max(prev.bestFlags, clampInt(update.flags)),
    bestDdaTier: Math.max(prev.bestDdaTier, rawTier),
    bestLevel: Math.max(prev.bestLevel, clampInt(update.level)),
    sessions: clampInt(prev.sessions + (update.sessionStart ? 1 : 0)),
    lastPlayedDate: date,
    iaidoKills: clampInt((prev.iaidoKills ?? 0) + clampInt(update.iaidoKillsDelta)),
    noHitFlags: clampInt((prev.noHitFlags ?? 0) + clampInt(update.noHitFlagDelta)),
    weakGraduated: clampInt((prev.weakGraduated ?? 0) + clampInt(update.weakGraduatedDelta)),
    heroWins,
    dailyClears: clampInt((prev.dailyClears ?? 0) + clampInt(update.dailyClearDelta)),
    dailyBestGrade: nextDailyBestGrade,
    unlockedBadges,
    equippedTitleId: nextEquipped,
  };
  const nextArena = sanitizeArenaBests(nextArenaRaw);
  const next: PersonalBests = {
    timedBestByDiff: clean.timedBestByDiff,
    timedRecent: clean.timedRecent,
  };
  if (clean.articleBestCpm) next.articleBestCpm = clean.articleBestCpm;
  if (clean.rainBest) next.rainBest = clean.rainBest;
  if (clean.dailyChallenge) next.dailyChallenge = clean.dailyChallenge;
  if (nextArena) next.arena = nextArena;
  if (clean.arenaDaily) next.arenaDaily = clean.arenaDaily;
  return next;
}

export function recordArenaDailyProgress(
  bests: PersonalBests,
  run: ArenaDailyRun,
): { bests: PersonalBests; isNewClearToday: boolean; isBetterToday: boolean; streak: number } {
  const clean = sanitizeBests(bests);
  const res = recordArenaDailyRun(clean.arenaDaily, run);
  const next: PersonalBests = {
    timedBestByDiff: clean.timedBestByDiff,
    timedRecent: clean.timedRecent,
    arenaDaily: res.store,
  };
  if (clean.articleBestCpm) next.articleBestCpm = clean.articleBestCpm;
  if (clean.rainBest) next.rainBest = clean.rainBest;
  if (clean.dailyChallenge) next.dailyChallenge = clean.dailyChallenge;
  if (clean.arena) next.arena = clean.arena;
  return {
    bests: next,
    isNewClearToday: res.isNewClearToday,
    isBetterToday: res.isBetterToday,
    streak: res.streak,
  };
}

export function recordTimedRun(
  bests: PersonalBests,
  run: { score: number; tried: number; diff: number; date?: string },
): { bests: PersonalBests; isNewBest: boolean; prevBest: TimedRecord | null } {
  const clean = sanitizeBests(bests);
  const date = run.date && isDateKey(run.date) ? run.date : localDate();
  const diffNum = Math.floor(run.diff);
  const key = String(diffNum);
  const tried = clampInt(run.tried);
  const score = Math.min(tried, clampInt(run.score));
  const rec: TimedRecord = { score, tried, diff: diffNum, date };
  const prevBest = clean.timedBestByDiff[key] ?? null;
  const isNewBest = score > 0 && (!prevBest || isBetterTimed(rec, prevBest));
  const nextByDiff: Record<string, TimedRecord> = Object.assign(
    Object.create(null) as Record<string, TimedRecord>,
    clean.timedBestByDiff,
  );
  if (VALID_DIFFS.has(key) && isNewBest) nextByDiff[key] = rec;
  const nextRecent = VALID_DIFFS.has(key)
    ? [rec, ...clean.timedRecent].slice(0, MAX_TIMED_RECENT)
    : clean.timedRecent;
  const next: PersonalBests = { timedBestByDiff: nextByDiff, timedRecent: nextRecent };
  if (clean.articleBestCpm) next.articleBestCpm = clean.articleBestCpm;
  if (clean.rainBest) next.rainBest = clean.rainBest;
  if (clean.dailyChallenge) next.dailyChallenge = clean.dailyChallenge;
  if (clean.arena) next.arena = clean.arena;
  if (clean.arenaDaily) next.arenaDaily = clean.arenaDaily;
  return { bests: next, isNewBest, prevBest };
}

export function recordArticleRun(
  bests: PersonalBests,
  run: { cpm: number; accuracy: number; date?: string },
): { bests: PersonalBests; isNewBest: boolean; prevBest: ArticleBest | null } {
  const clean = sanitizeBests(bests);
  const prevBest = clean.articleBestCpm ?? null;
  const cpm = clampInt(run.cpm);
  const accuracy = Math.max(0, Math.min(100, Math.round(Number.isFinite(run.accuracy) ? run.accuracy : 0)));
  const date = run.date && isDateKey(run.date) ? run.date : localDate();
  if (cpm <= 0) return { bests: clean, isNewBest: false, prevBest };
  const isNewBest = !prevBest || cpm > prevBest.cpm;
  if (!isNewBest) return { bests: clean, isNewBest: false, prevBest };
  const next: PersonalBests = {
    timedBestByDiff: clean.timedBestByDiff,
    timedRecent: clean.timedRecent,
    articleBestCpm: { cpm, accuracy, date },
  };
  if (clean.rainBest) next.rainBest = clean.rainBest;
  if (clean.dailyChallenge) next.dailyChallenge = clean.dailyChallenge;
  if (clean.arena) next.arena = clean.arena;
  if (clean.arenaDaily) next.arenaDaily = clean.arenaDaily;
  return { bests: next, isNewBest: true, prevBest };
}

export function recordRainRun(
  bests: PersonalBests,
  run: { score: number; wave: number; hits: number; date?: string },
): { bests: PersonalBests; isNewBest: boolean; prevBest: RainBest | null } {
  const clean = sanitizeBests(bests);
  const prevBest = clean.rainBest ?? null;
  const score = clampInt(run.score);
  const wave = Math.max(1, clampInt(run.wave, 1));
  const hits = clampInt(run.hits);
  const date = run.date && isDateKey(run.date) ? run.date : localDate();
  if (score <= 0) return { bests: clean, isNewBest: false, prevBest };
  const rec: RainBest = { score, wave, hits, date };
  const isNewBest = !prevBest || isBetterRain(rec, prevBest);
  if (!isNewBest) return { bests: clean, isNewBest: false, prevBest };
  const next: PersonalBests = {
    timedBestByDiff: clean.timedBestByDiff,
    timedRecent: clean.timedRecent,
    rainBest: rec,
  };
  if (clean.articleBestCpm) next.articleBestCpm = clean.articleBestCpm;
  if (clean.dailyChallenge) next.dailyChallenge = clean.dailyChallenge;
  if (clean.arena) next.arena = clean.arena;
  if (clean.arenaDaily) next.arenaDaily = clean.arenaDaily;
  return { bests: next, isNewBest: true, prevBest };
}

export function recordDailyRun(
  bests: PersonalBests,
  run: DailyRunRecord,
): {
  bests: PersonalBests;
  recorded: boolean;
  alreadyDone: boolean;
  streak: number;
  bestStreak: number;
  isNewBestStreak: boolean;
} {
  const clean = sanitizeBests(bests);
  const cleanRun = sanitizeDailyRun(run);
  if (!cleanRun) {
    const existingRuns = clean.dailyChallenge?.runs ?? {};
    const prevBest = clean.dailyChallenge?.bestStreak ?? 0;
    return {
      bests: clean,
      recorded: false,
      alreadyDone: false,
      streak: isDateKey(run.date) ? calcDailyStreak(existingRuns, run.date) : 0,
      bestStreak: prevBest,
      isNewBestStreak: false,
    };
  }
  const existing = clean.dailyChallenge;
  if (existing && Object.prototype.hasOwnProperty.call(existing.runs, cleanRun.date)) {
    return {
      bests: clean,
      recorded: false,
      alreadyDone: true,
      streak: calcDailyStreak(existing.runs, cleanRun.date),
      bestStreak: existing.bestStreak,
      isNewBestStreak: false,
    };
  }
  const nextRunsRaw = Object.assign(
    Object.create(null) as Record<string, DailyRunRecord>,
    existing?.runs ?? {},
  );
  nextRunsRaw[cleanRun.date] = cleanRun;
  const nextRuns = pruneDailyRuns(nextRunsRaw);
  const streak = calcDailyStreak(nextRuns, cleanRun.date);
  const prevBest = existing?.bestStreak ?? 0;
  const bestStreak = Math.max(prevBest, streak);
  const isNewBestStreak = streak > prevBest;
  const next: PersonalBests = {
    timedBestByDiff: clean.timedBestByDiff,
    timedRecent: clean.timedRecent,
    dailyChallenge: { runs: nextRuns, bestStreak },
  };
  if (clean.articleBestCpm) next.articleBestCpm = clean.articleBestCpm;
  if (clean.rainBest) next.rainBest = clean.rainBest;
  if (clean.arena) next.arena = clean.arena;
  if (clean.arenaDaily) next.arenaDaily = clean.arenaDaily;
  return { bests: next, recorded: true, alreadyDone: false, streak, bestStreak, isNewBestStreak };
}

export function loadBestsFromStorage(getItem: (k: string) => string | null): PersonalBests {
  try {
    const raw = getItem(BESTS_KEY);
    if (!raw) return emptyBests();
    return sanitizeBests(JSON.parse(raw) as unknown);
  } catch {
    return emptyBests();
  }
}

export function saveBestsToStorage(setItem: (k: string, v: string) => void, bests: PersonalBests): void {
  setItem(BESTS_KEY, JSON.stringify(sanitizeBests(bests)));
}

// ---- History heatmap, weak items ranking, and period delta ----

export type HeatmapCell = {
  date: string;
  tried: number;
  ok: number;
  level: 0 | 1 | 2 | 3 | 4;
  future: boolean;
};

export function heatmapLevel(tried: number): 0 | 1 | 2 | 3 | 4 {
  if (tried <= 0) return 0;
  if (tried < 20) return 1;
  if (tried < 50) return 2;
  if (tried < 100) return 3;
  return 4;
}

/** Build `weeks` columns (Sun..Sat, 7 rows each) ending on the week containing `endDate`. */
export function heatmapWeeks(history: HistoryStore, endDate = localDate(), weeks = 12): HeatmapCell[][] {
  if (!isDateKey(endDate) || weeks <= 0) return [];
  const [y, m, d] = endDate.split("-").map(Number);
  const endDt = new Date(y, m - 1, d);
  const dow = endDt.getDay(); // 0 = Sun .. 6 = Sat
  const endWeekSun = addDays(endDate, -dow);
  const startSun = addDays(endWeekSun, -(weeks - 1) * 7);
  const cols: HeatmapCell[][] = [];
  for (let w = 0; w < weeks; w++) {
    const col: HeatmapCell[] = [];
    for (let r = 0; r < 7; r++) {
      const date = addDays(startSun, w * 7 + r);
      const future = date > endDate;
      const stats = future ? emptyMode() : dayTotals(history.days[date], "all");
      col.push({
        date,
        tried: stats.tried,
        ok: stats.ok,
        level: future ? 0 : heatmapLevel(stats.tried),
        future,
      });
    }
    cols.push(col);
  }
  return cols;
}

export type WeakRankItem = {
  kind: "char" | "root";
  key: string;
  glyph: string;
  sub?: string;
  count: number;
};

export function topWeakItems(
  missChars: Record<string, number>,
  missRoots: Record<string, number>,
  limit = 20,
): WeakRankItem[] {
  const items: WeakRankItem[] = [];
  for (const [k, v] of Object.entries(missChars)) {
    if (typeof v !== "number" || v <= 0) continue;
    items.push({ kind: "char", key: "char:" + k, glyph: k, count: v });
  }
  for (const [k, v] of Object.entries(missRoots)) {
    if (typeof v !== "number" || v <= 0) continue;
    const colon = k.indexOf(":");
    const keyLetter = colon > 0 ? k.slice(0, colon).toUpperCase() : "";
    const glyph = colon >= 0 ? k.slice(colon + 1) : k;
    items.push({
      kind: "root",
      key: "root:" + k,
      glyph: glyph || k,
      sub: keyLetter || undefined,
      count: v,
    });
  }
  items.sort((a, b) => (b.count !== a.count ? b.count - a.count : a.key.localeCompare(b.key)));
  return items.slice(0, Math.max(0, limit));
}

export function periodDelta(
  history: HistoryStore,
  endDate: string,
  length: number,
  mode: DrillMode | "all" = "all",
): { triedDiff: number | null; accDiffPct: number | null } {
  if (!isDateKey(endDate) || length <= 0) return { triedDiff: null, accDiffPct: null };
  const cur = rangeTotals(history, endDate, length, mode);
  const prevEnd = addDays(endDate, -length);
  const prev = rangeTotals(history, prevEnd, length, mode);
  if (prev.tried <= 0) return { triedDiff: null, accDiffPct: null };
  const triedDiff = cur.tried - prev.tried;
  const curAcc = accuracyOf(cur);
  const prevAcc = accuracyOf(prev);
  const accDiffPct =
    curAcc != null && prevAcc != null ? Math.round((curAcc - prevAcc) * 100) : null;
  return { triedDiff, accDiffPct };
}
