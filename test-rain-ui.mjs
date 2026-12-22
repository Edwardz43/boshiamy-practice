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

  await p.click('[data-testid="mode-tab-fun"]');
  await p.waitForSelector('[data-testid="fun-hub-bar"]');
  await p.click('[data-testid="fun-game-rain"]');
  await p.waitForSelector('[data-testid="rain-stage"]');
  await p.waitForSelector('[data-testid="rain-idle"]');
  await checkNoOverflow(p, "desktop-rain-idle");

  // Difficulty switch updates hearts count
  await p.click('[data-testid="rain-diff-chill"]');
  assert.equal(await p.locator(".rain-heart").count(), 4, "chill mode should have 4 hearts");
  await p.click('[data-testid="rain-diff-normal"]');
  assert.equal(await p.locator(".rain-heart").count(), 3, "normal mode should have 3 hearts");

  // Start game
  await p.click('[data-testid="rain-start-btn"]');
  await p.waitForFunction(() => document.querySelector('[data-testid="rain-stage"]')?.getAttribute("data-phase") === "playing");
  await p.waitForSelector('[data-testid="rain-drop"]');
  await checkNoOverflow(p, "desktop-rain-playing");

  // Single-column desktop: no sidebar, centered wide arena
  assert.equal(await p.locator(".desktop-side-col").count(), 0, "desktop-side-col should be removed");
  const arenaBox = await p.locator('[data-testid="rain-arena"]').boundingBox();
  assert.ok(arenaBox && arenaBox.width >= 720, `expected wide rain-arena >= 720px, got ${arenaBox?.width}`);
  const arenaCenter = arenaBox.x + arenaBox.width / 2;
  assert.ok(Math.abs(arenaCenter - 1280 / 2) <= 4, `expected centered rain-arena, center=${arenaCenter}`);

  // Read first drop code and verify prefix lock + exact shot
  const code = await p.locator('[data-testid="rain-drop"]').first().getAttribute("data-code");
  assert.ok(code && code.length >= 1, "drop should expose data-code");
  await p.fill('[data-testid="rain-input"]', code[0]);
  assert.ok(
    (await p.locator('[data-testid="rain-drop"][data-locked="true"]').count()) >= 1,
    `typing first letter "${code[0]}" should lock onto a drop`,
  );
  await p.fill('[data-testid="rain-input"]', code);
  assert.ok(
    (await p.locator('[data-testid="rain-drop"][data-ready="true"]').count()) >= 1,
    `typing full code "${code}" should mark a drop ready`,
  );
  await p.keyboard.press("Space");
  await p.waitForFunction(() => Number(document.querySelector('[data-testid="rain-score"]')?.textContent || "0") > 0);

  // Wait for a drop, reveal hint via "/", verify hint bar & drop hint
  await p.waitForSelector('[data-testid="rain-drop"]');
  await p.keyboard.press("/");
  await p.waitForSelector('[data-testid="rain-drop-hint"]');
  await p.waitForSelector('[data-testid="rain-hint-bar"]');

  // Pause & resume via Esc
  await p.keyboard.press("Escape");
  await p.waitForSelector('[data-testid="rain-paused"]');
  await p.click('[data-testid="rain-resume-btn"]');
  await p.waitForFunction(() => document.querySelector('[data-testid="rain-stage"]')?.getAttribute("data-phase") === "playing");

  // Reload and confirm fun-game-rain persists
  await p.reload({ waitUntil: "networkidle" });
  await p.click('[data-testid="mode-tab-fun"]');
  await p.waitForSelector('[data-testid="rain-stage"]');

  // Confirm history mode has 落字雨 filter and recorded data
  await p.click('[data-testid="mode-tab-history"]');
  const rainFilter = p.locator("button", { hasText: "落字雨" }).first();
  await rainFilter.waitFor();
  await rainFilter.click();
  await p.waitForSelector("text=落字雨");

  const v = await p.evaluate(() => window.__cspViolations || []);
  for (const x of v) cspViolations.push({ view: "desktop", ...x });
  await ctx.close();
}

