// Run with preview server on http://127.0.0.1:4180/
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

async function attachCsp(ctx) {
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
  const sw = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(sw <= 0, `${label}: horizontal overflow ${sw}px`);
}

// ---- Desktop (1280x900) ----
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "zh-TW" });
  await attachCsp(ctx);
  const p = await ctx.newPage();
  hook(p);
  await p.goto(BASE, { waitUntil: "networkidle" });

  // Verify 9 top-level mode tabs sit on a single row
  const tabs = await p.$$eval(".mode-tab", (els) =>
    els.map((el) => ({ top: Math.round(el.getBoundingClientRect().top), text: el.textContent?.trim() })),
  );
  assert.equal(tabs.length, 9, "desktop should have 9 top-level mode tabs");
  assert.equal(new Set(tabs.map((t) => t.top)).size, 1, "9 tabs must sit on 1 row at 1280px: " + JSON.stringify(tabs));

  // Open Fun Hub via tab click
  await p.click('[data-testid="mode-tab-fun"]');
  await p.waitForSelector('[data-testid="fun-hub"]');
  await p.waitForSelector('[data-testid="puzzle-stage"]');
  await checkNoOverflow(p, "desktop-fun-initial");

  // Default clue mode shows code clue + root clues + 4 options
  await p.waitForSelector('[data-testid="puzzle-code-clue"]');
  assert.ok((await p.locator('[data-testid="puzzle-clue-roots"]').count()) >= 2, "root clues visible by default");
  assert.equal(await p.locator('[data-testid="puzzle-choices"] button').count(), 4, "4 choices rendered");

  // Pick a WRONG option first and check feedback + KeycapBreakdown + star button
  const ans1 = await p.getAttribute('[data-testid="puzzle-stage"]', "data-answer");
  const wrongIdx = await p.evaluate((ans) => {
    for (let i = 0; i < 4; i++) {
      const btn = document.querySelector(`[data-testid="puzzle-opt-${i}"]`);
      if (btn && btn.getAttribute("data-char") !== ans) return i;
    }
    return -1;
  }, ans1);
  assert.ok(wrongIdx >= 0, "must have a wrong option");
  await p.click(`[data-testid="puzzle-opt-${wrongIdx}"]`);
  await p.waitForSelector('[data-testid="puzzle-feedback"]');
  await p.waitForSelector('[data-testid="keycap-breakdown"]');
  await p.click('[data-testid="puzzle-star-btn"]');
  assert.ok((await p.textContent('[data-testid="puzzle-star-btn"]'))?.includes("已在生字本"));

  // Next via Enter key
  await p.keyboard.press("Enter");
  await p.waitForFunction(() => !document.querySelector('[data-testid="puzzle-feedback"]'));

  // Toggle blind mode -> root clues hidden -> peek with "/"
  await p.click('[data-testid="puzzle-clue-toggle"]');
  assert.equal(await p.locator('[data-testid="puzzle-clue-roots"]').count(), 0, "blind mode hides root clues");
  await p.waitForSelector('[data-testid="puzzle-peek-btn"]');
  await p.keyboard.press("/");
  await p.waitForSelector('[data-testid="puzzle-clue-roots"]');

  // Pick CORRECT option using number key 1-4
  const ans2 = await p.getAttribute('[data-testid="puzzle-stage"]', "data-answer");
  const rightIdx = await p.evaluate((ans) => {
    for (let i = 0; i < 4; i++) {
      const btn = document.querySelector(`[data-testid="puzzle-opt-${i}"]`);
      if (btn && btn.getAttribute("data-char") === ans) return i;
    }
    return -1;
  }, ans2);
  assert.ok(rightIdx >= 0, "must have a right option");
  await p.keyboard.press(String(rightIdx + 1));
  await p.waitForSelector('[data-testid="puzzle-feedback"]');
  assert.ok((await p.textContent('[data-testid="puzzle-feedback"]'))?.includes("答對了"));
  await p.keyboard.press("Enter");

  // Switch to Idiom Fill-in-the-blank
  await p.click('[data-testid="puzzle-submode-idiom"]');
  await p.waitForSelector('[data-testid="puzzle-idiom-row"]');
  assert.equal(await p.locator(".puzzle-idiom-cell").count(), 4, "idiom row should have 4 cells");
  const idiomAns = await p.getAttribute('[data-testid="puzzle-stage"]', "data-answer");
  const idiomRightIdx = await p.evaluate((ans) => {
    for (let i = 0; i < 4; i++) {
      const btn = document.querySelector(`[data-testid="puzzle-opt-${i}"]`);
      if (btn && btn.getAttribute("data-char") === ans) return i;
    }
    return -1;
  }, idiomAns);
  await p.click(`[data-testid="puzzle-opt-${idiomRightIdx}"]`);
  await p.waitForSelector('[data-testid="puzzle-feedback"]');
  await checkNoOverflow(p, "desktop-fun-idiom");

  // Verify Alt+Digit9 works from another mode
  await p.keyboard.press("Alt+Digit6"); // history
  await p.waitForSelector("text=猜字");
  await p.keyboard.press("Alt+Digit9");
  await p.waitForSelector('[data-testid="fun-hub"]');

  const v = await p.evaluate(() => window.__cspViolations || []);
  for (const x of v) cspViolations.push({ view: "desktop", ...x });
  await ctx.close();
}

