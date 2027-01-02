import { useCallback, useEffect, useRef, useState, type JSX, type PointerEvent } from "react";
import type { GrokTheme } from "./theme";
import { triggerHaptic } from "./haptics";

const ROWS: string[][] = [
  ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
  ["a", "s", "d", "f", "g", "h", "j", "k", "l"],
  ["z", "x", "c", "v", "b", "n", "m"],
];

const KEY_FLASH_MS = 85;
const CLICK_SUPPRESS_MS = 400;
const GAP_SNAP_PX = 18;

function up(code: string): string {
  return code.toUpperCase();
}

type RegisterTrigger = (id: string, fn: (() => void) | null) => void;

type KeyProps = {
  letter: string;
  roots?: string;
  showRoots: boolean;
  weakLevel?: 1 | 2;
  disabled?: boolean;
  hapticOn?: boolean;
  onPress: (letter: string) => void;
  registerTrigger?: RegisterTrigger;
};

function useImmediatePress(params: {
  disabled?: boolean;
  hapticOn?: boolean;
  immediate?: boolean;
  onFire: () => void;
  triggerId?: string;
  registerTrigger?: RegisterTrigger;
}) {
  const [pressed, setPressed] = useState(false);
  const flashTimerRef = useRef<number | null>(null);
  const suppressClickRef = useRef(false);
  const suppressTimerRef = useRef<number | null>(null);
  const feedbackSentRef = useRef(false);
  const latestRef = useRef(params);
  latestRef.current = params;

  useEffect(() => {
    return () => {
      if (flashTimerRef.current != null) window.clearTimeout(flashTimerRef.current);
      if (suppressTimerRef.current != null) window.clearTimeout(suppressTimerRef.current);
    };
  }, []);

  const flash = useCallback(() => {
    setPressed(true);
    if (flashTimerRef.current != null) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => {
      setPressed(false);
      flashTimerRef.current = null;
    }, KEY_FLASH_MS);
  }, []);

  const trigger = useCallback(() => {
    const cur = latestRef.current;
    if (cur.disabled) return;
    flash();
    triggerHaptic("key", cur.hapticOn);
    cur.onFire();
  }, [flash]);

  useEffect(() => {
    if (!params.triggerId || !params.registerTrigger) return;
    params.registerTrigger(params.triggerId, trigger);
    return () => {
      params.registerTrigger?.(params.triggerId!, null);
    };
  }, [params.triggerId, params.registerTrigger, trigger]);

  const onPointerDown = useCallback(
    (e: PointerEvent<HTMLButtonElement>) => {
      const cur = latestRef.current;
      if (cur.disabled) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;

      if (cur.immediate === false) {
        // Bottom-row actions give immediate visual/haptic feedback and commit on terminal click (zero ghost-clicks)
        feedbackSentRef.current = true;
        flash();
        triggerHaptic("key", cur.hapticOn);
        return;
      }

      e.preventDefault();
      if (e.pointerType === "touch") {
        // Guard against ghost-clicks on newly mounted overlays if React unmounts this key before touchend
        e.currentTarget.addEventListener(
          "touchend",
          (te) => {
            if (te.cancelable) te.preventDefault();
          },
          { once: true, passive: false },
        );
      }
      suppressClickRef.current = true;
      if (suppressTimerRef.current != null) window.clearTimeout(suppressTimerRef.current);
      suppressTimerRef.current = window.setTimeout(() => {
        suppressClickRef.current = false;
        suppressTimerRef.current = null;
      }, CLICK_SUPPRESS_MS);
      trigger();
    },
    [flash, trigger],
  );

  const onClick = useCallback(() => {
    const cur = latestRef.current;
    if (cur.immediate === false) {
      if (cur.disabled) {
        feedbackSentRef.current = false;
        return;
      }
      if (!feedbackSentRef.current) {
        flash();
        triggerHaptic("key", cur.hapticOn);
      }
      feedbackSentRef.current = false;
      cur.onFire();
      return;
    }

    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      if (suppressTimerRef.current != null) {
        window.clearTimeout(suppressTimerRef.current);
        suppressTimerRef.current = null;
      }
      return;
    }
    if (cur.disabled) return;
    flash();
    triggerHaptic("key", cur.hapticOn);
    cur.onFire();
  }, [flash]);

  return { pressed, onPointerDown, onClick };
}

