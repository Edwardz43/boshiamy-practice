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

function hook(p, isExpectedNetErr) {
  p.on("pageerror", (e) => errs.push("PAGEERROR " + e.message));
  p.on("console", (msg) => {
    if (msg.type() === "error") {
      if (isExpectedNetErr?.() && msg.text().includes("net::ERR_FAILED")) return;
      errs.push("CONSOLE " + msg.text());
    }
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

// 1) Desktop: default random drawOrder, bag persistence across reload, toggle to weighted, offline articles full round
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, locale: "zh-TW" });
  await addCspListener(ctx);
  await ctx.route("https://zh.wikipedia.org/**", (route) => route.abort());
  let expectAbort = false;

  const p = await ctx.newPage();
  hook(p, () => expectAbort);
  await p.goto(BASE, { waitUntil: "networkidle" });

  // Switch to chars mode
  await p.keyboard.press("Alt+Digit2");
  await p.waitForSelector('[data-testid="draw-order-toggle"]');
  assert.equal(
    (await p.locator('[data-testid="draw-order-toggle"]').textContent())?.trim(),
    "完全隨機",
    "desktop chars default drawOrder should be 完全隨機",
  );

  // Also check short & timed modes have the toggle
  await p.keyboard.press("Alt+Digit7");
  assert.equal(
    (await p.locator('[data-testid="draw-order-toggle"]').textContent())?.trim(),
    "完全隨機",
    "desktop short default drawOrder should be 完全隨機",
  );
  await p.keyboard.press("Alt+Digit3");
  assert.equal(
    (await p.locator('[data-testid="draw-order-toggle"]').textContent())?.trim(),
    "完全隨機",
    "desktop timed default drawOrder should be 完全隨機",
  );

  // Back to chars and verify bag persistence across reload
  await p.keyboard.press("Alt+Digit2");
  await p.waitForSelector(".glyph-stage");
  const ch1 = (await p.locator(".glyph-stage").textContent())?.trim();
  const bag1 = await p.evaluate(() => JSON.parse(localStorage.getItem("boshiamy-draw-bags-v1") || "{}"));
  assert.ok(bag1.chars && Array.isArray(bag1.chars.ids), "chars bag should be persisted");
  const len1 = bag1.chars.ids.length;
  assert.equal(bag1.chars.recent[bag1.chars.recent.length - 1], ch1);

  await p.keyboard.press("Escape");
  await p.waitForTimeout(50);
  const ch2 = (await p.locator(".glyph-stage").textContent())?.trim();
  assert.notEqual(ch2, ch1, "next char should differ");
  const bag2 = await p.evaluate(() => JSON.parse(localStorage.getItem("boshiamy-draw-bags-v1") || "{}"));
  assert.equal(bag2.chars.ids.length, len1 - 1, "bag.ids should decrement after drawing next char");

  // Reload page and switch back to chars: bag continues without resetting
  await p.reload({ waitUntil: "networkidle" });
  await p.keyboard.press("Alt+Digit2");
  await p.waitForSelector(".glyph-stage");
  const ch3 = (await p.locator(".glyph-stage").textContent())?.trim();
  assert.notEqual(ch3, ch2, "char after reload should continue from persisted bag without repeating");
  const bag3 = await p.evaluate(() => JSON.parse(localStorage.getItem("boshiamy-draw-bags-v1") || "{}"));
  assert.equal(bag3.chars.ids.length, len1 - 2, "persisted bag.ids should continue across reload");

  // Toggle drawOrder to weighted and verify persistence across reload
  await p.click('[data-testid="draw-order-toggle"]');
  await p.waitForTimeout(50);
  assert.equal(
    (await p.locator('[data-testid="draw-order-toggle"]').textContent())?.trim(),
    "字頻優先",
    "toggle should switch to 字頻優先",
  );
  assert.equal(
    await p.evaluate(() => localStorage.getItem("boshiamy-draw-order-v1")),
    "weighted",
    "localStorage should store weighted",
  );

  await p.reload({ waitUntil: "networkidle" });
  await p.keyboard.press("Alt+Digit2");
  await p.waitForSelector('[data-testid="draw-order-toggle"]');
  assert.equal(
    (await p.locator('[data-testid="draw-order-toggle"]').textContent())?.trim(),
    "字頻優先",
    "weighted drawOrder should persist across reload",
  );

  // Switch back to random
  await p.click('[data-testid="draw-order-toggle"]');
  await p.waitForTimeout(50);
  assert.equal(await p.evaluate(() => localStorage.getItem("boshiamy-draw-order-v1")), "random");

  // Article offline shuffle bag: default opens offline directly, 12 draws without duplicate + persisted in localStorage
  await p.keyboard.press("Alt+Digit4");
  await p.waitForSelector('[data-testid="article-passage"]');
  const defaultArtTitle = (await p.locator(".article-title").textContent())?.trim() || "";
  assert.ok(defaultArtTitle.includes("離線精選"), "article mode should default to offline selection: " + defaultArtTitle);

  const titles = [];
  titles.push((await p.locator(".article-title").textContent())?.trim());
  for (let i = 0; i < 11; i++) {
    await p.click('[data-testid="article-offline-next"]');
    await p.waitForTimeout(60);
    titles.push((await p.locator(".article-title").textContent())?.trim());
  }
  assert.equal(new Set(titles).size, 12, `offline articles should cycle all 12 without duplicates, got: ${titles.join(", ")}`);

  const bagArt = await p.evaluate(() => JSON.parse(localStorage.getItem("boshiamy-draw-bags-v1") || "{}"));
  assert.ok(bagArt.offlineArticles && Array.isArray(bagArt.offlineArticles.recent), "offlineArticles bag should be persisted");
  assert.equal(bagArt.offlineArticles.recent.length, 12);

  await p.reload({ waitUntil: "networkidle" });
  const bagArtAfter = await p.evaluate(() => JSON.parse(localStorage.getItem("boshiamy-draw-bags-v1") || "{}"));
  assert.equal(bagArtAfter.offlineArticles.recent.length, 12, "offlineArticles bag should persist across reload");

  const v = await p.evaluate(() => window.__cspViolations || []);
  cspViolations.push(...v);
  await ctx.close();
}