// ---- Mobile (390x844) ----
{
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: "zh-TW",
  });
  await attachCsp(ctx);
  const p = await ctx.newPage();
  hook(p);
  await p.goto(BASE, { waitUntil: "networkidle" });

  await p.click('[data-testid="mobile-mode-chip-fun"]');
  await p.waitForSelector('[data-testid="fun-hub"]');
  await p.waitForSelector('[data-testid="puzzle-stage"]');
  await checkNoOverflow(p, "mobile-fun");

  // Strictly zero <input> on mobile
  assert.equal(await p.locator("input").count(), 0, "mobile FunHub must have 0 <input> elements");

  // Check settings sheet has 9 mode buttons
  await p.click('button[aria-label="設定"]');
  await p.waitForSelector('[data-testid="settings-sheet"]');
  assert.equal(await p.locator('.settings-seg-9 .settings-chip').count(), 9, "settings sheet should have 9 mode chips");
  await p.click('button[aria-label="關閉"]');

  // Answer one question by tap
  const ans = await p.getAttribute('[data-testid="puzzle-stage"]', "data-answer");
  const idx = await p.evaluate((a) => {
    for (let i = 0; i < 4; i++) {
      const btn = document.querySelector(`[data-testid="puzzle-opt-${i}"]`);
      if (btn && btn.getAttribute("data-char") === a) return i;
    }
    return -1;
  }, ans);
  await p.click(`[data-testid="puzzle-opt-${idx}"]`);
  await p.waitForSelector('[data-testid="puzzle-feedback"]');
  await checkNoOverflow(p, "mobile-fun-feedback");

  // Switch to idiom on mobile and still zero <input>
  await p.click('[data-testid="puzzle-submode-idiom"]');
  await p.waitForSelector('[data-testid="puzzle-idiom-row"]');
  assert.equal(await p.locator("input").count(), 0, "mobile idiom puzzle must have 0 <input> elements");
  await checkNoOverflow(p, "mobile-fun-idiom");

  const v = await p.evaluate(() => window.__cspViolations || []);
  for (const x of v) cspViolations.push({ view: "mobile", ...x });
  await ctx.close();
}

await browser.close();

assert.equal(cspViolations.length, 0, "CSP violations: " + JSON.stringify(cspViolations));
assert.equal(errs.length, 0, "Runtime errors: " + JSON.stringify(errs));
console.log("test-puzzle-ui.mjs OK");
