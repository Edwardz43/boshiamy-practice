// Pure compression sync-code helpers (no React), using native CompressionStream/DecompressionStream.

import { type BackupFile, MAX_BACKUP_BYTES, parseBackup } from "./historyLogic";

export const SYNC_CODE_PREFIX = "BSM1:";
export const MAX_SYNC_CODE_CHARS = 512 * 1024;

export function isSyncCodeSupported(): boolean {
  return typeof CompressionStream === "function" && typeof DecompressionStream === "function";
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(str: string): Uint8Array<ArrayBuffer> | null {
  if (!str || !/^[A-Za-z0-9\-_]+$/.test(str) || str.length % 4 === 1) {
    return null;
  }
  let b64 = str.replace(/-/g, "+").replace(/_/g, "/");
  const pad = b64.length % 4;
  if (pad === 2) b64 += "==";
  else if (pad === 3) b64 += "=";
  try {
    const binary = atob(b64);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

function concatChunks(chunks: Uint8Array[], totalLength: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export async function encodeSyncCode(backup: BackupFile): Promise<string> {
  if (!isSyncCodeSupported()) {
    throw new Error("此瀏覽器不支援壓縮同步碼，請改用 JSON 檔案備份。");
  }
  const input = new TextEncoder().encode(JSON.stringify(backup));
  const cs = new CompressionStream("deflate-raw");
  const writer = cs.writable.getWriter();
  const reader = cs.readable.getReader();

  const writePromise = (async () => {
    await writer.write(input);
    await writer.close();
  })();
  writePromise.catch(() => {});

  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        chunks.push(value);
        total += value.byteLength;
      }
    }
    await writePromise;
  } finally {
    reader.releaseLock();
  }

  return SYNC_CODE_PREFIX + bytesToBase64Url(concatChunks(chunks, total));
}

export async function decodeSyncCode(
  raw: string,
): Promise<{ ok: true; data: BackupFile } | { ok: false; error: string }> {
  if (!isSyncCodeSupported()) {
    return { ok: false, error: "此瀏覽器不支援壓縮同步碼，請改用 JSON 檔案備份。" };
  }
  if (typeof raw !== "string") {
    return { ok: false, error: "請貼上同步碼後再解析。" };
  }
  const cleaned = raw.replace(/\s+/g, "");
  if (!cleaned) {
    return { ok: false, error: "請貼上同步碼後再解析。" };
  }
  if (cleaned.length > MAX_SYNC_CODE_CHARS) {
    return { ok: false, error: "同步碼太長（上限 512 KB），請確認是否貼錯內容。" };
  }
  if (cleaned.slice(0, SYNC_CODE_PREFIX.length).toUpperCase() !== SYNC_CODE_PREFIX) {
    return { ok: false, error: "這不是有效的同步碼（應以 BSM1: 開頭）。" };
  }

  const compressed = base64UrlToBytes(cleaned.slice(SYNC_CODE_PREFIX.length));
  if (!compressed) {
    return { ok: false, error: "同步碼格式損毀，請重新複製完整同步碼。" };
  }

  const ds = new DecompressionStream("deflate-raw");
  const writer = ds.writable.getWriter();
  const reader = ds.readable.getReader();

  const writePromise = (async () => {
    await writer.write(compressed);
    await writer.close();
  })();
  writePromise.catch(() => {});

  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        total += value.byteLength;
        if (total > MAX_BACKUP_BYTES) {
          try {
            await reader.cancel();
          } catch {
            /* ignore cancel error */
          }
          try {
            await writer.abort();
          } catch {
            /* ignore abort error */
          }
          return { ok: false, error: "同步碼解壓後太大（上限 2 MB），請確認來源是否正確。" };
        }
        chunks.push(value);
      }
    }
    await writePromise;
  } catch {
    try {
      await reader.cancel();
    } catch {
      /* ignore */
    }
    return { ok: false, error: "同步碼內容損毀或未複製完整，請重新複製一次。" };
  } finally {
    reader.releaseLock();
  }

  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(concatChunks(chunks, total));
  } catch {
    return { ok: false, error: "同步碼內容損毀或未複製完整，請重新複製一次。" };
  }

  return parseBackup(text);
}
