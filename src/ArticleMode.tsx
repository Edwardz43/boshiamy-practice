import { useEffect, useMemo, useRef, useState, type CSSProperties, type JSX, type ReactNode } from "react";
import type { GrokTheme } from "./theme";
import { OnScreenKeyboard } from "./OnScreenKeyboard";
import { IconGearButton, MobileShell } from "./MobileChrome";
import { BrandMark } from "./ThemePicker";
import {
  WIKI_URL,
  buildArticleFromText,
  pickArticle,
  prepareCustomArticle,
  type Article,
  type Table,
} from "./articleText";
import { OFFLINE_ARTICLES, drawOfflineArticle } from "./offlineArticles";
import { MAX_COOLDOWN, loadBagFromStorage, saveBagToStorage, type DrawBag } from "./drawLogic";
import type { Variants } from "./lookupLogic";
import { loadTable, loadVariants } from "./tableLoader";
import { getSimplifiedHints } from "./simplifiedLogic";
import { SimpHintBar } from "./SimpHintBar";
import { KeycapBreakdown } from "./KeycapBreakdown";
import { useIsTouch } from "./useIsMobile";

type Status = "loading" | "error" | "ready" | "done";
type Mark = "ok" | "bad" | "skip";
export type ArticleSource = "wiki" | "offline" | "custom";

const CUSTOM_MAX_CHARS = 600;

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

async function fetchArticle(table: Table): Promise<Article> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const ctl = new AbortController();
    const timer = window.setTimeout(() => ctl.abort(), 12000);
    try {
      const r = await fetch(WIKI_URL, { signal: ctl.signal });
      if (!r.ok) throw new Error("wiki " + r.status);
      const d = (await r.json()) as { query?: { pages?: Parameters<typeof pickArticle>[0] } };
      const art = pickArticle(d.query?.pages ?? [], table);
      if (art) return art;
    } finally {
      window.clearTimeout(timer);
    }
  }
  throw new Error("no-suitable");
}

function up(s: string): string {
  return s.toUpperCase();
}
function fmt(codes: string[]): string {
  return codes.map(up).join("／");
}
function hintOf(k: string[]): string {
  const minL = Math.min(...k.map((x) => x.length));
  return Array.from(new Set(k.filter((x) => x.length === minL).map((x) => up(x[0])))).join(" 或 ");
}