function LetterKey(props: KeyProps): JSX.Element {
  const fire = useCallback(() => props.onPress(props.letter), [props.onPress, props.letter]);
  const { pressed, onPointerDown, onClick } = useImmediatePress({
    disabled: props.disabled,
    hapticOn: props.hapticOn,
    onFire: fire,
    triggerId: props.letter,
    registerTrigger: props.registerTrigger,
  });
  const weakClass = props.weakLevel === 2 ? " is-weak-2" : props.weakLevel === 1 ? " is-weak-1" : "";

  return (
    <button
      type="button"
      className={"os-key" + (pressed ? " is-pressed" : "") + (props.showRoots ? " has-roots" : "") + weakClass}
      disabled={props.disabled}
      aria-label={props.letter}
      data-os-trigger={props.letter}
      data-weak-level={props.weakLevel ?? undefined}
      onPointerDown={onPointerDown}
      onClick={onClick}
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
  weakKeyLevels?: Record<string, 1 | 2>;
  showWeakGlow?: boolean;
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
  const rowsRef = useRef<HTMLDivElement | null>(null);
  const triggerMapRef = useRef<Map<string, () => void>>(new Map());

  const registerTrigger = useCallback<RegisterTrigger>((id, fn) => {
    if (fn) triggerMapRef.current.set(id, fn);
    else triggerMapRef.current.delete(id);
  }, []);

  // Gap-snapping: tapping narrow gaps between keys triggers the nearest enabled key within 18px
  const onRowsPointerDown = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      if (props.disabled) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("button")) return;
      const container = rowsRef.current;
      if (!container) return;
      e.preventDefault();
      const x = e.clientX;
      const y = e.clientY;
      let bestId: string | null = null;
      let bestDist = GAP_SNAP_PX;
      const btns = container.querySelectorAll<HTMLButtonElement>("button[data-os-trigger]:not(:disabled)");
      for (const btn of btns) {
        const r = btn.getBoundingClientRect();
        const dx = Math.max(r.left - x, 0, x - r.right);
        const dy = Math.max(r.top - y, 0, y - r.bottom);
        const dist = Math.hypot(dx, dy);
        if (dist <= bestDist) {
          bestDist = dist;
          bestId = btn.dataset.osTrigger ?? null;
        }
      }
      if (bestId) triggerMapRef.current.get(bestId)?.();
    },
    [props.disabled],
  );

  return (
    <div
      className={"os-kb" + (showKeys ? "" : " is-collapsed")}
      role="group"
      aria-label="字根鍵盤"
      data-testid="os-kb"
    >
      {showKeys ? (
        <div className="os-rows" ref={rowsRef} onPointerDown={onRowsPointerDown}>
          {ROWS.map((row, i) => (
            <div key={i} className={"os-row os-row-" + i}>
              {i === 2 ? <span className="os-row-spacer" aria-hidden="true" /> : null}
              {row.map((k) => (
                <LetterKey
                  key={k}
                  letter={k}
                  roots={(props.reps[k] ?? "").replace(/\s+/g, "")}
                  showRoots={props.showRoots}
                  weakLevel={props.showWeakGlow ? props.weakKeyLevels?.[k] : undefined}
                  disabled={props.disabled}
                  hapticOn={props.hapticOn}
                  onPress={props.onLetter}
                  registerTrigger={registerTrigger}
                />
              ))}
              {i === 2 ? (
                <ActionKey
                  label="⌫"
                  ariaLabel="刪除"
                  triggerId="__del__"
                  className="os-key-back"
                  immediate
                  onPress={props.onDelete}
                  disabled={props.disabled}
                  hapticOn={props.hapticOn}
                  registerTrigger={registerTrigger}
                />
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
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
        <ActionKey
          label="提示"
          className="os-action-side"
          onPress={props.onHint}
          disabled={props.hintDisabled}
          hapticOn={props.hapticOn}
        />
        <ActionKey
          label={props.submitLabel}
          className={showKeys ? "os-action-space" : undefined}
          onPress={props.onSubmit}
          disabled={props.submitDisabled}
          hapticOn={props.hapticOn}
          primary
        />
        <ActionKey
          label={props.skipLabel ?? "跳過"}
          className="os-action-side"
          onPress={props.onSkip}
          hapticOn={props.hapticOn}
        />
      </div>
    </div>
  );
}

function ActionKey(props: {
  label: string;
  ariaLabel?: string;
  className?: string;
  triggerId?: string;
  registerTrigger?: RegisterTrigger;
  immediate?: boolean;
  onPress: () => void;
  disabled?: boolean;
  hapticOn?: boolean;
  primary?: boolean;
}): JSX.Element {
  const { pressed, onPointerDown, onClick } = useImmediatePress({
    disabled: props.disabled,
    hapticOn: props.hapticOn,
    immediate: props.immediate ?? false,
    onFire: props.onPress,
    triggerId: props.triggerId,
    registerTrigger: props.registerTrigger,
  });

  return (
    <button
      type="button"
      className={
        "os-action" +
        (props.primary ? " is-primary" : "") +
        (props.className ? " " + props.className : "") +
        (pressed ? " is-pressed" : "")
      }
      disabled={props.disabled}
      aria-label={props.ariaLabel}
      data-os-trigger={props.triggerId}
      onPointerDown={onPointerDown}
      onClick={onClick}
    >
      {props.label}
    </button>
  );
}
