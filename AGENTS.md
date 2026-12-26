# 嘸蝦米練功房（boshiamy-practice）專案規則

本專案是 Ed 的個人嘸蝦米輸入法練習 PWA，透過 GitHub Pages（GitHub Actions 自動建置）發佈於 `https://edwardz43.github.io/boshiamy-practice/`。

## 溝通與隱私（公開 Repo 紅線）

- 使用**台灣用語的正體中文**，語氣溫暖、簡短。
- 本 repo 為**公開倉庫**：絕不在程式碼、檔案或 git commit 中寫入個人法定姓名、私人電子郵件地址、電話或任何密鑰。
- 本 repo 的本地 git author 須維持 `Ed43 <25794152+Edwardz43@users.noreply.github.com>`（不可誤用全域個人信箱）。
- 幫 Ed 查嘸蝦米字碼時，若有簡體寫法與其字碼請一併列出。

## 開發、測試與資安規範

- **CSP 保護**：`index.html` 設有嚴格 meta CSP（`connect-src` 目前僅開放 `'self'` 與 `https://zh.wikipedia.org`）；新增外部連線前須先審慎更新 CSP，並以 `test-csp.mjs` 驗證零違規。
- **匯入備份防護**：`src/historyLogic.ts` 維持大小上限（2 MB）、鍵數／鍵長限制與原型污染防護（略過 `__proto__` 等鍵）。
- **授權與資料檔**：`public/liu-table.json`、`public/opencc-chars.json` 與 `public/opencc-LICENSE.txt`（Apache-2.0）不可刪除；重建繁簡表請用 `node scripts/build-opencc.mjs`。
- **發佈前驗證**：
  1. 建置：`npm run build`（含 `tsc --noEmit` 與 `vite build`）。
  2. 邏輯測試：`node test-arena.mjs`、`node test-lookup.mjs`、`node test-short.mjs`、`node test-history.mjs`、`node test-simplified.mjs`、`node test-wordbook-phrases.mjs`。
  3. UI／CSP 測試：先啟動 `npx vite preview --host 127.0.0.1 --port 4180 --strictPort`，再執行 `node test-csp.mjs`、`node test-arena-ui.mjs`（以及依改動範圍加跑對應的經典 UI 測試，例如 `test-article.mjs`、`test-short-ui.mjs`、`test-simplified-ui.mjs` 等）。

## 分支與部署規則

- **雙線分流**：`main` 已凍結為經典版 `v1.0.0`（保留 tag `v1.0.0` 與 `legacy-v1` 分支）；未獲 Ed 明確要求合併發佈前，**切勿推送或改動 `main`**。
- `main` 受 `protect-main` 保護：禁止強制推送（force-push）與刪除分支，一律正常 fast-forward commit 推送。
- **v2.0 開發完即部署至 `/dev/`**：v2.0「蝦米無雙 3D — 奇幻無雙版」一律於 `dev` 分支施工，通過上述發佈前驗證後直接建立 commit 並推送至 `origin dev`，由 `.github/workflows/pages.yml` 自動 `npm ci`、`npm run build` 並部署至 `https://edwardz43.github.io/boshiamy-practice/dev/` 供實機試用；切勿手動把 `dist/` 覆蓋進倉庫。
- 舊版純 `dist/` 最後狀態已保留於 git tag `legacy-dist-69777e3`。

## 協作交接與收尾規範

- **施工原則**：當 Ed 提供 `HANDOFF.md` 或 Google Docs 規格連結時，嚴格依據規格施工，減少不必要的全局探索，完成後執行既有測試並推送部署。
- **強制收尾同步**：每次完成一個 Feature 並 `git push` 後，務必同步更新 `ARCHITECTURE.md`、執行 `npm run sync-context` 更新程式碼快照，並同步更新 Google Drive 開發文件《嘸蝦米練功房 ROADMAP.md》（更新日期、最新進度／commit SHA 與提案狀態）。