// 2) Mobile (390x780): settings drawer toggle, 0 inputs, 0 horizontal overflow, 0 CSP violations
{
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 780 },
    isMobile: true,
    hasTouch: true,
    locale: "zh-TW",
  });
  await addCspListener(ctx);
  const p = await ctx.newPage();
  hook(p);
  await p.goto(BASE, { waitUntil: "networkidle" });

  assert.equal(await p.locator("input").count(), 0, "mobile initial screen must have 0 inputs");
  await checkNoOverflow(p, "mobile initial");

  // Open settings sheet
  await p.click('button[aria-label="設定"]');
  await p.waitForSelector('[data-testid="mobile-draw-order-toggle"]');
  assert.equal(await p.locator("input").count(), 0, "mobile settings sheet must have 0 inputs");
  await checkNoOverflow(p, "mobile settings open");

  const labelBefore = (await p.locator('[data-testid="mobile-draw-order-toggle"]').textContent())?.trim();
  assert.ok(labelBefore && labelBefore.includes("完全隨機"), `expected 完全隨機, got ${labelBefore}`);

  await p.click('[data-testid="mobile-draw-order-toggle"]');
  await p.waitForTimeout(50);
  const labelAfter = (await p.locator('[data-testid="mobile-draw-order-toggle"]').textContent())?.trim();
  assert.ok(labelAfter && labelAfter.includes("字頻優先"), `expected 字頻優先, got ${labelAfter}`);
  assert.equal(await p.evaluate(() => localStorage.getItem("boshiamy-draw-order-v1")), "weighted");
  assert.equal(await p.locator("input").count(), 0, "mobile settings after toggle must still have 0 inputs");

  const v = await p.evaluate(() => window.__cspViolations || []);
  cspViolations.push(...v);
  await ctx.close();
}

await browser.close();
assert.equal(cspViolations.length, 0, "CSP violations: " + JSON.stringify(cspViolations));
assert.equal(errs.length, 0, "Errors: " + errs.join("\n"));
console.log("test-random-ui: ALL PASSED");
