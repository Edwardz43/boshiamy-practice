# 嘸蝦米練功房（boshiamy-practice）架構說明

本專案為純前端離線可用 PWA，協助練習嘸蝦米（無蝦米）輸入法，發佈於 GitHub Pages（`https://edwardz43.github.io/boshiamy-practice/`）。

> **版本分線（2026-12-25）**：經典版已封版於 tag `v1.0.0`／分支 `legacy-v1`（`main` 凍結於 `c6e076d`，不再追加功能）。後續主要開發線為 **`dev`（`v2.0.0-alpha.1`）「蝦米無雙 3D — 奇幻無雙版」**，獨立測試網址為 `https://edwardz43.github.io/boshiamy-practice/dev/`。

---

## 1. 技術棧、開發環境與部署指令

- **核心框架**：React 19 + TypeScript 5.7 + Vite 6（`base: "./"`，支援子路徑部署）
- **3D 戰鬥引擎（v2.0）**：Three.js `0.188.0`（WebGL2 + EffectComposer Bloom，含 Canvas 2D 回退）
- **PWA 引擎**：`vite-plugin-pwa` 0.21（Workbox `autoUpdate`，產出 `sw.js`，以 `navigateFallbackDenylist` 排除 `/dev/`）
- **Node 版本**：Node.js 22（對應 GitHub Actions `pages.yml`）
- **測試工具**：`esbuild`（直接打包純 TS 邏輯以 `node` 單元測試）+ `playwright-core`（Chromium UI / RWD / CSP 測試）
- **無後端、無外部追蹤**：資料全部存於瀏覽器 `localStorage`；唯一外部連線為文章練習呼叫繁體維基百科隨機條目 API（`https://zh.wikipedia.org`）。

### 常用指令

```bash
# 本機開發
npm install
npm run dev

# 型別檢查 + 正式建置（產出 dist/ 與 dist/.nojekyll）
npm run build

# 本機預覽（UI / CSP 測試使用 4180 port）
npx vite preview --host 127.0.0.1 --port 4180 --strictPort

# 邏輯單元測試
node test-lookup.mjs
node test-short.mjs
node test-history.mjs
node test-simplified.mjs
node test-draw.mjs
node test-wordbook-phrases.mjs
node test-weakness.mjs
node test-article-upgrade.mjs
node test-root-filter.mjs
node test-combo.mjs
node test-sync-code.mjs
node test-sound.mjs
node test-puzzle.mjs
node test-rain.mjs
node test-daily.mjs
node test-rpg.mjs
node test-arena.mjs
node test-slow.mjs
node test-arena-daily.mjs
node test-arena-achievements.mjs

# UI / CSP / RWD 測試（需先啟動上方 preview 伺服器）
node test-csp.mjs
node test-sync-code-ui.mjs
node test-lookup-ui.mjs
node test-history-ui.mjs
node test-article.mjs
node test-short-ui.mjs
node test-theme-ui.mjs
node test-simplified-ui.mjs
node test-wordbook-phrases-ui.mjs
node test-rwd-ui.mjs
node test-weakness-ui.mjs
node test-f1-f2-ui.mjs
node test-random-ui.mjs
node test-combo-ui.mjs
node test-u1-polish-ui.mjs
node test-puzzle-ui.mjs
node test-rain-ui.mjs
node test-f3-f4-ui.mjs
node test-daily-ui.mjs
node test-rpg-ui.mjs
node test-arena-ui.mjs

# 重建繁簡字元對照表（由 data-src/ 產出 public/opencc-chars.json）
node scripts/build-opencc.mjs

# 打包程式碼快照（供 Gemini App 規劃用）
npm run sync-context
```

### 部署至 GitHub Pages

- 推送 commit 至 `main` 或 `dev` 分支後，由 `.github/workflows/pages.yml` 自動雙分支建置：`main` 部署至站台根目錄（凍結的 `v1.0.0`），`dev` 部署至 `/dev/` 子路徑（`v2.0` 奇幻無雙測試站）。
- `vite.config.ts` 透過 `navigateFallbackDenylist: [/\/dev(\/|$)/]` 防止主站 Service Worker 攔截 `/dev/` 導覽。
- `main` 受分支保護，禁止 force-push 或將 `dist/` 手動 commit 至根目錄。

---

## 2. 目錄結構與核心檔案職責

