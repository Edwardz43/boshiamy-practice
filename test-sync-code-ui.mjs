// Run against vite preview on http://127.0.0.1:4180/
import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const BASE = "http://127.0.0.1:4180/";
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

const pageErrs = [];
const consoleErrs = [];
const cspViolations = [];

function hookPage(p) {
  p.on("pageerror", (e) => pageErrs.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") consoleErrs.push(m.text());
  });
}

async function collectCsp(p) {
  const list = await p.evaluate(() => window.__cspViolations || []);
  for (const v of list) cspViolations.push(v);
}

async function openHistory(p, mobile) {
  if (mobile) {
    if (await p.locator('[data-testid="mobile-mode-chip-history"]').count()) {
      await p.click('[data-testid="mobile-mode-chip-history"]');
    } else {
      await p.click(".gear-btn");
      await p.click('.settings-chip:has-text("紀錄")');
      await p.click(".sheet-close");
    }
  } else {
    if (await p.locator('[data-testid="arena3d-exit-classic"]').count()) {
      await p.click('[data-testid="arena3d-exit-classic"]');
    }
    await p.click('[role=tab]:has-text("紀錄")');
  }
  await p.waitForSelector('[data-testid="history-sync-card"]');
}

async function readStorage(p) {
  return p.evaluate(() => ({
    deviceId: localStorage.getItem("boshiamy-device-id-v1"),
    stats: JSON.parse(localStorage.getItem("boshiamy-practice-stats-v1") || "null"),
    history: JSON.parse(localStorage.getItem("boshiamy-practice-history-v1") || "null"),
    wordbook: JSON.parse(localStorage.getItem("boshiamy-wordbook-v1") || "[]"),
    bestCombo: Number(localStorage.getItem("boshiamy-best-combo-v1") || "0"),
    autoNext: localStorage.getItem("boshiamy-auto-next-v2"),
    theme: localStorage.getItem("boshiamy-theme-v1"),
  }));
}

async function createDeviceContext({
  viewport,
  isMobile,
  hasTouch,
  deviceScaleFactor,
  colorScheme,
  deviceId,
  stats,
  history,
  wordbook,
  bestCombo,
  autoNext,
  theme,
  clipboardReject = false,
}) {
  const ctx = await browser.newContext({
    viewport,
    isMobile: !!isMobile,
    hasTouch: !!hasTouch,
    deviceScaleFactor,
    locale: "zh-TW",
    colorScheme,
  });
  await ctx.addInitScript(
    ({ deviceId, stats, history, wordbook, bestCombo, autoNext, theme, clipboardReject }) => {
      window.__cspViolations = [];
      document.addEventListener("securitypolicyviolation", (e) => {
        window.__cspViolations.push({
          effectiveDirective: e.effectiveDirective,
          blockedURI: e.blockedURI,
        });
      });

      if (!localStorage.getItem("__sync_seeded")) {
        localStorage.setItem("__sync_seeded", "1");
        if (deviceId) localStorage.setItem("boshiamy-device-id-v1", deviceId);
        if (stats) localStorage.setItem("boshiamy-practice-stats-v1", JSON.stringify(stats));
        if (history) localStorage.setItem("boshiamy-practice-history-v1", JSON.stringify(history));
        if (wordbook) localStorage.setItem("boshiamy-wordbook-v1", JSON.stringify(wordbook));
        if (bestCombo != null) localStorage.setItem("boshiamy-best-combo-v1", String(bestCombo));
        if (autoNext != null) localStorage.setItem("boshiamy-auto-next-v2", autoNext ? "1" : "0");
        if (theme) localStorage.setItem("boshiamy-theme-v1", theme);
      }

      window.__copiedSyncText = "";
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (text) => {
            if (clipboardReject) throw new Error("Clipboard write blocked");
            window.__copiedSyncText = text;
          },
          readText: async () => window.__copiedSyncText || "",
        },
      });
    },
    { deviceId, stats, history, wordbook, bestCombo, autoNext, theme, clipboardReject },
  );
  const page = await ctx.newPage();
  hookPage(page);
  await page.goto(BASE, { waitUntil: "networkidle" });
  return { ctx, page };
}

