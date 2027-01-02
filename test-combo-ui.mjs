import { chromium } from "playwright-core";
import fs from "node:fs";
import assert from "node:assert/strict";

const BASE = "http://127.0.0.1:4180/";

const appSrc = fs.readFileSync("src/charData.ts", "utf8");
const m = appSrc.match(/const CHARS: CharItem\[\] = (\[.*?\]);/);
assert.ok(m, "CHARS array not found in src/charData.ts");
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
      if (i === 2) {
        const bgRgb = await p.evaluate(() => {
          const el = document.querySelector('[data-testid="combo-hud"]');
          if (!el) return null;
          const bg = getComputedStyle(el).backgroundColor;
          const rgba = bg.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
          if (rgba) return [Number(rgba[1]), Number(rgba[2]), Number(rgba[3])];
          const srgb = bg.match(/^color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/i);
          if (srgb) return [Number(srgb[1]) * 255, Number(srgb[2]) * 255, Number(srgb[3]) * 255];
          return bg;
        });
        assert.ok(Array.isArray(bgRgb), `${name} unexpected combo-hud backgroundColor: ${String(bgRgb)}`);
        if (scheme === "dark") {
          assert.ok(bgRgb[0] < 100 && bgRgb[1] < 100 && bgRgb[2] < 100, `${name} dark combo-hud bg too light: ${bgRgb.join(",")}`);
        } else {
          assert.ok(bgRgb[0] > 200 && bgRgb[1] > 200 && bgRgb[2] > 200, `${name} light combo-hud bg too dark: ${bgRgb.join(",")}`);
        }
      }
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

async function verifyMobileStageHudLayout(modeName, p) {
  await p.waitForSelector('[data-testid="combo-hud"]');
  const info = await p.evaluate(() => {
    const hud = document.querySelector('[data-testid="combo-hud"]');
    const gear = document.querySelector('.gear-btn');
    const stage = document.querySelector('.mobile-stage');
    if (!hud || !gear || !stage) return null;
    const hudRect = hud.getBoundingClientRect();
    const gearRect = gear.getBoundingClientRect();
    const stageRect = stage.getBoundingClientRect();
    return {
      inStageHost: Boolean(hud.closest('.mobile-stage .mobile-stage-host')),
      modeHostCount: document.querySelectorAll('.mobile-mode-host').length,
      inputCount: document.querySelectorAll('input').length,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      hudRect: { top: hudRect.top, right: hudRect.right, bottom: hudRect.bottom, left: hudRect.left },
      gearRect: { top: gearRect.top, right: gearRect.right, bottom: gearRect.bottom, left: gearRect.left },
      stageRect: { top: stageRect.top, right: stageRect.right, bottom: stageRect.bottom, left: stageRect.left },
    };
  });
  assert.ok(info, `${modeName} missing combo-hud, gear-btn, or mobile-stage`);
  assert.equal(info.inStageHost, true, `${modeName} combo-hud must mount inside .mobile-stage .mobile-stage-host`);
  assert.equal(info.modeHostCount, 0, `${modeName} must not render .mobile-mode-host`);
  assert.equal(info.inputCount, 0, `${modeName} must keep 0 <input> on mobile`);
  assert.ok(info.overflow <= 1, `${modeName} horizontal overflow: ${info.overflow}`);
  assert.ok(info.hudRect.top >= info.stageRect.top - 1, `${modeName} combo-hud top (${info.hudRect.top}) above mobile-stage (${info.stageRect.top})`);
  const noGearOverlap =
    info.hudRect.top >= info.gearRect.bottom - 1 ||
    info.hudRect.right <= info.gearRect.left ||
    info.hudRect.left >= info.gearRect.right ||
    info.hudRect.bottom <= info.gearRect.top;
  assert.ok(noGearOverlap, `${modeName} combo-hud (${JSON.stringify(info.hudRect)}) overlaps gear-btn (${JSON.stringify(info.gearRect)})`);
}

async function runMobilePhrasesAndArticleCheck() {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 780 },
    isMobile: true,
    hasTouch: true,
    locale: "zh-TW",
    colorScheme: "dark",
  });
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

  // 1) Phrases mode on mobile
  await p.click('[data-testid="mobile-mode-chip-phrases"]');
  await p.waitForSelector('[data-testid="phrase-stage"]');
  for (let i = 0; i < 2; i++) {
    const code = (await p.locator('[data-testid="phrase-stage"]').getAttribute("data-answer")) || "";
    assert.ok(code.length > 0, "phrases data-answer should be non-empty");
    for (const c of code) {
      await p.keyboard.press("Key" + c.toUpperCase());
    }
    await p.click(".os-action.is-primary");
    await p.waitForTimeout(60);
  }
  await verifyMobileStageHudLayout("mobile-phrases-dark", p);

  // 2) Article mode (offline) on mobile
  await p.click('[data-testid="mobile-mode-chip-article"]');
  await p.waitForSelector('[data-testid="article-src-offline"]');
  await p.click('[data-testid="article-src-offline"]');
  await p.waitForSelector('[data-testid="article-passage"]');
  await p.waitForFunction(() => {
    const root = document.querySelector('[data-testid="mobile-root"]');
    return root && (root.getAttribute("data-answer") || "").length > 0;
  });
  for (let i = 0; i < 2; i++) {
    const code = (await p.locator('[data-testid="mobile-root"]').getAttribute("data-answer")) || "";
    assert.ok(code.length > 0, "article data-answer should be non-empty");
    for (const c of code) {
      await p.keyboard.press("Key" + c.toUpperCase());
    }
    await p.click(".os-action.is-primary");
    await p.waitForTimeout(60);
  }
  await verifyMobileStageHudLayout("mobile-article-dark", p);

  const vio = await p.evaluate(() => window.__cspViolations || []);
  for (const v of vio) cspViolations.push({ name: "mobile-phrases-article", ...v });
  await ctx.close();
}

try {
  await runView("desktop-light", { viewport: { width: 1280, height: 900 } }, "light", true);
  await runView("desktop-dark", { viewport: { width: 1280, height: 900 } }, "dark", false);
  await runView("mobile-light", { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true }, "light", true);
  await runView("mobile-dark", { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true }, "dark", false);
  await runMobilePhrasesAndArticleCheck();
} finally {
  await browser.close();
}

assert.equal(errs.length, 0, "Runtime errors:\n" + errs.join("\n"));
assert.equal(cspViolations.length, 0, "CSP violations:\n" + JSON.stringify(cspViolations));
console.log("ALL OK");