```text
boshiamy-practice/
├── index.html                  # 進入點，含嚴格 meta CSP 與 PWA meta tags
├── vite.config.ts              # Vite（`three-vendor` manualChunks 拆分）+ VitePWA（Workbox 預快取與 /dev/ denylist）設定
├── package.json                # 依賴與腳本定義（dev 分支為 2.0.0-alpha.1）
├── AGENTS.md                   # 代理協作、隱私紅線、測試與交接規則
├── ARCHITECTURE.md             # 本文件（專案架構與資料結構總覽）
├── docs/
│   └── RPG_DESIGN.md           # 「冒險者遠征」奇幻打字驅動 RPG 正式企劃書（v1 基準＋v2 平衡重構）
├── .github/workflows/pages.yml # main 與 dev 雙分支自動建置並部署至 Pages（root 與 /dev/）
├── scripts/
│   ├── build-opencc.mjs        # 將 OpenCC 原始表編譯為 public/opencc-chars.json
│   └── sync-context.sh         # 透過 repomix 產出程式碼 Markdown 快照
├── data-src/                   # OpenCC 繁簡原始字表與 Apache-2.0 授權（打包快照排除）
├── public/
│   ├── liu-table.json          # 完整嘸蝦米字碼表（18,435 字，執行期 lazy fetch，快照排除）
│   ├── opencc-chars.json       # 繁簡字元對照表（t2s 4,148 / s2t 4,012，快照排除）
│   ├── opencc-LICENSE.txt      # OpenCC Apache-2.0 授權聲明（不可刪除）
│   ├── manifest.webmanifest    # PWA Manifest
│   ├── models/                 # v2.0 3D CC0-1.0 奇幻雕刻模型資產（18 個 .glb＋6 個外部 .png＋LICENSE.txt，共 4.4 MB；已移除機甲包；.glb 不進 SW 預快取）
│   ├── rpg/                    # 正統 HD-2D CC0 離線資產（43 個動畫點陣精靈／背景／地板／寶箱／斬擊＋LICENSE.txt，191.3 KB，快照排除）
│   └── icon-*.png / apple-touch-icon.png
├── src/
│   ├── main.tsx                # 應用程式掛載、主題初始化與 SW 註冊
│   ├── App.tsx                 # 主殼層與核心練習模式（字根／常用字／簡碼／限時，已拆離靜態字表瘦身至約 175 KB）
│   ├── charData.ts             # 獨立抽離之教育部前 1,000 常用字資料表（`CHARS`、`CHAR_SET`）
│   ├── rootData.ts             # 獨立抽離之基本字根表與鍵盤排列資料（`ROOTS`、`KEY_REPS`、`KB_ROWS`、`PUNCT`）
│   ├── BattleArena3D.tsx       # v2.0 蝦米無雙 3D 戰鬥競技場主元件（lazy chunk，進場「備戰中」待命畫面、純奇幻地城＋4 職業快切、戰鼓 BGM 開關、7 軌倍率徽章含「每日快刷」15 關副本、字根／簡碼／詞彙子篩選列與自訂詞庫入口、弱鍵微光開關、成就解鎖非阻塞通知與配戴稱號徽章、魔王登場橫幅、5 階 DDA 段位、錯題／戰績卷軸與復仇／慢字特訓，手機零 <input>）
│   ├── ArenaMistakeScroll.tsx  # v2.0 原生 <dialog> 錯題檢討卷軸（本局／近期雙分頁、KeycapBreakdown 錯鍵比對、SimpHintBar 簡體拆碼、生字本／查碼／單筆移出／批次收藏與啟動復仇戰，零 <input>）
│   ├── ArenaHistoryScroll.tsx  # v2.0 原生 <dialog> 戰績卷軸（四頁籤：`戰功趨勢` 含每日快刷與配戴稱號／`弱點熱區` 含 26 鍵熱區與 Top 10 慢字猶豫診斷＋一鍵慢字特訓／`稱號勳章` 含 6 段武道段位與 16 枚可配戴勳章圖鑑／`跨裝置同步` BSM1: 與 JSON 備份，暫停戰鬥不卸載 3D 舞台，手機零 <input>）
│   ├── ArenaCustomPhraseDialog.tsx # v2.0 原生 <dialog> 自訂詞庫管理視窗（上限 200 詞、桌機批次貼上 `<textarea>`、手機嚴格零 `<input>`/`<textarea>` 採剪貼簿匯入＋4 組台灣精選詞包，具 `closedby="any"` 與 Safari 回退）
│   ├── arenaMistakeLogic.ts    # v2.0 錯題收錄、跨局持久化（上限 60 筆、防原型污染／長度截斷）、簡碼與別碼拆分、復仇題轉換與佇列推進／輪替純邏輯
│   ├── arena3dEngine.ts        # Three.js 0.188.0 3D 渲染引擎（純奇幻 GLB 載入、SkeletonUtils、武器過濾、六階差異化招式 VFX、4 區動態天氣粒子＋Zone 3 晨曦光束、魔王降臨鏡頭弧線／落地雙震波碎屑、奪旗金寶箱彈跳與光柱慶祝、卡肉頓幀 hit-stop、動態推鏡／傾角／雙正弦 trauma 震動、直式手機 FOV 自適應、物件池、Bloom 與 Canvas 2D 回退）
│   ├── arenaLogic.ts           # v2.0 競技場純邏輯（ready/playing/paused/gameover 狀態機、4 職業、7 軌題庫含 `daily`、rootFocus/shortFocus/phraseFocus 專攻篩選、5 階雙軸平滑 DDA、三段分類魔王出題、跨局 recentBossKeys 去重上限 30 筆、BGM 偏好與 Boss 必殺）
│   ├── arenaDailyLogic.ts      # v2.0 每日快刷副本純邏輯（FNV-1a + Mulberry32 確定性 15 關暖身→居合→弱點→詞彙→3 段魔王戰、S+–C 評級、Emoji 戰績分享卡、60 天紀錄與連刷天數冪等合併）
│   ├── arenaAchievementLogic.ts # v2.0 武道稱號與戰功勳章純邏輯（16 枚勳章判定、6 階武道段位積分、可配戴稱號查詢）
│   ├── slowLogic.ts            # v2.0 慢字／猶豫診斷純邏輯（>2.5s 猶豫 EMA 追蹤、<1.8s 連 2 次快速畢業、26 鍵弱鍵微光等級、null-prototype 防污染與冪等合併）
│   ├── arenaAudio.ts           # 共用 Web Audio API 管線的 3D 競技場六階招式／成就解鎖合成音效與獨立開關之程序化地城低頻氛圍＋戰鼓 BGM 引擎（支援 4 區音高與 standby／normal／high 強度切換、低通濾波回退與 iOS AudioSession 計數）
│   ├── haptics.ts              # 觸覺震動共用模組（boshiamy-haptic-v1 持久化，支援 key／hit／crit／ult／miss 震動節奏，iOS Safari 安全 no-op）
│   ├── index.css               # 全域樣式、四套主題 CSS 變數、黑曜金手機鍵盤按壓與弱鍵微光、原生 `<dialog>` 滾動防穿透與 RWD 佈局
│   ├── tableLoader.ts          # liu-table.json 與 opencc-chars.json 的單例快取載入器
│   ├── drawLogic.ts            # 洗牌袋（shuffle-bag）均勻／加權抽題、跨輪冷卻與持久化工具
│   ├── shortLogic.ts           # 簡碼練習分級、計分、二碼記憶分群（首尾／兩根免補／需背／字根既會）與不劇透提示（純函式）
│   ├── simplifiedData.ts       # 常用千字精選簡體拆碼對照表
│   ├── simplifiedLogic.ts      # 簡體取碼提示查詢與字根拆解格式化（純函式）
│   ├── wordbookLogic.ts        # 生字本（上限 500 字）驗證、增刪與合併（純函式）
│   ├── weaknessLogic.ts        # 弱點消退（decayMissMap）、全範圍抽題池篩選（selectCharPool／selectShortPool）與 26 鍵弱點熱區圖計算（純函式）
│   ├── phraseLogic.ts          # 詞彙連打題庫（日常詞／成語／科技職場）、弱點加權選詞、6 種詞彙子篩選、4 組台灣精選詞包與自訂詞庫驗證／合併（上限 200 詞，純函式）
│   ├── rootFilterLogic.ts      # 字根分類篩選（含 24 個簡速字根與 11 組易混淆對照提示）與反向選擇題乾擾項抽樣（支援 preferConfusable，純函式）
│   ├── puzzleLogic.ts          # 看碼猜字／成語填空出題、防歧義干擾項篩選與計分（純函式）
│   ├── rainLogic.ts            # 落字雨波次、速度曲線、車道分配、前綴鎖定與命中判定（純函式）
│   ├── dailyChallengeLogic.ts  # 蝦米日報日期種子確定性抽題（6 常用＋5 簡碼＋3 弱點＋1 魔王）、評級與 Emoji 戰績卡（純函式）
│   ├── rpgLogic.ts             # 冒險者遠征純邏輯引擎（v2：小怪反擊／營地整補、硬核狂暴魔王、鍛造爐、訓練所、重鑄詞綴、技能鎖與 v1→v2 遷移）
│   ├── rpgAudio.ts             # 共用 Web Audio API 管線的 RPG 升等、開箱、強化與 FF 風格魔王對決音效
│   ├── RpgSprites.tsx          # 正統 HD-2D 透明動畫點陣精靈條（主角 3 階待機／揮劍、21 隻獨立怪與魔王、斬擊特效、像素寶箱）與精簡 SVG 圖示
│   ├── RpgCapsule.tsx          # 頂欄／手機標頭常駐輕量冒險者膠囊（等級、迷你經驗條與寶箱／魔王徽章）
│   ├── RpgModal.tsx            # 冒險者遠征彈出面板（lazy chunk，戰場遠征／裝備寶箱與鍛造爐／技能與訓練，手機零 <input>）
│   ├── offlineArticles.ts      # 12 篇台灣正體中文離線精選短文與洗牌袋抽篇 helper
│   ├── articleText.ts          # 維基百科文章擷取 URL、自訂貼上清理截斷與分字切段（純函式）
│   ├── lookupLogic.ts          # 正查／反查（含無 ReDoS 萬用字元 `*`/`?`）、繁簡異體查詢與注音式 Ruby 標註（純函式）
│   ├── symbolTable.ts          # 離線版嘸蝦米 7.0／J 版常用全形標點符號碼速查表（22 筆分類與搜尋，純資料／純函式）
│   ├── historyLogic.ts         # 每日紀錄（含 `arena` 模式）、`ArenaBestStats`（含成就勳章、稱號與每日快刷統計）、`PersonalBests.arenaDaily` 冪等合併、分裝置追蹤、連勝天數、熱圖、防重複智慧同步與 JSON 備份驗證（含 `slowStats`、`customPhrases`，純函式）
│   ├── syncCodeLogic.ts        # 跨裝置壓縮同步碼編解碼（BSM1:、原生 deflate-raw、Base64url、2 MB 串流上限，純函式）
│   ├── theme.ts                # 四套主題（ink/studio/playful/minimal）與明暗模式 Context
│   ├── sound.ts                # 共用 Web Audio API 音訊引擎（單一 AudioContext、iOS 手勢解鎖；靜音時暫停並切回 AudioSession ambient 以免打斷背景音樂）
│   ├── comboLogic.ts           # 音遊式連擊狀態機、Fever 等級、熱度進度與里程碑（純函式）
│   ├── comboAudio.ts           # 共用音訊管線的五聲音階爬升、泛音、狂熱和弦與斷連合成器
│   ├── ComboHud.tsx            # 連擊數字、狀態徽章、熱度進度條與斷連提示元件（支援手機緊湊模式）
│   ├── useIsMobile.ts          # 行動裝置／觸控指標 media query hook
│   ├── ArticleMode.tsx         # 文章練習介面（lazy chunk）
│   ├── PhraseMode.tsx          # 詞彙連打介面（lazy chunk）
│   ├── FunHub.tsx              # 趣味館統一入口與子遊戲切換殼層（lazy chunk）
│   ├── CodePuzzleMode.tsx      # 看碼猜字／成語填空互動測驗元件（手機零 <input>）
│   ├── CharRainMode.tsx        # 落字雨街機防禦打字遊戲元件（手機零 <input>）
│   ├── DailyChallengeMode.tsx  # 蝦米日報每日挑戰與戰績分享卡元件（手機零 <input>）
│   ├── LookupMode.tsx          # 查碼（含萬用字元與標點符號碼速查表）與生字本入口介面（lazy chunk）
│   ├── WordbookPractice.tsx    # 生字本專屬練習元件
│   ├── HistoryMode.tsx         # 歷程圖表（含無雙模式篩選與戰功卡）、12 週熱圖、弱項排行、跨裝置同步碼與備份匯出入（lazy chunk）
│   ├── MobileChrome.tsx        # 手機端殼層、標頭一鍵音效開關（IconSoundButton）、模式條與 BottomSheet 設定抽屜
│   ├── OnScreenKeyboard.tsx    # 觸控螢幕虛擬英文鍵盤（pointerdown 即時上字防漏按、18px 間隙吸附零死區、touch-action: none、第三排 ⌫＋置中大空白鍵佈局、最小 85ms 黑曜金按壓回饋與可切換之弱鍵微光 `is-weak-1`/`is-weak-2`）
│   ├── KeycapBreakdown.tsx     # 逐鍵拆碼與錯鍵比對鍵帽元件
│   ├── SimpHintBar.tsx         # 簡體輔助拆碼提示列
│   └── ThemePicker.tsx         # 桌機／手機主題切換器與品牌 SVG 圖示
└── test-*.mjs                  # 邏輯單元測試與 Playwright UI／CSP／RWD 測試腳本
```

