import { chromium } from "playwright-core";
import fs from "node:fs";
import assert from "node:assert/strict";

const BASE = "http://127.0.0.1:4180/";

const appSrc = fs.readFileSync("src/App.tsx", "utf8");
const m = appSrc.match(/const CHARS: CharItem\[\] = (\[.*?\]);/);
assert.ok(m, "CHARS array not found in src/App.tsx");
const CHARS = JSON.parse(m[1]);
const byChar = new Map(CHARS.map((x) => [x.c, x]));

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

async function answerChar(p, mobile, correct) {
  const glyphSel = mobile ? ".mobile-glyph" : ".glyph-stage";
  await p.waitForSelector(glyphSel);
  const ch = (await p.locator(glyphSel).first().textContent()).trim();
  const item = byChar.get(ch);
  assert.ok(item, "char not found in CHARS: " + ch);
  const code = correct ? item.k[0] : "zzzz";

  if (mobile) {
    for (const c of code) {
      await p.keyboard.press("Key" + c.toUpperCase());
    }
    await p.click(".os-action.is-primary");
  } else {
    const input = p.locator('input[aria-label="嘸蝦米字碼"]');
    await input.fill(code);
    await p.keyboard.press("Enter");
  }
}

async function advanceNext(p, mobile) {
  if (mobile) {
    await p.click(".os-action.is-primary");
  } else {
    await p.keyboard.press("Enter");
  }
}

