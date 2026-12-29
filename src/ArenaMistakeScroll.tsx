// Native <dialog> Mistake Review Scroll for 蝦米無雙 3D.
// Zero <input>/<textarea> across desktop & mobile; pauses battle without unmounting the 3D stage.

import { useEffect, useId, useMemo, useRef, useState, type JSX } from "react";
import type { Table } from "./articleText";
import type { Variants } from "./lookupLogic";
import { loadTable, loadVariants } from "./tableLoader";
import { getSimplifiedHints } from "./simplifiedLogic";
import { KeycapBreakdown } from "./KeycapBreakdown";
import { SimpHintBar } from "./SimpHintBar";
import type { ArenaSkin, ArenaTrack } from "./arenaLogic";
import {
  countUnresolvedMistakes,
  primaryAndAltCodeOfMistake,
  type ArenaMistakeItem,
  type ArenaMistakeReason,
} from "./arenaMistakeLogic";

export type MistakeScrollTab = "session" | "recent";

const TRACK_LABELS: Record<ArenaTrack, string> = {
  roots: "字根",
  chars: "常用字",
  short: "簡碼",
  phrases: "詞彙",
  weak: "弱點",
  raid: "副本",
};

const REASON_LABELS: Record<ArenaMistakeReason, string> = {
  wrong: "打錯",
  timeout: "逾時",
  skip: "略過",
};

function contextTagOf(m: ArenaMistakeItem): string | null {
  if (m.phraseText) return `詞彙「${m.phraseText}」`;
  if (m.isBossUlt) return "👑 魔王題";
  if (m.isShort) return "⚡ 簡碼題";
  return null;
}