---

## 3. 核心資料結構

### 3.1 字碼表與對照表格式

1. **完整字碼表 `public/liu-table.json`**（18,435 字，約 284 KB；僅在開啟文章／詞彙／查碼模式，或 3D 無雙進入詞彙軌／DDA Lv.4–5／弱點軌含非前 1,000 字時透過 `tableLoader.ts` 延遲載入並快取）
   - 型別：`Record<string, string>`（key 為單一中文字）
   - Value 格式：`"直接出字碼1 直接出字碼2|需選字碼1 需選字碼2"`
     - `|` 左側（以空白分隔）：空白鍵直接出字碼（`k`）。
     - `|` 右側（可省略，以空白分隔）：同碼須選字之候選碼（`a`）。
   - 範例：`"中": "ci|cj"`、`"一": "e"`、`"世": "sl jre"`。

2. **繁簡字元表 `public/opencc-chars.json`**（約 116 KB，來源為 OpenCC）
   - 型別：`{ t2s: Record<string, string[]>; s2t: Record<string, string[]> }`
   - 用於查碼模式呈現繁簡異體字與對應字碼，以及簡體取碼輔助提示。

3. **獨立抽離之常用字與字根資料（`src/charData.ts`、`src/rootData.ts`）**
   - `CHARS: CharItem[]`／`CHAR_SET`（`src/charData.ts`）：教育部字頻總表前 1,000 常用字，含 `{ c, r, f, k, a? }`（字、字頻排名、出現頻次、直出碼陣列、選字碼陣列）。
   - `ROOTS: RootItem[]`、`KEY_REPS`、`KB_ROWS`、`PUNCT`（`src/rootData.ts`）：基本字根清單 `{ key, glyph, cat, memo }` 與 26 鍵代表字根／排列資料。
   - `SIMPLIFIED_CODE_MAP`（`src/simplifiedData.ts`）：針對前 1,000 常用字整理的精選簡體拆碼對照，未命中時可退回查詢 `liu-table.json` + `opencc-chars.json`。

### 3.2 `localStorage` 儲存結構

所有本機資料皆以版本化鍵名存於瀏覽器 `localStorage`，並透過 `historyLogic.ts` 與 `syncCodeLogic.ts` 進行 JSON 備份或 `BSM1:` 壓縮同步碼匯出入（支援 `sync` 智慧同步／`merge`／`replace`）：

