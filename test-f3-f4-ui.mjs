// Run against vite preview on http://127.0.0.1:4180/
import { chromium } from "playwright-core";
import fs from "node:fs";
import assert from "node:assert/strict";

const BASE = "http://127.0.0.1:4180/";

const appSrc = fs.readFileSync("src/charData.ts", "utf8");
const charsMatch = appSrc.match(/const CHARS: CharItem\[\] = (\[[^\n]+\]);/);
assert.ok(charsMatch, "Could not locate CHARS in src/charData.ts");
const CHARS = JSON.parse(charsMatch[1]);
const charCodeMap = new Map(CHARS.map((item) => [item.c, item.k[0]]));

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

function isKaiFontFamily(ff) {
  return /BiauKai|DFKai|Kaiti|STKaiti|TW-Kai|UKai|serif/i.test(ff);
}

// 1) Desktop F3 (Zen Mode + Auto-Next) & F4 (Glyph Font/Size)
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
  await checkNoOverflow(p, "desktop initial");

  // Default attrs
  assert.equal(await p.locator("html").getAttribute("data-glyph-font"), "sans");
  assert.equal(await p.locator("html").getAttribute("data-glyph-size"), "md");

  // Switch to 常用字
  await p.keyboard.press("Alt+Digit2");
  await p.waitForSelector(".glyph-stage");

  // Single-column desktop layout: no sidebar, compact today bar visible
  assert.equal(await p.locator(".desktop-side-col").count(), 0, "desktop-side-col must be removed");
  assert.equal(await p.locator('[data-testid="today-card"]').isVisible(), true, "today bar visible in normal mode");

  // --- F3: Desktop Zen Mode ---
  await p.click('[data-testid="zen-mode-toggle"]');
  await p.waitForSelector('.app-page[data-zen="true"]');
  assert.equal(await p.locator('[data-testid="zen-exit-btn"]').isVisible(), true);
  assert.equal(await p.locator('[data-testid="zen-sound-toggle"]').isVisible(), true, "zen-sound-toggle visible in zen mode");
  const zenPrev = await p.locator('[data-testid="zen-sound-toggle"]').getAttribute("aria-pressed");
  await p.click('[data-testid="zen-sound-toggle"]');
  assert.notEqual(await p.locator('[data-testid="zen-sound-toggle"]').getAttribute("aria-pressed"), zenPrev, "zen-sound-toggle flips aria-pressed");
  await p.keyboard.press("Alt+KeyM");
  assert.equal(await p.locator('[data-testid="zen-sound-toggle"]').getAttribute("aria-pressed"), zenPrev, "Alt+M flips sound back in zen mode");
  assert.equal(await p.locator(".app-topbar").isVisible(), false, "topbar hidden in zen mode");
  assert.equal(await p.locator(".mode-tabs").isVisible(), false, "mode-tabs hidden in zen mode");
  assert.equal(await p.locator('[data-testid="today-card"]').isVisible(), false, "today bar hidden in zen mode");
  assert.equal(await p.locator(".footer-bar").isVisible(), false, "footer hidden in zen mode");
  await checkNoOverflow(p, "desktop zen light");

  // Esc must skip question and NOT exit zen mode
  const beforeEsc = (await p.locator(".glyph-stage").innerText()).trim();
  let changed = false;
  for (let i = 0; i < 3; i++) {
    await p.keyboard.press("Escape");
    await p.waitForTimeout(120);
    const afterEsc = (await p.locator(".glyph-stage").innerText()).trim();
    assert.equal(await p.locator(".app-page").getAttribute("data-zen"), "true", "Esc must NOT exit zen mode");
    if (afterEsc !== beforeEsc) {
      changed = true;
      break;
    }
  }
  assert.ok(changed, "Esc should advance to next glyph in zen mode");

  // Exit button exits zen mode
  await p.click('[data-testid="zen-exit-btn"]');
  await p.waitForFunction(() => !document.querySelector('.app-page[data-zen="true"]'));
  assert.equal(await p.locator(".app-topbar").isVisible(), true);
  assert.equal(await p.locator('[data-testid="today-card"]').isVisible(), true, "today bar visible after exiting zen mode");

  // Alt+Z toggles zen mode on and off
  await p.keyboard.press("Alt+KeyZ");
  await p.waitForSelector('.app-page[data-zen="true"]');
  await p.keyboard.press("Alt+KeyZ");
  await p.waitForFunction(() => !document.querySelector('.app-page[data-zen="true"]'));

  // --- F3: Desktop Auto-Next ---
  const autoNextBtn = p.locator('[data-testid="auto-next-toggle"]');
  assert.equal(await autoNextBtn.getAttribute("aria-pressed"), "false");
  await autoNextBtn.click();
  assert.equal(await autoNextBtn.getAttribute("aria-pressed"), "true");
  assert.equal(
    await p.evaluate(() => localStorage.getItem("boshiamy-auto-next-v2")),
    "1",
    "auto-next persisted to localStorage",
  );

  // Solve current char without pressing Enter again; verify it auto-advances after ~600ms
  const curChar = (await p.locator(".glyph-stage").innerText()).trim();
  const code = charCodeMap.get(curChar);
  assert.ok(code, `No code found for char ${curChar}`);
  await p.fill(".code-input", code);
  await p.keyboard.press("Enter");
  // Wait for ok state
  await p.waitForSelector(".glyph-stage.is-ok");
  // Wait for auto-next (~600ms + buffer)
  await p.waitForTimeout(900);
  const verdictCleared = await p.locator(".glyph-stage.is-ok").count();
  assert.equal(verdictCleared, 0, "desktop auto-next should advance to next question automatically");

  // --- F4: Desktop Glyph Font & Size ---
  const baseStyle = await p.evaluate(() => {
    const el = document.querySelector(".glyph-stage");
    const cs = getComputedStyle(el);
    return { fontSize: parseFloat(cs.fontSize), fontFamily: cs.fontFamily };
  });

  // Open theme popover with Alt+P
  await p.keyboard.press("Alt+KeyP");
  await p.waitForSelector('[data-testid="theme-popover"]');
  assert.equal(await p.locator('[data-testid="theme-popover"] input').count(), 0, "no <input> in theme popover");
  await p.click('[data-testid="glyph-font-kai"]');
  await p.click('[data-testid="glyph-size-lg"]');
  assert.equal(await p.locator("html").getAttribute("data-glyph-font"), "kai");
  assert.equal(await p.locator("html").getAttribute("data-glyph-size"), "lg");

  // Dark mode + Zen + Kai + Large check
  await p.click('[data-testid="color-mode-dark"]');
  assert.equal(await p.locator("html").getAttribute("data-mode"), "dark");
  await p.keyboard.press("Escape");
  await p.waitForFunction(() => !document.querySelector('[data-testid="theme-popover"]'));

  const kaiStyle = await p.evaluate(() => {
    const el = document.querySelector(".glyph-stage");
    const cs = getComputedStyle(el);
    return { fontSize: parseFloat(cs.fontSize), fontFamily: cs.fontFamily, fontWeight: cs.fontWeight };
  });
  assert.ok(isKaiFontFamily(kaiStyle.fontFamily), `Expected Kai font fallback, got: ${kaiStyle.fontFamily}`);
  assert.ok(kaiStyle.fontSize > baseStyle.fontSize, `Expected larger glyph fontSize (${kaiStyle.fontSize} > ${baseStyle.fontSize})`);
  await checkNoOverflow(p, "desktop kai lg dark");

  // Zen mode with Kai + Large + Dark
  await p.click('[data-testid="zen-mode-toggle"]');
  await p.waitForSelector('.app-page[data-zen="true"]');
  await checkNoOverflow(p, "desktop zen kai lg dark");
  await p.click('[data-testid="zen-exit-btn"]');

  // Verify reverse root keycap stays monospace (NOT Kai)
  await p.keyboard.press("Alt+Digit1");
  await p.keyboard.press("Alt+KeyW");
  await p.waitForSelector(".glyph-stage.is-reverse");
  const revFont = await p.evaluate(() => getComputedStyle(document.querySelector(".glyph-stage.is-reverse")).fontFamily);
  assert.ok(!/BiauKai|DFKai|Kaiti|STKaiti|TW-Kai|UKai/i.test(revFont), `Reverse keycap must not use Kai: ${revFont}`);

  // Check persistence across reload
  await p.reload({ waitUntil: "networkidle" });
  assert.equal(await p.locator("html").getAttribute("data-glyph-font"), "kai");
  assert.equal(await p.locator("html").getAttribute("data-glyph-size"), "lg");
  await p.keyboard.press("Alt+Digit2");
  assert.equal(await p.locator('[data-testid="auto-next-toggle"]').getAttribute("aria-pressed"), "true");

  // Check switching to lookup/history exits zen mode automatically
  await p.click('[data-testid="zen-mode-toggle"]');
  await p.waitForSelector('.app-page[data-zen="true"]');
  await p.keyboard.press("Alt+Digit5");
  await p.waitForSelector('[data-testid="lookup-input"]');
  assert.equal(await p.locator(".app-page").getAttribute("data-zen"), null, "switching to lookup must exit zen mode");

  const v = await p.evaluate(() => window.__cspViolations || []);
  cspViolations.push(...v.map((x) => ({ ctx: "desktop", ...x })));
  await ctx.close();
}

