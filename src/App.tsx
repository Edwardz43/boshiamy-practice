import {
  Fragment,
  lazy,
  startTransition,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type JSX,
} from "react";
import { isColorMode, isGlyphFont, isGlyphSize, isThemeId, useGrokTheme, useThemeControl } from "./theme";
import { useIsMobile, useIsTouch } from "./useIsMobile";
import { OnScreenKeyboard } from "./OnScreenKeyboard";
import { BottomSheet, IconGearButton, IconSoundButton, MobileModeStrip, MobileShell, MobileTodayBar, ToggleRow } from "./MobileChrome";
import { BrandMark, DesktopThemeBar, MobileThemeSection, ModeIcon, type NavMode } from "./ThemePicker";
import {
  type BackupFile,
  type DailyRunRecord,
  type DrillMode,
  type HistoryStore,
  type ImportMode,
  type PersonalBests,
  type TimedRecord,
  BESTS_KEY,
  DAILY_GOAL_KEY,
  DAILY_GOAL_OPTIONS,
  DEFAULT_DAILY_GOAL,
  HISTORY_KEY,
  SOUND_KEY,
  applyBackup,
  clipMs,
  emptyBests,
  emptyHistory,
  getOrCreateDeviceId,
  loadBestsFromStorage,
  loadHistoryFromStorage,
  localDate,
  practiceStreakDays,
  recordArticleRun,
  recordArenaDailyProgress,
  recordArenaProgress,
  recordAttempt,
  recordDailyRun,
  recordRainRun,
  recordTimedRun,
  sanitizeDailyGoal,
  sanitizeStats,
  saveBestsToStorage,
  saveHistoryToStorage,
  todaySummary,
} from "./historyLogic";
import { playBadSound, playFanfareSound, playKeySound, playOkSound, setAudioEnabled, unlockAudio } from "./sound";
import { loadHapticOn, setHapticEnabled } from "./haptics";
import {
  BEST_COMBO_KEY,
  type ComboState,
  applyComboHit,
  createComboState,
  loadBestCombo,
  loadComboFx,
  resetCurrentCombo,
  saveBestCombo,
  saveComboFx,
} from "./comboLogic";
import { playComboBreakSound, playComboHitSound, playFeverTriggerSound } from "./comboAudio";
import { ComboHud } from "./ComboHud";
import {
  SHORT_MEMORY_GROUPS,
  SHORT_TIERS,
  type ShortGradeResult,
  type ShortMemoryGroup,
  type ShortTier,
  filterShortByTierAndGroup,
  filterShortPool,
  fullCodesOf,
  gradeShortAnswer,
  isShortCodeChar,
  shortCodesOf,
  shortHintText,
  shortMemoryRuleHint,
  shortTierTitle,
} from "./shortLogic";
import { getSimplifiedHints } from "./simplifiedLogic";
import { SimpHintBar } from "./SimpHintBar";
import { KeycapBreakdown } from "./KeycapBreakdown";
import {
  DRAW_BAGS_KEY,
  DRAW_ORDER_KEY,
  type DrawBag,
  type DrawOrder,
  createBag,
  drawFromBag,
  loadBagFromStorage,
  saveBagToStorage,
} from "./drawLogic";
import {
  ROOT_FILTER_CATS,
  type RootFilterCat,
  confusableTipForRoot,
  filterRootsByCategory,
  pickReverseChoices,
  rootFilterCatLabel,
} from "./rootFilterLogic";
import { decayMissMap, selectCharPool, selectShortPool } from "./weaknessLogic";
import {
  addWordbookChars,
  loadWordbookFromStorage,
  removeWordbookChar,
  saveWordbookToStorage,
  toggleWordbookChar,
} from "./wordbookLogic";
import {
  type BossBattleResult,
  type ChestTier,
  type EquipSlot,
  type RpgState,
  type TrainingStat,
  applyTypingHit,
  clearSessionDelta,
  createInitialRpgState,
  enhanceEquipped,
  equipItem,
  grantDailyRewardChest,
  loadRpgCapsuleVisible,
  loadRpgState,
  openChest,
  reforgeEquipped,
  salvageBulk,
  salvageItem,
  saveRpgCapsuleVisible,
  saveRpgState,
  simulateBossBattle,
  toggleEquipSkill,
  trainStat,
  upgradeForge,
  upgradeSkill,
} from "./rpgLogic";
import { RpgCapsule } from "./RpgCapsule";
import { playRpgLevelUpSound } from "./rpgAudio";
import { CHARS, CHAR_SET, type CharItem } from "./charData";
import { loadSlowStats, recordSlowSample, saveSlowStats, type SlowStats } from "./slowLogic";
import { loadCustomPhrases, sanitizeCustomPhrases, saveCustomPhrases } from "./phraseLogic";
import type { ArenaDailyRun } from "./arenaDailyLogic";
import { KB_ROWS, KEY_REPS, PUNCT, ROOTS, type RootItem } from "./rootData";

// 文章練習 is split into its own chunk; its code table (liu-table.json) loads only when the mode opens.
const ArticleMode = lazy(() => import("./ArticleMode"));
// 詞彙連打 shares the same code table; also its own chunk, loaded on first open.
const PhraseMode = lazy(() => import("./PhraseMode"));
// 查碼 shares the same code table; also its own chunk, loaded on first open.
const LookupMode = lazy(() => import("./LookupMode"));
// 紀錄（每日歷程、圖表、匯出匯入）is its own chunk, loaded on first open.
const HistoryMode = lazy(() => import("./HistoryMode"));
// 趣味館（看碼猜字等互動趣味模式統一入口）is its own chunk, loaded on first open.
const FunHub = lazy(() => import("./FunHub"));
// 冒險者遠征（輕量奇幻放置 RPG 面板）is its own chunk, loaded on first open.
const RpgModal = lazy(() => import("./RpgModal"));
// 蝦米無雙 3D（Game-First Three.js 戰鬥實驗舞台）is its own chunk so main stays fast.
const BattleArena3D = lazy(() => import("./BattleArena3D"));

const STORAGE_KEY = "boshiamy-practice-stats-v1";
const AUTO_NEXT_KEY = "boshiamy-auto-next-v2";

function loadAutoNext(fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(AUTO_NEXT_KEY);
    if (raw === "1") return true;
    if (raw === "0") return false;
  } catch {
    /* ignore quota / private mode */
  }
  return fallback;
}

function loadDailyGoal(): number {
  try {
    const raw = localStorage.getItem(DAILY_GOAL_KEY);
    if (!raw) return DEFAULT_DAILY_GOAL;
    return sanitizeDailyGoal(Number(raw)) ?? DEFAULT_DAILY_GOAL;
  } catch {
    return DEFAULT_DAILY_GOAL;
  }
}

function safeGetItem(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}

function safeSetItem(k: string, v: string): void {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* ignore quota / private mode */
  }
}

function loadDrawOrder(): DrawOrder {
  return safeGetItem(DRAW_ORDER_KEY) === "weighted" ? "weighted" : "random";
}

function loadSoundOn(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) === "1";
  } catch {
    return false;
  }
}

function isComboMilestone(n: number): boolean {
  return n === 10 || n === 25 || (n >= 50 && n % 50 === 0);
}


type SavedStats = {
  ok: number;
  tried: number;
  streak: number;
  missChars: Record<string, number>;
  missRoots: Record<string, number>;
};

function emptyStats(): SavedStats {
  return { ok: 0, tried: 0, streak: 0, missChars: {}, missRoots: {} };
}

function loadStats(): SavedStats {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyStats();
    return sanitizeStats(JSON.parse(raw) as unknown);
  } catch {
    return emptyStats();
  }
}

type Mode = "arena" | "roots" | "chars" | "short" | "phrases" | "timed" | "article" | "fun" | "lookup" | "history";
type RootDir = "forward" | "reverse";
type Diff = 100 | 300 | 600 | 1000;
const DIFFS: { v: Diff; key: string; code: string }[] = [
  { v: 100, key: "Q", code: "KeyQ" },
  { v: 300, key: "W", code: "KeyW" },
  { v: 600, key: "E", code: "KeyE" },
  { v: 1000, key: "T", code: "KeyT" },
];
type TimedPhase = "idle" | "run" | "over";
type Verdict = "idle" | "ok" | "bad";

function unique(list: string[]): string[] {
  const out: string[] = [];
  for (const x of list) {
    if (out.indexOf(x) < 0) out.push(x);
  }
  return out;
}

function up(code: string): string {
  return code.toUpperCase();
}

function fmtCodes(codes: string[]): string {
  return codes.map(up).join("／");
}


function hintOf(item: CharItem): string {
  const minL = Math.min(...item.k.map((x) => x.length));
  return unique(item.k.filter((x) => x.length === minL).map((x) => up(x[0]))).join(" 或 ");
}

function breakdown(code: string): string {
  return code
    .split("")
    .map((ch) => up(ch) + "　" + (KEY_REPS[ch] ?? "這個鍵"))
    .join("；");
}

// Frequency-weighted draw for the character modes.
// weight = sqrt(教育部字頻次): common chars tend to come earlier in each round, rare ones still appear once per round.
function charWeight(x: CharItem): number {
  return Math.sqrt(x.f);
}

function rootId(r: RootItem): string {
  return r.key + ":" + r.glyph;
}

function pct(ok: number, total: number): string {
  if (total <= 0) return "—";
  return Math.round((ok / total) * 100) + "%";
}

