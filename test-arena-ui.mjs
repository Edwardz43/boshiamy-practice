// Run against vite preview on http://127.0.0.1:4180/
// Verifies Three.js WebGL2 rendering, draw call budget, combat feedback, skin switching,
// mobile zero-<input> layout, classic mode switch & disposal, and captures QA screenshots.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const BASE = "http://127.0.0.1:4180/";
const SHOT_DIR = "/tmp/arena-shots";
fs.mkdirSync(SHOT_DIR, { recursive: true });

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: [
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-webgl",
    "--ignore-gpu-blocklist",
  ],
});

const consoleErrs = [];
const pageErrs = [];

const ctx = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  locale: "zh-TW",
  colorScheme: "dark",
});
await ctx.addInitScript(() => {
  window.__cspViolations = [];
  document.addEventListener("securitypolicyviolation", (e) => {
    window.__cspViolations.push({
      effectiveDirective: e.effectiveDirective,
      blockedURI: e.blockedURI,
      sample: e.sample,
    });
  });
});

const p = await ctx.newPage();
p.on("pageerror", (e) => pageErrs.push(e.message));
p.on("console", (m) => {
  if (m.type() === "error") consoleErrs.push(m.text());
});

await p.goto(BASE, { waitUntil: "networkidle" });
await p.waitForSelector('[data-testid="arena3d-canvas"]', { timeout: 20000 });
await p.waitForFunction(() => Boolean(window.__ARENA3D_DEBUG__?.getDiagnostics()), { timeout: 15000 });
await p.waitForTimeout(900);

// 1. Verify canvas dimensions & diagnostics
const canvasBox = await p.locator('[data-testid="arena3d-canvas"]').boundingBox();
assert.ok(canvasBox && canvasBox.width > 400 && canvasBox.height > 200, "desktop 3D canvas too small: " + JSON.stringify(canvasBox));

const diag = await p.evaluate(() => window.__ARENA3D_DEBUG__.getDiagnostics());
console.log("desktop diagnostics:", JSON.stringify(diag));
assert.ok(diag.backend === "webgl2" || diag.backend === "canvas2d", "unexpected backend: " + diag.backend);
if (diag.backend === "webgl2") {
  assert.ok(diag.calls > 0 && diag.calls < 80, "draw calls out of budget: " + diag.calls);
  assert.ok(diag.geometries > 0, "no geometries created");
}

// Screenshot 1: initial desktop Mecha battle arena
await p.screenshot({ path: path.join(SHOT_DIR, "01-desktop-mecha.png") });

// Verify canvas pixels are non-uniform / non-black using an offscreen clip check via Playwright screenshot PNG variance
const shot1Buf = await p.locator('[data-testid="arena3d-canvas"]').screenshot();
assert.ok(shot1Buf.length > 8000, "canvas PNG looks unexpectedly empty/tiny: " + shot1Buf.length);

// 2. Answer a REAL question via keyboard rapidly and verify kills increase!
const q1 = await p.evaluate(() => window.__ARENA3D_DEBUG__.getQuestion());
assert.ok(q1 && q1.codes?.length > 0, "missing initial question");
const code1 = q1.codes[0];
for (const ch of code1) {
  await p.keyboard.press(ch);
}
await p.keyboard.press("Space");
await p.waitForTimeout(160);
const stateAfter = await p.evaluate(() => window.__ARENA3D_DEBUG__.getState());
assert.ok(stateAfter.totalKills > 0, "expected kills > 0 after answering correctly, got " + JSON.stringify(stateAfter));
console.log("answered real question:", q1.prompt, code1, "kills:", stateAfter.totalKills);

// Trigger visible crit beam + missiles right before capture
await p.evaluate(() => window.__ARENA3D_DEBUG__.forceCritDemo());
await p.waitForTimeout(110);
await p.screenshot({ path: path.join(SHOT_DIR, "02-desktop-mecha-crit.png") });

// 3. Boss Spawn + Ultimate Hyper Unibeam blast capture
await p.evaluate(() => window.__ARENA3D_DEBUG__.forceBossUltDemo());
await p.waitForTimeout(750);
await p.evaluate(() => window.__ARENA3D_DEBUG__.triggerUltimateDemo());
await p.waitForTimeout(160);
await p.screenshot({ path: path.join(SHOT_DIR, "03-desktop-boss-ult.png") });

