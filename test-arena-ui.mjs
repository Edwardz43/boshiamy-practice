// Run against vite preview on http://127.0.0.1:4180/
// Verifies Three.js WebGL2 sculpted GLB rendering, draw call budget, combat feedback,
// skin switching, mobile zero-<input> layout, classic mode switch & disposal, and captures 6 QA screenshots.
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

async function waitForModels(page, expectedSkin, label) {
  await page.waitForFunction(
    (skin) => {
      const d = window.__ARENA3D_DEBUG__?.getDiagnostics();
      if (!d || d.modelsLoaded !== true || d.skin !== skin) return false;
      return d.backend === "canvas2d" || d.triangles > 5000;
    },
    expectedSkin,
    { timeout: 25000 },
  );
  const diag = await page.evaluate(() => window.__ARENA3D_DEBUG__.getDiagnostics());
  assert.equal(diag.modelError, null, `${label} model load error: ${diag.modelError}`);
  return diag;
}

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
const diag = await waitForModels(p, "mecha", "desktop-mecha");
await p.waitForTimeout(1000);
const diagSettled = await p.evaluate(() => window.__ARENA3D_DEBUG__.getDiagnostics());

// 1. Verify canvas dimensions & diagnostics
const canvasBox = await p.locator('[data-testid="arena3d-canvas"]').boundingBox();
assert.ok(canvasBox && canvasBox.width > 400 && canvasBox.height > 200, "desktop 3D canvas too small: " + JSON.stringify(canvasBox));

console.log("desktop mecha diagnostics:", JSON.stringify(diagSettled));
assert.ok(diagSettled.backend === "webgl2" || diagSettled.backend === "canvas2d", "unexpected backend: " + diagSettled.backend);
if (diagSettled.backend === "webgl2") {
  assert.ok(diagSettled.calls > 0 && diagSettled.calls < 180, "draw calls out of budget: " + diagSettled.calls);
  assert.ok(diagSettled.triangles > 5000, "expected sculpted GLB triangles > 5000, got: " + diagSettled.triangles);
  assert.ok(diagSettled.geometries > 0, "no geometries created");
}

// Screenshot 1: initial desktop Mecha battle arena
await p.screenshot({ path: path.join(SHOT_DIR, "01-desktop-mecha.png") });
const shot1Buf = await p.locator('[data-testid="arena3d-canvas"]').screenshot();
assert.ok(shot1Buf.length > 8000, "canvas PNG looks unexpectedly empty/tiny: " + shot1Buf.length);

// 2. Answer a REAL question via keyboard rapidly and verify kills increase
const q1 = await p.evaluate(() => window.__ARENA3D_DEBUG__.getQuestion());
assert.ok(q1 && q1.codes?.length > 0, "missing initial question");
const code1 = q1.codes[0];
for (const ch of code1) {
  await p.keyboard.press(ch);
}
await p.keyboard.press("Space");
await p.waitForTimeout(180);
const stateAfter = await p.evaluate(() => window.__ARENA3D_DEBUG__.getState());
assert.ok(stateAfter.totalKills > 0, "expected kills > 0 after answering correctly, got " + JSON.stringify(stateAfter));
console.log("answered real question:", q1.prompt, code1, "kills:", stateAfter.totalKills);

// Screenshot 2: Mecha crit beam + missiles + knockback
await p.evaluate(() => window.__ARENA3D_DEBUG__.forceCritDemo());
await p.waitForTimeout(130);
await p.screenshot({ path: path.join(SHOT_DIR, "02-desktop-mecha-crit.png") });

// Screenshot 3: Boss Spawn + Ultimate Hyper Beam blast
await p.evaluate(() => window.__ARENA3D_DEBUG__.forceBossUltDemo());
await p.waitForTimeout(850);
await p.evaluate(() => window.__ARENA3D_DEBUG__.triggerUltimateDemo());
await p.waitForTimeout(180);
await p.screenshot({ path: path.join(SHOT_DIR, "03-desktop-boss-ult.png") });

