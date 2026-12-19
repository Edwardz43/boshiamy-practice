import { useEffect, useMemo, useRef, useState, type JSX } from "react";
import type { GrokTheme } from "./theme";
import type { RainBest } from "./historyLogic";
import {
  RAIN_DIFFS,
  RAIN_DIFF_CONFIG,
  RAIN_DIFF_KEY,
  RAIN_LANES,
  advanceRainDrops,
  buildRainPools,
  calculateHitPoints,
  findMatchingDrops,
  getSpawnIntervalMs,
  getWaveForHits,
  pickPriorityHintDrop,
  recordRainMiss,
  resolveRainShot,
  spawnRainDrop,
  type RainCharSource,
  type RainDifficulty,
  type RainDrop,
  type RainDropKind,
  type RainMissEntry,
} from "./rainLogic";
import { formatCodeRoots } from "./simplifiedLogic";
import { playComboSound, playKeySound } from "./sound";
import { OnScreenKeyboard } from "./OnScreenKeyboard";

type Phase = "idle" | "playing" | "paused" | "gameover";

type BurstFx = {
  id: number;
  lane: number;
  y: number;
  text: string;
  kind: RainDropKind;
};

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

function loadDiff(): RainDifficulty {
  const raw = safeGetItem(RAIN_DIFF_KEY);
  if (raw === "chill" || raw === "normal" || raw === "turbo") return raw;
  return "normal";
}