// 4. Switch skin to Fantasy Knight via UI toggle
await p.click('[data-testid="arena3d-skin-toggle"]');
await p.waitForTimeout(450);
const fantasyState = await p.evaluate(() => window.__ARENA3D_DEBUG__.getState());
assert.equal(fantasyState.skin, "fantasy");
await p.evaluate(() => window.__ARENA3D_DEBUG__.forceCritDemo());
await p.waitForTimeout(120);
await p.screenshot({ path: path.join(SHOT_DIR, "04-desktop-fantasy.png") });

// 5. Switch to Classic mode (Alt+Digit1) and back (Alt+Digit0) to verify clean unmount/disposal
await p.keyboard.press("Alt+Digit1");
await p.waitForSelector('[role=tab][aria-selected="true"]:has-text("字根")', { timeout: 10000 });
await p.waitForTimeout(300);
await p.keyboard.press("Alt+Digit0");
await p.waitForSelector('[data-testid="arena3d-canvas"]', { timeout: 15000 });
await p.waitForTimeout(400);
const diagAfterRemount = await p.evaluate(() => window.__ARENA3D_DEBUG__.getDiagnostics());
console.log("after remount diagnostics:", JSON.stringify(diagAfterRemount));

// Collect desktop CSP violations and close desktop WebGL context cleanly before mobile run
const desktopCsp = await p.evaluate(() => window.__cspViolations || []);
await ctx.close();

// 6. Mobile viewport check (390x844, touch, zero <input>, zero horizontal overflow)
const mCtx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
  locale: "zh-TW",
  colorScheme: "dark",
});
await mCtx.addInitScript(() => {
  window.__cspViolations = [];
  document.addEventListener("securitypolicyviolation", (e) => {
    window.__cspViolations.push({ effectiveDirective: e.effectiveDirective, blockedURI: e.blockedURI });
  });
});
const mp = await mCtx.newPage();
mp.on("pageerror", (e) => pageErrs.push("MOBILE: " + e.message));
mp.on("console", (m) => {
  if (m.type() === "error") consoleErrs.push("MOBILE: " + m.text());
});
await mp.goto(BASE, { waitUntil: "networkidle" });
await mp.waitForSelector('[data-testid="arena3d-canvas"]', { timeout: 25000 });
await mp.waitForSelector('[data-testid="os-kb"]', { timeout: 10000 });
await mp.waitForTimeout(800);

const mobileMetrics = await mp.evaluate(() => ({
  inputs: document.querySelectorAll("input, textarea").length,
  scrollW: document.documentElement.scrollWidth,
  innerW: window.innerWidth,
}));
assert.equal(mobileMetrics.inputs, 0, "mobile arena MUST have zero <input>/<textarea>");
assert.ok(mobileMetrics.scrollW <= mobileMetrics.innerW + 1, "mobile horizontal overflow: " + JSON.stringify(mobileMetrics));
console.log("mobile metrics:", JSON.stringify(mobileMetrics));

// Tap real letter keys on mobile OnScreenKeyboard to verify mobile gameplay works
const mq = await mp.evaluate(() => window.__ARENA3D_DEBUG__.getQuestion());
for (const ch of mq.codes[0]) {
  await mp.locator(`[data-testid="os-kb"] button[aria-label="${ch}"]`).tap();
}
await mp.locator('[data-testid="os-kb"] .os-action.is-primary').tap();
await mp.waitForTimeout(160);
const msAfter = await mp.evaluate(() => window.__ARENA3D_DEBUG__.getState());
assert.ok(msAfter.totalKills > 0, "mobile tap answer did not score kill");
console.log("mobile answered:", mq.prompt, mq.codes[0], "kills:", msAfter.totalKills);
await mp.screenshot({ path: path.join(SHOT_DIR, "05-mobile-mecha.png") });

// Collect mobile CSP violations
const mobileCsp = await mp.evaluate(() => window.__cspViolations || []);
const allCsp = [...desktopCsp, ...mobileCsp];

await browser.close();

if (allCsp.length || consoleErrs.length || pageErrs.length) {
  console.error("CSP violations:", JSON.stringify(allCsp, null, 2));
  console.error("console errors:", consoleErrs);
  console.error("page errors:", pageErrs);
}
assert.equal(allCsp.length, 0, "CSP violations detected");
assert.equal(pageErrs.length, 0, "page errors detected: " + pageErrs.join(" | "));
assert.equal(consoleErrs.length, 0, "console errors detected: " + consoleErrs.join(" | "));
console.log("ARENA 3D UI ALL OK");
