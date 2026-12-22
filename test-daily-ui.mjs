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

// 1) Desktop (1280x900, light): full 15-question official run + copy + reload persistence + replay safety + history check
{
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    locale: "zh-TW",
    colorScheme: "light",
  });
  await addCspListener(ctx);
  const p = await ctx.newPage();
  hook(p);

  await p.goto(BASE, { waitUntil: "networkidle" });
  await p.keyboard.press("Alt+Digit9");
  await p.waitForSelector('[data-testid="fun-game-daily"]');
  assert.equal(await p.locator('[data-testid="daily-unread-dot"]').count(), 1, "unread dot shown before completion");

  await p.click('[data-testid="fun-game-daily"]');
  await p.waitForSelector('[data-testid="daily-start-btn"]');
  await checkNoOverflow(p, "desktop daily lobby");

  // Give loadTable a moment so boss #15 uses liu-table.json
  await p.waitForTimeout(200);
  await p.click('[data-testid="daily-start-btn"]');
  await p.waitForSelector('[data-testid="daily-input"]');

  for (let i = 0; i < 15; i++) {
    const progress = (await p.locator('[data-testid="daily-progress"]').textContent()) ?? "";
    assert.ok(progress.includes(`第 ${i + 1} / 15`), `Expected progress ${i + 1}/15, got ${progress}`);
    const kind = (await p.locator('[data-testid="daily-kind-badge"]').textContent()) ?? "";
    if (i >= 6 && i <= 10) assert.ok(kind.includes("簡碼"), `Q${i + 1} should be short code, got ${kind}`);
    if (i >= 11 && i <= 13) assert.ok(kind.includes("弱點"), `Q${i + 1} should be weak, got ${kind}`);
    if (i === 14) assert.ok(kind.includes("魔王"), `Q15 should be boss, got ${kind}`);

    if (i === 13) {
      // Intentionally answer Q14 wrong to verify feedback + star + next button
      await p.fill('[data-testid="daily-input"]', "zzzzzz");
      await p.keyboard.press("Enter");
      await p.waitForSelector('[data-testid="daily-feedback"].is-bad');
      assert.equal(await p.locator('[data-testid="daily-star-btn"]').count(), 1);
      await p.click('[data-testid="daily-next-btn"]');
      continue;
    }

    const ans = await p.locator('[data-testid="daily-stage"]').getAttribute("data-answer");
    assert.ok(ans, `Q${i + 1} missing data-answer`);
    await p.fill('[data-testid="daily-input"]', ans);
    await p.keyboard.press("Enter");
    await p.waitForSelector('[data-testid="daily-feedback"].is-ok');
    await p.keyboard.press("Enter");
  }

  await p.waitForSelector('[data-testid="daily-result"]');
  assert.equal(await p.locator('[data-testid="daily-unread-dot"]').count(), 0, "unread dot cleared after completion");
  const gridText = (await p.locator('[data-testid="daily-emoji-grid"]').textContent()) ?? "";
  assert.ok(gridText.includes("👑"), `Expected boss crown in emoji grid, got ${gridText}`);
  assert.ok(gridText.includes("🟥"), `Expected miss tile in emoji grid, got ${gridText}`);
  assert.equal(await p.locator('[data-testid="daily-emoji-grid"] .daily-emoji-tile').count(), 15);
  assert.ok(((await p.locator('[data-testid="daily-result-badge"]').textContent()) ?? "").includes("正式戰績"));
  await checkNoOverflow(p, "desktop daily result");

  // Copy share card (clipboard may fall back to textarea in headless)
  await p.click('[data-testid="daily-copy-btn"]');
  await p.waitForSelector('[data-testid="daily-copy-msg"]');
  const hasFallback = await p.locator('[data-testid="daily-copy-fallback"]').count();
  if (hasFallback > 0) {
    const val = await p.locator('[data-testid="daily-copy-fallback"]').inputValue();
    assert.ok(val.includes("🦐 蝦米日報"), `Share card fallback mismatch: ${val}`);
  }

  const savedOfficial = await p.evaluate(() => JSON.parse(localStorage.getItem("boshiamy-bests-v1") || "{}").dailyChallenge);
  assert.ok(savedOfficial, "dailyChallenge persisted in bests");
  assert.equal(savedOfficial.bestStreak, 1);

  // Reload: stays on daily tab and shows official summary
  await p.reload({ waitUntil: "networkidle" });
  await p.keyboard.press("Alt+Digit9");
  await p.waitForSelector('[data-testid="daily-official-summary"]');
  const summaryText = (await p.locator('[data-testid="daily-official-summary"]').textContent()) ?? "";
  assert.ok(summaryText.includes("14/15"), `Expected 14/15 in official summary, got ${summaryText}`);

  // Start replay mode and verify replay tag + official record unchanged
  await p.click('[data-testid="daily-start-btn"]');
  await p.waitForSelector('[data-testid="daily-input"]');
  assert.ok(((await p.locator(".daily-replay-tag").textContent()) ?? "").includes("練習模式"));
  const afterReplayStart = await p.evaluate(() => JSON.parse(localStorage.getItem("boshiamy-bests-v1") || "{}").dailyChallenge);
  assert.deepEqual(afterReplayStart, savedOfficial);

  // History mode shows best streak & daily filter
  await p.keyboard.press("Alt+Digit6");
  await p.waitForSelector('[data-testid="history-root"]');
  assert.equal(await p.locator('[data-testid="history-filter-daily"]').count(), 1);
  const dailyBestPill = (await p.locator('[data-testid="history-best-daily"]').textContent()) ?? "";
  assert.ok(dailyBestPill.includes("蝦米日報最長連勝：1 天"), `Got: ${dailyBestPill}`);
  await checkNoOverflow(p, "desktop history daily best");

  const v = await p.evaluate(() => window.__cspViolations || []);
  cspViolations.push(...v.map((x) => ({ ctx: "desktop", ...x })));
  await ctx.close();
}

