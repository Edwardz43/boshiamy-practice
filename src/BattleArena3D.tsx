// Game-First 50/50 split-screen Three.js 3D Battle Arena component (蝦米無雙 3D).
// Desktop: keyboard-driven (a-z, Space/Enter, Backspace, /, Esc).
// Mobile: strictly zero <input>/<textarea>, paired directly with OnScreenKeyboard.

import { useCallback, useEffect, useMemo, useRef, useState, type JSX, type ReactNode } from "react";
import type { GrokTheme } from "./theme";
import type { Table } from "./articleText";
import {
  emptyBests,
  emptyStats,
  localDate,
  practiceStreakDays,
  type BackupFile,
  type BackupSettings,
  type DrillMode,
  type HistoryStore,
  type ImportMode,
  type PersonalBests,
  type SavedStats,
  type recordArenaProgress,
} from "./historyLogic";
import type { RpgState } from "./rpgLogic";
import type { ShortCharItem } from "./shortLogic";
import { loadTable } from "./tableLoader";
import {
  ARENA_AUTOFIRE_DELAY_MS,
  ARENA_DDA_TIERS,
  ARENA_DIFF_CYCLE,
  ARENA_FLAGS,
  ARENA_HERO_KEY,
  ARENA_PHRASE_FOCUSES,
  ARENA_PHRASE_FOCUS_KEY,
  ARENA_ROOT_FOCUSES,
  ARENA_ROOT_FOCUS_KEY,
  ARENA_RULE_KEY,
  ARENA_SHORT_FOCUSES,
  ARENA_SHORT_FOCUS_KEY,
  ARENA_SKILL_TIERS,
  ARENA_TRACKS,
  ARENA_TRACK_KEY,
  ARENA_TUNING,
  FANTASY_HEROES,
  claimArenaRelic,
  createArenaState,
  drawNextArenaQuestion,
  drawRelicChoices,
  evaluateArenaAutoFire,
  getRelicSpec,
  loadArenaAutoFire,
  loadArenaBgmOn,
  loadArenaBossRecent,
  loadArenaDda,
  loadArenaPrefs,
  pushArenaBossRecent,
  resolveArenaAnswer,
  resolveArenaSkip,
  resolveArenaTimeout,
  saveArenaAutoFire,
  saveArenaBgmOn,
  saveArenaBossRecent,
  saveArenaDda,
  saveArenaPref,
  setArenaDiffMode,
  startArenaBattle,
  zoneForIndex,
  type ArenaAttackKind,
  type ArenaDdaTier,
  type ArenaDiffMode,
  type ArenaPhraseFocus,
  type ArenaQuestion,
  type ArenaRelicId,
  type ArenaRootFocus,
  type ArenaRootSource,
  type ArenaRuleMode,
  type ArenaShortFocus,
  type ArenaState,
  type ArenaTrack,
  type FantasyHeroClass,
} from "./arenaLogic";
import {
  playArenaAchievementSound,
  playArenaAttackSound,
  playArenaBossBreakSound,
  playArenaBossSpawnSound,
  playArenaFeverSound,
  playArenaMissSound,
  playArenaRelicSound,
  playArenaShieldBlockSound,
  playArenaUltimateSound,
  startArenaBgm,
  stopArenaBgm,
  updateArenaBgm,
} from "./arenaAudio";
import { playKeySound, unlockAudio } from "./sound";
import { triggerHaptic } from "./haptics";
import { createArena3DEngine, type ArenaDiagnostics, type ArenaEngineHandle } from "./arena3dEngine";
import { OnScreenKeyboard } from "./OnScreenKeyboard";
import { useIsTouch } from "./useIsMobile";
import { ArenaMistakeScroll, type MistakeScrollTab } from "./ArenaMistakeScroll";
import { ArenaHistoryScroll, type ArenaHistoryTab } from "./ArenaHistoryScroll";
import { ArenaCustomPhraseDialog } from "./ArenaCustomPhraseDialog";
import { computeSlowKeyLevels, emptySlowStats, loadKbWeakGlow, saveKbWeakGlow, slowCharsWeightMap, type SlowRankItem, type SlowStats } from "./slowLogic";
import { advanceArenaDailySession, buildArenaDailyDeck, createArenaDailySession, finalizeArenaDailyRun, formatArenaDailyShareCard, type ArenaDailyRun, type ArenaDailySession } from "./arenaDailyLogic";
import { evaluateArenaBadges, getEquippedTitleSpec, type ArenaBadgeSpec } from "./arenaAchievementLogic";
import { lookup } from "./articleText";
import {
  advanceRevengeOnCorrect,
  clearResolvedArenaMistakes,
  countUnresolvedMistakes,
  createRevengeSession,
  loadArenaMistakes,
  markArenaMistakeResolved,
  mistakeIdForQuestion,
  mistakeToRevengeQuestion,
  recordArenaMistake,
  removeArenaMistake,
  rotateRevengeOnMissOrSkip,
  saveArenaMistakes,
  type ArenaMistakeItem,
  type ArenaMistakeReason,
  type ArenaRevengeSession,
} from "./arenaMistakeLogic";
import { decayMissMap } from "./weaknessLogic";

const MINI_KB_ROWS: string[][] = [
  ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
  ["a", "s", "d", "f", "g", "h", "j", "k", "l"],
  ["z", "x", "c", "v", "b", "n", "m"],
];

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
    /* ignore storage errors */
  }
}

const EMPTY_MISS_MAP: Record<string, number> = {};
const EMPTY_HISTORY: HistoryStore = { days: {} };
const FALLBACK_SETTINGS: BackupSettings = { autoNext: false };

function isEditableTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

type BannerState = {
  id: number;
  text: string;
  tone: "crit" | "ult" | "boss" | "level" | "ok" | "bad";
};

type ImpactTone = "hit" | "crit" | "ult" | "iaido" | "arcane" | "purify" | "step";

export interface ArenaDebugApi {
  getDiagnostics: () => ArenaDiagnostics | null;
  getState: () => ArenaState;
  getQuestion: () => ArenaQuestion;
  getAudioState: () => { soundOn: boolean; bgmOn: boolean };
  setHeroClass: (heroClass: FantasyHeroClass) => void;
  setDiffMode: (mode: ArenaDiffMode) => void;
  setBossActive: (active: boolean) => void;
  setZoneIndex: (zoneIndex: number) => void;
  setFeverActive: (active: boolean) => void;
  startBattle: () => void;
  triggerAttackDemo: (kind: ArenaAttackKind) => void;
  triggerSkillDemo: (kind: ArenaAttackKind) => void;
  triggerBossHitDemo: (remainingHp: number) => void;
  triggerRelicDraftDemo: () => void;
  claimRelicDemo: (index: number) => void;
  forceBossUltDemo: () => void;
  forceCritDemo: () => void;
  triggerUltimateDemo: () => void;
  getMistakes: () => { session: ArenaMistakeItem[]; recent: ArenaMistakeItem[] };
  getRevenge: () => ArenaRevengeSession | null;
  openMistakeScroll: (tab?: MistakeScrollTab) => void;
  openHistoryScroll: (tab?: ArenaHistoryTab) => void;
  triggerChestCelebrate: () => void;
  triggerBossEntranceDemo: () => void;
  startDailyRaid: () => void;
  completeDailyStepDemo: (ok?: boolean, isCrit?: boolean) => void;
  getSlowStats: () => SlowStats;
  getAchievements: () => { equippedTitleId?: string; unlocked: string[] };
  getCustomPhrases: () => string[];
  openCustomPhraseDialog: () => void;
}

declare global {
  interface Window {
    __ARENA3D_DEBUG__?: ArenaDebugApi;
  }
}