async function runCrossDeviceFlow(label, ctxAOpts, ctxBOpts, mobileA, mobileB) {
  const date = "2026-11-30";
  const devA = "dev_aaaa1111";
  const devB = "dev_bbbb2222";

  const devAInit = {
    ...ctxAOpts,
    deviceId: devA,
    stats: { ok: 8, tried: 10, streak: 4, missChars: { 難: 2, 我: 1 }, missRoots: { "a:日": 3 } },
    history: {
      days: { [date]: { date, chars: { tried: 10, ok: 8, ms: 12000 } } },
      byDevice: { [devA]: { [date]: { date, chars: { tried: 10, ok: 8, ms: 12000 } } } },
    },
    wordbook: ["龍", "龜"],
    bestCombo: 32,
    autoNext: false,
    theme: "ink",
  };
  const devBInit = {
    ...ctxBOpts,
    deviceId: devB,
    stats: { ok: 5, tried: 6, streak: 1, missChars: { 難: 1, 學: 4 }, missRoots: { "a:日": 4 } },
    history: {
      days: { [date]: { date, chars: { tried: 6, ok: 5, ms: 9000 } } },
      byDevice: { [devB]: { [date]: { date, chars: { tried: 6, ok: 5, ms: 9000 } } } },
    },
    wordbook: ["學"],
    bestCombo: 15,
    autoNext: true,
    theme: "studio",
  };

  const A = await createDeviceContext(devAInit);
  const B = await createDeviceContext(devBInit);

  await openHistory(A.page, mobileA);
  await openHistory(B.page, mobileB);

  // Check zero <input> inside sync card and no horizontal overflow on mobile
  assert.equal(await A.page.locator('[data-testid="history-sync-card"] input[type="text"]').count(), 0);
  assert.equal(await B.page.locator('[data-testid="history-sync-card"] input[type="text"]').count(), 0);

  // Step 1: A copies sync code
  await A.page.click('[data-testid="sync-copy-btn"]');
  await A.page.waitForSelector('[data-testid="history-msg"]');
  const msgA = await A.page.locator('[data-testid="history-msg"]').innerText();
  assert.match(msgA, /已複製同步碼/);
  const codeA = await A.page.evaluate(() => window.__copiedSyncText);
  assert.ok(codeA.startsWith("BSM1:"), "copied sync code should start with BSM1:");

  // Step 2: B pastes A's code (with lowercase bsm1: prefix + line breaks) & runs smart sync
  await B.page.click('[data-testid="sync-paste-toggle"]');
  await B.page.waitForSelector('[data-testid="sync-paste-panel"]');
  assert.equal(await B.page.locator('[data-testid="history-sync-card"] input[type="text"]').count(), 0);

  const pasteInput = B.page.locator('[data-testid="sync-paste-input"]');
  assert.equal(await pasteInput.getAttribute("autocapitalize"), "none");
  assert.equal(await pasteInput.getAttribute("autocorrect"), "off");
  assert.equal(await pasteInput.getAttribute("autocomplete"), "off");
  assert.equal(await pasteInput.getAttribute("spellcheck"), "false");

  const noisyCodeA = "bsm1:" + codeA.slice(5, 15) + "\n" + codeA.slice(15);
  await pasteInput.fill(noisyCodeA);
  await B.page.click('[data-testid="sync-decode-btn"]');
  await B.page.waitForSelector('[data-testid="history-import-panel"]');

  if (mobileB) {
    const sw = await B.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(sw <= 1, `mobile B horizontal overflow with panels open: ${sw}`);
  }

  await B.page.click('[data-testid="history-import-sync"]');
  await B.page.waitForSelector('[data-testid="history-msg"]');

  const bAfter1 = await readStorage(B.page);
  assert.equal(bAfter1.history.days[date].chars.tried, 16);
  assert.equal(bAfter1.history.days[date].chars.ok, 13);
  assert.equal(bAfter1.stats.tried, 16);
  assert.equal(bAfter1.stats.ok, 13);
  assert.equal(bAfter1.stats.streak, 1, "smart sync keeps B streak");
  assert.equal(bAfter1.stats.missChars["難"], 2);
  assert.equal(bAfter1.stats.missChars["學"], 4);
  assert.equal(bAfter1.stats.missRoots["a:日"], 4);
  assert.deepEqual(new Set(bAfter1.wordbook), new Set(["龍", "龜", "學"]));
  assert.equal(bAfter1.bestCombo, 32);
  assert.equal(bAfter1.autoNext, "1", "smart sync preserves B autoNext");
  assert.equal(bAfter1.theme, "studio", "smart sync preserves B theme");

  // Step 3: B copies sync code back to A
  await B.page.click('[data-testid="sync-copy-btn"]');
  await B.page.waitForSelector('[data-testid="history-msg"]');
  const codeB = await B.page.evaluate(() => window.__copiedSyncText);
  assert.ok(codeB.startsWith("BSM1:"));

  await A.page.click('[data-testid="sync-paste-toggle"]');
  await A.page.fill('[data-testid="sync-paste-input"]', codeB);
  await A.page.click('[data-testid="sync-decode-btn"]');
  await A.page.waitForSelector('[data-testid="history-import-panel"]');

  if (mobileA) {
    const sw = await A.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(sw <= 1, `mobile A horizontal overflow with panels open: ${sw}`);
  }

  await A.page.click('[data-testid="history-import-sync"]');
  await A.page.waitForSelector('[data-testid="history-msg"]');

  const aAfter1 = await readStorage(A.page);
  assert.equal(aAfter1.history.days[date].chars.tried, 16);
  assert.equal(aAfter1.history.days[date].chars.ok, 13);
  assert.equal(aAfter1.stats.tried, 16);
  assert.equal(aAfter1.stats.ok, 13);
  assert.equal(aAfter1.stats.streak, 4, "smart sync keeps A streak");
  assert.equal(aAfter1.autoNext, "0", "smart sync preserves A autoNext");
  assert.equal(aAfter1.theme, "ink", "smart sync preserves A theme");
  assert.deepEqual(new Set(aAfter1.wordbook), new Set(["龍", "龜", "學"]));
  assert.equal(aAfter1.bestCombo, 32);

  // Step 4: A -> B again (must be completely idempotent, zero inflation)
  await A.page.click('[data-testid="sync-copy-btn"]');
  const codeA2 = await A.page.evaluate(() => window.__copiedSyncText);
  await B.page.click('[data-testid="sync-paste-toggle"]');
  await B.page.fill('[data-testid="sync-paste-input"]', codeA2);
  await B.page.click('[data-testid="sync-decode-btn"]');
  await B.page.waitForSelector('[data-testid="history-import-panel"]');
  await B.page.click('[data-testid="history-import-sync"]');

  const bAfter2 = await readStorage(B.page);
  assert.equal(bAfter2.history.days[date].chars.tried, 16);
  assert.equal(bAfter2.history.days[date].chars.ok, 13);
  assert.equal(bAfter2.stats.tried, 16);
  assert.equal(bAfter2.stats.ok, 13);
  assert.equal(bAfter2.stats.missChars["難"], 2);
  assert.equal(bAfter2.stats.missRoots["a:日"], 4);

  // Step 5: Invalid sync code shows error without mutating existing records
  await B.page.click('[data-testid="sync-paste-toggle"]');
  await B.page.fill('[data-testid="sync-paste-input"]', "NOT_A_SYNC_CODE");
  await B.page.click('[data-testid="sync-decode-btn"]');
  await B.page.waitForSelector('[data-testid="history-err"]');
  const errText = await B.page.locator('[data-testid="history-err"]').innerText();
  assert.match(errText, /BSM1:/);
  const bAfterErr = await readStorage(B.page);
  assert.equal(bAfterErr.stats.tried, 16);
  assert.equal(bAfterErr.history.days[date].chars.tried, 16);

  await collectCsp(A.page);
  await collectCsp(B.page);
  await A.ctx.close();
  await B.ctx.close();
  console.log(`${label} cross-device sync ok`);
}