| Key | 型別／格式 | 說明 |
| :--- | :--- | :--- |
| `boshiamy-practice-stats-v1` | `SavedStats`（`{ ok, tried, streak, missChars, missRoots }`） | 累計答對／作答數、目前連對、錯字與錯字根計數 |
| `boshiamy-practice-history-v1` | `HistoryStore`（`{ days, byDevice? }`） | 每日各模式（`arena`/`roots`/`chars`/`short`/`phrases`/`timed`/`article`/`puzzle`/`rain`/`daily`）的 `tried`/`ok`/`ms`（最多保留 400 天），以及最多 16 台裝置的分裝置每日貢獻（用於智慧同步防重複加總） |
| `boshiamy-device-id-v1` | `dev_` + 8 碼英數字串 | 本機隨機裝置識別碼，讓跨裝置來回同步時可辨識各裝置獨立進度 |
| `boshiamy-bests-v1` | `PersonalBests`（`{ timedBestByDiff, timedRecent, articleBestCpm?, rainBest?, dailyChallenge?, arena?, arenaDaily? }`） | 限時模式各難度最佳與近 5 次紀錄、文章模式最高 CPM、落字雨最高分與波次、蝦米日報近 60 天紀錄與連勝、無雙 3D 戰功統計（`ArenaBestStats`，含 16 枚勳章解鎖紀錄、配戴稱號與每日快刷統計，冪等合併）、無雙 3D 每日快刷近 60 天紀錄與連刷天數（`arenaDaily`） |
| `boshiamy-wordbook-v1` | `string[]` | 自訂生字本字元清單（去重、上限 500 字，最新置前） |
| `boshiamy-auto-next-v2` | `"1"` \| `"0"` | 答對自動換題開關（桌機／手機／生字本一致生效，0.6 秒自動切換） |
| `boshiamy-daily-goal-v1` | 數字字串（預設 `"50"`，範圍 10–1000） | 每日目標題數（快捷選項 30／50／100／200） |
| `boshiamy-sound-v1` | `"1"` \| `"0"` | 全站練習與 RPG Web Audio 音效總開關（桌機頂欄／專注模式／`⌥M`、手機標頭一鍵圖示與 RPG 視窗標題列皆可切換；關閉時暫停音訊並切回 `ambient` 不干擾背景音樂） |
| `boshiamy-theme-v1` | `"ink"` \| `"studio"` \| `"playful"` \| `"minimal"` | 外觀主題 ID |
| `boshiamy-color-mode-v1` | `"system"` \| `"light"` \| `"dark"` | 淺色／深色／跟隨系統模式 |
| `boshiamy-glyph-font-v1` | `"sans"` \| `"kai"` | 題目字格字體（預設黑體／系統楷體 fallback，不載入外部字型） |
| `boshiamy-glyph-size-v1` | `"md"` \| `"lg"` | 題目字格大小（標準／偏大） |
| `boshiamy-draw-order-v1` | `"random"` \| `"weighted"` | 常用字／簡碼／限時之出題順序（預設 `"random"` 完全隨機，可切換為 `"weighted"` 字頻優先） |
| `boshiamy-draw-bags-v1` | `Record<string, DrawBag>` | 各練習模式（`roots`/`chars`/`short`/`phrases`/`offlineArticles`/`wordbook`/`puzzle-char`/`puzzle-idiom`）洗牌袋剩餘題目與冷卻紀錄持久化 |
| `boshiamy-fun-game-v1` | `"daily"` \| `"puzzle"` \| `"rain"` | 趣味館上次開啟的子遊戲 ID（預設 `"puzzle"`） |
| `boshiamy-puzzle-clue-v1` | `"1"` \| `"0"` | 看碼猜字預設是否顯示逐鍵字根線索（關閉即盲猜模式） |
| `boshiamy-rain-diff-v1` | `"chill"` \| `"normal"` \| `"turbo"` | 落字雨難度設定（悠閒／標準／狂風） |
| `boshiamy-best-combo-v1` | 非負整數文字 | 歷史最高連擊數（同步納入個人最佳紀錄與備份匯出入） |
| `boshiamy-combo-fx-v1` | `"1"` \| `"0"` | 連擊狂熱特效與五聲音階音效開關（預設 `"1"` 開啟） |
| `boshiamy-rpg-v1` | `RpgState` JSON | 冒險者遠征完整狀態（`version: 2`，含等級、經驗、金幣、粉塵、即時 `heroHp`、弱點充能 `weakCharge`、鍛造爐等級、4 項訓練所等級、關卡與當前怪物血量、寶箱、4 格裝備、背包上限 24、技能等級與配置、日誌、本次戰報） |
| `boshiamy-rpg-capsule-v1` | `"1"` \| `"0"` | 常駐冒險者小膠囊顯示開關（預設 `"1"` 顯示；桌機專注模式自動隱藏） |
| `boshiamy-arena-skin-v1` | `"fantasy"`（舊鍵相容） | 已移除機甲主題；若舊存檔含 `"mecha"` 載入時自動遷移為 `"fantasy"` 奇幻地城 |
| `boshiamy-arena-bgm-v1` | `"1"` \| `"0"` | 3D 無雙程序化地城低頻氛圍＋戰鼓背景音開關（預設 `"0"` 關閉，獨立於音效靜音） |
| `boshiamy-haptic-v1` | `"1"` \| `"0"` | 手機虛擬鍵盤與 3D 戰鬥觸覺震動開關（預設 `"1"` 開啟，不支援裝置安全靜音） |
| `boshiamy-arena-hero-v1` | `"knight"` \| `"mage"` \| `"barbarian"` \| `"rogue"` | 奇幻無雙預設職業（預設 `"knight"` 聖騎士） |
| `boshiamy-arena-track-v1` | `"roots"` \| `"chars"` \| `"short"` \| `"phrases"` \| `"weak"` \| `"raid"` \| `"daily"` | 3D 無雙目前練習軌道（預設 `"chars"`，含第 6 軌「副本混戰」與第 7 軌「每日快刷」） |
| `boshiamy-arena-root-focus-v1` | `"all"` \| `"簡速"` \| `"易混"` \| `"硬背"` | 3D 無雙字根軌道專攻子篩選（預設 `"all"`） |
| `boshiamy-arena-short-focus-v1` | `"all"` \| `"firstLast"` \| `"prefix"` \| `"memorize"` \| `"rootKnown"` | 3D 無雙簡碼軌道記憶分群子篩選（預設 `"all"`） |
| `boshiamy-arena-phrase-focus-v1` | `"all"` \| `"weak"` \| `"daily"` \| `"idiom"` \| `"tech"` \| `"custom"` | 3D 無雙詞彙軌道子篩選（預設 `"all"`，支援弱點優先與自訂詞庫） |
| `boshiamy-custom-phrases-v1` | `string[]` | 自訂詞庫清單（2–8 字、去重、上限 200 詞，隨 `BSM1:` 同步） |
| `boshiamy-slow-stats-v1` | `SlowStats` JSON | 慢字／猶豫診斷 EMA 與計次（>2.5s 猶豫、<1.8s 連 2 次畢業，null-prototype 防原型污染，隨 `BSM1:` 同步） |
| `boshiamy-kb-weak-glow-v1` | `"1"` \| `"0"` | 虛擬鍵盤弱鍵微光（`is-weak-1`/`is-weak-2`）顯示開關 |
| `boshiamy-arena-rule-v1` | `"arcade"` \| `"zen"` | 3D 無雙規則模式（街機 3 心限時／護心不扣血） |
| `boshiamy-arena-dda-v1` | `ArenaDdaState` JSON（`{ mode, tier, skillScore, slowChars }`） | 5 階動態難度（`auto`／`t1`–`t5`）、平滑能力分與慢字加權表（上限 60 鍵，具防原型污染驗證；首次缺值由近 7 日 `history` 冷啟動估算） |
| `boshiamy-arena-mistakes-v1` | `ArenaMistakeItem[]` JSON | 3D 無雙跨局近期錯題紀錄（上限 60 筆、具原型污染／字串與碼長截斷防護；含失誤原因、末次誤輸入碼、次數、語境標籤與復仇狀態） |

- **備份檔格式（`BackupFile`）**：`{ version: 1, exportedAt, stats, history, settings, bests?, wordbook?, bestCombo?, rpg?, slowStats?, customPhrases? }`（`settings` 另含可選 `rpgCapsule?`）。
- **匯入資安防護**：檔案大小上限 2 MB、單一計數表上限 5,000 鍵、鍵長上限 16 字元、排除 `__proto__` / `constructor` / `prototype` 防原型污染；`rpg` 同步採進度優先冪等策略（`mergeRpgStates`）防資源灌水。

### 3.3 PWA Manifest 與 Service Worker 機制

- **Manifest**：靜態維護於 `public/manifest.webmanifest`（`vite.config.ts` 設 `manifest: false` 避免覆寫），`start_url` 與 `scope` 均為 `./`，`display: "standalone"`，支援 Mac / iOS 加入主畫面。
- **Service Worker**：由 `vite-plugin-pwa` 自動生成 `sw.js`，於 `src/main.tsx` 執行 `registerSW({ immediate: true })`，採 `registerType: "autoUpdate"`。
- **Workbox 預快取**：`globPatterns` 涵蓋 `**/*.{js,css,html,ico,png,svg,webp,webmanifest,woff,woff2,json}`，將程式碼、圖示、HD-2D RPG `.png`／`.webp` 資產、`liu-table.json` 與 `opencc-chars.json` 全數預快取以支援完全離線使用；`public/models/*.glb` **不納入**預快取，改採執行期按需延遲載入。`navigateFallback: "index.html"` 並設定 `navigateFallbackDenylist: [/\/dev(\/|$)/]` 保護雙分支部署。
- **CSP 策略**：`index.html` 透過 `<meta http-equiv="Content-Security-Policy">` 嚴格限制資源來源（`script-src 'self'`、`connect-src 'self' https://zh.wikipedia.org`、`object-src 'none'`），且由 `test-csp.mjs` 驗證零違規。