// 1b) Desktop collapsible missed panel
{
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    locale: "zh-TW",
    colorScheme: "dark",
  });
  await addCspListener(ctx);
  await ctx.addInitScript(() => {
    localStorage.setItem(
      "boshiamy-practice-stats-v1",
      JSON.stringify({ ok: 10, tried: 12, streak: 1, missChars: { 我: 2 }, missRoots: { "d:日": 1 } }),
    );
  });
  const p = await ctx.newPage();
  hook(p);
  await p.goto(BASE, { waitUntil: "networkidle" });
  await p.keyboard.press("Alt+Digit2");
  await p.waitForSelector(".glyph-stage");

  assert.equal(await p.locator('[data-testid="desktop-missed-panel"]').count(), 0, "missed panel should be collapsed by default");
  const toggle = p.locator('[data-testid="desktop-missed-toggle"]');
  assert.equal(await toggle.isVisible(), true, "missed toggle button should be visible");
  await toggle.click();
  await p.waitForSelector('[data-testid="desktop-missed-panel"]');
  assert.equal(await p.locator('[data-testid="sidebar-missed-star"]').count(), 1, "star button inside missed panel");
  assert.equal(await p.locator('[data-testid="sidebar-missed-lookup"]').count(), 1, "lookup button inside missed panel");
  await toggle.click();
  assert.equal(await p.locator('[data-testid="desktop-missed-panel"]').count(), 0, "missed panel should collapse again");
  await checkNoOverflow(p, "desktop missed panel");

  const v = await p.evaluate(() => window.__cspViolations || []);
  cspViolations.push(...v.map((x) => ({ ctx: "desktop-missed", ...x })));
  await ctx.close();
}

