import { useCallback, useRef, useState, type JSX, type PointerEvent } from "react";
import type { GrokTheme } from "./theme";
import { triggerHaptic } from "./haptics";

const ROWS: string[][] = [
  ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
  ["a", "s", "d", "f", "g", "h", "j", "k", "l"],
  ["z", "x", "c", "v", "b", "n", "m"],
];

function up(code: string): string {
  return code.toUpperCase();
}

type KeyProps = {
  letter: string;
  roots?: string;
  showRoots: boolean;
  disabled?: boolean;
  hapticOn?: boolean;
  onPress: (letter: string) => void;
};

function LetterKey(props: KeyProps): JSX.Element {
  const [pressed, setPressed] = useState(false);
  const armed = useRef(false);

  const release = useCallback(
    (commit: boolean) => {
      if (!armed.current) return;
      armed.current = false;
      setPressed(false);
      if (commit && !props.disabled) props.onPress(props.letter);
    },
    [props],
  );

  function onPointerDown(e: PointerEvent<HTMLButtonElement>): void {
    if (props.disabled) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    armed.current = true;
    setPressed(true);
    triggerHaptic("key", props.hapticOn);
  }

  function onPointerUp(e: PointerEvent<HTMLButtonElement>): void {
    const rect = e.currentTarget.getBoundingClientRect();
    const inside =
      e.clientX >= rect.left &&
      e.clientX <= rect.right &&
      e.clientY >= rect.top &&
      e.clientY <= rect.bottom;
    release(inside);
  }

  return (
    <button
      type="button"
      className={"os-key" + (pressed ? " is-pressed" : "") + (props.showRoots ? " has-roots" : "")}
      disabled={props.disabled}
      aria-label={props.letter}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => release(false)}
    >
      {pressed ? (
        <span className="os-key-pop" aria-hidden="true">
          <span className="os-key-pop-letter">{up(props.letter)}</span>
          {props.showRoots && props.roots ? (
            <span className="os-key-pop-roots">{props.roots}</span>
          ) : null}
        </span>
      ) : null}
      <span className="os-key-letter">{up(props.letter)}</span>
      {props.showRoots && props.roots ? <span className="os-key-roots">{props.roots}</span> : null}
    </button>
  );
}

export function OnScreenKeyboard(props: {
  theme: GrokTheme;
  reps: Record<string, string>;
  showRoots: boolean;
  collapsible?: boolean;
  disabled?: boolean;
  hapticOn?: boolean;
  submitLabel: string;
  skipLabel?: string;
  submitDisabled?: boolean;
  hintDisabled?: boolean;
  onLetter: (letter: string) => void;
  onDelete: () => void;
  onHint: () => void;
  onSkip: () => void;
  onSubmit: () => void;
}): JSX.Element {
  void props.theme;
  const [expanded, setExpanded] = useState(false);
  const showKeys = !props.collapsible || expanded;

  return (
    <div
      className={"os-kb" + (showKeys ? "" : " is-collapsed")}
      role="group"
      aria-label="字根鍵盤"
      data-testid="os-kb"
    >
      {showKeys
        ? ROWS.map((row, i) => (
            <div key={i} className={"os-row os-row-" + i}>
              {row.map((k) => (
                <LetterKey
                  key={k}
                  letter={k}
                  roots={(props.reps[k] ?? "").replace(/\s+/g, "")}
                  showRoots={props.showRoots}
                  disabled={props.disabled}
                  hapticOn={props.hapticOn}
                  onPress={props.onLetter}
                />
              ))}
            </div>
          ))
        : null}
      <div className="os-actions">
        {props.collapsible ? (
          <button
            type="button"
            className={"os-action os-kb-toggle" + (expanded ? " is-on" : "")}
            data-testid="os-kb-toggle"
            aria-expanded={expanded}
            aria-label={expanded ? "收起虛擬鍵盤" : "顯示虛擬鍵盤"}
            title={expanded ? "收起虛擬鍵盤" : "顯示虛擬鍵盤"}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? "⌨ 收起" : "⌨ 鍵盤"}
          </button>
        ) : null}
        {showKeys ? (
          <ActionKey label="刪除" onPress={props.onDelete} disabled={props.disabled} hapticOn={props.hapticOn} />
        ) : null}
        <ActionKey label="提示" onPress={props.onHint} disabled={props.hintDisabled} hapticOn={props.hapticOn} />
        <ActionKey label={props.skipLabel ?? "跳過"} onPress={props.onSkip} hapticOn={props.hapticOn} />
        <ActionKey
          label={props.submitLabel}
          onPress={props.onSubmit}
          disabled={props.submitDisabled}
          hapticOn={props.hapticOn}
          primary
        />
      </div>
    </div>
  );
}

function ActionKey(props: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  hapticOn?: boolean;
  primary?: boolean;
}): JSX.Element {
  const [pressed, setPressed] = useState(false);

  function onPointerDown(e: PointerEvent<HTMLButtonElement>): void {
    if (props.disabled) return;
    e.preventDefault();
    setPressed(true);
    triggerHaptic("key", props.hapticOn);
  }
  return (
    <button
      type="button"
      className={"os-action" + (props.primary ? " is-primary" : "") + (pressed ? " is-pressed" : "")}
      disabled={props.disabled}
      onPointerDown={onPointerDown}
      onPointerUp={() => setPressed(false)}
      onPointerCancel={() => setPressed(false)}
      onPointerLeave={() => setPressed(false)}
      onClick={() => {
        if (!props.disabled) props.onPress();
      }}
    >
      {props.label}
    </button>
  );
}
