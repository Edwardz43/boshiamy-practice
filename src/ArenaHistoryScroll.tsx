// Native <dialog> War Record Scroll (戰績卷軸) for 蝦米無雙 3D.
// Pauses the 3D battle without unmounting the stage; strictly zero <input>/<textarea> on mobile.

import { useEffect, useId, useMemo, useRef, useState, type JSX } from "react";
import {
  type BackupFile,
  type BackupSettings,
  type DrillMode,
  type HeatmapCell,
  type HistoryStore,
  type ImportMode,
  type PersonalBests,
  type SavedStats,
  backupFilename,
  backupToJson,
  canShareBackupFiles,
  downloadJsonFile,
  formatDuration,
  formatPct,
  formatSpeed,
  heatmapWeeks,
  localDate,
  makeBackup,
  oversizedBackupMessage,
  parseBackup,
  periodDelta,
  practiceStreakDays,
  rangeTotals,
  seriesFor,
  shareBackupFile,
  todaySummary,
  topWeakItems,
} from "./historyLogic";
import { buildKeyboardWeakness, QWERTY_ROWS, type HeatmapMode } from "./weaknessLogic";
import { decodeSyncCode, encodeSyncCode, isSyncCodeSupported } from "./syncCodeLogic";
import { ARENA_DDA_TIERS, type ArenaDdaTier, type ArenaSkin } from "./arenaLogic";
import type { RpgState } from "./rpgLogic";
import { topSlowChars, type SlowRankItem, type SlowStats } from "./slowLogic";
import { computeMartialRank, evaluateArenaBadges, getEquippedTitleSpec } from "./arenaAchievementLogic";

export type ArenaHistoryTab = "overview" | "weakness" | "badges" | "sync";

type RangeLen = 7 | 30;
type Filter = DrillMode | "all";

const FILTERS: { v: Filter; label: string }[] = [
  { v: "all", label: "全部" },
  { v: "arena", label: "無雙" },
  { v: "roots", label: "字根" },
  { v: "chars", label: "常用字" },
  { v: "short", label: "簡碼" },
  { v: "phrases", label: "詞彙" },
  { v: "timed", label: "限時" },
  { v: "article", label: "文章" },
  { v: "puzzle", label: "猜字" },
  { v: "rain", label: "落字雨" },
  { v: "daily", label: "日報" },
];

const KB_MODES: { v: HeatmapMode; label: string }[] = [
  { v: "all", label: "綜合" },
  { v: "roots", label: "字根" },
  { v: "chars", label: "拆字" },
];

function formatByteSize(bytes: number): string {
  if (bytes < 1024) return bytes + " B";
  return (bytes / 1024).toFixed(1) + " KB";
}