---

## 4. 已實作功能清單與已知限制

### 已實作功能

1. **六大練習模式**：
   - **字根練習（`roots`）**：正反雙向字根測驗、分類篩選專攻（全部／硬背／搖擺／簡速字根 24 個／易混淆 11 組對照提示與 `preferConfusable` 干擾選項／形／音／義／數字）與錯題加權復習。
   - **常用字練習（`chars`）**：前 100／300／600／1000 常用字分級、預設完全隨機洗牌袋抽題（支援切換字頻加權、跨重載延續進度與冷卻不重複）、錯字複習、逐鍵鍵帽拆解與簡體拆碼提示。
   - **簡碼練習（`short`）**：一碼／二碼前 100／二碼前 300／全部簡碼分級（預設完全隨機洗牌袋，支援切換字頻加權），二碼以上支援記憶規律分群（首尾規律／兩根免補／需背簡碼／字根既會），嚴格判定簡碼並顯示記憶法提示與全碼教練回饋。
   - **詞彙連打（`phrases`）**：內建日常雙字詞、四字成語、科技與職場詞庫（lazy chunk），洗牌袋跨重載延續不重複。
   - **限時挑戰（`timed`）**：限時記分、難度分級（預設完全隨機洗牌袋，支援切換字頻加權）與個人最佳／近期紀錄。
   - **文章練習（`article`）**：預設即以內建 12 篇「離線精選」短文秒開即練（洗牌袋隨機選篇與「換一篇」12 篇不重複循環），免等待外部請求；支援主動切換「維基隨機」條目或「自訂貼上」文字（自動清理網址與空白，上限 600 字），逐字跟打計算 CPM 與正確率（lazy chunk）。
   - **趣味館（`fun`，統一收納互動遊戲／益智模式，頂層分頁固定 9 頁 `⌥9`）**：
     - **F7「蝦米日報（Daily Challenge）」（`daily`）**：收納於趣味館 `FunHub.tsx`，以本地日期 `YYYY-MM-DD` 確定性種子（FNV-1a + Mulberry32）固定生成 15 題（6 常用字＋5 嚴格簡碼＋3 個人弱點加權＋1 題精選台灣正體多筆畫魔王字）；當日首次完賽鎖定正式成績並累計日報連勝（`dailyChallenge` 納入 `PersonalBests`、JSON 備份與 `BSM1:` 同步碼），完賽產出 Wordle 風格 15 格 Emoji 戰績卡（🟩 ≤3s 秒殺／🟨 穩過／🟥 失誤／👑 魔王通關）支援一鍵複製與無限練習重玩；未完賽時分頁顯示小圓點提醒，手機端零 `<input>`。
     - **F10「看碼猜字／成語填空」（`puzzle`）**：支援單字前 300／600／1000 分級與四字成語填空、字根線索／盲猜模式切換與偷看線索（`/`）、嚴格防歧義 4 選 1 干擾項（絕不出現同碼字），答後串接 `KeycapBreakdown`、`SimpHintBar`、生字本收藏、查碼跳轉、五聲音階連擊與弱點消退，手機單手點擊即可遊玩（零 `<input>`）。
     - **F8「落字雨」（`rain`）**：街機防禦打字遊戲，支援悠閒／標準／狂風難度、5 車道落下與首碼前綴自動鎖定、`✨ 簡碼流星` 高分加成與 `+♥ 弱點字` 擊落回血、波次加速與升級提示、切頁／開抽屜自動暫停、個人最高分紀錄持久化（含 `BSM1:` 同步碼與 JSON 備份），結算頁可一鍵收藏漏接字或查碼；手機端自動放慢落速並搭配 `OnScreenKeyboard`（零 `<input>`）。
   - **冒險者遠征（輕量奇幻打字驅動放置 RPG，企劃書見 `docs/RPG_DESIGN.md`）**：
     - 全站 9 種模式全面打通：100% 打字驅動（無離線時間收益），每答對 1 字／1 題即時揮劍推進關卡與經驗，答錯零懲罰；簡碼 `+20%` 暴擊、Combo 階梯加成、弱點畢業觸發「聖光斬」（充能 3 次贈秘銀寶箱）、蝦米日報首通必掉黃金寶箱。
     - 單一自由冒險者＋雙軌戰鬥壓力（小怪每 2 擊反擊、零懲罰營地整補滿血、硬核魔王半血狂暴與回合遞增增傷）＋4 格裝備（五色稀有度、7 種詞綴、鐵匠重鑄詞綴、鍛造爐 Lv.1–10 推移掉率、`+15` 強化與一鍵分解）＋6 招自動循環技能（預設 2 槽，Lv.10 解鎖第 3 槽，技能等級鎖定於角色等級）＋冒險者訓練所（4 項永久金幣鍛鍊）＋5 大奇幻章節與無盡深淵（守關魔王支援 FF 風格左右對峙動畫、`2×` 加速與略過動畫，預留 `BossBattleMode = "auto" | "manual-typing"` 未來選項 C 接口）；舊 v1 存檔自動無痛遷移至 v2。
     - 常駐頂欄／手機標頭輕量小膠囊入口（`⌥A` 快速開啟、`Esc` 關閉、專注模式自動隱藏、桌機主題彈窗／手機設定抽屜可切換顯示），彈出面板 lazy load 且嚴守手機端零 `<input>`／零外部資源；進度完整納入 JSON 備份與 `BSM1:` 冪等智慧同步。
   - **蝦米無雙 3D 錯題檢討卷軸與錯題復仇戰（v2.0，`dev` 分支）**：
     - 戰鬥中答錯／逾時／略過皆維持高速節奏不彈窗打斷，靜默收錄至「本局錯題」與跨局持久化「近期錯題」（上限 60 筆）；可於戰場左上角 `📜 錯題`、暫停／結算彈窗或備戰畫面隨時開啟原生 `<dialog>` 黑曜燙金奇幻配色「錯題卷軸」（開啟自動暫停不卸載 3D 舞台，關閉原地續戰，手機零 `<input>`）。
     - 內建 `KeycapBreakdown` 逐鍵錯鍵比對（你打的 vs 正解／簡碼／全碼＋逐鍵字根）、`SimpHintBar` 簡體輔助拆碼（延遲載入 `liu-table.json`／`opencc-chars.json` 涵蓋進階／魔王字）、選字碼／記憶提示、生字本收藏／查碼跳轉／單筆移出、批次加入生字本、清除已復仇與清空近期雙段式確認。
     - 一鍵「⚔️ 錯題復仇戰」於 3D 戰場原地專練待檢討錯題（免扣心、不降 DDA、保留爆擊窗與破邪淨化斬／居合瞬斬特效），答對標記 `✓ 已復仇` 並連動全站字元與字根弱點消退，答錯或 `Esc` 排回隊尾再戰（單題時展開提示），全清觸發必殺淨化慶祝並返回原畫面；一般戰鬥答對亦同步將對應錯題標記為已復仇。
   - **蝦米無雙 3D 頂部 HUD 除卡與弱點全面同步（v2.0，`dev` 分支）**：
     - **效能除卡**：移除 60fps WebGL2 畫布上常駐 HUD 元件（狀態卡、必殺條、按鈕列、職業膠囊、錯題鈕、紀錄鈕、子篩選膠囊、備戰卡）的 `backdrop-filter`，改為高對比黑曜半透明底色並對左右 HUD 容器加上 `contain: layout style`（`backdrop-filter` 僅保留於暫停層 `.arena3d-overlay` 與 `dialog::backdrop`）；倒數計時條 `.arena3d-timer-fill` 改為 GPU 合成 `transform: scaleX(...)` 消除每 50ms layout reflow；`arena3dEngine.ts` 以 `needsStaticRender` 旗標於暫停／背景分頁且震動靜止後跳過冗餘 60fps 重繪。
     - **弱點雙向同步與回饋**：移除無雙模式 `CHAR_SET.has(ch)` 限制（支援前 1,000 以外之進階生活字／魔王字透過 `phraseTable` 解析進入弱點池）、接入 `missRoots` 並與 `roots` 共用 `root:<key>:<glyph>` 錯題 ID；`weak` 與 `roots` 軌道改依錯誤次數加權抽題，使高錯次弱點優先浮出；按 `Esc` 略過非魔王題同步記錯；答對既有弱點即時顯示 `弱點 -1（剩 N）` 與 `✓ 已移出弱點`／畢業橫幅；經典模式以 `hasWeakTopChars` 防止開啟空題池，若僅剩非前 1,000 弱點字則自動導流回 3D 無雙弱點軌道。
   - **蝦米無雙 3D 桌面版 RWD 與全區結算遮罩（v2.0，`dev` 分支）**：
     - 以 `.arena3d-workspace` 包覆 3D 舞台與底部指令區，將暫停／戰績結算 `.arena3d-overlay` 移至全工作區層級（保留頂部 `.arena3d-mobile-strip` 可隨時切換模式，補齊 `role="dialog"` / `aria-modal="true"` / `aria-labelledby`、`overscroll-behavior: contain`、黑曜燙金奇幻配色與矮視窗 `@media (max-height: 640px)` 緊湊排版），杜絕結算卡片與錯題按鈕遭截斷。
     - `BattleArena3D.tsx` 導入 `useIsTouch()`：窄桌面視窗（`<= 767px` 非觸控）改傳 `collapsible={!isTouch}` 預設收合虛擬鍵盤並沿用桌機限時節奏（保留真觸控手機 3 列預設展開與零 `<input>`）；補齊 `.arena3d-mobile-kb-wrap` 暗色與奇幻主題按鈕配色；桌機 `.arena3d-deck` 改為自適應 `flex: 0 0 auto; max-block-size: 46%` 並以 `@media (max-width: 960px)` 緊湊雙欄取代單欄折行，`@media (max-height: 700px)` 壓縮垂直間距免捲動。`test-arena-ui.mjs` 擴充 `1280×800`、`615×593`（角落 PWA 視窗）與 `800×640`（中寬雙欄無捲軸）邊界斷言。
   - **蝦米無雙 3D 戰場內「戰績卷軸」與字根／簡碼子篩選（v2.0，`dev` 分支）**：
     - 新增獨立原生 `<dialog>` 元件 `ArenaHistoryScroll.tsx`（黑曜燙金奇幻配色，`closedby="any"`＋Safari light-dismiss 回退，手機零 `<input>`／`<textarea>`），由戰場左上角 `📊 紀錄`、暫停／結算彈窗隨時開啟，自動凍結計時與戰鬥引擎而不卸載 3D 舞台；提供「戰功趨勢／弱點熱區／跨裝置同步」三頁籤，含無雙戰功 6 格、今日進度條、7／30 日趨勢 SVG 圖、12 週日曆熱圖、26 鍵弱點熱區圖、`BSM1:` 同步碼與 JSON 備份匯出入。
     - `DrillMode` 與 `DayRecord` 新增 `"arena"`（「無雙」），`PersonalBests.arena`（`ArenaBestStats`）以 `Math.max` 冪等合併；經典 `HistoryMode.tsx` 同步呈現無雙篩選、個人最佳膠囊與戰功卡。
     - 戰場軌道列下方僅於 `roots` 與 `short` 軌道顯示單列精簡 `.arena3d-subfilter-row`（`arena3d-root-focus-*`：`全部`／`簡速字根`／`易混淆`／`硬背`；`arena3d-short-focus-*`：`全部`／`首尾規律`／`兩根免補`／`需背簡碼`／`字根既會`），切換與重開局皆保留偏好。
   - **蝦米無雙 3D 玩法深化（v2.0，`dev` 分支）**：
     - **4 大職業專屬被動與音色**：聖騎士「聖光護盾」（8 連斬凝盾抵擋扣心保留半數連斬）、魔導師「奧術迴響」（每 2 次爆擊／居合／完詞雙連爆 +35% 擊破與 +1 氣＋星彈追加）、狂戰士「血怒狂擊」（連斬疊傷最高 +40%、殘血／護心 15 連斬再 +25%）、暗影遊俠「疾風破綻」（爆擊窗 +35%、每 3 次爆擊影襲追擊）；備戰畫面即時呈現被動說明，`arenaAudio.ts` 為 4 職業合成獨立打擊音色，並新增破盾、覺醒、秘寶與護盾格擋音效。
     - **3 段破盾魔王戰＋4 區地城氛圍平滑轉場**：魔王改為 3 段護盾血條（`破甲 → 壓制 → 必殺終結`，免扣心且破盾失誤依進度保留 5／7／9 氣）；每奪一旗自動平滑轉場地城光影與天空（聖焰中庭 → 秘法星殿 → 霜盾玄廊 → 晨曦聖域，零額外 draw call）；敵軍與魔王採用獨立複製材質（隨場景卸載完整 dispose）實現受擊閃白（hit flash）。
     - **三階段魔王分類出題與跨局防重複（`ArenaBossCategory`）**：解除弱點池覆蓋 `bossChars` 的鎖死問題，將 3 格魔王血量依軌道分段出題——**1/3 破甲擊**（`chars`／`raid`／`weak`／`roots`：未冷卻弱點狙擊或 3–4 碼常用破甲字；`short`：需背簡碼優先；`phrases`：二字詞）、**2/3 壓制破盾**（`chars`／`weak`／`roots`：進階生活字 187 字；`raid`／`phrases`：二字詞連擊 128 詞；`short`：二碼簡碼）、**3/3 必殺終結**（`phrases`：三至四字成語奧義；其餘軌道：多筆畫魔王漢字 194 字，排除 `麤`／`龘`）；同步修正 `buildRecentKeySet` 正規化去重鍵（修復 `boss:`／`boss-phrase:`／`raid:`／`elite:`／`weak:` 前綴對不上的失效 bug）、一般近期清單擴為 16 筆、新增跨局持久化之獨立 `recentBossKeys`（`boshiamy-arena-boss-recent-v1`，上限 30 筆），並於元件掛載時背景預載 `liu-table.json`；戰場標籤同步顯示精簡階段分類（如 `👑 1/3 弱點破甲`、`💥 3/3 魔王必殺`）。
     - **第 6 軌「副本混戰」與無雙覺醒**：軌道列擴充 `副本`（`raid`，窄螢幕可橫向滑動零溢位），循環常用字清怪 → 弱點（有則穿插）→ 紫金光環菁英簡碼破綻 → 3 段魔王戰（第 2 段為 2 字詞彙壓制）；15 連斬觸發「無雙覺醒」（`×1.35` 擊破與英雄腳下脈動光環，生命聖杯於護心模式降至 10 連斬）。
     - **「秘寶三選一」暫停式無壓力構築**：8 件可疊加秘寶（最高 Lv.3：疾風羽毛／戰神印記／聚能水晶／聖光盾紋／破城重錘爆擊 2 點破盾／拔刀古卷／奧義星盤／生命聖杯）；奪旗後自動暫停題目倒數與 3D 敵軍並鎖住非 `1`/`2`/`3` 按鍵（移除 8 秒強制倒數，領取後重設當題計時），桌機維持舞台底部浮動條（零 `backdrop-filter`、鍵盤 `1`／`2`／`3` 秒選），手機則於工作區中央展開寬敞垂直單欄卡片完整顯示敘述；已收集秘寶顯示於桌機左 HUD／手機左下角秘寶腰帶與結算卡。
   - **蝦米無雙 3D 戰鬥手感、地城氛圍 BGM、手機調優與移除機甲主題（v2.0，`dev` 分支）**：
     - **移除科幻機甲主題與資產**：刪除 `public/models/mecha/` 全部 8 個 `.glb` 模型及所有機甲程式碼／UI 切換鈕，保留純奇幻地城（模型資產由 6.6 MB 瘦身至 18 個 `.glb`＋6 張 `.png` 共 4.4 MB）；清理 `public/models/LICENSE.txt`（完整保留 KayKit CC0-1.0 授權聲明）；舊 `localStorage["boshiamy-arena-skin-v1"]` 若含 `"mecha"` 載入時自動遷移至 `"fantasy"`。
     - **打擊感與浮動飄字升級**：校準 `ARENA_3D_TUNING` 卡肉頓幀（重擊 26ms／爆擊 48ms／居合 54ms／奧義 62ms／必殺 72ms）、英雄出招前衝（`kickHeroLunge`）、敵軍擊飛浮空拋物線與落地彈跳（`bounced`＋碎屑粒子）、動態推鏡（`camZoomPunch`）、微幅傾角（`camRoll`）與雙正弦 trauma 震動；浮動打擊飄字採暗色徑向底襯（零 `backdrop-filter`）、高對比描邊與 `tabular-nums` 等寬數字，搭配 `prefers-reduced-motion` 安全降級。
     - **程序化地城低頻氛圍＋戰鼓 BGM**：於 `arenaAudio.ts` 實作零外部音檔之 Web Audio API 雙振盪器低頻 Pad＋低通濾波＋戰鼓排程器（隨 4 區地城切換 D/C/A/E 調性，並依 `standby`／`normal`／`high` 調整鼓點強度），於頂欄右上角提供高對比 SVG 音符獨立開關（`boshiamy-arena-bgm-v1`，預設關閉）；`sound.ts` 改為 SFX 與 BGM 雙旗標計數管理 iOS `audioSession.type`，僅於兩者皆關或分頁背景／暫停／卸載時釋放回 `"ambient"` 並 `suspend()`。
     - **直式手機視角、黑曜金鍵盤與震動開關**：依視窗寬高比平滑調整直式手機 FOV（`52→62`）與鏡頭構圖（`.arena3d-stage` `min-block-size: 196px`）；`OnScreenKeyboard` 換裝黑曜金按壓回饋（`is-pressed` 與 compositor `arenaKeyPop` 彈跳）；新增共用 `src/haptics.ts`（`boshiamy-haptic-v1`）支援按鍵／命中／爆擊／必殺／失誤震動節奏，並於手機設定抽屜與觸控暫停選單提供開關（iOS Safari 安全 no-op）。
     - **手機版單行 HUD 瘦身與安全區修正**：消除 `.arena3d-mobile-kb-wrap` 重複的 `safe-area-inset-bottom` 空白，並將 `@media (pointer: coarse)` 膠囊放大限定於 `min-width: 768px` 平板／桌機；手機戰鬥中頂欄收斂成單行（左上 `♥♥♥ Lv.X 段位 X斬`、右上迷你必殺條＋暫停選單鈕＋未解錯題紅點），左下僅留區域名稱與旗數（併入已獲秘寶膠囊），實測 `390×844` 頂欄僅 31–33px 高、3D 舞台拉升至 `495px`；職業快切、難度、街機／護心、音效、戰鼓、震動、設定、錯題與戰績統一收納至「備戰中」卡片與「暫停指揮選單」。
      - **手機觸控鍵盤防漏按重構、置中大空白鍵與智慧自動開火**：全站共用 `OnScreenKeyboard` 之字母鍵與第三排 `⌫` 改為 `pointerdown` 即時觸發上字（移除 `setPointerCapture` 與 `pointerup` 嚴格矩形判定、加入 `85ms` 最小按壓閃爍、防連擊 `click` 去重與原生 `touchend` 防穿透鬼點擊保護），底部動作鍵（`提示`／`空白開火`／`跳過`）於 `pointerdown` 即時震動與亮燈、改於終端 `click` 送出（杜絕最後一字切換畫面時誤觸新按鈕）；`.os-rows` 新增 `18px` 間隙吸附（零死區）、全鍵盤區套用 `touch-action: none` 防 iOS 誤觸捲動或 `pointercancel`；佈局升級為貼近手機輸入習慣的「第三排右側 `⌫`＋第四排置中大空白鍵」。`BattleArena3D` 同步修正 `typedRef` 與 `questionRef` 非同步競態（`setTypedSync`）並於選秘寶期間鎖定鍵盤輸入；新增 `evaluateArenaAutoFire` 智慧自動開火（`boshiamy-arena-autofire-v1`，觸控手機預設開啟、桌機預設關閉，可於手機備戰卡／暫停選單一鍵切換；唯一正解與簡碼立即送出，具自前綴重疊字保留 `240ms` 寬限期防吞字）。
    - **蝦米無雙 3D 七大全面升級與無雙為主軸定調（v2.0，`dev` `779c1a7`）**：
      - 後續產品與新功能開發全面聚焦於 **3D 蝦米無雙（`BattleArena3D`）**，經典模式保留不破壞並預計逐步退場；以下 7 項升級皆已原生融入 3D 無雙：
        1. **每日快刷副本（第 7 軌 `daily`）**：`arenaDailyLogic.ts` 以日期種子確定性生成 15 關（暖身→居合→弱點→詞彙→3 段魔王終戰），通關結算 `S+`–`C` 評價與 Emoji 戰績卡一鍵複製（獨立 `role="status"` live region），記錄連刷天數並納入 `BSM1:`。
        2. **武道稱號 ＆ 戰功勳章圖鑑**：`arenaAchievementLogic.ts` 定義 16 枚勳章與 6 階武道段位；戰績卷軸新增第 4 頁籤 `🏅 稱號勳章`，可配戴稱號並同步顯示於備戰卡、結算卡與每日戰績卡，戰鬥解鎖採非阻塞通知列（零 `backdrop-filter`，`800×640` 置頂避開右側按鈕）。
        3. **3D 地城視覺大拋光**：`arena3dEngine.ts` 沿用既有 `motesMesh` 實現 4 區差異化天氣粒子（零額外 draw call）、Zone 3 晨曦光束（僅該區 +1 draw call，遵循 `prefers-reduced-motion`）、魔王降臨鏡頭弧線＋落地雙震波／碎屑與 2.1s 非阻塞登場橫幅、奪旗金寶箱彈跳與雙光柱慶祝。
        4. **詞彙連打升級＋自訂詞庫**：`phraseLogic.ts` 新增弱點加權選詞、6 種詞彙子篩選（`全部`/`弱點`/`日常`/`成語`/`科技`/`自訂`）與 4 組台灣精選詞包；`ArenaCustomPhraseDialog.tsx` 以原生 `<dialog>` 管理上限 200 詞（桌機 `<textarea>` 批次貼上，手機嚴格零 `<input>`/`<textarea>` 採剪貼簿＋詞包），同步 `BSM1:`。
        5. **「慢字／猶豫鍵」診斷與弱鍵微光**：`slowLogic.ts` 追蹤 >2.5s 猶豫 EMA 與 <1.8s 連 2 次畢業；戰績卷軸弱點分頁新增 Top 10 慢字卡與一鍵「🔥 慢字特訓」，`OnScreenKeyboard` 支援可切換的 `is-weak-1`/`is-weak-2` 弱鍵微光，同步 `BSM1:`。
        6. **資料表瘦身與 `three-vendor` 拆包**：抽離 `src/charData.ts` 與 `src/rootData.ts`（`App.tsx` 由 238 KB 瘦身至約 175 KB），`vite.config.ts` 以 `manualChunks` 獨立拆出 `three-vendor` chunk；更新 12 支讀取字表之測試腳本。
        7. **v2.0.0 正式發佈前全面體檢**：`npm run build` 零錯誤、`dist/sw.js` 排除 `.glb`、`npm audit --omit=dev` 零漏洞、20 支邏輯測試與 `test-csp.mjs`／`test-arena-ui.mjs` 全綠、桌機／角落／中寬／手機四視窗零溢位與零隱私洩漏（`main` 未動，隨時可合併發佈）。
