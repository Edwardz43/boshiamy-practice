import { useState, type JSX, type ReactNode } from "react";
import type { GrokTheme } from "./theme";
import {
  localDate,
  type DailyChallengeStore,
  type DailyRunRecord,
  type RainBest,
} from "./historyLogic";
import { FUN_GAME_KEY, type PuzzleCharSource } from "./puzzleLogic";
import DailyChallengeMode from "./DailyChallengeMode";
import CodePuzzleMode from "./CodePuzzleMode";
import CharRainMode from "./CharRainMode";
import { IconGearButton, MobileShell } from "./MobileChrome";
import { BrandMark } from "./ThemePicker";

export type FunGameId = "daily" | "puzzle" | "rain";

const FUN_GAMES: { id: FunGameId; label: string; shortLabel: string }[] = [
  { id: "daily", label: "蝦米日報", shortLabel: "日報" },
  { id: "puzzle", label: "看碼猜字", shortLabel: "猜字" },
  { id: "rain", label: "落字雨", shortLabel: "落字雨" },
];

function loadInitialGame(): FunGameId {
  try {
    const raw = localStorage.getItem(FUN_GAME_KEY);
    if (FUN_GAMES.some((g) => g.id === raw)) return raw as FunGameId;
  } catch {
    /* ignore storage error */
  }
  return "puzzle";
}

function saveGame(id: FunGameId): void {
  try {
    localStorage.setItem(FUN_GAME_KEY, id);
  } catch {
    /* ignore storage error */
  }
}

export default function FunHub(props: {
  theme: GrokTheme;
  isMobile: boolean;
  chars: readonly PuzzleCharSource[];
  reps: Record<string, string>;
  sheetOpen: boolean;
  autoNext?: boolean;
  soundOn?: boolean;
  wordbook?: string[];
  missChars?: Record<string, number>;
  rainBest?: RainBest;
  dailyStore?: DailyChallengeStore;
  onToggleWordbook?: (ch: string) => void;
  onAddWordbookMany?: (chars: string[]) => void;
  onLookupChar?: (ch: string) => void;
  onMiss: (ch: string) => void;
  onAttempt?: (info: { game?: "daily" | "puzzle" | "rain"; ch: string; correct: boolean; ms: number }) => void;
  onRainFinish?: (run: { score: number; wave: number; hits: number }) => boolean;
  onDailyFinish?: (run: DailyRunRecord) => {
    recorded: boolean;
    alreadyDone: boolean;
    streak: number;
    bestStreak: number;
    isNewBestStreak: boolean;
  };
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
  const [activeGame, setActiveGame] = useState<FunGameId>(loadInitialGame);

  function selectGame(id: FunGameId): void {
    setActiveGame(id);
    saveGame(id);
  }

  const todayDailyDone = Boolean(props.dailyStore?.runs[localDate()]);

  const showHubBar = !isMobile || FUN_GAMES.length > 1;
  const hubBar = showHubBar ? (
    <div className="fun-hub-bar" data-testid="fun-hub-bar" role="tablist" aria-label="趣味館遊戲">
      <div className="fun-hub-tabs">
        {FUN_GAMES.map((g) => {
          const on = activeGame === g.id;
          return (
            <button
              key={g.id}
              type="button"
              role="tab"
              aria-selected={on}
              data-testid={"fun-game-" + g.id}
              className={"ui-pill fun-hub-tab" + (on ? " is-on" : "")}
              onClick={() => selectGame(g.id)}
            >
              <span>{isMobile ? g.shortLabel : g.label}</span>
              {g.id === "daily" && !todayDailyDone ? (
                <span
                  className="fun-hub-dot"
                  data-testid="daily-unread-dot"
                  aria-label="今日尚未完成"
                />
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  ) : null;

  const gameContent =
    activeGame === "daily" ? (
      <DailyChallengeMode
        theme={theme}
        isMobile={isMobile}
        chars={props.chars}
        reps={props.reps}
        sheetOpen={props.sheetOpen}
        soundOn={props.soundOn}
        wordbook={props.wordbook}
        missChars={props.missChars}
        dailyStore={props.dailyStore}
        onToggleWordbook={props.onToggleWordbook}
        onAddWordbookMany={props.onAddWordbookMany}
        onLookupChar={props.onLookupChar}
        onMiss={props.onMiss}
        onAttempt={(info) => props.onAttempt?.({ game: "daily", ...info })}
        onDailyFinish={props.onDailyFinish}
        onActiveChange={props.onActiveChange}
      />
    ) : activeGame === "rain" ? (
      <CharRainMode
        theme={theme}
        isMobile={isMobile}
        chars={props.chars}
        reps={props.reps}
        sheetOpen={props.sheetOpen}
        soundOn={props.soundOn}
        wordbook={props.wordbook}
        missChars={props.missChars}
        rainBest={props.rainBest}
        isFever={props.isFever}
        onToggleWordbook={props.onToggleWordbook}
        onAddWordbookMany={props.onAddWordbookMany}
        onLookupChar={props.onLookupChar}
        onMiss={props.onMiss}
        onAttempt={(info) => props.onAttempt?.({ game: "rain", ...info })}
        onRainFinish={props.onRainFinish}
        onActiveChange={props.onActiveChange}
      />
    ) : (
      <CodePuzzleMode
        theme={theme}
        isMobile={isMobile}
        chars={props.chars}
        reps={props.reps}
        sheetOpen={props.sheetOpen}
        autoNext={props.autoNext}
        soundOn={props.soundOn}
        wordbook={props.wordbook}
        missChars={props.missChars}
        onToggleWordbook={props.onToggleWordbook}
        onLookupChar={props.onLookupChar}
        onMiss={props.onMiss}
        onAttempt={(info) => props.onAttempt?.({ game: "puzzle", ...info })}
        onActiveChange={props.onActiveChange}
      />
    );

  if (isMobile) {
    return (
      <MobileShell
        theme={theme}
        header={
          <header className="mobile-header">
            <div className="mobile-header-text">
              <div className="mobile-brand-row">
                <BrandMark size={26} />
                <span style={{ ...theme.font.heading3, fontWeight: theme.weight.semibold }}>趣味館</span>
              </div>
            </div>
            {props.mobileRpgCapsule}
            <IconGearButton theme={theme} onClick={props.onOpenSettings} />
          </header>
        }
        modeStrip={props.mobileModeStrip}
        todayBar={props.mobileTodayBar}
        comboHud={props.mobileComboHud}
        isFever={props.isFever}
        stage={
          <div className="fun-hub-mobile-body" data-testid="fun-hub">
            {hubBar}
            {gameContent}
          </div>
        }
        sheets={props.mobileSheets}
      />
    );
  }

  return (
    <section className="stage-card fun-hub-card" data-testid="fun-hub">
      {hubBar}
      {gameContent}
    </section>
  );
}
