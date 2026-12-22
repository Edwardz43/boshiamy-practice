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

async function assertInViewport(p, testId, vpHeight, label) {
  const box = await p.locator(`[data-testid="${testId}"]`).boundingBox();
  assert.ok(box, `${label}: missing ${testId}`);
  assert.ok(box.y >= 0, `${label}: ${testId} top ${box.y} < 0`);
  assert.ok(
    box.y + box.height <= vpHeight + 1,
    `${label}: ${testId} bottom ${Math.round(box.y + box.height)} exceeds viewport ${vpHeight}`,
  );
  return box;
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
  await p.waitForSelector('[data-testid="fun-hub-bar"]');
  await p.waitForSelector('[data-testid="puzzle-stage"]');
  await checkNoOverflow(p, "desktop-fun-initial");

  // Default clue mode shows code clue + root clues + 4 options
  await p.waitForSelector('[data-testid="puzzle-code-clue"]');
  assert.equal(await p.getAttribute('[data-testid="puzzle-code-clue"]', "data-verdict"), "idle");
  assert.ok((await p.locator('[data-testid="puzzle-clue-roots"]').count()) >= 2, "root clues visible by default");
  assert.equal(await p.locator('[data-testid="puzzle-choices"] button').count(), 4, "4 choices rendered");

  // Pick a WRONG option first and check inline clue key coloring (no duplicate KeycapBreakdown)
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
  assert.equal(await p.getAttribute('[data-testid="puzzle-code-clue"]', "data-verdict"), "bad");
  assert.ok((await p.locator(".puzzle-clue-key.is-bad").count()) >= 2, "clue keys turn red on wrong guess");
  assert.equal(await p.locator('[data-testid="keycap-breakdown"]').count(), 0, "no duplicate KeycapBreakdown");
  await assertInViewport(p, "puzzle-next-btn", 900, "desktop-wrong");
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
  assert.equal(await p.getAttribute('[data-testid="puzzle-code-clue"]', "data-verdict"), "ok");
  assert.ok((await p.locator(".puzzle-clue-key.is-ok").count()) >= 2, "clue keys turn green on right guess");
  assert.ok((await p.textContent('[data-testid="puzzle-feedback"]'))?.includes("答對了"));
  await assertInViewport(p, "puzzle-next-btn", 900, "desktop-ok");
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

// ---- Mobile viewports: 390x844 (iPhone standard) & 375x667 (iPhone SE) ----
for (const vp of [
  { name: "mobile-390x844", width: 390, height: 844 },
  { name: "mobile-375x667", width: 375, height: 667 },
]) {
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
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
  await p.waitForSelector('[data-testid="puzzle-mobile-dock"]');
  await p.waitForSelector('[data-testid="fun-hub-bar"]');
  assert.equal(await p.locator(".fun-hub-tab").count(), 3, `${vp.name}: show 3-game hub bar on mobile`);
  await p.waitForSelector('[data-testid="fun-game-daily"]');
  await p.waitForSelector('[data-testid="fun-game-puzzle"]');
  await p.waitForSelector('[data-testid="fun-game-rain"]');
  await checkNoOverflow(p, vp.name);

  // Strictly zero <input> on mobile
  assert.equal(await p.locator("input").count(), 0, `${vp.name}: FunHub must have 0 <input> elements`);

  // Check settings sheet has 9 mode buttons (only on first viewport)
  if (vp.width === 390) {
    await p.click('button[aria-label="設定"]');
    await p.waitForSelector('[data-testid="settings-sheet"]');
    assert.equal(await p.locator(".settings-seg-9 .settings-chip").count(), 9, "settings sheet should have 9 mode chips");
    await p.click('button[aria-label="關閉"]');
  }

  // Answer char question (wrong to show longest feedback message) & verify full visibility without scrolling
  const charAns = await p.getAttribute('[data-testid="puzzle-stage"]', "data-answer");
  const wrongIdx = await p.evaluate((a) => {
    for (let i = 0; i < 4; i++) {
      const btn = document.querySelector(`[data-testid="puzzle-opt-${i}"]`);
      if (btn && btn.getAttribute("data-char") !== a) return i;
    }
    return -1;
  }, charAns);
  await p.click(`[data-testid="puzzle-opt-${wrongIdx}"]`);
  await p.waitForSelector('[data-testid="puzzle-feedback"]');
  await checkNoOverflow(p, `${vp.name}-char-feedback`);

  const dockBox = await assertInViewport(p, "puzzle-mobile-dock", vp.height, `${vp.name}-char`);
  await assertInViewport(p, "puzzle-star-btn", vp.height, `${vp.name}-char`);
  await assertInViewport(p, "puzzle-lookup-btn", vp.height, `${vp.name}-char`);
  await assertInViewport(p, "puzzle-next-btn", vp.height, `${vp.name}-char`);
  const fbCharBox = await assertInViewport(p, "puzzle-feedback", vp.height, `${vp.name}-char`);
  assert.ok(
    fbCharBox.y + fbCharBox.height <= dockBox.y + 1,
    `${vp.name}-char: puzzle-feedback bottom ${Math.round(fbCharBox.y + fbCharBox.height)} clipped by dock top ${Math.round(dockBox.y)}`,
  );

  // Switch to idiom submode on mobile, answer, and verify full visibility without scrolling
  await p.click('[data-testid="puzzle-submode-idiom"]');
  await p.waitForSelector('[data-testid="puzzle-idiom-row"]');
  assert.equal(await p.locator("input").count(), 0, `${vp.name}: idiom puzzle must have 0 <input> elements`);
  const idiomAns = await p.getAttribute('[data-testid="puzzle-stage"]', "data-answer");
  const idiomIdx = await p.evaluate((a) => {
    for (let i = 0; i < 4; i++) {
      const btn = document.querySelector(`[data-testid="puzzle-opt-${i}"]`);
      if (btn && btn.getAttribute("data-char") === a) return i;
    }
    return -1;
  }, idiomAns);
  await p.click(`[data-testid="puzzle-opt-${idiomIdx}"]`);
  await p.waitForSelector('[data-testid="puzzle-feedback"]');
  await checkNoOverflow(p, `${vp.name}-idiom-feedback`);

  const dockIdiomBox = await assertInViewport(p, "puzzle-mobile-dock", vp.height, `${vp.name}-idiom`);
  await assertInViewport(p, "puzzle-next-btn", vp.height, `${vp.name}-idiom`);
  const fbIdiomBox = await assertInViewport(p, "puzzle-feedback", vp.height, `${vp.name}-idiom`);
  assert.ok(
    fbIdiomBox.y + fbIdiomBox.height <= dockIdiomBox.y + 1,
    `${vp.name}-idiom: puzzle-feedback bottom ${Math.round(fbIdiomBox.y + fbIdiomBox.height)} clipped by dock top ${Math.round(dockIdiomBox.y)}`,
  );

  const v = await p.evaluate(() => window.__cspViolations || []);
  for (const x of v) cspViolations.push({ view: vp.name, ...x });
  await ctx.close();
}

await browser.close();

assert.equal(cspViolations.length, 0, "CSP violations: " + JSON.stringify(cspViolations));
assert.equal(errs.length, 0, "Runtime errors: " + JSON.stringify(errs));
console.log("test-puzzle-ui.mjs OK");