2. **查碼與生字本（`lookup`）**：
   - 自動辨識正查（輸入中文字，上限 400 字）與反查（輸入英文字碼，上限 12 組；支援無 ReDoS 雙指標 `*`／`?` 萬用字元反查，上限顯示 200 筆並標示符合碼），支援注音式 Ruby 排版檢視與繁簡異體字一併查碼。
   - 內建可收合離線「常用標點符號碼速查表」（`symbolTable.ts`，22 筆 7.0／J 版全形標點、引號書名號與括號連接號），支援分類篩選與一鍵複製符號／拆碼（獨立 `role="status"` 無障礙提示）。
   - 可將字詞一鍵加入／移除**生字本**，並直接進入 `WordbookPractice` 針對個人生字進行專項練習。
   - **全站打通**：於常用字／簡碼／詞彙／文章答題回饋、文章結算錯字、紀錄頁弱點排行與熱區圖、桌機按需展開常錯面板皆可直接收藏至生字本或一鍵跳轉查碼。
3. **學習紀錄、弱點閉環與備份（`history`）**：
   - 今日進度條、連續練習天數（streak）、近 7／30 天趨勢圖表、12 週練習熱圖、個人最佳成績（含無雙戰功卡與 `"無雙"` 模式篩選）與常錯字／字根弱項排行。
   - **弱點消退機制**：全練習模式（含限時挑戰與生字本複習）答對既有弱點字／字根時自動消退錯誤次數，歸零即移出弱點並顯示畢業回饋；常用字與簡碼模式開啟複習錯字時自動涵蓋全部 1,000 字／全部簡碼並暫時鎖定範圍按鈕（不覆寫原設定），複習清空後顯示溫和完成提示。
   - **26 鍵鍵盤弱點熱區圖**：以 QWERTY 三排鍵帽視覺化呈現 26 鍵失誤分布（支援綜合／字根／拆字切換），點選鍵帽可展開該鍵弱點字根與錯字並串接查碼與生字本。
   - **跨裝置壓縮同步碼與防重複智慧同步**：支援一鍵複製／貼上以瀏覽器原生 `CompressionStream("deflate-raw")` 編碼之 `BSM1:` 同步碼（具 512 KB 編碼上限與 2 MB 串流解壓 Zip-bomb 防護），搭配分裝置每日貢獻紀錄與冪等智慧同步（`sync`），在 Mac 與 iPhone 間反覆來回同步絕不灌水；同時保留 JSON 備份檔匯出／分享／合併／覆蓋匯入。
