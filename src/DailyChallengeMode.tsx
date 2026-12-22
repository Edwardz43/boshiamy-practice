import { useEffect, useMemo, useRef, useState, type JSX } from "react";
import type { GrokTheme } from "./theme";
import {
  calcActiveDailyStreak,
  calcDailyStreak,
  localDate,
  type DailyChallengeStore,
  type DailyRunRecord,
  type DailyTile,
} from "./historyLogic";
import {
  DAILY_BOSS_COUNT,
  DAILY_COMMON_COUNT,
  DAILY_SHORT_COUNT,
  DAILY_TOTAL,
  DAILY_WEAK_COUNT,
  classifyDailyTile,
  dailyKindLabel,
  formatDailyShareText,
  formatElapsedMmSs,
  generateDailyQuestions,
  gradeDailyAnswer,
  tileToEmoji,
  type DailyCharSource,
  type DailyGradeResult,
  type DailyQuestion,
} from "./dailyChallengeLogic";
import { shortCodesOf, shortHintText } from "./shortLogic";
import type { Table } from "./articleText";
import type { Variants } from "./lookupLogic";
import { loadTable, loadVariants } from "./tableLoader";
import { getSimplifiedHints } from "./simplifiedLogic";
import { playKeySound } from "./sound";
import { KeycapBreakdown } from "./KeycapBreakdown";
import { SimpHintBar } from "./SimpHintBar";
import { OnScreenKeyboard } from "./OnScreenKeyboard";
import { useIsTouch } from "./useIsMobile";

type Phase = "idle" | "playing" | "result";

function up(s: string): string {
  return s.toUpperCase();
}

function fmtCodes(codes: string[]): string {
  return codes.map(up).join("／");
}

function primaryCodeOf(q: DailyQuestion): string {
  if (q.kind === "short") {
    const shorts = shortCodesOf({ c: q.c, r: q.r ?? 0, f: 0, k: q.k, a: q.a });
    if (shorts.length > 0) return shorts[0];
  }
  return q.k[0] ?? "";
}

function hintForQuestion(q: DailyQuestion, reps: Record<string, string>): string {
  if (q.kind === "short") {
    return shortHintText({ c: q.c, r: q.r ?? 0, f: 0, k: q.k, a: q.a }, reps);
  }
  const code = q.k[0] ?? "";
  const first = code[0]?.toLowerCase() ?? "";
  const rep = first ? reps[first] : undefined;
  if (!first) return "請輸入字碼";
  return rep
    ? `第一碼是 ${up(first)}（${rep}）`
    : `第一碼是 ${up(first)}`;
}

