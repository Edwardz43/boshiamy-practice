// Run with preview server on http://127.0.0.1:4180/
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs";

const BASE = "http://127.0.0.1:4180/";
const table = JSON.parse(fs.readFileSync("public/liu-table.json", "utf8"));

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

async function curArticleChar(p) {
  return (await p.locator('.article-passage span[style*="outline"]').textContent()) ?? "";
}

async function runScenario(name, ctxOpts, colorScheme) {
  const mobile = !!ctxOpts.isMobile;

  // 1) F1: Default offline immediate open (0 wiki requests) -> click wiki (blocked) -> fallback to offline -> switch offline article -> custom paste full flow
  {
    const ctx = await browser.newContext({ ...ctxOpts, locale: "zh-TW", colorScheme });
    await addCspListener(ctx);
    let wikiHits = 0;
    await ctx.route("https://zh.wikipedia.org/**", (route) => {
      wikiHits += 1;
      return route.abort();
    });
    let expectAbort = false;
    const p = await ctx.newPage();
    hook(p, () => expectAbort);
    await p.goto(BASE, { waitUntil: "networkidle" });

    if (mobile) {
      await p.click('[data-testid="mobile-mode-chip-article"]');
    } else {
      await p.keyboard.press("Alt+Digit4");
    }

    await p.waitForSelector('[data-testid="article-passage"]');
    const defaultTitle = await p.locator(".article-title").textContent();
    assert.ok(defaultTitle && defaultTitle.includes("離線精選"), name + ": default should open offline title");
    assert.equal(wikiHits, 0, name + ": default article mode must not fetch Wikipedia");

    expectAbort = true;
    await p.click('[data-testid="article-src-wiki"]');
    await p.waitForSelector('[data-testid="article-fallback-offline"]');
    expectAbort = false;
    if (mobile) await checkNoOverflow(p, name + " wiki error");

    // Click fallback button to switch to offline
    await p.click('[data-testid="article-fallback-offline"]');
    await p.waitForSelector('[data-testid="article-passage"]');
    const firstTitle = await p.locator(".article-title").textContent();
    assert.ok(firstTitle && firstTitle.includes("離線精選"), name + ": should show offline title");
    if (mobile) {
      assert.equal(await p.locator("input").count(), 0, name + ": mobile offline must have 0 inputs");
      await checkNoOverflow(p, name + " offline ready");
    }

    // Type one char in offline article to verify progression
    const ch0 = await curArticleChar(p);
    const code0 = table[ch0].split("|")[0].split(" ")[0];
    if (mobile) {
      for (const l of code0) await p.locator('.os-key[aria-label="' + l + '"]').tap();
      await p.getByRole("button", { name: "送出", exact: true }).tap();
    } else {
      await p.fill('input[aria-label="文章練習字碼"]', code0);
      await p.keyboard.press("Enter");
    }
    await p.waitForTimeout(80);
    assert.notEqual(await curArticleChar(p), ch0, name + ": should advance to next char");

    // Switch offline passage via "換一篇"
    await p.click('[data-testid="article-offline-next"]');
    await p.waitForTimeout(80);
    const secondTitle = await p.locator(".article-title").textContent();
    assert.notEqual(secondTitle, firstTitle, name + ": offline next should change article");

    // Switch to custom paste
    await p.click('[data-testid="article-src-custom"]');
    await p.waitForSelector('[data-testid="article-custom-panel"]');
    await p.fill('[data-testid="article-custom-textarea"]', "https://example.com/news  我的  國  ");
    if (mobile) await checkNoOverflow(p, name + " custom editor");

    await p.click('[data-testid="article-custom-start"]');
    await p.waitForSelector('[data-testid="article-passage"]');
    assert.equal(await p.locator('[data-testid="article-custom-panel"]').count(), 0, name + ": panel must unmount");
    assert.equal(await p.locator("textarea").count(), 0, name + ": textarea must unmount");
    if (mobile) {
      assert.equal(await p.locator("input").count(), 0, name + ": mobile custom typing must have 0 inputs");
    }

    // Complete the 3-char custom article ("我的國")
    for (let guard = 0; guard < 10; guard++) {
      if (await p.locator('[data-testid="article-result"]').count()) break;
      if (mobile) {
        const ans = await p.locator('[data-testid="mobile-root"]').getAttribute("data-answer");
        for (const l of ans) await p.locator('.os-key[aria-label="' + l + '"]').tap();
        await p.getByRole("button", { name: "送出", exact: true }).tap();
      } else {
        const c = await curArticleChar(p);
        const code = table[c].split("|")[0].split(" ")[0];
        await p.fill('input[aria-label="文章練習字碼"]', code);
        await p.keyboard.press("Enter");
      }
      await p.waitForTimeout(60);
    }
    await p.waitForSelector('[data-testid="article-result"]');

    // Re-open custom paste panel from result
    await p.click('[data-testid="article-custom-edit"]');
    await p.waitForSelector('[data-testid="article-custom-panel"]');

    cspViolations.push(...(await p.evaluate(() => window.__cspViolations || [])));
    await ctx.close();
  }

  // 2) F2: Root category drill + reverse 4-choices + review-category empty state
  {
    const ctx = await browser.newContext({ ...ctxOpts, locale: "zh-TW", colorScheme });
    await addCspListener(ctx);
    await ctx.addInitScript(() => {
      localStorage.setItem(
        "boshiamy-practice-stats-v1",
        JSON.stringify({ ok: 5, tried: 7, streak: 0, missChars: {}, missRoots: { "d:日": 2 } }),
      );
      localStorage.setItem("boshiamy-auto-next-v2", "0");
    });
    const p = await ctx.newPage();
    hook(p);
    await p.goto(BASE, { waitUntil: "networkidle" });

    if (mobile) {
      await p.click('[data-testid="mobile-mode-chip-roots"]');
      await p.getByRole("button", { name: "設定" }).tap();
      await p.waitForSelector('[data-testid="settings-sheet"]');
      await checkNoOverflow(p, name + " settings sheet");
      await p.waitForSelector('[data-testid="root-cat-簡速"]');
      await p.waitForSelector('[data-testid="root-cat-易混"]');
      await p.click('[data-testid="root-cat-硬背"]');
      await p.locator(".sheet-close").tap();
    } else {
      await p.keyboard.press("Alt+Digit1");
      await p.waitForSelector('[data-testid="root-cat-bar"]');
      await p.waitForSelector('[data-testid="root-cat-簡速"]');
      await p.waitForSelector('[data-testid="root-cat-易混"]');
      await p.click('[data-testid="root-cat-硬背"]');
    }
    await p.waitForTimeout(80);

    // Check 5 consecutive draws all belong to 硬背
    for (let i = 0; i < 5; i++) {
      const catText = mobile
        ? await p.locator(".mobile-q .mobile-caption").first().textContent()
        : await p.locator(".stage-card .stage-meta").first().textContent();
      assert.equal(catText?.trim(), "硬背", `${name}: draw ${i} expected 硬背, got ${catText}`);
      if (mobile) {
        await p.getByRole("button", { name: "跳過", exact: true }).tap();
      } else {
        await p.keyboard.press("Escape");
      }
      await p.waitForTimeout(50);
    }

    // Switch to reverse mode in 硬背 category: still yields 4 distinct choices
    if (mobile) {
      await p.getByRole("button", { name: "設定" }).tap();
      await p.waitForSelector('[data-testid="settings-sheet"]');
      await p.getByRole("button", { name: "看按鍵認字根", exact: true }).tap();
      await p.locator(".sheet-close").tap();
      await p.waitForTimeout(80);
      assert.equal(await p.locator(".choice-btn").count(), 4, name + ": mobile reverse must have 4 choices");
      await checkNoOverflow(p, name + " mobile reverse");
    } else {
      await p.getByRole("button", { name: /看按鍵認字根/ }).click();
      await p.waitForTimeout(80);
      assert.equal(await p.locator(".desktop-choice-btn").count(), 4, name + ": desktop reverse must have 4 choices");
    }

    // Turn on review while in 硬背 (missRoots only has d:日 which is 形) -> root-cat-empty
    if (mobile) {
      await p.getByRole("button", { name: "設定" }).tap();
      await p.waitForSelector('[data-testid="settings-sheet"]');
      await p.getByRole("button", { name: "複習錯字", exact: true }).tap();
      await p.locator(".sheet-close").tap();
    } else {
      await p.getByRole("button", { name: /複習錯字/ }).click();
    }
    await p.waitForSelector('[data-testid="root-cat-empty"]');
    if (mobile) await checkNoOverflow(p, name + " root-cat-empty");

    // Reset back to all -> question returns
    await p.click('[data-testid="root-cat-reset-all"]');
    await p.waitForFunction(() => !document.querySelector('[data-testid="root-cat-empty"]'));
    if (mobile) {
      assert.equal(await p.locator("input").count(), 0, name + ": mobile must stay 0 inputs");
    }

    cspViolations.push(...(await p.evaluate(() => window.__cspViolations || [])));
    await ctx.close();
  }
}

await runScenario("desktop-light", { viewport: { width: 1280, height: 900 } }, "light");
await runScenario("desktop-dark", { viewport: { width: 1280, height: 900 } }, "dark");
await runScenario(
  "mobile-light",
  { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true },
  "light",
);
await runScenario(
  "mobile-dark",
  { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true },
  "dark",
);

await browser.close();

assert.equal(errs.length, 0, "unexpected browser errors: " + errs.join("; "));
assert.equal(cspViolations.length, 0, "CSP violations: " + JSON.stringify(cspViolations));

console.log("test-f1-f2-ui: ALL PASSED");