4. **外觀、音效、專注手感與行動端體驗**：
   - 四套主題（文房墨綠、鍵盤工作室、晴朗練功、極簡）× 明暗模式切換。
   - **桌機單欄主舞台與精簡進度條**：全面移除桌機右側欄（重複的字根圖改由工具列 `⌥K` 按需開啟），改為單欄置中寬舞台＋單行「今日進度條」（含弱點複習／生字本快捷鈕）＋預設收合、按需展開的「這輪最常錯的」面板；`落字雨` 採置中寬舞台與視窗自適應高度，筆電 `1280×760` 一屏全見。
   - **F3 桌機專注模式與跨裝置自動換題**：桌機練習模式支援「專注模式（`⌥Z`）」，隱藏頂欄、模式列、工具列、單行今日進度條、常錯面板與頁尾，保留居中放大主舞台與右上浮動「退出專注」鈕（`Esc` 維持跳題不誤退）；「答對自動下一題」移除手機限制，於桌機字根／常用字／簡碼工具列補上開關並與手機設定同步。
   - **F4 楷體字格與字級切換**：桌機主題彈窗與手機設定抽屜提供「預設黑體／楷體」與「標準／偏大」切換（純系統字型 fallback、不改 CSP），僅套用於題目大字格與字卡（反向認字根英文鍵帽維持等寬字體），並對楷體套用字重保護避免筆畫糊掉；設定納入 `BackupSettings` 白名單與備份還原。
   - **音遊式連擊與狂熱系統（Combo & Fever Mode）**：全 8 種練習與遊戲模式串接連擊狀態機（`idle` → `warm` → `hot` → `fever` 30+），搭配純 Web Audio C 大調五聲音階爬升／泛音／琶音和弦與柔和斷連音、`ComboHud` 浮層、Fever 舞台光暈、特效開關、`prefers-reduced-motion` 降級與個人最高連擊紀錄持久化。
   - 完整手機 RWD 佈局（`MobileChrome` 底部導覽＋設定抽屜＋`OnScreenKeyboard` 虛擬英文鍵盤，嚴守手機端零 `<input>`）。

### 已知限制

- **無雲端自動背景同步**：所有進度僅存於瀏覽器 `localStorage`，無後端帳號伺服器；跨裝置可透過「紀錄 → 跨裝置快速同步（`BSM1:` 同步碼）」一鍵複製貼上或「JSON 備份檔」匯出入轉移進度。
- **隨機維基文章需網路連線**：文章模式預設使用內建「離線精選」12 篇短文秒開即練；僅當主動切換「維基隨機」時才仰賴 `https://zh.wikipedia.org` API，連不上時也可一鍵改練「離線精選」或「自訂貼上」（其餘所有練習與查碼模式皆可完全離線使用）。
- **單檔結構仍偏大**：已將 `CHARS`/`ROOTS` 靜態字表拆離至 `src/charData.ts` 與 `src/rootData.ts`（相關測試腳本亦已改讀新路徑），但 `src/App.tsx`（約 175 KB）與 `src/BattleArena3D.tsx`（約 155 KB）未來若退場經典模式後可再進一步精簡。
- **CSP 限制內聯腳本與外部連線**：`index.html` 採嚴格 meta CSP，不可引入外部字型／CDN／第三方腳本，新增任何外部 API 連線前必先評估並更新 CSP 與 `test-csp.mjs`。
