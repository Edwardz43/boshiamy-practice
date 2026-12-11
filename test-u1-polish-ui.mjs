// Run against vite preview on http://127.0.0.1:4180/
import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const BASE = "http://127.0.0.1:4180/";

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

const errs = [];
const cspViolations = [];

function hook(p) {
  p.on("pageerror", (e) => errs.push("PAGEERROR " + e.message));
  p.on("console", (msg) => {
    if (msg.type() === "error") errs.push("CONSOLE " + msg.text());
  });
}

async function addCspListener(ctx) {
  await ctx.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (e) => {
      window.__cspViolations.push({
        effectiveDirective: e.effectiveDirective,
        blockedURI: e.blockedURI,
      });
    });
  });
}

async function checkNoOverflow(p, label) {
  const { sw, cw } = await p.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
  }));
  assert.ok(sw <= cw + 1, `${label}: horizontal overflow scrollWidth=${sw} > clientWidth=${cw}`);
}

async function checkMobileZeroInputs(p, label) {
  assert.equal(await p.locator("input").count(), 0, `${label}: mobile must keep 0 <input> elements`);
}

async function runMobilePolishSuite(scheme) {
  const label = `mobile-${scheme}`;
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    locale: "zh-TW",
    colorScheme: scheme,
  });
  await addCspListener(ctx);

  let wikiHits = 0;
  await ctx.route("https://zh.wikipedia.org/**", (route) => {
    wikiHits += 1;
    return route.abort();
  });

  const p = await ctx.newPage();
  hook(p);
  await p.goto(BASE, { waitUntil: "networkidle" });
  await checkMobileZeroInputs(p, `${label} initial`);
  await checkNoOverflow(p, `${label} initial`);

  // 1) 模式列滑動提示與自動置中
  await p.waitForSelector('[data-testid="mobile-mode-strip"]');
  const initialFadeRight = await p.getAttribute('[data-testid="mobile-mode-strip"]', "data-fade-right");
  const initialFadeLeft = await p.getAttribute('[data-testid="mobile-mode-strip"]', "data-fade-left");
  assert.equal(initialFadeRight, "true", `${label}: strip initial data-fade-right must be true`);
  assert.equal(initialFadeLeft, "false", `${label}: strip initial data-fade-left must be false`);

  // 透過設定抽屜切換至「限時挑戰」（避免 Playwright 點擊 strip 自身造成自動捲動干擾驗證）
  await p.click(".gear-btn");
  await p.waitForSelector('[data-testid="settings-sheet"]');
  await checkMobileZeroInputs(p, `${label} settings`);
  await p.locator('[data-testid="settings-sheet"] button.settings-chip:has-text("限時挑戰")').click();
  await p.click(".sheet-close");

  await p.waitForSelector('[data-testid="mobile-mode-strip"][data-fade-left="true"]', { timeout: 5000 });
  await p.waitForFunction(() => {
    const strip = document.querySelector('[data-testid="mobile-mode-strip"]');
    const btn = document.querySelector('[data-testid="mobile-mode-chip-timed"]');
    if (!strip || !btn) return false;
    const sr = strip.getBoundingClientRect();
    const br = btn.getBoundingClientRect();
    return br.left >= sr.left - 2 && br.right <= sr.right + 2;
  });
  await checkNoOverflow(p, `${label} after switch timed`);

  // 點擊最右側紀錄模式，確認滑到底時右緣淡出消失、左緣淡出存在
  await p.click('[data-testid="mobile-mode-chip-history"]');
  await p.waitForSelector('[data-testid="history-root"]');
  await p.waitForSelector('[data-testid="mobile-mode-strip"][data-fade-left="true"][data-fade-right="false"]', {
    timeout: 5000,
  });
  // 紀錄頁僅允許隱藏的檔案匯入 input，不可有任何文字輸入框
  assert.equal(await p.locator('input:not([type="file"])').count(), 0, `${label} history: must have 0 non-file inputs`);
  assert.equal(await p.locator('input[data-testid="history-import-input"]').count(), 1);
  await checkNoOverflow(p, `${label} history`);

  // 3) 紀錄頁無重複手機底部備份列
  assert.equal(await p.locator(".mobile-footer").count(), 0, `${label}: history mobile must omit .mobile-footer`);
  assert.equal(await p.locator('[data-testid="history-export"]').count(), 1, `${label}: in-page export must stay`);

  // 2) 高螢幕手機主舞台垂直置中（常用字）與答錯展開不裁切頂部
  await p.click('[data-testid="mobile-mode-chip-chars"]');
  await p.waitForSelector(".mobile-q .mobile-glyph");
  const centerMetrics = await p.evaluate(() => {
    const stage = document.querySelector(".mobile-stage");
    const q = document.querySelector(".mobile-stage .mobile-q");
    if (!stage || !q) return null;
    const sr = stage.getBoundingClientRect();
    const qr = q.getBoundingClientRect();
    return {
      topGap: qr.top - sr.top,
      bottomGap: sr.bottom - qr.bottom,
      stageTop: sr.top,
      qTop: qr.top,
    };
  });
  assert.ok(centerMetrics, `${label}: missing mobile-stage or mobile-q`);
  assert.ok(centerMetrics.topGap > 20, `${label}: .mobile-q should be vertically centered, got topGap=${centerMetrics.topGap}`);
  assert.ok(
    Math.abs(centerMetrics.topGap - centerMetrics.bottomGap) <= 24,
    `${label}: .mobile-q vertical centering imbalanced: topGap=${centerMetrics.topGap}, bottomGap=${centerMetrics.bottomGap}`,
  );

  for (let i = 0; i < 4; i++) {
    await p.locator('.os-key[aria-label="q"]').tap();
  }
  await p.getByRole("button", { name: "送出", exact: true }).tap();
  await p.waitForSelector('[data-testid="keycap-breakdown"]');
  const expandedMetrics = await p.evaluate(() => {
    const stage = document.querySelector(".mobile-stage");
    const q = document.querySelector(".mobile-stage .mobile-q");
    if (!stage || !q) return null;
    const sr = stage.getBoundingClientRect();
    const qr = q.getBoundingClientRect();
    return { stageTop: sr.top, qTop: qr.top };
  });
  assert.ok(
    expandedMetrics && expandedMetrics.qTop >= expandedMetrics.stageTop - 2,
    `${label}: expanded .mobile-q top clipped: ${JSON.stringify(expandedMetrics)}`,
  );
  await checkMobileZeroInputs(p, `${label} chars expanded`);
  await checkNoOverflow(p, `${label} chars expanded`);

  // 4) 查碼提示換行修正
  await p.click('[data-testid="mobile-mode-chip-lookup"]');
  await p.waitForSelector('[data-testid="lookup-input"]');
  const ph = await p.getAttribute('[data-testid="lookup-input"]', "placeholder");
  assert.equal(
    ph,
    "輸入或貼上中文字，例如：嘸蝦米\n也可以輸入英文字碼反查，例如：ab",
    `${label}: lookup placeholder mismatch: ${JSON.stringify(ph)}`,
  );
  assert.ok(!ph.includes("　　"), `${label}: lookup placeholder must not contain consecutive full-width spaces`);
  await checkNoOverflow(p, `${label} lookup`);

  // 5) 文章模式預設離線秒開（維基完全封鎖且 0 請求）
  await p.click('[data-testid="mobile-mode-chip-article"]');
  await p.waitForSelector('[data-testid="article-passage"]');
  const artTitle = (await p.locator(".article-title").textContent()) || "";
  assert.ok(artTitle.includes("離線精選"), `${label}: article default must be 離線精選, got ${artTitle}`);
  assert.equal(wikiHits, 0, `${label}: default article mode must make 0 wiki requests`);
  const srcIds = await p.locator(".article-source-bar button").evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
  assert.deepEqual(srcIds, ["article-src-offline", "article-src-wiki", "article-src-custom"]);
  await checkMobileZeroInputs(p, `${label} article`);
  await checkNoOverflow(p, `${label} article`);

  cspViolations.push(...(await p.evaluate(() => window.__cspViolations || [])));
  await ctx.close();
}