// 2) Mobile F4 (Glyph Font/Size + zero <input> + zero overflow)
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
  await checkMobileZeroInputs(p, `${label} initial`);
  await checkNoOverflow(p, `${label} initial`);

  const baseSize = await p.evaluate(() => parseFloat(getComputedStyle(document.querySelector(".mobile-glyph")).fontSize));

  // Open settings drawer
  await p.click('button[aria-label="設定"]');
  await p.waitForSelector('[data-testid="mobile-theme-section"]');
  await checkMobileZeroInputs(p, `${label} settings open`);

  await p.click('[data-testid="glyph-font-kai"]');
  await p.click('[data-testid="glyph-size-lg"]');
  assert.equal(await p.locator("html").getAttribute("data-glyph-font"), "kai");
  assert.equal(await p.locator("html").getAttribute("data-glyph-size"), "lg");

  // Close drawer
  await p.keyboard.press("Escape");
  await p.waitForFunction(() => !document.querySelector('[data-testid="mobile-theme-section"]'));
  await checkNoOverflow(p, `${label} roots kai lg`);

  const kaiStyle = await p.evaluate(() => {
    const cs = getComputedStyle(document.querySelector(".mobile-glyph"));
    return { fontSize: parseFloat(cs.fontSize), fontFamily: cs.fontFamily };
  });
  assert.ok(isKaiFontFamily(kaiStyle.fontFamily), `${label}: expected Kai fallback, got ${kaiStyle.fontFamily}`);
  assert.ok(kaiStyle.fontSize > baseSize, `${label}: expected larger mobile glyph (${kaiStyle.fontSize} > ${baseSize})`);

  // Switch to reverse root -> must stay non-Kai monospace
  await p.click('button[aria-label="設定"]');
  await p.waitForSelector('[data-testid="mobile-theme-section"]');
  await p.click('button:has-text("看按鍵認字根")');
  await p.keyboard.press("Escape");
  await p.waitForSelector(".mobile-glyph.is-reverse");
  const revFont = await p.evaluate(() => getComputedStyle(document.querySelector(".mobile-glyph.is-reverse")).fontFamily);
  assert.ok(!/BiauKai|DFKai|Kaiti|STKaiti|TW-Kai|UKai/i.test(revFont), `${label}: reverse glyph must not use Kai: ${revFont}`);
  await checkMobileZeroInputs(p, `${label} reverse root`);
  await checkNoOverflow(p, `${label} reverse root`);

  // Switch to phrases mode (4-char idioms possible) -> zero overflow & zero input
  await p.click('[data-testid="mobile-mode-chip-phrases"]');
  await p.waitForSelector(".phrase-char");
  await checkMobileZeroInputs(p, `${label} phrases kai lg`);
  await checkNoOverflow(p, `${label} phrases kai lg`);

  // Reload persistence check
  await p.reload({ waitUntil: "networkidle" });
  assert.equal(await p.locator("html").getAttribute("data-glyph-font"), "kai");
  assert.equal(await p.locator("html").getAttribute("data-glyph-size"), "lg");
  await checkMobileZeroInputs(p, `${label} after reload`);
  await checkNoOverflow(p, `${label} after reload`);

  const v = await p.evaluate(() => window.__cspViolations || []);
  cspViolations.push(...v.map((x) => ({ ctx: label, ...x })));
  await ctx.close();
}

await browser.close();

assert.equal(errs.length, 0, "Runtime errors:\n" + errs.join("\n"));
assert.equal(cspViolations.length, 0, "CSP violations:\n" + JSON.stringify(cspViolations, null, 2));
console.log("F3+F4 UI TEST PASS");