function ArenaMiniChart(props: {
  title: string;
  testId: string;
  labels: string[];
  values: (number | null)[];
  kind: "bar" | "line";
  accent: string;
  accentSoft: string;
  yMin?: number;
  yMax?: number;
  formatTick: (v: number) => string;
  formatValue: (v: number) => string;
}): JSX.Element {
  const uid = useId().replace(/:/g, "");
  const w = 360;
  const h = 132;
  const padL = 40;
  const padR = 12;
  const padT = 12;
  const padB = 24;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;
  const numeric = props.values.filter((v): v is number => v != null && Number.isFinite(v));
  const dataMax = numeric.length ? Math.max(...numeric) : 0;
  const dataMin = numeric.length ? Math.min(...numeric, 0) : 0;
  const yMin = props.yMin != null ? props.yMin : Math.min(0, dataMin);
  const rawMax = props.yMax != null ? props.yMax : dataMax;
  const yMax = rawMax > yMin ? rawMax : yMin + 1;
  const n = props.labels.length;
  const barW = n > 0 ? Math.max(3, Math.min(16, (innerW / Math.max(n, 1)) * 0.56)) : 8;
  const plotInset = props.kind === "bar" ? Math.max(11, barW / 2 + 5) : 9;
  const xAt = (i: number): number => {
    if (n <= 1) return padL + innerW / 2;
    return padL + plotInset + (i / (n - 1)) * (innerW - plotInset * 2);
  };
  const yAt = (v: number): number => padT + innerH - ((v - yMin) / (yMax - yMin)) * innerH;
  const ticks = [yMin, yMin + (yMax - yMin) / 2, yMax];
  const points: { i: number; x: number; y: number; v: number }[] = [];
  props.values.forEach((v, i) => {
    if (v == null || !Number.isFinite(v)) return;
    points.push({ i, x: xAt(i), y: yAt(v), v });
  });
  const linePath = points
    .map((p, idx) => (idx === 0 ? "M" : "L") + p.x.toFixed(1) + " " + p.y.toFixed(1))
    .join(" ");
  const areaPath =
    points.length >= 2
      ? `${linePath} L${points[points.length - 1].x.toFixed(1)} ${(padT + innerH).toFixed(1)} L${points[0].x.toFixed(1)} ${(padT + innerH).toFixed(1)} Z`
      : "";
  const xLabels =
    n <= 8
      ? props.labels.map((d, i) => ({ i, label: d.slice(5) }))
      : [0, Math.floor((n - 1) / 2), n - 1].map((i) => ({ i, label: props.labels[i].slice(5) }));

  return (
    <figure className="arena-h-chart-card">
      <figcaption className="arena-h-chart-cap">{props.title}</figcaption>
      <svg viewBox={`0 0 ${w} ${h}`} className="arena-h-chart" data-testid={props.testId} role="img" aria-label={props.title}>
        <defs>
          <linearGradient id={`ah-bar-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={props.accent} stopOpacity="0.96" />
            <stop offset="100%" stopColor={props.accentSoft} stopOpacity="0.62" />
          </linearGradient>
          <linearGradient id={`ah-area-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={props.accent} stopOpacity="0.28" />
            <stop offset="100%" stopColor={props.accent} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {ticks.map((t, i) => (
          <g key={i}>
            <line
              x1={padL}
              y1={yAt(t)}
              x2={padL + innerW}
              y2={yAt(t)}
              stroke={i === 0 ? "rgba(226, 232, 240, 0.28)" : "rgba(226, 232, 240, 0.12)"}
              strokeDasharray={i === 0 ? undefined : "2 3"}
              strokeWidth="1"
            />
            <text x={padL - 6} y={yAt(t) + 3} textAnchor="end" fill="#cbd5e1" fontSize="9">
              {props.formatTick(t)}
            </text>
          </g>
        ))}
        {props.kind === "bar"
          ? props.values.map((v, i) => {
              if (v == null || !Number.isFinite(v) || v <= 0) return null;
              const y = yAt(v);
              return (
                <rect
                  key={props.labels[i]}
                  x={xAt(i) - barW / 2}
                  y={y}
                  width={barW}
                  height={Math.max(2, padT + innerH - y)}
                  rx="2.5"
                  fill={`url(#ah-bar-${uid})`}
                >
                  <title>{`${props.labels[i]} ${props.formatValue(v)}`}</title>
                </rect>
              );
            })
          : null}
        {props.kind === "line" && areaPath ? <path d={areaPath} fill={`url(#ah-area-${uid})`} /> : null}
        {props.kind === "line" && linePath ? (
          <path d={linePath} fill="none" stroke={props.accent} strokeWidth="2.1" strokeLinejoin="round" strokeLinecap="round" />
        ) : null}
        {props.kind === "line"
          ? points.map((p) => (
              <circle key={props.labels[p.i]} cx={p.x} cy={p.y} r="2.8" fill={props.accent} stroke="#0f172a" strokeWidth="1.4">
                <title>{`${props.labels[p.i]} ${props.formatValue(p.v)}`}</title>
              </circle>
            ))
          : null}
        {xLabels.map((x) => (
          <text key={x.i} x={xAt(x.i)} y={h - 6} textAnchor="middle" fill="#cbd5e1" fontSize="9">
            {x.label}
          </text>
        ))}
      </svg>
      {numeric.length === 0 ? <p className="arena-h-chart-empty">這段期間還沒有資料。</p> : null}
    </figure>
  );
}

export function ArenaHistoryScroll(props: {
  open: boolean;
  skin?: ArenaSkin;
  isMobile: boolean;
  activeTab: ArenaHistoryTab;
  onTabChange: (tab: ArenaHistoryTab) => void;
  history: HistoryStore;
  stats: SavedStats;
  settings: BackupSettings;
  bests: PersonalBests;
  bestCombo: number;
  dailyGoal: number;
  wordbook: readonly string[];
  rpg?: RpgState;
  slowStats?: SlowStats;
  customPhrases?: readonly string[];
  reps: Record<string, string>;
  charPrimaryCode?: Record<string, string>;
  onClose: () => void;
  onStartWeakTrack: () => void;
  onStartSlowDrill?: (items: SlowRankItem[]) => void;
  onEquipTitle?: (badgeId: string | null) => void;
  onOpenClassicHistory?: () => void;
  onLookupChar?: (ch: string) => void;
  onToggleWordbook?: (ch: string) => void;
  onAddWordbookMany?: (chars: string[]) => void;
  onImportBackup?: (data: BackupFile, mode: ImportMode) => void;
}): JSX.Element {
  const {
    open,
    isMobile,
    activeTab,
    onTabChange,
    history,
    stats,
    settings,
    bests,
    bestCombo,
    dailyGoal,
    wordbook,
    rpg,
    slowStats,
    customPhrases,
    reps,
    onClose,
    onStartWeakTrack,
    onStartSlowDrill,
    onEquipTitle,
    onOpenClassicHistory,
    onLookupChar,
    onToggleWordbook,
    onAddWordbookMany,
    onImportBackup,
  } = props;

  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const openRef = useRef(open);
  openRef.current = open;
  const lastStatusRef = useRef("");
  const titleId = useId();
  const tabOverviewId = useId();
  const tabWeakId = useId();
  const tabBadgesId = useId();
  const tabSyncId = useId();

  const [range, setRange] = useState<RangeLen>(7);
  const [filter, setFilter] = useState<Filter>("all");
  const [kbMode, setKbMode] = useState<HeatmapMode>("all");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<HeatmapCell | null>(null);
  const [pending, setPending] = useState<BackupFile | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const [copyFallback, setCopyFallback] = useState("");
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [syncBusy, setSyncBusy] = useState(false);

  const syncSupported = useMemo(() => isSyncCodeSupported(), []);
  const canShare = useMemo(() => canShareBackupFiles(), []);
  const wordbookSet = useMemo(() => new Set(wordbook), [wordbook]);

  const announce = (raw: string, tone: "ok" | "err") => {
    // Append NBSP when repeating the exact same message so VoiceOver announces it again
    const text = raw === lastStatusRef.current ? raw + "\u00A0" : raw;
    lastStatusRef.current = text;
    setStatusMsg({ text, tone });
  };

  // Sync native <dialog> showModal() / close() lifecycle
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      setStatusMsg(null);
      setPending(null);
      setCopyFallback("");
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {
          dialog.setAttribute("open", "");
        }
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Native close event + Safari light-dismiss fallback when closedby is unsupported
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = "";
      if (openRef.current) onClose();
    };
    dialog.addEventListener("close", handleClose);

    let cleanupPointer: (() => void) | undefined;
    if (typeof HTMLDialogElement !== "undefined" && !("closedBy" in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      const onDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e) && dialog.open) {
          dialog.close();
        }
        pressedOutside = false;
      };
      dialog.addEventListener("pointerdown", onDown);
      dialog.addEventListener("pointerup", onUp);
      cleanupPointer = () => {
        dialog.removeEventListener("pointerdown", onDown);
        dialog.removeEventListener("pointerup", onUp);
      };
    }

    return () => {
      dialog.removeEventListener("close", handleClose);
      cleanupPointer?.();
    };
  }, [onClose]);

  const today = localDate();
  const todayInfo = useMemo(() => (open ? todaySummary(history, today, dailyGoal) : null), [open, history, today, dailyGoal]);
  const streakDays = useMemo(() => (open ? practiceStreakDays(history, today) : 0), [open, history, today]);
  const rows = useMemo(() => (open ? seriesFor(history, today, range, filter) : []), [open, history, today, range, filter]);
  const totals = useMemo(() => (open ? rangeTotals(history, today, range, filter) : { tried: 0, ok: 0, ms: 0 }), [open, history, today, range, filter]);
  const delta = useMemo(() => (open ? periodDelta(history, today, range, filter) : { triedDiff: null, accDiffPct: null }), [open, history, today, range, filter]);
  const heatCols = useMemo(() => (open && activeTab === "weakness" ? heatmapWeeks(history, today, 12) : []), [open, activeTab, history, today]);
  const weakRank = useMemo(
    () => (open && activeTab === "weakness" ? topWeakItems(stats.missChars, stats.missRoots, 20) : []),
    [open, activeTab, stats.missChars, stats.missRoots],
  );
  const kbWeak = useMemo(
    () =>
      open && activeTab === "weakness"
        ? buildKeyboardWeakness({
            missChars: stats.missChars,
            missRoots: stats.missRoots,
            charPrimaryCode: props.charPrimaryCode ?? {},
            mode: kbMode,
          })
        : null,
    [open, activeTab, stats.missChars, stats.missRoots, props.charPrimaryCode, kbMode],
  );

  const slowTop = useMemo(
    () => (open && activeTab === "weakness" && slowStats ? topSlowChars(slowStats, 10) : []),
    [open, activeTab, slowStats],
  );
  const badgeEval = useMemo(
    () => (open && activeTab === "badges" ? evaluateArenaBadges({ arena: bests.arena, streakDays, today }) : null),
    [open, activeTab, bests.arena, streakDays, today],
  );
  const rankInfo = useMemo(
    () => (open && activeTab === "badges" ? computeMartialRank(bests.arena) : null),
    [open, activeTab, bests.arena],
  );
  const equippedTitle = useMemo(
    () => (open ? getEquippedTitleSpec(bests.arena) : null),
    [open, bests.arena],
  );
  const arenaStats = bests.arena;
  const bestDdaBadge =
    arenaStats && arenaStats.bestDdaTier >= 1 && arenaStats.bestDdaTier <= 5
      ? ARENA_DDA_TIERS[arenaStats.bestDdaTier as ArenaDdaTier].badge
      : "尚未挑戰";
  const accent = "#fbbf24";
  const accentSoft = "#d97706";

  const makeCurrentBackup = (): BackupFile =>
    makeBackup({
      stats,
      history,
      settings,
      bests,
      wordbook: [...wordbook],
      bestCombo,
      rpg,
      slowStats,
      customPhrases: customPhrases ? [...customPhrases] : undefined,
    });

  async function doCopySyncCode(): Promise<void> {
    if (!syncSupported || syncBusy) return;
    setSyncBusy(true);
    try {
      const code = await encodeSyncCode(makeCurrentBackup());
      const byteLen = new TextEncoder().encode(code).byteLength;
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
          await navigator.clipboard.writeText(code);
          setCopyFallback("");
          announce(`已複製同步碼（約 ${formatByteSize(byteLen)}），到另一台裝置貼上即可智慧同步。`, "ok");
          return;
        }
      } catch {
        /* fallback to selectable code box below (zero <textarea>!) */
      }
      setCopyFallback(code);
      announce(`已產生同步碼（約 ${formatByteSize(byteLen)}），請選取下方區塊手動複製。`, "ok");
    } catch (e) {
      announce(e instanceof Error && e.message ? e.message : "產生同步碼失敗，請改用 JSON 備份。", "err");
    } finally {
      setSyncBusy(false);
    }
  }

  async function decodeAndOpenPending(rawText: string): Promise<void> {
    if (!syncSupported || syncBusy) return;
    setSyncBusy(true);
    try {
      const res = await decodeSyncCode(rawText);
      if (!res.ok) {
        setPending(null);
        announce(res.error, "err");
        return;
      }
      setPending(res.data);
      announce("已解析同步碼，請選擇匯入方式。", "ok");
    } finally {
      setSyncBusy(false);
    }
  }

  async function doReadClipboard(): Promise<void> {
    if (!syncSupported || syncBusy) return;
    if (!navigator.clipboard || typeof navigator.clipboard.readText !== "function") {
      announce(isMobile ? "無法讀取剪貼簿，可點「經典紀錄頁」手動貼上。" : "無法讀取剪貼簿，請點「手動貼上同步碼」。", "err");
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      if (!text || !text.trim()) {
        announce("剪貼簿目前沒有文字，請先在另一台裝置複製同步碼。", "err");
        return;
      }
      setPasteText(text);
      await decodeAndOpenPending(text);
    } catch {
      announce(isMobile ? "瀏覽器未授權讀取剪貼簿，可點「經典紀錄頁」手動貼上。" : "瀏覽器未授權讀取剪貼簿，請改用「手動貼上同步碼」。", "err");
    }
  }

  function doExportJson(): void {
    downloadJsonFile(backupFilename(today), backupToJson(makeCurrentBackup()));
    announce("已匯出 JSON 備份檔。", "ok");
  }

  async function doShareJson(): Promise<void> {
    const ok = await shareBackupFile(backupFilename(today), backupToJson(makeCurrentBackup()));
    announce(ok ? "已打開分享選單。" : "分享已取消或裝置不支援，請改用「匯出備份」。", ok ? "ok" : "err");
  }

  // Detached file input: NEVER appended to the DOM, preserving mobile zero-<input> invariant
  function doPickJsonFile(): void {
    const inp = document.createElement("input");
    inp.type = "file";
    inp.accept = "application/json,.json";
    inp.onchange = () => {
      const file = inp.files?.[0];
      if (!file) return;
      const tooBig = oversizedBackupMessage(file.size);
      if (tooBig) {
        setPending(null);
        announce(tooBig, "err");
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const text = typeof reader.result === "string" ? reader.result : "";
        const parsed = parseBackup(text);
        if (!parsed.ok) {
          setPending(null);
          announce(parsed.error, "err");
          return;
        }
        setPending(parsed.data);
        announce("已讀取備份檔，請選擇匯入方式。", "ok");
      };
      reader.onerror = () => announce("讀取檔案失敗，請再試一次。", "err");
      reader.readAsText(file);
    };
    inp.click();
  }

  function confirmImport(mode: ImportMode): void {
    if (!pending || !onImportBackup) return;
    onImportBackup(pending, mode);
    setPending(null);
    setCopyFallback("");
    setPasteOpen(false);
    setPasteText("");
    announce(
      mode === "sync"
        ? "已完成智慧同步，已自動避免重複加總。"
        : mode === "merge"
          ? "已合併到現有紀錄。"
          : "已用備份檔覆蓋現有紀錄。",
      "ok",
    );
  }

  const handleCloseClick = () => {
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    else onClose();
  };

  const handleLookupAndClose = (ch: string) => {
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    onClose();
    onLookupChar?.(ch);
  };

  const handleWeakTrackClick = () => {
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    onStartWeakTrack();
  };

  const handleClassicHistoryClick = () => {
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    onClose();
    onOpenClassicHistory?.();
  };

  const dialogClosedByAttr = { closedby: "any" } as Record<string, string>;

  return (
    <dialog
      ref={dialogRef}
      {...dialogClosedByAttr}
      aria-labelledby={titleId}
      className="arena3d-history-dialog is-fantasy"
      data-testid="arena3d-history-dialog"
    >
      {open ? (
        <div className="arena3d-scroll-inner arena3d-h-inner">
          <header className="arena3d-scroll-head">
            <div className="arena3d-scroll-title-wrap">
              <h1 id={titleId} className="arena3d-scroll-title">
                📊 戰績卷軸
              </h1>
              <span className="arena3d-scroll-sub">
                {todayInfo ? `今日 ${todayInfo.tried}/${todayInfo.goal} 題（${todayInfo.pct}%）` : ""}
                {streakDays > 0 ? ` · 連續 ${streakDays} 天` : " · 暫停中不重置"}
              </span>
            </div>
            <div className="arena-h-head-actions">
              {onOpenClassicHistory ? (
                <button
                  type="button"
                  className="arena3d-scroll-chip-btn"
                  data-testid="arena3d-history-open-classic"
                  onClick={handleClassicHistoryClick}
                >
                  經典紀錄頁
                </button>
              ) : null}
              <button
                type="button"
                className="arena3d-scroll-close"
                data-testid="arena3d-history-close-btn"
                aria-label="關閉戰績卷軸"
                onClick={handleCloseClick}
              >
                ✕
              </button>
            </div>
          </header>

          <div className="arena3d-scroll-tabs" role="tablist" aria-label="戰績卷軸分頁">
            <button
              type="button"
              id={tabOverviewId}
              role="tab"
              aria-selected={activeTab === "overview"}
              data-testid="arena3d-history-tab-overview"
              className={`arena3d-scroll-tab${activeTab === "overview" ? " is-on" : ""}`}
              onClick={() => onTabChange("overview")}
            >
              ⚔️ 戰功趨勢
            </button>
            <button
              type="button"
              id={tabWeakId}
              role="tab"
              aria-selected={activeTab === "weakness"}
              data-testid="arena3d-history-tab-weakness"
              className={`arena3d-scroll-tab${activeTab === "weakness" ? " is-on" : ""}`}
              onClick={() => onTabChange("weakness")}
            >
              🔥 弱點熱區
            </button>
            <button
              type="button"
              id={tabBadgesId}
              role="tab"
              aria-selected={activeTab === "badges"}
              data-testid="arena3d-history-tab-badges"
              className={`arena3d-scroll-tab${activeTab === "badges" ? " is-on" : ""}`}
              onClick={() => onTabChange("badges")}
            >
              🏅 稱號勳章
            </button>
            <button
              type="button"
              id={tabSyncId}
              role="tab"
              aria-selected={activeTab === "sync"}
              data-testid="arena3d-history-tab-sync"
              className={`arena3d-scroll-tab${activeTab === "sync" ? " is-on" : ""}`}
              onClick={() => onTabChange("sync")}
            >
              ☁️ 跨裝置同步
            </button>
          </div>

          <div className="arena3d-h-body">
            {activeTab === "overview" ? (
              <div role="tabpanel" aria-labelledby={tabOverviewId} className="arena-h-panel">
                <section className="arena-h-war-card" data-testid="arena3d-war-record" aria-label="無雙戰功">
                  <div className="arena-h-sec-head">
                    <h2>⚔️ 蝦米無雙戰功</h2>
                    <span>{arenaStats ? `已參戰 ${arenaStats.sessions} 場` : "開戰後自動記錄"}</span>
                  </div>
                  <div className="arena-h-war-grid">
                    <div><span>累計擊破</span><strong>{arenaStats?.totalKills ?? 0} 體</strong></div>
                    <div><span>單局最高</span><strong>{arenaStats?.bestKills ?? 0} 體</strong></div>
                    <div><span>最高連斬</span><strong>{arenaStats?.bestCombo ?? 0}</strong></div>
                    <div><span>魔王討伐</span><strong>{arenaStats?.bossKills ?? 0} 次</strong></div>
                    <div><span>最高奪旗</span><strong>{arenaStats?.bestFlags ?? 0} 面</strong></div>
                    <div><span>最高段位</span><strong>{bestDdaBadge}</strong></div>
                    <div><span>每日快刷</span><strong>{arenaStats?.dailyClears ?? 0} 次{arenaStats?.dailyBestGrade ? ` (${arenaStats.dailyBestGrade})` : ""}</strong></div>
                    <div><span>配戴稱號</span><strong>{equippedTitle ? `${equippedTitle.icon} ${equippedTitle.title}` : "未配戴"}</strong></div>
                  </div>
                </section>

                {todayInfo ? (
                  <div className="arena-h-goal">
                    <div className="arena-h-goal-head">
                      <span>{todayInfo.done ? "🎉 今日目標達成" : "🎯 今日練功進度"}</span>
                      <strong>{todayInfo.tried} / {todayInfo.goal} 題（{todayInfo.pct}%）</strong>
                    </div>
                    <div className="arena-h-goal-track" aria-hidden="true">
                      <div className="arena-h-goal-fill" style={{ transform: `scaleX(${Math.min(1, todayInfo.pct / 100)})` }} />
                    </div>
                  </div>
                ) : null}

                <div className="arena-h-controls">
                  <div className="arena-h-seg" role="group" aria-label="檢視天數">
                    {([7, 30] as RangeLen[]).map((n) => (
                      <button
                        key={n}
                        type="button"
                        data-testid={`arena-h-range-${n}`}
                        aria-pressed={range === n}
                        className={`arena3d-scroll-chip-btn${range === n ? " is-on" : ""}`}
                        onClick={() => setRange(n)}
                      >
                        近 {n} 天
                      </button>
                    ))}
                  </div>
                  <div className="arena-h-seg is-scroll" role="group" aria-label="練習模式篩選">
                    {FILTERS.map((f) => (
                      <button
                        key={f.v}
                        type="button"
                        data-testid={`arena-h-filter-${f.v}`}
                        aria-pressed={filter === f.v}
                        className={`arena3d-scroll-chip-btn${filter === f.v ? " is-on" : ""}`}
                        onClick={() => setFilter(f.v)}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="arena-h-summary">
                  <div className="arena-h-stat">
                    <span>題數</span>
                    <strong>{totals.tried}</strong>
                    {delta.triedDiff != null ? (
                      <em className={delta.triedDiff > 0 ? "is-up" : delta.triedDiff < 0 ? "is-down" : ""}>
                        比前 {range} 天 {delta.triedDiff >= 0 ? "+" : ""}{delta.triedDiff}
                      </em>
                    ) : null}
                  </div>
                  <div className="arena-h-stat">
                    <span>正確率</span>
                    <strong>{formatPct(totals)}</strong>
                    {delta.accDiffPct != null ? (
                      <em className={delta.accDiffPct > 0 ? "is-up" : delta.accDiffPct < 0 ? "is-down" : ""}>
                        {delta.accDiffPct > 0 ? `↑${delta.accDiffPct}%` : delta.accDiffPct < 0 ? `↓${Math.abs(delta.accDiffPct)}%` : "持平"}
                      </em>
                    ) : null}
                  </div>
                  <div className="arena-h-stat">
                    <span>練習時間</span>
                    <strong>{totals.ms > 0 ? formatDuration(totals.ms) : "—"}</strong>
                  </div>
                  <div className="arena-h-stat">
                    <span>{filter === "article" ? "速度" : "平均速度"}</span>
                    <strong>{formatSpeed(totals, filter)}</strong>
                  </div>
                </div>

                <div className="arena-h-charts">
                  <ArenaMiniChart
                    title={`題數（近 ${range} 天）`}
                    testId="arena-h-chart-volume"
                    labels={rows.map((r) => r.date)}
                    values={rows.map((r) => r.stats.tried)}
                    kind="bar"
                    accent={accent}
                    accentSoft={accentSoft}
                    formatTick={(v) => String(Math.round(v))}
                    formatValue={(v) => `${Math.round(v)} 題`}
                  />
                  <ArenaMiniChart
                    title={`正確率（近 ${range} 天）`}
                    testId="arena-h-chart-accuracy"
                    labels={rows.map((r) => r.date)}
                    values={rows.map((r) => r.accuracy)}
                    kind="line"
                    accent="#34d399"
                    accentSoft="#059669"
                    yMin={0}
                    yMax={1}
                    formatTick={(v) => `${Math.round(v * 100)}%`}
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                  />
                  <ArenaMiniChart
                    title={`速度（${filter === "article" ? "字/分" : "秒/題"}，近 ${range} 天）`}
                    testId="arena-h-chart-speed"
                    labels={rows.map((r) => r.date)}
                    values={filter === "article" ? rows.map((r) => r.cpm) : rows.map((r) => r.secPerItem)}
                    kind="line"
                    accent="#38bdf8"
                    accentSoft="#0284c7"
                    formatTick={(v) => (v >= 10 ? String(Math.round(v)) : (Math.round(v * 10) / 10).toFixed(1))}
                    formatValue={(v) =>
                      filter === "article" ? `${Math.round(v)} 字/分` : `${(Math.round(v * 10) / 10).toFixed(1)} 秒/題`
                    }
                  />
                </div>

                {(bestCombo > 0 ||
                  bests.articleBestCpm ||
                  bests.rainBest ||
                  (bests.dailyChallenge?.bestStreak ?? 0) > 0 ||
                  Object.keys(bests.timedBestByDiff).length > 0) ? (
                  <div className="arena-h-bests">
                    <span className="arena-h-bests-label">🏆 個人最佳</span>
                    {bestCombo > 0 ? <span className="arena-h-best-pill">最高連擊：{bestCombo}</span> : null}
                    {Object.entries(bests.timedBestByDiff)
                      .sort((a, b) => Number(a[0]) - Number(b[0]))
                      .map(([, rec]) => (
                        <span key={rec.diff} className="arena-h-best-pill">
                          限時前 {rec.diff}：{rec.score} 字/分
                        </span>
                      ))}
                    {bests.articleBestCpm ? (
                      <span className="arena-h-best-pill">文章最快：{bests.articleBestCpm.cpm} 字/分</span>
                    ) : null}
                    {bests.rainBest ? (
                      <span className="arena-h-best-pill">落字雨：{bests.rainBest.score} 分</span>
                    ) : null}
                    {bests.dailyChallenge && bests.dailyChallenge.bestStreak > 0 ? (
                      <span className="arena-h-best-pill">日報連勝：{bests.dailyChallenge.bestStreak} 天</span>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}

            {activeTab === "weakness" ? (
              <div role="tabpanel" aria-labelledby={tabWeakId} className="arena-h-panel">
                <div className="arena-h-card">
                  <div className="arena-h-sec-head">
                    <h2>近 12 週練習日曆</h2>
                    <div className="history-heatmap-legend" aria-hidden="true">
                      <span>少</span>
                      {([0, 1, 2, 3, 4] as const).map((lv) => (
                        <span key={lv} className={`hm-cell is-lv${lv}`} />
                      ))}
                      <span>多</span>
                    </div>
                  </div>
                  <div className="hm-scroll">
                    <div className="hm-wrap">
                      <div className="hm-months">
                        {heatCols.map((col, idx) => {
                          const firstVisible = col.find((c) => !c.future) ?? col[0];
                          const m = Number(firstVisible.date.slice(5, 7));
                          const prevCol = idx > 0 ? heatCols[idx - 1] : null;
                          const prevFirst = prevCol ? prevCol.find((c) => !c.future) ?? prevCol[0] : null;
                          const prevM = prevFirst ? Number(prevFirst.date.slice(5, 7)) : -1;
                          return (
                            <span key={col[0].date} className="hm-month-label">
                              {idx === 0 || m !== prevM ? `${m}月` : ""}
                            </span>
                          );
                        })}
                      </div>
                      <div className="hm-body">
                        <div className="hm-dow" aria-hidden="true">
                          <span /><span>一</span><span /><span>三</span><span /><span>五</span><span />
                        </div>
                        <div className="hm-grid" role="grid" aria-label="近 12 週練習日曆">
                          {heatCols.map((col) => (
                            <div key={col[0].date} className="hm-col">
                              {col.map((cell) => {
                                if (cell.future) return <span key={cell.date} className="hm-cell is-future" aria-hidden="true" />;
                                const isSel = selectedDay?.date === cell.date;
                                const acc = cell.tried > 0 ? `${Math.round((cell.ok / cell.tried) * 100)}%` : "—";
                                const tip = `${cell.date}：${cell.tried} 題${cell.tried > 0 ? `（正確率 ${acc}）` : ""}`;
                                return (
                                  <button
                                    key={cell.date}
                                    type="button"
                                    title={tip}
                                    aria-label={tip}
                                    aria-pressed={isSel}
                                    className={`hm-cell is-lv${cell.level}${isSel ? " is-selected" : ""}`}
                                    onClick={() => setSelectedDay((prev) => (prev?.date === cell.date ? null : cell))}
                                  />
                                );
                              })}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="arena-h-muted">
                    {selectedDay
                      ? `${selectedDay.date}：${selectedDay.tried} 題${selectedDay.tried > 0 ? ` · 答對 ${selectedDay.ok}（${Math.round((selectedDay.ok / selectedDay.tried) * 100)}%）` : "（當天沒有練習）"}`
                      : "點選任一格查看當天題數與正確率"}
                  </div>
                </div>

                {kbWeak ? (
                  <div className="arena-h-card">
                    <div className="arena-h-sec-head">
                      <h2>26 鍵弱點熱區圖</h2>
                      <div className="arena-h-seg" role="group" aria-label="弱點熱區維度">
                        {KB_MODES.map((m) => (
                          <button
                            key={m.v}
                            type="button"
                            aria-pressed={kbMode === m.v}
                            className={`arena3d-scroll-chip-btn${kbMode === m.v ? " is-on" : ""}`}
                            onClick={() => setKbMode(m.v)}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="kb-hm-rows">
                      {QWERTY_ROWS.map((rowStr, rowIdx) => (
                        <div key={rowIdx} className={`kb-hm-row kb-hm-row-${rowIdx}`}>
                          {Array.from(rowStr).map((k) => {
                            const entry = kbWeak[k];
                            const isSel = selectedKey === k;
                            return (
                              <button
                                key={k}
                                type="button"
                                data-level={entry.level}
                                aria-pressed={isSel}
                                aria-label={`${k.toUpperCase()} 鍵，累計失誤 ${entry.score} 次`}
                                className={`kb-hm-key is-lv${entry.level}${isSel ? " is-selected" : ""}`}
                                onClick={() => setSelectedKey((prev) => (prev === k ? null : k))}
                              >
                                <span className="kb-hm-letter">{k.toUpperCase()}</span>
                                {entry.score > 0 ? <span className="kb-hm-score">{entry.score}</span> : null}
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                    {selectedKey && kbWeak[selectedKey] ? (
                      <div className="arena-h-kb-detail">
                        <div className="arena-h-muted">
                          <strong>{selectedKey.toUpperCase()} 鍵</strong>
                          {reps[selectedKey] ? `（${reps[selectedKey]}）` : ""} · 累計失誤 {kbWeak[selectedKey].score} 次
                        </div>
                        {kbMode !== "chars" && kbWeak[selectedKey].roots.length > 0 ? (
                          <div className="arena-h-chip-wrap">
                            {kbWeak[selectedKey].roots.map((r) => (
                              <span key={r.glyph} className="arena-h-detail-chip">{r.glyph} ×{r.count}</span>
                            ))}
                          </div>
                        ) : null}
                        {kbMode !== "roots" && kbWeak[selectedKey].chars.length > 0 ? (
                          <div className="arena-h-chip-wrap">
                            {kbWeak[selectedKey].chars.map((ch) => (
                              <span key={ch.c} className="arena-h-detail-chip is-char">
                                <button type="button" className="arena-h-inline-btn" onClick={() => handleLookupAndClose(ch.c)}>
                                  {ch.c} {ch.code.toUpperCase()} ×{ch.count}
                                </button>
                                {onToggleWordbook ? (
                                  <button
                                    type="button"
                                    className="arena-h-inline-star"
                                    aria-pressed={wordbookSet.has(ch.c)}
                                    aria-label={`${wordbookSet.has(ch.c) ? "移出生字本" : "加入生字本"}：${ch.c}`}
                                    onClick={() => onToggleWordbook(ch.c)}
                                  >
                                    {wordbookSet.has(ch.c) ? "★" : "☆"}
                                  </button>
                                ) : null}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      <p className="arena-h-muted">點選任一按鍵，查看常錯字根與中文字。</p>
                    )}
                  </div>
                ) : null}

                <div className="arena-h-card" data-testid="arena-h-slow-card">
                  <div className="arena-h-sec-head">
                    <h2>🐢 慢字／猶豫診斷{slowTop.length > 0 ? ` Top ${slowTop.length}` : ""}</h2>
                    {slowTop.length > 0 && onStartSlowDrill ? (
                      <button
                        type="button"
                        className="arena3d-primary-btn arena-h-cta"
                        data-testid="arena3d-slow-drill-btn"
                        onClick={() => {
                          const d = dialogRef.current;
                          if (d?.open) d.close();
                          onStartSlowDrill(slowTop);
                        }}
                      >
                        🔥 慢字特訓
                      </button>
                    ) : null}
                  </div>
                  {slowTop.length === 0 ? (
                    <p className="arena-h-muted">目前沒有超過 2.5 秒猶豫的慢字，出招很俐落！</p>
                  ) : (
                    <div className="arena-h-slow-grid">
                      {slowTop.map((item) => {
                        const pCode = props.charPrimaryCode?.[item.char]?.toUpperCase() ?? "";
                        return (
                          <div key={item.char} className="arena-h-slow-item">
                            <span className="arena-h-weak-glyph">{item.char}</span>
                            <span className="arena-h-slow-meta">
                              {pCode ? <code>{pCode}</code> : null}
                              <span>均 {(item.emaMs / 1000).toFixed(1)}s · 猶豫 {item.slowCount} 次</span>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="arena-h-card">
                  <div className="arena-h-sec-head">
                    <h2>弱點排行{weakRank.length > 0 ? ` Top ${weakRank.length}` : ""}</h2>
                    <div className="arena-h-actions">
                      {weakRank.length > 0 && onAddWordbookMany ? (() => {
                        const chars = weakRank.filter((x) => x.kind === "char").map((x) => x.glyph);
                        const unsaved = chars.filter((c) => !wordbookSet.has(c));
                        return chars.length > 0 ? (
                          <button
                            type="button"
                            className="arena3d-scroll-chip-btn"
                            disabled={unsaved.length === 0}
                            onClick={() => onAddWordbookMany(unsaved)}
                          >
                            {unsaved.length === 0 ? "★ 皆已收藏" : `☆ 加入生字本 (+${unsaved.length})`}
                          </button>
                        ) : null;
                      })() : null}
                      {weakRank.length > 0 ? (
                        <button
                          type="button"
                          className="arena3d-primary-btn arena-h-cta"
                          data-testid="arena3d-history-start-weak"
                          onClick={handleWeakTrackClick}
                        >
                          ⚔️ 切弱點軌開戰
                        </button>
                      ) : null}
                    </div>
                  </div>
                  {weakRank.length === 0 ? (
                    <p className="arena-h-muted">目前沒有累積弱點，繼續保持！</p>
                  ) : (
                    <div className="arena-h-weak-grid">
                      {weakRank.map((item) => (
                        <div key={item.key} className="arena-h-weak-item">
                          <span className="arena-h-weak-glyph">{item.glyph}</span>
                          <span className="arena-h-weak-meta">
                            {item.sub ? `${item.sub} · ` : ""}×{item.count}
                          </span>
                          {item.kind === "char" ? (
                            <span className="arena-h-weak-btns">
                              {onLookupChar ? (
                                <button type="button" className="arena-h-inline-btn" onClick={() => handleLookupAndClose(item.glyph)}>
                                  查碼
                                </button>
                              ) : null}
                              {onToggleWordbook ? (
                                <button
                                  type="button"
                                  className="arena-h-inline-star"
                                  aria-pressed={wordbookSet.has(item.glyph)}
                                  aria-label={`${wordbookSet.has(item.glyph) ? "移出生字本" : "加入生字本"}：${item.glyph}`}
                                  onClick={() => onToggleWordbook(item.glyph)}
                                >
                                  {wordbookSet.has(item.glyph) ? "★" : "☆"}
                                </button>
                              ) : null}
                            </span>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : null}

            {activeTab === "badges" && badgeEval && rankInfo ? (
              <div role="tabpanel" aria-labelledby={tabBadgesId} className="arena-h-panel">
                <section className="arena-h-rank-card" data-testid="arena-h-rank-card">
                  <div className="arena-h-rank-top">
                    <div>
                      <div className="arena-h-rank-label">武道段位</div>
                      <div className="arena-h-rank-title">{rankInfo.icon} {rankInfo.title}</div>
                    </div>
                    <div className="arena-h-rank-meta">
                      <span>勳章 {badgeEval.statuses.filter((b) => b.unlocked).length}/{badgeEval.statuses.length}</span>
                      <span>{rankInfo.nextPoints != null ? `戰功 ${rankInfo.points}/${rankInfo.nextPoints}` : `戰功 ${rankInfo.points} (MAX)`}</span>
                    </div>
                  </div>
                  <div className="arena-h-goal-track" aria-hidden="true">
                    <div className="arena-h-goal-fill" style={{ transform: `scaleX(${Math.min(1, rankInfo.pct / 100)})` }} />
                  </div>
                  <div className="arena-h-rank-equipped">
                    <span>目前稱號：{equippedTitle ? `${equippedTitle.icon} ${equippedTitle.title}` : "尚未配戴（點擊已解鎖勳章配戴）"}</span>
                    {equippedTitle && onEquipTitle ? (
                      <button type="button" className="arena3d-scroll-chip-btn" onClick={() => onEquipTitle(null)}>
                        卸下
                      </button>
                    ) : null}
                  </div>
                </section>
                <div className="arena-h-badge-grid" data-testid="arena-h-badge-grid">
                  {badgeEval.statuses.map((st) => {
                    const isEquipped = arenaStats?.equippedTitleId === st.spec.id;
                    return (
                      <article
                        key={st.spec.id}
                        className={`arena-h-badge-card${st.unlocked ? " is-unlocked" : " is-locked"}${isEquipped ? " is-equipped" : ""}`}
                      >
                        <div className="arena-h-badge-head">
                          <span className="arena-h-badge-icon" aria-hidden="true">{st.spec.icon}</span>
                          <div className="arena-h-badge-info">
                            <strong>{st.spec.title}</strong>
                            <span>{st.spec.desc}</span>
                          </div>
                        </div>
                        <div className="arena-h-badge-foot">
                          <span className="arena-h-badge-prog">
                            {st.unlocked ? `✓ ${st.unlockedDate ?? "已解鎖"}` : `${st.progress}/${st.target}`}
                          </span>
                          {st.unlocked && onEquipTitle ? (
                            <button
                              type="button"
                              data-testid={`arena-h-equip-${st.spec.id}`}
                              aria-pressed={isEquipped}
                              className={`arena3d-scroll-chip-btn${isEquipped ? " is-on" : ""}`}
                              onClick={() => onEquipTitle(isEquipped ? null : st.spec.id)}
                            >
                              {isEquipped ? "配戴中" : "配戴稱號"}
                            </button>
                          ) : null}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {activeTab === "sync" ? (
              <div role="tabpanel" aria-labelledby={tabSyncId} className="arena-h-panel">
                <div className="arena-h-card">
                  <div className="arena-h-sec-head">
                    <h2>☁️ 跨裝置同步碼（BSM1:）</h2>
                  </div>
                  <p className="arena-h-muted">
                    免帳號、純前端壓縮。把同步碼複製到另一台裝置貼上即可智慧合併，反覆同步絕不重複加總（含無雙戰功、稱號勳章、每日副本、慢字診斷與自訂詞庫）。
                  </p>
                  {syncSupported ? (
                    <div className="arena-h-actions">
                      <button
                        type="button"
                        data-testid="arena-sync-copy-btn"
                        className="arena3d-primary-btn arena-h-cta"
                        onClick={() => void doCopySyncCode()}
                      >
                        複製同步碼
                      </button>
                      <button
                        type="button"
                        data-testid="arena-sync-read-btn"
                        className="arena3d-scroll-chip-btn"
                        disabled={syncBusy}
                        onClick={() => void doReadClipboard()}
                      >
                        📋 從剪貼簿讀取
                      </button>
                      {!isMobile ? (
                        <button
                          type="button"
                          className="arena3d-scroll-chip-btn"
                          aria-expanded={pasteOpen}
                          onClick={() => setPasteOpen((o) => !o)}
                        >
                          {pasteOpen ? "收合貼上框" : "手動貼上同步碼"}
                        </button>
                      ) : null}
                    </div>
                  ) : (
                    <p className="arena-h-muted">此瀏覽器不支援壓縮同步碼，請改用下方 JSON 檔案備份。</p>
                  )}

                  {copyFallback ? (
                    <code className="arena-sync-code-box" data-testid="arena-sync-fallback">
                      {copyFallback}
                    </code>
                  ) : null}

                  {!isMobile && pasteOpen ? (
                    <div className="arena-h-paste-wrap">
                      <textarea
                        rows={3}
                        className="sync-textarea"
                        aria-label="手動貼上同步碼"
                        placeholder="貼上 BSM1: 開頭的同步碼…"
                        autoCapitalize="none"
                        autoCorrect="off"
                        autoComplete="off"
                        spellCheck={false}
                        value={pasteText}
                        onChange={(e) => setPasteText(e.target.value)}
                        onKeyDown={(e) => e.stopPropagation()}
                      />
                      <button
                        type="button"
                        className="arena3d-primary-btn arena-h-cta"
                        disabled={syncBusy}
                        onClick={() => void decodeAndOpenPending(pasteText)}
                      >
                        解析同步碼
                      </button>
                    </div>
                  ) : null}

                  <div
                    role="status"
                    aria-live="polite"
                    data-testid="arena-h-status"
                    className={`arena-h-status${statusMsg ? (statusMsg.tone === "err" ? " is-err" : " is-ok") : ""}`}
                  >
                    {statusMsg?.text ?? ""}
                  </div>
                </div>

                {pending ? (
                  <div className="arena-h-card arena-h-import-confirm" data-testid="arena-h-import-panel">
                    <p className="arena-h-muted">
                      讀到同步資料：累計 {pending.stats.ok}/{pending.stats.tried} 題 · 生字本 {pending.wordbook?.length ?? 0} 字 · 最高連擊 {pending.bestCombo ?? 0}
                      {pending.bests?.arena ? ` · 無雙累計 ${pending.bests.arena.totalKills} 體` : ""}
                    </p>
                    <div className="arena-h-actions">
                      <button type="button" className="arena3d-primary-btn arena-h-cta" onClick={() => confirmImport("sync")}>
                        智慧同步（推薦）
                      </button>
                      <button type="button" className="arena3d-scroll-chip-btn" onClick={() => confirmImport("merge")}>
                        合併累加
                      </button>
                      <button type="button" className="arena3d-scroll-chip-btn" onClick={() => confirmImport("replace")}>
                        整份覆蓋
                      </button>
                      <button type="button" className="arena3d-scroll-chip-btn is-muted" onClick={() => setPending(null)}>
                        取消
                      </button>
                    </div>
                  </div>
                ) : null}

                <div className="arena-h-card">
                  <div className="arena-h-sec-head">
                    <h2>💾 JSON 檔案備份</h2>
                  </div>
                  <p className="arena-h-muted">
                    所有紀錄僅存在本機瀏覽器。換機前可匯出備份檔，iPhone 若沒下載可直接點「分享備份」。
                  </p>
                  <div className="arena-h-actions">
                    <button type="button" className="arena3d-scroll-chip-btn" onClick={doExportJson}>
                      匯出備份
                    </button>
                    {canShare ? (
                      <button type="button" className="arena3d-scroll-chip-btn" onClick={() => void doShareJson()}>
                        分享備份
                      </button>
                    ) : null}
                    <button type="button" className="arena3d-scroll-chip-btn" onClick={doPickJsonFile}>
                      匯入備份
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