async function runDesktopPolishSuite(scheme) {
  const label = `desktop-${scheme}`;
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    locale: "zh-TW",
    colorScheme: scheme,
  });
  await addCspListener(ctx);

  let wikiHits = 0;
  await ctx.route("https://zh.wikipedia.org/**", (route) => {
    wikiHits += 1;
    return route.abort();
  });

  const p = await ctx.newPage();
  hook(p);
  await p.goto(BASE, { waitUntil: "networkidle" });
  await checkNoOverflow(p, `${label} initial`);

  // 4) 查碼提示換行修正
  await p.keyboard.press("Alt+Digit5");
  await p.waitForSelector('[data-testid="lookup-input"]');
  const ph = await p.getAttribute('[data-testid="lookup-input"]', "placeholder");
  assert.equal(
    ph,
    "輸入或貼上中文字，例如：嘸蝦米\n也可以輸入英文字碼反查，例如：ab",
    `${label}: lookup placeholder mismatch: ${JSON.stringify(ph)}`,
  );
  await checkNoOverflow(p, `${label} lookup`);

  // 5) 文章模式預設離線秒開
  await p.keyboard.press("Alt+Digit4");
  await p.waitForSelector('[data-testid="article-passage"]');
  const artTitle = (await p.locator(".article-title").textContent()) || "";
  assert.ok(artTitle.includes("離線精選"), `${label}: article default must be 離線精選, got ${artTitle}`);
  assert.equal(wikiHits, 0, `${label}: default article mode must make 0 wiki requests`);
  const srcIds = await p.locator(".article-source-bar button").evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
  assert.deepEqual(srcIds, ["article-src-offline", "article-src-wiki", "article-src-custom"]);
  await checkNoOverflow(p, `${label} article`);

  cspViolations.push(...(await p.evaluate(() => window.__cspViolations || [])));
  await ctx.close();
}