// ---- Desktop laptop viewport (1280x760, dark): arena + input fit on one screen ----
{
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 760 },
    locale: "zh-TW",
    colorScheme: "dark",
  });
  await attachCsp(ctx);
  const p = await ctx.newPage();
  hook(p);
  await p.goto(BASE, { waitUntil: "networkidle" });
  await p.click('[data-testid="mode-tab-fun"]');
  await p.waitForSelector('[data-testid="fun-hub-bar"]');
  await p.click('[data-testid="fun-game-rain"]');
  await p.waitForSelector('[data-testid="rain-start-btn"]');
  await p.click('[data-testid="rain-start-btn"]');
  await p.waitForSelector('[data-testid="rain-input"]');
  await checkNoOverflow(p, "desktop-1280x760-rain");
  const arenaBox = await p.locator('[data-testid="rain-arena"]').boundingBox();
  const inputBox = await p.locator('[data-testid="rain-input"]').boundingBox();
  assert.ok(arenaBox && arenaBox.y + arenaBox.height <= 762, `rain-arena bottom ${arenaBox ? Math.round(arenaBox.y + arenaBox.height) : "null"} > 762`);
  assert.ok(inputBox && inputBox.y + inputBox.height <= 762, `rain-input bottom ${inputBox ? Math.round(inputBox.y + inputBox.height) : "null"} > 762`);
  const v = await p.evaluate(() => window.__cspViolations || []);
  for (const x of v) cspViolations.push({ view: "desktop-1280x760", ...x });
  await ctx.close();
}

// ---- Mobile viewports: 390x844 & 375x667 ----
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
  await p.waitForSelector('[data-testid="fun-hub-bar"]');
  assert.equal(await p.locator(".fun-hub-tab").count(), 3, `${vp.name}: should show 3 game tabs`);
  await p.click('[data-testid="fun-game-rain"]');
  await p.waitForSelector('[data-testid="rain-stage"]');
  await checkNoOverflow(p, `${vp.name}-rain-idle`);
  assert.equal(await p.locator("input").count(), 0, `${vp.name}: rain idle must have 0 <input> elements`);

  // Use chill mode so drops fall gently during automated taps
  await p.click('[data-testid="rain-diff-chill"]');
  await p.click('[data-testid="rain-start-btn"]');
  await p.waitForSelector('[data-testid="rain-drop"]');
  await p.waitForSelector('[data-testid="os-kb"]');
  assert.equal(await p.locator("input").count(), 0, `${vp.name}: rain playing must have 0 <input> elements`);
  await checkNoOverflow(p, `${vp.name}-rain-playing`);

  await assertInViewport(p, "rain-arena", vp.height, `${vp.name}-rain`);
  await assertInViewport(p, "os-kb", vp.height, `${vp.name}-rain`);

  // Tap matching code on the virtual keyboard and press 擊落
  const mobCode = await p.locator('[data-testid="rain-drop"]').first().getAttribute("data-code");
  assert.ok(mobCode && mobCode.length >= 1, `${vp.name}: drop should expose data-code`);
  for (const ch of mobCode.toLowerCase()) {
    await p.click(`button.os-key[aria-label="${ch}"]`);
  }
  await p.click(".os-action.is-primary");
  await p.waitForFunction(() => Number(document.querySelector('[data-testid="rain-score"]')?.textContent || "0") > 0);

  const v = await p.evaluate(() => window.__cspViolations || []);
  for (const x of v) cspViolations.push({ view: vp.name, ...x });
  await ctx.close();
}

await browser.close();

assert.equal(cspViolations.length, 0, "CSP violations: " + JSON.stringify(cspViolations));
assert.equal(errs.length, 0, "Runtime errors: " + JSON.stringify(errs));
console.log("test-rain-ui.mjs OK");