// 4. Switch skin to Fantasy Knight via UI toggle
await p.click('[data-testid="arena3d-skin-toggle"]');
const fantasyDiag = await waitForModels(p, "fantasy", "desktop-fantasy");
await p.waitForTimeout(750);
const fantasyDiagSettled = await p.evaluate(() => window.__ARENA3D_DEBUG__.getDiagnostics());
console.log("desktop fantasy diagnostics:", JSON.stringify(fantasyDiagSettled));
assert.equal(fantasyDiagSettled.skin, "fantasy");
if (fantasyDiagSettled.backend === "webgl2") {
  assert.ok(fantasyDiagSettled.calls > 0 && fantasyDiagSettled.calls < 180, "fantasy draw calls out of budget: " + fantasyDiagSettled.calls);
  assert.ok(fantasyDiagSettled.triangles > 5000, "expected fantasy sculpted GLB triangles > 5000, got: " + fantasyDiagSettled.triangles);
}
await p.evaluate(() => window.__ARENA3D_DEBUG__.forceCritDemo());
await p.waitForTimeout(140);
await p.screenshot({ path: path.join(SHOT_DIR, "04-desktop-fantasy.png") });

// 5. Switch to Classic mode (Alt+Digit1) and back (Alt+Digit0) to verify clean unmount/disposal
await p.keyboard.press("Alt+Digit1");
await p.waitForSelector('[role=tab][aria-selected="true"]:has-text("字根")', { timeout: 10000 });
await p.waitForTimeout(300);
await p.keyboard.press("Alt+Digit0");
await p.waitForSelector('[data-testid="arena3d-canvas"]', { timeout: 15000 });
const diagAfterRemount = await waitForModels(p, "fantasy", "desktop-remount");
console.log("after remount diagnostics:", JSON.stringify(diagAfterRemount));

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
await waitForModels(mp, "mecha", "mobile-mecha");
await mp.waitForTimeout(850);

const mobileMetrics = await mp.evaluate(() => ({
  inputs: document.querySelectorAll("input, textarea").length,
  scrollW: document.documentElement.scrollWidth,
  innerW: window.innerWidth,
}));
assert.equal(mobileMetrics.inputs, 0, "mobile arena MUST have zero <input>/<textarea>");
assert.ok(mobileMetrics.scrollW <= mobileMetrics.innerW + 1, "mobile horizontal overflow: " + JSON.stringify(mobileMetrics));
const mobileMechaDiag = await mp.evaluate(() => window.__ARENA3D_DEBUG__.getDiagnostics());
console.log("mobile metrics:", JSON.stringify(mobileMetrics), "mecha diag:", JSON.stringify(mobileMechaDiag));

// Tap real letter keys on mobile OnScreenKeyboard to verify mobile gameplay works
const mq = await mp.evaluate(() => window.__ARENA3D_DEBUG__.getQuestion());
for (const ch of mq.codes[0]) {
  await mp.locator(`[data-testid="os-kb"] button[aria-label="${ch}"]`).tap();
}
await mp.locator('[data-testid="os-kb"] .os-action.is-primary').tap();
await mp.waitForTimeout(180);
const msAfter = await mp.evaluate(() => window.__ARENA3D_DEBUG__.getState());
assert.ok(msAfter.totalKills > 0, "mobile tap answer did not score kill");
console.log("mobile answered:", mq.prompt, mq.codes[0], "kills:", msAfter.totalKills);
await mp.screenshot({ path: path.join(SHOT_DIR, "05-mobile-mecha.png") });

// Switch to Fantasy on mobile and capture Screenshot 6
await mp.click('[data-testid="arena3d-skin-toggle"]');
await waitForModels(mp, "fantasy", "mobile-fantasy");
await mp.waitForTimeout(750);
const mobileFantasyDiag = await mp.evaluate(() => window.__ARENA3D_DEBUG__.getDiagnostics());
console.log("mobile fantasy diag:", JSON.stringify(mobileFantasyDiag));
await mp.screenshot({ path: path.join(SHOT_DIR, "06-mobile-fantasy.png") });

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
console.log("ARENA 3D UI ALL OK (initial diag:", diag.skin, "-> fantasy:", fantasyDiag.skin, ")");