async function runView(name, ctxOpts, scheme, fullFever) {
  const ctx = await browser.newContext({ ...ctxOpts, locale: "zh-TW", colorScheme: scheme });
  await ctx.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (e) => {
      window.__cspViolations.push({
        effectiveDirective: e.effectiveDirective,
        blockedURI: e.blockedURI,
      });
    });
  });
  const p = await ctx.newPage();
  hook(p);
  await p.goto(BASE, { waitUntil: "networkidle" });
  const mobile = !!ctxOpts.isMobile;

  // Switch to chars mode
  if (mobile) {
    await p.click('[data-testid="mobile-mode-chip-chars"]');
    await p.waitForSelector(".mobile-glyph");
    const inputCount = await p.locator("input").count();
    assert.equal(inputCount, 0, name + " must have 0 <input> elements on mobile");
  } else {
    await p.keyboard.press("Alt+Digit2");
    await p.waitForSelector('input[aria-label="嘸蝦米字碼"]');
  }

  // Turn sound on to verify Web Audio synthesis never throws in headless Chromium
  if (mobile) {
    await p.click(".gear-btn");
    await p.click('[data-testid="mobile-sound-toggle"]');
    await p.click(".sheet-close");
  } else {
    await p.click('[data-testid="sound-toggle"]');
  }

  const targetHits = fullFever ? 30 : 6;
  for (let i = 1; i <= targetHits; i++) {
    await answerChar(p, mobile, true);
    if (i >= 2) {
      await p.waitForSelector('[data-testid="combo-hud"]');
      const countText = (await p.locator('[data-testid="combo-count"]').textContent()).trim();
      assert.equal(countText, String(i), `${name} expected combo ${i}, got ${countText}`);
    }
    if (i === 5) {
      const badge = (await p.locator('[data-testid="combo-tier-badge"]').textContent()).trim();
      assert.equal(badge, "WARM", `${name} expected WARM badge at 5`);
    }
    if (i === 15) {
      const badge = (await p.locator('[data-testid="combo-tier-badge"]').textContent()).trim();
      assert.equal(badge, "HOT", `${name} expected HOT badge at 15`);
    }
    if (i === 30) {
      const badge = (await p.locator('[data-testid="combo-tier-badge"]').textContent()).trim();
      assert.equal(badge, "FEVER!", `${name} expected FEVER! badge at 30`);
      const feverCount = await p.locator('[data-fever="true"]').count();
      assert.ok(feverCount >= 1, `${name} expected [data-fever="true"] at 30`);
      if (mobile) {
        const sw = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert.ok(sw <= 1, `${name} Fever horizontal overflow: ${sw}`);
        const inp = await p.locator("input").count();
        assert.equal(inp, 0, `${name} Fever must keep 0 <input> on mobile`);
      }
    }
    await advanceNext(p, mobile);
  }

  // Intentionally answer wrong to break combo
  await answerChar(p, mobile, false);
  await p.waitForFunction(() => !document.querySelector('[data-testid="combo-hud"]'));
  assert.equal(await p.locator('[data-fever="true"]').count(), 0, `${name} fever should clear on break`);

  const storedBest = await p.evaluate(() => localStorage.getItem("boshiamy-best-combo-v1"));
  assert.equal(storedBest, String(targetHits), `${name} localStorage best combo mismatch`);

  // Verify history page shows best combo
  if (mobile) {
    await p.click('[data-testid="mobile-mode-chip-history"]');
  } else {
    await p.keyboard.press("Alt+Digit6");
  }
  await p.waitForSelector('[data-testid="history-best-combo"]');
  const bestText = (await p.locator('[data-testid="history-best-combo"]').textContent()).trim();
  assert.ok(bestText.includes(String(targetHits)), `${name} history-best-combo missing ${targetHits}: ${bestText}`);

  // Return to chars mode and test combo FX toggle
  if (mobile) {
    await p.click('[data-testid="mobile-mode-chip-chars"]');
    await p.waitForSelector(".mobile-glyph");
    await p.click(".gear-btn");
    const fxBtn = p.locator('[data-testid="mobile-combo-fx-toggle"]');
    assert.equal(await fxBtn.getAttribute("aria-pressed"), "true");
    await fxBtn.click();
    assert.equal(await fxBtn.getAttribute("aria-pressed"), "false");
    await p.click(".sheet-close");
  } else {
    await p.keyboard.press("Alt+Digit2");
    await p.waitForSelector('input[aria-label="嘸蝦米字碼"]');
    const fxBtn = p.locator('[data-testid="combo-fx-toggle"]');
    assert.equal(await fxBtn.getAttribute("aria-pressed"), "true");
    await fxBtn.click();
    assert.equal(await fxBtn.getAttribute("aria-pressed"), "false");
  }

  // Answer 3 questions with FX off -> combo-hud & data-fever must not appear
  for (let i = 0; i < 3; i++) {
    await answerChar(p, mobile, true);
    assert.equal(await p.locator('[data-testid="combo-hud"]').count(), 0, `${name} combo-hud should stay hidden when FX off`);
    assert.equal(await p.locator('[data-fever="true"]').count(), 0, `${name} data-fever should stay off when FX off`);
    await advanceNext(p, mobile);
  }

  // Reload and confirm FX setting persisted
  await p.reload({ waitUntil: "networkidle" });
  const fxStored = await p.evaluate(() => localStorage.getItem("boshiamy-combo-fx-v1"));
  assert.equal(fxStored, "0", `${name} combo-fx setting did not persist`);
  if (mobile) {
    await p.click(".gear-btn");
    assert.equal(await p.locator('[data-testid="mobile-combo-fx-toggle"]').getAttribute("aria-pressed"), "false");
    await p.click(".sheet-close");
    assert.equal(await p.locator("input").count(), 0, `${name} reload mobile must keep 0 <input>`);
    const swAfter = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(swAfter <= 1, `${name} reload mobile horizontal overflow: ${swAfter}`);
  } else {
    assert.equal(await p.locator('[data-testid="combo-fx-toggle"]').getAttribute("aria-pressed"), "false");
  }

  const vio = await p.evaluate(() => window.__cspViolations || []);
  for (const v of vio) cspViolations.push({ name, ...v });

  await ctx.close();
}

try {
  await runView("desktop-light", { viewport: { width: 1280, height: 900 } }, "light", true);
  await runView("desktop-dark", { viewport: { width: 1280, height: 900 } }, "dark", false);
  await runView("mobile-light", { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true }, "light", true);
  await runView("mobile-dark", { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true }, "dark", false);
} finally {
  await browser.close();
}

assert.equal(errs.length, 0, "Runtime errors:\n" + errs.join("\n"));
assert.equal(cspViolations.length, 0, "CSP violations:\n" + JSON.stringify(cspViolations));
console.log("ALL OK");