export default function BattleArena3D(props: {
  theme: GrokTheme;
  isMobile: boolean;
  roots: readonly ArenaRootSource[];
  chars: readonly ShortCharItem[];
  reps: Record<string, string>;
  missChars: Record<string, number>;
  missRoots?: Record<string, number>;
  wordbook: string[];
  history?: HistoryStore;
  stats?: SavedStats;
  settings?: BackupSettings;
  bests?: PersonalBests;
  bestCombo?: number;
  dailyGoal?: number;
  rpg?: RpgState;
  slowStats?: SlowStats;
  customPhrases?: string[];
  charPrimaryCode?: Record<string, string>;
  soundOn: boolean;
  hapticOn?: boolean;
  sheetOpen?: boolean;
  onToggleSound: () => void;
  onToggleHaptic?: () => void;
  onOpenSettings?: () => void;
  onExitToClassic: (mode?: "roots" | "chars" | "short") => void;
  onOpenClassicHistory?: () => void;
  onImportBackup?: (data: BackupFile, mode: ImportMode) => void;
  onArenaRecord?: (update: Parameters<typeof recordArenaProgress>[1]) => void;
  onRecordSlowSample?: (sample: { kind: "char" | "root"; key: string; ms: number; ok: boolean; primaryCode?: string }) => void;
  onUpdateCustomPhrases?: (list: string[]) => void;
  onRecordArenaDaily?: (run: ArenaDailyRun) => number;
  onEquipArenaTitle?: (badgeId: string | null) => void;
  onToggleWordbook?: (ch: string) => void;
  onAddWordbookMany?: (chars: string[]) => void;
  onLookupChar?: (ch: string) => void;
  onAttempt?: (info: {
    mode: DrillMode;
    ch?: string;
    rootKey?: string;
    correct: boolean;
    ms: number;
  }) => void;
  onMiss?: (info: { ch?: string; rootKey?: string }) => void;
  mobileModeStrip?: ReactNode;
  mobileRpgCapsule?: ReactNode;
  mobileSheets?: ReactNode;
}): JSX.Element {
  const { theme, isMobile, roots, chars, reps, missChars, wordbook, history, soundOn, hapticOn } = props;
  const isTouch = useIsTouch();
  const missRoots = props.missRoots ?? EMPTY_MISS_MAP;
  const slowStats = useMemo(() => props.slowStats ?? emptySlowStats(), [props.slowStats]);
  const slowStatsRef = useRef(slowStats);
  slowStatsRef.current = slowStats;
  const customPhrases = useMemo(() => props.customPhrases ?? [], [props.customPhrases]);
  const customPhrasesRef = useRef(customPhrases);
  customPhrasesRef.current = customPhrases;
  const [kbWeakGlow, setKbWeakGlow] = useState<boolean>(() => loadKbWeakGlow(safeGetItem));
  const weakKeyLevels = useMemo(() => computeSlowKeyLevels(slowStats, missRoots), [slowStats, missRoots]);

  const initialPrefs = useMemo(() => loadArenaPrefs(safeGetItem), []);
  const initialDda = useMemo(() => loadArenaDda(safeGetItem, history), []);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<ArenaEngineHandle | null>(null);
  const questionIdRef = useRef(1);
  const recentKeysRef = useRef<string[]>([]);
  const recentBossKeysRef = useRef<string[]>(loadArenaBossRecent(safeGetItem));
  const questionStartRef = useRef<number>(Date.now());
  const bannerSeqRef = useRef(1);
  const bannerTimerRef = useRef<number | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const impactSeqRef = useRef(1);
  const impactTimerRef = useRef<number | null>(null);
  const lastKeyFlashRef = useRef<number | null>(null);

  const [state, setState] = useState<ArenaState>(() =>
    createArenaState({ ...initialPrefs, dda: initialDda, phase: "ready" }),
  );
  const stateRef = useRef(state);
  stateRef.current = state;

  const [phraseTable, setPhraseTable] = useState<Table | null>(null);

  // Preload liu-table.json in background on mount so all tracks and boss stages access full pools
  useEffect(() => {
    if (phraseTable) return;
    let alive = true;
    loadTable()
      .then((tbl) => {
        if (alive) setPhraseTable(tbl);
      })
      .catch(() => {
        /* fallback CHARS pools remain active */
      });
    return () => {
      alive = false;
    };
  }, [phraseTable]);

  // Persist DDA state & sync 3D enemy speed multiplier
  useEffect(() => {
    saveArenaDda(safeSetItem, state.dda);
    engineRef.current?.setDifficultyScale(ARENA_DDA_TIERS[state.dda.tier].enemySpeedMult);
  }, [state.dda]);

  const poolData = useMemo(() => {
    const diagSlow = slowCharsWeightMap(slowStats);
    const mergedSlow = Object.assign(Object.create(null) as Record<string, number>, state.dda.slowChars);
    for (const [k, v] of Object.entries(diagSlow)) {
      mergedSlow[k] = Math.max(mergedSlow[k] ?? 0, v);
    }
    return {
      roots,
      chars,
      reps,
      missChars,
      missRoots,
      slowChars: mergedSlow,
      wordbook,
      customPhrases,
      phraseTable,
      ddaTier: state.dda.tier,
      track: state.track,
      rootFocus: state.rootFocus ?? "all",
      shortFocus: state.shortFocus ?? "all",
      phraseFocus: state.phraseFocus ?? "all",
    };
  }, [roots, chars, reps, missChars, missRoots, slowStats, state.dda.slowChars, state.dda.tier, wordbook, customPhrases, phraseTable, state.track, state.rootFocus, state.shortFocus, state.phraseFocus]);
  const poolDataRef = useRef(poolData);
  poolDataRef.current = poolData;
  const bestsRef = useRef(props.bests);
  bestsRef.current = props.bests;

  const [question, setQuestion] = useState<ArenaQuestion>(() => {
    const draw = drawNextArenaQuestion({
      id: questionIdRef.current++,
      data: {
        roots,
        chars,
        reps,
        missChars,
        missRoots,
        slowChars: initialDda.slowChars,
        wordbook,
        phraseTable: null,
        ddaTier: initialDda.tier,
        track: initialPrefs.track,
        rootFocus: initialPrefs.rootFocus,
        shortFocus: initialPrefs.shortFocus,
      },
      isMobile: isTouch,
      isBossUlt: false,
      recentKeys: [],
    });
    recentKeysRef.current = [draw.key];
    return draw.question;
  });
  const questionRef = useRef(question);
  questionRef.current = question;

  const [typed, setTyped] = useState("");
  const typedRef = useRef(typed);
  typedRef.current = typed;

  const setTypedSync = useCallback((next: string) => {
    typedRef.current = next;
    setTyped(next);
  }, []);

  const [autoFireOn, setAutoFireOn] = useState<boolean>(() =>
    loadArenaAutoFire(safeGetItem, isTouch),
  );
  const autoFireRef = useRef(autoFireOn);
  autoFireRef.current = autoFireOn;
  const autoFireTimerRef = useRef<number | null>(null);

  const clearAutoFireTimer = useCallback(() => {
    if (autoFireTimerRef.current != null) {
      window.clearTimeout(autoFireTimerRef.current);
      autoFireTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearAutoFireTimer, [clearAutoFireTimer]);

  const [showHint, setShowHint] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [banner, setBanner] = useState<BannerState | null>(null);
  const [killFlash, setKillFlash] = useState<string | null>(null);
  const [impactCallout, setImpactCallout] = useState<{
    id: number;
    label: string;
    value?: string;
    tone: ImpactTone;
  } | null>(null);
  const [bgmOn, setBgmOn] = useState<boolean>(() => loadArenaBgmOn(safeGetItem));
  const [docHidden, setDocHidden] = useState<boolean>(() =>
    typeof document !== "undefined" ? Boolean(document.hidden) : false,
  );
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [modelsReady, setModelsReady] = useState(false);

  const [sessionMistakes, setSessionMistakes] = useState<ArenaMistakeItem[]>([]);
  const sessionMistakesRef = useRef(sessionMistakes);
  sessionMistakesRef.current = sessionMistakes;

  const [recentMistakes, setRecentMistakes] = useState<ArenaMistakeItem[]>(() =>
    loadArenaMistakes(safeGetItem),
  );
  const recentMistakesRef = useRef(recentMistakes);
  recentMistakesRef.current = recentMistakes;

  const [mistakeScrollOpen, setMistakeScrollOpen] = useState(false);
  const [mistakeScrollTab, setMistakeScrollTab] = useState<MistakeScrollTab>("session");
  const [historyScrollOpen, setHistoryScrollOpen] = useState(false);
  const [historyScrollTab, setHistoryScrollTab] = useState<ArenaHistoryTab>("overview");
  const [customPhraseOpen, setCustomPhraseOpen] = useState(false);
  const [dailySession, setDailySession] = useState<ArenaDailySession | null>(null);
  const dailySessionRef = useRef<ArenaDailySession | null>(null);
  dailySessionRef.current = dailySession;
  const [dailyResult, setDailyResult] = useState<{ run: ArenaDailyRun; streak: number } | null>(null);
  const [dailyCopyState, setDailyCopyState] = useState<"idle" | "ok" | "fail">("idle");
  const [dailyCopyMsg, setDailyCopyMsg] = useState("");
  const dailyCopyTimerRef = useRef<number | null>(null);
  const dailyCopyLastMsgRef = useRef("");
  const [bossEntrance, setBossEntrance] = useState<{ id: number; name: string } | null>(null);
  const bossEntranceSeqRef = useRef(1);
  const bossEntranceTimerRef = useRef<number | null>(null);
  const runNoMissSinceFlagRef = useRef(true);
  const [achToastQueue, setAchToastQueue] = useState<ArenaBadgeSpec[]>([]);
  const [achAnnounce, setAchAnnounce] = useState("");
  const achTimerRef = useRef<number | null>(null);
  const achFocusedRef = useRef(false);
  const achSubmittedRef = useRef<Set<string>>(new Set());

  const [revenge, setRevenge] = useState<ArenaRevengeSession | null>(null);
  const relicDraftActive = state.phase === "playing" && state.pendingRelicChoices.length > 0;
  const revengeRef = useRef(revenge);
  revengeRef.current = revenge;

  useEffect(() => {
    saveArenaMistakes(safeSetItem, recentMistakes);
  }, [recentMistakes]);

  const recordMistakeFor = useCallback(
    (q: ArenaQuestion, reason: ArenaMistakeReason, typedRaw?: string) => {
      const now = Date.now();
      setSessionMistakes((prev) => recordArenaMistake(prev, q, { reason, typed: typedRaw, now }));
      setRecentMistakes((prev) => recordArenaMistake(prev, q, { reason, typed: typedRaw, now }));
    },
    [],
  );

  const updateMistakeTyped = useCallback((id: string, typedRaw: string) => {
    const clean = typedRaw.trim().toLowerCase().replace(/[^a-z]/g, "").slice(0, 8);
    const updater = (prev: ArenaMistakeItem[]) =>
      prev.map((it) =>
        it.id === id ? { ...it, lastReason: "wrong" as const, lastTyped: clean || undefined } : it,
      );
    setSessionMistakes(updater);
    setRecentMistakes(updater);
  }, []);

  const resolveMistakeId = useCallback((id: string) => {
    const now = Date.now();
    setSessionMistakes((prev) => markArenaMistakeResolved(prev, id, now));
    setRecentMistakes((prev) => markArenaMistakeResolved(prev, id, now));
  }, []);

  const openMistakeScroll = useCallback((preferredTab?: MistakeScrollTab) => {
    clearAutoFireTimer();
    const nextTab: MistakeScrollTab =
      preferredTab ??
      (sessionMistakesRef.current.length > 0
        ? "session"
        : recentMistakesRef.current.length > 0
          ? "recent"
          : "session");
    setMistakeScrollTab(nextTab);
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setHistoryScrollOpen(false);
    setMistakeScrollOpen(true);
  }, [clearAutoFireTimer]);

  const handleCloseMistakeScroll = useCallback(() => {
    setMistakeScrollOpen(false);
  }, []);

  const openHistoryScroll = useCallback((preferredTab?: ArenaHistoryTab) => {
    clearAutoFireTimer();
    if (preferredTab) setHistoryScrollTab(preferredTab);
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setMistakeScrollOpen(false);
    setHistoryScrollOpen(true);
  }, [clearAutoFireTimer]);

  const handleCloseHistoryScroll = useCallback(() => {
    setHistoryScrollOpen(false);
  }, []);

  const handleRemoveMistake = useCallback((id: string, source: MistakeScrollTab) => {
    if (source === "session") {
      setSessionMistakes((prev) => removeArenaMistake(prev, id));
    } else {
      setRecentMistakes((prev) => removeArenaMistake(prev, id));
    }
  }, []);

  const handleClearResolvedMistakes = useCallback((source: MistakeScrollTab) => {
    if (source === "session") {
      setSessionMistakes((prev) => clearResolvedArenaMistakes(prev));
    } else {
      setRecentMistakes((prev) => clearResolvedArenaMistakes(prev));
    }
  }, []);

  const handleClearRecentAll = useCallback(() => {
    setRecentMistakes([]);
  }, []);

  const reducedMotion = useMemo(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  const showBanner = useCallback((text: string, tone: BannerState["tone"], durationMs = 1500) => {
    if (bannerTimerRef.current != null) window.clearTimeout(bannerTimerRef.current);
    setBanner({ id: bannerSeqRef.current++, text, tone });
    bannerTimerRef.current = window.setTimeout(() => {
      setBanner(null);
      bannerTimerRef.current = null;
    }, durationMs);
  }, []);

  const flashKillText = useCallback((text: string) => {
    if (feedbackTimerRef.current != null) window.clearTimeout(feedbackTimerRef.current);
    setKillFlash(text);
    feedbackTimerRef.current = window.setTimeout(() => {
      setKillFlash(null);
      feedbackTimerRef.current = null;
    }, 1300);
  }, []);

  const showImpactCallout = useCallback((label: string, tone: ImpactTone, value?: string) => {
    if (impactTimerRef.current != null) window.clearTimeout(impactTimerRef.current);
    setImpactCallout({ id: impactSeqRef.current++, label, value, tone });
    impactTimerRef.current = window.setTimeout(() => {
      setImpactCallout(null);
      impactTimerRef.current = null;
    }, tone === "ult" || tone === "arcane" ? 1360 : 1060);
  }, []);

  const showBossEntranceBanner = useCallback((name: string) => {
    if (bossEntranceTimerRef.current != null) window.clearTimeout(bossEntranceTimerRef.current);
    setBossEntrance({ id: bossEntranceSeqRef.current++, name });
    bossEntranceTimerRef.current = window.setTimeout(() => {
      setBossEntrance(null);
      bossEntranceTimerRef.current = null;
    }, 2100);
  }, []);

  const streakDays = useMemo(() => practiceStreakDays(history ?? EMPTY_HISTORY, localDate()), [history]);
  const equippedTitle = useMemo(() => getEquippedTitleSpec(props.bests?.arena), [props.bests?.arena]);
  const todayDailyRun = props.bests?.arenaDaily?.runs[localDate()];
  const anyDialogOpen = mistakeScrollOpen || historyScrollOpen || customPhraseOpen || Boolean(props.sheetOpen);
  const activeAchToast = !anyDialogOpen && achToastQueue.length > 0 ? achToastQueue[0] : null;

  // Evaluate achievements whenever arena stats or streak change
  useEffect(() => {
    const arenaStats = props.bests?.arena;
    if (!arenaStats) return;
    const ev = evaluateArenaBadges({ arena: arenaStats, streakDays, today: localDate() });
    const fresh = ev.newlyUnlocked.filter((b) => !achSubmittedRef.current.has(b.id));
    if (fresh.length === 0) return;
    for (const b of fresh) achSubmittedRef.current.add(b.id);
    props.onArenaRecord?.({ unlockedBadges: ev.nextUnlockedMap });
    if (soundOn) playArenaAchievementSound();
    setAchToastQueue((q) => [...q, ...fresh]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.bests?.arena, streakDays, soundOn]);

  // Auto-dismiss active achievement toast after 4.2s (paused if focused or behind a modal dialog)
  useEffect(() => {
    if (!activeAchToast) return;
    const msg = `解鎖成就勳章：${activeAchToast.title}（${activeAchToast.desc}）`;
    const docWithNotify = document as unknown as { ariaNotify?: (t: string) => void };
    if (typeof docWithNotify.ariaNotify === "function") {
      try {
        docWithNotify.ariaNotify(msg);
      } catch {
        setAchAnnounce(msg);
      }
    } else {
      setAchAnnounce(msg);
    }
    if (achFocusedRef.current) return;
    if (achTimerRef.current != null) window.clearTimeout(achTimerRef.current);
    achTimerRef.current = window.setTimeout(() => {
      setAchToastQueue((q) => q.slice(1));
      achTimerRef.current = null;
    }, 4200);
    return () => {
      if (achTimerRef.current != null) {
        window.clearTimeout(achTimerRef.current);
        achTimerRef.current = null;
      }
    };
  }, [activeAchToast]);

  const recordSlowForQ = useCallback(
    (q: ArenaQuestion, ms: number, ok: boolean) => {
      if (!props.onRecordSlowSample) return;
      if (q.sourceChar) {
        props.onRecordSlowSample({
          kind: "char",
          key: q.sourceChar,
          ms,
          ok,
          primaryCode: q.codes[0],
        });
      } else if (q.sourceRootKey) {
        props.onRecordSlowSample({
          kind: "root",
          key: q.sourceRootKey,
          ms,
          ok,
        });
      }
    },
    [props],
  );

  const handleCopyDailyShare = useCallback(async () => {
    if (!dailyResult) return;
    const text = formatArenaDailyShareCard(dailyResult.run, {
      titleBadge: equippedTitle ? `${equippedTitle.icon} ${equippedTitle.title}` : undefined,
      streak: dailyResult.streak,
    });
    let ok = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(text);
        ok = true;
      } else {
        throw new Error("no clipboard");
      }
    } catch {
      // Temporary fallback only if Clipboard API fails (never left in DOM)
      const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;inset-block-start:0;opacity:0";
      document.body.appendChild(ta);
      ta.select();
      try {
        ok = document.execCommand("copy");
      } catch {
        ok = false;
      } finally {
        ta.remove();
        prevFocus?.focus({ preventScroll: true });
      }
    }
    if (dailyCopyTimerRef.current != null) window.clearTimeout(dailyCopyTimerRef.current);
    let msg = ok ? "已複製戰績卡" : "複製失敗";
    if (msg === dailyCopyLastMsgRef.current) msg += "\u00A0";
    dailyCopyLastMsgRef.current = msg;
    setDailyCopyState(ok ? "ok" : "fail");
    setDailyCopyMsg("");
    requestAnimationFrame(() => setDailyCopyMsg(msg));
    dailyCopyTimerRef.current = window.setTimeout(() => {
      setDailyCopyState("idle");
      setDailyCopyMsg("");
      dailyCopyTimerRef.current = null;
    }, 2200);
  }, [dailyResult, equippedTitle]);

  const pushRecent = useCallback((key: string) => {
    recentKeysRef.current = [key, ...recentKeysRef.current.filter((k) => k !== key)].slice(0, 16);
  }, []);

  const drawNext = useCallback(
    (opts?: {
      track?: ArenaTrack;
      rootFocus?: ArenaRootFocus;
      shortFocus?: ArenaShortFocus;
      phraseFocus?: ArenaPhraseFocus;
      isBossUlt?: boolean;
      ddaTier?: ArenaDdaTier;
      slowChars?: Record<string, number>;
      missChars?: Record<string, number>;
      missRoots?: Record<string, number>;
      bossHp?: number;
      bossMaxHp?: number;
      raidStep?: number;
      heroClass?: FantasyHeroClass;
      relics?: Partial<Record<ArenaRelicId, number>>;
    }) => {
      const cur = stateRef.current;
      const nextTrack = opts?.track ?? cur.track;
      const nextTier = opts?.ddaTier ?? cur.dda.tier;
      const nextSlowChars = opts?.slowChars ?? cur.dda.slowChars;
      const draw = drawNextArenaQuestion({
        id: questionIdRef.current++,
        data: {
          ...poolDataRef.current,
          track: nextTrack,
          rootFocus: opts?.rootFocus ?? cur.rootFocus ?? "all",
          shortFocus: opts?.shortFocus ?? cur.shortFocus ?? "all",
          phraseFocus: opts?.phraseFocus ?? cur.phraseFocus ?? "all",
          ddaTier: nextTier,
          slowChars: nextSlowChars,
          missChars: opts?.missChars ?? poolDataRef.current.missChars,
          missRoots: opts?.missRoots ?? poolDataRef.current.missRoots,
        },
        isMobile: isTouch,
        isBossUlt: Boolean(opts?.isBossUlt),
        recentKeys: recentKeysRef.current,
        recentBossKeys: recentBossKeysRef.current,
        skin: "fantasy",
        heroClass: opts?.heroClass ?? cur.heroClass,
        relics: opts?.relics ?? cur.relics,
        bossHp: opts?.bossHp ?? cur.bossHp,
        bossMaxHp: opts?.bossMaxHp ?? cur.bossMaxHp,
        raidStep: opts?.raidStep ?? cur.raidStep,
      });
      pushRecent(draw.key);
      if (draw.question.isBossUlt) {
        recentBossKeysRef.current = pushArenaBossRecent(recentBossKeysRef.current, draw.key);
        saveArenaBossRecent(safeSetItem, recentBossKeysRef.current);
      }
      clearAutoFireTimer();
      questionStartRef.current = Date.now();
      questionRef.current = draw.question;
      setQuestion(draw.question);
      setTypedSync("");
      setShowHint(false);
      setElapsedMs(0);
    },
    [clearAutoFireTimer, isTouch, pushRecent, setTypedSync],
  );

  const previewWeakDecay = useCallback((q: ArenaQuestion) => {
    const curPool = poolDataRef.current;
    let nextMissChars = curPool.missChars;
    let nextMissRoots = curPool.missRoots;
    let weakNote = "";
    let weakGraduatedBanner = "";
    if (q.sourceChar) {
      const prevMap = curPool.missChars ?? EMPTY_MISS_MAP;
      const prevCnt = prevMap[q.sourceChar] ?? 0;
      if (prevCnt > 0) {
        const dec = decayMissMap(prevMap, q.sourceChar);
        nextMissChars = dec.next;
        if (dec.graduated) {
          weakNote = "✓ 已移出弱點";
          weakGraduatedBanner = `✨ 弱點「${q.sourceChar}」已畢業移出！`;
        } else {
          weakNote = `弱點 -1（剩 ${prevCnt - 1}）`;
        }
      }
    } else if (q.sourceRootKey) {
      const prevMap = curPool.missRoots ?? EMPTY_MISS_MAP;
      const prevCnt = prevMap[q.sourceRootKey] ?? 0;
      if (prevCnt > 0) {
        const dec = decayMissMap(prevMap, q.sourceRootKey);
        nextMissRoots = dec.next;
        if (dec.graduated) {
          weakNote = "✓ 已移出弱點";
          weakGraduatedBanner = `✨ 弱點「${q.prompt}」已畢業移出！`;
        } else {
          weakNote = `弱點 -1（剩 ${prevCnt - 1}）`;
        }
      }
    }
    return { nextMissChars, nextMissRoots, weakNote, weakGraduatedBanner };
  }, []);

  // Mount Three.js 3D engine once; clean dispose on unmount
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let initialResetDone = false;
    const engine = createArena3DEngine(canvas, {
      initialSkin: stateRef.current.skin,
      initialHeroClass: stateRef.current.heroClass,
      isMobile,
      reducedMotion,
      onModelsLoaded: (loaded) => {
        setModelsReady(loaded);
        if (loaded && !initialResetDone) {
          initialResetDone = true;
          questionStartRef.current = Date.now();
          setElapsedMs(0);
        }
      },
    });
    engine.setDifficultyScale(ARENA_DDA_TIERS[stateRef.current.dda.tier].enemySpeedMult);
    engine.setStandby(stateRef.current.phase === "ready");
    engine.setZoneIndex(stateRef.current.zoneIndex);
    engine.setFeverActive(stateRef.current.feverActive);
    engineRef.current = engine;
    const raf = window.requestAnimationFrame(() => {
      questionStartRef.current = Date.now();
      setElapsedMs(0);
    });
    return () => {
      window.cancelAnimationFrame(raf);
      engine.dispose();
      engineRef.current = null;
      if (bannerTimerRef.current != null) window.clearTimeout(bannerTimerRef.current);
      if (feedbackTimerRef.current != null) window.clearTimeout(feedbackTimerRef.current);
      if (impactTimerRef.current != null) window.clearTimeout(impactTimerRef.current);
      if (lastKeyFlashRef.current != null) window.clearTimeout(lastKeyFlashRef.current);
      if (bossEntranceTimerRef.current != null) window.clearTimeout(bossEntranceTimerRef.current);
      if (achTimerRef.current != null) window.clearTimeout(achTimerRef.current);
      if (dailyCopyTimerRef.current != null) window.clearTimeout(dailyCopyTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onVis = () => setDocHidden(Boolean(document.hidden));
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  useEffect(() => {
    const shouldPlay =
      bgmOn &&
      !docHidden &&
      !props.sheetOpen &&
      !mistakeScrollOpen &&
      !historyScrollOpen &&
      !customPhraseOpen &&
      state.phase !== "paused" &&
      state.phase !== "gameover";
    if (!shouldPlay) {
      stopArenaBgm();
      return;
    }
    const intensity =
      state.phase === "ready"
        ? "standby"
        : state.bossActive || state.feverActive
          ? "high"
          : "normal";
    startArenaBgm({ zoneIndex: state.zoneIndex, intensity });
    updateArenaBgm({ zoneIndex: state.zoneIndex, intensity });
  }, [
    bgmOn,
    docHidden,
    props.sheetOpen,
    mistakeScrollOpen,
    historyScrollOpen,
    customPhraseOpen,
    state.phase,
    state.bossActive,
    state.feverActive,
    state.zoneIndex,
  ]);

  useEffect(() => {
    return () => {
      stopArenaBgm();
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setHeroClass(state.heroClass);
  }, [state.heroClass]);

  useEffect(() => {
    engineRef.current?.setBossActive(state.bossActive);
  }, [state.bossActive]);

  useEffect(() => {
    engineRef.current?.setZoneIndex(state.zoneIndex);
  }, [state.zoneIndex]);

  useEffect(() => {
    engineRef.current?.setFeverActive(state.feverActive);
  }, [state.feverActive]);

  useEffect(() => {
    engineRef.current?.setEliteActive(Boolean(question.isElite && !state.bossActive && state.phase === "playing"));
  }, [question.isElite, state.bossActive, state.phase]);

  useEffect(() => {
    engineRef.current?.setPaused(
      state.phase === "paused" ||
        state.phase === "gameover" ||
        Boolean(props.sheetOpen) ||
        mistakeScrollOpen ||
        historyScrollOpen ||
        customPhraseOpen ||
        relicDraftActive,
    );
  }, [state.phase, props.sheetOpen, mistakeScrollOpen, historyScrollOpen, customPhraseOpen, relicDraftActive]);

  useEffect(() => {
    engineRef.current?.setStandby(state.phase === "ready");
  }, [state.phase]);

  useEffect(() => {
    engineRef.current?.setReducedMotion(reducedMotion);
  }, [reducedMotion]);

  const loadRevengeItem = useCallback(
    (item: ArenaMistakeItem, keepHint = false) => {
      const rq = mistakeToRevengeQuestion(item, questionIdRef.current++, reps, {
        ddaTier: stateRef.current.dda.tier,
        isMobile: isTouch,
      });
      clearAutoFireTimer();
      questionStartRef.current = Date.now();
      questionRef.current = rq;
      setQuestion(rq);
      setTypedSync("");
      setShowHint(keepHint);
      setElapsedMs(0);
    },
    [clearAutoFireTimer, isTouch, reps, setTypedSync],
  );

  const handleStartRevenge = useCallback(
    (source: MistakeScrollTab) => {
      const list = source === "session" ? sessionMistakesRef.current : recentMistakesRef.current;
      const cur = stateRef.current;
      const returnPhase = cur.phase === "paused" ? "playing" : cur.phase;
      const session = createRevengeSession(list, source, returnPhase);
      if (!session) return;
      if (soundOn) unlockAudio();
      setMistakeScrollOpen(false);
      setRevenge(session);
      setState((s) => ({
        ...s,
        phase: "playing",
        bossActive: false,
        lastFeedback: `⚔️ 錯題復仇戰開始！共 ${session.total} 題（免扣心）`,
        lastVerdict: "ok",
      }));
      loadRevengeItem(session.queue[0], false);
      showBanner(`⚔️ 錯題復仇戰！共 ${session.total} 題（免扣心）`, "level", 1600);
    },
    [loadRevengeItem, showBanner, soundOn],
  );

  const handleExitRevenge = useCallback(() => {
    const rev = revengeRef.current;
    if (!rev) return;
    setRevenge(null);
    const backPhase = rev.returnPhase;
    setState((s) => ({
      ...s,
      phase: backPhase,
      lastFeedback: "已結束錯題復仇戰",
      lastVerdict: "ok",
    }));
    if (backPhase === "playing") {
      drawNext({ isBossUlt: false, ddaTier: stateRef.current.dda.tier, slowChars: stateRef.current.dda.slowChars });
    }
    showBanner("已返回原本戰場", "ok", 1100);
  }, [drawNext, showBanner]);

  const launchDailyRaid = useCallback(
    (overrideHero?: FantasyHeroClass) => {
      const cur = stateRef.current;
      if (soundOn) unlockAudio();
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      setRevenge(null);
      setDailyResult(null);
      setSessionMistakes([]);
      runNoMissSinceFlagRef.current = true;
      const today = localDate();
      const deck = buildArenaDailyDeck(today, poolDataRef.current, isTouch);
      const session = createArenaDailySession(today, deck);
      dailySessionRef.current = session;
      setDailySession(session);
      saveArenaPref(safeSetItem, ARENA_TRACK_KEY, "daily");
      const nextState = startArenaBattle({
        ...createArenaState({
          skin: "fantasy",
          heroClass: overrideHero ?? cur.heroClass,
          track: "daily",
          rootFocus: cur.rootFocus,
          shortFocus: cur.shortFocus,
          phraseFocus: cur.phraseFocus,
          ruleMode: "zen",
          dda: cur.dda,
        }),
        phase: "ready",
      });
      setState(nextState);
      engineRef.current?.setBossActive(false);
      engineRef.current?.setZoneIndex(0, true);
      engineRef.current?.setFeverActive(false);
      props.onArenaRecord?.({ sessionStart: true, ddaTier: cur.dda.tier });
      if (deck.length > 0) {
        const firstQ = deck[0].question;
        clearAutoFireTimer();
        questionStartRef.current = Date.now();
        questionRef.current = firstQ;
        setQuestion(firstQ);
        setTypedSync("");
        setShowHint(false);
        setElapsedMs(0);
      }
      showBanner("⚡ 每日快刷副本 15 關！開始迎擊！", "level", 1600);
    },
    [clearAutoFireTimer, isTouch, props, setTypedSync, showBanner, soundOn],
  );

  const handleStartSlowDrill = useCallback(
    (items: SlowRankItem[]) => {
      if (items.length === 0) return;
      const built: ArenaMistakeItem[] = [];
      for (const it of items) {
        const fromChars = chars.find((c) => c.c === it.char);
        const tblEntry = phraseTable ? lookup(phraseTable, it.char) : null;
        const codes = fromChars?.k ?? tblEntry?.k ?? [];
        if (codes.length === 0) continue;
        built.push({
          id: `char:${it.char}`,
          track: "chars",
          prompt: it.char,
          sourceChar: it.char,
          codes: codes.map((c) => c.toLowerCase()),
          selectCodes: (fromChars?.a ?? tblEntry?.a ?? []).map((c) => c.toLowerCase()),
          displayCode: codes[0].toUpperCase(),
          subLabel: `慢字特訓 · 均 ${(it.emaMs / 1000).toFixed(1)}s`,
          hintText: `均 ${(it.emaMs / 1000).toFixed(1)}s · 猶豫 ${it.slowCount} 次`,
          missCount: Math.max(1, it.slowCount),
          lastReason: "timeout",
          lastMissedAt: Date.now(),
          resolved: false,
        });
      }
      if (built.length === 0) return;
      const cur = stateRef.current;
      const returnPhase = cur.phase === "paused" ? "playing" : cur.phase;
      const session = createRevengeSession(built, "recent", returnPhase);
      if (!session) return;
      if (soundOn) unlockAudio();
      setDailySession(null);
      dailySessionRef.current = null;
      setRevenge(session);
      setState((s) => ({
        ...s,
        phase: "playing",
        bossActive: false,
        lastFeedback: `🔥 慢字特訓開始！共 ${session.total} 字（1.8s 內快速擊破加速畢業）`,
        lastVerdict: "ok",
      }));
      loadRevengeItem(session.queue[0], false);
      showBanner(`🔥 慢字特訓！共 ${session.total} 字（免扣心）`, "level", 1600);
    },
    [chars, loadRevengeItem, phraseTable, showBanner, soundOn],
  );

  const advanceDailyStep = useCallback(
    (outcome: { ok: boolean; isCrit: boolean; ms: number; killsAdded: number; q: ArenaQuestion; reason?: ArenaMistakeReason; typedRaw?: string }) => {
      const ds = dailySessionRef.current;
      if (!ds) return;
      if (!outcome.ok) {
        recordMistakeFor(outcome.q, outcome.reason ?? "wrong", outcome.typedRaw);
      }
      const nextDs = advanceArenaDailySession(ds, {
        ok: outcome.ok,
        isCrit: outcome.isCrit,
        ms: outcome.ms,
        killsAdded: outcome.killsAdded,
      });
      dailySessionRef.current = nextDs;
      setDailySession(nextDs);
      if (nextDs.finished) {
        const run = finalizeArenaDailyRun(nextDs, stateRef.current.heroClass);
        const streak = props.onRecordArenaDaily ? props.onRecordArenaDaily(run) : 1;
        setDailyResult({ run, streak });
        setState((s) => ({
          ...s,
          phase: "gameover",
          bossActive: false,
          bossHp: 0,
          totalKills: nextDs.kills,
          maxCombo: Math.max(s.maxCombo, nextDs.maxCombo),
          correct: nextDs.ok,
          answered: nextDs.total,
          critCount: nextDs.critCount,
          ultCount: nextDs.bossCleared ? 1 : 0,
        }));
        engineRef.current?.setBossActive(false);
        if (run.bossCleared) engineRef.current?.triggerFlagChestCelebration();
        if (soundOn) playArenaUltimateSound("fantasy");
        showBanner(`🏆 每日快刷通關！評價 ${run.grade}！`, "ult", 2200);
        return;
      }
      const nextItem = nextDs.deck[nextDs.index];
      const enteringBoss = nextItem.stageKind === "boss1" || nextItem.stageKind === "boss2" || nextItem.stageKind === "boss3";
      const wasBoss = ds.deck[ds.index]?.stageKind?.startsWith("boss") ?? false;
      setState((s) => ({
        ...s,
        bossActive: enteringBoss,
        bossHp: enteringBoss ? nextDs.bossHp : 0,
        bossMaxHp: 3,
        totalKills: nextDs.kills,
        combo: nextDs.combo,
        maxCombo: Math.max(s.maxCombo, nextDs.maxCombo),
        correct: nextDs.ok,
        answered: nextDs.index,
        critCount: nextDs.critCount,
        lastFeedback: outcome.ok
          ? `✓ ${outcome.isCrit ? "暴擊" : "命中"} · ${nextItem.stageLabel}`
          : `未命中（正解 ${outcome.q.displayCode}）· ${nextItem.stageLabel}`,
        lastVerdict: outcome.ok ? (outcome.isCrit ? "crit" : "ok") : "bad",
      }));
      if (enteringBoss && !wasBoss) {
        if (soundOn) playArenaBossSpawnSound();
        showBossEntranceBanner(stateRef.current.bossName);
      }
      clearAutoFireTimer();
      questionStartRef.current = Date.now();
      questionRef.current = nextItem.question;
      setQuestion(nextItem.question);
      setTypedSync("");
      setShowHint(false);
      setElapsedMs(0);
    },
    [clearAutoFireTimer, props, recordMistakeFor, setTypedSync, showBanner, showBossEntranceBanner, soundOn],
  );

  const handleStartBattle = useCallback(() => {
    const cur = stateRef.current;
    if (cur.phase !== "ready") return;
    if (cur.track === "daily") {
      launchDailyRaid();
      return;
    }
    if (soundOn) unlockAudio();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setRevenge(null);
    setDailySession(null);
    dailySessionRef.current = null;
    setDailyResult(null);
    setSessionMistakes([]);
    runNoMissSinceFlagRef.current = true;
    setState((s) => startArenaBattle(s));
    props.onArenaRecord?.({ sessionStart: true, ddaTier: cur.dda.tier });
    drawNext({
      track: cur.track,
      isBossUlt: false,
      ddaTier: cur.dda.tier,
      slowChars: cur.dda.slowChars,
    });
    showBanner("⚔️ 戰鬥開始！全速迎擊！", "ok", 1100);
  }, [drawNext, launchDailyRaid, props, showBanner, soundOn]);

  const handleTimeout = useCallback(() => {
    const cur = stateRef.current;
    const q = questionRef.current;
    if (cur.phase !== "playing" || cur.ruleMode !== "arcade" || revengeRef.current) return;
    clearAutoFireTimer();
    const res = resolveArenaTimeout(cur, q, { isMobile: isTouch });
    setState(res.state);
    if (res.shieldBlocked) {
      engineRef.current?.triggerShieldBlock();
      if (soundOn) playArenaShieldBlockSound();
      if (isTouch) triggerHaptic("hit", hapticOn);
    } else {
      engineRef.current?.triggerMiss();
      if (soundOn) playArenaMissSound();
      if (isTouch) triggerHaptic("miss", hapticOn);
    }
    runNoMissSinceFlagRef.current = false;
    recordSlowForQ(q, q.timeLimitMs, false);
    recordMistakeFor(q, "timeout");
    props.onAttempt?.({
      mode: "arena",
      ch: q.sourceChar,
      rootKey: q.sourceRootKey,
      correct: false,
      ms: q.timeLimitMs,
    });
    props.onMiss?.({ ch: q.sourceChar, rootKey: q.sourceRootKey });
    if (dailySessionRef.current) {
      advanceDailyStep({ ok: false, isCrit: false, ms: q.timeLimitMs, killsAdded: 0, q, reason: "timeout" });
      return;
    }
    if (q.isBossUlt) {
      showBanner(`魔王題逾時 · 免扣心！保留 ${res.state.ultCharge}/${res.state.ultTarget} 能量`, "bad", 1600);
    } else if (res.shieldBlocked) {
      showBanner(`🛡️ 聖光護盾抵擋逾時扣心！（保留 ${res.state.combo} 連斬）`, "level", 1450);
    } else if (res.state.phase === "gameover") {
      showBanner("防線失守！按 Enter 再戰", "bad", 2000);
      return;
    } else if (res.ddaChanged) {
      const nextSpec = ARENA_DDA_TIERS[res.ddaChanged.to];
      showBanner(`🛡️ 節奏調整：${nextSpec.badge}`, "ok", 1450);
    } else {
      showBanner(`時間到（正解 ${q.displayCode}）`, "bad", 1200);
    }
    drawNext({
      isBossUlt: false,
      ddaTier: res.state.dda.tier,
      slowChars: res.state.dda.slowChars,
      bossHp: q.isBossUlt ? 0 : res.state.bossHp,
    });
  }, [advanceDailyStep, clearAutoFireTimer, drawNext, hapticOn, isTouch, props, recordMistakeFor, recordSlowForQ, showBanner, soundOn]);

  // Smooth countdown timer (paused on gameover/paused/sheetOpen/mistakeScrollOpen/historyScrollOpen/relicDraftActive)
  useEffect(() => {
    if (state.phase !== "playing" || props.sheetOpen || mistakeScrollOpen || historyScrollOpen || customPhraseOpen || relicDraftActive) return;
    questionStartRef.current = Date.now() - elapsedMs;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      const dt = Math.max(0, Date.now() - questionStartRef.current);
      if (revengeRef.current) {
        setElapsedMs(dt);
        return;
      }
      if (stateRef.current.ruleMode === "arcade" && dt >= questionRef.current.timeLimitMs) {
        setElapsedMs(questionRef.current.timeLimitMs);
        handleTimeout();
      } else {
        setElapsedMs(dt);
      }
    }, 50);
    return () => window.clearInterval(id);
    // Intentionally re-arm when phase, question, phraseIndex, ruleMode, sheet, scroll, or relic draft changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase, state.ruleMode, question.id, question.phraseIndex, props.sheetOpen, mistakeScrollOpen, historyScrollOpen, customPhraseOpen, relicDraftActive, handleTimeout]);

  const submitAnswer = useCallback(
    (rawOverride?: string) => {
      const cur = stateRef.current;
      const q = questionRef.current;
      if (cur.phase !== "playing") return;
      const raw = (rawOverride ?? typedRef.current).trim();
      if (!raw) return;
      clearAutoFireTimer();

      const ms = Math.max(10, Date.now() - questionStartRef.current);

      // Revenge drill mode: zero heart loss, zero DDA downshift, purify queue & decay weakness
      const rev = revengeRef.current;
      if (rev) {
        const code = raw.toLowerCase();
        const isCorrect =
          code.length > 0 && (q.codes.includes(code) || (q.selectCodes?.includes(code) ?? false));
        if (isCorrect) {
          const hitShort = Boolean(q.shortCodes?.includes(code));
          const isCrit = ms <= q.critWindowMs;
          const attackKind: ArenaAttackKind =
            q.sourceRootKey ? "basic" : hitShort ? "iaido" : "purify";
          const adv = advanceRevengeOnCorrect(rev);
          const dec = previewWeakDecay(q);
          const weakSuffix = dec.weakNote ? ` · ${dec.weakNote}` : "";
          recordSlowForQ(q, ms, true);
          resolveMistakeId(adv.clearedItem.id);
          props.onAttempt?.({
            mode: "arena",
            ch: q.sourceChar,
            rootKey: q.sourceRootKey,
            correct: true,
            ms,
          });
          if (adv.completed) {
            setRevenge(null);
            engineRef.current?.triggerAttack("ult", Math.max(10, cur.combo + 1), { isCrit: true });
            if (soundOn) playArenaUltimateSound("fantasy");
            if (isTouch) triggerHaptic("ult", hapticOn);
            flashKillText(`🏆 復仇全清！淨化 ${rev.total} 題${weakSuffix}`);
            showImpactCallout("🏆 淨化全清", "ult", `${rev.total}/${rev.total}`);
            showBanner(`🏆 復仇全清！已淨化全部 ${rev.total} 道錯題`, "ult", 2200);
            const backPhase = rev.returnPhase;
            setState((s) => ({
              ...s,
              phase: backPhase,
              lastFeedback: `🏆 錯題復仇全清！（${rev.total}/${rev.total}）${weakSuffix}`,
              lastVerdict: "ult",
            }));
            if (backPhase === "playing") {
              drawNext({
                isBossUlt: false,
                ddaTier: cur.dda.tier,
                slowChars: cur.dda.slowChars,
                missChars: dec.nextMissChars,
                missRoots: dec.nextMissRoots,
              });
            }
          } else {
            setRevenge(adv.next);
            engineRef.current?.triggerAttack(attackKind, cur.combo + 1, { isCrit });
            if (soundOn) playArenaAttackSound("fantasy", attackKind, isCrit);
            if (isTouch) triggerHaptic(isCrit || hitShort ? "crit" : "hit", hapticOn);
            flashKillText(`✓ 已復仇「${q.prompt}」（${adv.next.cleared}/${adv.next.total}）${weakSuffix}`);
            showImpactCallout(
              hitShort ? "⚡ 居合復仇" : "✨ 復仇淨化",
              hitShort ? "iaido" : "purify",
              `${adv.next.cleared}/${adv.next.total}`,
            );
            if (dec.weakGraduatedBanner) {
              showBanner(dec.weakGraduatedBanner, "level", 1450);
            }
            setState((s) => ({
              ...s,
              lastFeedback: `✓ 已復仇「${q.prompt}」· 尚餘 ${adv.next.queue.length} 題${weakSuffix}`,
              lastVerdict: isCrit ? "crit" : "ok",
            }));
            loadRevengeItem(adv.next.queue[0], false);
          }
        } else {
          engineRef.current?.triggerMiss();
          if (soundOn) playArenaMissSound();
          if (isTouch) triggerHaptic("miss", hapticOn);
          const curItem = rev.queue[0];
          if (curItem) updateMistakeTyped(curItem.id, raw);
          const rotated = rotateRevengeOnMissOrSkip(rev);
          setRevenge(rotated);
          if (rev.queue.length <= 1) {
            setTypedSync("");
            setShowHint(true);
            setState((s) => ({
              ...s,
              lastFeedback: `再試一次！正解 ${q.displayCode}（已顯示提示）`,
              lastVerdict: "bad",
            }));
            showBanner(`再試一次 · 正解 ${q.displayCode}`, "bad", 1400);
          } else {
            setState((s) => ({
              ...s,
              lastFeedback: `未命中 · 正解 ${q.displayCode}（已排回隊尾再戰）`,
              lastVerdict: "bad",
            }));
            showBanner(`未命中 · 正解 ${q.displayCode}（已排回隊尾）`, "bad", 1300);
            loadRevengeItem(rotated.queue[0], false);
          }
        }
        return;
      }

      const dsLive = dailySessionRef.current;
      if (dsLive) {
        const code = raw.toLowerCase();
        const isOk = code.length > 0 && (q.codes.includes(code) || (q.selectCodes?.includes(code) ?? false));
        recordSlowForQ(q, ms, isOk);
        props.onAttempt?.({ mode: "arena", ch: q.sourceChar, rootKey: q.sourceRootKey, correct: isOk, ms });
        if (isOk) {
          const hitShort = Boolean(q.shortCodes?.includes(code));
          const isCrit = ms <= q.critWindowMs;
          const killsAdded = q.isBossUlt ? 45 : hitShort ? 28 : isCrit ? 22 : 12;
          const atkKind: ArenaAttackKind = q.isBossUlt ? "ult" : hitShort ? "iaido" : isCrit ? "crit" : "heavy";
          engineRef.current?.triggerAttack(atkKind, dsLive.combo + 1, { isCrit });
          if (soundOn) playArenaAttackSound("fantasy", atkKind, isCrit, 0.6, cur.heroClass);
          if (isTouch) triggerHaptic(q.isBossUlt ? "ult" : isCrit ? "crit" : "hit", hapticOn);
          showImpactCallout(q.isBossUlt ? "💥 魔王破盾" : hitShort ? "⚡ 居合" : isCrit ? "⚡ 暴擊" : "🔥 命中", q.isBossUlt ? "ult" : hitShort ? "iaido" : isCrit ? "crit" : "hit", `+${killsAdded}`);
          if (hitShort) props.onArenaRecord?.({ iaidoKillsDelta: 1 });
          if (q.phraseChars && q.phraseIndex != null && q.phraseIndex < q.phraseChars.length - 1) {
            const nextIdx = q.phraseIndex + 1;
            const nextChar = q.phraseChars[nextIdx];
            const nextPq: ArenaQuestion = {
              ...q,
              prompt: nextChar.ch,
              codes: nextChar.codes,
              selectCodes: nextChar.selectCodes,
              shortCodes: nextChar.shortCodes,
              displayCode: nextChar.displayCode,
              hintText: nextChar.hintText,
              sourceChar: nextChar.ch,
              phraseIndex: nextIdx,
            };
            questionStartRef.current = Date.now();
            questionRef.current = nextPq;
            setQuestion(nextPq);
            setTypedSync("");
            setShowHint(false);
            setElapsedMs(0);
            return;
          }
          advanceDailyStep({ ok: true, isCrit, ms, killsAdded, q });
        } else {
          engineRef.current?.triggerMiss();
          if (soundOn) playArenaMissSound();
          if (isTouch) triggerHaptic("miss", hapticOn);
          props.onMiss?.({ ch: q.sourceChar, rootKey: q.sourceRootKey });
          advanceDailyStep({ ok: false, isCrit: false, ms, killsAdded: 0, q, reason: "wrong", typedRaw: raw });
        }
        return;
      }

      const res = resolveArenaAnswer(cur, q, raw, ms, { isMobile: isTouch });

      if (res.ok) {
        recordSlowForQ(q, ms, true);
        const dec = previewWeakDecay(q);
        const weakSuffix = dec.weakNote ? ` · ${dec.weakNote}` : "";
        setState(
          weakSuffix
            ? { ...res.state, lastFeedback: `${res.state.lastFeedback}${weakSuffix}` }
            : res.state,
        );
        resolveMistakeId(mistakeIdForQuestion(q));
        if (q.sourceChar) {
          resolveMistakeId(`char:${q.sourceChar}`);
          if (res.usedShort) resolveMistakeId(`short:${q.sourceChar}`);
        }
        props.onAttempt?.({
          mode: "arena",
          ch: q.sourceChar,
          rootKey: q.sourceRootKey,
          correct: true,
          ms,
        });
        const wasCleanFlag = Boolean(res.isUlt && runNoMissSinceFlagRef.current);
        if (res.isUlt) runNoMissSinceFlagRef.current = true;
        props.onArenaRecord?.({
          killsDelta: res.killsGained,
          runKills: res.state.totalKills,
          combo: res.state.combo,
          bossDelta: res.isUlt ? 1 : 0,
          flags: res.state.flags,
          ddaTier: res.state.dda.tier,
          level: res.state.level,
          iaidoKillsDelta: res.attackKind === "iaido" || res.shortUpgraded ? 1 : 0,
          noHitFlagDelta: wasCleanFlag ? 1 : 0,
          heroWinClass: res.isUlt ? cur.heroClass : undefined,
        });
        const nextDdaOpts = {
          ddaTier: res.state.dda.tier,
          slowChars: res.state.dda.slowChars,
          missChars: dec.nextMissChars,
          missRoots: dec.nextMissRoots,
          bossHp: res.state.bossHp,
          bossMaxHp: res.state.bossMaxHp,
          raidStep: res.state.raidStep,
          relics: res.state.relics,
        };
        if (res.feverTriggered && soundOn) {
          playArenaFeverSound();
        }
        const passiveTag = res.passiveTriggered ? ` · ${res.passiveTriggered}` : "";
        if (res.isUlt) {
          engineRef.current?.triggerFlagChestCelebration();
          engineRef.current?.triggerAttack("ult", res.state.combo, {
            isCrit: res.isCrit,
            extraBurst: res.extraBurst,
          });
          if (soundOn) playArenaUltimateSound("fantasy");
          if (isTouch) triggerHaptic("ult", hapticOn);
          flashKillText(`💥 必殺爆發！擊破 ${res.killsGained} 體${weakSuffix}${passiveTag}`);
          showImpactCallout("💥 奧義討伐", "ult", `+${res.killsGained}`);
          const zoneText = res.zoneChanged ? ` · 進入 ${res.zoneChanged.icon}${res.zoneChanged.name}` : "";
          showBanner(`🏆 討伐 ${cur.bossName}！奪旗 ${res.state.flags}/${res.state.maxFlags}${zoneText}`, "ult", 2400);
          drawNext({ isBossUlt: false, ...nextDdaOpts });
        } else if (res.bossHit) {
          engineRef.current?.triggerBossHit(res.bossHit.remainingHp, res.bossHit.maxHp, res.isCrit);
          if (soundOn) playArenaBossBreakSound(res.bossHit.remainingHp);
          if (isTouch) triggerHaptic("crit", hapticOn);
          const dmgText = res.bossHit.damage >= 2 ? `重錘破盾 -${res.bossHit.damage}` : `破盾 -${res.bossHit.damage}`;
          flashKillText(`⚔️ ${dmgText}！${cur.bossName} 剩 ${res.bossHit.remainingHp}/${res.bossHit.maxHp}${passiveTag}`);
          showImpactCallout(`⚔️ ${dmgText}`, "crit", `+${res.killsGained}`);
          showBanner(
            res.bossHit.remainingHp === 1
              ? `🔥 魔王破綻全開！下一擊必殺終結（免扣心）`
              : `⚔️ 破盾成功！剩餘 ${res.bossHit.remainingHp}/${res.bossHit.maxHp} 護盾`,
            "boss",
            1700,
          );
          drawNext({ isBossUlt: true, ...nextDdaOpts });
        } else if (res.phraseCompleted === false && res.nextQuestion && res.phraseStep) {
          const chargeRatio = res.event.chargeRatio ?? 0.5;
          engineRef.current?.triggerAttack("phrase-step", res.state.combo, {
            isCrit: res.isCrit,
            chargeRatio,
            extraBurst: res.extraBurst,
          });
          if (soundOn) playArenaAttackSound("fantasy", "phrase-step", res.isCrit, chargeRatio, cur.heroClass);
          if (isTouch) triggerHaptic(res.isCrit ? "crit" : "hit", hapticOn);
          showImpactCallout(`✦ 蓄力 ${res.phraseStep.index}/${res.phraseStep.total}`, "step", `+${res.killsGained}`);
          flashKillText(`${res.event.label}${weakSuffix}`);
          if (res.feverTriggered) {
            showBanner(`🔥 無雙覺醒！全擊破 ×${ARENA_TUNING.FEVER_KILL_MULT}！`, "crit", 1500);
          } else if (res.ddaChanged) {
            const spec = ARENA_DDA_TIERS[res.ddaChanged.to];
            const tMs = isTouch ? spec.timeMobileMs : spec.timeDesktopMs;
            showBanner(
              res.ddaChanged.to > res.ddaChanged.from
                ? `⬆️ 段位提升：${spec.badge}（限時 ${(tMs / 1000).toFixed(1)}s · 擊破 ${spec.killMult}×）`
                : `🛡️ 節奏調整：${spec.badge}`,
              res.ddaChanged.to > res.ddaChanged.from ? "level" : "ok",
              1800,
            );
          } else if (res.levelUp) {
            showBanner(`✨ 升級 Lv.${res.state.level}！`, "level", 1600);
          } else if (dec.weakGraduatedBanner) {
            showBanner(dec.weakGraduatedBanner, "level", 1600);
          }
          questionStartRef.current = Date.now();
          questionRef.current = res.nextQuestion;
          setQuestion(res.nextQuestion);
          setTypedSync("");
          setShowHint(false);
          setElapsedMs(0);
        } else {
          const tierSpec = ARENA_SKILL_TIERS[res.skillTier];
          const tone: ImpactTone =
            res.attackKind === "arcane"
              ? "arcane"
              : res.attackKind === "iaido"
                ? "iaido"
                : res.attackKind === "purify"
                  ? "purify"
                  : res.isCrit
                    ? "crit"
                    : "hit";
          engineRef.current?.triggerAttack(res.attackKind, res.state.combo, {
            isCrit: res.isCrit,
            extraBurst: res.extraBurst,
          });
          if (isTouch) {
            triggerHaptic(
              res.attackKind === "arcane"
                ? "ult"
                : res.isCrit || res.attackKind === "iaido"
                  ? "crit"
                  : "hit",
              hapticOn,
            );
          }
          showImpactCallout(`${tierSpec.icon} ${res.skillName}`, tone, `+${res.killsGained}`);
          if (res.bossSpawned) {
            if (soundOn) playArenaBossSpawnSound();
            showBossEntranceBanner(cur.bossName);
            flashKillText(`${tierSpec.icon} ${res.skillName}！擊破 ${res.killsGained} 體${weakSuffix}${passiveTag}`);
            showBanner(`👑 ${cur.bossName} 現身！3 段破盾免扣心戰`, "boss", 2100);
            drawNext({ isBossUlt: true, ...nextDdaOpts });
          } else {
            if (soundOn) playArenaAttackSound("fantasy", res.attackKind, res.isCrit, 0.5, cur.heroClass);
            flashKillText(`${tierSpec.icon} ${res.skillName}！擊破 ${res.killsGained} 體${weakSuffix}${passiveTag}`);
            if (res.feverTriggered) {
              showBanner(`🔥 無雙覺醒！全擊破 ×${ARENA_TUNING.FEVER_KILL_MULT}！`, "crit", 1500);
            } else if (res.ddaChanged) {
              const spec = ARENA_DDA_TIERS[res.ddaChanged.to];
              const tMs = isTouch ? spec.timeMobileMs : spec.timeDesktopMs;
              showBanner(
                res.ddaChanged.to > res.ddaChanged.from
                  ? `⬆️ 段位提升：${spec.badge}（限時 ${(tMs / 1000).toFixed(1)}s · 擊破 ${spec.killMult}×）`
                  : `🛡️ 節奏調整：${spec.badge}`,
                res.ddaChanged.to > res.ddaChanged.from ? "level" : "ok",
                1800,
              );
            } else if (res.levelUp) {
              showBanner(`✨ 升級 Lv.${res.state.level}！`, "level", 1600);
            } else if (dec.weakGraduatedBanner) {
              showBanner(dec.weakGraduatedBanner, "level", 1600);
            } else if (res.passiveTriggered) {
              showBanner(`${res.passiveTriggered}！`, "crit", 1300);
            } else if (res.attackKind === "arcane") {
              showBanner(`🌟 ${res.skillName}「${q.phraseText ?? q.prompt}」！全場奧義爆破！`, "crit", 1500);
            } else if (res.shortUpgraded) {
              showBanner("⚡ 簡碼觸發居合瞬斬！雙倍集氣！", "crit", 1300);
            } else if (res.isCrit && res.usedShort && (cur.track === "short" || q.isElite)) {
              showBanner("⚡ 居合瞬斬！雙倍集氣！", "crit", 1100);
            } else if (res.isCrit) {
              showBanner(`⚡ ${(q.critWindowMs / 1000).toFixed(1)} 秒內爆擊・${res.skillName}！`, "crit", 1050);
            }
            drawNext({ isBossUlt: false, ...nextDdaOpts });
          }
        }
      } else {
        setState(res.state);
        if (res.shieldBlocked) {
          engineRef.current?.triggerShieldBlock();
          if (soundOn) playArenaShieldBlockSound();
          if (isTouch) triggerHaptic("hit", hapticOn);
        } else {
          engineRef.current?.triggerMiss();
          if (soundOn) playArenaMissSound();
          if (isTouch) triggerHaptic("miss", hapticOn);
        }
        runNoMissSinceFlagRef.current = false;
        recordSlowForQ(q, ms, false);
        recordMistakeFor(q, "wrong", raw);
        props.onAttempt?.({
          mode: "arena",
          ch: q.sourceChar,
          rootKey: q.sourceRootKey,
          correct: false,
          ms,
        });
        props.onMiss?.({ ch: q.sourceChar, rootKey: q.sourceRootKey });
        if (q.isBossUlt) {
          showBanner(`魔王題未中（正解 ${q.displayCode}）· 免扣心！`, "bad", 1600);
          drawNext({ isBossUlt: false, ddaTier: res.state.dda.tier, slowChars: res.state.dda.slowChars, bossHp: 0 });
        } else if (res.shieldBlocked) {
          showBanner(`🛡️ 聖光護盾抵擋扣心！（保留 ${res.state.combo} 連斬）`, "level", 1450);
          setTypedSync("");
          if (cur.ruleMode === "arcade") {
            drawNext({ isBossUlt: false, ddaTier: res.state.dda.tier, slowChars: res.state.dda.slowChars });
          }
        } else if (res.state.phase === "gameover") {
          showBanner("防線失守！按 Enter 再戰", "bad", 2000);
        } else if (res.ddaChanged) {
          const spec = ARENA_DDA_TIERS[res.ddaChanged.to];
          showBanner(`🛡️ 節奏調整：${spec.badge}`, "ok", 1450);
          setTypedSync("");
          if (cur.ruleMode === "arcade") {
            drawNext({ isBossUlt: false, ddaTier: res.state.dda.tier, slowChars: res.state.dda.slowChars });
          }
        } else {
          showBanner(`未命中 · 正解 ${q.displayCode}`, "bad", 1200);
          setTypedSync("");
          if (cur.ruleMode === "arcade") {
            drawNext({ isBossUlt: false, ddaTier: res.state.dda.tier, slowChars: res.state.dda.slowChars });
          }
        }
      }
    },
    [
      advanceDailyStep,
      clearAutoFireTimer,
      drawNext,
      flashKillText,
      hapticOn,
      isTouch,
      loadRevengeItem,
      previewWeakDecay,
      props,
      recordMistakeFor,
      recordSlowForQ,
      resolveMistakeId,
      setTypedSync,
      showBanner,
      showBossEntranceBanner,
      showImpactCallout,
      soundOn,
      updateMistakeTyped,
    ],
  );

  const handleSkip = useCallback(() => {
    const cur = stateRef.current;
    const q = questionRef.current;
    if (cur.phase !== "playing") return;
    clearAutoFireTimer();
    const rev = revengeRef.current;
    if (rev) {
      const rotated = rotateRevengeOnMissOrSkip(rev);
      setRevenge(rotated);
      if (rev.queue.length <= 1) {
        setTypedSync("");
        setShowHint(true);
        showBanner(`略過（正解 ${q.displayCode} · 最後 1 題已顯示提示）`, "bad", 1350);
      } else {
        showBanner(`略過（正解 ${q.displayCode} · 已排回隊尾）`, "bad", 1300);
        loadRevengeItem(rotated.queue[0], false);
      }
      return;
    }
    if (dailySessionRef.current) {
      advanceDailyStep({ ok: false, isCrit: false, ms: Math.max(10, Date.now() - questionStartRef.current), killsAdded: 0, q, reason: "skip" });
      return;
    }
    runNoMissSinceFlagRef.current = false;
    const res = resolveArenaSkip(cur, q);
    setState(res.state);
    recordMistakeFor(q, "skip");
    if (!q.isBossUlt) {
      props.onMiss?.({ ch: q.sourceChar, rootKey: q.sourceRootKey });
    }
    showBanner(res.event.label, "bad", 1300);
    drawNext({ isBossUlt: false });
  }, [advanceDailyStep, clearAutoFireTimer, drawNext, loadRevengeItem, props, recordMistakeFor, setTypedSync, showBanner]);

  const handleRestart = useCallback(() => {
    clearAutoFireTimer();
    const cur = stateRef.current;
    if (cur.track === "daily") {
      launchDailyRaid();
      return;
    }
    setRevenge(null);
    setDailySession(null);
    dailySessionRef.current = null;
    setDailyResult(null);
    setSessionMistakes([]);
    runNoMissSinceFlagRef.current = true;
    const next = createArenaState({
      skin: cur.skin,
      heroClass: cur.heroClass,
      track: cur.track,
      rootFocus: cur.rootFocus,
      shortFocus: cur.shortFocus,
      phraseFocus: cur.phraseFocus,
      ruleMode: cur.ruleMode,
      dda: cur.dda,
    });
    setState(next);
    props.onArenaRecord?.({ sessionStart: true, ddaTier: cur.dda.tier });
    engineRef.current?.setBossActive(false);
    engineRef.current?.setZoneIndex(0, true);
    engineRef.current?.setFeverActive(false);
    drawNext({
      track: cur.track,
      rootFocus: cur.rootFocus,
      shortFocus: cur.shortFocus,
      phraseFocus: cur.phraseFocus,
      isBossUlt: false,
      ddaTier: cur.dda.tier,
      slowChars: cur.dda.slowChars,
      bossHp: 0,
      raidStep: 0,
      relics: {},
    });
    showBanner("🔥 戰場重啟！全速開轟！", "ok", 1100);
  }, [clearAutoFireTimer, drawNext, launchDailyRaid, props, showBanner]);

  const applyDiffMode = useCallback(
    (nextMode: ArenaDiffMode) => {
      const cur = stateRef.current;
      const nextDda = setArenaDiffMode(cur.dda, nextMode);
      setState((s) => ({ ...s, dda: nextDda }));
      const spec = ARENA_DDA_TIERS[nextDda.tier];
      const tMs = isTouch ? spec.timeMobileMs : spec.timeDesktopMs;
      showBanner(
        nextMode === "auto"
          ? `🔄 已切換自動調階（目前 ${spec.badge}）`
          : `🎯 鎖定難度：${spec.badge}（限時 ${(tMs / 1000).toFixed(1)}s · 擊破 ${spec.killMult}×）`,
        nextMode === "t5" ? "boss" : "ok",
        1450,
      );
      drawNext({ isBossUlt: false, ddaTier: nextDda.tier, slowChars: nextDda.slowChars });
    },
    [drawNext, isTouch, showBanner],
  );

  const handleCycleDiffMode = useCallback(() => {
    const idx = ARENA_DIFF_CYCLE.indexOf(stateRef.current.dda.mode);
    const nextMode = ARENA_DIFF_CYCLE[(idx + 1) % ARENA_DIFF_CYCLE.length];
    applyDiffMode(nextMode);
  }, [applyDiffMode]);

  const handleToggleBgm = useCallback(() => {
    setBgmOn((prev) => {
      const next = !prev;
      saveArenaBgmOn(safeSetItem, next);
      if (next) {
        unlockAudio(true);
        showBanner("🎵 背景氛圍音：開啟", "ok", 1100);
      } else {
        showBanner("🔇 背景氛圍音：關閉", "ok", 1100);
      }
      return next;
    });
  }, [showBanner]);

  const handleSwitchHeroClass = useCallback((nextClass: FantasyHeroClass) => {
    saveArenaPref(safeSetItem, ARENA_HERO_KEY, nextClass);
    setState((s) => ({ ...s, heroClass: nextClass, classCounter: 0 }));
    const meta = FANTASY_HEROES.find((h) => h.id === nextClass);
    if (meta) {
      showBanner(
        `${meta.icon} 切換職業：${meta.label.replace(meta.icon, "").trim()}（被動「${meta.passiveName}」）`,
        "ok",
        1400,
      );
    }
  }, [showBanner]);

  const handleSwitchTrack = useCallback(
    (nextTrack: ArenaTrack) => {
      if (revengeRef.current) setRevenge(null);
      if (nextTrack === "daily") {
        if (stateRef.current.phase === "ready") {
          saveArenaPref(safeSetItem, ARENA_TRACK_KEY, "daily");
          setState((s) => ({ ...s, track: "daily" }));
          return;
        }
        launchDailyRaid();
        return;
      }
      if (dailySessionRef.current) {
        setDailySession(null);
        dailySessionRef.current = null;
        setDailyResult(null);
      }
      saveArenaPref(safeSetItem, ARENA_TRACK_KEY, nextTrack);
      setState((s) => ({ ...s, track: nextTrack }));
      drawNext({ track: nextTrack, isBossUlt: false });
    },
    [drawNext, launchDailyRaid],
  );

  const handleSwitchPhraseFocus = useCallback(
    (nextFocus: ArenaPhraseFocus) => {
      if (revengeRef.current) setRevenge(null);
      saveArenaPref(safeSetItem, ARENA_PHRASE_FOCUS_KEY, nextFocus);
      setState((s) => ({ ...s, phraseFocus: nextFocus }));
      drawNext({ track: "phrases", phraseFocus: nextFocus, isBossUlt: false });
    },
    [drawNext],
  );

  const handleToggleKbWeakGlow = useCallback(() => {
    setKbWeakGlow((prev) => {
      const next = !prev;
      saveKbWeakGlow(safeSetItem, next);
      showBanner(next ? "✨ 弱鍵微光：已開啟" : "弱鍵微光：已關閉", "ok", 1100);
      return next;
    });
  }, [showBanner]);

  const handleSwitchRootFocus = useCallback(
    (nextFocus: ArenaRootFocus) => {
      if (revengeRef.current) setRevenge(null);
      saveArenaPref(safeSetItem, ARENA_ROOT_FOCUS_KEY, nextFocus);
      setState((s) => ({ ...s, rootFocus: nextFocus }));
      drawNext({ track: "roots", rootFocus: nextFocus, isBossUlt: false });
    },
    [drawNext],
  );

  const handleSwitchShortFocus = useCallback(
    (nextFocus: ArenaShortFocus) => {
      if (revengeRef.current) setRevenge(null);
      saveArenaPref(safeSetItem, ARENA_SHORT_FOCUS_KEY, nextFocus);
      setState((s) => ({ ...s, shortFocus: nextFocus }));
      drawNext({ track: "short", shortFocus: nextFocus, isBossUlt: false });
    },
    [drawNext],
  );

  const handleToggleRule = useCallback(() => {
    setState((s) => {
      const nextRule: ArenaRuleMode = s.ruleMode === "arcade" ? "zen" : "arcade";
      saveArenaPref(safeSetItem, ARENA_RULE_KEY, nextRule);
      showBanner(
        nextRule === "zen" ? "🛡️ 護心模式：不限時不扣心（保留 2s 爆擊）" : "⚡ 街機模式：3 心限時挑戰",
        "ok",
        1300,
      );
      return {
        ...s,
        ruleMode: nextRule,
        hearts: nextRule === "zen" ? s.maxHearts : s.hearts,
        phase: s.phase === "gameover" && nextRule === "zen" ? "playing" : s.phase,
      };
    });
  }, [showBanner]);

  const handleToggleAutoFire = useCallback(() => {
    clearAutoFireTimer();
    setAutoFireOn((prev) => {
      const next = !prev;
      autoFireRef.current = next;
      saveArenaAutoFire(safeSetItem, next);
      showBanner(
        next ? "⚡ 自動開火：已開啟（滿碼即出招）" : "⌨ 自動開火：已關閉（按空白鍵出招）",
        "ok",
        1300,
      );
      return next;
    });
  }, [clearAutoFireTimer, showBanner]);

  const handleTogglePause = useCallback(() => {
    clearAutoFireTimer();
    setState((s) => {
      if (s.phase === "gameover" || s.phase === "ready") return s;
      return { ...s, phase: s.phase === "paused" ? "playing" : "paused" };
    });
  }, [clearAutoFireTimer]);

  const pressLetter = useCallback(
    (letter: string) => {
      const l = letter.toLowerCase();
      if (soundOn) {
        unlockAudio();
        playKeySound();
      }
      if (lastKeyFlashRef.current != null) window.clearTimeout(lastKeyFlashRef.current);
      setActiveKey(l);
      lastKeyFlashRef.current = window.setTimeout(() => setActiveKey(null), 160);

      const cur = stateRef.current;
      if (cur.phase !== "playing" || cur.pendingRelicChoices.length > 0) return;
      clearAutoFireTimer();
      const q = questionRef.current;
      if (Boolean(q.sourceRootKey) && !q.isBossUlt) {
        setTypedSync(l);
        submitAnswer(l);
        return;
      }
      const next = (typedRef.current + l).slice(0, 6);
      setTypedSync(next);

      if (autoFireRef.current) {
        const verdict = evaluateArenaAutoFire(q, next);
        if (verdict === "immediate") {
          submitAnswer(next);
        } else if (verdict === "delayed") {
          const targetQId = q.id;
          const targetPhraseIdx = q.phraseIndex ?? 0;
          autoFireTimerRef.current = window.setTimeout(() => {
            autoFireTimerRef.current = null;
            const liveState = stateRef.current;
            const liveQ = questionRef.current;
            if (
              liveState.phase !== "playing" ||
              liveState.pendingRelicChoices.length > 0 ||
              liveQ.id !== targetQId ||
              (liveQ.phraseIndex ?? 0) !== targetPhraseIdx ||
              typedRef.current !== next
            ) {
              return;
            }
            submitAnswer(next);
          }, ARENA_AUTOFIRE_DELAY_MS);
        }
      }
    },
    [clearAutoFireTimer, setTypedSync, soundOn, submitAnswer],
  );

  const pressDelete = useCallback(() => {
    const cur = stateRef.current;
    if (cur.phase !== "playing" || cur.pendingRelicChoices.length > 0) return;
    clearAutoFireTimer();
    setTypedSync(typedRef.current.slice(0, -1));
  }, [clearAutoFireTimer, setTypedSync]);

  const handleClaimRelic = useCallback(
    (relicId: ArenaRelicId, autoPicked = false) => {
      const cur = stateRef.current;
      if (!cur.pendingRelicChoices.includes(relicId)) return;
      const claimed = claimArenaRelic(cur, relicId);
      setState(claimed.state);
      questionStartRef.current = Date.now();
      setElapsedMs(0);
      if (soundOn) playArenaRelicSound();
      flashKillText(
        autoPicked
          ? `✨ 自動收錄：${claimed.relic.icon} ${claimed.relic.name}`
          : `✨ 收錄秘寶：${claimed.relic.icon} ${claimed.relic.name} Lv.${claimed.stacks}`,
      );
      showBanner(
        autoPicked
          ? `✨ 自動收錄秘寶：${claimed.relic.icon} ${claimed.relic.name}（${claimed.relic.shortEffect}）`
          : `✨ 獲得秘寶：${claimed.relic.icon} ${claimed.relic.name} Lv.${claimed.stacks}（${claimed.relic.shortEffect}）`,
        "level",
        1900,
      );
    },
    [flashKillText, showBanner, soundOn],
  );

  // Desktop physical keyboard handler
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.isComposing || ev.altKey || ev.ctrlKey || ev.metaKey) return;
      if (props.sheetOpen || mistakeScrollOpen || historyScrollOpen || customPhraseOpen || isEditableTarget(ev.target)) return;

      const cur = stateRef.current;
      if (cur.phase === "ready") {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          handleStartBattle();
        }
        return;
      }
      if (cur.phase === "gameover") {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          handleRestart();
        }
        return;
      }
      if (cur.phase === "paused") {
        if (ev.key === "Escape" || ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          handleTogglePause();
        }
        return;
      }

      if (cur.pendingRelicChoices.length > 0) {
        if (ev.key === "1" || ev.key === "2" || ev.key === "3") {
          const idx = Number(ev.key) - 1;
          const pick = cur.pendingRelicChoices[idx];
          if (pick) {
            ev.preventDefault();
            handleClaimRelic(pick, false);
          }
        }
        return;
      }

      if (ev.key === "Escape") {
        ev.preventDefault();
        handleSkip();
        return;
      }
      if (ev.key === "/") {
        ev.preventDefault();
        setShowHint(true);
        return;
      }
      if (ev.key === "Backspace") {
        ev.preventDefault();
        pressDelete();
        return;
      }
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        submitAnswer();
        return;
      }
      if (/^[a-zA-Z]$/.test(ev.key)) {
        ev.preventDefault();
        pressLetter(ev.key);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [customPhraseOpen, handleClaimRelic, handleRestart, handleSkip, handleStartBattle, handleTogglePause, historyScrollOpen, mistakeScrollOpen, pressDelete, pressLetter, props.sheetOpen, submitAnswer]);

  // Register safe QA debug hooks for Playwright visual inspection
  useEffect(() => {
    window.__ARENA3D_DEBUG__ = {
      getDiagnostics: () => engineRef.current?.getDiagnostics() ?? null,
      getState: () => stateRef.current,
      getQuestion: () => questionRef.current,
      getAudioState: () => ({ soundOn, bgmOn }),
      setHeroClass: (c) => handleSwitchHeroClass(c),
      setDiffMode: (m) => applyDiffMode(m),
      setBossActive: (active) =>
        setState((prev) => ({
          ...prev,
          bossActive: active,
          bossHp: active ? prev.bossMaxHp : 0,
        })),
      setZoneIndex: (zoneIndex) => {
        const norm = ((Math.floor(zoneIndex) % 4) + 4) % 4;
        setState((prev) => ({ ...prev, zoneIndex: norm, flags: Math.max(prev.flags, norm) }));
        engineRef.current?.setZoneIndex(norm, true);
      },
      setFeverActive: (active) => {
        setState((prev) => ({ ...prev, feverActive: active, combo: active ? Math.max(prev.combo, 15) : 0 }));
        engineRef.current?.setFeverActive(active);
      },
      startBattle: () => handleStartBattle(),
      triggerAttackDemo: (kind) => engineRef.current?.triggerAttack(kind, 10, { isCrit: kind === "crit" }),
      triggerSkillDemo: (kind) => {
        engineRef.current?.triggerAttack(kind, 10, { isCrit: true, chargeRatio: 0.75 });
        const labelMap: Partial<Record<ArenaAttackKind, { label: string; value: string; tone: ImpactTone }>> = {
          basic: { label: "⚔️ 疾風普攻", value: "+14", tone: "hit" },
          heavy: { label: "🔥 重擊劍氣", value: "+24", tone: "crit" },
          purify: { label: "✨ 破邪淨化", value: "+30", tone: "purify" },
          iaido: { label: "⚡ 居合瞬斬", value: "+36", tone: "iaido" },
          "phrase-step": { label: "✦ 奧義蓄力", value: "+10", tone: "step" },
          arcane: { label: "🌟 絕世奧義", value: "+72", tone: "arcane" },
          "boss-break": { label: "⚔️ 破盾斬", value: "-1", tone: "crit" },
          ult: { label: "💥 奧義討伐", value: "+75", tone: "ult" },
        };
        const chosen = labelMap[kind] ?? { label: "⚡ 暴擊斬", value: "+24", tone: "crit" };
        const fullText = `${chosen.label} ${chosen.value}`;
        flashKillText(fullText);
        showImpactCallout(chosen.label, chosen.tone, chosen.value);
        showBanner(fullText, kind === "ult" ? "ult" : "crit", 1800);
      },
      triggerBossHitDemo: (remainingHp) => {
        const maxHp = stateRef.current.bossMaxHp || ARENA_TUNING.BOSS_MAX_HP;
        const clamped = Math.max(1, Math.min(maxHp, remainingHp));
        setState((prev) => ({
          ...prev,
          ultCharge: prev.ultTarget,
          bossActive: true,
          bossHp: clamped,
          bossMaxHp: maxHp,
        }));
        engineRef.current?.triggerBossHit(clamped, maxHp, true);
        flashKillText(`⚔️ 破盾斬！剩餘 ${clamped}/${maxHp} 護盾`);
        showImpactCallout("⚔️ 破盾", "crit", "-1");
        showBanner(`⚔️ 魔王護盾剩餘 ${clamped}/${maxHp}！`, "boss", 1800);
      },
      triggerRelicDraftDemo: () => {
        const choices = drawRelicChoices(stateRef.current.relics);
        setState((prev) => ({ ...prev, pendingRelicChoices: choices }));
      },
      claimRelicDemo: (index) => {
        const pick = stateRef.current.pendingRelicChoices[index];
        if (pick) handleClaimRelic(pick, false);
      },
      forceBossUltDemo: () => {
        setState((prev) => ({
          ...prev,
          ultCharge: prev.ultTarget,
          bossActive: true,
          bossHp: prev.bossMaxHp,
        }));
        drawNext({ isBossUlt: true, bossHp: stateRef.current.bossMaxHp });
        showBanner(`👑 ${stateRef.current.bossName} 降臨！3 段破盾免扣心戰`, "boss", 2400);
      },
      forceCritDemo: () => {
        engineRef.current?.triggerAttack("crit", 5, { isCrit: true });
        flashKillText("⚡ 爆擊！擊破 24 體");
        showImpactCallout("⚡ 暴擊斬", "crit", "+24");
        showBanner("⚡ 爆擊橫掃！", "crit", 1800);
      },
      triggerUltimateDemo: () => {
        const cur = stateRef.current;
        const nextFlags = Math.max(1, cur.flags + 1);
        const nextZone = zoneForIndex("fantasy", nextFlags);
        const choices = drawRelicChoices(cur.relics);
        setState((prev) => ({
          ...prev,
          ultCharge: 0,
          bossActive: false,
          bossHp: 0,
          totalKills: prev.totalKills + 75,
          flags: nextFlags,
          zoneIndex: nextZone.index,
          pendingRelicChoices: choices,
        }));
        engineRef.current?.triggerAttack("ult", 10, { isCrit: true });
        flashKillText(`💥 必殺爆發！擊破 75 體 · ${nextZone.icon}${nextZone.name}`);
        showImpactCallout("💥 奧義討伐", "ult", "+75");
        showBanner(`💥 討伐 ${cur.bossName}！進入 ${nextZone.icon} ${nextZone.name}`, "ult", 2600);
      },
      getMistakes: () => ({
        session: sessionMistakesRef.current,
        recent: recentMistakesRef.current,
      }),
      getRevenge: () => revengeRef.current,
      openMistakeScroll: (tab) => openMistakeScroll(tab),
      openHistoryScroll: (tab) => openHistoryScroll(tab),
      triggerChestCelebrate: () => engineRef.current?.triggerFlagChestCelebration(),
      triggerBossEntranceDemo: () => {
        setState((prev) => ({ ...prev, bossActive: true, bossHp: prev.bossMaxHp }));
        engineRef.current?.setBossActive(true);
        showBossEntranceBanner(stateRef.current.bossName);
      },
      startDailyRaid: () => launchDailyRaid(),
      completeDailyStepDemo: (ok = true, isCrit = true) => {
        const ds = dailySessionRef.current;
        if (!ds) return;
        const curItem = ds.deck[ds.index];
        if (!curItem) return;
        advanceDailyStep({ ok, isCrit, ms: 900, killsAdded: ok ? 24 : 0, q: curItem.question });
      },
      getSlowStats: () => slowStatsRef.current,
      getAchievements: () => ({
        equippedTitleId: bestsRef.current?.arena?.equippedTitleId,
        unlocked: Object.keys(bestsRef.current?.arena?.unlockedBadges ?? {}),
      }),
      getCustomPhrases: () => customPhrasesRef.current,
      openCustomPhraseDialog: () => setCustomPhraseOpen(true),
    };
    return () => {
      delete window.__ARENA3D_DEBUG__;
    };
  }, [advanceDailyStep, applyDiffMode, bgmOn, drawNext, flashKillText, handleClaimRelic, handleStartBattle, handleSwitchHeroClass, launchDailyRaid, openHistoryScroll, openMistakeScroll, showBanner, showBossEntranceBanner, showImpactCallout, soundOn]);

  const ddaSpec = ARENA_DDA_TIERS[state.dda.tier];
  const isNoTimeout = Boolean(revenge) || state.ruleMode === "zen";
  const timeLimit = question.timeLimitMs;
  const remainingMs = Math.max(0, timeLimit - elapsedMs);
  const remainingPct = !isNoTimeout
    ? Math.max(0, Math.min(100, (remainingMs / Math.max(1, timeLimit)) * 100))
    : 100;
  // Position of the dynamic fast-crit marker on the remaining bar
  const critPct = Math.min(100, (question.critWindowMs / Math.max(1, timeLimit)) * 100);
  const inCritWindow = elapsedMs <= question.critWindowMs;
  const elapsedPct = Math.max(0, Math.min(100, (elapsedMs / Math.max(1, timeLimit)) * 100));
  const desktopTimerScale = !isNoTimeout
    ? Math.max(0, Math.min(1, (100 - elapsedPct) / 100))
    : inCritWindow
      ? Math.max(0, Math.min(1, 1 - elapsedMs / Math.max(1, question.critWindowMs)))
      : 1;
  const mobileTimerScale = !isNoTimeout
    ? Math.max(0, Math.min(1, (100 - elapsedPct) / 100))
    : 1;
  const ultPct = Math.max(0, Math.min(100, (state.ultCharge / Math.max(1, state.ultTarget)) * 100));
  const accuracyPct = state.answered > 0 ? Math.round((state.correct / state.answered) * 100) : 100;
  const flagNames = ARENA_FLAGS.fantasy;
  const collectedSlotCount = state.flags % state.maxFlags === 0 && state.flags > 0 ? state.maxFlags : state.flags % state.maxFlags;
  const codeSlotCount = Math.max(1, typed.length, Math.min(4, question.displayCode.length || 1));
  const activeSkillTier = question.isBossUlt ? "ult" : question.baseSkillTier;
  const activeSkillSpec = ARENA_SKILL_TIERS[activeSkillTier];
  const hasShortUpgrade =
    (question.track === "chars" || question.track === "weak" || (question.track === "raid" && !question.isShort)) &&
    !question.isBossUlt &&
    Boolean(question.shortCodes && question.shortCodes.length > 0);
  const isLongPhrase = Boolean(question.phraseChars && question.phraseChars.length >= 3);
  const skillPillLabel = (() => {
    if (question.isBossUlt) {
      const step = question.bossStep ?? 1;
      const max = state.bossMaxHp || 3;
      switch (question.bossCategory) {
        case "weak":
          return `👑 ${step}/${max} 弱點破甲`;
        case "common":
          return `👑 ${step}/${max} 常用破甲`;
        case "short":
          return `👑 ${step}/${max} 簡碼${step === 1 ? "破甲" : "壓制"}`;
        case "advanced":
          return `👑 ${step}/${max} 進階壓制`;
        case "phrase":
          return `👑 ${step}/${max} 詞彙${step === 1 ? "破甲" : "壓制"}`;
        case "idiom":
          return `💥 ${step}/${max} 成語必殺`;
        case "hard":
          return `💥 ${step}/${max} 魔王必殺`;
        default:
          return `${activeSkillSpec.icon} ${activeSkillSpec.name}`;
      }
    }
    if (isLongPhrase) return "🌟 絕世奧義 3.5×";
    return `${activeSkillSpec.icon} ${activeSkillSpec.name} ${activeSkillSpec.multLabel}`;
  })();

  const sessionUnresolved = useMemo(() => countUnresolvedMistakes(sessionMistakes), [sessionMistakes]);
  const recentUnresolved = useMemo(() => countUnresolvedMistakes(recentMistakes), [recentMistakes]);
  const mistakesBtnLabel =
    sessionUnresolved > 0
      ? `📜 錯題 ${sessionUnresolved}`
      : recentUnresolved > 0
        ? `📜 近期錯題 ${recentUnresolved}`
        : "📜 錯題";

  const currentZone = zoneForIndex("fantasy", state.zoneIndex);
  const activeHeroMeta =
    FANTASY_HEROES.find((h) => h.id === state.heroClass) ?? FANTASY_HEROES[0];
  const isReady = state.phase === "ready";
  const readyHeroLabel = activeHeroMeta.label;
  const readyTrackLabel = ARENA_TRACKS.find((t) => t.id === state.track)?.label ?? "常用字";
  const readySec = ((isTouch ? ddaSpec.timeMobileMs : ddaSpec.timeDesktopMs) / 1000).toFixed(1);
  const bgmIcon = (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
      {!bgmOn ? <line x1="3" y1="3" x2="21" y2="21" /> : null}
    </svg>
  );
  const renderClassBar = (inCard = false) => (
    <div
      className={"arena3d-class-bar" + (inCard ? " is-in-card" : "")}
      role="group"
      aria-label="切換奇幻職業"
    >
      {FANTASY_HEROES.map((h) => {
        const active = state.heroClass === h.id;
        return (
          <button
            key={h.id}
            type="button"
            className={"arena3d-class-pill" + (active ? " is-on" : "")}
            data-testid={`arena3d-hero-${h.id}`}
            aria-pressed={active}
            title={`${h.label}：${h.title} / 被動「${h.passiveName}」${h.passiveDesc}`}
            onClick={() => handleSwitchHeroClass(h.id)}
          >
            <span aria-hidden="true">{h.icon}</span>
            <span>{h.shortLabel}</span>
          </button>
        );
      })}
    </div>
  );
  const renderRelicBelt = (bottom = false) =>
    state.relicOrder.length > 0 ? (
      <div
        className={"arena3d-relic-belt" + (bottom ? " is-mobile-bottom" : "")}
        data-testid="arena3d-relic-belt"
        aria-label="已獲得秘寶"
      >
        {state.relicOrder.map((rid) => {
          const spec = getRelicSpec(rid);
          const stacks = state.relics[rid] ?? 0;
          if (stacks <= 0) return null;
          return (
            <button
              key={rid}
              type="button"
              className="arena3d-relic-chip"
              title={`${spec.name} Lv.${stacks}：${spec.desc}`}
              onClick={() =>
                showBanner(`${spec.icon} ${spec.name} Lv.${stacks}：${spec.shortEffect}`, "ok", 1400)
              }
            >
              <span aria-hidden="true">{spec.icon}</span>
              <span>×{stacks}</span>
            </button>
          );
        })}
      </div>
    ) : null;

  return (
    <div
      className={
        "arena3d-root is-fantasy" +
        (isMobile ? " is-mobile" : "") +
        (isTouch ? " is-touch" : " is-fine") +
        (state.feverActive ? " is-fever" : "")
      }
      data-testid="arena3d-root"
      data-skin="fantasy"
      data-phase={state.phase}
      data-boss={state.bossActive ? "true" : "false"}
      data-zone={state.zoneIndex}
      data-fever={state.feverActive ? "true" : "false"}
    >
      {/* Mobile mode switcher bar so users can jump between 3D Arena & classic drills effortlessly */}
      {isMobile && props.mobileModeStrip ? (
        <div className="arena3d-mobile-strip">{props.mobileModeStrip}</div>
      ) : null}

      <div className="arena3d-workspace">
      {/* Top Half: Live 3D Battle Viewport */}
      <section className="arena3d-stage" aria-label="3D 戰鬥舞台">
        <canvas ref={canvasRef} className="arena3d-canvas" data-testid="arena3d-canvas" />

        {/* Subtle cinematic vignette */}
        <div className="arena3d-vignette" aria-hidden="true" />

        {!modelsReady ? (
          <div className="arena3d-loading-pill" data-testid="arena3d-loading" role="status">
            載入 3D 模型中…
          </div>
        ) : null}

        {impactCallout ? (
          <div
            key={impactCallout.id}
            data-testid="arena3d-impact-pop"
            className={`arena3d-impact-pop is-${impactCallout.tone}`}
            aria-hidden="true"
          >
            <span className="arena3d-impact-label">{impactCallout.label}</span>
            {impactCallout.value ? (
              <span className="arena3d-impact-val">{impactCallout.value}</span>
            ) : null}
          </div>
        ) : null}

        {/* HUD Layer */}
        <div className="arena3d-hud">
          {/* Top-Left: Hearts / Level / Defeated Counter */}
          <div className="arena3d-hud-left">
            {isMobile ? (
              <div className="arena3d-hud-card is-mobile-compact">
                <div className="arena3d-hearts" aria-label={state.ruleMode === "zen" ? "護心模式不扣心" : `生命 ${state.hearts} / ${state.maxHearts}`}>
                  {state.ruleMode === "zen" ? (
                    <span className="arena3d-zen-badge">🛡️ 護心</span>
                  ) : (
                    Array.from({ length: state.maxHearts }, (_, i) => (
                      <span
                        key={i}
                        className={"arena3d-heart" + (i < state.hearts ? " is-full" : " is-empty")}
                        aria-hidden="true"
                      >
                        ♥
                      </span>
                    ))
                  )}
                  {state.shieldCharges > 0 ? (
                    <span
                      className="arena3d-shield-pill"
                      data-testid="arena3d-shield-pill"
                      title={`聖光護盾 ${state.shieldCharges} 層：抵擋失誤扣心並保留半數連斬`}
                    >
                      🛡️×{state.shieldCharges}
                    </span>
                  ) : null}
                </div>
                <span className="arena3d-lv-pill">Lv.{state.level}</span>
                {!isReady ? (
                  <>
                    <span
                      className={`arena3d-dda-badge is-dda-${state.dda.tier}`}
                      data-testid="arena3d-dda-badge"
                    >
                      {ddaSpec.icon}{ddaSpec.name}
                    </span>
                    <span className="arena3d-kills-inline" data-testid="arena3d-kills">
                      <strong>{state.totalKills}</strong>斬
                    </span>
                    {state.feverActive ? (
                      <span className="arena3d-fever-pill is-compact" data-testid="arena3d-fever-pill" title={`無雙覺醒 ×${ARENA_TUNING.FEVER_KILL_MULT}`}>
                        🔥×{ARENA_TUNING.FEVER_KILL_MULT}
                      </span>
                    ) : null}
                  </>
                ) : null}
              </div>
            ) : (
              <div className="arena3d-hud-card">
                <div className="arena3d-hearts" aria-label={state.ruleMode === "zen" ? "護心模式不扣心" : `生命 ${state.hearts} / ${state.maxHearts}`}>
                  {state.ruleMode === "zen" ? (
                    <span className="arena3d-zen-badge">🛡️ 護心</span>
                  ) : (
                    Array.from({ length: state.maxHearts }, (_, i) => (
                      <span
                        key={i}
                        className={"arena3d-heart" + (i < state.hearts ? " is-full" : " is-empty")}
                        aria-hidden="true"
                      >
                        ♥
                      </span>
                    ))
                  )}
                  {state.shieldCharges > 0 ? (
                    <span
                      className="arena3d-shield-pill"
                      data-testid="arena3d-shield-pill"
                      title={`聖光護盾 ${state.shieldCharges} 層：抵擋失誤扣心並保留半數連斬`}
                    >
                      🛡️×{state.shieldCharges}
                    </span>
                  ) : null}
                  <span className="arena3d-lv-pill">Lv.{state.level}</span>
                  <span
                    className={`arena3d-dda-badge is-dda-${state.dda.tier}`}
                    data-testid="arena3d-dda-badge"
                    title={`動態難度：${ddaSpec.name}（限時 ${((isTouch ? ddaSpec.timeMobileMs : ddaSpec.timeDesktopMs) / 1000).toFixed(1)}s · 擊破 ${ddaSpec.killMult}×）`}
                  >
                    {ddaSpec.icon} {ddaSpec.name}
                    {ddaSpec.killMult > 1 ? ` ${ddaSpec.killMult}×` : ""}
                  </span>
                </div>
                <div className="arena3d-kills-row">
                  <div className="arena3d-kills" data-testid="arena3d-kills">
                    擊破 <strong>{state.totalKills}</strong> 體
                  </div>
                  {state.feverActive ? (
                    <span className="arena3d-fever-pill" data-testid="arena3d-fever-pill">
                      🔥 無雙覺醒 ×{ARENA_TUNING.FEVER_KILL_MULT}
                    </span>
                  ) : null}
                </div>
              </div>
            )}
            {revenge ? (
              <div className="arena3d-revenge-strip" data-testid="arena3d-revenge-strip">
                <span className="arena3d-revenge-pill">
                  🔥 復仇戰 剩餘 {revenge.queue.length}/{revenge.total}
                </span>
                <button
                  type="button"
                  className="arena3d-revenge-exit"
                  data-testid="arena3d-revenge-exit-btn"
                  onClick={handleExitRevenge}
                >
                  結束復仇
                </button>
              </div>
            ) : !isMobile ? (
              <div className="arena3d-left-pills">
                <button
                  type="button"
                  className={
                    "arena3d-mistake-pill" +
                    (sessionUnresolved > 0 ? " has-unread" : recentUnresolved > 0 ? " has-recent" : "")
                  }
                  data-testid="arena3d-mistakes-btn"
                  onClick={() => openMistakeScroll()}
                >
                  {mistakesBtnLabel}
                </button>
                <button
                  type="button"
                  className="arena3d-mistake-pill arena3d-history-pill"
                  data-testid="arena3d-history-btn"
                  onClick={() => openHistoryScroll("overview")}
                >
                  📊 紀錄
                </button>
              </div>
            ) : null}
            {!isMobile ? renderRelicBelt(false) : null}
            {killFlash ? (
              <div className="arena3d-kill-feed" data-testid="arena3d-kill-feed" role="status">
                {killFlash}
              </div>
            ) : null}
          </div>

          {/* Top-Right: Mobile single-row controls / Desktop full HUD */}
          <div className="arena3d-hud-right">
            {isMobile ? (
              isReady ? (
                <div className="arena3d-hud-btns">
                  <button
                    type="button"
                    className={"arena3d-chip-btn is-icon" + (soundOn ? " is-on" : "")}
                    data-testid="arena3d-sound-toggle"
                    aria-pressed={soundOn}
                    aria-label={soundOn ? "關閉音效" : "開啟音效"}
                    onClick={props.onToggleSound}
                  >
                    {soundOn ? "🔊" : "🔇"}
                  </button>
                  <button
                    type="button"
                    className={"arena3d-chip-btn is-icon is-bgm" + (bgmOn ? " is-on" : "")}
                    data-testid="arena3d-bgm-toggle"
                    aria-pressed={bgmOn}
                    aria-label={bgmOn ? "關閉背景戰鼓氛圍音" : "開啟背景戰鼓氛圍音"}
                    title={bgmOn ? "背景地城戰鼓：開啟（點擊關閉）" : "背景地城戰鼓：關閉（點擊開啟）"}
                    onClick={handleToggleBgm}
                  >
                    {bgmIcon}
                  </button>
                  {props.onOpenSettings ? (
                    <button
                      type="button"
                      className="arena3d-chip-btn is-icon"
                      aria-label="開啟設定"
                      onClick={props.onOpenSettings}
                    >
                      ⚙
                    </button>
                  ) : null}
                </div>
              ) : (
                <div className="arena3d-mobile-top-right">
                  <div
                    className={"arena3d-ult-card is-mobile-compact" + (state.ultCharge >= state.ultTarget || state.bossActive ? " is-max" : "")}
                    data-testid="arena3d-ult-gauge"
                  >
                    <div className="arena3d-ult-head">
                      <span>⚡</span>
                      <strong>{state.ultCharge >= state.ultTarget || state.bossActive ? "MAX!" : `${state.ultCharge}/${state.ultTarget}`}</strong>
                    </div>
                    <div className="arena3d-ult-track">
                      <div className="arena3d-ult-fill" style={{ width: `${ultPct}%` }} />
                    </div>
                  </div>
                  <button
                    type="button"
                    className={"arena3d-chip-btn is-icon" + (sessionUnresolved > 0 ? " has-dot" : "")}
                    data-testid="arena3d-pause-btn"
                    aria-label={state.phase === "paused" ? "繼續" : "暫停與選單"}
                    onClick={handleTogglePause}
                  >
                    {state.phase === "paused" ? "▶" : "⏸"}
                  </button>
                </div>
              )
            ) : (
              <>
                <div
                  className={"arena3d-ult-card" + (state.ultCharge >= state.ultTarget || state.bossActive ? " is-max" : "")}
                  data-testid="arena3d-ult-gauge"
                >
                  <div className="arena3d-ult-head">
                    <span>必殺</span>
                    <strong>{state.ultCharge >= state.ultTarget || state.bossActive ? "MAX!" : `${state.ultCharge}/${state.ultTarget}`}</strong>
                  </div>
                  <div className="arena3d-ult-track">
                    <div className="arena3d-ult-fill" style={{ width: `${ultPct}%` }} />
                  </div>
                </div>
                <div className="arena3d-hud-btns">
                  <button
                    type="button"
                    className={`arena3d-chip-btn is-dda is-dda-${state.dda.tier}`}
                    data-testid="arena3d-diff-toggle"
                    onClick={handleCycleDiffMode}
                    aria-label="切換動態難度模式"
                    title="點擊循環：自動調階 → 暖身 → 精銳 → 修羅"
                  >
                    {state.dda.mode === "auto" ? "自動" : "鎖"}·{ddaSpec.name}
                  </button>
                  <button
                    type="button"
                    className={"arena3d-chip-btn" + (state.ruleMode === "zen" ? " is-zen" : "")}
                    data-testid="arena3d-rule-toggle"
                    onClick={handleToggleRule}
                    title="切換街機限時 / 護心不扣血"
                  >
                    {state.ruleMode === "arcade" ? "街機" : "護心"}
                  </button>
                  <button
                    type="button"
                    className={"arena3d-chip-btn is-icon" + (soundOn ? " is-on" : "")}
                    data-testid="arena3d-sound-toggle"
                    aria-pressed={soundOn}
                    aria-label={soundOn ? "關閉音效" : "開啟音效"}
                    onClick={props.onToggleSound}
                  >
                    {soundOn ? "🔊" : "🔇"}
                  </button>
                  <button
                    type="button"
                    className={"arena3d-chip-btn is-icon is-bgm" + (bgmOn ? " is-on" : "")}
                    data-testid="arena3d-bgm-toggle"
                    aria-pressed={bgmOn}
                    aria-label={bgmOn ? "關閉背景戰鼓氛圍音" : "開啟背景戰鼓氛圍音"}
                    title={bgmOn ? "背景地城戰鼓：開啟（點擊關閉）" : "背景地城戰鼓：關閉（點擊開啟）"}
                    onClick={handleToggleBgm}
                  >
                    {bgmIcon}
                  </button>
                  {!isReady ? (
                    <button
                      type="button"
                      className="arena3d-chip-btn is-icon"
                      data-testid="arena3d-pause-btn"
                      aria-label={state.phase === "paused" ? "繼續" : "暫停"}
                      onClick={handleTogglePause}
                    >
                      {state.phase === "paused" ? "▶" : "⏸"}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="arena3d-chip-btn is-classic"
                    data-testid="arena3d-exit-classic"
                    onClick={() => props.onExitToClassic("chars")}
                  >
                    經典模式
                  </button>
                </div>
                {renderClassBar(false)}
              </>
            )}
          </div>

          {/* Non-blocking Boss Entrance Banner (zero backdrop-filter) */}
          {bossEntrance ? (
            <div key={bossEntrance.id} className="arena3d-boss-entrance" data-testid="arena3d-boss-entrance" aria-live="polite">
              <span className="arena3d-boss-ent-kicker">BOSS ARRIVED</span>
              <strong>👑 魔王降臨 · {bossEntrance.name}</strong>
            </div>
          ) : null}

          {/* Non-blocking Achievement Unlock Toast + Persistent Live Region */}
          <div role="region" aria-label="成就通知" className="arena3d-ach-region">
            <div className="sr-only" aria-live="polite">{achAnnounce}</div>
            {activeAchToast ? (
              <div
                className="arena3d-ach-toast"
                data-testid="arena3d-ach-toast"
                onFocus={() => {
                  achFocusedRef.current = true;
                  if (achTimerRef.current != null) {
                    window.clearTimeout(achTimerRef.current);
                    achTimerRef.current = null;
                  }
                }}
                onBlur={() => {
                  achFocusedRef.current = false;
                }}
              >
                <span className="arena3d-ach-icon" aria-hidden="true">{activeAchToast.icon}</span>
                <div className="arena3d-ach-copy">
                  <strong>解鎖勳章：{activeAchToast.title}</strong>
                  <span>{activeAchToast.desc}</span>
                </div>
                <button
                  type="button"
                  className="arena3d-ach-close"
                  aria-label="關閉成就通知"
                  onClick={() => setAchToastQueue((q) => q.slice(1))}
                >
                  ✕
                </button>
              </div>
            ) : null}
          </div>

          {/* Center-Top Floating Callout Banner */}
          {banner ? (
            <div
              key={banner.id}
              className={`arena3d-banner is-${banner.tone}`}
              data-testid="arena3d-banner"
              role="status"
            >
              {banner.text}
            </div>
          ) : null}

          {/* Bottom-Left Zone & Flag Badges (+ mobile relic belt inline) */}
          {!isReady ? (
            <div className="arena3d-flags-bar" aria-label="目前區域與已奪旗幟">
              <span className="arena3d-zone-pill" data-testid="arena3d-zone-pill">
                {currentZone.icon} {currentZone.name}
              </span>
              {!isMobile
                ? flagNames.map((fn, idx) => {
                    const earned = idx < collectedSlotCount;
                    return (
                      <span key={fn} className={"arena3d-flag" + (earned ? " is-earned" : "")}>
                        {fn}
                      </span>
                    );
                  })
                : null}
              <span className="arena3d-flag-count">
                {state.flags}/{state.maxFlags}
              </span>
              {isMobile ? renderRelicBelt(true) : null}
            </div>
          ) : null}

          {/* Boss Nameplate with 3-segment Shield HP bar when active */}
          {state.bossActive ? (
            <div className="arena3d-boss-plate" data-testid="arena3d-boss-plate">
              <div className="arena3d-boss-plate-head">
                <span>👑 {state.bossName}</span>
                <span className="arena3d-boss-phase-tag">
                  {state.bossHp <= 1
                    ? "必殺終結!"
                    : state.bossHp === 2
                      ? "壓制破盾"
                      : "破甲階段"}{" "}
                  {Math.max(1, state.bossHp)}/{state.bossMaxHp}
                </span>
              </div>
              <div
                className="arena3d-boss-hp"
                data-testid="arena3d-boss-hp"
                role="progressbar"
                aria-label="魔王護盾血量"
                aria-valuenow={Math.max(0, state.bossHp)}
                aria-valuemin={0}
                aria-valuemax={state.bossMaxHp}
              >
                {Array.from({ length: state.bossMaxHp }, (_, i) => {
                  const filled = i < Math.max(0, state.bossHp);
                  const danger = filled && state.bossHp <= 1;
                  return (
                    <span
                      key={i}
                      className={
                        "arena3d-boss-hp-seg" +
                        (filled ? " is-filled" : "") +
                        (danger ? " is-danger" : "")
                      }
                    />
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>

        {/* Desktop Non-blocking Floating Relic Draft Bar (timer & enemies paused; keys 1 / 2 / 3 or click) */}
        {!isMobile && relicDraftActive ? (
          <div
            className="arena3d-relic-draft"
            data-testid="arena3d-relic-draft"
            role="region"
            aria-label="秘寶三選一"
          >
            <div className="arena3d-relic-draft-head">
              <span>✨ 秘寶三選一</span>
              <span className="arena3d-relic-paused-pill">⏸ 計時已暫停 · 按 1 / 2 / 3 秒選</span>
            </div>
            <div className="arena3d-relic-opts">
              {state.pendingRelicChoices.map((rid, idx) => {
                const spec = getRelicSpec(rid);
                const curLv = state.relics[rid] ?? 0;
                return (
                  <button
                    key={rid}
                    type="button"
                    className="arena3d-relic-opt"
                    data-testid={`arena3d-relic-opt-${idx}`}
                    onClick={() => handleClaimRelic(rid, false)}
                    title={spec.desc}
                  >
                    {!isTouch ? <kbd className="arena3d-relic-kbd">{idx + 1}</kbd> : null}
                    <span className="arena3d-relic-icon" aria-hidden="true">{spec.icon}</span>
                    <span className="arena3d-relic-copy">
                      <strong>{spec.name}</strong>
                      <small>{spec.shortEffect} · Lv.{curLv}→{Math.min(spec.maxStacks, curLv + 1)}</small>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* Ready / Standby Launch Dock */}
        {isReady ? (
          <div className="arena3d-ready-dock" data-testid="arena3d-ready-dock">
            <div className="arena3d-ready-card">
              <div className="arena3d-ready-title">
                ⚔️ 蝦米無雙 3D · 備戰中
                {equippedTitle ? (
                  <span className="arena3d-equipped-title" data-testid="arena3d-equipped-title">
                    {equippedTitle.icon} {equippedTitle.title}
                  </span>
                ) : null}
              </div>
              {todayDailyRun ? (
                <div className="arena3d-ready-daily-badge" data-testid="arena3d-ready-daily-done">
                  ✓ 今日快刷 {todayDailyRun.grade}（{todayDailyRun.ok}/{todayDailyRun.total}）
                </div>
              ) : null}
              <div className="arena3d-ready-meta">
                {readyHeroLabel} · {readyTrackLabel} · {ddaSpec.badge} ·{" "}
                {state.ruleMode === "arcade" ? `街機 ${readySec}s` : "護心不扣血"}
              </div>
              {isMobile ? renderClassBar(true) : null}
              <div className="arena3d-class-passive" data-testid="arena3d-class-passive">
                被動・<strong>{activeHeroMeta.passiveName}</strong>：{activeHeroMeta.passiveShort}
              </div>
              {isMobile ? (
                <div className="arena3d-ready-tools">
                  <button
                    type="button"
                    className={`arena3d-chip-btn is-dda is-dda-${state.dda.tier}`}
                    data-testid="arena3d-diff-toggle"
                    onClick={handleCycleDiffMode}
                    aria-label="切換動態難度模式"
                  >
                    {state.dda.mode === "auto" ? "自動" : "鎖"}·{ddaSpec.name}
                  </button>
                  <button
                    type="button"
                    className={"arena3d-chip-btn" + (state.ruleMode === "zen" ? " is-zen" : "")}
                    data-testid="arena3d-rule-toggle"
                    onClick={handleToggleRule}
                  >
                    {state.ruleMode === "arcade" ? "街機" : "護心"}
                  </button>
                  {isTouch ? (
                    <button
                      type="button"
                      className={"arena3d-chip-btn" + (autoFireOn ? " is-on" : "")}
                      data-testid="arena3d-autofire-toggle"
                      aria-pressed={autoFireOn}
                      onClick={handleToggleAutoFire}
                    >
                      {autoFireOn ? "⚡ 自動開火" : "⌨ 手動開火"}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className={"arena3d-chip-btn" + (kbWeakGlow ? " is-on" : "")}
                    data-testid="arena3d-weakglow-toggle"
                    aria-pressed={kbWeakGlow}
                    onClick={handleToggleKbWeakGlow}
                  >
                    {kbWeakGlow ? "✨ 弱鍵微光" : "微光關"}
                  </button>
                  <button
                    type="button"
                    className={
                      "arena3d-mistake-pill" +
                      (sessionUnresolved > 0 ? " has-unread" : recentUnresolved > 0 ? " has-recent" : "")
                    }
                    data-testid="arena3d-mistakes-btn"
                    onClick={() => openMistakeScroll()}
                  >
                    {mistakesBtnLabel}
                  </button>
                  <button
                    type="button"
                    className="arena3d-mistake-pill arena3d-history-pill"
                    data-testid="arena3d-history-btn"
                    onClick={() => openHistoryScroll("overview")}
                  >
                    📊 紀錄
                  </button>
                </div>
              ) : null}
              <button
                type="button"
                className="arena3d-start-btn"
                data-testid="arena3d-start-btn"
                onClick={handleStartBattle}
              >
                ⚔️ 開始戰鬥{!isTouch ? "（Enter / Space）" : ""}
              </button>
            </div>
          </div>
        ) : null}

      </section>

      {/* Bottom Half: Dark Tactical Command Deck */}
      <section className="arena3d-deck" aria-label="答題操作區">
        {/* Track Selector Row */}
        <div className="arena3d-track-row" role="tablist" aria-label="練習軌道">
          {ARENA_TRACKS.map((t) => {
            const on = state.track === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={on}
                data-testid={"arena3d-track-" + t.id}
                className={"arena3d-track-pill" + (on ? " is-on" : "")}
                onClick={() => handleSwitchTrack(t.id)}
                title={t.desc}
              >
                <span>{t.label}</span>
                <span className="arena3d-track-mult" aria-hidden="true">{t.powerLabel}</span>
              </button>
            );
          })}
          {!isMobile && props.mobileRpgCapsule ? null : null}
          {isReady ? (
            <span className="arena3d-combo-hint">選好軌道與難度即可開戰</span>
          ) : state.combo > 0 ? (
            <span className={"arena3d-combo-pill" + (state.combo >= 7 ? " is-hot" : "")} data-testid="arena3d-combo">
              🔥 {state.combo} 連斬
            </span>
          ) : (
            <span className="arena3d-combo-hint">
              {state.bossActive ? "免扣心必殺中" : `再 ${Math.max(1, state.ultTarget - state.ultCharge)} 氣召魔王`}
            </span>
          )}
        </div>

        {(state.track === "roots" || state.track === "short" || state.track === "phrases") ? (
          <div
            className="arena3d-subfilter-row"
            data-testid="arena3d-subfilter-row"
            role="group"
            aria-label={state.track === "roots" ? "字根專攻篩選" : state.track === "short" ? "簡碼記憶分群" : "詞彙篩選與自訂詞庫"}
          >
            {state.track === "roots"
              ? ARENA_ROOT_FOCUSES.map((f) => {
                  const on = state.rootFocus === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      data-testid={"arena3d-root-focus-" + f.id}
                      aria-pressed={on}
                      className={"arena3d-subfilter-pill" + (on ? " is-on" : "")}
                      onClick={() => handleSwitchRootFocus(f.id)}
                    >
                      {f.label}
                    </button>
                  );
                })
              : state.track === "short"
                ? ARENA_SHORT_FOCUSES.map((f) => {
                    const on = state.shortFocus === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        data-testid={"arena3d-short-focus-" + f.id}
                        aria-pressed={on}
                        className={"arena3d-subfilter-pill" + (on ? " is-on" : "")}
                        onClick={() => handleSwitchShortFocus(f.id)}
                      >
                        {f.label}
                      </button>
                    );
                  })
                : (
                  <>
                    {ARENA_PHRASE_FOCUSES.map((f) => {
                      const on = (state.phraseFocus ?? "all") === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          data-testid={"arena3d-phrase-focus-" + f.id}
                          aria-pressed={on}
                          className={"arena3d-subfilter-pill" + (on ? " is-on" : "")}
                          onClick={() => handleSwitchPhraseFocus(f.id)}
                        >
                          {f.label}
                          {f.id === "custom" && customPhrases.length > 0 ? ` (${customPhrases.length})` : ""}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      className="arena3d-subfilter-pill is-action"
                      data-testid="arena3d-custom-phrase-btn"
                      onClick={() => setCustomPhraseOpen(true)}
                    >
                      ✏️ 自訂詞庫
                    </button>
                  </>
                )}
          </div>
        ) : null}

        {dailySession && state.phase !== "gameover" ? (
          <div className="arena3d-daily-strip" data-testid="arena3d-daily-strip">
            <span className="arena3d-daily-strip-label">
              ⚡ 每日副本 {Math.min(dailySession.index + 1, dailySession.total)}/{dailySession.total} · {dailySession.deck[dailySession.index]?.stageLabel ?? "結算"}
            </span>
            <div className="arena3d-daily-dots" aria-hidden="true">
              {Array.from({ length: dailySession.total }, (_, idx) => {
                const tile = dailySession.tiles[idx];
                return (
                  <span
                    key={idx}
                    className={"arena3d-daily-dot" + (tile ? ` is-${tile}` : idx === dailySession.index ? " is-cur" : "")}
                  />
                );
              })}
            </div>
          </div>
        ) : null}

        {/* Desktop horizontal 2-column command deck */}
        {!isMobile ? (
          <div className="arena3d-desktop-grid">
            {isReady ? (
              <div className="arena3d-prompt-panel is-ready" data-testid="arena3d-ready-panel">
                <div className="arena3d-prompt-meta">
                  <div className="arena3d-meta-left">
                    <span className="arena3d-sub-badge">🛡️ 備戰就緒</span>
                    <span className={`arena3d-skill-pill is-tier-${activeSkillTier}`} data-testid="arena3d-skill-pill">
                      {skillPillLabel}
                    </span>
                  </div>
                  <span className="arena3d-timer-text">尚未開始計時</span>
                </div>
                <div className="arena3d-ready-deck-body">
                  <div className="arena3d-ready-emblem" aria-hidden="true">
                    ⚔️
                  </div>
                  <div className="arena3d-ready-copy">
                    <strong>準備好了再出擊</strong>
                    <span>先在上方挑好職業／難度與下方練習軌道，按「開始戰鬥」或 Enter／Space 正式出擊！</span>
                  </div>
                </div>
              </div>
            ) : (
              <div
                className={
                  "arena3d-prompt-panel" +
                  (question.isBossUlt ? " is-boss-ult" : "") +
                  (question.isElite ? " is-elite" : "") +
                  (revenge ? " is-revenge" : "")
                }
              >
                <div className="arena3d-prompt-meta">
                  <div className="arena3d-meta-left">
                    {revenge ? (
                      <span className="arena3d-sub-badge is-revenge" data-testid="arena3d-revenge-banner">
                        🔥 復仇 {revenge.cleared + 1}/{revenge.total} · 免扣心
                      </span>
                    ) : (
                      <span
                        className={
                          "arena3d-sub-badge" +
                          (question.isBossUlt ? " is-ult" : question.isElite ? " is-elite" : "")
                        }
                      >
                        {question.isBossUlt
                          ? (question.subLabel || "👑 魔王戰 · 免扣心")
                          : question.subLabel}
                      </span>
                    )}
                    <span
                      className={`arena3d-skill-pill is-tier-${activeSkillTier}`}
                      data-testid="arena3d-skill-pill"
                    >
                      {skillPillLabel}
                    </span>
                  </div>
                  <span className={"arena3d-timer-text" + (!relicDraftActive && inCritWindow ? " is-crit" : "")}>
                    {relicDraftActive
                      ? "⏸ 選秘寶"
                      : !isNoTimeout
                        ? `剩餘 ${(remainingMs / 1000).toFixed(1)} 秒`
                        : inCritWindow
                          ? `爆擊窗 ${((question.critWindowMs - elapsedMs) / 1000).toFixed(1)} 秒`
                          : revenge
                            ? "復仇免扣心"
                            : "護心計時"}
                  </span>
                </div>

                <div className="arena3d-prompt-body">
                  {question.phraseChars && question.phraseChars.length > 0 ? (
                    <div
                      className="arena3d-phrase-strip"
                      data-testid="arena3d-phrase-strip"
                      aria-label={`詞彙 ${question.phraseText ?? ""}`}
                    >
                      {question.phraseChars.map((pc, idx) => {
                        const activeIdx = question.phraseIndex ?? 0;
                        const cls =
                          idx < activeIdx
                            ? "is-done"
                            : idx === activeIdx
                              ? "is-active"
                              : "is-wait";
                        return (
                          <span
                            key={`${question.id}-${idx}-${pc.ch}`}
                            className={`arena3d-phrase-char ${cls}`}
                            data-testid={idx === activeIdx ? "arena3d-prompt" : undefined}
                          >
                            {pc.ch}
                          </span>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="arena3d-glyph" data-testid="arena3d-prompt">
                      {question.prompt}
                    </div>
                  )}
                  <div className="arena3d-code-area">
                    <div className="arena3d-code-slots" aria-label={`已輸入 ${typed.toUpperCase() || "空白"}`}>
                      {Array.from({ length: codeSlotCount }, (_, idx) => {
                        const ch = typed[idx];
                        return (
                          <span key={idx} className={"arena3d-keyslot" + (ch ? " is-filled" : "")}>
                            {ch ? ch.toUpperCase() : "·"}
                          </span>
                        );
                      })}
                    </div>
                    <div className="arena3d-hint-line" data-testid="arena3d-hint">
                      {showHint
                        ? `提示：${question.hintText}（答案 ${question.displayCode}）`
                        : hasShortUpgrade
                          ? "⚡ 此字有簡碼・打出簡碼升級居合瞬斬！"
                          : inCritWindow
                            ? `⚡ ${(question.critWindowMs / 1000).toFixed(1)} 秒內送出＝爆擊橫掃！`
                            : question.isBossUlt
                              ? "答錯不扣心，大膽出手！"
                              : "按 / 顯示提示 · Space / Enter 發射"}
                    </div>
                  </div>
                </div>

                {/* Progress bar showing dynamic Fast-Crit Marker */}
                <div className="arena3d-timer-track" aria-hidden="true">
                  {!isNoTimeout ? (
                    <div
                      className={"arena3d-timer-fill" + (inCritWindow ? " is-crit" : remainingPct < 30 ? " is-danger" : "")}
                      style={{ transform: `scaleX(${desktopTimerScale.toFixed(4)})` }}
                    />
                  ) : (
                    <div
                      className={"arena3d-timer-fill" + (inCritWindow ? " is-crit" : " is-zen")}
                      style={{ transform: `scaleX(${desktopTimerScale.toFixed(4)})` }}
                    />
                  )}
                  <span
                    className="arena3d-crit-marker"
                    style={{ left: `${!isNoTimeout ? 100 - critPct : 0}%` }}
                    title={`${(question.critWindowMs / 1000).toFixed(1)} 秒內爆擊門檻`}
                  />
                </div>
                {state.lastFeedback ? (
                  <div className={`arena3d-feedback is-${state.lastVerdict ?? "ok"}`} data-testid="arena3d-feedback">
                    {state.lastFeedback}
                  </div>
                ) : null}
              </div>
            )}

            <div className="arena3d-control-panel">
              <div className="arena3d-mini-kb" aria-hidden="true">
                {MINI_KB_ROWS.map((row, ri) => (
                  <div key={ri} className="arena3d-mini-row">
                    {row.map((k) => {
                      const isLit = activeKey === k;
                      const isTyped = typed.includes(k);
                      return (
                        <button
                          key={k}
                          type="button"
                          tabIndex={-1}
                          className={"arena3d-mini-key" + (isLit ? " is-hit" : isTyped ? " is-typed" : "")}
                          onClick={() => pressLetter(k)}
                        >
                          {k.toUpperCase()}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
              <div className="arena3d-action-row">
                <button type="button" className="arena3d-ctrl-btn" disabled={isReady} onClick={() => setShowHint(true)}>
                  提示 /
                </button>
                <button type="button" className="arena3d-ctrl-btn" disabled={isReady} onClick={handleSkip}>
                  跳過 Esc
                </button>
                <button type="button" className="arena3d-ctrl-btn" disabled={isReady} onClick={pressDelete}>
                  刪除 ⌫
                </button>
                <button
                  type="button"
                  className="arena3d-ctrl-btn is-fire"
                  data-testid="arena3d-submit-btn"
                  onClick={() => (isReady ? handleStartBattle() : submitAnswer())}
                >
                  {isReady ? "開始戰鬥 Space" : state.bossActive ? "必殺發射" : "開火 Space"}
                </button>
              </div>
              <div className="arena3d-shortcut-note">
                直接鍵盤盲打 A–Z · <code>⌥1–⌥9</code> 切回各練習 · <code>⌥0</code> 回到 3D 無雙
              </div>
            </div>
          </div>
        ) : (
          /* Mobile layout: compact problem strip + OnScreenKeyboard (ZERO <input>!) */
          <div className="arena3d-mobile-deck">
            {isReady ? (
              <div className="arena3d-mobile-prompt is-ready" data-testid="arena3d-ready-panel">
                🛡️ 備戰就緒 · 選好職業／難度／軌道後點「開始戰鬥」{!isTouch ? "或按 Enter／Space" : ""}
              </div>
            ) : (
              <div
                className={
                  "arena3d-mobile-prompt" +
                  (question.isBossUlt ? " is-boss-ult" : "") +
                  (question.isElite ? " is-elite" : "") +
                  (revenge ? " is-revenge" : "")
                }
              >
                {question.phraseChars && question.phraseChars.length > 0 ? (
                  <div
                    className="arena3d-mobile-phrase-strip"
                    data-testid="arena3d-phrase-strip"
                    aria-label={`詞彙 ${question.phraseText ?? ""}`}
                  >
                    {question.phraseChars.map((pc, idx) => {
                      const activeIdx = question.phraseIndex ?? 0;
                      const cls =
                        idx < activeIdx
                          ? "is-done"
                          : idx === activeIdx
                            ? "is-active"
                            : "is-wait";
                      return (
                        <span
                          key={`${question.id}-m-${idx}-${pc.ch}`}
                          className={`arena3d-mobile-phrase-char ${cls}`}
                          data-testid={idx === activeIdx ? "arena3d-prompt" : undefined}
                        >
                          {pc.ch}
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <div className="arena3d-mobile-glyph" data-testid="arena3d-prompt">
                    {question.prompt}
                  </div>
                )}
                <div className="arena3d-mobile-info">
                  <div className="arena3d-mobile-toprow">
                    <span
                      className={`arena3d-skill-pill is-tier-${activeSkillTier}`}
                      data-testid="arena3d-skill-pill"
                    >
                      {revenge ? `🔥 復仇 ${revenge.cleared + 1}/${revenge.total}` : skillPillLabel}
                    </span>
                    <span className={"arena3d-timer-text" + (!relicDraftActive && inCritWindow ? " is-crit" : "")}>
                      {relicDraftActive
                        ? "⏸ 選秘寶"
                        : !isNoTimeout
                          ? `${(remainingMs / 1000).toFixed(1)}s`
                          : inCritWindow
                            ? "⚡爆擊窗"
                            : revenge
                              ? "免扣心"
                              : "護心"}
                    </span>
                  </div>
                  <div className="arena3d-code-slots is-mobile">
                    {Array.from({ length: codeSlotCount }, (_, idx) => {
                      const ch = typed[idx];
                      return (
                        <span key={idx} className={"arena3d-keyslot" + (ch ? " is-filled" : "")}>
                          {ch ? ch.toUpperCase() : "·"}
                        </span>
                      );
                    })}
                  </div>
                  <div className="arena3d-timer-track is-mobile" aria-hidden="true">
                    <div
                      className={"arena3d-timer-fill" + (inCritWindow ? " is-crit" : remainingPct < 30 ? " is-danger" : "")}
                      style={{ transform: `scaleX(${mobileTimerScale.toFixed(4)})` }}
                    />
                    {!isNoTimeout ? (
                      <span className="arena3d-crit-marker" style={{ left: `${100 - critPct}%` }} />
                    ) : null}
                  </div>
                  {showHint ? (
                    <div className="arena3d-hint-line is-mobile">
                      {question.hintText}（{question.displayCode}）
                    </div>
                  ) : hasShortUpgrade ? (
                    <div className="arena3d-hint-line is-mobile">
                      ⚡ 簡碼升級居合瞬斬
                    </div>
                  ) : null}
                </div>
              </div>
            )}
            <div className="arena3d-mobile-kb-wrap">
              <OnScreenKeyboard
                theme={theme}
                reps={reps}
                hapticOn={hapticOn}
                showRoots={Boolean(question.sourceRootKey) || showHint}
                weakKeyLevels={weakKeyLevels}
                showWeakGlow={kbWeakGlow}
                collapsible={!isTouch}
                submitLabel={
                  isReady
                    ? "開始戰鬥"
                    : state.bossActive
                      ? "💥 必殺 · 空白"
                      : autoFireOn && isTouch
                        ? "⚡ 空白開火"
                        : "開火 · 空白"
                }
                skipLabel="跳過"
                submitDisabled={isReady ? false : typed.length === 0 && !question.sourceRootKey}
                hintDisabled={isReady || showHint}
                onLetter={pressLetter}
                onDelete={pressDelete}
                onHint={() => setShowHint(true)}
                onSkip={handleSkip}
                onSubmit={() => (isReady ? handleStartBattle() : submitAnswer())}
              />
            </div>
          </div>
        )}
      </section>

        {/* Mobile Spacious Centered Relic Draft (timer & enemies paused; zero backdrop-filter; full descriptions) */}
        {isMobile && relicDraftActive ? (
          <div className="arena3d-relic-draft-wrap is-mobile">
            <div
              className="arena3d-relic-draft"
              data-testid="arena3d-relic-draft"
              role="dialog"
              aria-modal="true"
              aria-label="秘寶三選一"
            >
              <div className="arena3d-relic-draft-head">
                <span>✨ 秘寶三選一</span>
                <span className="arena3d-relic-paused-pill">⏸ 計時已暫停</span>
              </div>
              <div className="arena3d-relic-opts">
                {state.pendingRelicChoices.map((rid, idx) => {
                  const spec = getRelicSpec(rid);
                  const curLv = state.relics[rid] ?? 0;
                  const nextLv = Math.min(spec.maxStacks, curLv + 1);
                  return (
                    <button
                      key={rid}
                      type="button"
                      className="arena3d-relic-opt"
                      data-testid={`arena3d-relic-opt-${idx}`}
                      onClick={() => handleClaimRelic(rid, false)}
                    >
                      <div className="arena3d-relic-opt-top">
                        <span className="arena3d-relic-icon" aria-hidden="true">{spec.icon}</span>
                        <strong>{spec.name}</strong>
                        <span className="arena3d-relic-lv">Lv.{curLv} → {nextLv}</span>
                      </div>
                      <p className="arena3d-relic-desc">{spec.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : null}

        {/* Pause / Game Over Overlay */}
        {state.phase === "paused" ? (
          <div className="arena3d-overlay" data-testid="arena3d-pause-overlay" role="dialog" aria-modal="true" aria-labelledby="arena3d-pause-title">
            <div className="arena3d-overlay-card">
              <h2 id="arena3d-pause-title">戰場暫停</h2>
              <p>已擊破 {state.totalKills} 體 · 最高 {state.maxCombo} 連斬</p>
              {isMobile ? (
                <div className="arena3d-pause-controls">
                  {renderClassBar(true)}
                  <div className="arena3d-pause-passive">
                    被動・<strong>{activeHeroMeta.passiveName}</strong>：{activeHeroMeta.passiveShort}
                  </div>
                  <div className="arena3d-pause-toggles">
                    <button
                      type="button"
                      className={`arena3d-chip-btn is-dda is-dda-${state.dda.tier}`}
                      data-testid="arena3d-diff-toggle"
                      onClick={handleCycleDiffMode}
                      aria-label="切換動態難度模式"
                    >
                      {state.dda.mode === "auto" ? "自動" : "鎖"}·{ddaSpec.name}
                    </button>
                    <button
                      type="button"
                      className={"arena3d-chip-btn" + (state.ruleMode === "zen" ? " is-zen" : "")}
                      data-testid="arena3d-rule-toggle"
                      onClick={handleToggleRule}
                    >
                      {state.ruleMode === "arcade" ? "街機" : "護心"}
                    </button>
                    {isTouch ? (
                      <button
                        type="button"
                        className={"arena3d-chip-btn" + (autoFireOn ? " is-on" : "")}
                        data-testid="arena3d-autofire-toggle"
                        aria-pressed={autoFireOn}
                        onClick={handleToggleAutoFire}
                      >
                        {autoFireOn ? "⚡ 自動開火" : "⌨ 手動開火"}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className={"arena3d-chip-btn" + (soundOn ? " is-on" : "")}
                      data-testid="arena3d-sound-toggle"
                      aria-pressed={soundOn}
                      onClick={props.onToggleSound}
                    >
                      {soundOn ? "🔊 音效" : "🔇 靜音"}
                    </button>
                    <button
                      type="button"
                      className={"arena3d-chip-btn is-bgm" + (bgmOn ? " is-on" : "")}
                      data-testid="arena3d-bgm-toggle"
                      aria-pressed={bgmOn}
                      aria-label={bgmOn ? "關閉背景戰鼓氛圍音" : "開啟背景戰鼓氛圍音"}
                      onClick={handleToggleBgm}
                    >
                      {bgmIcon}
                      <span>戰鼓</span>
                    </button>
                    <button
                      type="button"
                      className={"arena3d-chip-btn" + (kbWeakGlow ? " is-on" : "")}
                      data-testid="arena3d-weakglow-toggle"
                      aria-pressed={kbWeakGlow}
                      onClick={handleToggleKbWeakGlow}
                    >
                      {kbWeakGlow ? "✨ 弱鍵微光" : "微光關"}
                    </button>
                    {isTouch && props.onToggleHaptic ? (
                      <button
                        type="button"
                        className={"arena3d-chip-btn" + (hapticOn !== false ? " is-on" : "")}
                        data-testid="arena3d-pause-haptic-btn"
                        aria-pressed={hapticOn !== false}
                        onClick={props.onToggleHaptic}
                      >
                        {hapticOn !== false ? "📳 震動" : "📴 震動"}
                      </button>
                    ) : null}
                    {props.onOpenSettings ? (
                      <button
                        type="button"
                        className="arena3d-chip-btn"
                        aria-label="開啟設定"
                        onClick={props.onOpenSettings}
                      >
                        ⚙ 設定
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : null}
              <div className="arena3d-overlay-actions">
                <button type="button" className="arena3d-primary-btn" onClick={handleTogglePause}>
                  繼續戰鬥
                </button>
                <button
                  type="button"
                  className="arena3d-ghost-btn"
                  data-testid="arena3d-pause-review-btn"
                  onClick={() => openMistakeScroll()}
                >
                  {mistakesBtnLabel}
                </button>
                <button
                  type="button"
                  className="arena3d-ghost-btn"
                  data-testid="arena3d-pause-history-btn"
                  onClick={() => openHistoryScroll("overview")}
                >
                  📊 戰績
                </button>
                {!isMobile && isTouch && props.onToggleHaptic ? (
                  <button
                    type="button"
                    className="arena3d-ghost-btn"
                    data-testid="arena3d-pause-haptic-btn"
                    aria-pressed={hapticOn !== false}
                    onClick={props.onToggleHaptic}
                  >
                    {hapticOn !== false ? "📳 震動：開" : "📴 震動：關"}
                  </button>
                ) : null}
                <button type="button" className="arena3d-ghost-btn" onClick={handleRestart}>
                  重新開戰
                </button>
                <button type="button" className="arena3d-ghost-btn" onClick={() => props.onExitToClassic("chars")}>
                  回經典模式
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {state.phase === "gameover" ? (
          <div className="arena3d-overlay" data-testid="arena3d-gameover-overlay" role="dialog" aria-modal="true" aria-labelledby="arena3d-gameover-title">
            <div className="arena3d-overlay-card is-over">
              <h2 id="arena3d-gameover-title">
                {dailyResult ? `⚡ 每日快刷通關 · 評價 ${dailyResult.run.grade}` : "防線失守・戰績結算"}
              </h2>
              {equippedTitle ? (
                <div className="arena3d-go-title-badge">{equippedTitle.icon} {equippedTitle.title}</div>
              ) : null}
              {dailyResult ? (
                <div className="arena3d-daily-result" data-testid="arena3d-daily-result">
                  <div className="arena3d-daily-tiles" aria-label="15 關戰果">
                    {dailyResult.run.tiles.map((t, idx) => (
                      <span key={idx} className={`arena3d-daily-tile is-${t}`}>
                        {t === "crit" ? "⚡" : t === "ok" ? "🟩" : "🟥"}
                      </span>
                    ))}
                  </div>
                  <div className="arena3d-daily-meta">
                    <span>{dailyResult.run.ok}/{dailyResult.run.total} 命中</span>
                    <span>{(dailyResult.run.ms / 1000).toFixed(1)}s</span>
                    <span>連刷 {dailyResult.streak} 天</span>
                  </div>
                  <div className="arena3d-copy-wrap">
                    <button
                      type="button"
                      className="arena3d-primary-btn"
                      data-testid="arena3d-daily-copy-btn"
                      data-copied={dailyCopyState === "ok" ? "" : undefined}
                      data-failed={dailyCopyState === "fail" ? "" : undefined}
                      onClick={() => void handleCopyDailyShare()}
                    >
                      {dailyCopyState === "ok" ? "✓ 已複製戰績卡" : "📋 複製 Emoji 戰績卡"}
                    </button>
                    <span className="arena3d-copy-tip" role="status">{dailyCopyMsg}</span>
                  </div>
                </div>
              ) : null}
              <div className="arena3d-summary-grid">
                <div><span>總擊破</span><strong>{state.totalKills} 體</strong></div>
                <div><span>最高連斬</span><strong>{state.maxCombo}</strong></div>
                <div><span>爆擊次數</span><strong>{state.critCount}</strong></div>
                <div><span>必殺討伐</span><strong>{state.ultCount}</strong></div>
                <div><span>正確率</span><strong>{accuracyPct}%</strong></div>
                <div><span>等級</span><strong>Lv.{state.level}</strong></div>
              </div>
              {state.relicOrder.length > 0 ? (
                <div className="arena3d-gameover-relics" data-testid="arena3d-gameover-relics">
                  <span className="arena3d-go-label">秘寶構築</span>
                  <div className="arena3d-go-chips">
                    {state.relicOrder.slice(0, 6).map((rid) => {
                      const spec = getRelicSpec(rid);
                      const stacks = state.relics[rid] ?? 0;
                      return (
                        <span key={rid} className="arena3d-go-chip is-relic" title={spec.desc}>
                          {spec.icon} {spec.name}×{stacks}
                        </span>
                      );
                    })}
                    {state.relicOrder.length > 6 ? (
                      <span className="arena3d-go-more">+{state.relicOrder.length - 6}</span>
                    ) : null}
                  </div>
                </div>
              ) : null}
              {sessionMistakes.length > 0 ? (
                <div className="arena3d-gameover-mistakes" data-testid="arena3d-gameover-mistakes">
                  <span className="arena3d-go-label">本局錯題（{sessionMistakes.length}）</span>
                  <div className="arena3d-go-chips">
                    {sessionMistakes.slice(0, 6).map((m) => (
                      <span
                        key={m.id}
                        className={"arena3d-go-chip" + (m.resolved ? " is-resolved" : "")}
                        title={`${m.prompt}：${m.displayCode}`}
                      >
                        {m.prompt}
                      </span>
                    ))}
                    {sessionMistakes.length > 6 ? (
                      <span className="arena3d-go-more">+{sessionMistakes.length - 6}</span>
                    ) : null}
                  </div>
                </div>
              ) : null}
              <div className="arena3d-overlay-actions">
                {sessionMistakes.length > 0 ? (
                  <>
                    <button
                      type="button"
                      className="arena3d-primary-btn"
                      data-testid="arena3d-gameover-review-btn"
                      onClick={() => openMistakeScroll("session")}
                    >
                      📝 檢討錯題（{sessionMistakes.length}）
                    </button>
                    <button
                      type="button"
                      className="arena3d-ghost-btn is-revenge"
                      data-testid="arena3d-gameover-revenge-btn"
                      onClick={() => handleStartRevenge("session")}
                    >
                      ⚔️ 錯題復仇戰（{sessionUnresolved > 0 ? sessionUnresolved : sessionMistakes.length} 題）
                    </button>
                  </>
                ) : null}
                <button
                  type="button"
                  className={sessionMistakes.length > 0 ? "arena3d-ghost-btn" : "arena3d-primary-btn"}
                  data-testid="arena3d-restart-btn"
                  onClick={handleRestart}
                >
                  再戰一局（Enter）
                </button>
                <button
                  type="button"
                  className="arena3d-ghost-btn"
                  data-testid="arena3d-gameover-history-btn"
                  onClick={() => openHistoryScroll("overview")}
                >
                  📊 戰績
                </button>
                {!dailyResult ? (
                  <button
                    type="button"
                    className="arena3d-ghost-btn"
                    onClick={() => {
                      saveArenaPref(safeSetItem, ARENA_RULE_KEY, "zen");
                      setRevenge(null);
                      setSessionMistakes([]);
                      props.onArenaRecord?.({ sessionStart: true, ddaTier: stateRef.current.dda.tier });
                      setState((s) => ({
                        ...createArenaState({
                          skin: "fantasy",
                          heroClass: s.heroClass,
                          track: s.track,
                          rootFocus: s.rootFocus,
                          shortFocus: s.shortFocus,
                          phraseFocus: s.phraseFocus,
                          ruleMode: "zen",
                          dda: s.dda,
                        }),
                      }));
                      drawNext({
                        rootFocus: stateRef.current.rootFocus,
                        shortFocus: stateRef.current.shortFocus,
                        phraseFocus: stateRef.current.phraseFocus,
                        isBossUlt: false,
                        ddaTier: stateRef.current.dda.tier,
                        slowChars: stateRef.current.dda.slowChars,
                      });
                    }}
                  >
                    切護心模式續戰
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <ArenaMistakeScroll
        open={mistakeScrollOpen}
        activeTab={mistakeScrollTab}
        onTabChange={setMistakeScrollTab}
        sessionMistakes={sessionMistakes}
        recentMistakes={recentMistakes}
        reps={reps}
        wordbook={wordbook}
        onClose={handleCloseMistakeScroll}
        onStartRevenge={handleStartRevenge}
        onRemoveMistake={handleRemoveMistake}
        onClearResolved={handleClearResolvedMistakes}
        onClearRecentAll={handleClearRecentAll}
        onToggleWordbook={props.onToggleWordbook}
        onAddWordbookMany={props.onAddWordbookMany}
        onLookupChar={props.onLookupChar}
      />

      <ArenaHistoryScroll
        open={historyScrollOpen}
        isMobile={isMobile}
        activeTab={historyScrollTab}
        onTabChange={setHistoryScrollTab}
        history={history ?? EMPTY_HISTORY}
        stats={props.stats ?? emptyStats()}
        settings={props.settings ?? FALLBACK_SETTINGS}
        bests={props.bests ?? emptyBests()}
        bestCombo={props.bestCombo ?? 0}
        dailyGoal={props.dailyGoal ?? 50}
        wordbook={wordbook}
        rpg={props.rpg}
        slowStats={slowStats}
        customPhrases={customPhrases}
        reps={reps}
        charPrimaryCode={props.charPrimaryCode}
        onClose={handleCloseHistoryScroll}
        onStartWeakTrack={() => {
          setHistoryScrollOpen(false);
          handleSwitchTrack("weak");
          if (stateRef.current.phase === "paused") {
            setState((s) => ({ ...s, phase: "playing" }));
          }
        }}
        onStartSlowDrill={handleStartSlowDrill}
        onEquipTitle={props.onEquipArenaTitle}
        onOpenClassicHistory={props.onOpenClassicHistory}
        onLookupChar={props.onLookupChar}
        onToggleWordbook={props.onToggleWordbook}
        onAddWordbookMany={props.onAddWordbookMany}
        onImportBackup={props.onImportBackup}
      />

      <ArenaCustomPhraseDialog
        open={customPhraseOpen}
        isMobile={isMobile}
        phrases={customPhrases}
        table={phraseTable}
        onUpdate={(next) => props.onUpdateCustomPhrases?.(next)}
        onClose={() => setCustomPhraseOpen(false)}
      />

      {isMobile ? props.mobileSheets : null}
    </div>
  );
}