// Desktop (1280x900) <-> Mobile (390x780), light & dark
await runCrossDeviceFlow(
  "desktop-light <-> mobile-light",
  { viewport: { width: 1280, height: 900 }, colorScheme: "light" },
  { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, colorScheme: "light" },
  false,
  true,
);

await runCrossDeviceFlow(
  "mobile-dark <-> desktop-dark",
  { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, colorScheme: "dark" },
  { viewport: { width: 1280, height: 900 }, colorScheme: "dark" },
  true,
  false,
);

// Clipboard fallback + live deviceId recording check (mobile 390x780 dark)
{
  const { ctx, page } = await createDeviceContext({
    viewport: { width: 390, height: 780 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    colorScheme: "dark",
    clipboardReject: true,
  });

  // Answer a root question via on-screen keyboard to verify live byDevice recording
  if (await page.locator('[data-testid="mobile-mode-chip-roots"]').count()) {
    await page.click('[data-testid="mobile-mode-chip-roots"]');
    await page.waitForTimeout(150);
  }
  await page.locator('.os-key[aria-label="a"]').tap();
  await page.click(".os-action.is-primary");
  await page.waitForTimeout(120);

  const live = await readStorage(page);
  assert.match(live.deviceId || "", /^dev_[a-z0-9]{8}$/);
  assert.ok(live.history?.byDevice?.[live.deviceId], "live practice should populate history.byDevice[deviceId]");

  await openHistory(page, true);
  await page.click('[data-testid="sync-copy-btn"]');
  await page.waitForSelector('[data-testid="sync-copy-fallback"]');
  const fallbackEl = page.locator('[data-testid="sync-copy-fallback"]');
  assert.equal(await fallbackEl.getAttribute("spellcheck"), "false");
  const fallbackVal = await fallbackEl.inputValue();
  assert.ok(fallbackVal.startsWith("BSM1:"), "fallback textarea should hold valid sync code");
  assert.equal(await page.locator('[data-testid="history-sync-card"] input[type="text"]').count(), 0);

  const sw = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(sw <= 1, `mobile fallback horizontal overflow: ${sw}`);

  await collectCsp(page);
  await ctx.close();
  console.log("clipboard fallback & live deviceId recording ok");
}

await browser.close();
assert.equal(cspViolations.length, 0, "CSP violations: " + JSON.stringify(cspViolations));
assert.equal(pageErrs.length, 0, "page errors: " + pageErrs.join(" | "));
assert.equal(consoleErrs.length, 0, "console errors: " + consoleErrs.join(" | "));
console.log("SYNC CODE UI ALL OK");