export default function DailyChallengeMode(props: {
  theme: GrokTheme;
  isMobile: boolean;
  chars: readonly DailyCharSource[];
  reps: Record<string, string>;
  sheetOpen: boolean;
  soundOn?: boolean;
  wordbook?: string[];
  missChars?: Record<string, number>;
  dailyStore?: DailyChallengeStore;
  onToggleWordbook?: (ch: string) => void;
  onAddWordbookMany?: (chars: string[]) => void;
  onLookupChar?: (ch: string) => void;
  onMiss: (ch: string) => void;
  onAttempt?: (info: { ch: string; correct: boolean; ms: number }) => void;
  onDailyFinish?: (run: DailyRunRecord) => {
    recorded: boolean;
    alreadyDone: boolean;
    streak: number;
    bestStreak: number;
    isNewBestStreak: boolean;
  };
  onActiveChange?: (info: { code: string; hintOn: boolean; bad: boolean; typed: string }) => void;
}): JSX.Element {
  const { theme, isMobile, chars, reps, soundOn } = props;
  const isTouch = useIsTouch();
  const wordbookSet = useMemo(() => new Set(props.wordbook ?? []), [props.wordbook]);

  const today = localDate();
  const todayOfficial = props.dailyStore?.runs[today] ?? null;
  const activeStreak = props.dailyStore ? calcActiveDailyStreak(props.dailyStore.runs, today) : 0;
  const bestStreak = props.dailyStore?.bestStreak ?? 0;

  const [table, setTable] = useState<Table | null>(null);
  const [vars, setVars] = useState<Variants | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [isReplay, setIsReplay] = useState<boolean>(false);
  const [questions, setQuestions] = useState<DailyQuestion[]>([]);
  const [qIdx, setQIdx] = useState<number>(0);
  const [typed, setTyped] = useState<string>("");
  const [hintOn, setHintOn] = useState<boolean>(false);
  const [verdict, setVerdict] = useState<"idle" | "ok" | "bad">("idle");
  const [gradeRes, setGradeRes] = useState<DailyGradeResult | null>(null);
  const [tiles, setTiles] = useState<DailyTile[]>([]);
  const [totalMs, setTotalMs] = useState<number>(0);
  const [roundCombo, setRoundCombo] = useState<number>(0);
  const [roundMaxCombo, setRoundMaxCombo] = useState<number>(0);
  const [missedList, setMissedList] = useState<DailyQuestion[]>([]);
  const [resultRun, setResultRun] = useState<DailyRunRecord | null>(null);
  const [resultStreak, setResultStreak] = useState<number>(activeStreak);
  const [isNewBestStreak, setIsNewBestStreak] = useState<boolean>(false);
  const [copyMsg, setCopyMsg] = useState<string>("");
  const [copyFallback, setCopyFallback] = useState<string>("");
  const [animTick, setAnimTick] = useState<number>(0);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const fallbackRef = useRef<HTMLTextAreaElement | null>(null);
  const qStartRef = useRef<number>(Date.now());
  const autoNextTimerRef = useRef<number | null>(null);
  const pendingAdvanceRef = useRef<{
    tiles: DailyTile[];
    totalMs: number;
    maxCombo: number;
    missed: DailyQuestion[];
  } | null>(null);

  useEffect(() => {
    let alive = true;
    void loadTable()
      .then((t) => {
        if (alive) setTable(t);
      })
      .catch(() => {
        /* fallback to CHARS boss pool */
      });
    void loadVariants()
      .then((v) => {
        if (alive) setVars(v);
      })
      .catch(() => {
        /* optional simplified variants */
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (autoNextTimerRef.current != null) window.clearTimeout(autoNextTimerRef.current);
    };
  }, []);

  const curQ = phase === "playing" ? (questions[qIdx] ?? null) : null;
  const curPrimaryCode = curQ ? primaryCodeOf(curQ) : "";
  const curSimpHints = useMemo(() => (curQ ? getSimplifiedHints(curQ.c, table, vars) : []), [curQ, table, vars]);

  useEffect(() => {
    props.onActiveChange?.({
      code: phase === "playing" && curQ ? curPrimaryCode : "",
      hintOn: phase === "playing" ? hintOn : false,
      bad: phase === "playing" ? verdict === "bad" : false,
      typed: phase === "playing" ? typed : "",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, curQ, curPrimaryCode, hintOn, verdict, typed]);

  useEffect(() => {
    if (isMobile || phase !== "playing" || props.sheetOpen) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(t);
  }, [isMobile, phase, qIdx, verdict, props.sheetOpen]);

  function clearAutoNext(): void {
    if (autoNextTimerRef.current != null) {
      window.clearTimeout(autoNextTimerRef.current);
      autoNextTimerRef.current = null;
    }
  }

  function startRun(): void {
    clearAutoNext();
    pendingAdvanceRef.current = null;
    const deck = generateDailyQuestions({
      date: today,
      chars,
      table,
      missChars: props.missChars,
      wordbook: props.wordbook,
    });
    setQuestions(deck);
    setQIdx(0);
    setTyped("");
    setHintOn(false);
    setVerdict("idle");
    setGradeRes(null);
    setTiles([]);
    setTotalMs(0);
    setRoundCombo(0);
    setRoundMaxCombo(0);
    setMissedList([]);
    setResultRun(null);
    setIsNewBestStreak(false);
    setCopyMsg("");
    setCopyFallback("");
    setIsReplay(todayOfficial != null);
    qStartRef.current = Date.now();
    setPhase("playing");
  }

  function advanceOrFinish(snap: {
    tiles: DailyTile[];
    totalMs: number;
    maxCombo: number;
    missed: DailyQuestion[];
  }): void {
    clearAutoNext();
    pendingAdvanceRef.current = null;
    if (qIdx + 1 >= questions.length) {
      const okCount = snap.tiles.filter((t) => t !== "miss").length;
      const bossOk = snap.tiles[snap.tiles.length - 1] !== "miss";
      const run: DailyRunRecord = {
        date: today,
        ok: okCount,
        total: snap.tiles.length,
        ms: snap.totalMs,
        maxCombo: snap.maxCombo,
        tiles: snap.tiles,
        bossOk,
      };
      setResultRun(run);
      if (!isReplay && props.onDailyFinish) {
        const res = props.onDailyFinish(run);
        setResultStreak(res.streak);
        setIsNewBestStreak(res.isNewBestStreak);
      } else {
        setResultStreak(props.dailyStore ? calcDailyStreak(props.dailyStore.runs, today) : activeStreak);
        setIsNewBestStreak(false);
      }
      setPhase("result");
      return;
    }
    setQIdx((i) => i + 1);
    setTyped("");
    setHintOn(false);
    setVerdict("idle");
    setGradeRes(null);
    qStartRef.current = Date.now();
  }

  function commitAnswer(raw: string, isSkip: boolean): void {
    if (phase !== "playing" || !curQ || verdict !== "idle") return;
    if (!isSkip && !raw.trim()) return;
    const now = Date.now();
    const ms = Math.min(5 * 60 * 1000, Math.max(0, now - (qStartRef.current || now)));
    const nextTotalMs = totalMs + ms;
    setAnimTick((n) => n + 1);

    if (isSkip) {
      const nextTiles: DailyTile[] = [...tiles, "miss"];
      const nextMissed = [...missedList, curQ];
      setTiles(nextTiles);
      setTotalMs(nextTotalMs);
      setRoundCombo(0);
      setMissedList(nextMissed);
      setGradeRes({ ok: false, usedSelect: false });
      setVerdict("bad");
      props.onMiss(curQ.c);
      props.onAttempt?.({ ch: curQ.c, correct: false, ms });
      pendingAdvanceRef.current = { tiles: nextTiles, totalMs: nextTotalMs, maxCombo: roundMaxCombo, missed: nextMissed };
      return;
    }

    const res = gradeDailyAnswer(curQ, raw);
    setGradeRes(res);
    setTotalMs(nextTotalMs);

    if (res.ok) {
      const tile = classifyDailyTile({ correct: true, usedHint: hintOn, ms });
      const nextTiles: DailyTile[] = [...tiles, tile];
      const nextCombo = roundCombo + 1;
      const nextMaxCombo = Math.max(roundMaxCombo, nextCombo);
      setTiles(nextTiles);
      setRoundCombo(nextCombo);
      setRoundMaxCombo(nextMaxCombo);
      setVerdict("ok");
      props.onAttempt?.({ ch: curQ.c, correct: true, ms });
      const snap = { tiles: nextTiles, totalMs: nextTotalMs, maxCombo: nextMaxCombo, missed: missedList };
      pendingAdvanceRef.current = snap;
      clearAutoNext();
      autoNextTimerRef.current = window.setTimeout(() => {
        autoNextTimerRef.current = null;
        advanceOrFinish(snap);
      }, 450);
    } else {
      const nextTiles: DailyTile[] = [...tiles, "miss"];
      const nextMissed = [...missedList, curQ];
      setTiles(nextTiles);
      setRoundCombo(0);
      setMissedList(nextMissed);
      setVerdict("bad");
      props.onMiss(curQ.c);
      props.onAttempt?.({ ch: curQ.c, correct: false, ms });
      pendingAdvanceRef.current = { tiles: nextTiles, totalMs: nextTotalMs, maxCombo: roundMaxCombo, missed: nextMissed };
    }
  }

  function handleNextClick(): void {
    if (pendingAdvanceRef.current) {
      advanceOrFinish(pendingAdvanceRef.current);
    }
  }

  function typeLetter(letter: string): void {
    if (phase !== "playing" || verdict !== "idle") return;
    if (soundOn) playKeySound();
    setTyped((t) => (t + letter.toLowerCase()).slice(0, 6));
  }

  function deleteLetter(): void {
    if (phase !== "playing" || verdict !== "idle") return;
    setTyped((t) => t.slice(0, -1));
  }

  async function handleCopyShare(run: DailyRunRecord, streak: number): Promise<void> {
    const text = formatDailyShareText(run, streak);
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(text);
        setCopyFallback("");
        setCopyMsg("已複製戰績卡！");
        return;
      }
    } catch {
      /* fallback textarea below */
    }
    setCopyFallback(text);
    setCopyMsg("請從下方複製戰績卡文字");
    requestAnimationFrame(() => {
      fallbackRef.current?.focus();
      fallbackRef.current?.select();
    });
  }

  useEffect(() => {
    const onKeyDown = (ev: globalThis.KeyboardEvent): void => {
      if (ev.isComposing || props.sheetOpen) return;
      if (ev.target instanceof HTMLTextAreaElement || ev.target instanceof HTMLSelectElement) return;
      if (ev.altKey || ev.metaKey || ev.ctrlKey) return;
      const k = ev.key;
      if (phase === "idle" || phase === "result") {
        if (k === "Enter") {
          ev.preventDefault();
          startRun();
        }
        return;
      }
      if (k === "Enter" || k === " ") {
        ev.preventDefault();
        if (verdict !== "idle") handleNextClick();
        else commitAnswer(typed, false);
        return;
      }
      if (k === "/" && verdict === "idle") {
        ev.preventDefault();
        setHintOn(true);
        return;
      }
      if (k === "Escape" && verdict === "idle") {
        ev.preventDefault();
        commitAnswer("", true);
        return;
      }
      if (isMobile && verdict === "idle") {
        if (/^[a-zA-Z]$/.test(k)) {
          ev.preventDefault();
          typeLetter(k);
        } else if (k === "Backspace") {
          ev.preventDefault();
          deleteLetter();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const renderEmojiGrid = (run: DailyRunRecord, testId?: string): JSX.Element => (
    <div className="daily-emoji-grid" data-testid={testId} aria-label="戰績方塊">
      {run.tiles.map((t, i) => (
        <span key={i} className={"daily-emoji-tile is-" + t + (i === run.tiles.length - 1 ? " is-boss" : "")}>
          {tileToEmoji(t, i === run.tiles.length - 1)}
        </span>
      ))}
    </div>
  );

  const renderCopyBlock = (): JSX.Element => (
    <div className="daily-copy-wrap">
      {copyMsg ? (
        <span className="daily-copy-msg" data-testid="daily-copy-msg">
          {copyMsg}
        </span>
      ) : null}
      {copyFallback ? (
        <textarea
          ref={fallbackRef}
          readOnly
          rows={3}
          value={copyFallback}
          aria-label="蝦米日報戰績卡文字"
          data-testid="daily-copy-fallback"
          className="daily-copy-fallback"
        />
      ) : null}
    </div>
  );

  if (phase === "idle") {
    const lobbyBody = (
      <div className="daily-lobby" data-testid="daily-stage">
        <div className="daily-lobby-head">
          <div className="daily-title-row">
            <span className="daily-title-icon" aria-hidden="true">🦐</span>
            <h2 className="daily-title">蝦米日報</h2>
          </div>
          <div className="daily-meta-pills">
            <span className="daily-meta-pill">{today}</span>
            <span className="daily-meta-pill is-streak">
              連續 {activeStreak} 天
              {bestStreak > 0 ? ` · 最佳 ${bestStreak} 天` : ""}
            </span>
          </div>
        </div>

        {todayOfficial ? (
          <>
            <div className="daily-official-card" data-testid="daily-official-summary">
              <div className="daily-official-label">今日正式戰績已完成</div>
              {renderEmojiGrid(todayOfficial, "daily-emoji-grid")}
              <div className="daily-stats-grid">
                <div className="daily-stat-box">
                  <span className="daily-stat-val">{todayOfficial.ok}/{todayOfficial.total}</span>
                  <span className="daily-stat-lbl">正確題數</span>
                </div>
                <div className="daily-stat-box">
                  <span className="daily-stat-val">{formatElapsedMmSs(todayOfficial.ms)}</span>
                  <span className="daily-stat-lbl">總耗時</span>
                </div>
                <div className="daily-stat-box">
                  <span className="daily-stat-val">{todayOfficial.maxCombo}</span>
                  <span className="daily-stat-lbl">最高連擊</span>
                </div>
              </div>
            </div>
            <div className="daily-actions-row">
              <button
                type="button"
                className="ui-btn"
                data-testid="daily-copy-btn"
                onClick={() => void handleCopyShare(todayOfficial, props.dailyStore ? calcDailyStreak(props.dailyStore.runs, today) : activeStreak)}
              >
                複製戰績卡
              </button>
              <button
                type="button"
                className="ui-btn ui-btn-primary"
                data-testid="daily-start-btn"
                onClick={startRun}
              >
                再練一次（練習模式）
              </button>
            </div>
            {renderCopyBlock()}
          </>
        ) : (
          <>
            <p className="daily-lobby-desc">
              每天 {DAILY_TOTAL} 題確定性考題，全球同日同題。約 2–3 分鐘完成今天的暖手儀式！
            </p>
            <div className="daily-recipe-row">
              <span className="daily-recipe-chip">{DAILY_COMMON_COUNT} 常用字</span>
              <span className="daily-recipe-chip is-short">⚡ {DAILY_SHORT_COUNT} 簡碼</span>
              <span className="daily-recipe-chip is-weak">🎯 {DAILY_WEAK_COUNT} 弱點</span>
              <span className="daily-recipe-chip is-boss">👑 {DAILY_BOSS_COUNT} 魔王</span>
            </div>
            <p className="daily-legend">
              🟩 ≤3 秒秒殺 · 🟨 穩過／提示 · 🟥 失誤 · 👑 魔王通關
            </p>
            <button
              type="button"
              className="ui-btn ui-btn-primary daily-start-btn"
              data-testid="daily-start-btn"
              onClick={startRun}
            >
              開始今日挑戰
            </button>
          </>
        )}
      </div>
    );

    return <div className={"daily-stage" + (isMobile ? " is-mobile" : "")}>{lobbyBody}</div>;
  }

  if (phase === "result" && resultRun) {
    const shareStreak = resultStreak;
    return (
      <div className={"daily-stage" + (isMobile ? " is-mobile" : "")} data-testid="daily-stage">
        <div className="daily-result" data-testid="daily-result">
          <div className="daily-result-head">
            <span className={"daily-result-badge" + (isReplay ? " is-replay" : " is-official")} data-testid="daily-result-badge">
              {isReplay ? "練習模式（今日正式成績已鎖定）" : "今日正式戰績"}
            </span>
            {isNewBestStreak ? (
              <span className="timed-new-best-badge">🏆 新最長連勝！</span>
            ) : null}
          </div>
          <h2 className="daily-title">🦐 蝦米日報 {resultRun.date}</h2>
          {renderEmojiGrid(resultRun, "daily-emoji-grid")}
          <div className="daily-stats-grid">
            <div className="daily-stat-box">
              <span className="daily-stat-val">{resultRun.ok}/{resultRun.total}</span>
              <span className="daily-stat-lbl">正確題數</span>
            </div>
            <div className="daily-stat-box">
              <span className="daily-stat-val">{formatElapsedMmSs(resultRun.ms)}</span>
              <span className="daily-stat-lbl">總耗時</span>
            </div>
            <div className="daily-stat-box">
              <span className="daily-stat-val">{resultRun.maxCombo}</span>
              <span className="daily-stat-lbl">最高連擊</span>
            </div>
            <div className="daily-stat-box">
              <span className="daily-stat-val">{shareStreak} 天</span>
              <span className="daily-stat-lbl">日報連勝</span>
            </div>
          </div>

          <div className="daily-actions-row">
            <button
              type="button"
              className="ui-btn ui-btn-primary"
              data-testid="daily-copy-btn"
              onClick={() => void handleCopyShare(resultRun, shareStreak)}
            >
              複製戰績卡
            </button>
            <button
              type="button"
              className="ui-btn"
              data-testid="daily-replay-btn"
              onClick={startRun}
            >
              再練一次
            </button>
          </div>
          {renderCopyBlock()}

          {missedList.length > 0 ? (
            <div className="daily-missed-section">
              <div className="daily-missed-head">
                <span>需要再熟一下（{missedList.length} 字）</span>
                {props.onAddWordbookMany ? (
                  <button
                    type="button"
                    className="ui-pill"
                    data-testid="daily-add-all-wb"
                    onClick={() => props.onAddWordbookMany?.(missedList.map((m) => m.c))}
                  >
                    全部加入生字本
                  </button>
                ) : null}
              </div>
              <div className="daily-missed-list">
                {missedList.map((m, idx) => {
                  const starred = wordbookSet.has(m.c);
                  return (
                    <div key={`${m.c}-${idx}`} className="daily-missed-chip">
                      <span className="daily-missed-glyph">{m.c}</span>
                      <span className="daily-missed-code">{fmtCodes(m.k.slice(0, 2))}</span>
                      {props.onToggleWordbook ? (
                        <button
                          type="button"
                          className="ui-pill daily-mini-btn"
                          aria-pressed={starred}
                          onClick={() => props.onToggleWordbook?.(m.c)}
                        >
                          {starred ? "★" : "☆"}
                        </button>
                      ) : null}
                      {props.onLookupChar ? (
                        <button
                          type="button"
                          className="ui-pill daily-mini-btn"
                          onClick={() => props.onLookupChar?.(m.c)}
                        >
                          查碼
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  // Playing phase
  if (!curQ) return <div className="daily-stage" />;

  const kindClass = "daily-kind-badge is-" + curQ.kind;
  const lastTile = verdict !== "idle" ? tiles[tiles.length - 1] : null;
  const shortRes = gradeRes?.shortResult;

  const feedbackEl =
    verdict === "ok" ? (
      <div className="daily-feedback is-ok" data-testid="daily-feedback">
        <p className="daily-feedback-msg" style={{ color: theme.text.success }}>
          {lastTile === "fast" ? "🟩 秒殺！" : "🟨 穩過！"}
          {curQ.kind === "boss" ? " 👑 魔王通關！" : ""}
          {" "}字碼：{fmtCodes(curQ.k.slice(0, 2))}
          {gradeRes?.usedSelect ? "（選字碼）" : ""}
        </p>
        {!isMobile ? (
          <KeycapBreakdown code={curPrimaryCode} verdict="ok" reps={reps} compact />
        ) : null}
      </div>
    ) : verdict === "bad" ? (
      <div className="daily-feedback is-bad" data-testid="daily-feedback">
        <p className="daily-feedback-msg" style={{ color: theme.text.danger }}>
          {shortRes?.kind === "full"
            ? `這是簡碼題，請記簡碼 ${fmtCodes(shortRes.shortCodes)}（你打的是全碼）`
            : shortRes?.kind === "select"
              ? `這是簡碼題，請用簡碼 ${fmtCodes(shortRes.shortCodes)}（免選字）`
              : `正確字碼：${fmtCodes(curQ.k.slice(0, 2))}${curQ.a?.length ? "（選字：" + fmtCodes(curQ.a.slice(0, 2)) + "）" : ""}`}
        </p>
        <KeycapBreakdown
          code={curPrimaryCode}
          typedCode={typed}
          verdict="bad"
          reps={reps}
          compact
        />
        <SimpHintBar hints={curSimpHints} reps={reps} shownCodes={[curPrimaryCode]} compact />
        <div className="daily-feedback-actions">
          {props.onToggleWordbook ? (
            <button
              type="button"
              className="ui-pill"
              data-testid="daily-star-btn"
              aria-pressed={wordbookSet.has(curQ.c)}
              onClick={() => props.onToggleWordbook?.(curQ.c)}
            >
              {wordbookSet.has(curQ.c) ? "★ 已在生字本" : "☆ 生字本"}
            </button>
          ) : null}
          {props.onLookupChar ? (
            <button
              type="button"
              className="ui-pill"
              data-testid="daily-lookup-btn"
              onClick={() => props.onLookupChar?.(curQ.c)}
            >
              查碼
            </button>
          ) : null}
          <button
            type="button"
            className="ui-btn ui-btn-primary daily-next-inline"
            data-testid="daily-next-btn"
            onClick={handleNextClick}
          >
            {qIdx + 1 >= questions.length ? "看戰績" : "下一題"}
          </button>
        </div>
      </div>
    ) : hintOn ? (
      <p className="daily-hint-text" style={{ color: theme.text.accent }}>
        {hintForQuestion(curQ, reps)}
      </p>
    ) : null;

  const progressStrip = (
    <div className="daily-topbar">
      <div className="daily-topbar-meta">
        <span className="daily-progress" data-testid="daily-progress">
          第 {qIdx + 1} / {questions.length} 題
        </span>
        <span className={kindClass} data-testid="daily-kind-badge">
          {dailyKindLabel(curQ.kind)}
        </span>
        {isReplay ? <span className="daily-replay-tag">練習模式</span> : null}
      </div>
      <div className="daily-progress-dots" aria-hidden="true">
        {questions.map((_, i) => {
          const t = tiles[i];
          const cls =
            "daily-dot" +
            (t ? " is-" + t : i === qIdx ? " is-cur" : "");
          return <span key={i} className={cls} />;
        })}
      </div>
    </div>
  );

  if (isMobile) {
    return (
      <div
        className="daily-stage is-mobile"
        data-testid="daily-stage"
        data-answer={curPrimaryCode}
      >
        <div className="daily-mobile-scroll">
          {progressStrip}
          <div className="daily-mobile-q">
            <div
              key={verdict === "idle" ? "idle-" + qIdx : "v-" + animTick}
              className={
                "mobile-glyph" +
                (verdict === "ok" ? " flash-ok" : verdict === "bad" ? " flash-bad" : "")
              }
            >
              {curQ.c}
            </div>
            <div
              className="mobile-typed"
              data-testid="daily-typed-display"
              style={{
                borderColor:
                  verdict === "ok"
                    ? theme.text.success
                    : verdict === "bad"
                      ? theme.text.danger
                      : undefined,
                background:
                  verdict === "ok"
                    ? theme.fill.successSoft
                    : verdict === "bad"
                      ? theme.fill.dangerSoft
                      : undefined,
              }}
            >
              {typed ? up(typed) : isTouch ? "點下面鍵盤輸入" : "直接打字輸入"}
            </div>
            {feedbackEl}
          </div>
        </div>
        <div className="daily-mobile-kb">
          <OnScreenKeyboard
            theme={theme}
            reps={reps}
            showRoots={hintOn || verdict === "bad"}
            collapsible={!isTouch}
            disabled={verdict !== "idle"}
            submitLabel={verdict !== "idle" ? (qIdx + 1 >= questions.length ? "看戰績" : "下一題") : "送出"}
            submitDisabled={verdict === "idle" && typed.trim() === ""}
            hintDisabled={verdict !== "idle"}
            onLetter={typeLetter}
            onDelete={deleteLetter}
            onHint={() => setHintOn(true)}
            onSkip={() => commitAnswer("", true)}
            onSubmit={() => {
              if (verdict !== "idle") handleNextClick();
              else commitAnswer(typed, false);
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      className="daily-stage"
      data-testid="daily-stage"
      data-answer={curPrimaryCode}
    >
      {progressStrip}
      <div className="stage-center">
        <div
          key={verdict === "idle" ? "idle-" + qIdx : "v-" + animTick}
          className={"glyph-stage" + (verdict === "ok" ? " is-ok" : verdict === "bad" ? " is-bad" : "")}
        >
          {curQ.c}
        </div>
        <input
          ref={inputRef}
          data-testid="daily-input"
          value={typed}
          onChange={(e) => {
            if (verdict !== "idle") return;
            if (soundOn && e.target.value.length > typed.length) playKeySound();
            setTyped(e.target.value.replace(/[^a-zA-Z]/g, "").toLowerCase().slice(0, 6));
          }}
          aria-label="蝦米日報字碼"
          placeholder="輸入字碼"
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          lang="en"
          maxLength={6}
          readOnly={verdict !== "idle"}
          className={"code-input" + (verdict === "ok" ? " is-ok" : verdict === "bad" ? " is-bad" : "")}
          style={{ width: 220, maxWidth: "100%" }}
        />
        {verdict === "idle" ? (
          <div className="daily-actions-row">
            <button
              type="button"
              className="ui-btn ui-btn-primary"
              disabled={!typed.trim()}
              onClick={() => commitAnswer(typed, false)}
            >
              <span>送出</span>
              <kbd className="kbd kbd-on-primary">Enter</kbd>
            </button>
            <button
              type="button"
              className="ui-btn"
              onClick={() => setHintOn(true)}
            >
              <span>提示</span>
              <kbd className="kbd">/</kbd>
            </button>
            <button
              type="button"
              className="ui-btn"
              onClick={() => commitAnswer("", true)}
            >
              <span>跳過</span>
              <kbd className="kbd">Esc</kbd>
            </button>
          </div>
        ) : null}
        {feedbackEl}
      </div>
    </div>
  );
}