async function runWeakReviewHighlightSuite(isMobile, scheme) {
  const label = `${isMobile ? "mobile" : "desktop"}-review-${scheme}`;

  // A) 字根複習（僅注入 missRoots，確保留在字根模式測正/反向）
  {
    const ctx = await browser.newContext({
      viewport: isMobile ? { width: 390, height: 844 } : { width: 1280, height: 900 },
      ...(isMobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
      locale: "zh-TW",
      colorScheme: scheme,
    });
    await addCspListener(ctx);
    await ctx.addInitScript(() => {
      localStorage.setItem(
        "boshiamy-practice-stats-v1",
        JSON.stringify({ ok: 6, tried: 8, streak: 0, missChars: {}, missRoots: { "d:日": 2 } }),
      );
      localStorage.setItem("boshiamy-auto-next-v2", "0");
    });

    const p = await ctx.newPage();
    hook(p);
    await p.goto(BASE, { waitUntil: "networkidle" });

    if (isMobile) {
      await checkMobileZeroInputs(p, `${label} roots idle`);
      await p.click('[data-testid="mobile-weak-cta"]');
      await p.waitForSelector('[data-testid="mobile-review-badge"]');
      const badgeText = (await p.locator('[data-testid="mobile-review-badge"]').textContent())?.trim();
      assert.equal(badgeText, "弱點複習中 · 結束", `${label}: mobile review badge text mismatch`);
      const fwdCap = (await p.locator(".mobile-q .mobile-caption").first().textContent())?.trim() || "";
      assert.match(fwdCap, /^複習弱點（剩 1 個字根）· /);

      // 切換字根反向「看按鍵認字根」
      await p.click(".gear-btn");
      await p.waitForSelector('[data-testid="settings-sheet"]');
      await p.getByRole("button", { name: "看按鍵認字根", exact: true }).click();
      await p.click(".sheet-close");
      await p.waitForTimeout(50);
      const revCap = (await p.locator(".mobile-q .mobile-caption").first().textContent())?.trim() || "";
      assert.equal(revCap, "複習弱點（剩 1 個字根）· 看按鍵認字根");

      // 點擊頂部徽章退出複習
      await p.click('[data-testid="mobile-review-badge"]');
      await p.waitForSelector('[data-testid="mobile-weak-cta"]');
      assert.equal(await p.locator('[data-testid="mobile-review-badge"]').count(), 0);
      const exitedCap = (await p.locator(".mobile-q .mobile-caption").first().textContent())?.trim() || "";
      assert.equal(exitedCap, "這個鍵的字根是哪一個？");
      await checkMobileZeroInputs(p, `${label} roots exited`);
      await checkNoOverflow(p, `${label} roots`);
    } else {
      await p.click('[data-testid="today-review-cta"]');
      await p.waitForSelector('.stage-meta.is-review[data-review="true"]');
      const fwdMeta = (await p.locator('.stage-meta.is-review[data-review="true"]').textContent())?.trim() || "";
      assert.match(fwdMeta, /^複習弱點（剩 1 個字根）· /);

      // 切至反向「看按鍵認字根」
      await p.getByRole("button", { name: /看按鍵認字根/ }).click();
      await p.waitForTimeout(50);
      const revMeta = (await p.locator('.stage-meta.is-review[data-review="true"]').textContent())?.trim() || "";
      assert.equal(revMeta, "複習弱點（剩 1 個字根）· 看按鍵認字根");

      // 退出複習後 .is-review 消失且恢復原文字
      await p.getByRole("button", { name: /複習錯字/ }).click();
      await p.waitForTimeout(50);
      assert.equal(await p.locator('.stage-meta.is-review').count(), 0);
      assert.equal((await p.locator(".stage-card .stage-meta").first().textContent())?.trim(), "看按鍵認字根");
      await checkNoOverflow(p, `${label} roots`);
    }

    cspViolations.push(...(await p.evaluate(() => window.__cspViolations || [])));
    await ctx.close();
  }

  // B) 常用字／簡碼複習高亮（桌機 .stage-meta.is-review + 手機 mobile-review-badge）
  {
    const ctx = await browser.newContext({
      viewport: isMobile ? { width: 390, height: 844 } : { width: 1280, height: 900 },
      ...(isMobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
      locale: "zh-TW",
      colorScheme: scheme,
    });
    await addCspListener(ctx);
    await ctx.addInitScript(() => {
      localStorage.setItem(
        "boshiamy-practice-stats-v1",
        JSON.stringify({ ok: 6, tried: 8, streak: 0, missChars: { 我: 1 }, missRoots: {} }),
      );
      localStorage.setItem("boshiamy-auto-next-v2", "0");
    });

    const p = await ctx.newPage();
    hook(p);
    await p.goto(BASE, { waitUntil: "networkidle" });

    if (isMobile) {
      await p.click('[data-testid="mobile-weak-cta"]');
      await p.waitForSelector('[data-testid="mobile-review-badge"]');
      const charCap = (await p.locator(".mobile-q .mobile-caption.is-review").first().textContent())?.trim() || "";
      assert.match(charCap, /^複習弱點（全部範圍・剩 1 字）· 教育部字頻第/);
      await p.click('[data-testid="mobile-review-badge"]');
      await p.waitForSelector('[data-testid="mobile-weak-cta"]');
      await checkMobileZeroInputs(p, `${label} chars exited`);
    } else {
      await p.click('[data-testid="today-review-cta"]');
      await p.waitForSelector('.stage-meta.is-review[data-review="true"]');
      const charMeta = (await p.locator('.stage-meta.is-review[data-review="true"]').textContent())?.trim() || "";
      assert.match(charMeta, /^複習弱點（全部範圍・剩 1 字）· 教育部字頻第/);
    }

    cspViolations.push(...(await p.evaluate(() => window.__cspViolations || [])));
    await ctx.close();
  }
}

try {
  for (const scheme of ["light", "dark"]) {
    await runMobilePolishSuite(scheme);
    await runDesktopPolishSuite(scheme);
    await runWeakReviewHighlightSuite(false, scheme);
    await runWeakReviewHighlightSuite(true, scheme);
  }
} finally {
  await browser.close();
}

assert.equal(errs.length, 0, "Runtime errors:\n" + errs.join("\n"));
assert.equal(cspViolations.length, 0, "CSP violations:\n" + JSON.stringify(cspViolations));
console.log("test-u1-polish-ui: ALL PASSED (desktop + mobile, light + dark)");
