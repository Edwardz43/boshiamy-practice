import { useEffect, useMemo, useRef, useState, type JSX } from "react";
import type { GrokTheme } from "./theme";
import type { Table } from "./articleText";
import type { Variants } from "./lookupLogic";
import { loadTable, loadVariants } from "./tableLoader";
import {
  PUZZLE_TIERS,
  buildCharPuzzlePool,
  buildIdiomPuzzlePool,
  createCharPuzzleQuestion,
  createIdiomPuzzleQuestion,
  formatCodeClues,
  gradePuzzleChoice,
  type PuzzleCharSource,
  type PuzzleModeKind,
  type PuzzleQuestion,
  type PuzzleTier,
} from "./puzzleLogic";
import { formatCodeRoots, getSimplifiedHints } from "./simplifiedLogic";
import { SimpHintBar } from "./SimpHintBar";
import { drawFromBag, loadBagFromStorage, saveBagToStorage, type DrawBag } from "./drawLogic";

const CLUE_MODE_KEY = "boshiamy-puzzle-clue-v1";
const AUTO_NEXT_DELAY_MS = 950;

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

type IdiomStatus = "idle" | "loading" | "error" | "ready";

export default function CodePuzzleMode(props: {
  theme: GrokTheme;
  isMobile: boolean;
  chars: readonly PuzzleCharSource[];
  reps: Record<string, string>;
  sheetOpen: boolean;
  autoNext?: boolean;
  soundOn?: boolean;
  wordbook?: string[];
  missChars?: Record<string, number>;
  onToggleWordbook?: (ch: string) => void;
  onLookupChar?: (ch: string) => void;
  onMiss: (ch: string) => void;
  onAttempt?: (info: { ch: string; correct: boolean; ms: number }) => void;
  onActiveChange?: (info: { code: string; hintOn: boolean; bad: boolean; typed: string }) => void;
}): JSX.Element {
  const { theme, isMobile, chars, reps, autoNext } = props;
  const wordbookSet = useMemo(() => new Set(props.wordbook ?? []), [props.wordbook]);
  const preferChars = useMemo(() => {
    const s = new Set<string>(props.wordbook ?? []);
    if (props.missChars) {
      for (const [ch, n] of Object.entries(props.missChars)) {
        if (n > 0) s.add(ch);
      }
    }
    return s;
  }, [props.wordbook, props.missChars]);

  const [subMode, setSubMode] = useState<PuzzleModeKind>("char");
  const [tier, setTier] = useState<PuzzleTier>(300);
  const [showRootClue, setShowRootClue] = useState<boolean>(() => safeGetItem(CLUE_MODE_KEY) !== "0");
  const [peekClue, setPeekClue] = useState(false);

  const [table, setTable] = useState<Table | null>(null);
  const [vars, setVars] = useState<Variants | null>(null);
  const [idiomStatus, setIdiomStatus] = useState<IdiomStatus>("idle");

  const [question, setQuestion] = useState<PuzzleQuestion | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [verdict, setVerdict] = useState<"idle" | "ok" | "bad">("idle");
  const [sessionOk, setSessionOk] = useState(0);
  const [sessionTried, setSessionTried] = useState(0);

  const charBagRef = useRef<DrawBag>(loadBagFromStorage(safeGetItem, "puzzle-char"));
  const idiomBagRef = useRef<DrawBag>(loadBagFromStorage(safeGetItem, "puzzle-idiom"));
  const shownAtRef = useRef<number>(Date.now());
  const autoNextTimerRef = useRef<number | null>(null);

  useEffect(() => {
    safeSetItem(CLUE_MODE_KEY, showRootClue ? "1" : "0");
  }, [showRootClue]);

  // Background-load variants for SimpHintBar (never blocks char puzzles).
  useEffect(() => {
    let alive = true;
    void loadVariants().then((v) => {
      if (alive && v) setVars(v);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Load liu-table.json lazily when idiom submode is selected (or keep cached once loaded).
  function ensureTable(): void {
    if (table) {
      setIdiomStatus("ready");
      return;
    }
    setIdiomStatus("loading");
    loadTable()
      .then((t) => {
        setTable(t);
        setIdiomStatus("ready");
      })
      .catch(() => setIdiomStatus("error"));
  }

  useEffect(() => {
    if (subMode === "idiom" && idiomStatus === "idle") {
      ensureTable();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subMode]);

  useEffect(() => {
    return () => {
      if (autoNextTimerRef.current != null) window.clearTimeout(autoNextTimerRef.current);
    };
  }, []);

  const charPool = useMemo(() => buildCharPuzzlePool(chars, tier), [chars, tier]);
  const idiomPool = useMemo(() => (table ? buildIdiomPuzzlePool(table) : []), [table]);

  function clearAutoNext(): void {
    if (autoNextTimerRef.current != null) {
      window.clearTimeout(autoNextTimerRef.current);
      autoNextTimerRef.current = null;
    }
  }

  function drawNextChar(nextTier = tier): void {
    clearAutoNext();
    const pool = nextTier === tier ? charPool : buildCharPuzzlePool(chars, nextTier);
    const target = drawFromBag(charBagRef.current, pool, (item) => item.c);
    saveBagToStorage(safeSetItem, safeGetItem, "puzzle-char", charBagRef.current);
    if (!target) {
      setQuestion(null);
      return;
    }
    const q = createCharPuzzleQuestion(target, chars, Math.random, table ?? undefined);
    setQuestion(q);
    setChosen(null);
    setVerdict("idle");
    setPeekClue(false);
    shownAtRef.current = Date.now();
  }

  function drawNextIdiom(): void {
    clearAutoNext();
    if (!table || idiomPool.length === 0) {
      setQuestion(null);
      return;
    }
    // Try up to a few draws in case an idiom has fewer than 3 distractors (extremely unlikely).
    let q: PuzzleQuestion | null = null;
    for (let i = 0; i < 6 && !q; i++) {
      const phrase = drawFromBag(idiomBagRef.current, idiomPool, (p) => p.text);
      if (!phrase) break;
      q = createIdiomPuzzleQuestion(phrase, chars, table, preferChars);
    }
    saveBagToStorage(safeSetItem, safeGetItem, "puzzle-idiom", idiomBagRef.current);
    setQuestion(q);
    setChosen(null);
    setVerdict("idle");
    setPeekClue(false);
    shownAtRef.current = Date.now();
  }

  function nextQuestion(): void {
    if (subMode === "char") drawNextChar();
    else drawNextIdiom();
  }

  useEffect(() => {
    if (subMode === "char") {
      drawNextChar();
    } else if (idiomStatus === "ready" && table) {
      drawNextIdiom();
    } else {
      setQuestion(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subMode, tier, idiomStatus]);

  const clueVisible = showRootClue || peekClue || verdict !== "idle";

  useEffect(() => {
    props.onActiveChange?.({
      code: question?.shownCode ?? "",
      hintOn: Boolean(question && clueVisible),
      bad: verdict === "bad",
      typed: "",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question, clueVisible, verdict]);

  function handlePick(chosenChar: string): void {
    if (!question || verdict !== "idle") return;
    const res = gradePuzzleChoice(question, chosenChar);
    const ms = Math.max(0, Date.now() - shownAtRef.current);
    setChosen(chosenChar);
    setVerdict(res.ok ? "ok" : "bad");
    setSessionTried((n) => n + 1);
    if (res.ok) {
      setSessionOk((n) => n + 1);
      if (autoNext) {
        autoNextTimerRef.current = window.setTimeout(() => {
          autoNextTimerRef.current = null;
          nextQuestion();
        }, AUTO_NEXT_DELAY_MS);
      }
    } else {
      props.onMiss(question.answer);
    }
    props.onAttempt?.({ ch: question.answer, correct: res.ok, ms });
  }

  useEffect(() => {
    const h = (ev: KeyboardEvent): void => {
      if (props.sheetOpen || ev.altKey || ev.metaKey || ev.ctrlKey) return;
      if (!question) return;
      const k = ev.key;
      if (verdict === "idle" && ["1", "2", "3", "4"].includes(k)) {
        const idx = Number(k) - 1;
        const opt = question.options[idx];
        if (opt) {
          ev.preventDefault();
          handlePick(opt.c);
        }
        return;
      }
      if (k === "/" && verdict === "idle") {
        ev.preventDefault();
        setPeekClue(true);
        return;
      }
      if ((k === "Enter" || k === " ") && verdict !== "idle") {
        ev.preventDefault();
        nextQuestion();
        return;
      }
      if (k === "Escape") {
        ev.preventDefault();
        nextQuestion();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  const clueSteps = useMemo(
    () => (question ? formatCodeClues(question.shownCode, reps) : []),
    [question, reps],
  );

  const simpHints = useMemo(
    () => (question ? getSimplifiedHints(question.answer, table, vars) : []),
    [question, table, vars],
  );

  const accText = sessionTried > 0 ? Math.round((sessionOk / sessionTried) * 100) + "%" : "—";
  const inBook = question ? wordbookSet.has(question.answer) : false;

  const toolbar = (
    <div className="puzzle-toolbar" data-testid="puzzle-toolbar">
      <div className="puzzle-toolbar-group" role="group" aria-label="猜字模式">
        <button
          type="button"
          data-testid="puzzle-submode-char"
          aria-pressed={subMode === "char"}
          className={"ui-pill" + (subMode === "char" ? " is-on" : "")}
          onClick={() => setSubMode("char")}
        >
          {isMobile ? "猜單字" : "看碼猜單字"}
        </button>
        <button
          type="button"
          data-testid="puzzle-submode-idiom"
          aria-pressed={subMode === "idiom"}
          className={"ui-pill" + (subMode === "idiom" ? " is-on" : "")}
          onClick={() => setSubMode("idiom")}
        >
          成語填空
        </button>
      </div>

      <div className="puzzle-toolbar-group">
        {subMode === "char" ? (
          <div className="puzzle-toolbar-group" role="group" aria-label="字頻難度">
            {PUZZLE_TIERS.map((t) => (
              <button
                key={t}
                type="button"
                data-testid={"puzzle-tier-" + t}
                aria-pressed={tier === t}
                className={"ui-pill" + (tier === t ? " is-on" : "")}
                onClick={() => setTier(t)}
              >
                前{t}
              </button>
            ))}
          </div>
        ) : null}
        <button
          type="button"
          data-testid="puzzle-clue-toggle"
          aria-pressed={showRootClue}
          className={"ui-pill" + (showRootClue ? " is-on" : "")}
          onClick={() => {
            setShowRootClue((v) => !v);
            setPeekClue(false);
          }}
        >
          {isMobile
            ? showRootClue
              ? "線索：開"
              : "盲猜"
            : showRootClue
              ? "字根線索：開"
              : "盲猜模式"}
        </button>
      </div>
    </div>
  );

  const actionButtons =
    question && verdict !== "idle" ? (
      <>
        {props.onToggleWordbook ? (
          <button
            type="button"
            data-testid="puzzle-star-btn"
            aria-pressed={inBook}
            className={"ui-pill" + (inBook ? " is-on" : "")}
            onClick={() => props.onToggleWordbook?.(question.answer)}
          >
            {inBook ? (isMobile ? "★ 已收藏" : "★ 已在生字本") : isMobile ? "☆ 生字本" : "☆ 加入生字本"}
          </button>
        ) : null}
        {props.onLookupChar ? (
          <button
            type="button"
            data-testid="puzzle-lookup-btn"
            className="ui-pill"
            onClick={() => props.onLookupChar?.(question.answer)}
          >
            查碼
          </button>
        ) : null}
        <button
          type="button"
          data-testid="puzzle-next-btn"
          className="ui-btn ui-btn-primary puzzle-next-btn"
          onClick={nextQuestion}
        >
          下一題 {!isMobile ? <kbd className="kbd kbd-on-primary">Enter</kbd> : null}
        </button>
      </>
    ) : question ? (
      <>
        {isMobile && !clueVisible ? (
          <button
            type="button"
            className="ui-pill"
            data-testid="puzzle-peek-btn"
            onClick={() => setPeekClue(true)}
          >
            偷看線索
          </button>
        ) : null}
        <button
          type="button"
          className="ui-pill"
          data-testid="puzzle-skip-btn"
          onClick={nextQuestion}
        >
          換一題 {!isMobile ? <kbd className="kbd">Esc</kbd> : null}
        </button>
      </>
    ) : null;

  let body: JSX.Element;
  if (subMode === "idiom" && idiomStatus === "loading") {
    body = (
      <p style={{ ...theme.font.body1, color: theme.text.secondary, margin: "28px 0" }}>
        載入成語碼表中…
      </p>
    );
  } else if (subMode === "idiom" && idiomStatus === "error") {
    body = (
      <div className="puzzle-empty">
        <p style={{ ...theme.font.body1, color: theme.text.secondary, margin: 0 }}>
          碼表載入失敗，請確認網路或離線快取後重試。
        </p>
        <button type="button" className="ui-btn ui-btn-primary" onClick={ensureTable}>
          重試
        </button>
      </div>
    );
  } else if (!question) {
    body = (
      <p style={{ ...theme.font.body1, color: theme.text.secondary, margin: "28px 0" }}>
        目前沒有可用的題目。
      </p>
    );
  } else {
    const idiomChars = question.idiom ? Array.from(question.idiom.text) : [];
    const chosenOpt = chosen ? question.options.find((o) => o.c === chosen) : undefined;
    const altLabel = question.altCode && question.altCode.length <= 2 ? "簡碼" : "另一碼";
    const metaText =
      question.kind === "idiom"
        ? isMobile
          ? `成語填空 · ${sessionTried}題 · ${accText}`
          : `成語語境填空 · 已答 ${sessionTried} 題 · 正確率 ${accText}`
        : isMobile
          ? `前${tier}${question.rank ? ` (#${question.rank})` : ""} · ${sessionTried}題 · ${accText}`
          : `前 ${tier} 常用字${question.rank ? `（字頻 #${question.rank}）` : ""} · 已答 ${sessionTried} 題 · 正確率 ${accText}`;

    body = (
      <>
        <div className="stage-meta puzzle-meta">{metaText}</div>

        {question.kind === "idiom" && question.idiom ? (
          <div
            className="puzzle-idiom-row"
            data-testid="puzzle-idiom-row"
            aria-label="成語題目"
          >
            {idiomChars.map((ch, idx) => {
              const isBlank = idx === question.idiom!.blankIndex;
              const showAnswer = isBlank && verdict !== "idle";
              return (
                <span
                  key={question.id + "-" + idx}
                  className={
                    "puzzle-idiom-cell" +
                    (isBlank ? " is-blank" : "") +
                    (showAnswer ? (verdict === "ok" ? " is-ok" : " is-revealed") : "")
                  }
                >
                  {isBlank ? (showAnswer ? question.answer : "？") : ch}
                </span>
              );
            })}
          </div>
        ) : null}

        <div className="puzzle-clue-section">
          <div
            className="puzzle-code-clue"
            data-testid="puzzle-code-clue"
            data-verdict={verdict}
            aria-label={"字碼 " + question.shownCode.toUpperCase()}
          >
            {clueSteps.map((step) => (
              <div key={step.key + "-" + step.step} className="puzzle-clue-cap">
                <div
                  className={
                    "puzzle-clue-key" +
                    (verdict === "ok" ? " is-ok" : verdict === "bad" ? " is-bad" : "")
                  }
                >
                  <span className="puzzle-clue-step">{step.step}</span>
                  <span className="puzzle-clue-letter">{step.letter}</span>
                </div>
                {clueVisible ? (
                  <div className="puzzle-clue-roots" data-testid="puzzle-clue-roots">
                    {step.roots || "—"}
                  </div>
                ) : (
                  <div className="puzzle-clue-roots is-hidden">？</div>
                )}
              </div>
            ))}
          </div>
          {!isMobile && !clueVisible && verdict === "idle" ? (
            <button
              type="button"
              className="ui-pill puzzle-peek-btn"
              data-testid="puzzle-peek-btn"
              onClick={() => setPeekClue(true)}
            >
              偷看線索 <kbd className="kbd">/</kbd>
            </button>
          ) : verdict === "idle" ? (
            <p className="puzzle-prompt-text">
              {question.kind === "idiom"
                ? "這組字碼對應成語空格中的哪個字？"
                : "這組字碼對應下面哪一個字？"}
            </p>
          ) : null}
        </div>

        <div className="puzzle-choices" data-testid="puzzle-choices" role="group" aria-label="四選一答案">
          {question.options.map((opt, idx) => {
            const isAnswer = opt.c === question.answer;
            const isPicked = opt.c === chosen;
            let stateCls = "";
            if (verdict !== "idle") {
              if (isAnswer) stateCls = " is-ok";
              else if (isPicked) stateCls = " is-bad";
              else stateCls = " is-muted";
            }
            return (
              <button
                key={question.id + "-opt-" + opt.c}
                type="button"
                data-testid={"puzzle-opt-" + idx}
                data-char={opt.c}
                className={"puzzle-opt-btn" + stateCls}
                disabled={verdict !== "idle"}
                onClick={() => handlePick(opt.c)}
              >
                {!isMobile ? <kbd className="kbd puzzle-opt-kbd">{idx + 1}</kbd> : null}
                <span className="puzzle-opt-glyph">{opt.c}</span>
              </button>
            );
          })}
        </div>

        {verdict !== "idle" ? (
          <div className="puzzle-feedback" data-testid="puzzle-feedback">
            <p className={"puzzle-feedback-msg" + (verdict === "ok" ? " is-ok" : " is-bad")}>
              {verdict === "ok"
                ? `答對了！「${question.answer}」就是 ${question.shownCode.toUpperCase()}`
                : `可惜！這組碼是「${question.answer}」${chosenOpt ? `（「${chosenOpt.c}」是 ${chosenOpt.code.toUpperCase()}）` : ""}`}
            </p>
            {question.altCode || simpHints.length > 0 ? (
              <div className="puzzle-extra-hints">
                {question.altCode ? (
                  <span className="puzzle-alt-pill" data-testid="puzzle-alt-pill">
                    <span className="puzzle-alt-badge">{altLabel}</span>
                    <span className="puzzle-alt-code">{question.altCode.toUpperCase()}</span>
                    {!isMobile ? (
                      <span className="puzzle-alt-roots">（{formatCodeRoots(question.altCode, reps)}）</span>
                    ) : null}
                  </span>
                ) : null}
                <SimpHintBar
                  hints={simpHints}
                  reps={reps}
                  compact={isMobile}
                  shownCodes={[question.shownCode, ...(question.altCode ? [question.altCode] : [])]}
                />
              </div>
            ) : null}
            {!isMobile ? <div className="puzzle-feedback-actions">{actionButtons}</div> : null}
          </div>
        ) : !isMobile ? (
          <div className="puzzle-idle-actions">{actionButtons}</div>
        ) : null}
      </>
    );
  }

  if (isMobile) {
    return (
      <div
        className="mobile-q puzzle-stage"
        data-testid="puzzle-stage"
        data-answer={question?.answer ?? ""}
        data-code={question?.shownCode ?? ""}
        data-submode={subMode}
      >
        <div className="puzzle-scroll-area">
          {toolbar}
          {body}
        </div>
        {actionButtons ? (
          <div className="puzzle-mobile-dock" data-testid="puzzle-mobile-dock">
            {actionButtons}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div
      className="stage-center puzzle-stage"
      data-testid="puzzle-stage"
      data-answer={question?.answer ?? ""}
      data-code={question?.shownCode ?? ""}
      data-submode={subMode}
    >
      {toolbar}
      {body}
    </div>
  );
}