export default function ArticleMode(props: {
  theme: GrokTheme;
  isMobile: boolean;
  reps: Record<string, string>;
  sheetOpen: boolean;
  bestCpm?: number;
  wordbook?: string[];
  onToggleWordbook?: (ch: string) => void;
  onAddWordbookMany?: (chars: string[]) => void;
  onLookupChar?: (ch: string) => void;
  onMiss: (ch: string) => void;
  onAttempt?: (info: { ch: string; correct: boolean; ms: number }) => void;
  onComboHit?: (correct: boolean) => void;
  onFinish?: (info: { cpm: number; accuracy: number }) => void;
  onActiveChange?: (info: { code: string; hintOn: boolean; bad: boolean; typed: string }) => void;
  onOpenSettings: () => void;
  mobileModeStrip?: ReactNode;
  mobileTodayBar?: ReactNode;
  mobileRpgCapsule?: ReactNode;
  mobileComboHud?: ReactNode;
  isFever?: boolean;
  mobileSheets?: ReactNode;
}): JSX.Element {
  const { theme, isMobile } = props;
  const isTouch = useIsTouch();
  const wordbookSet = useMemo(() => new Set(props.wordbook ?? []), [props.wordbook]);
  const [source, setSource] = useState<ArticleSource>("offline");
  const [offlineId, setOfflineId] = useState<string>(OFFLINE_ARTICLES[0].id);
  const [customRaw, setCustomRaw] = useState<string>("");
  const [customEditing, setCustomEditing] = useState<boolean>(false);
  const [customErr, setCustomErr] = useState<string>("");
  const [status, setStatus] = useState<Status>("loading");
  const [errMsg, setErrMsg] = useState<string>("");
  const [art, setArt] = useState<Article | null>(null);
  const [idx, setIdx] = useState<number>(-1);
  const [marks, setMarks] = useState<Record<number, Mark>>({});
  const [typed, setTyped] = useState<string>("");
  const [hintOn, setHintOn] = useState<boolean>(false);
  const [bad, setBad] = useState<boolean>(false);
  const [flash, setFlash] = useState<number>(-1);
  const [t0, setT0] = useState<number | null>(null);
  const [t1, setT1] = useState<number | null>(null);
  const [vars, setVars] = useState<Variants | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const curRef = useRef<HTMLSpanElement | null>(null);
  const badFeedbackRef = useRef<HTMLDivElement | null>(null);
  const tableRef = useRef<Table | null>(null);
  const reqId = useRef(0);
  const lastMarkAt = useRef<number | null>(null);
  const finishedRef = useRef(false);
  const [isNewBest, setIsNewBest] = useState(false);
  const offlineBagRef = useRef<DrawBag>(loadBagFromStorage(safeGetItem, "offlineArticles"));
  const offlinePickedRef = useRef<boolean>(false);
  const initialOfflineIdRef = useRef<string | null>(null);

  const customPreview = useMemo(() => prepareCustomArticle(customRaw, CUSTOM_MAX_CHARS), [customRaw]);
  const offlineArt = useMemo(
    () => OFFLINE_ARTICLES.find((a) => a.id === offlineId) ?? OFFLINE_ARTICLES[0],
    [offlineId],
  );

  function firstCodable(a: Article, from: number): number {
    for (let i = from; i < a.segs.length; i++) if (a.segs[i].k) return i;
    return -1;
  }

  function begin(a: Article): void {
    setArt(a);
    setMarks({});
    setTyped("");
    setHintOn(false);
    setBad(false);
    setT0(null);
    setT1(null);
    setIsNewBest(false);
    finishedRef.current = false;
    lastMarkAt.current = null;
    const i = firstCodable(a, 0);
    setIdx(i);
    setStatus(i < 0 ? "done" : "ready");
  }

  async function ensureTable(): Promise<Table> {
    void loadVariants().then((v) => {
      if (v) setVars(v);
    });
    if (tableRef.current) return tableRef.current;
    const table = await loadTable();
    tableRef.current = table;
    return table;
  }

  async function loadWiki(): Promise<void> {
    const id = ++reqId.current;
    setStatus("loading");
    setErrMsg("");
    let table: Table;
    try {
      table = await ensureTable();
    } catch {
      if (id !== reqId.current) return;
      setErrMsg("碼表載入失敗。請確認網路後重試；載入過一次之後離線也能查碼。");
      setStatus("error");
      return;
    }
    try {
      const a = await fetchArticle(table);
      if (id !== reqId.current) return;
      begin(a);
    } catch (e) {
      if (id !== reqId.current) return;
      const offline = typeof navigator !== "undefined" && navigator.onLine === false;
      setErrMsg(
        offline
          ? "目前沒有網路，抓不到維基百科文章。連上網路後再按重試。"
          : String((e as Error)?.message) === "no-suitable"
            ? "連抓了幾批都太短或外文太多，再試一次看看。"
            : "連不上維基百科（可能網路不穩或被擋）。請稍後按重試。",
      );
      setStatus("error");
    }
  }

  async function loadOffline(targetId: string): Promise<void> {
    const id = ++reqId.current;
    setOfflineId(targetId);
    setErrMsg("");
    let table: Table;
    try {
      table = await ensureTable();
    } catch {
      if (id !== reqId.current) return;
      setErrMsg("碼表載入失敗。請確認網路後重試；載入過一次之後離線也能查碼。");
      setStatus("error");
      return;
    }
    if (id !== reqId.current) return;
    const found = OFFLINE_ARTICLES.find((a) => a.id === targetId) ?? OFFLINE_ARTICLES[0];
    begin(buildArticleFromText(found.title, found.text, table));
  }

  function handleOfflineNext(): void {
    offlinePickedRef.current = true;
    let next = drawOfflineArticle(offlineBagRef.current);
    if (next.id === offlineId && OFFLINE_ARTICLES.length > 1) {
      next = drawOfflineArticle(offlineBagRef.current);
    }
    saveBagToStorage(safeSetItem, safeGetItem, "offlineArticles", offlineBagRef.current);
    void loadOffline(next.id);
  }

  function handleOfflineSelect(targetId: string): void {
    offlinePickedRef.current = true;
    const bag = offlineBagRef.current;
    bag.ids = bag.ids.filter((id) => id !== targetId);
    bag.recent = [...bag.recent, targetId].slice(-MAX_COOLDOWN);
    saveBagToStorage(safeSetItem, safeGetItem, "offlineArticles", bag);
    void loadOffline(targetId);
  }

  async function handleCustomStart(): Promise<void> {
    const id = ++reqId.current;
    setCustomErr("");
    let table: Table;
    try {
      table = await ensureTable();
    } catch {
      if (id !== reqId.current) return;
      setCustomErr("碼表尚未載入完成，請稍後再試。");
      return;
    }
    if (id !== reqId.current) return;
    const prep = prepareCustomArticle(customRaw, CUSTOM_MAX_CHARS, table);
    if (!prep.text) {
      setCustomErr("請貼上包含可練習中文字的內容（網址與純符號會自動略過）。");
      return;
    }
    setCustomEditing(false);
    begin(buildArticleFromText("自訂文章", prep.text, table));
  }

  function switchSource(next: ArticleSource): void {
    reqId.current++;
    setSource(next);
    setErrMsg("");
    setCustomErr("");
    if (next === "wiki") {
      setCustomEditing(false);
      void loadWiki();
    } else if (next === "offline") {
      setCustomEditing(false);
      if (!offlinePickedRef.current) {
        offlinePickedRef.current = true;
        const first = drawOfflineArticle(offlineBagRef.current);
        saveBagToStorage(safeSetItem, safeGetItem, "offlineArticles", offlineBagRef.current);
        void loadOffline(first.id);
      } else {
        void loadOffline(offlineId);
      }
    } else {
      setCustomEditing(true);
      void ensureTable().catch(() => {});
    }
  }

  useEffect(() => {
    if (!initialOfflineIdRef.current) {
      offlinePickedRef.current = true;
      const first = drawOfflineArticle(offlineBagRef.current);
      saveBagToStorage(safeSetItem, safeGetItem, "offlineArticles", offlineBagRef.current);
      initialOfflineIdRef.current = first.id;
    }
    void loadOffline(initialOfflineIdRef.current);
    return () => {
      reqId.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isCustomEditorOpen = source === "custom" && customEditing;
  const cur = !isCustomEditorOpen && art && idx >= 0 ? art.segs[idx] : null;
  const curSimpHints = useMemo(() => (cur ? getSimplifiedHints(cur.c, tableRef.current, vars) : []), [cur, vars]);

  useEffect(() => {
    props.onActiveChange?.({
      code: cur && cur.k ? cur.k[0] : "",
      hintOn,
      bad,
      typed,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur, hintOn, bad, typed]);

  const stats = useMemo(() => {
    const vals = Object.values(marks);
    const okN = vals.filter((m) => m === "ok").length;
    const badN = vals.filter((m) => m === "bad").length;
    const skipN = vals.filter((m) => m === "skip").length;
    return { okN, badN, skipN, done: vals.length };
  }, [marks]);

  const missed = useMemo(() => {
    if (!art) return [] as { c: string; k: string[]; a?: string[] }[];
    const seen = new Set<string>();
    const out: { c: string; k: string[]; a?: string[] }[] = [];
    Object.keys(marks)
      .map(Number)
      .sort((x, y) => x - y)
      .forEach((i) => {
        const s = art.segs[i];
        if ((marks[i] === "bad" || marks[i] === "skip") && s.k && !seen.has(s.c)) {
          seen.add(s.c);
          out.push({ c: s.c, k: s.k, a: s.a });
        }
      });
    return out;
  }, [art, marks]);

  useEffect(() => {
    const el = curRef.current;
    if (el && typeof el.scrollIntoView === "function") el.scrollIntoView({ block: "nearest" });
  }, [idx, status]);

  useEffect(() => {
    if (isMobile || status !== "ready" || isCustomEditorOpen) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(t);
  }, [isMobile, status, idx, bad, isCustomEditorOpen]);

  function startClock(): void {
    if (t0 == null) {
      const n = Date.now();
      setT0(n);
      if (lastMarkAt.current == null) lastMarkAt.current = n;
    }
  }

  function advance(mark: Mark): void {
    if (!art) return;
    const now = Date.now();
    startClock();
    const started = lastMarkAt.current ?? now;
    const ms = Math.min(5 * 60 * 1000, Math.max(0, now - started));
    lastMarkAt.current = now;
    const ch = art.segs[idx]?.c ?? "";
    const alreadyBad = marks[idx] === "bad";
    const correct = mark === "ok" && !alreadyBad;
    props.onAttempt?.({ ch, correct, ms });
    setMarks((m) => ({ ...m, [idx]: m[idx] === "bad" ? "bad" : mark }));
    setTyped("");
    setHintOn(false);
    setBad(false);
    const n = firstCodable(art, idx + 1);
    if (n < 0) {
      setT1(Date.now());
      setIdx(-1);
      setStatus("done");
    } else setIdx(n);
  }

  function submit(): void {
    if (!cur || !cur.k || status !== "ready") return;
    if (bad) {
      advance("bad");
      return;
    }
    const code = typed.trim().toLowerCase();
    if (!code) return;
    startClock();
    const good = cur.k.includes(code) || (cur.a ?? []).includes(code);
    if (good) {
      if (marks[idx] !== "bad") props.onComboHit?.(true);
      setFlash(idx);
      window.setTimeout(() => setFlash((f) => (f === idx ? -1 : f)), 500);
      advance("ok");
    } else {
      setBad(true);
      setMarks((m) => ({ ...m, [idx]: "bad" }));
      props.onMiss(cur.c);
      props.onComboHit?.(false);
    }
  }

  function skip(): void {
    if (!cur || status !== "ready") return;
    startClock();
    if (!bad) {
      props.onMiss(cur.c);
      props.onComboHit?.(false);
    }
    advance(bad ? "bad" : "skip");
  }

  function retype(): void {
    if (art) begin(art);
  }

  function reloadCurrentSource(): void {
    if (source === "wiki") void loadWiki();
    else if (source === "offline") handleOfflineNext();
    else setCustomEditing(true);
  }

  function typeLetter(l: string): void {
    if (bad || status !== "ready") return;
    startClock();
    setTyped((t) => (t + l.toLowerCase()).slice(0, 6));
  }

  useEffect(() => {
    const h = (ev: globalThis.KeyboardEvent): void => {
      if (ev.isComposing || props.sheetOpen) return;
      if (
        ev.target instanceof HTMLTextAreaElement ||
        ev.target instanceof HTMLSelectElement ||
        isCustomEditorOpen
      ) {
        return;
      }
      if (ev.altKey) {
        if (ev.code === "KeyN") {
          ev.preventDefault();
          reloadCurrentSource();
        }
        return;
      }
      if (ev.metaKey || ev.ctrlKey) return;
      const k = ev.key;
      const go = k === "Enter" || k === " ";
      if (status === "loading") return;
      if (status === "error") {
        if (go) {
          ev.preventDefault();
          reloadCurrentSource();
        }
        return;
      }
      if (status === "done") {
        if (go) {
          ev.preventDefault();
          if (source === "custom") retype();
          else reloadCurrentSource();
        } else if (k === "r" || k === "R") {
          ev.preventDefault();
          retype();
        }
        return;
      }
      if (go) {
        ev.preventDefault();
        submit();
        return;
      }
      if (k === "/") {
        ev.preventDefault();
        if (!bad) setHintOn(true);
        return;
      }
      if (k === "Escape") {
        ev.preventDefault();
        skip();
        return;
      }
      if (isMobile) {
        if (/^[a-zA-Z]$/.test(k)) {
          ev.preventDefault();
          typeLetter(k);
        } else if (k === "Backspace") {
          ev.preventDefault();
          if (!bad) setTyped((t) => t.slice(0, -1));
        }
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  const secs = t0 != null ? Math.max(1, Math.round(((t1 ?? Date.now()) - t0) / 1000)) : 0;
  const cpm = secs > 0 ? Math.round((stats.okN / secs) * 60) : 0;
  const total = stats.done;
  const acc = total > 0 ? Math.round((stats.okN / total) * 100) + "%" : "—";
  const mmss = Math.floor(secs / 60) + " 分 " + (secs % 60) + " 秒";

  const sourceBar = (
    <div className="article-source-bar" role="tablist" aria-label="文章來源">
      {(
        [
          ["offline", "離線精選"],
          ["wiki", "維基隨機"],
          ["custom", "自訂貼上"],
        ] as [ArticleSource, string][]
      ).map(([v, label]) => (
        <button
          key={v}
          type="button"
          role="tab"
          aria-selected={source === v}
          data-testid={"article-src-" + v}
          className={"article-source-btn" + (source === v ? " is-on" : "")}
          onClick={() => switchSource(v)}
        >
          {label}
        </button>
      ))}
    </div>
  );

  const offlineBar =
    source === "offline" && !isCustomEditorOpen && (status === "ready" || status === "done") ? (
      <div className="article-offline-bar">
        <select
          data-testid="article-offline-select"
          aria-label="選擇離線短文"
          className="article-offline-select"
          value={offlineId}
          onChange={(e) => handleOfflineSelect(e.target.value)}
        >
          {OFFLINE_ARTICLES.map((a) => (
            <option key={a.id} value={a.id}>
              [{a.category}] {a.title}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="ui-btn article-offline-next-btn"
          data-testid="article-offline-next"
          onClick={handleOfflineNext}
        >
          換一篇
        </button>
      </div>
    ) : null;

  const customPanel = isCustomEditorOpen ? (
    <div className="article-custom-panel" data-testid="article-custom-panel">
      <textarea
        data-testid="article-custom-textarea"
        className="article-custom-textarea"
        aria-label="自訂文章內容"
        rows={isMobile ? 5 : 6}
        value={customRaw}
        onChange={(e) => {
          setCustomRaw(e.target.value);
          if (customErr) setCustomErr("");
        }}
        placeholder="貼上新聞、信件或筆記（將自動清除網址與多餘空白，上限 600 字）"
      />
      <div className="article-custom-meta">
        <span>
          清理後 {Math.min(customPreview.originalLength, CUSTOM_MAX_CHARS)} / {CUSTOM_MAX_CHARS} 字
          {customPreview.codable > 0 ? `（含 ${customPreview.codable} 個中文字）` : ""}
        </span>
        {customPreview.truncated ? (
          <span style={{ color: theme.text.accent, fontWeight: theme.weight.semibold }}>
            超過 {CUSTOM_MAX_CHARS} 字，開始練習時將截斷至前 {CUSTOM_MAX_CHARS} 字
          </span>
        ) : null}
      </div>
      {customErr ? (
        <p className="mobile-msg" style={{ color: theme.text.danger, margin: 0 }}>
          {customErr}
        </p>
      ) : null}
      <div className="article-custom-actions">
        <button
          type="button"
          className="ui-btn ui-btn-primary"
          data-testid="article-custom-start"
          onClick={() => void handleCustomStart()}
        >
          開始練習
        </button>
        <button
          type="button"
          className="ui-btn"
          data-testid="article-custom-clear"
          onClick={() => {
            setCustomRaw("");
            setCustomErr("");
          }}
        >
          清除
        </button>
      </div>
    </div>
  ) : null;

  const passage =
    !isCustomEditorOpen && art != null ? (
      <div
        className="article-passage"
        data-testid="article-passage"
        style={{
          borderColor: theme.border.default,
          background: isMobile ? theme.bg.elevated : theme.bg.base,
          color: theme.text.primary,
        }}
      >
        {art.segs.map((s, i) => {
          const m = marks[i];
          const isCur = i === idx && status === "ready";
          let style: CSSProperties | undefined;
          if (!s.k) style = { color: theme.text.tertiary };
          else if (isCur)
            style = {
              background: bad ? theme.fill.dangerSoft : theme.fill.primarySoft,
              outline: "2px solid " + (bad ? theme.text.danger : theme.brand.primary),
            };
          else if (m === "ok")
            style = {
              color: theme.text.success,
              background: theme.fill.successSoft,
              borderRadius: 3,
            };
          else if (m === "bad" || m === "skip")
            style = {
              color: theme.text.danger,
              background: theme.fill.dangerSoft,
              borderRadius: 3,
              textDecoration: "underline wavy",
            };
          const cls = [isCur ? "article-cur-char" : "", flash === i ? "article-flash" : ""].filter(Boolean).join(" ") || undefined;
          return (
            <span
              key={i}
              ref={isCur ? curRef : undefined}
              className={cls}
              style={style}
            >
              {s.c}
            </span>
          );
        })}
      </div>
    ) : null;

  const titleRow =
    !isCustomEditorOpen && art ? (
      source === "wiki" ? (
        <p className="article-title" style={{ color: theme.text.secondary }}>
          維基百科：
          <a href={art.url} target="_blank" rel="noopener noreferrer" style={{ color: theme.text.accent }}>
            {art.title}
          </a>
        </p>
      ) : source === "offline" ? (
        <p className="article-title" style={{ color: theme.text.secondary }}>
          離線精選 · {offlineArt.category}：<strong style={{ color: theme.text.primary }}>{art.title}</strong>
        </p>
      ) : (
        <p className="article-title" style={{ color: theme.text.secondary }}>
          自訂貼上（共 {art.codable} 字）
        </p>
      )
    ) : null;

  useEffect(() => {
    if (!isMobile || !bad) return;
    badFeedbackRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [isMobile, bad, idx]);

  const curMsg =
    cur && cur.k ? (
      bad ? (
        <div ref={badFeedbackRef} style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
          <p className="mobile-msg" style={{ color: theme.text.danger, fontWeight: theme.weight.semibold, margin: 0 }}>
            不對。「{cur.c}」的字碼是 {fmt(cur.k)}
            {cur.a && cur.a.length ? "（要選字：" + fmt(cur.a) + "）" : ""}
            <br />
            <span style={{ color: theme.text.secondary, fontWeight: theme.weight.regular, fontSize: 12 }}>
              字根：
              {cur.k[0]
                .split("")
                .map((ch) => up(ch) + "　" + (props.reps[ch] ?? ""))
                .join("；")}
              。按{isMobile && isTouch ? "「下一字」" : "空白鍵或 Enter"}繼續。
            </span>
          </p>
          <KeycapBreakdown
            code={cur.k[0]}
            typedCode={typed}
            verdict="bad"
            reps={props.reps}
            compact={isMobile}
          />
          <SimpHintBar
            hints={curSimpHints}
            reps={props.reps}
            shownCodes={cur.k[0] ? [cur.k[0]] : []}
            compact={isMobile}
          />
          {(props.onToggleWordbook || props.onLookupChar) ? (
            <div className="drill-feedback-actions">
              {props.onToggleWordbook ? (() => {
                const starred = wordbookSet.has(cur.c);
                return (
                  <button
                    type="button"
                    className={"lookup-star-btn" + (starred ? " is-starred" : "")}
                    data-testid="article-star-btn"
                    data-char={cur.c}
                    aria-pressed={starred}
                    onClick={() => props.onToggleWordbook?.(cur.c)}
                  >
                    {starred ? "★ 已收藏" : "☆ 生字本"}
                  </button>
                );
              })() : null}
              {props.onLookupChar ? (
                <button
                  type="button"
                  className="lookup-copy-btn"
                  data-testid="article-lookup-btn"
                  data-char={cur.c}
                  onClick={() => props.onLookupChar?.(cur.c)}
                >
                  查碼
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : hintOn ? (
        <p className="mobile-msg" style={{ color: theme.text.accent, fontWeight: theme.weight.semibold, margin: 0 }}>
          第一碼是 {hintOf(cur.k)}
        </p>
      ) : isMobile ? (
        <p className="mobile-caption" style={{ margin: 0 }}>
          打目前框起來的字，答對自動跳下一字；灰色的標點、外文和數字會自動略過。
        </p>
      ) : null
    ) : null;

  const progress =
    isCustomEditorOpen
      ? "自訂貼上"
      : art && status === "ready"
        ? "第 " + (stats.done + 1) + " / " + art.codable + " 字 · 答對 " + stats.okN
        : art && status === "done"
          ? "完成 · 正確率 " + acc
          : "文章練習";

  const progressPct = art && art.codable > 0 ? Math.min(100, Math.round((stats.done / art.codable) * 100)) : 0;

  const progressBar =
    !isCustomEditorOpen && art && (status === "ready" || status === "done") ? (
      <div className="article-progress-track" aria-hidden="true">
        <div
          className="article-progress-fill"
          style={{ width: (status === "done" ? 100 : progressPct) + "%" }}
        />
      </div>
    ) : null;

  const accNum = total > 0 ? Math.round((stats.okN / total) * 100) : 0;
  useEffect(() => {
    if (status === "done" && !finishedRef.current) {
      finishedRef.current = true;
      if (cpm > 0 && (props.bestCpm == null || cpm > props.bestCpm)) {
        setIsNewBest(true);
      }
      props.onFinish?.({ cpm, accuracy: accNum });
    }
  }, [status, cpm, accNum, props.bestCpm, props.onFinish]);

  const resultTier =
    accNum === 100 && total > 0
      ? "完美通關"
      : accNum >= 92
        ? "手感極佳"
        : accNum >= 80
          ? "穩健完成"
          : "繼續累積";

  const result =
    !isCustomEditorOpen && status === "done" && art ? (
      <div className="article-result" data-testid="article-result">
        <div className="article-result-head">
          <span className={"article-badge" + (accNum >= 92 ? " is-great" : "")}>{resultTier}</span>
          {isNewBest ? (
            <span className="timed-new-best-badge" data-testid="article-new-best">
              🏆 新最快紀錄！
            </span>
          ) : null}
          <h2 style={{ ...theme.font.heading2, margin: 0, fontWeight: theme.weight.semibold }}>打完了！</h2>
        </div>
        <p style={{ ...theme.font.body1, color: theme.text.secondary, margin: 0 }}>
          正確率 {acc}（{stats.okN} / {total} 字），用時 {mmss}，每分鐘 {cpm} 字。
        </p>
        <div className="article-result-grid">
          <div className="article-result-stat">
            <span className="article-result-label">速度</span>
            <span className="article-result-val">{cpm} 字/分</span>
          </div>
          <div className="article-result-stat">
            <span className="article-result-label">正確率</span>
            <span className="article-result-val">{acc}</span>
          </div>
          <div className="article-result-stat">
            <span className="article-result-label">用時</span>
            <span className="article-result-val">{mmss}</span>
          </div>
        </div>
        {missed.length ? (
          <div style={{ width: "100%" }}>
            <div className="article-missed-head">
              <p style={{ ...theme.font.caption, color: theme.text.tertiary, margin: 0 }}>
                這篇打錯或跳過的字（共 {missed.length} 字{props.onLookupChar ? "，點字可查碼" : ""}）
              </p>
              {props.onAddWordbookMany ? (() => {
                const unsaved = missed.map((x) => x.c).filter((c) => !wordbookSet.has(c));
                return (
                  <button
                    type="button"
                    className="lookup-copy-btn"
                    data-testid="article-star-all"
                    disabled={unsaved.length === 0}
                    onClick={() => props.onAddWordbookMany?.(unsaved)}
                  >
                    {unsaved.length === 0 ? "★ 皆已收藏" : `☆ 錯字全部加入生字本 (+${unsaved.length})`}
                  </button>
                );
              })() : null}
            </div>
            <ul className="article-missed">
              {missed.map((x) => {
                const inner = (
                  <>
                    <span className="article-missed-char">{x.c}</span>
                    <span className="article-missed-code" style={{ color: theme.text.accent }}>
                      {fmt(x.k.slice(0, 2))}
                    </span>
                  </>
                );
                return (
                  <li key={x.c} className="article-missed-item" style={{ borderColor: theme.border.default }}>
                    {props.onLookupChar ? (
                      <button
                        type="button"
                        className="article-missed-btn"
                        data-testid="article-missed-lookup"
                        data-char={x.c}
                        title={"查「" + x.c + "」字碼"}
                        onClick={() => props.onLookupChar?.(x.c)}
                      >
                        {inner}
                      </button>
                    ) : (
                      inner
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
          <p style={{ ...theme.font.body1, color: theme.text.success, margin: 0 }}>全部答對，沒有錯字。</p>
        )}
      </div>
    ) : null;

  const loadingEl =
    !isCustomEditorOpen && status === "loading" ? (
      <p className="mobile-msg" style={{ color: theme.text.secondary }} data-testid="article-loading">
        {source === "wiki" ? "正在從維基百科抓一篇文章…" : "正在載入字碼表…"}
      </p>
    ) : null;

  const errorEl =
    !isCustomEditorOpen && status === "error" ? (
      <div className="article-result" data-testid="article-error">
        <p style={{ ...theme.font.body1, color: theme.text.accent, margin: 0 }}>{errMsg}</p>
        {source === "wiki" ? (
          <button
            type="button"
            className="ui-btn ui-btn-primary"
            data-testid="article-fallback-offline"
            onClick={() => switchSource("offline")}
          >
            改練離線精選
          </button>
        ) : null}
      </div>
    ) : null;

  if (isMobile) {
    const header = (
      <header className="mobile-header">
        <div className="mobile-header-text">
          <div className="mobile-brand-row">
            <BrandMark size={26} />
            <h1 style={{ fontWeight: theme.weight.semibold }}>無蝦米練功房</h1>
          </div>
          <div className="mobile-header-stats">
            {progress}
          </div>
        </div>
        {props.mobileRpgCapsule}
        <IconGearButton theme={theme} onClick={props.onOpenSettings} />
      </header>
    );
    const stage = (
      <div className={"mobile-q article-q" + (bad ? " is-bad" : "")}>
        {sourceBar}
        {customPanel}
        {offlineBar}
        {loadingEl}
        {errorEl}
        {!isCustomEditorOpen && (status === "ready" || status === "done") ? (
          <div className="article-title-row">
            {titleRow}
            {source === "custom" && status === "ready" ? (
              <button
                type="button"
                className="lookup-copy-btn"
                data-testid="article-custom-edit"
                onClick={() => setCustomEditing(true)}
              >
                重新貼上文字
              </button>
            ) : null}
          </div>
        ) : null}
        {!isCustomEditorOpen && status === "ready" ? progressBar : null}
        {!isCustomEditorOpen && status === "ready" ? passage : null}
        {!isCustomEditorOpen && status === "ready" && cur ? (
          <div className="article-cur-row">
            <div className="article-cur-glyph" style={{ borderColor: bad ? theme.text.danger : theme.brand.primary }}>
              {cur.c}
            </div>
            <div
              className={"mobile-typed" + (typed ? "" : " is-empty")}
              style={{ borderColor: bad ? theme.text.danger : theme.border.strong }}
              data-testid="typed-display"
            >
              {typed ? up(typed) : isTouch ? "點鍵盤輸入" : "直接打字輸入"}
            </div>
          </div>
        ) : null}
        {!isCustomEditorOpen && status === "ready" ? curMsg : null}
        {result}
      </div>
    );
    let footer: JSX.Element;
    if (isCustomEditorOpen) {
      footer = (
        <div className="os-actions">
          <p className="mobile-caption" style={{ margin: 0, textAlign: "center", width: "100%" }}>
            貼上文字後點「開始練習」，即可開始跟打。
          </p>
        </div>
      );
    } else if (status === "ready") {
      footer = (
        <OnScreenKeyboard
          theme={theme}
          reps={props.reps}
          showRoots={hintOn || bad}
          collapsible={!isTouch}
          disabled={bad}
          submitLabel={bad ? "下一字" : "送出"}
          submitDisabled={!bad && typed.trim() === ""}
          hintDisabled={bad}
          onLetter={typeLetter}
          onDelete={() => !bad && setTyped((t) => t.slice(0, -1))}
          onHint={() => setHintOn(true)}
          onSkip={skip}
          onSubmit={submit}
        />
      );
    } else {
      footer = (
        <div className="os-actions">
          {status === "done" ? (
            <button type="button" className="os-action" onClick={retype} style={{ minHeight: 52 }}>
              重打這篇
            </button>
          ) : null}
          {source === "custom" ? (
            <button
              type="button"
              className="os-action is-primary"
              data-testid="article-custom-edit"
              onClick={() => setCustomEditing(true)}
              style={{ minHeight: 52 }}
            >
              重新貼上文字
            </button>
          ) : (
            <button
              type="button"
              className="os-action is-primary"
              disabled={status === "loading"}
              onClick={reloadCurrentSource}
              style={{ minHeight: 52 }}
            >
              {status === "error" ? "重試" : status === "loading" ? "載入中…" : "再一篇"}
            </button>
          )}
        </div>
      );
    }
    return (
      <MobileShell
        theme={theme}
        answer={cur && cur.k ? cur.k[0] : ""}
        header={header}
        modeStrip={props.mobileModeStrip}
        todayBar={props.mobileTodayBar}
        comboHud={props.mobileComboHud}
        isFever={props.isFever}
        stage={stage}
        footer={footer}
        sheets={props.mobileSheets}
      />
    );
  }

  const btn = (
    label: string,
    kbd: string | null,
    onClick: () => void,
    primary?: boolean,
    disabled?: boolean,
    testId?: string,
  ): JSX.Element => (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
      className={"ui-btn" + (primary ? " ui-btn-primary" : "")}
    >
      <span>{label}</span>
      {kbd ? <kbd className={"kbd" + (primary ? " kbd-on-primary" : "")}>{kbd}</kbd> : null}
    </button>
  );

  const desktopToolbar = (
    <div className="article-desktop-toolbar">
      {sourceBar}
      {!isCustomEditorOpen && (status === "ready" || status === "done") ? (
        source === "offline" ? (
          <>
            <select
              data-testid="article-offline-select"
              aria-label="選擇離線短文"
              className="article-offline-select"
              value={offlineId}
              onChange={(e) => handleOfflineSelect(e.target.value)}
            >
              {OFFLINE_ARTICLES.map((a) => (
                <option key={a.id} value={a.id}>
                  [{a.category}] {a.title}
                </option>
              ))}
            </select>
            {art ? (
              <p className="article-title visually-hidden">
                離線精選 · {offlineArt.category}：{art.title}
              </p>
            ) : null}
          </>
        ) : (
          titleRow
        )
      ) : null}
      <div className="stage-meta article-toolbar-progress">{progress}</div>
    </div>
  );

  const isDesktopReady = !isCustomEditorOpen && status === "ready" && cur != null;

  return (
    <section
      data-testid="article-desktop"
      className="stage-card article-desktop-card"
    >
      {desktopToolbar}
      {isDesktopReady ? (
        <>
          {progressBar}
          <div className="article-desktop-split">
            <div className="article-col-reading">
              {passage}
              <p className="article-desktop-footer" style={{ ...theme.font.caption, color: theme.text.tertiary }}>
                空白鍵 / Enter 送出 · / 提示 · Esc 跳過 · ⌥N 換一篇
              </p>
            </div>
            <div className="article-col-answer">
              <div className="article-answer-row">
                <div
                  className={"glyph-stage" + (bad ? " is-bad" : "")}
                  style={{ minWidth: 88, height: 88, fontSize: 48 }}
                >
                  {cur.c}
                </div>
                <input
                  ref={inputRef}
                  value={typed}
                  onChange={(e) => {
                    if (bad) return;
                    startClock();
                    setTyped(e.target.value.replace(/[^a-zA-Z]/g, "").toLowerCase().slice(0, 6));
                  }}
                  aria-label="文章練習字碼"
                  autoCapitalize="none"
                  autoCorrect="off"
                  autoComplete="off"
                  spellCheck={false}
                  lang="en"
                  maxLength={6}
                  readOnly={bad}
                  className={"code-input" + (bad ? " is-bad" : "")}
                  style={{ width: 200, maxWidth: 200 }}
                />
              </div>
              <div className="article-actions-row">
                {btn(bad ? "下一字" : "送出", "Enter", submit, true, !bad && typed.trim() === "")}
                {btn("提示", "/", () => setHintOn(true), false, bad)}
                {btn("跳過此字", "Esc", skip)}
                {source === "custom" ? (
                  <button
                    type="button"
                    className="ui-btn"
                    data-testid="article-custom-edit"
                    onClick={() => setCustomEditing(true)}
                  >
                    <span>重新貼上文字</span>
                  </button>
                ) : (
                  btn("換一篇", "⌥N", reloadCurrentSource, false, false, source === "offline" ? "article-offline-next" : undefined)
                )}
              </div>
              {curMsg ? (
                <div className={"article-feedback-slot" + (bad ? " is-bad" : " is-hint")}>{curMsg}</div>
              ) : (
                <p className="article-idle-tip" style={{ ...theme.font.caption, color: theme.text.tertiary }}>
                  輸入目前高亮字的字碼，空白鍵或 Enter 送出。
                </p>
              )}
            </div>
          </div>
        </>
      ) : (
        <div className="article-desktop-center">
          {customPanel}
          {loadingEl}
          {errorEl}
          {result}
          {!isCustomEditorOpen && status === "done" ? (
            <div className="article-actions-row">
              {source === "custom" ? (
                <>
                  <button
                    type="button"
                    className="ui-btn ui-btn-primary"
                    data-testid="article-custom-edit"
                    onClick={() => setCustomEditing(true)}
                  >
                    <span>重新貼上文字</span>
                  </button>
                  {btn("重打這篇", "R", retype)}
                </>
              ) : (
                <>
                  {btn("再一篇", "Enter", reloadCurrentSource, true, false, source === "offline" ? "article-offline-next" : undefined)}
                  {btn("重打這篇", "R", retype)}
                </>
              )}
            </div>
          ) : null}
          {!isCustomEditorOpen && status === "error" ? btn("重試", "Enter", reloadCurrentSource, true) : null}
          <p className="article-desktop-footer" style={{ ...theme.font.caption, color: theme.text.tertiary }}>
            {isCustomEditorOpen
              ? "貼上自己的文字（上限 600 字），僅在本機瀏覽器處理，不上傳任何資料。"
              : "空白鍵 / Enter 送出 · / 提示 · Esc 跳過 · ⌥N 換一篇"}
          </p>
        </div>
      )}
    </section>
  );
}