function topMissed(map: Record<string, number>, limit: number): { id: string; n: number }[] {
  return Object.keys(map)
    .map((id) => ({ id, n: map[id] }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || a.id.localeCompare(b.id, "zh-Hant"))
    .slice(0, limit);
}

function SegmentedControl(props: {
  value: NavMode;
  onChange: (v: NavMode) => void;
  options: { value: NavMode; label: string; kbd: string; group: "practice" | "fun" | "tools" }[];
}): JSX.Element {
  return (
    <div role="tablist" className="mode-tabs">
      {props.options.map((opt, idx) => {
        const on = opt.value === props.value;
        const prev = idx > 0 ? props.options[idx - 1] : null;
        const showDivider = prev != null && prev.group !== opt.group;
        return (
          <Fragment key={opt.value}>
            {showDivider ? <span className="mode-tabs-divider" role="separator" aria-orientation="vertical" /> : null}
            <button
              type="button"
              role="tab"
              data-testid={"mode-tab-" + opt.value}
              aria-selected={on}
              title={opt.label + "（" + opt.kbd + "）"}
              onClick={() => props.onChange(opt.value)}
              className={"mode-tab" + (on ? " is-on" : "")}
            >
              <ModeIcon mode={opt.value} />
              <span>{opt.label}</span>
            </button>
          </Fragment>
        );
      })}
    </div>
  );
}

function Pill(props: {
  label: string;
  kbd?: string;
  title?: string;
  on: boolean;
  onClick: () => void;
  disabled?: boolean;
  testId?: string;
}): JSX.Element {
  const hintTitle = props.title ?? (props.kbd ? props.label + "（" + props.kbd + "）" : undefined);
  return (
    <button
      type="button"
      data-testid={props.testId}
      aria-pressed={props.on}
      title={hintTitle}
      onClick={props.onClick}
      disabled={props.disabled}
      className={"ui-pill" + (props.on ? " is-on" : "")}
    >
      <span>{props.label}</span>
    </button>
  );
}

function ShortcutsDialog(props: { onClose: () => void }): JSX.Element {
  const theme = useGrokTheme();
  const groups: { title: string; items: { keys: string[]; label: string }[] }[] = [
    {
      title: "練習操作",
      items: [
        { keys: ["Enter", "Space"], label: "送出與下一題" },
        { keys: ["/"], label: "提示字根／首碼" },
        { keys: ["Esc"], label: "跳過此題／關閉視窗" },
        { keys: ["1–4"], label: "看按鍵認字根／看碼猜字選答" },
        { keys: ["⌥N"], label: "文章練習換一篇" },
      ],
    },
    {
      title: "切換模式",
      items: [
        { keys: ["⌥1"], label: "字根練習" },
        { keys: ["⌥7"], label: "簡碼練習" },
        { keys: ["⌥2"], label: "常用字" },
        { keys: ["⌥8"], label: "詞彙連打" },
        { keys: ["⌥4"], label: "文章練習" },
        { keys: ["⌥3"], label: "限時挑戰" },
        { keys: ["⌥9"], label: "趣味館" },
        { keys: ["⌥5"], label: "查碼" },
        { keys: ["⌥6"], label: "紀錄" },
      ],
    },
    {
      title: "工具與外觀",
      items: [
        { keys: ["⌥Q", "⌥W", "⌥E", "⌥T"], label: "切換題庫範圍／方向" },
        { keys: ["⌥R"], label: "切換複習錯字" },
        { keys: ["⌥K"], label: "開啟／收起字根表" },
        { keys: ["⌥J"], label: "開啟／收起簡碼表" },
        { keys: ["⌥Z"], label: "切換專注模式" },
        { keys: ["⌥M"], label: "開啟／關閉音效（靜音聽音樂）" },
        { keys: ["⌥A"], label: "開啟／關閉冒險者遠征" },
        { keys: ["⌥P"], label: "切換外觀主題" },
        { keys: ["?"], label: "開啟／關閉快捷鍵總表" },
      ],
    },
  ];
  return (
    <div
      className="shortcuts-overlay"
      data-testid="shortcuts-dialog"
      role="dialog"
      aria-modal="true"
      aria-label="快捷鍵總表"
      onClick={(e) => {
        if (e.target === e.currentTarget) props.onClose();
      }}
    >
      <div className="shortcuts-dialog">
        <div className="shortcuts-dialog-head">
          <h2 style={{ ...theme.font.heading3, margin: 0, fontWeight: theme.weight.semibold }}>快捷鍵總表</h2>
          <button type="button" className="ui-pill" onClick={props.onClose} aria-label="關閉快捷鍵總表">
            關閉 <kbd className="kbd">Esc</kbd>
          </button>
        </div>
        <div className="shortcuts-grid">
          {groups.map((g) => (
            <div key={g.title} className="shortcuts-group">
              <div className="shortcuts-group-title">{g.title}</div>
              <ul className="shortcuts-list">
                {g.items.map((it) => (
                  <li key={it.label} className="shortcuts-item">
                    <span className="shortcuts-item-label">{it.label}</span>
                    <span className="shortcuts-item-keys">
                      {it.keys.map((k) => (
                        <kbd key={k} className="kbd">
                          {k}
                        </kbd>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Action(props: {
  label: string;
  kbd?: string;
  onClick: () => void;
  primary?: boolean;
  disabled?: boolean;
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={props.onClick}
      disabled={props.disabled}
      className={"ui-btn" + (props.primary ? " ui-btn-primary" : "")}
    >
      <span>{props.label}</span>
      {props.kbd ? (
        <kbd className={"kbd" + (props.primary ? " kbd-on-primary" : "")}>{props.kbd}</kbd>
      ) : null}
    </button>
  );
}

function KeyboardChart(props: {
  activeKeys?: Set<string>;
  stepMap?: Map<string, number[]>;
  stepKind?: "hint" | "ok" | "bad";
  compact?: boolean;
}): JSX.Element {
  const theme = useGrokTheme();
  return (
    <div className={"kb-chart-wrap" + (props.compact ? " is-compact" : "")} data-testid="keyboard-chart">
      {KB_ROWS.map((row, i) => (
        <div
          key={i}
          className="kb-chart-row"
          style={{
            paddingLeft: i === 1 ? 10 : i === 2 ? 22 : 0,
            paddingRight: i === 1 ? 10 : i === 2 ? 22 : 0,
          }}
        >
          {row.map((k) => {
            const steps = props.stepMap?.get(k);
            const hasStep = steps != null && steps.length > 0;
            const isActive = props.activeKeys?.has(k) ?? false;
            const cls =
              "kb-chart-key" +
              (isActive ? " is-active" : "") +
              (hasStep ? " is-step is-step-" + (props.stepKind ?? "hint") : "");
            return (
              <div key={k} className={cls} data-key={k}>
                {hasStep ? (
                  <span className="kb-step-badge" data-testid={"kb-step-" + k}>
                    {steps.join("·")}
                  </span>
                ) : null}
                <div className="kb-chart-letter">{up(k)}</div>
                <div className="kb-chart-roots">{KEY_REPS[k]}</div>
              </div>
            );
          })}
        </div>
      ))}
      {props.compact ? null : (
        <div className="kb-chart-row">
          {PUNCT.map((p) => (
            <div key={p.key} className="kb-chart-key">
              <div className="kb-chart-letter">
                {p.key} {p.label}
              </div>
              <div className="kb-chart-roots">{p.note}</div>
            </div>
          ))}
        </div>
      )}
      <p style={{ ...theme.font.caption, color: theme.text.tertiary, margin: 0 }}>
        {props.compact
          ? "打字時會同步標亮按鍵；按「提示」或答完題會標出 ①②③ 拆碼順序。"
          : "字根總表來自行易官網；每鍵只列常用代表字根。逗號、句點、引號鍵主要用來打標點符號，不在字根練習裡出題。"}
      </p>
    </div>
  );
}

function ShortCodeChart(props: { items: CharItem[]; tier: ShortTier }): JSX.Element {
  const theme = useGrokTheme();
  const sorted = useMemo(() => {
    const list = props.items.slice();
    if (props.tier === "one") {
      list.sort((a, b) => (shortCodesOf(a)[0] ?? "").localeCompare(shortCodesOf(b)[0] ?? "") || a.r - b.r);
    }
    return list;
  }, [props.items, props.tier]);
  return (
    <div data-testid="short-table" style={{ display: "flex", flexDirection: "column", gap: 10, width: "100%", minWidth: 0 }}>
      <p style={{ ...theme.font.caption, color: theme.text.secondary, margin: 0 }}>
        {shortTierTitle(props.tier, sorted.length)} · 粗體為簡碼，下方為全碼
      </p>
      <div className="short-table-scroll">
        <div className="short-table-grid">
          {sorted.map((item) => {
            const sc = shortCodesOf(item).map(up).join("／");
            const fc = fullCodesOf(item).map(up).join("／");
            const ruleTag = props.tier !== "one" ? shortMemoryRuleHint(item)?.split(" · ")[0] : null;
            return (
              <div key={item.c} className="short-table-card">
                <div className="short-table-char">{item.c}</div>
                <div className="short-table-code" style={{ color: theme.text.accent }}>{sc}</div>
                {fc ? (
                  <div className="short-table-full" style={{ color: theme.text.secondary }}>{fc}</div>
                ) : null}
                {ruleTag ? (
                  <div className="short-table-rule" style={{ color: theme.text.tertiary }}>{ruleTag}</div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function App(): JSX.Element {
  const {
    theme,
    themeId,
    colorMode,
    glyphFont,
    glyphSize,
    setThemeId,
    setColorMode,
    setGlyphFont,
    setGlyphSize,
    clearPreview,
  } = useThemeControl();
  const [themeOpen, setThemeOpen] = useState<boolean>(false);
  const [zenMode, setZenMode] = useState<boolean>(false);
  const [animTick, setAnimTick] = useState<number>(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const timerRef = useRef<number | null>(null);

  const [mode, setMode] = useState<Mode>("arena");
  const [rootDir, setRootDir] = useState<RootDir>("forward");
  const [rootCat, setRootCat] = useState<RootFilterCat>("all");
  const [diff, setDiff] = useState<Diff>(100);
  const [shortTier, setShortTier] = useState<ShortTier>("one");
  const [shortGroup, setShortGroup] = useState<ShortMemoryGroup>("all");
  const [review, setReview] = useState<boolean>(false);
  const [showKb, setShowKb] = useState<boolean>(false);
  const [showShortTable, setShowShortTable] = useState<boolean>(false);
  const [showMissed, setShowMissed] = useState<boolean>(false);
  const isMobile = useIsMobile();
  const isTouch = useIsTouch();
  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [autoNext, setAutoNext] = useState<boolean>(() =>
    loadAutoNext(false),
  );
  const [dailyGoal, setDailyGoal] = useState<number>(() => loadDailyGoal());
  const [soundOn, setSoundOn] = useState<boolean>(() => loadSoundOn());
  const [hapticOn, setHapticOn] = useState<boolean>(() => loadHapticOn());
  const [comboFx, setComboFx] = useState<boolean>(() => loadComboFx());
  const [comboState, setComboState] = useState<ComboState>(() => createComboState(loadBestCombo()));
  const comboStateRef = useRef<ComboState>(comboState);
  const [comboMeta, setComboMeta] = useState<{ broken: boolean; prevCombo: number; isNewBest: boolean }>({
    broken: false,
    prevCombo: 0,
    isNewBest: false,
  });
  const comboBreakTimerRef = useRef<number | null>(null);
  const [drawOrder, setDrawOrder] = useState<DrawOrder>(() => loadDrawOrder());
  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);
  const [slowStats, setSlowStats] = useState<SlowStats>(() => loadSlowStats(safeGetItem));
  const slowStatsRef = useRef<SlowStats>(slowStats);
  slowStatsRef.current = slowStats;
  const [customPhrases, setCustomPhrases] = useState<string[]>(() => loadCustomPhrases(safeGetItem));
  const customPhrasesRef = useRef<string[]>(customPhrases);
  customPhrasesRef.current = customPhrases;
  const [rpgState, setRpgState] = useState<RpgState>(() => loadRpgState(safeGetItem));
  const rpgRef = useRef<RpgState>(rpgState);
  const [rpgCapsuleOn, setRpgCapsuleOn] = useState<boolean>(() => loadRpgCapsuleVisible(safeGetItem));
  const [showRpg, setShowRpg] = useState<boolean>(false);
  const [rpgPulse, setRpgPulse] = useState<boolean>(false);
  const rpgPulseTimerRef = useRef<number | null>(null);
  const [comboBurst, setComboBurst] = useState<{ value: number; tick: number } | null>(null);
  const comboTimerRef = useRef<number | null>(null);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const autoNextRef = useRef<number | null>(null);
  const charBag = useRef<DrawBag>(loadBagFromStorage(safeGetItem, "chars"));
  const shortBag = useRef<DrawBag>(loadBagFromStorage(safeGetItem, "short"));
  const rootBag = useRef<DrawBag>(loadBagFromStorage(safeGetItem, "roots"));
  const deviceIdRef = useRef<string>("");
  if (!deviceIdRef.current) {
    deviceIdRef.current = getOrCreateDeviceId(safeGetItem, safeSetItem);
  }
  const prevFilterRef = useRef({ rootCat, diff, shortTier, shortGroup, review, drawOrder });

  const [rootQ, setRootQ] = useState<RootItem | null>(null);
  const [choices, setChoices] = useState<RootItem[]>([]);
  const [charQ, setCharQ] = useState<CharItem | null>(null);
  const [typed, setTyped] = useState<string>("");
  const [hintOn, setHintOn] = useState<boolean>(false);
  const [verdict, setVerdict] = useState<Verdict>("idle");
  const [usedSelect, setUsedSelect] = useState<boolean>(false);
  const [shortGrade, setShortGrade] = useState<ShortGradeResult | null>(null);
  const [articleActive, setArticleActive] = useState<{ code: string; hintOn: boolean; bad: boolean; typed: string }>({
    code: "",
    hintOn: false,
    bad: false,
    typed: "",
  });
  const latestActiveRef = useRef<{ code: string; hintOn: boolean; bad: boolean; typed: string }>({
    code: "",
    hintOn: false,
    bad: false,
    typed: "",
  });
  const showKbRef = useRef<boolean>(showKb);
  showKbRef.current = showKb;
  const handleActiveChange = useCallback(
    (next: { code: string; hintOn: boolean; bad: boolean; typed: string }): void => {
      const prev = latestActiveRef.current;
      if (
        prev.code === next.code &&
        prev.hintOn === next.hintOn &&
        prev.bad === next.bad &&
        prev.typed === next.typed
      ) {
        return;
      }
      latestActiveRef.current = next;
      if (!showKbRef.current) return;
      startTransition(() => {
        setArticleActive(next);
      });
    },
    [],
  );
  useEffect(() => {
    if (showKb) {
      setArticleActive(latestActiveRef.current);
    }
  }, [showKb]);

  const saved = useMemo(() => loadStats(), []);
  const [ok, setOk] = useState<number>(saved.ok);
  const [tried, setTried] = useState<number>(saved.tried);
  const [streak, setStreak] = useState<number>(saved.streak);
  const [missChars, setMissChars] = useState<Record<string, number>>(saved.missChars);
  const [missRoots, setMissRoots] = useState<Record<string, number>>(saved.missRoots);
  const [history, setHistory] = useState<HistoryStore>(() =>
    loadHistoryFromStorage((k) => {
      try {
        return localStorage.getItem(k);
      } catch {
        return null;
      }
    }),
  );
  const [bests, setBests] = useState<PersonalBests>(() =>
    loadBestsFromStorage((k) => {
      try {
        return localStorage.getItem(k);
      } catch {
        return null;
      }
    }),
  );
  const bestsRef = useRef<PersonalBests>(bests);
  bestsRef.current = bests;
  const [wordbook, setWordbook] = useState<string[]>(() =>
    loadWordbookFromStorage((k) => {
      try {
        return localStorage.getItem(k);
      } catch {
        return null;
      }
    }),
  );
  const [wordbookPracticeTick, setWordbookPracticeTick] = useState<number>(0);
  const [graduatedBanner, setGraduatedBanner] = useState<string | null>(null);
  const [lookupPrefill, setLookupPrefill] = useState<{ text: string; tick: number }>({ text: "", tick: 0 });
  const [timedRunSummary, setTimedRunSummary] = useState<{ isNewBest: boolean; prevBest: TimedRecord | null } | null>(
    null,
  );
  const timedRecordedRef = useRef<boolean>(false);
  const qStartedAt = useRef<number>(Date.now());

  const [phase, setPhase] = useState<TimedPhase>("idle");
  const [left, setLeft] = useState<number>(60);
  const [tOk, setTOk] = useState<number>(0);
  const [tTried, setTTried] = useState<number>(0);

  const wordbookSet = useMemo(() => new Set(wordbook), [wordbook]);
  const charPrimaryCode = useMemo(() => {
    const map: Record<string, string> = Object.create(null);
    for (const item of CHARS) {
      if (!item.k.length) continue;
      let best = item.k[0];
      for (const code of item.k) {
        if (code.length < best.length) best = code;
      }
      map[item.c] = best;
    }
    return map;
  }, []);

  const pool = useMemo(
    () => selectCharPool(CHARS, diff, review, missChars),
    [diff, review, missChars],
  );

  const allShortPool = useMemo(() => filterShortPool(CHARS, "all"), []);
  const baseShortPool = useMemo(
    () => filterShortByTierAndGroup(CHARS, shortTier, shortGroup),
    [shortTier, shortGroup],
  );
  const shortGroupCounts = useMemo(() => {
    const counts = {} as Record<ShortMemoryGroup, number>;
    for (const g of SHORT_MEMORY_GROUPS) {
      counts[g.v] = shortTier === "one" ? 0 : filterShortByTierAndGroup(CHARS, shortTier, g.v).length;
    }
    return counts;
  }, [shortTier]);
  const shortPool = useMemo(
    () => selectShortPool(allShortPool, baseShortPool, review, missChars),
    [allShortPool, baseShortPool, review, missChars],
  );
  const handleArenaRecord = useCallback(
    (update: Parameters<typeof recordArenaProgress>[1]) => {
      setBests((prev) => {
        const next = recordArenaProgress(prev, update);
        bestsRef.current = next;
        return next;
      });
    },
    [],
  );
  const handleRecordSlowSample = useCallback(
    (sample: { kind: "char" | "root"; key: string; ms: number; ok: boolean; primaryCode?: string }) => {
      setSlowStats((prev) => {
        const hadSlow =
          sample.kind === "char" && Boolean(prev.chars[sample.key] && prev.chars[sample.key].slowCount > 0);
        const next = recordSlowSample(prev, sample);
        slowStatsRef.current = next;
        saveSlowStats(safeSetItem, next);
        if (hadSlow && !next.chars[sample.key]) {
          handleArenaRecord({ weakGraduatedDelta: 1 });
        }
        return next;
      });
    },
    [handleArenaRecord],
  );
  const handleUpdateCustomPhrases = useCallback((list: string[]) => {
    const clean = sanitizeCustomPhrases(list);
    customPhrasesRef.current = clean;
    setCustomPhrases(clean);
    saveCustomPhrases(safeSetItem, clean);
  }, []);
  const handleRecordArenaDaily = useCallback((run: ArenaDailyRun): number => {
    let outStreak = 1;
    setBests((prev) => {
      const res = recordArenaDailyProgress(prev, run);
      outStreak = res.streak;
      const next = recordArenaProgress(res.bests, {
        dailyClearDelta: 1,
        dailyGrade: run.grade,
        heroWinClass: run.heroClass,
        killsDelta: run.kills,
        runKills: run.kills,
        combo: run.maxCombo,
        bossDelta: run.bossCleared ? 1 : 0,
        date: run.date,
      });
      bestsRef.current = next;
      return next;
    });
    return outStreak;
  }, []);
  const handleEquipArenaTitle = useCallback((badgeId: string | null) => {
    handleArenaRecord({ equippedTitleId: badgeId });
  }, [handleArenaRecord]);
  const hasWeakShort = useMemo(
    () => allShortPool.some((x) => (missChars[x.c] ?? 0) > 0),
    [allShortPool, missChars],
  );
  const hasWeakTopChars = useMemo(
    () => CHARS.some((c) => (missChars[c.c] ?? 0) > 0),
    [missChars],
  );
  const allShortSet = useMemo(() => new Set(allShortPool.map((x) => x.c)), [allShortPool]);

  const rootCatCounts = useMemo(() => {
    const counts = {} as Record<RootFilterCat, number>;
    for (const c of ROOT_FILTER_CATS) {
      counts[c] = filterRootsByCategory(ROOTS, c).length;
    }
    return counts;
  }, []);

  const baseRootPool = useMemo(() => filterRootsByCategory(ROOTS, rootCat), [rootCat]);
  const rootPool = useMemo(() => {
    if (!review) return baseRootPool;
    return baseRootPool.filter((x) => (missRoots[rootId(x)] ?? 0) > 0);
  }, [baseRootPool, review, missRoots]);

  const poolRef = useRef(pool);
  poolRef.current = pool;
  const shortPoolRef = useRef(shortPool);
  shortPoolRef.current = shortPool;
  const rootPoolRef = useRef(rootPool);
  rootPoolRef.current = rootPool;

  const missedCharList = useMemo(() => topMissed(missChars, 8), [missChars]);
  const missedShortList = useMemo(
    () => topMissed(missChars, 200).filter((x) => allShortSet.has(x.id)).slice(0, 8),
    [missChars, allShortSet],
  );
  const missedRootList = useMemo(() => topMissed(missRoots, 8), [missRoots]);

  function focusInput(): void {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    el.select();
  }

  function clearAutoNext(): void {
    if (autoNextRef.current != null) {
      window.clearTimeout(autoNextRef.current);
      autoNextRef.current = null;
    }
  }

  function scheduleAutoNext(go: () => void): void {
    clearAutoNext();
    autoNextRef.current = window.setTimeout(() => {
      autoNextRef.current = null;
      go();
    }, 600);
  }

  function nextRoot(): void {
    clearAutoNext();
    setGraduatedBanner(null);
    setPickedId(null);
    const item = drawFromBag(rootBag.current, rootPoolRef.current, rootId);
    saveBagToStorage(safeSetItem, safeGetItem, "roots", rootBag.current);
    setRootQ(item);
    setTyped("");
    setHintOn(false);
    setVerdict("idle");
    qStartedAt.current = Date.now();
    if (item && rootDir === "reverse") {
      setChoices(pickReverseChoices(item, ROOTS, 4, Math.random, { preferConfusable: rootCat === "易混" }));
    } else {
      setChoices([]);
    }
  }

  function nextChar(): void {
    clearAutoNext();
    setGraduatedBanner(null);
    // Review mode and default random mode use plain shuffle-bag; weighted mode prioritizes frequent chars.
    const item = drawFromBag(
      charBag.current,
      poolRef.current,
      (x) => x.c,
      review || drawOrder === "random" ? undefined : { weightOf: charWeight },
    );
    saveBagToStorage(safeSetItem, safeGetItem, "chars", charBag.current);
    setCharQ(item);
    setTyped("");
    setHintOn(false);
    setVerdict("idle");
    setUsedSelect(false);
    qStartedAt.current = Date.now();
  }

  function nextShort(): void {
    clearAutoNext();
    setGraduatedBanner(null);
    // 1-key short codes, review mode, and random mode use plain shuffle-bag; higher tiers in weighted mode use charWeight.
    const item = drawFromBag(
      shortBag.current,
      shortPoolRef.current,
      (x) => x.c,
      review || shortTier === "one" || drawOrder === "random" ? undefined : { weightOf: charWeight },
    );
    saveBagToStorage(safeSetItem, safeGetItem, "short", shortBag.current);
    setCharQ(item);
    setTyped("");
    setHintOn(false);
    setVerdict("idle");
    setUsedSelect(false);
    setShortGrade(null);
    qStartedAt.current = Date.now();
  }

  useEffect(() => {
    const prev = prevFilterRef.current;
    if (prev.rootCat !== rootCat || prev.review !== review) {
      rootBag.current.ids = [];
    }
    if (prev.diff !== diff || prev.review !== review || prev.drawOrder !== drawOrder) {
      charBag.current.ids = [];
    }
    if (
      prev.shortTier !== shortTier ||
      prev.shortGroup !== shortGroup ||
      prev.review !== review ||
      prev.drawOrder !== drawOrder
    ) {
      shortBag.current.ids = [];
    }
    prevFilterRef.current = { rootCat, diff, shortTier, shortGroup, review, drawOrder };
    if (mode === "roots") nextRoot();
    else if (mode === "chars") nextChar();
    else if (mode === "short") nextShort();
    else if (phase !== "run") {
      setCharQ(null);
      setVerdict("idle");
      setTyped("");
      setShortGrade(null);
    }
    setHintOn(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, rootDir, rootCat, diff, shortTier, shortGroup, review, drawOrder]);

  useEffect(() => {
    if (isMobile || themeOpen || shortcutsOpen) return;
    if (mode === "arena" || mode === "article" || mode === "phrases" || mode === "fun" || mode === "lookup" || mode === "history") return;
    if (mode === "timed" && phase !== "run") return;
    const t = window.setTimeout(() => focusInput(), 40);
    return () => window.clearTimeout(t);
  }, [mode, rootQ, charQ, phase, rootDir, shortTier, shortGroup, verdict, isMobile, themeOpen, shortcutsOpen]);

  useEffect(() => {
    return () => {
      if (timerRef.current != null) window.clearInterval(timerRef.current);
      if (autoNextRef.current != null) window.clearTimeout(autoNextRef.current);
    };
  }, []);

  useEffect(() => {
    localStorage.setItem(AUTO_NEXT_KEY, autoNext ? "1" : "0");
  }, [autoNext]);

  useEffect(() => {
    if (isMobile || mode === "lookup" || mode === "history") {
      setZenMode(false);
    }
  }, [isMobile, mode]);

  useEffect(() => {
    try {
      localStorage.setItem(DAILY_GOAL_KEY, String(dailyGoal));
    } catch {
      /* ignore quota / private mode */
    }
  }, [dailyGoal]);

  useEffect(() => {
    setAudioEnabled(soundOn);
    try {
      localStorage.setItem(SOUND_KEY, soundOn ? "1" : "0");
    } catch {
      /* ignore quota / private mode */
    }
  }, [soundOn]);

  useEffect(() => {
    setHapticEnabled(hapticOn);
  }, [hapticOn]);

  useEffect(() => {
    if (!soundOn) return;
    const onGesture = () => unlockAudio();
    const onVisibility = () => {
      if (document.visibilityState === "visible") unlockAudio();
    };
    window.addEventListener("pointerdown", onGesture, { capture: true, passive: true });
    window.addEventListener("touchstart", onGesture, { capture: true, passive: true });
    window.addEventListener("keydown", onGesture, { capture: true, passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pointerdown", onGesture, { capture: true });
      window.removeEventListener("touchstart", onGesture, { capture: true });
      window.removeEventListener("keydown", onGesture, { capture: true });
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [soundOn]);

  useEffect(() => {
    saveComboFx(comboFx);
  }, [comboFx]);

  useEffect(() => {
    saveBestCombo(comboState.bestCombo);
  }, [comboState.bestCombo]);

  useEffect(() => {
    rpgRef.current = rpgState;
    saveRpgState(safeSetItem, rpgState);
  }, [rpgState]);

  useEffect(() => {
    saveRpgCapsuleVisible(safeSetItem, rpgCapsuleOn);
  }, [rpgCapsuleOn]);

  useEffect(() => {
    return () => {
      if (comboBreakTimerRef.current != null) window.clearTimeout(comboBreakTimerRef.current);
      if (rpgPulseTimerRef.current != null) window.clearTimeout(rpgPulseTimerRef.current);
    };
  }, []);

  useEffect(() => {
    safeSetItem(DRAW_ORDER_KEY, drawOrder);
  }, [drawOrder]);

  useEffect(() => {
    try {
      saveBestsToStorage((k, v) => localStorage.setItem(k, v), bests);
    } catch {
      /* ignore quota / private mode */
    }
  }, [bests]);

  useEffect(() => {
    try {
      saveWordbookToStorage((k, v) => localStorage.setItem(k, v), wordbook);
    } catch {
      /* ignore quota / private mode */
    }
  }, [wordbook]);

  useEffect(() => {
    return () => {
      if (comboTimerRef.current != null) window.clearTimeout(comboTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (mode === "timed" && phase === "over" && !timedRecordedRef.current) {
      timedRecordedRef.current = true;
      const res = recordTimedRun(bests, { score: tOk, tried: tTried, diff, date: localDate() });
      setBests(res.bests);
      setTimedRunSummary({ isNewBest: res.isNewBest, prevBest: res.prevBest });
      if (res.isNewBest && soundOn) playFanfareSound();
    }
  }, [mode, phase, tOk, tTried, diff, bests, soundOn]);

  useEffect(() => {
    const root = document.documentElement;
    if (isMobile) root.classList.add("mobile-practice");
    else root.classList.remove("mobile-practice");
    return () => root.classList.remove("mobile-practice");
  }, [isMobile]);

  useEffect(() => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ok, tried, streak, missChars, missRoots }),
    );
  }, [ok, tried, streak, missChars, missRoots]);

  useEffect(() => {
    try {
      saveHistoryToStorage((k, v) => localStorage.setItem(k, v), history);
    } catch {
      /* ignore quota / private mode */
    }
  }, [history]);

  function clearRecords(): void {
    if (!window.confirm("會清除累計成績、錯字紀錄，以及每天的練習歷程。確定嗎？")) return;
    setOk(0);
    setTried(0);
    setStreak(0);
    setMissChars({});
    setMissRoots({});
    setGraduatedBanner(null);
    setHistory(emptyHistory());
    setBests(emptyBests());
    setTimedRunSummary(null);
    setReview(false);
    const clearedCombo = resetCurrentCombo(comboStateRef.current, true);
    comboStateRef.current = clearedCombo;
    setComboState(clearedCombo);
    setComboMeta({ broken: false, prevCombo: 0, isNewBest: false });
    if (comboBreakTimerRef.current != null) {
      window.clearTimeout(comboBreakTimerRef.current);
      comboBreakTimerRef.current = null;
    }
    charBag.current = createBag();
    shortBag.current = createBag();
    rootBag.current = createBag();
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(HISTORY_KEY);
      localStorage.removeItem(BESTS_KEY);
      localStorage.removeItem(DRAW_BAGS_KEY);
      localStorage.removeItem(BEST_COMBO_KEY);
    } catch {
      /* ignore */
    }
  }

  function noteAttempt(kind: DrillMode, correct: boolean): void {
    const now = Date.now();
    const ms = clipMs(now - (qStartedAt.current || now));
    setHistory((h) => recordAttempt(h, kind, { tried: 1, ok: correct ? 1 : 0, ms }, localDate(), deviceIdRef.current));
    qStartedAt.current = now;
  }

  function importBackup(data: BackupFile, how: ImportMode): void {
    const next = applyBackup(
      {
        stats: { ok, tried, streak, missChars, missRoots },
        history,
        settings: {
          autoNext,
          theme: themeId,
          colorMode,
          dailyGoal,
          sound: soundOn,
          comboFx,
          drawOrder,
          glyphFont,
          glyphSize,
        },
        bests,
        wordbook,
        bestCombo: comboStateRef.current.bestCombo,
        rpg: rpgRef.current,
        slowStats: slowStatsRef.current,
        customPhrases: customPhrasesRef.current,
      },
      data,
      how,
    );
    setOk(next.stats.ok);
    setTried(next.stats.tried);
    setStreak(next.stats.streak);
    setMissChars(next.stats.missChars);
    setMissRoots(next.stats.missRoots);
    setHistory(next.history);
    setBests(next.bests);
    setWordbook(next.wordbook);
    if (next.rpg !== undefined) {
      rpgRef.current = next.rpg;
      setRpgState(next.rpg);
    }
    if (next.slowStats !== undefined) {
      slowStatsRef.current = next.slowStats;
      setSlowStats(next.slowStats);
      saveSlowStats(safeSetItem, next.slowStats);
    }
    if (next.customPhrases !== undefined) {
      customPhrasesRef.current = next.customPhrases;
      setCustomPhrases(next.customPhrases);
      saveCustomPhrases(safeSetItem, next.customPhrases);
    }
    const updatedCombo: ComboState = { ...comboStateRef.current, bestCombo: next.bestCombo };
    comboStateRef.current = updatedCombo;
    setComboState(updatedCombo);
    if (how === "replace") {
      setAutoNext(next.settings.autoNext);
      if (isThemeId(next.settings.theme)) setThemeId(next.settings.theme);
      if (isColorMode(next.settings.colorMode)) setColorMode(next.settings.colorMode);
      const g = sanitizeDailyGoal(next.settings.dailyGoal);
      if (g != null) setDailyGoal(g);
      if (typeof next.settings.sound === "boolean") setSoundOn(next.settings.sound);
      if (typeof next.settings.comboFx === "boolean") setComboFx(next.settings.comboFx);
      if (next.settings.drawOrder === "random" || next.settings.drawOrder === "weighted") {
        setDrawOrder(next.settings.drawOrder);
      }
      if (isGlyphFont(next.settings.glyphFont)) setGlyphFont(next.settings.glyphFont);
      if (isGlyphSize(next.settings.glyphSize)) setGlyphSize(next.settings.glyphSize);
      if (typeof next.settings.rpgCapsule === "boolean") setRpgCapsuleOn(next.settings.rpgCapsule);
    }
  }

  function commitRpg(next: RpgState): void {
    rpgRef.current = next;
    setRpgState(next);
  }

  function pulseRpgCapsule(): void {
    setRpgPulse(true);
    if (rpgPulseTimerRef.current != null) window.clearTimeout(rpgPulseTimerRef.current);
    rpgPulseTimerRef.current = window.setTimeout(() => {
      setRpgPulse(false);
      rpgPulseTimerRef.current = null;
    }, 520);
  }

  function triggerRpgHit(drillMode: DrillMode, opts?: { weakGraduated?: boolean }): void {
    const res = applyTypingHit(rpgRef.current, {
      mode: drillMode,
      comboTier: comboStateRef.current.tier,
      weakGraduated: opts?.weakGraduated,
    });
    commitRpg(res.state);
    if (res.event.killed || res.event.levelUps > 0 || res.event.weakChest || res.event.enteredBossDoor) {
      pulseRpgCapsule();
    }
    if (soundOn && res.event.levelUps > 0) {
      playRpgLevelUpSound();
    }
  }

  function resetComboOnly(): void {
    const next = resetCurrentCombo(comboStateRef.current);
    comboStateRef.current = next;
    setComboState(next);
    setComboMeta({ broken: false, prevCombo: 0, isNewBest: false });
    if (comboBreakTimerRef.current != null) {
      window.clearTimeout(comboBreakTimerRef.current);
      comboBreakTimerRef.current = null;
    }
  }

  function recordComboHit(correct: boolean): void {
    const res = applyComboHit(comboStateRef.current, correct);
    comboStateRef.current = res.state;
    setComboState(res.state);
    if (comboBreakTimerRef.current != null) {
      window.clearTimeout(comboBreakTimerRef.current);
      comboBreakTimerRef.current = null;
    }
    if (res.broken) {
      setComboMeta({ broken: true, prevCombo: res.prevCombo, isNewBest: false });
      comboBreakTimerRef.current = window.setTimeout(() => {
        setComboMeta((m) => ({ ...m, broken: false }));
        comboBreakTimerRef.current = null;
      }, 600);
    } else {
      setComboMeta({ broken: false, prevCombo: res.prevCombo, isNewBest: res.isNewBest });
    }
    if (!soundOn) return;
    if (comboFx) {
      if (correct) {
        if (res.enteredFever || res.milestone != null) {
          playFeverTriggerSound();
        } else {
          playComboHitSound(res.state.combo, res.state.tier);
        }
      } else if (res.broken) {
        playComboBreakSound();
      } else {
        playBadSound();
      }
    } else {
      if (correct) playOkSound();
      else playBadSound();
    }
  }

  function handleRainFinish(run: { score: number; wave: number; hits: number }): boolean {
    const res = recordRainRun(bestsRef.current, { ...run, date: localDate() });
    if (res.isNewBest) {
      bestsRef.current = res.bests;
      setBests(res.bests);
      if (soundOn) playFanfareSound();
    }
    return res.isNewBest;
  }

  function handleDailyFinish(run: DailyRunRecord): {
    recorded: boolean;
    alreadyDone: boolean;
    streak: number;
    bestStreak: number;
    isNewBestStreak: boolean;
  } {
    const res = recordDailyRun(bestsRef.current, run);
    if (res.recorded) {
      bestsRef.current = res.bests;
      setBests(res.bests);
      const chestRes = grantDailyRewardChest(rpgRef.current, run.date);
      if (chestRes.granted) {
        commitRpg(chestRes.state);
        pulseRpgCapsule();
      }
      if (soundOn) playFanfareSound();
    }
    return {
      recorded: res.recorded,
      alreadyDone: res.alreadyDone,
      streak: res.streak,
      bestStreak: res.bestStreak,
      isNewBestStreak: res.isNewBestStreak,
    };
  }

  function toggleSound(): void {
    const next = !soundOn;
    setAudioEnabled(next);
    setSoundOn(next);
    if (next) {
      unlockAudio();
      playOkSound();
    }
  }

  function cycleDailyGoal(): void {
    const idx = DAILY_GOAL_OPTIONS.indexOf(dailyGoal as (typeof DAILY_GOAL_OPTIONS)[number]);
    const next = DAILY_GOAL_OPTIONS[(idx + 1) % DAILY_GOAL_OPTIONS.length];
    setDailyGoal(next);
  }

  function startWeakReview(): void {
    const hasCurrentWeak =
      mode === "roots"
        ? Object.keys(missRoots).length > 0
        : mode === "short"
          ? hasWeakShort
          : mode === "chars"
            ? hasWeakTopChars
            : false;
    if (hasCurrentWeak) {
      if (
        mode === "roots" &&
        rootCat !== "all" &&
        !baseRootPool.some((x) => (missRoots[rootId(x)] ?? 0) > 0)
      ) {
        setRootCat("all");
      }
      setReview(true);
      return;
    }
    if (hasWeakTopChars) {
      if (mode !== "chars") resetComboOnly();
      setMode("chars");
      setShortGrade(null);
      setShowShortTable(false);
      setPhase("idle");
      setReview(true);
    } else if (Object.keys(missRoots).length > 0) {
      if (mode !== "roots") resetComboOnly();
      setMode("roots");
      if (rootCat !== "all" && !baseRootPool.some((x) => (missRoots[rootId(x)] ?? 0) > 0)) {
        setRootCat("all");
      }
      setShortGrade(null);
      setShowShortTable(false);
      setPhase("idle");
      setReview(true);
    } else if (Object.keys(missChars).length > 0) {
      try {
        localStorage.setItem("boshiamy-arena-track-v1", "weak");
      } catch {
        /* ignore storage errors */
      }
      switchMode("arena");
    }
  }

  function toggleWordbook(ch: string): void {
    setWordbook((w) => toggleWordbookChar(w, ch).next);
  }
  function addWordbookMany(chars: string[]): void {
    setWordbook((w) => addWordbookChars(w, chars).next);
  }
  function openLookupFor(text: string): void {
    const trimmed = text.trim();
    setShowSettings(false);
    setShowKb(false);
    setShowShortTable(false);
    setReview(false);
    setShortGrade(null);
    setGraduatedBanner(null);
    setPhase("idle");
    if (mode !== "lookup") resetComboOnly();
    setMode("lookup");
    if (trimmed) {
      setLookupPrefill((p) => ({ text: trimmed, tick: p.tick + 1 }));
    }
  }

  function markMissChar(ch: string): void {
    setMissChars((m) => ({ ...m, [ch]: (m[ch] ?? 0) + 1 }));
  }
  function markMissRoot(r: RootItem): void {
    const id = rootId(r);
    setMissRoots((m) => ({ ...m, [id]: (m[id] ?? 0) + 1 }));
  }
  function decayMissChar(ch: string, showGraduated = false): boolean {
    const preview = decayMissMap(missChars, ch);
    if (showGraduated && preview.graduated) {
      setGraduatedBanner("✓ 已移出弱點");
    }
    if (preview.decayed) {
      setMissChars((m) => decayMissMap(m, ch).next);
    }
    return preview.graduated;
  }
  function decayMissRoot(r: RootItem, showGraduated = false): boolean {
    const id = rootId(r);
    const preview = decayMissMap(missRoots, id);
    if (showGraduated && preview.graduated) {
      setGraduatedBanner("✓ 已移出弱點");
    }
    if (preview.decayed) {
      setMissRoots((m) => decayMissMap(m, id).next);
    }
    return preview.graduated;
  }

  function grade(correct: boolean): void {
    setAnimTick((n) => n + 1);
    setTried((n) => n + 1);
    if (correct) {
      const nextStreak = streak + 1;
      setOk((n) => n + 1);
      setStreak(nextStreak);
      setVerdict("ok");
      if (comboFx && isComboMilestone(nextStreak)) {
        setComboBurst({ value: nextStreak, tick: Date.now() });
        if (comboTimerRef.current != null) window.clearTimeout(comboTimerRef.current);
        comboTimerRef.current = window.setTimeout(() => setComboBurst(null), 1400);
      }
    } else {
      setStreak(0);
      setVerdict("bad");
    }
    recordComboHit(correct);
  }

  function submitRoot(raw: string): void {
    if (!rootQ || verdict !== "idle") return;
    const key = raw.trim().toLowerCase();
    if (!key) return;
    setGraduatedBanner(null);
    const good = key === rootQ.key;
    grade(good);
    noteAttempt("roots", good);
    if (good) {
      const graduated = decayMissRoot(rootQ, true);
      triggerRpgHit("roots", { weakGraduated: graduated });
    } else markMissRoot(rootQ);
    if (good && autoNext) scheduleAutoNext(() => nextRoot());
  }

  function submitChar(raw: string, timed: boolean): void {
    if (!charQ || verdict !== "idle") return;
    const code = raw.trim().toLowerCase();
    if (!code) return;
    setGraduatedBanner(null);
    const firsts = charQ.k;
    const extras = charQ.a ?? [];
    const goodFirst = firsts.indexOf(code) >= 0;
    const goodExtra = extras.indexOf(code) >= 0;
    const good = goodFirst || goodExtra;
    if (timed) {
      setTTried((n) => n + 1);
      if (good) setTOk((n) => n + 1);
    }
    grade(good);
    noteAttempt(timed ? "timed" : "chars", good);
    setUsedSelect(goodExtra && !goodFirst);
    if (good) {
      const graduated = decayMissChar(charQ.c, !timed);
      triggerRpgHit(timed ? "timed" : "chars", { weakGraduated: graduated });
    } else markMissChar(charQ.c);
    if (timed) {
      window.setTimeout(() => {
        setVerdict("idle");
        nextChar();
      }, good ? 450 : 900);
    } else if (good && autoNext) {
      scheduleAutoNext(() => nextChar());
    }
  }

  function submitShort(raw: string): void {
    if (!charQ || verdict !== "idle") return;
    if (!raw.trim()) return;
    setGraduatedBanner(null);
    const res = gradeShortAnswer(charQ, raw);
    grade(res.ok);
    noteAttempt("short", res.ok);
    setShortGrade(res);
    setUsedSelect(res.kind === "select");
    if (res.ok) {
      const graduated = decayMissChar(charQ.c, true);
      triggerRpgHit("short", { weakGraduated: graduated });
    } else markMissChar(charQ.c);
    if (res.ok && autoNext) {
      scheduleAutoNext(() => nextShort());
    }
  }

  function startTimed(): void {
    if (timerRef.current != null) window.clearInterval(timerRef.current);
    timedRecordedRef.current = false;
    setTimedRunSummary(null);
    setPhase("run");
    setLeft(60);
    setTOk(0);
    setTTried(0);
    setVerdict("idle");
    setTyped("");
    nextChar();
    timerRef.current = window.setInterval(() => {
      setLeft((s) => {
        if (s <= 1) {
          if (timerRef.current != null) window.clearInterval(timerRef.current);
          timerRef.current = null;
          setPhase("over");
          return 0;
        }
        return s - 1;
      });
    }, 1000);
  }

  function switchMode(v: Mode): void {
    clearAutoNext();
    if (v !== mode) resetComboOnly();
    setMode(v);
    if (v === "lookup" || v === "history") setZenMode(false);
    setReview(false);
    setShortGrade(null);
    setGraduatedBanner(null);
    if (v === "lookup") {
      setLookupPrefill((p) => (p.text ? { ...p, text: "" } : p));
    }
    if (v !== "short") setShowShortTable(false);
    setShowMissed(false);
    if (v !== "timed") setPhase("idle");
  }

  function pickChoice(ch: RootItem): void {
    if (verdict !== "idle" || !rootQ) return;
    setGraduatedBanner(null);
    setPickedId(rootId(ch));
    const good = ch.key === rootQ.key;
    grade(good);
    noteAttempt("roots", good);
    if (good) {
      const graduated = decayMissRoot(rootQ, true);
      triggerRpgHit("roots", { weakGraduated: graduated });
    } else markMissRoot(rootQ);
    if (good && autoNext) scheduleAutoNext(() => nextRoot());
  }

  function typeLetter(letter: string): void {
    if (verdict !== "idle") return;
    if (soundOn) playKeySound();
    const maxLen = mode === "roots" ? 2 : 6;
    setTyped((t) => (t + letter.toLowerCase()).slice(0, maxLen));
  }

  function deleteLetter(): void {
    if (verdict !== "idle") return;
    setTyped((t) => t.slice(0, -1));
  }

  function onEnterLike(): void {
    if (mode === "timed") {
      if (phase !== "run") startTimed();
      else submitChar(typed, true);
      return;
    }
    if (verdict !== "idle") {
      if (mode === "roots") nextRoot();
      else if (mode === "short") nextShort();
      else nextChar();
    } else if (mode === "roots" && rootDir === "forward") submitRoot(typed);
    else if (mode === "short") submitShort(typed);
    else if (mode === "chars") submitChar(typed, false);
  }

  function onSkipLike(): void {
    if (mode === "timed") {
      if (phase === "run") nextChar();
      return;
    }
    if (mode === "roots") nextRoot();
    else if (mode === "short") nextShort();
    else nextChar();
  }

  useEffect(() => {
    const h = (ev: globalThis.KeyboardEvent): void => {
      if (ev.isComposing) return;
      if (showRpg) {
        if (ev.key === "Escape" || (ev.altKey && ev.code === "KeyA")) {
          ev.preventDefault();
          setShowRpg(false);
        }
        return;
      }
      const runTimed = mode === "timed" && phase === "run";
      if (!isMobile && shortcutsOpen && ev.key === "Escape") {
        ev.preventDefault();
        setShortcutsOpen(false);
        return;
      }
      if (!isMobile && themeOpen && ev.key === "Escape") {
        ev.preventDefault();
        clearPreview();
        setThemeOpen(false);
        return;
      }
      if (isMobile && (showSettings || showKb || showShortTable) && ev.key === "Escape") {
        ev.preventDefault();
        setShowSettings(false);
        setShowKb(false);
        setShowShortTable(false);
        return;
      }
      if (ev.altKey) {
        const c = ev.code;
        if (c === "KeyA") {
          ev.preventDefault();
          setShowRpg((o) => !o);
          return;
        }
        if (c === "KeyP" && !isMobile) {
          ev.preventDefault();
          setThemeOpen((o) => {
            if (o) clearPreview();
            return !o;
          });
          return;
        }
        if (c === "KeyZ" && !isMobile) {
          if (mode !== "arena" && mode !== "lookup" && mode !== "history") {
            ev.preventDefault();
            setZenMode((z) => !z);
          }
          return;
        }
        if (c === "KeyM" && !isMobile) {
          ev.preventDefault();
          toggleSound();
          return;
        }
        let hit = true;
        if (c === "Digit0") switchMode("arena");
        else if (c === "Digit1") switchMode("roots");
        else if (c === "Digit2") switchMode("chars");
        else if (c === "Digit3") switchMode("timed");
        else if (c === "Digit4") switchMode("article");
        else if (c === "Digit5") switchMode("lookup");
        else if (c === "Digit6") switchMode("history");
        else if (c === "Digit7") switchMode("short");
        else if (c === "Digit8") switchMode("phrases");
        else if (c === "Digit9") switchMode("fun");
        else if ((mode === "arena" || mode === "article" || mode === "phrases" || mode === "fun" || mode === "lookup" || mode === "history") && c !== "KeyK") hit = false;
        else if (c === "KeyQ") {
          if (mode === "roots") setRootDir("forward");
          else if (mode === "short") {
            if (!review) setShortTier("one");
          } else if (!runTimed && !review) setDiff(100);
        } else if (c === "KeyW") {
          if (mode === "roots") setRootDir("reverse");
          else if (mode === "short") {
            if (!review) setShortTier("two100");
          } else if (!runTimed && !review) setDiff(300);
        } else if (c === "KeyE" || c === "KeyT") {
          if (mode === "roots") hit = false;
          else if (mode === "short") {
            if (!review) setShortTier(c === "KeyE" ? "two300" : "all");
          } else if (!runTimed && !review) setDiff(c === "KeyE" ? 600 : 1000);
        } else if (c === "KeyJ") {
          if (mode === "short") setShowShortTable((s) => !s);
          else hit = false;
        } else if (c === "KeyR") {
          const can =
            mode === "roots"
              ? Object.keys(missRoots).length > 0
              : mode === "short"
                ? hasWeakShort
                : hasWeakTopChars;
          if (review || can) setReview(!review);
        } else if (c === "KeyK") setShowKb((s) => !s);
        else hit = false;
        if (hit) ev.preventDefault();
        return;
      }
      if (ev.metaKey || ev.ctrlKey) return;
      if (!isMobile && ev.key === "?" && mode !== "lookup" && mode !== "arena" && !(ev.target instanceof HTMLTextAreaElement)) {
        ev.preventDefault();
        setShortcutsOpen((o) => !o);
        return;
      }
      if (!isMobile && shortcutsOpen) return;
      // 文章練習、詞彙連打、趣味館與 3D 無雙 handle their own keys; 查碼 is plain text entry (LookupMode).
      if (mode === "arena" || mode === "article" || mode === "phrases" || mode === "fun" || mode === "lookup" || mode === "history") return;
      const k = ev.key;
      if (isMobile) {
        const typing =
          (mode === "roots" && rootDir === "forward") ||
          mode === "chars" ||
          mode === "short" ||
          runTimed;
        const maxLen = mode === "roots" ? 2 : 6;
        if (typing && verdict === "idle" && /^[a-zA-Z]$/.test(k)) {
          ev.preventDefault();
          setTyped((t) => (t + k.toLowerCase()).slice(0, maxLen));
          return;
        }
        if (typing && k === "Backspace") {
          ev.preventDefault();
          setTyped((t) => t.slice(0, -1));
          return;
        }
      }
      const go = k === "Enter" || k === " ";
      if (mode === "timed") {
        if (!runTimed) {
          if (go) {
            ev.preventDefault();
            startTimed();
          }
          return;
        }
        if (go) {
          ev.preventDefault();
          submitChar(typed, true);
        } else if (k === "/") {
          ev.preventDefault();
          if (verdict === "idle") setHintOn(true);
        }
        return;
      }
      if (go) {
        ev.preventDefault();
        if (verdict !== "idle") {
          if (mode === "roots") nextRoot();
          else if (mode === "short") nextShort();
          else nextChar();
        } else if (mode === "roots" && rootDir === "forward") submitRoot(typed);
        else if (mode === "short") submitShort(typed);
        else if (mode === "chars") submitChar(typed, false);
        return;
      }
      if (k === "/") {
        ev.preventDefault();
        if (verdict === "idle") setHintOn(true);
        return;
      }
      if (k === "Escape") {
        ev.preventDefault();
        if (mode === "roots") nextRoot();
        else if (mode === "short") nextShort();
        else nextChar();
        return;
      }
      if (mode === "roots" && rootDir === "reverse" && /^[1-4]$/.test(k)) {
        const ch = choices[Number(k) - 1];
        if (ch) {
          ev.preventDefault();
          pickChoice(ch);
        }
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  const busyTimed = mode === "timed" && phase === "run";
  const todayStr = localDate();
  const todayInfo = useMemo(() => todaySummary(history, todayStr, dailyGoal), [history, todayStr, dailyGoal]);
  const streakDays = useMemo(() => practiceStreakDays(history, todayStr), [history, todayStr]);
  const weakCharsCount = useMemo(() => Object.keys(missChars).length, [missChars]);
  const weakRootsCount = useMemo(() => Object.keys(missRoots).length, [missRoots]);
  const totalWeakCount = weakCharsCount + weakRootsCount;
  const canReview =
    mode === "roots"
      ? missedRootList.length > 0
      : mode === "short"
        ? hasWeakShort
        : hasWeakTopChars;

  const activeKeys = useMemo(() => {
    const s = new Set<string>();
    const rawTyped = mode === "article" || mode === "phrases" || mode === "fun" ? articleActive.typed : typed;
    for (const ch of rawTyped.toLowerCase()) {
      if (ch >= "a" && ch <= "z") s.add(ch);
    }
    if (mode === "article" || mode === "phrases" || mode === "fun") {
      if (articleActive.bad) {
        for (const ch of articleActive.code) s.add(ch);
      } else if (articleActive.hintOn && articleActive.code[0]) {
        s.add(articleActive.code[0]);
      }
      return s;
    }
    if (verdict !== "idle") {
      if (mode === "roots" && rootQ) s.add(rootQ.key);
      else if (mode === "short" && charQ) {
        const sc = shortCodesOf(charQ)[0] ?? charQ.k[0];
        for (const ch of sc) s.add(ch);
      } else if (charQ) {
        for (const ch of charQ.k[0]) s.add(ch);
      }
    } else if (hintOn) {
      if (mode === "roots" && rootQ) s.add(rootQ.key);
      else if (mode === "short" && charQ) {
        const sc = shortCodesOf(charQ)[0] ?? charQ.k[0];
        if (sc.length >= 2 && sc[0]) s.add(sc[0]);
      } else if (charQ && charQ.k[0]?.[0]) {
        s.add(charQ.k[0][0]);
      }
    }
    return s;
  }, [typed, verdict, hintOn, mode, rootQ, charQ, articleActive]);

  const kbStepInfo = useMemo(() => {
    const map = new Map<string, number[]>();
    let kind: "hint" | "ok" | "bad" = "hint";
    let seq = "";
    if (mode === "article" || mode === "phrases" || mode === "fun") {
      if (articleActive.bad) {
        seq = articleActive.code;
        kind = "bad";
      } else if (articleActive.hintOn && articleActive.code[0]) {
        seq = articleActive.code[0];
        kind = "hint";
      }
    } else if (verdict !== "idle") {
      kind = verdict === "ok" ? "ok" : "bad";
      if (mode === "roots" && rootQ) seq = rootQ.key;
      else if (mode === "short" && charQ) seq = shortCodesOf(charQ)[0] ?? charQ.k[0];
      else if (charQ) seq = charQ.k[0];
    } else if (hintOn) {
      kind = "hint";
      if (mode === "roots" && rootQ) seq = rootQ.key;
      else if (mode === "short" && charQ) {
        const sc = shortCodesOf(charQ)[0] ?? charQ.k[0];
        if (sc.length >= 2) seq = sc[0];
      } else if (charQ && charQ.k[0]) {
        seq = charQ.k[0][0];
      }
    }
    for (let i = 0; i < seq.length; i++) {
      const ch = seq[i].toLowerCase();
      const prev = map.get(ch);
      if (prev) prev.push(i + 1);
      else map.set(ch, [i + 1]);
    }
    return { map, kind };
  }, [mode, verdict, hintOn, rootQ, charQ, articleActive]);

  const charSimpHints = useMemo(() => (charQ ? getSimplifiedHints(charQ.c) : []), [charQ]);

  let charExplain = "";
  if (charQ) {
    const shorts = charQ.k.filter((x) => x.length <= 2);
    const longs = charQ.k.filter((x) => x.length >= 3);
    if (isShortCodeChar(charQ) && longs.length > 0) {
      charExplain = "簡碼 " + fmtCodes(shorts.length ? shorts : [charQ.k[0]]) + "，全碼 " + fmtCodes(longs) + "。";
    } else if (charQ.k.length > 1) {
      charExplain = "可直接出字的碼：" + fmtCodes(charQ.k) + "。";
    } else {
      charExplain = "字碼 " + fmtCodes(charQ.k) + "。";
    }
    if (charQ.c === "天") {
      charExplain += "GNN 是常見的大根拆法，EDN（一、大、捺）在教學資料裡常被稱為容錯碼，兩者都可直接出字。";
    }
    if (usedSelect) {
      charExplain += "這個碼在碼表裡可能要選字；建議記 " + fmtCodes(charQ.k) + "，空白鍵就能直接出字。";
    }
  }

  let shortFeedbackMsg = "";
  if (shortGrade) {
    const sc = fmtCodes(shortGrade.shortCodes);
    const fc = shortGrade.fullCodes.length > 0 ? fmtCodes(shortGrade.fullCodes) : "";
    if (shortGrade.kind === "short") {
      shortFeedbackMsg = "答對了！簡碼 " + sc + (fc ? "（全碼 " + fc + "）。" : "。");
    } else if (shortGrade.kind === "full") {
      shortFeedbackMsg = "這是全碼！這題練簡碼，請記簡碼 " + sc + (fc ? "（全碼 " + fc + "）。" : "。");
    } else if (shortGrade.kind === "select") {
      shortFeedbackMsg =
        "這個碼要選字；簡碼請打 " + sc + (fc ? "（全碼 " + fc + "）" : "") + "，空白鍵就能直接出字。";
    } else {
      shortFeedbackMsg = "不對。簡碼 " + sc + (fc ? "，全碼 " + fc + "。" : "。");
    }
  }

  const curTimedBest = bests.timedBestByDiff[String(diff)] ?? null;
  const isRootCatEmpty =
    mode === "roots" && review && rootCat !== "all" && !rootQ && rootPool.length === 0;
  const isReviewCleared =
    review &&
    !isRootCatEmpty &&
    ((mode === "roots" && !rootQ && rootPool.length === 0) ||
      (mode === "short" && !charQ && shortPool.length === 0) ||
      (mode === "chars" && !charQ && pool.length === 0));
  const graduatedBadgeEl =
    verdict === "ok" && graduatedBanner ? (
      <span className="weak-graduated-badge" data-testid="weak-graduated-badge">
        {graduatedBanner}
      </span>
    ) : null;
  const renderDrillActions = (ch: string): JSX.Element => {
    const starred = wordbookSet.has(ch);
    return (
      <div className="drill-feedback-actions">
        <button
          type="button"
          className={"lookup-star-btn" + (starred ? " is-starred" : "")}
          data-testid="drill-star-btn"
          data-char={ch}
          aria-pressed={starred}
          onClick={() => toggleWordbook(ch)}
        >
          {starred ? "★ 已收藏" : "☆ 生字本"}
        </button>
        <button
          type="button"
          className="lookup-copy-btn"
          data-testid="drill-lookup-btn"
          data-char={ch}
          onClick={() => openLookupFor(ch)}
        >
          查碼
        </button>
      </div>
    );
  };
  const rootCatEmptyEl = (
    <div className="review-cleared-state" data-testid="root-cat-empty">
      <p style={{ ...theme.font.body1, color: theme.text.secondary, fontWeight: theme.weight.semibold, margin: 0 }}>
        「{rootCat}」分類目前沒有待複習的弱點字根。
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
        <button
          type="button"
          className="ui-btn ui-btn-primary"
          data-testid="root-cat-reset-all"
          onClick={() => setRootCat("all")}
        >
          切換回全部
        </button>
        <button
          type="button"
          className="ui-btn"
          data-testid="root-cat-exit-review"
          onClick={() => setReview(false)}
        >
          退出複習錯字
        </button>
      </div>
    </div>
  );
  const reviewClearedEl = (
    <div className="review-cleared-state" data-testid="review-cleared-state">
      <p style={{ ...theme.font.body1, color: theme.text.success, fontWeight: theme.weight.semibold, margin: 0 }}>
        弱點已全部複習完成！
      </p>
      <button
        type="button"
        className="ui-btn ui-btn-primary"
        data-testid="review-back-normal-btn"
        onClick={() => setReview(false)}
      >
        回到一般練習
      </button>
    </div>
  );
  const comboToastEl = comboBurst ? (
    <div key={comboBurst.tick} className="combo-toast" data-testid="combo-toast" role="status" aria-live="polite">
      🔥 {comboBurst.value} 連對！
    </div>
  ) : null;
  const isFever = comboFx && comboState.tier === "fever";
  const desktopComboHudEl =
    mode === "history" ? null : (
      <ComboHud
        combo={comboState.combo}
        tier={comboState.tier}
        feverProgress={comboState.feverProgress}
        isNewBest={comboMeta.isNewBest}
        broken={comboMeta.broken}
        prevCombo={comboMeta.prevCombo}
        visible={comboFx}
      />
    );
  const mobileComboHudEl =
    mode === "history" ? null : (
      <ComboHud
        combo={comboState.combo}
        tier={comboState.tier}
        feverProgress={comboState.feverProgress}
        isNewBest={comboMeta.isNewBest}
        broken={comboMeta.broken}
        prevCombo={comboMeta.prevCombo}
        compact
        visible={comboFx}
      />
    );

  if (isMobile) {
    const qaAnswer =
      mode === "roots" && rootQ
        ? rootDir === "reverse"
          ? rootQ.glyph
          : rootQ.key
        : mode === "short" && charQ
          ? shortCodesOf(charQ)[0] ?? charQ.k[0]
          : charQ
            ? charQ.k[0]
            : "";
    const showRootsOnKeys = hintOn || verdict !== "idle";
    const typingMode =
      (mode === "roots" && rootDir === "forward") ||
      mode === "chars" ||
      mode === "short" ||
      (mode === "timed" && phase === "run");
    const submitLabel = verdict !== "idle" || (mode === "timed" && phase !== "run") ? "下一題" : "送出";
    const timedStartLabel = phase === "over" ? "再來一次" : "開始挑戰";
    const submitDisabled =
      verdict === "idle" && typingMode && typed.trim() === "" && !(mode === "timed" && phase !== "run");

    const mobileRpgCapsuleEl = (
      <>
        {rpgCapsuleOn ? (
          <RpgCapsule state={rpgState} compact pulse={rpgPulse} onClick={() => setShowRpg(true)} />
        ) : null}
        <IconSoundButton theme={theme} on={soundOn} onClick={toggleSound} />
      </>
    );

    const rpgModalEl = showRpg ? (
      <Suspense fallback={null}>
        <RpgModal
          state={rpgState}
          soundOn={soundOn}
          onToggleSound={toggleSound}
          onClose={() => setShowRpg(false)}
          onDismissSession={() => commitRpg(clearSessionDelta(rpgRef.current))}
          onOpenChest={(tier: ChestTier) => {
            const res = openChest(rpgRef.current, tier);
            if (res.ok) commitRpg(res.state);
            return { ok: res.ok, error: res.error, item: res.item, gold: res.gold, dust: res.dust };
          }}
          onEquipItem={(id: string) => commitRpg(equipItem(rpgRef.current, id))}
          onEnhanceSlot={(slot: EquipSlot) => {
            const res = enhanceEquipped(rpgRef.current, slot);
            if (res.ok) commitRpg(res.state);
            return { ok: res.ok, error: res.error };
          }}
          onReforgeSlot={(slot: EquipSlot) => {
            const res = reforgeEquipped(rpgRef.current, slot);
            if (res.ok) commitRpg(res.state);
            return { ok: res.ok, error: res.error };
          }}
          onUpgradeForge={() => {
            const res = upgradeForge(rpgRef.current);
            if (res.ok) commitRpg(res.state);
            return { ok: res.ok, error: res.error };
          }}
          onTrainStat={(stat: TrainingStat) => {
            const res = trainStat(rpgRef.current, stat);
            if (res.ok) commitRpg(res.state);
            return { ok: res.ok, error: res.error };
          }}
          onSalvageItem={(id: string) => {
            const res = salvageItem(rpgRef.current, id);
            if (res.ok) commitRpg(res.state);
            return { ok: res.ok, dust: res.dust, gold: res.gold };
          }}
          onSalvageBulk={(maxRarity: "common" | "uncommon" | "rare") => {
            const res = salvageBulk(rpgRef.current, maxRarity);
            if (res.count > 0) commitRpg(res.state);
            return { count: res.count, dust: res.dust, gold: res.gold };
          }}
          onUpgradeSkill={(skillId) => {
            const res = upgradeSkill(rpgRef.current, skillId);
            if (res.ok) commitRpg(res.state);
            return { ok: res.ok, error: res.error };
          }}
          onToggleSkill={(skillId) => {
            const res = toggleEquipSkill(rpgRef.current, skillId);
            if (res.ok) commitRpg(res.state);
            return { ok: res.ok, error: res.error };
          }}
          onChallengeBoss={(): BossBattleResult => {
            const res = simulateBossBattle(rpgRef.current, "auto");
            commitRpg(res.state);
            pulseRpgCapsule();
            return res.result;
          }}
          onResetRpg={() => commitRpg(createInitialRpgState())}
        />
      </Suspense>
    ) : null;

    const header = (
      <header className="mobile-header">
        <div className="mobile-header-text">
          <div className="mobile-brand-row">
            <BrandMark size={26} />
            <h1 style={{ fontWeight: theme.weight.semibold }}>無蝦米練功房</h1>
          </div>
          <div className="mobile-header-stats">
            {mode === "timed" && phase === "run"
              ? "剩餘 " + left + " 秒 · 已答對 " + tOk
              : (streak >= 3 ? "🔥 " : "") + "連對 " + streak + " · 正確率 " + pct(ok, tried) + " · " + ok + " / " + tried}
          </div>
        </div>
        {mobileRpgCapsuleEl}
        <IconGearButton theme={theme} onClick={() => setShowSettings(true)} />
      </header>
    );

    const typedBox = (
      <div
        className={"mobile-typed" + (typed ? "" : " is-empty")}
        style={{
          borderColor: verdict === "ok" ? theme.text.success : verdict === "bad" ? theme.text.danger : undefined,
          background: verdict === "ok" ? theme.fill.successSoft : verdict === "bad" ? theme.fill.dangerSoft : undefined,
        }}
        aria-label={mode === "roots" ? "字根對應按鍵" : "嘸蝦米字碼"}
        data-testid="typed-display"
      >
        {typed ? up(typed) : isTouch ? "點下面鍵盤輸入" : "直接打字輸入"}
      </div>
    );

    const glyphAnimCls = (extra?: string): string =>
      "mobile-glyph" + (verdict === "ok" ? " flash-ok" : verdict === "bad" ? " flash-bad" : "") + (extra ? " " + extra : "");

    let stageInner: JSX.Element;
    if (isRootCatEmpty) {
      stageInner = <div className="mobile-q">{rootCatEmptyEl}</div>;
    } else if (isReviewCleared) {
      stageInner = <div className="mobile-q">{reviewClearedEl}</div>;
    } else if (mode === "roots" && rootQ && rootDir === "forward") {
      stageInner = (
        <div className="mobile-q">
          <p className={"mobile-caption" + (review ? " is-review" : "")} data-review={review ? "true" : undefined}>
            {review ? `複習弱點（剩 ${rootPool.length} 個字根）· ${rootQ.cat}` : rootQ.cat}
          </p>
          <div key={verdict === "idle" ? "idle" : "v-" + animTick} className={glyphAnimCls()}>
            {rootQ.glyph}
          </div>
          {typedBox}
          {hintOn || verdict !== "idle" ? (
            <>
              <p className="mobile-msg" style={{ color: theme.text.secondary }}>
                {rootQ.memo}
              </p>
              {confusableTipForRoot(rootQ.key, rootQ.glyph) ? (
                <p
                  className="mobile-msg"
                  data-testid="root-confusable-tip"
                  style={{ color: theme.text.accent, fontSize: 12 }}
                >
                  ⚠️ {confusableTipForRoot(rootQ.key, rootQ.glyph)}
                </p>
              ) : null}
            </>
          ) : (
            <p className="mobile-caption">打出對應的英文鍵，按送出才會判斷。</p>
          )}
          {verdict === "ok" ? (
            <div style={{ textAlign: "center" }}>
              <p className="mobile-msg" style={{ color: theme.text.success, fontWeight: theme.weight.semibold }}>
                答對了，{rootQ.glyph} 就是 {up(rootQ.key)} 鍵。
              </p>
              {graduatedBadgeEl}
            </div>
          ) : null}
          {verdict === "bad" ? (
            <p className="mobile-msg" style={{ color: theme.text.danger, fontWeight: theme.weight.semibold }}>
              不對。正確答案是 {up(rootQ.key)} 鍵（{KEY_REPS[rootQ.key]}）。
            </p>
          ) : null}
        </div>
      );
    } else if (mode === "roots" && rootQ && rootDir === "reverse") {
      stageInner = (
        <div className="mobile-q">
          <p className={"mobile-caption" + (review ? " is-review" : "")} data-review={review ? "true" : undefined}>
            {review ? `複習弱點（剩 ${rootPool.length} 個字根）· 看按鍵認字根` : "這個鍵的字根是哪一個？"}
          </p>
          <div
            key={verdict === "idle" ? "idle" : "v-" + animTick}
            className={glyphAnimCls("is-reverse")}
            style={{ color: theme.text.accent }}
          >
            {up(rootQ.key)}
          </div>
          <div className="choice-grid">
            {choices.map((ch, i) => {
              const id = rootId(ch);
              const correct = verdict !== "idle" && ch.key === rootQ.key;
              const wrong = verdict === "bad" && pickedId === id && !correct;
              return (
                <button
                  key={id + ch.cat}
                  type="button"
                  className={"choice-btn" + (correct ? " is-correct" : "") + (wrong ? " is-wrong" : "")}
                  disabled={verdict !== "idle"}
                  onClick={() => pickChoice(ch)}
                >
                  <span className="choice-num">{i + 1}</span>
                  {ch.glyph}
                </button>
              );
            })}
          </div>
          {hintOn && verdict === "idle" ? (
            <p className="mobile-msg" style={{ color: theme.text.secondary }}>
              這個鍵的代表字根：{KEY_REPS[rootQ.key]}
            </p>
          ) : null}
          {verdict === "ok" ? (
            <div style={{ textAlign: "center" }}>
              <p className="mobile-msg" style={{ color: theme.text.success, fontWeight: theme.weight.semibold }}>
                答對了。
              </p>
              {confusableTipForRoot(rootQ.key, rootQ.glyph) ? (
                <p
                  className="mobile-msg"
                  data-testid="root-confusable-tip"
                  style={{ color: theme.text.accent, fontSize: 12 }}
                >
                  ⚠️ {confusableTipForRoot(rootQ.key, rootQ.glyph)}
                </p>
              ) : null}
              {graduatedBadgeEl}
            </div>
          ) : null}
          {verdict === "bad" ? (
            <div style={{ textAlign: "center" }}>
              <p className="mobile-msg" style={{ color: theme.text.danger, fontWeight: theme.weight.semibold }}>
                不對。{up(rootQ.key)} 鍵的字根是 {KEY_REPS[rootQ.key]} （此題正解 {rootQ.glyph}）。
              </p>
              {confusableTipForRoot(rootQ.key, rootQ.glyph) ? (
                <p
                  className="mobile-msg"
                  data-testid="root-confusable-tip"
                  style={{ color: theme.text.accent, fontSize: 12 }}
                >
                  ⚠️ {confusableTipForRoot(rootQ.key, rootQ.glyph)}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      );
    } else if (mode === "chars" && charQ) {
      stageInner = (
        <div className="mobile-q">
          <p className={"mobile-caption" + (review ? " is-review" : "")} data-review={review ? "true" : undefined}>
            {review
              ? `複習弱點（全部範圍・剩 ${pool.length} 字）· 教育部字頻第 ${charQ.r} 字`
              : `教育部字頻第 ${charQ.r} 字`}
          </p>
          <div key={verdict === "idle" ? "idle" : "v-" + animTick} className={glyphAnimCls()}>
            {charQ.c}
          </div>
          {typedBox}
          {hintOn && verdict === "idle" ? (
            <p className="mobile-msg" style={{ color: theme.text.accent, fontWeight: theme.weight.semibold }}>
              第一碼是 {hintOf(charQ)}
            </p>
          ) : verdict === "idle" ? (
            <p className="mobile-caption">輸入字碼後按送出。有簡碼先記簡碼，全碼也算對。</p>
          ) : null}
          {verdict === "ok" ? (
            <div style={{ textAlign: "center" }}>
              <p className="mobile-msg" style={{ color: theme.text.success, fontWeight: theme.weight.semibold }}>
                答對了。{charExplain}
                <br />
                <span style={{ color: theme.text.secondary, fontWeight: theme.weight.regular, fontSize: 12 }}>
                  字根：{breakdown(charQ.k[0])}
                </span>
              </p>
              {graduatedBadgeEl}
              <KeycapBreakdown
                code={charQ.k[0]}
                verdict="ok"
                reps={KEY_REPS}
                compact
              />
              <SimpHintBar hints={charSimpHints} reps={KEY_REPS} shownCodes={[charQ.k[0]]} compact />
              {renderDrillActions(charQ.c)}
            </div>
          ) : null}
          {verdict === "bad" ? (
            <div style={{ textAlign: "center" }}>
              <p className="mobile-msg" style={{ color: theme.text.danger, fontWeight: theme.weight.semibold }}>
                不對。{charExplain}
                <br />
                <span style={{ color: theme.text.secondary, fontWeight: theme.weight.regular, fontSize: 12 }}>
                  字根：{breakdown(charQ.k[0])}
                  {charQ.k[1] ? " 　另一碼：" + breakdown(charQ.k.find((x) => x.length >= 3) ?? charQ.k[1]) : ""}
                </span>
              </p>
              <KeycapBreakdown
                code={charQ.k[0]}
                altCode={charQ.k[1] ? (charQ.k.find((x) => x.length >= 3) ?? charQ.k[1]) : undefined}
                altLabel="另一碼"
                typedCode={typed}
                verdict="bad"
                reps={KEY_REPS}
                compact
              />
              <SimpHintBar
                hints={charSimpHints}
                reps={KEY_REPS}
                shownCodes={[
                  charQ.k[0],
                  ...(charQ.k[1] ? [charQ.k.find((x) => x.length >= 3) ?? charQ.k[1]] : []),
                ]}
                compact
              />
              {renderDrillActions(charQ.c)}
            </div>
          ) : null}
        </div>
      );
    } else if (mode === "short" && charQ) {
      const sc0 = shortCodesOf(charQ)[0] ?? charQ.k[0];
      const fc0 = fullCodesOf(charQ)[0];
      stageInner = (
        <div className="mobile-q" data-testid="short-stage">
          <p className={"mobile-caption" + (review ? " is-review" : "")} data-review={review ? "true" : undefined}>
            {review
              ? `複習弱點（全部簡碼・剩 ${shortPool.length} 字）· 教育部字頻第 ${charQ.r} 字`
              : `${shortTierTitle(shortTier, shortPool.length)} · 教育部字頻第 ${charQ.r} 字`}
          </p>
          <div
            key={verdict === "idle" ? "idle" : "v-" + animTick}
            className={glyphAnimCls()}
            data-testid="short-glyph"
          >
            {charQ.c}
          </div>
          {typedBox}
          {hintOn && verdict === "idle" ? (
            <p
              className="mobile-msg"
              data-testid="short-hint"
              style={{ color: theme.text.accent, fontWeight: theme.weight.semibold }}
            >
              {shortHintText(charQ, KEY_REPS)}
            </p>
          ) : verdict === "idle" ? (
            <p className="mobile-caption">這題只收簡碼（1～2 鍵）；如果不小心打出全碼，系統會提醒你簡碼。</p>
          ) : null}
          {verdict !== "idle" && shortGrade ? (
            <div data-testid="short-feedback" style={{ textAlign: "center" }}>
              <p
                className="mobile-msg"
                style={{
                  color: verdict === "ok" ? theme.text.success : theme.text.danger,
                  fontWeight: theme.weight.semibold,
                }}
              >
                {shortFeedbackMsg}
                <br />
                <span style={{ color: theme.text.secondary, fontWeight: theme.weight.regular, fontSize: 12 }}>
                  簡碼字根：{breakdown(sc0)}
                  {!shortGrade.ok && fc0 ? " 　全碼字根：" + breakdown(fc0) : ""}
                </span>
                {shortMemoryRuleHint(charQ) ? (
                  <>
                    <br />
                    <span
                      data-testid="short-rule-hint"
                      style={{ color: theme.text.accent, fontWeight: theme.weight.medium, fontSize: 12 }}
                    >
                      記憶法：{shortMemoryRuleHint(charQ)}
                    </span>
                  </>
                ) : null}
              </p>
              {graduatedBadgeEl}
              <KeycapBreakdown
                code={sc0}
                altCode={!shortGrade.ok && fc0 ? fc0 : undefined}
                altLabel="全碼"
                typedCode={typed}
                verdict={verdict === "ok" ? "ok" : "bad"}
                reps={KEY_REPS}
                label={verdict === "ok" ? "簡碼" : "簡碼正解"}
                compact
              />
              <SimpHintBar
                hints={charSimpHints}
                reps={KEY_REPS}
                shownCodes={!shortGrade.ok && fc0 ? [sc0, fc0] : [sc0]}
                compact
              />
              {renderDrillActions(charQ.c)}
            </div>
          ) : null}
        </div>
      );
    } else if (mode === "timed") {
      if (phase === "idle") {
        stageInner = (
          <div className="mobile-q">
            <p className="mobile-msg" style={{ color: theme.text.secondary }}>
              60 秒限時，練教育部字頻前 {diff} 字。結束會看得分、正確率和每分鐘字數。
            </p>
            {curTimedBest ? (
              <div className="timed-best-badge" data-testid="timed-best-badge">
                🏆 個人最佳（前 {diff} 字）：{curTimedBest.score} 字／分（正確率 {pct(curTimedBest.score, curTimedBest.tried)}）
              </div>
            ) : null}
          </div>
        );
      } else if (phase === "run" && charQ) {
        stageInner = (
          <div className="mobile-q">
            <div className="timed-bar-track" style={{ maxWidth: 240 }} aria-hidden="true">
              <div
                className={"timed-bar-fill" + (left <= 10 ? " is-urgent" : "")}
                style={{ width: Math.max(0, Math.min(100, (left / 60) * 100)) + "%" }}
              />
            </div>
            <div key={verdict === "idle" ? "idle" : "v-" + animTick} className={glyphAnimCls()}>
              {charQ.c}
            </div>
            {typedBox}
            {hintOn && verdict === "idle" ? (
              <p className="mobile-msg" style={{ color: theme.text.accent }}>第一碼是 {hintOf(charQ)}</p>
            ) : null}
            {verdict === "ok" ? (
              <p className="mobile-msg" style={{ color: theme.text.success }}>{charExplain}</p>
            ) : null}
            {verdict === "bad" ? (
              <p className="mobile-msg" style={{ color: theme.text.danger }}>
                {charExplain}字根：{breakdown(charQ.k[0])}
              </p>
            ) : null}
          </div>
        );
      } else {
        stageInner = (
          <div className="mobile-q timed-result-card" data-testid="timed-result">
            <div className="timed-result-head">
              {timedRunSummary?.isNewBest ? (
                <span className="timed-new-best-badge" data-testid="timed-new-best">
                  🏆 破個人紀錄！
                </span>
              ) : null}
              <h2 style={{ ...theme.font.heading2, margin: 0, fontWeight: theme.weight.semibold }}>時間到！</h2>
            </div>
            <p className="mobile-msg">
              得分 {tOk} ，正確率 {pct(tOk, tTried)} ，{tOk} 字／分。
            </p>
            <div className="timed-result-grid">
              <div className="timed-result-stat">
                <span className="timed-result-label">得分</span>
                <span className="timed-result-val">{tOk} 字/分</span>
              </div>
              <div className="timed-result-stat">
                <span className="timed-result-label">正確率</span>
                <span className="timed-result-val">{pct(tOk, tTried)}</span>
              </div>
              <div className="timed-result-stat">
                <span className="timed-result-label">個人最佳</span>
                <span className="timed-result-val">
                  {curTimedBest ? curTimedBest.score + " 字/分" : "—"}
                </span>
              </div>
            </div>
            {bests.timedRecent.length > 0 ? (
              <div className="timed-recent-list">
                {bests.timedRecent.slice(0, 5).map((r, i) => (
                  <span key={r.date + "-" + i} className="timed-recent-chip">
                    {r.date.slice(5)} · 前{r.diff} · {r.score} 字/分
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        );
      }
    } else {
      stageInner = (
        <div className="mobile-q">
          <p className="mobile-msg" style={{ color: theme.text.secondary }}>
            {mode === "roots" ? "目前沒有可練的字根。" : "目前沒有可練的字。"}
          </p>
        </div>
      );
    }

    const settingsSheet = showSettings ? (
      <BottomSheet
        theme={theme}
        title="設定"
        onClose={() => setShowSettings(false)}
        testId="settings-sheet"
      >
        <div className="settings-block">
          <p className="settings-label">練習模式</p>
          <div className="settings-seg settings-seg-9">
            {([
              ["roots", "字根練習"],
              ["short", "簡碼練習"],
              ["chars", "常用字"],
              ["phrases", "詞彙連打"],
              ["article", "文章練習"],
              ["timed", "限時挑戰"],
              ["fun", "趣味館"],
              ["lookup", "查碼"],
              ["history", "紀錄"],
            ] as [Mode, string][]).map(([v, label]) => (
              <button
                key={v}
                type="button"
                className={"settings-chip" + (mode === v ? " is-on" : "")}
                onClick={() => switchMode(v)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="settings-block">
          <p className="settings-label">每日目標</p>
          <div className="settings-seg settings-seg-4">
            {DAILY_GOAL_OPTIONS.map((g) => (
              <button
                key={g}
                type="button"
                data-testid={"mobile-goal-" + g}
                className={"settings-chip" + (dailyGoal === g ? " is-on" : "")}
                onClick={() => setDailyGoal(g)}
              >
                {g} 題
              </button>
            ))}
          </div>
        </div>
        <MobileThemeSection />
        {mode === "article" || mode === "phrases" || mode === "fun" || mode === "lookup" || mode === "history" ? null : (
        <div className="settings-block">
          <p className="settings-label">
            {mode === "roots" ? "練習方向" : mode === "short" ? "簡碼範圍" : "常用字範圍"}
          </p>
          {review && mode !== "roots" ? (
            <p
              data-testid="review-scope-note"
              style={{ ...theme.font.caption, color: theme.text.tertiary, margin: "-2px 0 6px" }}
            >
              複習錯字涵蓋全部範圍，關閉複習後可調整。
            </p>
          ) : null}
          <div className={"settings-seg" + (mode === "roots" ? "" : " settings-seg-4")}>
            {mode === "roots" ? (
              <>
                <button
                  type="button"
                  className={"settings-chip" + (rootDir === "forward" ? " is-on" : "")}
                  onClick={() => setRootDir("forward")}
                >
                  看字根打按鍵
                </button>
                <button
                  type="button"
                  className={"settings-chip" + (rootDir === "reverse" ? " is-on" : "")}
                  onClick={() => setRootDir("reverse")}
                >
                  看按鍵認字根
                </button>
              </>
            ) : mode === "short" ? (
              <>
                {SHORT_TIERS.map((t) => (
                  <button
                    key={t.v}
                    type="button"
                    data-testid={"short-tier-" + t.v}
                    className={"settings-chip" + (shortTier === t.v ? " is-on" : "")}
                    disabled={review}
                    onClick={() => {
                      setShortTier(t.v);
                      if (t.v === "one") setShortGroup("all");
                    }}
                  >
                    {t.label}
                  </button>
                ))}
              </>
            ) : (
              <>
                {DIFFS.map((d) => (
                  <button
                    key={d.v}
                    type="button"
                    data-testid={"char-diff-" + d.v}
                    className={"settings-chip" + (diff === d.v ? " is-on" : "")}
                    disabled={busyTimed || review}
                    onClick={() => setDiff(d.v)}
                  >
                    前{d.v}字
                  </button>
                ))}
              </>
            )}
          </div>
        </div>
        )}
        {mode === "roots" ? (
        <div className="settings-block">
          <p className="settings-label">字根分類</p>
          <div className="settings-seg root-cat-mobile-seg" data-testid="root-cat-bar">
            {ROOT_FILTER_CATS.map((cat) => (
              <button
                key={cat}
                type="button"
                data-testid={"root-cat-" + cat}
                aria-pressed={rootCat === cat}
                className={"settings-chip" + (rootCat === cat ? " is-on" : "")}
                onClick={() => setRootCat(cat)}
              >
                {rootFilterCatLabel(cat)} ({rootCatCounts[cat]})
              </button>
            ))}
          </div>
        </div>
        ) : null}
        {mode === "short" && shortTier !== "one" ? (
        <div className="settings-block">
          <p className="settings-label">二碼記憶分群</p>
          <div className="settings-seg root-cat-mobile-seg" data-testid="short-group-bar">
            {SHORT_MEMORY_GROUPS.map((g) => (
              <button
                key={g.v}
                type="button"
                data-testid={"short-group-" + g.v}
                aria-pressed={shortGroup === g.v}
                className={"settings-chip" + (shortGroup === g.v ? " is-on" : "")}
                disabled={review}
                title={g.desc}
                onClick={() => setShortGroup(g.v)}
              >
                {g.label} ({shortGroupCounts[g.v]})
              </button>
            ))}
          </div>
        </div>
        ) : null}
        <div className="settings-block">
          {mode === "article" || mode === "phrases" || mode === "fun" || mode === "lookup" || mode === "history" ? null : (
          <button
            type="button"
            className={"settings-chip" + (review ? " is-on" : "")}
            style={{ width: "100%" }}
            disabled={!canReview && !review}
            onClick={() => setReview(!review)}
          >
            複習錯字
          </button>
          )}
          {mode === "short" ? (
          <button
            type="button"
            data-testid="short-table-toggle"
            className={"settings-chip" + (showShortTable ? " is-on" : "")}
            style={{ width: "100%" }}
            onClick={() => {
              setShowSettings(false);
              setShowShortTable(true);
            }}
          >
            開啟簡碼表
          </button>
          ) : null}
          <button
            type="button"
            className="settings-chip"
            style={{ width: "100%" }}
            onClick={() => {
              setShowSettings(false);
              setShowKb(true);
            }}
          >
            開啟字根表
          </button>
          <ToggleRow
            theme={theme}
            label="答對自動下一題"
            on={autoNext}
            onToggle={() => setAutoNext(!autoNext)}
          />
          <button
            type="button"
            className={"settings-chip" + (soundOn ? " is-on" : "")}
            data-testid="mobile-sound-toggle"
            aria-pressed={soundOn}
            style={{ width: "100%" }}
            onClick={toggleSound}
          >
            {soundOn ? "🔊 練習與 RPG 音效：開啟" : "🔇 練習與 RPG 音效：關閉（可安心聽音樂）"}
          </button>
          {soundOn ? (
            <p style={{ ...theme.font.caption, color: theme.text.tertiary, margin: "4px 2px 0" }}>
              若 iPhone 仍無聲，請確認側邊靜音開關已關閉並調高媒體音量。
            </p>
          ) : null}
          <button
            type="button"
            className={"settings-chip" + (hapticOn ? " is-on" : "")}
            data-testid="mobile-haptic-toggle"
            aria-pressed={hapticOn}
            style={{ width: "100%" }}
            onClick={() => setHapticOn((v) => !v)}
          >
            {hapticOn ? "📳 觸覺震動回饋：開啟" : "📴 觸覺震動回饋：關閉"}
          </button>
          {hapticOn ? (
            <p style={{ ...theme.font.caption, color: theme.text.tertiary, margin: "4px 2px 0" }}>
              Android 支援按鍵與無雙打擊震動；iOS 瀏覽器將自動靜默略過。
            </p>
          ) : null}
          <button
            type="button"
            className={"settings-chip" + (comboFx ? " is-on" : "")}
            data-testid="mobile-combo-fx-toggle"
            aria-pressed={comboFx}
            style={{ width: "100%" }}
            onClick={() => setComboFx((v) => !v)}
          >
            {comboFx ? "🔥 連擊狂熱特效：開啟" : "🔥 連擊狂熱特效：關閉"}
          </button>
          <button
            type="button"
            className={"settings-chip" + (rpgCapsuleOn ? " is-on" : "")}
            data-testid="mobile-rpg-capsule-toggle"
            aria-pressed={rpgCapsuleOn}
            style={{ width: "100%" }}
            onClick={() => setRpgCapsuleOn((v) => !v)}
          >
            {rpgCapsuleOn ? "⚔ 冒險者膠囊：顯示" : "⚔ 冒險者膠囊：隱藏"}
          </button>
          <button
            type="button"
            className={"settings-chip" + (drawOrder === "weighted" ? " is-on" : "")}
            data-testid="mobile-draw-order-toggle"
            aria-pressed={drawOrder === "weighted"}
            disabled={busyTimed}
            style={{ width: "100%" }}
            onClick={() => setDrawOrder((d) => (d === "random" ? "weighted" : "random"))}
          >
            {drawOrder === "random" ? "🎲 出題順序：完全隨機" : "📊 出題順序：字頻優先"}
          </button>
          <button
            type="button"
            className="settings-chip"
            style={{ width: "100%", color: theme.text.danger }}
            onClick={clearRecords}
          >
            清除紀錄
          </button>
        </div>
        {mode === "lookup" || mode === "history" || mode === "article" || mode === "fun" ? null : (
        <div className="settings-block">
          <p className="settings-label">這輪最常錯的</p>
          {mode === "roots" ? (
            missedRootList.length === 0 ? (
              <p style={{ ...theme.font.body1, color: theme.text.secondary, margin: 0 }}>還沒有錯的字根。</p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: 20 }}>
                {missedRootList.map((x) => (
                  <li key={x.id} style={{ ...theme.font.body1, marginBottom: 4 }}>
                    {x.id.split(":")[1]} （{up(x.id.split(":")[0])} 鍵） · 錯 {x.n} 次
                  </li>
                ))}
              </ul>
            )
          ) : mode === "short" ? (
            missedShortList.length === 0 ? (
              <p style={{ ...theme.font.body1, color: theme.text.secondary, margin: 0 }}>
                還沒有簡碼錯字。可用「複習錯字」專攻常錯的題。
              </p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: 20 }}>
                {missedShortList.map((x) => {
                  const item = CHARS.find((c) => c.c === x.id);
                  const sc = item ? fmtCodes(shortCodesOf(item)) : "";
                  const fc = item && fullCodesOf(item).length > 0 ? "（全碼 " + fmtCodes(fullCodesOf(item)) + "）" : "";
                  return (
                    <li key={x.id} style={{ ...theme.font.body1, marginBottom: 4 }}>
                      {x.id} 簡碼 {sc}
                      {fc} · 錯 {x.n} 次
                    </li>
                  );
                })}
              </ul>
            )
          ) : missedCharList.length === 0 ? (
            <p style={{ ...theme.font.body1, color: theme.text.secondary, margin: 0 }}>
              還沒有錯字。可用「複習錯字」專攻常錯的題。
            </p>
          ) : (
            <ul style={{ margin: 0, paddingLeft: 20 }}>
              {missedCharList.map((x) => {
                const item = CHARS.find((c) => c.c === x.id);
                return (
                  <li key={x.id} style={{ ...theme.font.body1, marginBottom: 4 }}>
                    {x.id} {item ? fmtCodes(item.k) : ""} · 錯 {x.n} 次
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        )}
        <div className="settings-block">
          <details className="sources-details">
            <summary>資料來源與授權說明</summary>
            <p className="sources-body">
              字根對照行易官網字根總表 boshiamy.com/image/root_all.jpg（並參考 boshiamy.then.tw/radical）。
              字碼取自 OpenVanilla 社群碼表 liu7.cin（github.com/rwu823/liu），並以 chinese-opendesktop/cin-tables 的 boshiamy.cin（liu57a）與維基百科「嘸蝦米輸入法」範例交叉核對。
              常用字依教育部《常用語詞調查報告書》「字頻總表」BIAU1（language.moe.gov.tw/001/Upload/files/SITE_CONTENT/M0001/PIN/biau1.htm）前 1000 字；預設完全隨機出題，並支援切換字頻加權模式（洗牌袋機制確保短時間內不重複，重開頁面可延續進度）。這不是行易官方商業碼表，少數字可能和官蝦版本不同；簡碼以空白鍵可直接出字的最短碼為準。查碼的繁簡對照取自 OpenCC（github.com/BYVoid/OpenCC）的 TSCharacters／STCharacters 字表，Apache-2.0 授權。
            </p>
          </details>
        </div>
      </BottomSheet>
    ) : null;

    const chartSheet = showKb ? (
      <BottomSheet theme={theme} title="鍵盤字根表" onClose={() => setShowKb(false)} testId="root-chart-sheet">
        <KeyboardChart activeKeys={activeKeys} stepMap={kbStepInfo.map} stepKind={kbStepInfo.kind} />
      </BottomSheet>
    ) : null;

    const shortTableSheet =
      mode === "short" && showShortTable ? (
        <BottomSheet
          theme={theme}
          title="簡碼速查表"
          onClose={() => setShowShortTable(false)}
          testId="short-table-sheet"
        >
          <ShortCodeChart items={baseShortPool} tier={shortTier} />
        </BottomSheet>
      ) : null;

    const mobileModeStrip = <MobileModeStrip mode={mode} onChange={(v) => switchMode(v)} />;
    const mobileTodayBar = (
      <MobileTodayBar
        tried={todayInfo.tried}
        goal={todayInfo.goal}
        pct={todayInfo.pct}
        done={todayInfo.done}
        streakDays={streakDays}
        weakCount={totalWeakCount}
        reviewOn={review}
        onWeakReview={startWeakReview}
        onExitWeakReview={() => setReview(false)}
      />
    );

    if (mode === "arena") {
      return (
        <Suspense fallback={<div className="arena3d-loading">載入 3D 戰場中…</div>}>
          <BattleArena3D
            theme={theme}
            isMobile
            roots={ROOTS}
            chars={CHARS}
            reps={KEY_REPS}
            missChars={missChars}
            missRoots={missRoots}
            wordbook={wordbook}
            history={history}
            stats={{ ok, tried, streak, missChars, missRoots }}
            settings={{ autoNext, theme: themeId, colorMode, dailyGoal, sound: soundOn, comboFx, drawOrder, glyphFont, glyphSize, rpgCapsule: rpgCapsuleOn }}
            bests={bests}
            bestCombo={comboState.bestCombo}
            dailyGoal={dailyGoal}
            rpg={rpgState}
            slowStats={slowStats}
            customPhrases={customPhrases}
            charPrimaryCode={charPrimaryCode}
            soundOn={soundOn}
            hapticOn={hapticOn}
            sheetOpen={showSettings || showKb || showShortTable || showRpg}
            onToggleSound={toggleSound}
            onToggleHaptic={() => setHapticOn((v) => !v)}
            onOpenSettings={() => setShowSettings(true)}
            onExitToClassic={(m) => switchMode(m ?? "chars")}
            onOpenClassicHistory={() => switchMode("history")}
            onImportBackup={importBackup}
            onArenaRecord={handleArenaRecord}
            onRecordSlowSample={handleRecordSlowSample}
            onUpdateCustomPhrases={handleUpdateCustomPhrases}
            onRecordArenaDaily={handleRecordArenaDaily}
            onEquipArenaTitle={handleEquipArenaTitle}
            onToggleWordbook={toggleWordbook}
            onAddWordbookMany={addWordbookMany}
            onLookupChar={openLookupFor}
            onAttempt={({ mode: dm, ch, rootKey, correct, ms }) => {
              let graduated = false;
              if (correct && ch) {
                graduated = decayMissChar(ch);
              } else if (correct && rootKey) {
                const preview = decayMissMap(missRoots, rootKey);
                if (preview.decayed) setMissRoots((m) => decayMissMap(m, rootKey).next);
                if (preview.graduated) graduated = true;
              }
              setHistory((h) => recordAttempt(h, dm, { tried: 1, ok: correct ? 1 : 0, ms: clipMs(ms) }, localDate(), deviceIdRef.current));
              if (correct) {
                setOk((v) => v + 1);
                setTried((v) => v + 1);
                triggerRpgHit(dm, { weakGraduated: graduated });
              if (graduated) handleArenaRecord({ weakGraduatedDelta: 1 });
              } else {
                setTried((v) => v + 1);
              }
            }}
            onMiss={({ ch, rootKey }) => {
              if (ch && /^[\u3400-\u9fff\uf900-\ufaff]$/.test(ch)) markMissChar(ch);
              else if (rootKey && /^[a-z]:/.test(rootKey) && rootKey.length <= 12) {
                setMissRoots((m) => ({ ...m, [rootKey]: (m[rootKey] ?? 0) + 1 }));
              }
            }}
            mobileModeStrip={mobileModeStrip}
            mobileRpgCapsule={mobileRpgCapsuleEl}
            mobileSheets={
              <>
                {settingsSheet}
                {chartSheet}
                {shortTableSheet}
                {rpgModalEl}
              </>
            }
          />
        </Suspense>
      );
    }

    if (mode === "history") {
      return (
        <Suspense fallback={<div className="mobile-shell" style={{ background: theme.bg.base }} />}>
          <HistoryMode
            theme={theme}
            isMobile
            history={history}
            stats={{ ok, tried, streak, missChars, missRoots }}
            settings={{ autoNext, theme: themeId, colorMode, dailyGoal, sound: soundOn, comboFx, drawOrder, glyphFont, glyphSize, rpgCapsule: rpgCapsuleOn }}
            bests={bests}
            bestCombo={comboState.bestCombo}
            wordbook={wordbook}
            rpg={rpgState}
            reps={KEY_REPS}
            charPrimaryCode={charPrimaryCode}
            onStartWeakReview={startWeakReview}
            onLookupChar={openLookupFor}
            onToggleWordbook={toggleWordbook}
            onAddWordbookMany={addWordbookMany}
            onOpenSettings={() => setShowSettings(true)}
            onImport={importBackup}
            mobileModeStrip={mobileModeStrip}
            mobileTodayBar={mobileTodayBar}
            mobileRpgCapsule={mobileRpgCapsuleEl}
            mobileSheets={
              <>
                {settingsSheet}
                {chartSheet}
                {shortTableSheet}
                {rpgModalEl}
              </>
            }
          />
        </Suspense>
      );
    }

    if (mode === "lookup") {
      return (
        <Suspense fallback={<div className="mobile-shell" style={{ background: theme.bg.base }} />}>
          <LookupMode
            theme={theme}
            isMobile
            reps={KEY_REPS}
            wordbook={wordbook}
            autoNext={autoNext}
            soundOn={soundOn}
            sheetOpen={showSettings || showKb || showRpg}
            startPracticeTick={wordbookPracticeTick}
            prefillQuery={lookupPrefill.text}
            prefillTick={lookupPrefill.tick}
            onToggleWordbook={toggleWordbook}
            onAddWordbookMany={addWordbookMany}
            onRemoveWordbook={(ch) => setWordbook((w) => removeWordbookChar(w, ch))}
            onClearWordbook={() => setWordbook([])}
            onWordbookAttempt={({ ch, correct, ms }) => {
              let graduated = false;
              if (correct && ch) graduated = decayMissChar(ch);
              setHistory((h) => recordAttempt(h, "chars", { tried: 1, ok: correct ? 1 : 0, ms: clipMs(ms) }, localDate(), deviceIdRef.current));
              recordComboHit(correct);
              if (correct) triggerRpgHit("chars", { weakGraduated: graduated });
            }}
            onOpenSettings={() => setShowSettings(true)}
            mobileModeStrip={mobileModeStrip}
            mobileTodayBar={mobileTodayBar}
            mobileRpgCapsule={mobileRpgCapsuleEl}
            mobileComboHud={mobileComboHudEl}
            isFever={isFever}
            mobileSheets={
              <>
                {settingsSheet}
                {chartSheet}
                {shortTableSheet}
                {rpgModalEl}
              </>
            }
          />
        </Suspense>
      );
    }

    if (mode === "fun") {
      return (
        <Suspense fallback={<div className="mobile-shell" style={{ background: theme.bg.base }} />}>
          <FunHub
            theme={theme}
            isMobile
            chars={CHARS}
            reps={KEY_REPS}
            sheetOpen={showSettings || showKb || showRpg}
            autoNext={autoNext}
            soundOn={soundOn}
            wordbook={wordbook}
            missChars={missChars}
            rainBest={bests.rainBest}
            dailyStore={bests.dailyChallenge}
            onToggleWordbook={toggleWordbook}
            onAddWordbookMany={addWordbookMany}
            onLookupChar={openLookupFor}
            onMiss={(ch) => {
              if (CHAR_SET.has(ch)) markMissChar(ch);
            }}
            onAttempt={({ game, ch, correct, ms }) => {
              let graduated = false;
              if (correct && ch) graduated = decayMissChar(ch);
              const drillMode: DrillMode = game === "daily" ? "daily" : game === "rain" ? "rain" : "puzzle";
              setHistory((h) => recordAttempt(h, drillMode, { tried: 1, ok: correct ? 1 : 0, ms: clipMs(ms) }, localDate(), deviceIdRef.current));
              recordComboHit(correct);
              if (correct) triggerRpgHit(drillMode, { weakGraduated: graduated });
            }}
            onRainFinish={handleRainFinish}
            onDailyFinish={handleDailyFinish}
            onActiveChange={handleActiveChange}
            onOpenSettings={() => setShowSettings(true)}
            mobileModeStrip={mobileModeStrip}
            mobileTodayBar={mobileTodayBar}
            mobileRpgCapsule={mobileRpgCapsuleEl}
            mobileComboHud={mobileComboHudEl}
            isFever={isFever}
            mobileSheets={
              <>
                {comboToastEl}
                {settingsSheet}
                {chartSheet}
                {shortTableSheet}
                {rpgModalEl}
              </>
            }
          />
        </Suspense>
      );
    }

    if (mode === "phrases") {
      return (
        <Suspense fallback={<div className="mobile-shell" style={{ background: theme.bg.base }} />}>
          <PhraseMode
            theme={theme}
            isMobile
            reps={KEY_REPS}
            sheetOpen={showSettings || showKb || showRpg}
            soundOn={soundOn}
            wordbook={wordbook}
            onToggleWordbook={toggleWordbook}
            onLookupChar={openLookupFor}
            onMiss={(ch) => {
              if (CHAR_SET.has(ch)) markMissChar(ch);
            }}
            onAttempt={({ ch, correct, ms }) => {
              let graduated = false;
              if (correct && ch) graduated = decayMissChar(ch);
              setHistory((h) => recordAttempt(h, "phrases", { tried: 1, ok: correct ? 1 : 0, ms: clipMs(ms) }, localDate(), deviceIdRef.current));
              recordComboHit(correct);
              if (correct) triggerRpgHit("phrases", { weakGraduated: graduated });
            }}
            onActiveChange={handleActiveChange}
            onOpenSettings={() => setShowSettings(true)}
            mobileModeStrip={mobileModeStrip}
            mobileTodayBar={mobileTodayBar}
            mobileRpgCapsule={mobileRpgCapsuleEl}
            mobileComboHud={mobileComboHudEl}
            isFever={isFever}
            mobileSheets={
              <>
                {settingsSheet}
                {chartSheet}
                {shortTableSheet}
                {rpgModalEl}
              </>
            }
          />
        </Suspense>
      );
    }

    if (mode === "article") {
      return (
        <Suspense fallback={<div className="mobile-shell" style={{ background: theme.bg.base }} />}>
          <ArticleMode
            theme={theme}
            isMobile
            reps={KEY_REPS}
            sheetOpen={showSettings || showKb || showRpg}
            bestCpm={bests.articleBestCpm?.cpm}
            wordbook={wordbook}
            onToggleWordbook={toggleWordbook}
            onAddWordbookMany={addWordbookMany}
            onLookupChar={openLookupFor}
            onMiss={(ch) => {
              if (CHAR_SET.has(ch)) markMissChar(ch);
            }}
            onComboHit={(correct) => {
              recordComboHit(correct);
            }}
            onAttempt={({ ch, correct, ms }) => {
              let graduated = false;
              if (correct && ch) graduated = decayMissChar(ch);
              setHistory((h) => recordAttempt(h, "article", { tried: 1, ok: correct ? 1 : 0, ms: clipMs(ms) }, localDate(), deviceIdRef.current));
              if (correct) triggerRpgHit("article", { weakGraduated: graduated });
            }}
            onFinish={({ cpm, accuracy }) => {
              const res = recordArticleRun(bests, { cpm, accuracy, date: localDate() });
              if (res.isNewBest) {
                setBests(res.bests);
                if (soundOn) playFanfareSound();
              }
            }}
            onActiveChange={handleActiveChange}
            onOpenSettings={() => setShowSettings(true)}
            mobileModeStrip={mobileModeStrip}
            mobileTodayBar={mobileTodayBar}
            mobileRpgCapsule={mobileRpgCapsuleEl}
            mobileComboHud={mobileComboHudEl}
            isFever={isFever}
            mobileSheets={
              <>
                {settingsSheet}
                {chartSheet}
                {shortTableSheet}
                {rpgModalEl}
              </>
            }
          />
        </Suspense>
      );
    }

    let footer: JSX.Element;
    if (isReviewCleared) {
      footer = (
        <div className="os-actions">
          <button type="button" className="os-action" onClick={() => switchMode("history")} style={{ minHeight: 52 }}>
            查看紀錄
          </button>
        </div>
      );
    } else if (mode === "timed" && phase !== "run") {
      footer = (
        <div className="os-actions">
          <button type="button" className="os-action is-primary" onClick={startTimed} style={{ minHeight: 52 }}>
            {timedStartLabel}
          </button>
        </div>
      );
    } else if (mode === "roots" && rootDir === "reverse") {
      footer = (
        <div className="os-actions">
          <button
            type="button"
            className="os-action"
            disabled={verdict !== "idle"}
            onClick={() => setHintOn(true)}
          >
            提示
          </button>
          <button type="button" className="os-action" onClick={onSkipLike}>
            跳過
          </button>
          <button
            type="button"
            className="os-action is-primary"
            disabled={verdict === "idle"}
            onClick={() => nextRoot()}
          >
            下一題
          </button>
        </div>
      );
    } else {
      footer = (
        <OnScreenKeyboard
          theme={theme}
          reps={KEY_REPS}
          showRoots={showRootsOnKeys}
          collapsible={!isTouch}
          disabled={verdict !== "idle"}
          submitLabel={mode === "timed" && phase === "run" && verdict !== "idle" ? "送出" : submitLabel}
          submitDisabled={mode === "timed" && phase === "run" ? verdict !== "idle" || typed.trim() === "" : submitDisabled}
          hintDisabled={verdict !== "idle"}
          onLetter={typeLetter}
          onDelete={deleteLetter}
          onHint={() => setHintOn(true)}
          onSkip={onSkipLike}
          onSubmit={onEnterLike}
        />
      );
    }

    // Timed already auto-advances after submit, so 送出 stays disabled until the next question.
    return (
      <MobileShell
        theme={theme}
        answer={qaAnswer}
        header={header}
        modeStrip={mobileModeStrip}
        todayBar={mobileTodayBar}
        comboHud={mobileComboHudEl}
        isFever={isFever}
        stage={stageInner}
        footer={footer}
        sheets={
          <>
            {comboToastEl}
            {settingsSheet}
            {chartSheet}
            {shortTableSheet}
            {rpgModalEl}
          </>
        }
      />
    );
  }

  if (!isMobile && mode === "arena") {
    return (
      <Suspense fallback={<div className="arena3d-loading">載入 3D 戰場中…</div>}>
        <BattleArena3D
          theme={theme}
          isMobile={false}
          roots={ROOTS}
          chars={CHARS}
          reps={KEY_REPS}
          missChars={missChars}
          missRoots={missRoots}
          wordbook={wordbook}
          history={history}
          stats={{ ok, tried, streak, missChars, missRoots }}
          settings={{ autoNext, theme: themeId, colorMode, dailyGoal, sound: soundOn, comboFx, drawOrder, glyphFont, glyphSize, rpgCapsule: rpgCapsuleOn }}
          bests={bests}
          bestCombo={comboState.bestCombo}
          dailyGoal={dailyGoal}
          rpg={rpgState}
          slowStats={slowStats}
          customPhrases={customPhrases}
          charPrimaryCode={charPrimaryCode}
          soundOn={soundOn}
          hapticOn={hapticOn}
          sheetOpen={showRpg || themeOpen || shortcutsOpen}
          onToggleSound={toggleSound}
          onToggleHaptic={() => setHapticOn((v) => !v)}
          onExitToClassic={(m) => switchMode(m ?? "chars")}
          onOpenClassicHistory={() => switchMode("history")}
          onImportBackup={importBackup}
          onArenaRecord={handleArenaRecord}
          onRecordSlowSample={handleRecordSlowSample}
          onUpdateCustomPhrases={handleUpdateCustomPhrases}
          onRecordArenaDaily={handleRecordArenaDaily}
          onEquipArenaTitle={handleEquipArenaTitle}
          onToggleWordbook={toggleWordbook}
          onAddWordbookMany={addWordbookMany}
          onLookupChar={openLookupFor}
          onAttempt={({ mode: dm, ch, rootKey, correct, ms }) => {
            let graduated = false;
            if (correct && ch) {
              graduated = decayMissChar(ch);
            } else if (correct && rootKey) {
              const preview = decayMissMap(missRoots, rootKey);
              if (preview.decayed) setMissRoots((m) => decayMissMap(m, rootKey).next);
              if (preview.graduated) graduated = true;
            }
            setHistory((h) => recordAttempt(h, dm, { tried: 1, ok: correct ? 1 : 0, ms: clipMs(ms) }, localDate(), deviceIdRef.current));
            if (correct) {
              setOk((v) => v + 1);
              setTried((v) => v + 1);
              triggerRpgHit(dm, { weakGraduated: graduated });
              if (graduated) handleArenaRecord({ weakGraduatedDelta: 1 });
            } else {
              setTried((v) => v + 1);
            }
          }}
          onMiss={({ ch, rootKey }) => {
            if (ch && /^[\u3400-\u9fff\uf900-\ufaff]$/.test(ch)) markMissChar(ch);
            else if (rootKey && /^[a-z]:/.test(rootKey) && rootKey.length <= 12) {
              setMissRoots((m) => ({ ...m, [rootKey]: (m[rootKey] ?? 0) + 1 }));
            }
          }}
        />
      </Suspense>
    );
  }

  const isZenEligible = mode !== "lookup" && mode !== "history";
  const zenActive = !isMobile && zenMode && isZenEligible;
  const showDesktopTodayBar = mode !== "lookup" && mode !== "history" && mode !== "article";
  const currentMissedCount =
    mode === "roots"
      ? missedRootList.length
      : mode === "short"
        ? missedShortList.length
        : missedCharList.length;

  return (
    <div
      className={"app-page" + (zenActive ? " is-zen" : "")}
      data-zen={zenActive ? "true" : undefined}
      data-mode={mode}
    >
      {zenActive ? (
        <div className="zen-floating-bar">
          <button
            type="button"
            className={"ui-pill zen-sound-btn" + (soundOn ? " is-on" : "")}
            data-testid="zen-sound-toggle"
            aria-pressed={soundOn}
            title={soundOn ? "關閉音效（⌥M）" : "開啟音效（⌥M）"}
            onClick={toggleSound}
          >
            <span aria-hidden="true">{soundOn ? "🔊" : "🔇"}</span>
            <span>{soundOn ? "音效" : "靜音"}</span>
          </button>
          <button
            type="button"
            className="ui-pill zen-exit-btn"
            data-testid="zen-exit-btn"
            title="退出專注模式（⌥Z）"
            onClick={() => setZenMode(false)}
          >
            <span>退出專注</span>
            <kbd className="kbd">⌥Z</kbd>
          </button>
        </div>
      ) : null}
      <div className="app-wrap">
        <header className="app-topbar">
          <div className="app-brand">
            <BrandMark size={38} />
            <div className="app-brand-copy">
              <h1 className="app-brand-title">無蝦米練功房</h1>
              <p className="app-brand-sub">字根・常用字・簡碼・文章・查碼，英文模式直接練</p>
            </div>
          </div>
          <div className="app-topbar-right">
            <div className="app-stats-strip">
              <div
                className={
                  "stat-pill" +
                  (streak >= 10 ? " is-streak-hot" : streak >= 3 ? " is-streak-warm" : "") +
                  (comboBurst ? " is-combo-pop" : "")
                }
              >
                <span className="stat-pill-label">{streak >= 3 ? "🔥 連對" : "連對"}</span>
                <span className="stat-pill-val">{streak}</span>
              </div>
              <div className="stat-pill">
                <span className="stat-pill-label">正確率</span>
                <span className="stat-pill-val">{pct(ok, tried)}</span>
              </div>
              <div className="stat-pill">
                <span className="stat-pill-label">答對 / 總題</span>
                <span className="stat-pill-val">{ok} / {tried}</span>
              </div>
            </div>
            <button
              type="button"
              className="ui-pill arena3d-top-launch-btn"
              data-testid="launch-arena3d"
              title="回到 3D 無雙戰場（⌥0）"
              onClick={() => switchMode("arena")}
            >
              <span aria-hidden="true">🎮</span>
              <span>3D 無雙</span>
            </button>
            <button
              type="button"
              className={"ui-pill sound-toggle-btn" + (soundOn ? " is-on" : "")}
              data-testid="sound-toggle"
              aria-pressed={soundOn}
              title={soundOn ? "關閉全站與 RPG 音效（⌥M）" : "開啟全站與 RPG 音效（⌥M）"}
              onClick={toggleSound}
            >
              <span aria-hidden="true">{soundOn ? "🔊" : "🔇"}</span>
              <span>{soundOn ? "音效" : "靜音"}</span>
            </button>
            <button
              type="button"
              className={"ui-pill combo-fx-toggle-btn" + (comboFx ? " is-on" : "")}
              data-testid="combo-fx-toggle"
              aria-pressed={comboFx}
              title={comboFx ? "關閉連擊狂熱特效" : "開啟連擊狂熱特效"}
              onClick={() => setComboFx((v) => !v)}
            >
              <span aria-hidden="true">🔥</span>
              <span>{comboFx ? "特效" : "無特效"}</span>
            </button>
            {rpgCapsuleOn ? (
              <RpgCapsule state={rpgState} pulse={rpgPulse} onClick={() => setShowRpg(true)} />
            ) : null}
            <DesktopThemeBar
              open={themeOpen}
              onOpenChange={setThemeOpen}
              rpgCapsuleOn={rpgCapsuleOn}
              onToggleRpgCapsule={() => setRpgCapsuleOn((v) => !v)}
            />
          </div>
        </header>

        <SegmentedControl
          value={mode}
          onChange={(v) => switchMode(v)}
          options={[
            { value: "roots", label: "字根練習", kbd: "⌥1", group: "practice" },
            { value: "short", label: "簡碼練習", kbd: "⌥7", group: "practice" },
            { value: "chars", label: "常用字", kbd: "⌥2", group: "practice" },
            { value: "phrases", label: "詞彙連打", kbd: "⌥8", group: "practice" },
            { value: "article", label: "文章練習", kbd: "⌥4", group: "practice" },
            { value: "timed", label: "限時挑戰", kbd: "⌥3", group: "practice" },
            { value: "fun", label: "趣味館", kbd: "⌥9", group: "fun" },
            { value: "lookup", label: "查碼", kbd: "⌥5", group: "tools" },
            { value: "history", label: "紀錄", kbd: "⌥6", group: "tools" },
          ]}
        />

        <div className="sub-toolbar">
          <div className="sub-toolbar-group">
            {mode === "article" || mode === "phrases" || mode === "fun" || mode === "lookup" || mode === "history" ? null : mode === "short" ? (
              <>
                {SHORT_TIERS.map((t) => (
                  <Pill
                    key={t.v}
                    testId={"short-tier-" + t.v}
                    label={t.label}
                    kbd={"⌥" + t.key}
                    title={review ? "複習錯字涵蓋全部簡碼，關閉複習後可切換分級" : undefined}
                    on={shortTier === t.v}
                    onClick={() => {
                      setShortTier(t.v);
                      if (t.v === "one") setShortGroup("all");
                    }}
                    disabled={review}
                  />
                ))}
              </>
            ) : mode !== "roots" ? (
              <>
                {DIFFS.map((d) => (
                  <Pill
                    key={d.v}
                    testId={"char-diff-" + d.v}
                    label={"前" + d.v + "字"}
                    kbd={"⌥" + d.key}
                    title={review ? "複習錯字涵蓋全部 1,000 字，關閉複習後可切換字數範圍" : undefined}
                    on={diff === d.v}
                    onClick={() => setDiff(d.v)}
                    disabled={busyTimed || review}
                  />
                ))}
              </>
            ) : (
              <>
                <Pill label="看字根打按鍵" kbd="⌥Q" on={rootDir === "forward"} onClick={() => setRootDir("forward")} />
                <Pill label="看按鍵認字根" kbd="⌥W" on={rootDir === "reverse"} onClick={() => setRootDir("reverse")} />
              </>
            )}
            {mode === "article" || mode === "phrases" || mode === "fun" || mode === "lookup" || mode === "history" ? null : (
              <Pill
                label="複習錯字"
                kbd="⌥R"
                title={!canReview && !review ? "目前還沒有錯字紀錄，先練幾題再複習" : "複習錯字（⌥R）"}
                on={review}
                disabled={!canReview && !review}
                onClick={() => setReview(!review)}
              />
            )}
            {mode === "chars" || mode === "short" || mode === "timed" ? (
              <Pill
                testId="draw-order-toggle"
                label={drawOrder === "random" ? "完全隨機" : "字頻優先"}
                title={
                  drawOrder === "random"
                    ? "目前：完全隨機（均勻洗牌不重複，點擊改為字頻優先）"
                    : "目前：字頻優先（常用字較早出現，點擊改為完全隨機）"
                }
                on={drawOrder === "weighted"}
                disabled={busyTimed}
                onClick={() => setDrawOrder((d) => (d === "random" ? "weighted" : "random"))}
              />
            ) : null}
            {mode === "roots" || mode === "chars" || mode === "short" ? (
              <Pill
                testId="auto-next-toggle"
                label="自動下一題"
                title="答對後 0.6 秒自動切換下一題"
                on={autoNext}
                onClick={() => setAutoNext((v) => !v)}
              />
            ) : null}
            {mode === "short" ? (
              <Pill
                testId="short-table-toggle"
                label={showShortTable ? "收起簡碼表" : "開啟簡碼表"}
                kbd="⌥J"
                on={showShortTable}
                onClick={() => setShowShortTable(!showShortTable)}
              />
            ) : null}
            <Pill
              label={showKb ? "收起字根表" : "開啟字根表"}
              kbd="⌥K"
              on={showKb}
              onClick={() => setShowKb(!showKb)}
            />
          </div>
          <div className="sub-toolbar-right">
            {isZenEligible ? (
              <button
                type="button"
                className={"ui-pill zen-mode-toggle" + (zenMode ? " is-on" : "")}
                data-testid="zen-mode-toggle"
                aria-pressed={zenMode}
                title="切換專注模式（⌥Z）"
                onClick={() => setZenMode((z) => !z)}
              >
                <span>專注模式</span>
                <kbd className="kbd">⌥Z</kbd>
              </button>
            ) : null}
            <button
              type="button"
              className={"ui-pill shortcuts-trigger" + (shortcutsOpen ? " is-on" : "")}
              data-testid="shortcuts-btn"
              aria-expanded={shortcutsOpen}
              aria-haspopup="dialog"
              title="開啟快捷鍵總表（?）"
              onClick={() => setShortcutsOpen((o) => !o)}
            >
              <span className="shortcuts-q-mark" aria-hidden="true">?</span>
              <span>快捷鍵</span>
            </button>
          </div>
        </div>

        {mode === "roots" ? (
          <div className="root-cat-bar" data-testid="root-cat-bar" role="group" aria-label="字根分類篩選">
            {ROOT_FILTER_CATS.map((cat) => (
              <button
                key={cat}
                type="button"
                data-testid={"root-cat-" + cat}
                aria-pressed={rootCat === cat}
                className={"ui-pill root-cat-pill" + (rootCat === cat ? " is-on" : "")}
                onClick={() => setRootCat(cat)}
              >
                {rootFilterCatLabel(cat)} ({rootCatCounts[cat]})
              </button>
            ))}
          </div>
        ) : null}

        {mode === "short" && shortTier !== "one" ? (
          <div className="short-group-bar" data-testid="short-group-bar" role="group" aria-label="二碼記憶分群篩選">
            {SHORT_MEMORY_GROUPS.map((g) => (
              <button
                key={g.v}
                type="button"
                data-testid={"short-group-" + g.v}
                aria-pressed={shortGroup === g.v}
                className={"ui-pill root-cat-pill" + (shortGroup === g.v ? " is-on" : "")}
                disabled={review}
                title={g.desc}
                onClick={() => setShortGroup(g.v)}
              >
                {g.label} ({shortGroupCounts[g.v]})
              </button>
            ))}
          </div>
        ) : null}

        {mode === "short" && showShortTable ? (
          <section className="stage-card aux-chart-card">
            <h2 style={{ ...theme.font.heading3, margin: "0 0 12px", fontWeight: theme.weight.semibold }}>簡碼速查表</h2>
            <ShortCodeChart items={baseShortPool} tier={shortTier} />
          </section>
        ) : null}

        {showKb ? (
          <section className="stage-card aux-chart-card">
            <h2 style={{ ...theme.font.heading3, margin: "0 0 12px", fontWeight: theme.weight.semibold }}>鍵盤字根表</h2>
            <KeyboardChart activeKeys={activeKeys} stepMap={kbStepInfo.map} stepKind={kbStepInfo.kind} />
          </section>
        ) : null}

        {showDesktopTodayBar ? (
          <div
            className={"desktop-today-bar" + (todayInfo.done ? " is-done" : "")}
            data-testid="today-card"
          >
            <div className="desktop-today-left">
              <span className="desktop-today-text">
                {todayInfo.done ? "✓ " : ""}今日 <strong>{todayInfo.tried}</strong> / {dailyGoal} 題
              </span>
              <span className="desktop-today-track" aria-hidden="true">
                <span
                  className={"desktop-today-fill" + (todayInfo.done ? " is-done" : "")}
                  style={{ width: todayInfo.pct + "%" }}
                />
              </span>
              <button
                type="button"
                className="today-goal-btn"
                data-testid="daily-goal-btn"
                title="點擊切換每日目標（30／50／100／200 題）"
                onClick={cycleDailyGoal}
              >
                目標 {dailyGoal}
              </button>
              <span className="today-dot" aria-hidden="true">·</span>
              <span className={streakDays > 0 ? "today-streak-on" : "today-streak-off"}>
                {streakDays > 0 ? "🔥 連續 " + streakDays + " 天" : "今天開始累積天數"}
              </span>
            </div>
            <div className="desktop-today-actions">
              {totalWeakCount > 0 ? (
                <button
                  type="button"
                  className={"desktop-today-cta" + (review ? " is-active" : "")}
                  data-testid="today-review-cta"
                  disabled={review}
                  onClick={startWeakReview}
                >
                  {review ? "弱點複習中" : `弱點複習 (${totalWeakCount}) →`}
                </button>
              ) : null}
              {wordbook.length > 0 ? (
                <button
                  type="button"
                  className="desktop-today-cta"
                  data-testid="today-wordbook-cta"
                  onClick={() => {
                    switchMode("lookup");
                    setWordbookPracticeTick((t) => t + 1);
                  }}
                >
                  ★ 生字本 ({wordbook.length})
                </button>
              ) : null}
              {currentMissedCount > 0 ? (
                <button
                  type="button"
                  className={"desktop-today-cta is-subtle" + (showMissed ? " is-on" : "")}
                  data-testid="desktop-missed-toggle"
                  aria-expanded={showMissed}
                  onClick={() => setShowMissed((v) => !v)}
                >
                  {showMissed ? "收起常錯" : `常錯 (${currentMissedCount})`}
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="desktop-workspace">
          <div
            className={"desktop-main-col" + (isFever ? " is-fever-stage" : "")}
            data-fever={isFever ? "true" : undefined}
          >
            {desktopComboHudEl}
        {mode === "roots" ? (
          <section className="stage-card">
            {rootQ ? (
              rootDir === "forward" ? (
                <div className="stage-center">
                  <div className={"stage-meta" + (review ? " is-review" : "")} data-review={review ? "true" : undefined}>
                    {review ? `複習弱點（剩 ${rootPool.length} 個字根）· ${rootQ.cat}` : rootQ.cat}
                  </div>
                  <div
                    key={verdict === "idle" ? "idle" : "v-" + animTick}
                    className={"glyph-stage" + (verdict === "ok" ? " is-ok" : verdict === "bad" ? " is-bad" : "")}
                  >
                    {rootQ.glyph}
                  </div>
                  <p style={{ ...theme.font.caption, color: theme.text.tertiary, margin: 0 }}>
                    打出對應的英文鍵，按送出才會判斷。
                  </p>
                  <input
                    ref={inputRef}
                    value={typed}
                    onChange={(e) => {
                      const next = e.target.value;
                      if (soundOn && next.length > typed.length) playKeySound();
                      setTyped(next);
                    }}
                    aria-label="字根對應按鍵"
                    autoCapitalize="none"
                    autoCorrect="off"
                    autoComplete="off"
                    spellCheck={false}
                    lang="en"
                    inputMode="text"
                    maxLength={2}
                    className={"code-input" + (verdict === "ok" ? " is-ok" : verdict === "bad" ? " is-bad" : "")}
                  />
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
                    <Action label="送出" kbd="Enter" primary onClick={() => submitRoot(typed)} disabled={verdict !== "idle"} />
                    <Action
                      label="提示"
                      kbd="/"
                      onClick={() => setHintOn(true)}
                      disabled={verdict !== "idle"}
                    />
                    <Action label="下一題" kbd="Esc" onClick={() => nextRoot()} />
                  </div>
                  {hintOn || verdict !== "idle" ? (
                    <>
                      <p style={{ ...theme.font.body1, color: theme.text.secondary, margin: 0, textAlign: "center" }}>
                        {rootQ.memo}
                      </p>
                      {confusableTipForRoot(rootQ.key, rootQ.glyph) ? (
                        <p
                          data-testid="root-confusable-tip"
                          style={{ ...theme.font.caption, color: theme.text.accent, margin: 0, textAlign: "center" }}
                        >
                          ⚠️ {confusableTipForRoot(rootQ.key, rootQ.glyph)}
                        </p>
                      ) : null}
                    </>
                  ) : null}
                  {verdict === "ok" ? (
                    <div style={{ textAlign: "center" }}>
                      <p style={{ ...theme.font.body1, color: theme.text.success, margin: "0 0 6px", fontWeight: theme.weight.semibold }}>
                        答對了，{rootQ.glyph} 就是 {up(rootQ.key)} 鍵。
                      </p>
                      {graduatedBadgeEl}
                      <KeycapBreakdown code={rootQ.key} verdict="ok" reps={KEY_REPS} />
                    </div>
                  ) : null}
                  {verdict === "bad" ? (
                    <div style={{ textAlign: "center" }}>
                      <p style={{ ...theme.font.body1, color: theme.text.danger, margin: "0 0 6px", fontWeight: theme.weight.semibold }}>
                        不對。正確答案是 {up(rootQ.key)} 鍵（{KEY_REPS[rootQ.key]}）。
                      </p>
                      <KeycapBreakdown code={rootQ.key} typedCode={typed} verdict="bad" reps={KEY_REPS} />
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="stage-center">
                  <div className={"stage-meta" + (review ? " is-review" : "")} data-review={review ? "true" : undefined}>
                    {review ? `複習弱點（剩 ${rootPool.length} 個字根）· 看按鍵認字根` : "看按鍵認字根"}
                  </div>
                  <div
                    key={verdict === "idle" ? "idle" : "v-" + animTick}
                    className={"glyph-stage is-reverse" + (verdict === "ok" ? " is-ok" : verdict === "bad" ? " is-bad" : "")}
                  >
                    {rootQ ? up(rootQ.key) : ""}
                  </div>
                  <p style={{ ...theme.font.caption, color: theme.text.tertiary, margin: 0 }}>按 1–4 選對應字根。</p>
                  <div className="desktop-choice-grid">
                    {choices.map((ch, i) => {
                      const id = rootId(ch);
                      const correct = verdict !== "idle" && ch.key === rootQ.key;
                      const wrong = verdict === "bad" && pickedId === id && !correct;
                      return (
                        <button
                          key={id + ch.cat}
                          type="button"
                          className={"desktop-choice-btn" + (correct ? " is-correct" : "") + (wrong ? " is-wrong" : "")}
                          disabled={verdict !== "idle"}
                          onClick={() => pickChoice(ch)}
                        >
                          <div style={{ fontSize: 11, color: theme.text.tertiary, lineHeight: 1 }}>{i + 1}</div>
                          {ch.glyph}
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
                    <Action label="提示" kbd="/" onClick={() => setHintOn(true)} disabled={verdict !== "idle"} />
                    <Action label="下一題" kbd="Esc" onClick={() => nextRoot()} />
                  </div>
                  {hintOn && verdict === "idle" ? (
                    <p style={{ ...theme.font.body1, color: theme.text.secondary, margin: 0, textAlign: "center" }}>
                      這個鍵的代表字根：{KEY_REPS[rootQ.key]}
                    </p>
                  ) : null}
                  {verdict === "ok" ? (
                    <div style={{ textAlign: "center" }}>
                      <p style={{ ...theme.font.body1, color: theme.text.success, margin: 0, fontWeight: theme.weight.semibold }}>
                        答對了。
                      </p>
                      {confusableTipForRoot(rootQ.key, rootQ.glyph) ? (
                        <p
                          data-testid="root-confusable-tip"
                          style={{ ...theme.font.caption, color: theme.text.accent, margin: "4px 0 0", textAlign: "center" }}
                        >
                          ⚠️ {confusableTipForRoot(rootQ.key, rootQ.glyph)}
                        </p>
                      ) : null}
                      {graduatedBadgeEl}
                    </div>
                  ) : null}
                  {verdict === "bad" ? (
                    <div style={{ textAlign: "center" }}>
                      <p style={{ ...theme.font.body1, color: theme.text.danger, margin: 0, fontWeight: theme.weight.semibold, textAlign: "center" }}>
                        不對。{up(rootQ.key)} 鍵的字根是 {KEY_REPS[rootQ.key]} （此題正解 {rootQ.glyph}）。
                      </p>
                      {confusableTipForRoot(rootQ.key, rootQ.glyph) ? (
                        <p
                          data-testid="root-confusable-tip"
                          style={{ ...theme.font.caption, color: theme.text.accent, margin: "4px 0 0", textAlign: "center" }}
                        >
                          ⚠️ {confusableTipForRoot(rootQ.key, rootQ.glyph)}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              )
            ) : isRootCatEmpty ? (
              rootCatEmptyEl
            ) : review && rootPool.length === 0 ? (
              reviewClearedEl
            ) : (
              <p style={{ ...theme.font.body1, color: theme.text.secondary, margin: 0 }}>目前沒有可練的字根。</p>
            )}
          </section>
        ) : null}

        {mode === "chars" ? (
          <section className="stage-card">
            {charQ ? (
              <div className="stage-center">
                <div className={"stage-meta" + (review ? " is-review" : "")} data-review={review ? "true" : undefined}>
                  {review
                    ? `複習弱點（全部範圍・剩 ${pool.length} 字）· 教育部字頻第 ${charQ.r} 字`
                    : `教育部字頻第 ${charQ.r} 字`}
                </div>
                <div
                  key={verdict === "idle" ? "idle" : "v-" + animTick}
                  className={"glyph-stage" + (verdict === "ok" ? " is-ok" : verdict === "bad" ? " is-bad" : "")}
                >
                  {charQ.c}
                </div>
                <p style={{ ...theme.font.caption, color: theme.text.tertiary, margin: 0, textAlign: "center" }}>
                  輸入字碼後按送出。有簡碼先記簡碼，全碼也算對。
                </p>
                <input
                  ref={inputRef}
                  value={typed}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (soundOn && next.length > typed.length) playKeySound();
                    setTyped(next);
                  }}
                  aria-label="嘸蝦米字碼"
                  autoCapitalize="none"
                  autoCorrect="off"
                  autoComplete="off"
                  spellCheck={false}
                  lang="en"
                  inputMode="text"
                  maxLength={6}
                  className={"code-input" + (verdict === "ok" ? " is-ok" : verdict === "bad" ? " is-bad" : "")}
                />
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
                  <Action label="送出" kbd="Enter" primary onClick={() => submitChar(typed, false)} disabled={verdict !== "idle"} />
                  <Action label="提示" kbd="/" onClick={() => setHintOn(true)} disabled={verdict !== "idle"} />
                  <Action label="下一題" kbd="Esc" onClick={() => nextChar()} />
                </div>
                {hintOn && verdict === "idle" ? (
                  <p style={{ ...theme.font.body1, color: theme.text.accent, margin: 0 }}>第一碼是 {hintOf(charQ)}</p>
                ) : null}
                {verdict === "ok" ? (
                  <div style={{ textAlign: "center", maxWidth: 520 }}>
                    <p style={{ ...theme.font.body1, color: theme.text.success, margin: "0 0 6px", fontWeight: theme.weight.semibold }}>
                      答對了。{charExplain}
                    </p>
                    <p style={{ ...theme.font.caption, color: theme.text.secondary, margin: 0, overflowWrap: "anywhere" }}>
                      字根：{breakdown(charQ.k[0])}
                    </p>
                    {graduatedBadgeEl}
                    <KeycapBreakdown code={charQ.k[0]} verdict="ok" reps={KEY_REPS} />
                    <SimpHintBar hints={charSimpHints} reps={KEY_REPS} shownCodes={[charQ.k[0]]} />
                    {renderDrillActions(charQ.c)}
                  </div>
                ) : null}
                {verdict === "bad" ? (
                  <div style={{ textAlign: "center", maxWidth: 520 }}>
                    <p style={{ ...theme.font.body1, color: theme.text.danger, margin: "0 0 6px", fontWeight: theme.weight.semibold }}>
                      不對。{charExplain}
                    </p>
                    <p style={{ ...theme.font.caption, color: theme.text.secondary, margin: 0, overflowWrap: "anywhere" }}>
                      字根：{breakdown(charQ.k[0])}
                      {charQ.k[1] ? " 　另一碼：" + breakdown(charQ.k.find((x) => x.length >= 3) ?? charQ.k[1]) : ""}
                    </p>
                    <KeycapBreakdown
                      code={charQ.k[0]}
                      altCode={charQ.k[1] ? (charQ.k.find((x) => x.length >= 3) ?? charQ.k[1]) : undefined}
                      altLabel="另一碼"
                      typedCode={typed}
                      verdict="bad"
                      reps={KEY_REPS}
                    />
                    <SimpHintBar
                      hints={charSimpHints}
                      reps={KEY_REPS}
                      shownCodes={[
                        charQ.k[0],
                        ...(charQ.k[1] ? [charQ.k.find((x) => x.length >= 3) ?? charQ.k[1]] : []),
                      ]}
                    />
                    {renderDrillActions(charQ.c)}
                  </div>
                ) : null}
              </div>
            ) : review && pool.length === 0 ? (
              reviewClearedEl
            ) : (
              <p style={{ ...theme.font.body1, color: theme.text.secondary, margin: 0 }}>目前沒有可練的字。</p>
            )}
          </section>
        ) : null}

        {mode === "short" ? (
          <section className="stage-card" data-testid="short-stage">
            {charQ ? (() => {
              const sc0 = shortCodesOf(charQ)[0] ?? charQ.k[0];
              const fc0 = fullCodesOf(charQ)[0];
              return (
                <div className="stage-center">
                  <div className={"stage-meta" + (review ? " is-review" : "")} data-review={review ? "true" : undefined}>
                    {review
                      ? `複習弱點（全部簡碼・剩 ${shortPool.length} 字）· 教育部字頻第 ${charQ.r} 字`
                      : `${shortTierTitle(shortTier, shortPool.length)} · 教育部字頻第 ${charQ.r} 字`}
                  </div>
                  <div
                    key={verdict === "idle" ? "idle" : "v-" + animTick}
                    className={"glyph-stage" + (verdict === "ok" ? " is-ok" : verdict === "bad" ? " is-bad" : "")}
                    data-testid="short-glyph"
                  >
                    {charQ.c}
                  </div>
                  <p style={{ ...theme.font.caption, color: theme.text.tertiary, margin: 0, textAlign: "center" }}>
                    這題只收簡碼（1～2 鍵）；如果不小心打出全碼，系統會提醒你簡碼。
                  </p>
                  <input
                    ref={inputRef}
                    value={typed}
                    onChange={(e) => {
                      const next = e.target.value;
                      if (soundOn && next.length > typed.length) playKeySound();
                      setTyped(next);
                    }}
                    aria-label="嘸蝦米簡碼"
                    autoCapitalize="none"
                    autoCorrect="off"
                    autoComplete="off"
                    spellCheck={false}
                    lang="en"
                    inputMode="text"
                    maxLength={6}
                    className={"code-input" + (verdict === "ok" ? " is-ok" : verdict === "bad" ? " is-bad" : "")}
                  />
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
                    <Action label="送出" kbd="Enter" primary onClick={() => submitShort(typed)} disabled={verdict !== "idle"} />
                    <Action label="提示" kbd="/" onClick={() => setHintOn(true)} disabled={verdict !== "idle"} />
                    <Action label="下一題" kbd="Esc" onClick={() => nextShort()} />
                  </div>
                  {hintOn && verdict === "idle" ? (
                    <p style={{ ...theme.font.body1, color: theme.text.accent, margin: 0 }} data-testid="short-hint">
                      {shortHintText(charQ, KEY_REPS)}
                    </p>
                  ) : null}
                  {verdict !== "idle" && shortGrade ? (
                    <div style={{ textAlign: "center", maxWidth: 520 }} data-testid="short-feedback">
                      <p
                        style={{
                          ...theme.font.body1,
                          color: verdict === "ok" ? theme.text.success : theme.text.danger,
                          margin: "0 0 6px",
                          fontWeight: theme.weight.semibold,
                        }}
                      >
                        {shortFeedbackMsg}
                      </p>
                      <p style={{ ...theme.font.caption, color: theme.text.secondary, margin: 0, overflowWrap: "anywhere" }}>
                        簡碼字根：{breakdown(sc0)}
                        {!shortGrade.ok && fc0 ? " 　全碼字根：" + breakdown(fc0) : ""}
                      </p>
                      {shortMemoryRuleHint(charQ) ? (
                        <p
                          data-testid="short-rule-hint"
                          style={{ ...theme.font.caption, color: theme.text.accent, margin: "4px 0 0", fontWeight: theme.weight.semibold }}
                        >
                          記憶法：{shortMemoryRuleHint(charQ)}
                        </p>
                      ) : null}
                      {graduatedBadgeEl}
                      <KeycapBreakdown
                        code={sc0}
                        altCode={!shortGrade.ok && fc0 ? fc0 : undefined}
                        altLabel="全碼"
                        typedCode={typed}
                        verdict={verdict === "ok" ? "ok" : "bad"}
                        reps={KEY_REPS}
                        label={verdict === "ok" ? "簡碼" : "簡碼正解"}
                      />
                      <SimpHintBar
                        hints={charSimpHints}
                        reps={KEY_REPS}
                        shownCodes={!shortGrade.ok && fc0 ? [sc0, fc0] : [sc0]}
                      />
                      {renderDrillActions(charQ.c)}
                    </div>
                  ) : null}
                </div>
              );
            })() : review && shortPool.length === 0 ? (
              reviewClearedEl
            ) : (
              <p style={{ ...theme.font.body1, color: theme.text.secondary, margin: 0 }}>目前沒有可練的簡碼字。</p>
            )}
          </section>
        ) : null}

        {mode === "lookup" ? (
          <Suspense fallback={<section className="stage-card">載入中…</section>}>
            <LookupMode
              theme={theme}
              isMobile={false}
              reps={KEY_REPS}
              wordbook={wordbook}
              autoNext={autoNext}
              soundOn={soundOn}
              sheetOpen={themeOpen || shortcutsOpen || showRpg}
              startPracticeTick={wordbookPracticeTick}
              prefillQuery={lookupPrefill.text}
              prefillTick={lookupPrefill.tick}
              onToggleWordbook={toggleWordbook}
              onAddWordbookMany={addWordbookMany}
              onRemoveWordbook={(ch) => setWordbook((w) => removeWordbookChar(w, ch))}
              onClearWordbook={() => setWordbook([])}
              onWordbookAttempt={({ ch, correct, ms }) => {
                let graduated = false;
                if (correct && ch) graduated = decayMissChar(ch);
                setHistory((h) => recordAttempt(h, "chars", { tried: 1, ok: correct ? 1 : 0, ms: clipMs(ms) }, localDate(), deviceIdRef.current));
                recordComboHit(correct);
                if (correct) triggerRpgHit("chars", { weakGraduated: graduated });
              }}
              onOpenSettings={() => undefined}
            />
          </Suspense>
        ) : null}

        {mode === "fun" ? (
          <Suspense fallback={<section className="stage-card">載入中…</section>}>
            <FunHub
              theme={theme}
              isMobile={false}
              chars={CHARS}
              reps={KEY_REPS}
              sheetOpen={themeOpen || shortcutsOpen || showRpg}
              autoNext={autoNext}
              soundOn={soundOn}
              wordbook={wordbook}
              missChars={missChars}
              rainBest={bests.rainBest}
              dailyStore={bests.dailyChallenge}
              onToggleWordbook={toggleWordbook}
              onAddWordbookMany={addWordbookMany}
              onLookupChar={openLookupFor}
              onMiss={(ch) => {
                if (CHAR_SET.has(ch)) markMissChar(ch);
              }}
              onAttempt={({ game, ch, correct, ms }) => {
                let graduated = false;
                if (correct && ch) graduated = decayMissChar(ch);
                const drillMode: DrillMode = game === "daily" ? "daily" : game === "rain" ? "rain" : "puzzle";
                setHistory((h) => recordAttempt(h, drillMode, { tried: 1, ok: correct ? 1 : 0, ms: clipMs(ms) }, localDate(), deviceIdRef.current));
                recordComboHit(correct);
                if (correct) triggerRpgHit(drillMode, { weakGraduated: graduated });
              }}
              onRainFinish={handleRainFinish}
              onDailyFinish={handleDailyFinish}
              onActiveChange={handleActiveChange}
              onOpenSettings={() => undefined}
            />
          </Suspense>
        ) : null}

        {mode === "phrases" ? (
          <Suspense fallback={<section className="stage-card">載入中…</section>}>
            <PhraseMode
              theme={theme}
              isMobile={false}
              reps={KEY_REPS}
              sheetOpen={themeOpen || shortcutsOpen || showRpg}
              soundOn={soundOn}
              wordbook={wordbook}
              onToggleWordbook={toggleWordbook}
              onLookupChar={openLookupFor}
              onMiss={(ch) => {
                if (CHAR_SET.has(ch)) markMissChar(ch);
              }}
              onAttempt={({ ch, correct, ms }) => {
                let graduated = false;
                if (correct && ch) graduated = decayMissChar(ch);
                setHistory((h) => recordAttempt(h, "phrases", { tried: 1, ok: correct ? 1 : 0, ms: clipMs(ms) }, localDate(), deviceIdRef.current));
                recordComboHit(correct);
                if (correct) triggerRpgHit("phrases", { weakGraduated: graduated });
              }}
              onActiveChange={handleActiveChange}
              onOpenSettings={() => undefined}
            />
          </Suspense>
        ) : null}

        {mode === "history" ? (
          <Suspense fallback={<section className="stage-card">載入中…</section>}>
            <HistoryMode
              theme={theme}
              isMobile={false}
              history={history}
              stats={{ ok, tried, streak, missChars, missRoots }}
              settings={{ autoNext, theme: themeId, colorMode, dailyGoal, sound: soundOn, comboFx, drawOrder, glyphFont, glyphSize, rpgCapsule: rpgCapsuleOn }}
              bests={bests}
              bestCombo={comboState.bestCombo}
              wordbook={wordbook}
              rpg={rpgState}
              reps={KEY_REPS}
              charPrimaryCode={charPrimaryCode}
              onStartWeakReview={startWeakReview}
              onLookupChar={openLookupFor}
              onToggleWordbook={toggleWordbook}
              onAddWordbookMany={addWordbookMany}
              onOpenSettings={() => undefined}
              onImport={importBackup}
            />
          </Suspense>
        ) : null}

        {mode === "article" ? (
          <Suspense fallback={<section className="stage-card">載入中…</section>}>
            <ArticleMode
              theme={theme}
              isMobile={false}
              reps={KEY_REPS}
              sheetOpen={showRpg}
              bestCpm={bests.articleBestCpm?.cpm}
              wordbook={wordbook}
              onToggleWordbook={toggleWordbook}
              onAddWordbookMany={addWordbookMany}
              onLookupChar={openLookupFor}
              onMiss={(ch) => {
                if (CHAR_SET.has(ch)) markMissChar(ch);
              }}
              onComboHit={(correct) => {
                recordComboHit(correct);
              }}
              onAttempt={({ ch, correct, ms }) => {
                let graduated = false;
                if (correct && ch) graduated = decayMissChar(ch);
                setHistory((h) => recordAttempt(h, "article", { tried: 1, ok: correct ? 1 : 0, ms: clipMs(ms) }, localDate(), deviceIdRef.current));
                if (correct) triggerRpgHit("article", { weakGraduated: graduated });
              }}
              onFinish={({ cpm, accuracy }) => {
                const res = recordArticleRun(bests, { cpm, accuracy, date: localDate() });
                if (res.isNewBest) {
                  setBests(res.bests);
                  if (soundOn) playFanfareSound();
                }
              }}
              onActiveChange={handleActiveChange}
              onOpenSettings={() => undefined}
            />
          </Suspense>
        ) : null}

        {mode === "timed" ? (
          <section className="stage-card">
            {phase === "idle" ? (
              <div className="stage-center">
                <div className="stage-meta">60 秒限時挑戰</div>
                <p style={{ ...theme.font.body1, color: theme.text.secondary, margin: 0 }}>
                  60 秒限時，練教育部字頻前 {diff} 字。結束會看得分、正確率和每分鐘字數。
                </p>
                {curTimedBest ? (
                  <div className="timed-best-badge" data-testid="timed-best-badge">
                    🏆 個人最佳（前 {diff} 字）：{curTimedBest.score} 字／分（正確率 {pct(curTimedBest.score, curTimedBest.tried)}）
                  </div>
                ) : null}
                <Action label="開始挑戰" kbd="Enter" primary onClick={startTimed} />
              </div>
            ) : null}
            {phase === "run" && charQ ? (
              <div className="stage-center">
                <div className="timed-hud">
                  <div className="timed-hud-row">
                    <span
                      style={{
                        ...theme.font.heading3,
                        fontWeight: theme.weight.semibold,
                        color: left <= 10 ? theme.text.danger : theme.text.primary,
                      }}
                    >
                      剩餘 {left} 秒
                    </span>
                    <span style={{ ...theme.font.body1, color: theme.text.secondary }}>已答對 {tOk}</span>
                  </div>
                  <div className="timed-bar-track" aria-hidden="true">
                    <div
                      className={"timed-bar-fill" + (left <= 10 ? " is-urgent" : "")}
                      style={{ width: Math.max(0, Math.min(100, (left / 60) * 100)) + "%" }}
                    />
                  </div>
                </div>
                <div
                  key={verdict === "idle" ? "idle" : "v-" + animTick}
                  className={"glyph-stage" + (verdict === "ok" ? " is-ok" : verdict === "bad" ? " is-bad" : "")}
                >
                  {charQ.c}
                </div>
                <input
                  ref={inputRef}
                  value={typed}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (soundOn && next.length > typed.length) playKeySound();
                    setTyped(next);
                  }}
                  aria-label="限時挑戰字碼"
                  autoCapitalize="none"
                  autoCorrect="off"
                  autoComplete="off"
                  spellCheck={false}
                  lang="en"
                  inputMode="text"
                  maxLength={6}
                  className={"code-input" + (verdict === "ok" ? " is-ok" : verdict === "bad" ? " is-bad" : "")}
                />
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
                  <Action label="送出" kbd="Enter" primary onClick={() => submitChar(typed, true)} disabled={verdict !== "idle"} />
                  <Action label="提示" kbd="/" onClick={() => setHintOn(true)} disabled={verdict !== "idle"} />
                </div>
                {hintOn && verdict === "idle" ? (
                  <p style={{ ...theme.font.body1, color: theme.text.accent, margin: 0 }}>第一碼是 {hintOf(charQ)}</p>
                ) : null}
                {verdict === "ok" ? (
                  <p style={{ ...theme.font.body1, color: theme.text.success, margin: 0 }}>{charExplain}</p>
                ) : null}
                {verdict === "bad" ? (
                  <p style={{ ...theme.font.body1, color: theme.text.danger, margin: 0, textAlign: "center" }}>
                    {charExplain}字根：{breakdown(charQ.k[0])}
                  </p>
                ) : null}
              </div>
            ) : null}
            {phase === "over" ? (
              <div className="stage-center timed-result-card" data-testid="timed-result">
                <div className="timed-result-head">
                  {timedRunSummary?.isNewBest ? (
                    <span className="timed-new-best-badge" data-testid="timed-new-best">
                      🏆 破個人紀錄！
                    </span>
                  ) : null}
                  <h2 style={{ ...theme.font.heading2, margin: 0, fontWeight: theme.weight.semibold }}>時間到！</h2>
                </div>
                <p style={{ ...theme.font.body1, margin: 0 }}>
                  得分 {tOk} ，正確率 {pct(tOk, tTried)} ，{tOk} 字／分。
                </p>
                <div className="timed-result-grid">
                  <div className="timed-result-stat">
                    <span className="timed-result-label">得分</span>
                    <span className="timed-result-val">{tOk} 字/分</span>
                  </div>
                  <div className="timed-result-stat">
                    <span className="timed-result-label">正確率</span>
                    <span className="timed-result-val">{pct(tOk, tTried)}</span>
                  </div>
                  <div className="timed-result-stat">
                    <span className="timed-result-label">個人最佳</span>
                    <span className="timed-result-val">
                      {curTimedBest ? curTimedBest.score + " 字/分" : "—"}
                    </span>
                  </div>
                </div>
                {bests.timedRecent.length > 0 ? (
                  <div className="timed-recent-list">
                    {bests.timedRecent.slice(0, 5).map((r, i) => (
                      <span key={r.date + "-" + i} className="timed-recent-chip">
                        {r.date.slice(5)} · 前{r.diff} · {r.score} 字/分
                      </span>
                    ))}
                  </div>
                ) : null}
                <Action label="再來一次" kbd="Enter" primary onClick={startTimed} />
              </div>
            ) : null}
          </section>
        ) : null}

          </div>
        </div>

        {showDesktopTodayBar && showMissed && currentMissedCount > 0 ? (
          <section className="stage-card desktop-missed-panel" data-testid="desktop-missed-panel">
            <div className="desktop-missed-head">
              <h2 style={{ ...theme.font.heading3, margin: 0, fontWeight: theme.weight.semibold }}>這輪最常錯的</h2>
              <button
                type="button"
                className="desktop-today-cta is-subtle"
                onClick={() => setShowMissed(false)}
              >
                收起
              </button>
            </div>
            {mode === "roots" ? (
              <div className="missed-grid">
                {missedRootList.map((x) => {
                  const [k, g] = x.id.split(":");
                  return (
                    <div key={x.id} className="missed-card">
                      <span className="missed-card-glyph">{g}</span>
                      <span className="missed-card-code">{up(k)} 鍵</span>
                      <span className="missed-card-count">錯 {x.n} 次</span>
                    </div>
                  );
                })}
              </div>
            ) : mode === "short" ? (
              <div className="missed-grid">
                {missedShortList.map((x) => {
                  const item = CHARS.find((c) => c.c === x.id);
                  const sc = item ? fmtCodes(shortCodesOf(item)) : "";
                  const fc = item && fullCodesOf(item).length > 0 ? fmtCodes(fullCodesOf(item)) : "";
                  const starred = wordbookSet.has(x.id);
                  return (
                    <div key={x.id} className="missed-card is-interactive">
                      <button
                        type="button"
                        className={"missed-card-star" + (starred ? " is-starred" : "")}
                        data-testid="sidebar-missed-star"
                        data-char={x.id}
                        aria-pressed={starred}
                        aria-label={(starred ? "移出生字本：" : "加入生字本：") + x.id}
                        onClick={() => toggleWordbook(x.id)}
                      >
                        {starred ? "★" : "☆"}
                      </button>
                      <button
                        type="button"
                        className="missed-card-main"
                        data-testid="sidebar-missed-lookup"
                        data-char={x.id}
                        title={"查「" + x.id + "」字碼"}
                        onClick={() => openLookupFor(x.id)}
                      >
                        <span className="missed-card-glyph">{x.id}</span>
                        <span className="missed-card-code">簡碼 {sc}</span>
                        {fc ? <span className="missed-card-full">全碼 {fc}</span> : null}
                        <span className="missed-card-count">錯 {x.n} 次</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="missed-grid">
                {missedCharList.map((x) => {
                  const item = CHARS.find((c) => c.c === x.id);
                  const starred = wordbookSet.has(x.id);
                  return (
                    <div key={x.id} className="missed-card is-interactive">
                      <button
                        type="button"
                        className={"missed-card-star" + (starred ? " is-starred" : "")}
                        data-testid="sidebar-missed-star"
                        data-char={x.id}
                        aria-pressed={starred}
                        aria-label={(starred ? "移出生字本：" : "加入生字本：") + x.id}
                        onClick={() => toggleWordbook(x.id)}
                      >
                        {starred ? "★" : "☆"}
                      </button>
                      <button
                        type="button"
                        className="missed-card-main"
                        data-testid="sidebar-missed-lookup"
                        data-char={x.id}
                        title={"查「" + x.id + "」字碼"}
                        onClick={() => openLookupFor(x.id)}
                      >
                        <span className="missed-card-glyph">{x.id}</span>
                        <span className="missed-card-code">{item ? fmtCodes(item.k.slice(0, 2)) : ""}</span>
                        <span className="missed-card-count">錯 {x.n} 次</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        ) : null}

        <footer className="footer-bar">
          <details className="sources-details">
            <summary>資料來源與授權說明</summary>
            <p className="sources-body">
              字根對照行易官網字根總表 boshiamy.com/image/root_all.jpg（並參考 boshiamy.then.tw/radical）。
              字碼取自 OpenVanilla 社群碼表 liu7.cin（github.com/rwu823/liu），並以 chinese-opendesktop/cin-tables 的 boshiamy.cin（liu57a）與維基百科「嘸蝦米輸入法」範例交叉核對。
              常用字依教育部《常用語詞調查報告書》「字頻總表」BIAU1（language.moe.gov.tw/001/Upload/files/SITE_CONTENT/M0001/PIN/biau1.htm）前 1000 字；預設完全隨機出題，並支援切換字頻加權模式（洗牌袋機制確保短時間內不重複，重開頁面可延續進度）。這不是行易官方商業碼表，少數字可能和官蝦版本不同；簡碼以空白鍵可直接出字的最短碼為準。查碼的繁簡對照取自 OpenCC（github.com/BYVoid/OpenCC）的 TSCharacters／STCharacters 字表，Apache-2.0 授權。
            </p>
          </details>
          <button type="button" className="ui-btn ui-btn-ghost" onClick={clearRecords}>
            清除紀錄
          </button>
        </footer>
      </div>
      {comboToastEl}
      {shortcutsOpen ? <ShortcutsDialog onClose={() => setShortcutsOpen(false)} /> : null}
      {showRpg ? (
        <Suspense fallback={null}>
          <RpgModal
            state={rpgState}
            soundOn={soundOn}
            onToggleSound={toggleSound}
            onClose={() => setShowRpg(false)}
            onDismissSession={() => commitRpg(clearSessionDelta(rpgRef.current))}
            onOpenChest={(tier: ChestTier) => {
              const res = openChest(rpgRef.current, tier);
              if (res.ok) commitRpg(res.state);
              return { ok: res.ok, error: res.error, item: res.item, gold: res.gold, dust: res.dust };
            }}
            onEquipItem={(id: string) => commitRpg(equipItem(rpgRef.current, id))}
            onEnhanceSlot={(slot: EquipSlot) => {
              const res = enhanceEquipped(rpgRef.current, slot);
              if (res.ok) commitRpg(res.state);
              return { ok: res.ok, error: res.error };
            }}
            onReforgeSlot={(slot: EquipSlot) => {
              const res = reforgeEquipped(rpgRef.current, slot);
              if (res.ok) commitRpg(res.state);
              return { ok: res.ok, error: res.error };
            }}
            onUpgradeForge={() => {
              const res = upgradeForge(rpgRef.current);
              if (res.ok) commitRpg(res.state);
              return { ok: res.ok, error: res.error };
            }}
            onTrainStat={(stat: TrainingStat) => {
              const res = trainStat(rpgRef.current, stat);
              if (res.ok) commitRpg(res.state);
              return { ok: res.ok, error: res.error };
            }}
            onSalvageItem={(id: string) => {
              const res = salvageItem(rpgRef.current, id);
              if (res.ok) commitRpg(res.state);
              return { ok: res.ok, dust: res.dust, gold: res.gold };
            }}
            onSalvageBulk={(maxRarity: "common" | "uncommon" | "rare") => {
              const res = salvageBulk(rpgRef.current, maxRarity);
              if (res.count > 0) commitRpg(res.state);
              return { count: res.count, dust: res.dust, gold: res.gold };
            }}
            onUpgradeSkill={(skillId) => {
              const res = upgradeSkill(rpgRef.current, skillId);
              if (res.ok) commitRpg(res.state);
              return { ok: res.ok, error: res.error };
            }}
            onToggleSkill={(skillId) => {
              const res = toggleEquipSkill(rpgRef.current, skillId);
              if (res.ok) commitRpg(res.state);
              return { ok: res.ok, error: res.error };
            }}
            onChallengeBoss={(): BossBattleResult => {
              const res = simulateBossBattle(rpgRef.current, "auto");
              commitRpg(res.state);
              pulseRpgCapsule();
              return res.result;
            }}
            onResetRpg={() => commitRpg(createInitialRpgState())}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