function isEditableEl(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

export default function CharRainMode(props: {
  theme: GrokTheme;
  isMobile: boolean;
  chars: readonly RainCharSource[];
  reps: Record<string, string>;
  sheetOpen: boolean;
  soundOn?: boolean;
  wordbook?: string[];
  missChars?: Record<string, number>;
  rainBest?: RainBest;
  isFever?: boolean;
  onToggleWordbook?: (ch: string) => void;
  onAddWordbookMany?: (chars: string[]) => void;
  onLookupChar?: (ch: string) => void;
  onMiss: (ch: string) => void;
  onAttempt?: (info: { ch: string; correct: boolean; ms: number }) => void;
  onRainFinish?: (run: { score: number; wave: number; hits: number }) => boolean;
  onActiveChange?: (info: { code: string; hintOn: boolean; bad: boolean; typed: string }) => void;
}): JSX.Element {
  const { theme, isMobile, chars, reps, soundOn } = props;
  const wordbookSet = useMemo(() => new Set(props.wordbook ?? []), [props.wordbook]);

  const [diff, setDiff] = useState<RainDifficulty>(loadDiff);
  const [phase, setPhase] = useState<Phase>("idle");
  const [showFirstHint, setShowFirstHint] = useState(false);

  const [drops, setDrops] = useState<RainDrop[]>([]);
  const [typed, setTyped] = useState("");
  const [lives, setLives] = useState(() => RAIN_DIFF_CONFIG[loadDiff()].maxLives);
  const [score, setScore] = useState(0);
  const [hits, setHits] = useState(0);
  const [wave, setWave] = useState(1);
  const [roundMaxCombo, setRoundMaxCombo] = useState(0);
  const [hintDropId, setHintDropId] = useState<number | null>(null);
  const [bursts, setBursts] = useState<BurstFx[]>([]);
  const [waveBanner, setWaveBanner] = useState<number | null>(null);
  const [hitFlash, setHitFlash] = useState(false);
  const [shotBad, setShotBad] = useState(false);
  const [missedDrops, setMissedDrops] = useState<RainMissEntry[]>([]);
  const [isNewBest, setIsNewBest] = useState(false);

  const activePools = useMemo(
    () => buildRainPools(chars, diff, props.missChars, props.wordbook),
    [chars, diff, props.missChars, props.wordbook],
  );

  // Refs for RAF loop and event handlers (avoid stale closures)
  const inputRef = useRef<HTMLInputElement | null>(null);
  const phaseRef = useRef<Phase>(phase);
  const diffRef = useRef<RainDifficulty>(diff);
  const isMobileRef = useRef<boolean>(isMobile);
  const poolsRef = useRef(activePools);
  const dropsRef = useRef<RainDrop[]>(drops);
  const typedRef = useRef<string>(typed);
  const livesRef = useRef<number>(lives);
  const scoreRef = useRef<number>(score);
  const hitsRef = useRef<number>(hits);
  const waveRef = useRef<number>(wave);
  const roundComboRef = useRef<number>(0);
  const roundMaxComboRef = useRef<number>(0);
  const missedRef = useRef<RainMissEntry[]>([]);
  const nextIdRef = useRef<number>(1);
  const burstIdRef = useRef<number>(1);
  const lastLaneRef = useRef<number | null>(null);
  const lastFrameAtRef = useRef<number | null>(null);
  const lastSpawnAtRef = useRef<number>(0);
  const rafRef = useRef<number | null>(null);
  const gameOverFiredRef = useRef<boolean>(false);
  const timersRef = useRef<Set<number>>(new Set());
  const callbacksRef = useRef({
    onMiss: props.onMiss,
    onAttempt: props.onAttempt,
    onRainFinish: props.onRainFinish,
    soundOn: props.soundOn,
  });

  phaseRef.current = phase;
  diffRef.current = diff;
  isMobileRef.current = isMobile;
  poolsRef.current = activePools;
  typedRef.current = typed;
  callbacksRef.current = {
    onMiss: props.onMiss,
    onAttempt: props.onAttempt,
    onRainFinish: props.onRainFinish,
    soundOn: props.soundOn,
  };

  function scheduleTimer(fn: () => void, ms: number): void {
    const id = window.setTimeout(() => {
      timersRef.current.delete(id);
      fn();
    }, ms);
    timersRef.current.add(id);
  }

  function clearAllTimers(): void {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current.clear();
  }

  function stopLoop(): void {
    if (rafRef.current != null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    lastFrameAtRef.current = null;
  }

  function triggerGameOver(): void {
    stopLoop();
    phaseRef.current = "gameover";
    setPhase("gameover");
    setHintDropId(null);
    if (!gameOverFiredRef.current) {
      gameOverFiredRef.current = true;
      const nb =
        callbacksRef.current.onRainFinish?.({
          score: scoreRef.current,
          wave: waveRef.current,
          hits: hitsRef.current,
        }) ?? false;
      setIsNewBest(nb);
    }
  }

  function spawnOne(now: number, startY?: number): void {
    const d = spawnRainDrop({
      id: nextIdRef.current++,
      pools: poolsRef.current,
      drops: dropsRef.current,
      diff: diffRef.current,
      wave: waveRef.current,
      lives: livesRef.current,
      isMobile: isMobileRef.current,
      lastLane: lastLaneRef.current,
      now,
    });
    if (!d) return;
    const finalDrop = startY != null ? { ...d, y: startY } : d;
    lastLaneRef.current = finalDrop.lane;
    dropsRef.current = [...dropsRef.current, finalDrop];
    setDrops(dropsRef.current);
  }

  function startLoop(): void {
    stopLoop();
    const tick = (ts: number): void => {
      if (phaseRef.current !== "playing") {
        rafRef.current = null;
        return;
      }
      if (lastFrameAtRef.current == null) {
        lastFrameAtRef.current = ts;
        if (lastSpawnAtRef.current === 0) lastSpawnAtRef.current = ts;
        rafRef.current = window.requestAnimationFrame(tick);
        return;
      }
      const dtMs = ts - lastFrameAtRef.current;
      lastFrameAtRef.current = ts;

      const { remaining, landed } = advanceRainDrops(dropsRef.current, dtMs);
      let nextDrops = remaining;
      let changedDrops = landed.length > 0 || remaining.length !== dropsRef.current.length || dtMs > 0;

      if (landed.length > 0) {
        let nextLives = livesRef.current;
        let nextMissed = missedRef.current;
        const now = Date.now();
        for (const drop of landed) {
          if (nextLives <= 0) break;
          nextLives -= 1;
          roundComboRef.current = 0;
          nextMissed = recordRainMiss(nextMissed, drop);
          callbacksRef.current.onMiss(drop.ch);
          callbacksRef.current.onAttempt?.({
            ch: drop.ch,
            correct: false,
            ms: Math.max(0, now - drop.spawnedAt),
          });
        }
        livesRef.current = Math.max(0, nextLives);
        missedRef.current = nextMissed;
        setLives(livesRef.current);
        setMissedDrops(nextMissed);
        setHitFlash(true);
        scheduleTimer(() => setHitFlash(false), 320);

        const landedIds = new Set(landed.map((x) => x.id));
        setHintDropId((prev) => (prev != null && landedIds.has(prev) ? null : prev));

        if (livesRef.current <= 0) {
          dropsRef.current = nextDrops;
          setDrops(nextDrops);
          triggerGameOver();
          return;
        }
      }

      dropsRef.current = nextDrops;

      const cfg = RAIN_DIFF_CONFIG[diffRef.current];
      const interval = getSpawnIntervalMs(diffRef.current, waveRef.current, isMobileRef.current);
      if (nextDrops.length < cfg.maxConcurrent && ts - lastSpawnAtRef.current >= interval) {
        lastSpawnAtRef.current = ts;
        spawnOne(Date.now());
        changedDrops = false; // spawnOne already called setDrops
      }

      if (changedDrops) {
        setDrops(dropsRef.current);
      }

      rafRef.current = window.requestAnimationFrame(tick);
    };
    rafRef.current = window.requestAnimationFrame(tick);
  }

  function startGame(nextDiff: RainDifficulty = diffRef.current): void {
    stopLoop();
    clearAllTimers();
    const cfg = RAIN_DIFF_CONFIG[nextDiff];
    diffRef.current = nextDiff;
    setDiff(nextDiff);
    safeSetItem(RAIN_DIFF_KEY, nextDiff);

    dropsRef.current = [];
    typedRef.current = "";
    livesRef.current = cfg.maxLives;
    scoreRef.current = 0;
    hitsRef.current = 0;
    waveRef.current = 1;
    roundComboRef.current = 0;
    roundMaxComboRef.current = 0;
    missedRef.current = [];
    lastLaneRef.current = null;
    lastSpawnAtRef.current = 0;
    gameOverFiredRef.current = false;

    setDrops([]);
    setTyped("");
    setLives(cfg.maxLives);
    setScore(0);
    setHits(0);
    setWave(1);
    setRoundMaxCombo(0);
    setHintDropId(null);
    setBursts([]);
    setWaveBanner(null);
    setHitFlash(false);
    setShotBad(false);
    setMissedDrops([]);
    setIsNewBest(false);

    phaseRef.current = "playing";
    setPhase("playing");

    // Spawn first drop right away so the stage is alive immediately
    spawnOne(Date.now(), 6);
    startLoop();
    if (!isMobileRef.current) {
      scheduleTimer(() => inputRef.current?.focus(), 0);
    }
  }

  function pauseGame(): void {
    if (phaseRef.current !== "playing") return;
    stopLoop();
    phaseRef.current = "paused";
    setPhase("paused");
  }

  function resumeGame(): void {
    if (phaseRef.current !== "paused") return;
    lastSpawnAtRef.current = performance.now();
    phaseRef.current = "playing";
    setPhase("playing");
    startLoop();
    if (!isMobileRef.current) {
      scheduleTimer(() => inputRef.current?.focus(), 0);
    }
  }

  function togglePause(): void {
    if (phaseRef.current === "playing") pauseGame();
    else if (phaseRef.current === "paused") resumeGame();
  }

  function backToIdle(): void {
    stopLoop();
    clearAllTimers();
    dropsRef.current = [];
    setDrops([]);
    setTyped("");
    setHintDropId(null);
    setBursts([]);
    setWaveBanner(null);
    setLives(RAIN_DIFF_CONFIG[diffRef.current].maxLives);
    phaseRef.current = "idle";
    setPhase("idle");
  }

  function selectDiff(next: RainDifficulty): void {
    setDiff(next);
    diffRef.current = next;
    safeSetItem(RAIN_DIFF_KEY, next);
    if (phaseRef.current === "idle") {
      setLives(RAIN_DIFF_CONFIG[next].maxLives);
    }
  }

  function submitShot(raw: string): void {
    if (phaseRef.current !== "playing") return;
    const norm = raw.trim().toLowerCase();
    if (!norm) return;

    const { hit, remaining } = resolveRainShot(dropsRef.current, norm);
    typedRef.current = "";
    setTyped("");

    if (!hit) {
      roundComboRef.current = 0;
      setShotBad(true);
      scheduleTimer(() => setShotBad(false), 240);
      callbacksRef.current.onAttempt?.({ ch: "", correct: false, ms: 0 });
      return;
    }

    const now = Date.now();
    const ms = Math.max(0, now - hit.spawnedAt);
    dropsRef.current = remaining;
    setDrops(remaining);

    const nextHits = hitsRef.current + 1;
    const nextCombo = roundComboRef.current + 1;
    const prevWave = waveRef.current;
    const nextWave = getWaveForHits(nextHits);
    const pts = calculateHitPoints(hit.kind, nextCombo);
    const cfg = RAIN_DIFF_CONFIG[diffRef.current];
    const healed = hit.kind === "weak" && livesRef.current < cfg.maxLives;

    hitsRef.current = nextHits;
    roundComboRef.current = nextCombo;
    if (nextCombo > roundMaxComboRef.current) {
      roundMaxComboRef.current = nextCombo;
      setRoundMaxCombo(nextCombo);
    }
    scoreRef.current += pts;
    waveRef.current = nextWave;
    if (healed) {
      livesRef.current += 1;
      setLives(livesRef.current);
    }

    setHits(nextHits);
    setScore(scoreRef.current);
    setWave(nextWave);
    setHintDropId((prev) => (prev === hit.id ? null : prev));

    const fxId = burstIdRef.current++;
    const fxText = healed ? `+${pts} +1♥` : `+${pts}`;
    setBursts((prev) => [...prev.slice(-8), { id: fxId, lane: hit.lane, y: hit.y, text: fxText, kind: hit.kind }]);
    scheduleTimer(() => {
      setBursts((prev) => prev.filter((b) => b.id !== fxId));
    }, 560);

    if (nextWave > prevWave) {
      setWaveBanner(nextWave);
      scheduleTimer(() => setWaveBanner((w) => (w === nextWave ? null : w)), 1100);
      if (callbacksRef.current.soundOn) playComboSound();
    }

    callbacksRef.current.onAttempt?.({ ch: hit.ch, correct: true, ms });
  }

  function revealHint(): void {
    if (phaseRef.current !== "playing") return;
    const match = findMatchingDrops(dropsRef.current, typedRef.current);
    const target = pickPriorityHintDrop(dropsRef.current, match.lockedId);
    if (target) setHintDropId(target.id);
  }

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopLoop();
      clearAllTimers();
    };
  }, []);

  // Auto-pause when tab is hidden
  useEffect(() => {
    const onVis = (): void => {
      if (document.hidden && phaseRef.current === "playing") {
        pauseGame();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-pause when a sheet/modal opens
  useEffect(() => {
    if (props.sheetOpen && phaseRef.current === "playing") {
      pauseGame();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.sheetOpen]);

  // Global keyboard handler
  useEffect(() => {
    const h = (ev: KeyboardEvent): void => {
      if (props.sheetOpen || ev.altKey || ev.metaKey || ev.ctrlKey) return;
      const k = ev.key;
      const curPhase = phaseRef.current;

      if (curPhase === "idle" || curPhase === "gameover") {
        if (k === "Enter" && !isEditableEl(ev.target)) {
          ev.preventDefault();
          startGame(diffRef.current);
        }
        return;
      }

      if (curPhase === "paused") {
        if (k === "Escape" || k === "Enter") {
          ev.preventDefault();
          resumeGame();
        }
        return;
      }

      // playing
      if (k === " " || k === "Enter") {
        ev.preventDefault();
        submitShot(typedRef.current);
        return;
      }
      if (k === "/") {
        ev.preventDefault();
        revealHint();
        return;
      }
      if (k === "Escape") {
        ev.preventDefault();
        if (typedRef.current.length > 0) {
          typedRef.current = "";
          setTyped("");
        } else {
          pauseGame();
        }
        return;
      }
      if (!isEditableEl(ev.target)) {
        if (/^[a-zA-Z]$/.test(k)) {
          ev.preventDefault();
          if (callbacksRef.current.soundOn) playKeySound();
          const next = (typedRef.current + k.toLowerCase()).slice(0, 6);
          typedRef.current = next;
          setTyped(next);
          if (shotBad) setShotBad(false);
          return;
        }
        if (k === "Backspace") {
          ev.preventDefault();
          const next = typedRef.current.slice(0, -1);
          typedRef.current = next;
          setTyped(next);
          if (shotBad) setShotBad(false);
        }
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.sheetOpen, shotBad]);

  const match = useMemo(() => findMatchingDrops(drops, typed), [drops, typed]);
  const activeTarget = useMemo(
    () => (phase === "playing" || phase === "paused" ? pickPriorityHintDrop(drops, match.lockedId) : null),
    [phase, drops, match.lockedId],
  );
  const activeCode = activeTarget?.displayCode ?? "";
  const activeHintOn = Boolean(
    activeTarget && (hintDropId === activeTarget.id || showFirstHint),
  );

  // Notify desktop keyboard highlight only when primitive values change
  useEffect(() => {
    props.onActiveChange?.({
      code: activeCode,
      hintOn: activeHintOn,
      bad: shotBad,
      typed,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCode, activeHintOn, shotBad, typed]);

  const cfg = RAIN_DIFF_CONFIG[diff];
  const normTyped = typed.trim().toLowerCase();
  const missingInBook = useMemo(
    () => missedDrops.filter((m) => !wordbookSet.has(m.ch)).map((m) => m.ch),
    [missedDrops, wordbookSet],
  );

  const hudEl = (
    <div className="rain-hud" data-testid="rain-hud">
      <div className="rain-hearts" data-testid="rain-lives" aria-label={`剩餘生命 ${lives} / ${cfg.maxLives}`}>
        {Array.from({ length: cfg.maxLives }, (_, i) => (
          <span key={i} className={"rain-heart" + (i < lives ? " is-full" : " is-empty")} aria-hidden="true">
            {i < lives ? "♥" : "♡"}
          </span>
        ))}
      </div>

      <div className="rain-stats">
        <span className="rain-stat-pill">
          <span className="rain-stat-label">分</span>
          <strong data-testid="rain-score">{score}</strong>
        </span>
        <span className="rain-stat-pill">
          <span className="rain-stat-label">波</span>
          <strong data-testid="rain-wave">{wave}</strong>
        </span>
        {!isMobile ? (
          <span className="rain-stat-pill">
            <span className="rain-stat-label">擊落</span>
            <strong data-testid="rain-hits">{hits}</strong>
          </span>
        ) : null}
      </div>

      <div className="rain-hud-actions">
        <button
          type="button"
          className={"ui-pill rain-mini-pill" + (showFirstHint ? " is-on" : "")}
          aria-pressed={showFirstHint}
          data-testid="rain-first-hint-toggle"
          onClick={() => {
            setShowFirstHint((v) => !v);
            if (!isMobile && phase === "playing") inputRef.current?.focus();
          }}
        >
          {isMobile ? "首碼" : "首碼提示"}
        </button>
        {phase === "playing" || phase === "paused" ? (
          <button
            type="button"
            className="ui-pill rain-mini-pill"
            data-testid="rain-pause-btn"
            onClick={togglePause}
          >
            {phase === "paused" ? "繼續" : "暫停"}
          </button>
        ) : null}
        {!isMobile && (phase === "playing" || phase === "paused") ? (
          <button
            type="button"
            className="ui-pill rain-mini-pill"
            data-testid="rain-restart-btn"
            onClick={() => startGame(diff)}
          >
            重開
          </button>
        ) : null}
      </div>
    </div>
  );

  const arenaEl = (
    <div
      className={
        "rain-arena" +
        (props.isFever ? " is-fever" : "") +
        (hitFlash ? " is-hit-flash" : "")
      }
      data-testid="rain-arena"
      aria-label="落字雨舞台"
    >
      <div className="rain-lanes" aria-hidden="true">
        {Array.from({ length: RAIN_LANES }, (_, i) => (
          <div key={i} className="rain-lane" />
        ))}
      </div>

      <div className="rain-defense-line" aria-hidden="true" />

      {waveBanner != null ? (
        <div className="rain-wave-banner" data-testid="rain-wave-banner">
          第 {waveBanner} 波！
        </div>
      ) : null}

      {drops.map((d) => {
        const isPrefix = match.prefixIds.has(d.id);
        const isExact = match.exactIds.has(d.id);
        const isLocked = match.lockedId === d.id;
        const isDanger = d.y >= 72;
        const isHinted = hintDropId === d.id;
        const laneLeft = (d.lane + 0.5) * (100 / RAIN_LANES);
        return (
          <div
            key={d.id}
            data-testid="rain-drop"
            data-char={d.ch}
            data-code={d.displayCode}
            data-kind={d.kind}
            data-locked={isLocked ? "true" : "false"}
            data-ready={isExact ? "true" : "false"}
            className={
              "rain-drop" +
              (d.kind === "short" ? " is-short" : d.kind === "weak" ? " is-weak" : "") +
              (isDanger ? " is-danger" : "") +
              (isPrefix ? " is-prefix" : "") +
              (isLocked ? " is-locked" : "") +
              (isExact ? " is-ready" : "")
            }
            style={{
              left: laneLeft + "%",
              top: d.y + "%",
            }}
          >
            {d.kind === "short" ? (
              <span className="rain-drop-badge is-short">簡</span>
            ) : d.kind === "weak" ? (
              <span className="rain-drop-badge is-weak">+♥</span>
            ) : null}
            <span className="rain-drop-char">{d.ch}</span>
            {isHinted ? (
              <span className="rain-drop-hint" data-testid="rain-drop-hint">
                {d.displayCode.toUpperCase()}
                {!isMobile ? " · " + formatCodeRoots(d.displayCode, reps) : ""}
              </span>
            ) : showFirstHint ? (
              <span className="rain-drop-hint is-first">{d.displayCode[0]?.toUpperCase()}…</span>
            ) : isPrefix && normTyped ? (
              <span className="rain-drop-hint is-prefix">{normTyped.toUpperCase()}</span>
            ) : null}
          </div>
        );
      })}

      {bursts.map((b) => (
        <div
          key={b.id}
          className={
            "rain-burst" +
            (b.kind === "short" ? " is-short" : b.kind === "weak" ? " is-weak" : "")
          }
          style={{
            left: (b.lane + 0.5) * (100 / RAIN_LANES) + "%",
            top: Math.max(8, Math.min(92, b.y)) + "%",
          }}
          aria-hidden="true"
        >
          {b.text}
        </div>
      ))}

      {phase === "idle" ? (
        <div className="rain-overlay" data-testid="rain-idle">
          <div className="rain-overlay-card">
            <h2 className="rain-overlay-title">落字雨 · 防線保衛</h2>
            <p className="rain-overlay-desc">
              漢字觸底前輸入字碼並按空白鍵擊落！<br />
              <span className="rain-tag is-short">簡碼流星</span> 高分加成 ·{" "}
              <span className="rain-tag is-weak">+♥ 弱點字</span> 擊落回血
            </p>
            <div className="rain-diff-row" role="group" aria-label="落字雨難度">
              {RAIN_DIFFS.map((d) => (
                <button
                  key={d}
                  type="button"
                  data-testid={"rain-diff-" + d}
                  aria-pressed={diff === d}
                  className={"ui-pill" + (diff === d ? " is-on" : "")}
                  onClick={() => selectDiff(d)}
                >
                  {RAIN_DIFF_CONFIG[d].label}
                </button>
              ))}
            </div>
            {props.rainBest ? (
              <div className="rain-best-pill" data-testid="rain-best-badge">
                🏆 最高 {props.rainBest.score} 分 · 第 {props.rainBest.wave} 波
              </div>
            ) : null}
            <button
              type="button"
              className="ui-btn ui-btn-primary rain-start-btn"
              data-testid="rain-start-btn"
              onClick={() => startGame(diff)}
            >
              開始防衛{!isMobile ? <kbd className="ui-kbd">Enter</kbd> : null}
            </button>
          </div>
        </div>
      ) : null}

      {phase === "paused" ? (
        <div className="rain-overlay" data-testid="rain-paused">
          <div className="rain-overlay-card">
            <h2 className="rain-overlay-title">已暫停</h2>
            <div className="rain-overlay-actions">
              <button
                type="button"
                className="ui-btn ui-btn-primary"
                data-testid="rain-resume-btn"
                onClick={resumeGame}
              >
                繼續遊戲
              </button>
              <button
                type="button"
                className="ui-btn"
                onClick={() => startGame(diff)}
              >
                重新開始
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {phase === "gameover" ? (
        <div className="rain-overlay" data-testid="rain-gameover">
          <div className="rain-overlay-card rain-gameover-card">
            <div className="timed-result-head">
              <h2 className="rain-overlay-title" style={{ margin: 0 }}>防線攻破</h2>
              {isNewBest ? (
                <span className="timed-new-best-badge" data-testid="rain-new-best">
                  🎉 刷新個人紀錄
                </span>
              ) : null}
            </div>

            <div className="rain-result-grid">
              <div className="timed-result-stat">
                <span className="timed-result-label">總分</span>
                <span className="timed-result-val">{score}</span>
              </div>
              <div className="timed-result-stat">
                <span className="timed-result-label">波次</span>
                <span className="timed-result-val">第 {wave} 波</span>
              </div>
              <div className="timed-result-stat">
                <span className="timed-result-label">擊落</span>
                <span className="timed-result-val">{hits} 字</span>
              </div>
              <div className="timed-result-stat">
                <span className="timed-result-label">最高連擊</span>
                <span className="timed-result-val">{roundMaxCombo}</span>
              </div>
            </div>

            {missedDrops.length > 0 ? (
              <div className="rain-miss-panel" data-testid="rain-miss-list">
                <div className="rain-miss-head">
                  <span>本局漏接字（{missedDrops.length}）</span>
                  {props.onAddWordbookMany && missingInBook.length > 1 ? (
                    <button
                      type="button"
                      className="ui-pill rain-mini-pill"
                      onClick={() => props.onAddWordbookMany?.(missingInBook)}
                    >
                      全部加入生字本
                    </button>
                  ) : null}
                </div>
                <div className="rain-miss-items">
                  {missedDrops.map((m) => {
                    const starred = wordbookSet.has(m.ch);
                    return (
                      <div key={m.ch} className="rain-miss-item">
                        <span className="rain-miss-glyph">{m.ch}</span>
                        <span className="rain-miss-code">
                          {m.displayCode.toUpperCase()}
                          {!isMobile ? " · " + formatCodeRoots(m.displayCode, reps) : ""}
                        </span>
                        <span className="rain-miss-actions">
                          {props.onToggleWordbook ? (
                            <button
                              type="button"
                              className={"lookup-star-btn" + (starred ? " is-starred" : "")}
                              onClick={() => props.onToggleWordbook?.(m.ch)}
                            >
                              {starred ? "★ 已收藏" : "☆ 收藏"}
                            </button>
                          ) : null}
                          {props.onLookupChar ? (
                            <button
                              type="button"
                              className="lookup-star-btn"
                              onClick={() => props.onLookupChar?.(m.ch)}
                            >
                              查碼
                            </button>
                          ) : null}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div className="rain-overlay-actions">
              <button
                type="button"
                className="ui-btn ui-btn-primary"
                data-testid="rain-play-again-btn"
                onClick={() => startGame(diff)}
              >
                再玩一局{!isMobile ? <kbd className="ui-kbd">Enter</kbd> : null}
              </button>
              <button
                type="button"
                className="ui-btn"
                onClick={backToIdle}
              >
                切換難度
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );

  if (isMobile) {
    return (
      <div className="rain-stage is-mobile" data-testid="rain-stage" data-phase={phase}>
        {hudEl}
        {arenaEl}
        {phase === "playing" || phase === "paused" ? (
          <>
            <div
              className={"rain-mobile-typed" + (normTyped ? "" : " is-empty") + (shotBad ? " is-bad" : "")}
              data-testid="rain-mobile-typed"
              style={{
                borderColor: shotBad ? theme.text.danger : undefined,
                background: shotBad ? theme.fill.dangerSoft : undefined,
              }}
            >
              {normTyped
                ? normTyped.toUpperCase()
                : activeTarget && showFirstHint
                  ? `提示：${activeTarget.ch} 首碼 ${activeTarget.displayCode[0]?.toUpperCase()}`
                  : "點鍵盤打字碼，按「擊落」"}
            </div>
            <OnScreenKeyboard
              theme={theme}
              reps={reps}
              showRoots={hintDropId != null || showFirstHint}
              disabled={phase !== "playing"}
              submitLabel="擊落"
              skipLabel={typed ? "清空" : "暫停"}
              submitDisabled={phase !== "playing" || normTyped === ""}
              hintDisabled={phase !== "playing" || drops.length === 0}
              onLetter={(k) => {
                if (phaseRef.current !== "playing") return;
                if (soundOn) playKeySound();
                const next = (typedRef.current + k).slice(0, 6);
                typedRef.current = next;
                setTyped(next);
                if (shotBad) setShotBad(false);
              }}
              onDelete={() => {
                if (phaseRef.current !== "playing") return;
                const next = typedRef.current.slice(0, -1);
                typedRef.current = next;
                setTyped(next);
                if (shotBad) setShotBad(false);
              }}
              onHint={revealHint}
              onSkip={() => {
                if (typedRef.current.length > 0) {
                  typedRef.current = "";
                  setTyped("");
                } else {
                  togglePause();
                }
              }}
              onSubmit={() => submitShot(typedRef.current)}
            />
          </>
        ) : null}
      </div>
    );
  }

  return (
    <div className="rain-stage" data-testid="rain-stage" data-phase={phase}>
      {hudEl}
      {arenaEl}
      {phase === "playing" || phase === "paused" ? (
        <div className="rain-controls">
          <input
            ref={inputRef}
            data-testid="rain-input"
            value={typed}
            onChange={(e) => {
              if (phaseRef.current !== "playing") return;
              const next = e.target.value.replace(/[^a-zA-Z]/g, "").toLowerCase().slice(0, 6);
              if (soundOn && next.length > typedRef.current.length) playKeySound();
              typedRef.current = next;
              setTyped(next);
              if (shotBad) setShotBad(false);
            }}
            placeholder="輸入字碼擊落…"
            aria-label="落字雨字碼輸入"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            lang="en"
            inputMode="text"
            maxLength={6}
            className={"code-input rain-input" + (shotBad ? " is-bad" : "")}
            disabled={phase !== "playing"}
          />
          <div className="rain-control-btns">
            <button
              type="button"
              className="ui-btn ui-btn-primary"
              disabled={phase !== "playing"}
              onClick={() => submitShot(typedRef.current)}
            >
              擊落<kbd className="ui-kbd">Space</kbd>
            </button>
            <button
              type="button"
              className="ui-btn"
              disabled={phase !== "playing" || drops.length === 0}
              onClick={() => {
                revealHint();
                inputRef.current?.focus();
              }}
            >
              提示<kbd className="ui-kbd">/</kbd>
            </button>
            <button
              type="button"
              className="ui-btn"
              onClick={togglePause}
            >
              {phase === "paused" ? "繼續" : "暫停"}<kbd className="ui-kbd">Esc</kbd>
            </button>
          </div>
          {hintDropId != null ? (() => {
            const target = drops.find((d) => d.id === hintDropId);
            if (!target) return null;
            return (
              <p
                style={{ ...theme.font.caption, color: theme.text.accent, margin: 0 }}
                data-testid="rain-hint-bar"
              >
                提示「<strong>{target.ch}</strong>」：{target.displayCode.toUpperCase()}（
                {formatCodeRoots(target.displayCode, reps)}）
              </p>
            );
          })() : null}
        </div>
      ) : null}
    </div>
  );
}