// 2) Mobile (390x844, light & dark): zero <input>, zero overflow, OnScreenKeyboard flow
for (const scheme of ["light", "dark"]) {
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
  const p = await ctx.newPage();
  hook(p);

  await p.goto(BASE, { waitUntil: "networkidle" });
  await p.click('[data-testid="mobile-mode-chip-fun"]');
  await p.waitForSelector('[data-testid="fun-game-daily"]');
  await p.click('[data-testid="fun-game-daily"]');
  await p.waitForSelector('[data-testid="daily-start-btn"]');
  await checkMobileZeroInputs(p, `${label} lobby`);
  await checkNoOverflow(p, `${label} lobby`);

  await p.click('[data-testid="daily-start-btn"]');
  await p.waitForSelector('[data-testid="daily-typed-display"]');
  await checkMobileZeroInputs(p, `${label} Q1`);
  await checkNoOverflow(p, `${label} Q1`);

  // Answer Q1 correctly via OnScreenKeyboard
  const ans1 = await p.locator('[data-testid="daily-stage"]').getAttribute("data-answer");
  for (const ch of ans1) {
    await p.locator(`.os-key[aria-label="${ch}"]`).tap();
  }
  await p.getByRole("button", { name: "送出", exact: true }).tap();
  await p.waitForSelector('[data-testid="daily-feedback"].is-ok');
  await p.waitForTimeout(550);

  // Answer Q2 wrong via OnScreenKeyboard
  await p.locator('.os-key[aria-label="z"]').tap();
  await p.locator('.os-key[aria-label="z"]').tap();
  await p.locator('.os-key[aria-label="z"]').tap();
  await p.getByRole("button", { name: "送出", exact: true }).tap();
  await p.waitForSelector('[data-testid="daily-feedback"].is-bad');
  await checkMobileZeroInputs(p, `${label} Q2 wrong`);
  await checkNoOverflow(p, `${label} Q2 wrong`);

  const v = await p.evaluate(() => window.__cspViolations || []);
  cspViolations.push(...v.map((x) => ({ ctx: label, ...x })));
  await ctx.close();
}

await browser.close();

assert.equal(errs.length, 0, "Runtime errors:\n" + errs.join("\n"));
assert.equal(cspViolations.length, 0, "CSP violations:\n" + JSON.stringify(cspViolations, null, 2));
console.log("DAILY UI TEST PASS");
