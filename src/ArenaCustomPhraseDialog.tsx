// Native <dialog> Custom Phrase Bank Manager (自訂詞庫) for 蝦米無雙 3D.
// Pauses 3D battle without unmounting stage; strictly ZERO <input>/<textarea> on mobile.

import { useEffect, useId, useMemo, useRef, useState, type JSX } from "react";
import type { Table } from "./articleText";
import {
  CUSTOM_PHRASE_PRESETS,
  MAX_CUSTOM_PHRASES,
  mergeCustomPhrases,
  parseCustomPhraseInput,
} from "./phraseLogic";

export function ArenaCustomPhraseDialog(props: {
  open: boolean;
  isMobile: boolean;
  phrases: string[];
  table: Table | null;
  onUpdate: (next: string[]) => void;
  onClose: () => void;
}): JSX.Element {
  const { open, isMobile, phrases, table, onUpdate, onClose } = props;
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const parsed = useMemo(() => parseCustomPhraseInput(draft, table), [draft, table]);

  // Sync native <dialog> lifecycle
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      setNotice(null);
      setConfirmClear(false);
      if (!dialog.open) {
        if (typeof dialog.showModal === "function") dialog.showModal();
        else dialog.setAttribute("open", "");
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Handle close event + reset returnValue + closedby fallback for Safari
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => {
      dialog.returnValue = "";
      onClose();
    };
    dialog.addEventListener("close", handleClose);

    const hasClosedBy = "closedBy" in HTMLDialogElement.prototype;
    let cleanupOutside: (() => void) | undefined;
    if (!hasClosedBy) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      const onDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e) && dialog.open) dialog.close();
        pressedOutside = false;
      };
      dialog.addEventListener("pointerdown", onDown);
      dialog.addEventListener("pointerup", onUp);
      cleanupOutside = () => {
        dialog.removeEventListener("pointerdown", onDown);
        dialog.removeEventListener("pointerup", onUp);
      };
    }

    return () => {
      dialog.removeEventListener("close", handleClose);
      cleanupOutside?.();
    };
  }, [onClose]);

  function addRawText(raw: string): void {
    const res = parseCustomPhraseInput(raw, table);
    if (res.valid.length === 0) {
      const reasons: string[] = [];
      if (res.invalid.length > 0) reasons.push(`格式不符 ${res.invalid.length} 筆（需 2–8 字繁簡中文字）`);
      if (res.unsupported.length > 0) reasons.push(`字碼表缺字 ${res.unsupported.length} 筆`);
      setNotice({ text: reasons.length ? reasons.join("、") : "沒有找到可新增的詞彙。", tone: "err" });
      return;
    }
    const merged = mergeCustomPhrases(phrases, res.valid);
    const addedCount = merged.length - phrases.length;
    onUpdate(merged);
    const extra: string[] = [];
    if (res.invalid.length > 0) extra.push(`略過格式不符 ${res.invalid.length}`);
    if (res.unsupported.length > 0) extra.push(`缺字 ${res.unsupported.length}`);
    setNotice({
      text: `已新增 ${addedCount} 個詞彙（目前 ${merged.length}/${MAX_CUSTOM_PHRASES}）${extra.length ? "；" + extra.join("、") : ""}`,
      tone: "ok",
    });
    setDraft("");
  }

  async function handleClipboardImport(): Promise<void> {
    if (!navigator.clipboard || typeof navigator.clipboard.readText !== "function") {
      setNotice({ text: "此瀏覽器未開放讀取剪貼簿，可改用下方精選詞包。", tone: "err" });
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setNotice({ text: "剪貼簿目前是空的。", tone: "err" });
        return;
      }
      addRawText(text);
    } catch {
      setNotice({ text: "未授權讀取剪貼簿，可先點選下方精選詞包。", tone: "err" });
    }
  }

  function handlePreset(label: string, list: readonly string[]): void {
    const merged = mergeCustomPhrases(phrases, list);
    const added = merged.length - phrases.length;
    onUpdate(merged);
    setNotice({
      text: added > 0 ? `已加入「${label}」+${added} 詞（共 ${merged.length}/${MAX_CUSTOM_PHRASES}）` : `「${label}」詞彙已在詞庫中。`,
      tone: "ok",
    });
  }

  function handleRemove(target: string): void {
    onUpdate(phrases.filter((p) => p !== target));
  }

  function handleClearAll(): void {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    onUpdate([]);
    setConfirmClear(false);
    setNotice({ text: "已清空自訂詞庫。", tone: "ok" });
  }

  const dialogClosedByAttr = { closedby: "any" } as Record<string, string>;

  return (
    <dialog
      ref={dialogRef}
      className="arena-cp-dialog"
      aria-labelledby={titleId}
      data-testid="arena3d-custom-phrase-dialog"
      {...dialogClosedByAttr}
    >
      <div className="arena-cp-shell">
        <header className="arena-cp-head">
          <div>
            <h1 id={titleId} className="arena-cp-title">✏️ 自訂詞庫（{phrases.length}/{MAX_CUSTOM_PHRASES}）</h1>
            <p className="arena-cp-sub">加入工作或日常常用詞（2–8 字），直接用於無雙「詞彙」軌與同步碼 BSM1。</p>
          </div>
          <button
            type="button"
            className="arena-cp-close"
            data-testid="arena3d-custom-phrase-close"
            aria-label="關閉自訂詞庫"
            onClick={() => dialogRef.current?.close()}
          >
            ✕
          </button>
        </header>

        <div className="arena-cp-body">
          {!isMobile ? (
            <section className="arena-cp-card">
              <label htmlFor="arena-cp-ta" className="arena-cp-label">
                批次貼上詞彙（換行、空白、逗號或頓號分隔）
              </label>
              <textarea
                id="arena-cp-ta"
                className="arena-cp-textarea"
                data-testid="arena3d-custom-phrase-input"
                rows={3}
                placeholder="例如：跨部門, 時程表, 簡報檔&#10;會議紀錄"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
              <div className="arena-cp-actions">
                <span className="arena-cp-parse-info">
                  {draft.trim()
                    ? `可新增 ${parsed.valid.length} 詞${parsed.invalid.length ? ` · 格式不符 ${parsed.invalid.length}` : ""}${parsed.unsupported.length ? ` · 缺字 ${parsed.unsupported.length}` : ""}`
                    : "輸入後點擊加入，系統會自動去重與檢查字碼"}
                </span>
                <button
                  type="button"
                  className="arena-cp-btn is-primary"
                  data-testid="arena3d-custom-phrase-add"
                  disabled={parsed.valid.length === 0}
                  onClick={() => addRawText(draft)}
                >
                  加入詞庫
                </button>
              </div>
            </section>
          ) : (
            <section className="arena-cp-card">
              <p className="arena-cp-note">手機端免叫出系統鍵盤：一鍵匯入剪貼簿或直接點選下方詞包，並會隨 BSM1 同步碼跨裝置保存。</p>
              <button
                type="button"
                className="arena-cp-btn is-primary"
                data-testid="arena3d-custom-phrase-clip"
                onClick={handleClipboardImport}
              >
                📋 從剪貼簿匯入
              </button>
            </section>
          )}

          <section className="arena-cp-card">
            <h2 className="arena-cp-sec-title">精選台灣常用詞包（一鍵加入）</h2>
            <div className="arena-cp-presets">
              {CUSTOM_PHRASE_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="arena-cp-btn"
                  data-testid={`arena3d-preset-${p.id}`}
                  onClick={() => handlePreset(p.label, p.phrases)}
                >
                  ＋ {p.label}（{p.phrases.length}）
                </button>
              ))}
            </div>
          </section>

          {notice ? (
            <div
              className={`arena-cp-notice is-${notice.tone}`}
              role="status"
              data-testid="arena3d-custom-phrase-notice"
            >
              {notice.text}
            </div>
          ) : null}

          <section className="arena-cp-card">
            <div className="arena-cp-list-head">
              <h2 className="arena-cp-sec-title">已收藏詞彙（點 × 移除）</h2>
              {phrases.length > 0 ? (
                <button
                  type="button"
                  className={"arena-cp-btn is-danger" + (confirmClear ? " is-confirm" : "")}
                  data-testid="arena3d-custom-phrase-clear"
                  onClick={handleClearAll}
                >
                  {confirmClear ? "確認清空？" : "清空全部"}
                </button>
              ) : null}
            </div>
            {phrases.length === 0 ? (
              <p className="arena-cp-empty">尚未加入自訂詞彙。可從上方貼上或一鍵加入詞包！</p>
            ) : (
              <div className="arena-cp-chips" data-testid="arena3d-custom-phrase-list">
                {phrases.map((word) => (
                  <span key={word} className="arena-cp-chip" data-testid="arena3d-custom-phrase-chip">
                    <span>{word}</span>
                    <button
                      type="button"
                      className="arena-cp-chip-x"
                      aria-label={`移除 ${word}`}
                      onClick={() => handleRemove(word)}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </dialog>
  );
}