export function ArenaMistakeScroll(props: {
  open: boolean;
  skin: ArenaSkin;
  activeTab: MistakeScrollTab;
  onTabChange: (tab: MistakeScrollTab) => void;
  sessionMistakes: readonly ArenaMistakeItem[];
  recentMistakes: readonly ArenaMistakeItem[];
  reps: Record<string, string>;
  wordbook: readonly string[];
  onClose: () => void;
  onStartRevenge: (source: MistakeScrollTab) => void;
  onRemoveMistake: (id: string, source: MistakeScrollTab) => void;
  onClearResolved: (source: MistakeScrollTab) => void;
  onClearRecentAll: () => void;
  onToggleWordbook?: (ch: string) => void;
  onAddWordbookMany?: (chars: string[]) => void;
  onLookupChar?: (ch: string) => void;
}): JSX.Element {
  const {
    open,
    skin,
    activeTab,
    onTabChange,
    sessionMistakes,
    recentMistakes,
    reps,
    wordbook,
    onClose,
    onStartRevenge,
    onRemoveMistake,
    onClearResolved,
    onClearRecentAll,
    onToggleWordbook,
    onAddWordbookMany,
    onLookupChar,
  } = props;

  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const openRef = useRef(open);
  openRef.current = open;
  const titleId = useId();
  const sessionTabId = useId();
  const recentTabId = useId();

  const [table, setTable] = useState<Table | null>(null);
  const [variants, setVariants] = useState<Variants | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const wordbookSet = useMemo(() => new Set(wordbook), [wordbook]);

  // Sync native <dialog> showModal() / close() lifecycle
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      setConfirmClearAll(false);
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

  // Reset confirmation when switching tabs
  useEffect(() => {
    setConfirmClearAll(false);
  }, [activeTab]);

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

  // Lazy-load full code table & OpenCC variants when the scroll opens
  useEffect(() => {
    if (!open || (table && variants)) return;
    let alive = true;
    Promise.all([
      table ? Promise.resolve(table) : loadTable().catch(() => null),
      variants ? Promise.resolve(variants) : loadVariants().catch(() => null),
    ]).then(([tbl, vars]) => {
      if (!alive) return;
      if (tbl) setTable(tbl);
      if (vars) setVariants(vars);
    });
    return () => {
      alive = false;
    };
  }, [open, table, variants]);

  const items = activeTab === "session" ? sessionMistakes : recentMistakes;
  const sessionUnresolved = useMemo(() => countUnresolvedMistakes(sessionMistakes), [sessionMistakes]);
  const recentUnresolved = useMemo(() => countUnresolvedMistakes(recentMistakes), [recentMistakes]);
  const activeUnresolved = activeTab === "session" ? sessionUnresolved : recentUnresolved;
  const activeResolvedCount = items.length - activeUnresolved;

  const missingWordbookChars = useMemo(() => {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const m of items) {
      if (!m.sourceChar || seen.has(m.sourceChar) || wordbookSet.has(m.sourceChar)) continue;
      seen.add(m.sourceChar);
      out.push(m.sourceChar);
    }
    return out;
  }, [items, wordbookSet]);

  const handleLookupClick = (ch: string) => {
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    onClose();
    onLookupChar?.(ch);
  };

  const handleStartRevengeClick = () => {
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    onStartRevenge(activeTab);
  };

  const dialogClosedByAttr = { closedby: "any" } as Record<string, string>;

  return (
    <dialog
      ref={dialogRef}
      {...dialogClosedByAttr}
      aria-labelledby={titleId}
      className={`arena3d-mistake-dialog ${skin === "fantasy" ? "is-fantasy" : "is-mecha"}`}
      data-testid="arena3d-mistake-dialog"
    >
      <div className="arena3d-scroll-inner">
        <header className="arena3d-scroll-head">
          <div className="arena3d-scroll-title-wrap">
            <h1 id={titleId} className="arena3d-scroll-title">
              📜 錯題卷軸
            </h1>
            <span className="arena3d-scroll-sub">
              {activeUnresolved > 0 ? `待復仇 ${activeUnresolved} 題` : items.length > 0 ? "本頁錯題皆已復仇" : "戰鬥不打斷 · 隨時檢討"}
            </span>
          </div>
          <button
            type="button"
            className="arena3d-scroll-close"
            data-testid="arena3d-mistake-close-btn"
            aria-label="關閉錯題卷軸"
            onClick={() => dialogRef.current?.close()}
          >
            ✕
          </button>
        </header>

        <div className="arena3d-scroll-tabs" role="tablist" aria-label="錯題範圍">
          <button
            id={sessionTabId}
            type="button"
            role="tab"
            aria-selected={activeTab === "session"}
            data-testid="arena3d-mistake-tab-session"
            className="arena3d-scroll-tab"
            onClick={() => onTabChange("session")}
          >
            <span>本局錯題</span>
            <span className={"arena3d-scroll-tab-count" + (sessionUnresolved > 0 ? " is-hot" : "")}>
              {sessionMistakes.length}
            </span>
          </button>
          <button
            id={recentTabId}
            type="button"
            role="tab"
            aria-selected={activeTab === "recent"}
            data-testid="arena3d-mistake-tab-recent"
            className="arena3d-scroll-tab"
            onClick={() => onTabChange("recent")}
          >
            <span>近期錯題</span>
            <span className={"arena3d-scroll-tab-count" + (recentUnresolved > 0 ? " is-hot" : "")}>
              {recentMistakes.length}
            </span>
          </button>
        </div>

        <div
          role="tabpanel"
          aria-labelledby={activeTab === "session" ? sessionTabId : recentTabId}
          className="arena3d-scroll-panel"
        >
          {items.length > 0 ? (
            <div className="arena3d-scroll-actions">
              <button
                type="button"
                className="arena3d-primary-btn arena3d-revenge-launch-btn"
                data-testid="arena3d-revenge-start-btn"
                onClick={handleStartRevengeClick}
                autoFocus
              >
                {activeUnresolved > 0
                  ? `⚔️ 錯題復仇戰（${activeUnresolved} 題）`
                  : `⚔️ 全部再練一次（${items.length} 題）`}
              </button>
              <div className="arena3d-scroll-secondary-actions">
                {onAddWordbookMany && missingWordbookChars.length > 0 ? (
                  <button
                    type="button"
                    className="arena3d-scroll-chip-btn"
                    data-testid="arena3d-mistake-add-all-wb"
                    onClick={() => onAddWordbookMany(missingWordbookChars)}
                  >
                    ★ 全部加入生字本（{missingWordbookChars.length}）
                  </button>
                ) : null}
                {activeResolvedCount > 0 ? (
                  <button
                    type="button"
                    className="arena3d-scroll-chip-btn"
                    data-testid="arena3d-mistake-clear-resolved"
                    onClick={() => onClearResolved(activeTab)}
                  >
                    清除已復仇（{activeResolvedCount}）
                  </button>
                ) : null}
                {activeTab === "recent" ? (
                  confirmClearAll ? (
                    <span className="arena3d-confirm-group">
                      <button
                        type="button"
                        className="arena3d-scroll-chip-btn is-danger"
                        data-testid="arena3d-mistake-clear-confirm"
                        onClick={() => {
                          onClearRecentAll();
                          setConfirmClearAll(false);
                        }}
                      >
                        確定清空？
                      </button>
                      <button
                        type="button"
                        className="arena3d-scroll-chip-btn"
                        onClick={() => setConfirmClearAll(false)}
                      >
                        取消
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="arena3d-scroll-chip-btn is-muted"
                      data-testid="arena3d-mistake-clear-all"
                      onClick={() => setConfirmClearAll(true)}
                    >
                      清空近期
                    </button>
                  )
                ) : null}
              </div>
            </div>
          ) : null}

          <div className="arena3d-scroll-list">
            {items.length === 0 ? (
              <div className="arena3d-scroll-empty" data-testid="arena3d-mistake-empty">
                <span className="arena3d-scroll-empty-icon" aria-hidden="true">
                  {activeTab === "session" ? "🛡️" : "✨"}
                </span>
                <p>
                  {activeTab === "session"
                    ? "本局目前零失誤！繼續保持連斬節奏。"
                    : "目前沒有近期錯題紀錄。答錯、逾時或略過的題目都會自動收錄於此。"}
                </p>
                {activeTab === "session" && recentMistakes.length > 0 ? (
                  <button
                    type="button"
                    className="arena3d-ghost-btn"
                    onClick={() => onTabChange("recent")}
                  >
                    查看近期錯題（{recentMistakes.length}）
                  </button>
                ) : null}
              </div>
            ) : (
              items.map((m) => {
                const pair = primaryAndAltCodeOfMistake(m);
                const ctxTag = contextTagOf(m);
                const isStarred = Boolean(m.sourceChar && wordbookSet.has(m.sourceChar));
                const simpHints = m.sourceChar ? getSimplifiedHints(m.sourceChar, table, variants) : [];
                const shownCodes = [pair.primary, ...(pair.alt ? [pair.alt] : [])];
                return (
                  <article
                    key={m.id}
                    className={"arena3d-mistake-card" + (m.resolved ? " is-resolved" : "")}
                    data-testid="arena3d-mistake-item"
                    data-mistake-id={m.id}
                    data-resolved={m.resolved ? "true" : "false"}
                  >
                    <div className="arena3d-mistake-card-head">
                      <div className="arena3d-mistake-glyph-box">
                        <span className="arena3d-mistake-glyph">{m.prompt}</span>
                        <div className="arena3d-mistake-meta">
                          <span className="arena3d-mtag is-track">{TRACK_LABELS[m.track]}</span>
                          {ctxTag ? <span className="arena3d-mtag is-ctx">{ctxTag}</span> : null}
                          <span className={`arena3d-mtag is-reason is-${m.lastReason}`}>
                            {REASON_LABELS[m.lastReason]}
                          </span>
                          {m.missCount > 1 ? (
                            <span className="arena3d-mtag is-count">錯 {m.missCount} 次</span>
                          ) : null}
                          {m.resolved ? (
                            <span className="arena3d-mtag is-resolved">✓ 已復仇</span>
                          ) : null}
                        </div>
                      </div>
                      <div className="arena3d-mistake-item-actions">
                        {m.sourceChar && onToggleWordbook ? (
                          <button
                            type="button"
                            className={"arena3d-maction-btn" + (isStarred ? " is-starred" : "")}
                            data-testid="arena3d-mistake-wb-btn"
                            aria-pressed={isStarred}
                            onClick={() => onToggleWordbook(m.sourceChar!)}
                          >
                            {isStarred ? "★ 已收藏" : "☆ 生字本"}
                          </button>
                        ) : null}
                        {m.sourceChar && onLookupChar ? (
                          <button
                            type="button"
                            className="arena3d-maction-btn"
                            data-testid="arena3d-mistake-lookup-btn"
                            onClick={() => handleLookupClick(m.sourceChar!)}
                          >
                            🔍 查碼
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="arena3d-maction-btn is-subtle"
                          data-testid="arena3d-mistake-remove-btn"
                          aria-label={`移出 ${m.prompt}`}
                          onClick={() => onRemoveMistake(m.id, activeTab)}
                        >
                          ✓ 移出
                        </button>
                      </div>
                    </div>

                    <div className="arena3d-mistake-detail">
                      <KeycapBreakdown
                        compact
                        verdict="bad"
                        code={pair.primary}
                        label={pair.primaryLabel}
                        altCode={pair.alt}
                        altLabel={pair.altLabel}
                        typedCode={m.lastTyped || undefined}
                        reps={reps}
                      />

                      {m.track === "roots" && m.hintText ? (
                        <div className="arena3d-mistake-note">
                          <span className="arena3d-mistake-note-badge">記憶提示</span>
                          <span>{m.hintText}</span>
                        </div>
                      ) : null}

                      {m.selectCodes && m.selectCodes.length > 0 ? (
                        <div className="arena3d-mistake-select-row">
                          <span className="arena3d-mistake-note-badge">需選字碼</span>
                          <span className="arena3d-mistake-select-codes">
                            {m.selectCodes.map((c) => c.toUpperCase()).join("／")}
                          </span>
                        </div>
                      ) : null}

                      {simpHints.length > 0 ? (
                        <SimpHintBar
                          compact
                          hints={simpHints}
                          reps={reps}
                          shownCodes={shownCodes}
                        />
                      ) : null}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}
