// Run with preview server on http://127.0.0.1:4180/
import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const BASE = "http://127.0.0.1:4180/";

const MOCK_WIKI_API = {
  batchcomplete: true,
  query: {
    pages: [
      {
        pageid: 12345,
        ns: 0,
        title: "測試條目",
        extract: "的的一一的的一一的的一一的的一一的的一一的的一一的的一一的的一一。",
      },
    ],
  },
};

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

async function gotoClassic(p, mobile) {
  await p.goto(BASE, { waitUntil: "networkidle" });
  await p.waitForSelector('[data-testid="arena3d-root"], [data-testid="today-review-cta"], .mobile-shell', { timeout: 20000 });
  if (await p.locator('[data-testid="arena3d-root"]').count()) {
    if (mobile) {
      await p.click('[data-testid="mobile-mode-chip-roots"]');
      await p.waitForSelector(".mobile-shell", { timeout: 10000 });
    } else {
      await p.keyboard.press("Alt+Digit1");
      await p.waitForSelector('[role="tab"][aria-selected="true"]:has-text("字根")', { timeout: 10000 });
    }
    await p.waitForTimeout(100);
  }
}

async function runScenario(name, ctxOpts, colorScheme) {
  const mobile = !!ctxOpts.isMobile;

  // 1) Root decay (2 -> 1) & Char decay (1 -> graduated + review cleared)
  {
    const ctx = await browser.newContext({ ...ctxOpts, locale: "zh-TW", colorScheme });
    await addCspListener(ctx);
    await ctx.addInitScript(() => {
      localStorage.setItem(
        "boshiamy-practice-stats-v1",
        JSON.stringify({ ok: 10, tried: 12, streak: 0, missChars: {}, missRoots: { "d:日": 2 } }),
      );
      localStorage.setItem("boshiamy-auto-next-v2", "0");
    });
    const p = await ctx.newPage();
    hook(p);
    await gotoClassic(p, mobile);
    if (mobile) {
      assert.equal(await p.locator("input").count(), 0, name + ": mobile must have 0 inputs");
      await p.click('[data-testid="mobile-weak-cta"]');
    } else {
      await p.click('[data-testid="today-review-cta"]');
    }
    await p.waitForTimeout(80);
    if (mobile) {
      await p.click('.os-key[aria-label="d"]');
      await p.getByRole("button", { name: "送出", exact: true }).tap();
    } else {
      await p.fill('input[aria-label="字根對應按鍵"]', "d");
      await p.keyboard.press("Enter");
    }
    await p.waitForTimeout(80);
    const statsAfter = await p.evaluate(() => JSON.parse(localStorage.getItem("boshiamy-practice-stats-v1") || "{}"));
    assert.equal(statsAfter.missRoots["d:日"], 1, name + ": root miss should decay 2 -> 1");
    cspViolations.push(...(await p.evaluate(() => window.__cspViolations || [])));
    await ctx.close();
  }

  {
    const ctx = await browser.newContext({ ...ctxOpts, locale: "zh-TW", colorScheme });
    await addCspListener(ctx);
    await ctx.addInitScript(() => {
      localStorage.setItem(
        "boshiamy-practice-stats-v1",
        JSON.stringify({ ok: 10, tried: 12, streak: 0, missChars: { 我: 1 }, missRoots: {} }),
      );
      localStorage.setItem("boshiamy-auto-next-v2", "0");
    });
    const p = await ctx.newPage();
    hook(p);
    await gotoClassic(p, mobile);
    if (mobile) {
      await p.click('[data-testid="mobile-weak-cta"]');
    } else {
      await p.click('[data-testid="today-review-cta"]');
    }
    await p.waitForTimeout(80);
    if (mobile) {
      await p.click('.os-key[aria-label="i"]');
      await p.click('.os-key[aria-label="x"]');
      await p.getByRole("button", { name: "送出", exact: true }).tap();
    } else {
      await p.fill('input[aria-label="嘸蝦米字碼"]', "ix");
      await p.keyboard.press("Enter");
    }
    await p.waitForSelector('[data-testid="weak-graduated-badge"]');
    const statsAfter = await p.evaluate(() => JSON.parse(localStorage.getItem("boshiamy-practice-stats-v1") || "{}"));
    assert.equal(
      Object.prototype.hasOwnProperty.call(statsAfter.missChars || {}, "我"),
      false,
      name + ": graduated char must be deleted from missChars",
    );

    // Advance to next question -> review cleared state
    if (mobile) {
      await p.getByRole("button", { name: "下一題", exact: true }).tap();
    } else {
      await p.keyboard.press("Enter");
    }
    await p.waitForSelector('[data-testid="review-cleared-state"]');
    await p.click('[data-testid="review-back-normal-btn"]');
    await p.waitForFunction(() => !document.querySelector('[data-testid="review-cleared-state"]'));
    if (mobile) {
      assert.equal(await p.locator("input").count(), 0, name + ": mobile must stay 0 inputs after review cleared");
    }

    // Drill star + drill lookup
    if (mobile) {
      await p.click('.os-key[aria-label="z"]');
      await p.click('.os-key[aria-label="z"]');
      await p.getByRole("button", { name: "送出", exact: true }).tap();
    } else {
      await p.fill('input[aria-label="嘸蝦米字碼"]', "zz");
      await p.keyboard.press("Enter");
    }
    await p.waitForSelector('[data-testid="drill-star-btn"]');
    const drillChar = await p.getAttribute('[data-testid="drill-star-btn"]', "data-char");
    await p.click('[data-testid="drill-star-btn"]');
    const wb1 = await p.evaluate(() => JSON.parse(localStorage.getItem("boshiamy-wordbook-v1") || "[]"));
    assert.ok(wb1.includes(drillChar), name + ": drill-star-btn should save " + drillChar);
    await p.click('[data-testid="drill-lookup-btn"]');
    await p.waitForSelector('[data-testid="lookup-results"]');
    assert.equal(await p.inputValue('[data-testid="lookup-input"]'), drillChar, name + ": lookup should prefill " + drillChar);

    cspViolations.push(...(await p.evaluate(() => window.__cspViolations || [])));
    await ctx.close();
  }

  // 2) Article mode feedback star + result star-all + missed lookup
  {
    const ctx = await browser.newContext({ ...ctxOpts, locale: "zh-TW", colorScheme });
    await addCspListener(ctx);
    await ctx.route("https://zh.wikipedia.org/w/api.php**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(MOCK_WIKI_API),
      }),
    );
    const p = await ctx.newPage();
    hook(p);
    await gotoClassic(p, mobile);
    if (mobile) {
      await p.click('[data-testid="mobile-mode-chip-article"]');
    } else {
      await p.keyboard.press("Alt+Digit4");
    }
    await p.waitForSelector('[data-testid="article-src-wiki"]', { timeout: 15000 });
    await p.click('[data-testid="article-src-wiki"]');
    await p.waitForSelector(".article-title a", { timeout: 15000 });

    // Miss first char ("的"), test article-star-btn toggle (add then remove so star-all adds it)
    if (mobile) {
      await p.click('.os-key[aria-label="q"]');
      await p.click('.os-key[aria-label="q"]');
      await p.getByRole("button", { name: "送出", exact: true }).tap();
    } else {
      await p.fill('input[aria-label="文章練習字碼"]', "qq");
      await p.keyboard.press("Enter");
    }
    await p.waitForSelector('[data-testid="article-star-btn"]');
    await p.click('[data-testid="article-star-btn"]');
    let wbArt = await p.evaluate(() => JSON.parse(localStorage.getItem("boshiamy-wordbook-v1") || "[]"));
    assert.ok(wbArt.includes("的"), name + ": article-star-btn should add 的");
    await p.click('[data-testid="article-star-btn"]');
    wbArt = await p.evaluate(() => JSON.parse(localStorage.getItem("boshiamy-wordbook-v1") || "[]"));
    assert.ok(!wbArt.includes("的"), name + ": article-star-btn toggle should remove 的");

    // Advance past bad char
    if (mobile) {
      await p.getByRole("button", { name: "下一字", exact: true }).tap();
    } else {
      await p.keyboard.press("Space");
    }

    // Complete remaining chars quickly
    for (let guard = 0; guard < 60; guard++) {
      if (await p.locator('[data-testid="article-result"]').count()) break;
      if (mobile) {
        const ans = await p.locator('[data-testid="mobile-root"]').getAttribute("data-answer");
        for (const ch of ans || "") await p.click(`.os-key[aria-label="${ch}"]`);
        await p.getByRole("button", { name: "送出", exact: true }).tap();
      } else {
        const curText = await p.locator('.article-passage span[style*="outline"]').textContent();
        const code = curText === "的" ? "d" : "e";
        await p.fill('input[aria-label="文章練習字碼"]', code);
        await p.keyboard.press("Enter");
      }
      await p.waitForTimeout(20);
    }

    await p.waitForSelector('[data-testid="article-star-all"]');
    await p.click('[data-testid="article-star-all"]');
    wbArt = await p.evaluate(() => JSON.parse(localStorage.getItem("boshiamy-wordbook-v1") || "[]"));
    assert.ok(wbArt.includes("的"), name + ": article-star-all should add missed chars");
    await p.click('[data-testid="article-missed-lookup"]');
    await p.waitForSelector('[data-testid="lookup-results"]');
    assert.equal(await p.inputValue('[data-testid="lookup-input"]'), "的", name + ": article missed lookup should jump to 的");

    cspViolations.push(...(await p.evaluate(() => window.__cspViolations || [])));
    await ctx.close();
  }

  // 3) History 26-key heatmap + weak rank star-all & lookup + mobile settings phrases button
  {
    const ctx = await browser.newContext({ ...ctxOpts, locale: "zh-TW", colorScheme });
    await addCspListener(ctx);
    await ctx.addInitScript(() => {
      localStorage.setItem(
        "boshiamy-practice-stats-v1",
        JSON.stringify({ ok: 20, tried: 28, streak: 2, missChars: { 我: 3, 國: 1 }, missRoots: { "d:日": 4 } }),
      );
    });
    const p = await ctx.newPage();
    hook(p);
    await gotoClassic(p, mobile);

    if (mobile) {
      assert.equal(await p.locator("input").count(), 0, name + ": mobile start should have 0 inputs");
      await p.click(".gear-btn");
      await p.waitForSelector('[data-testid="settings-sheet"]');
      const phraseChip = p.locator('[data-testid="settings-sheet"] button.settings-chip:has-text("詞彙連打")');
      assert.equal(await phraseChip.count(), 1, name + ": mobile settings sheet must include 詞彙連打");
      await phraseChip.click();
      await p.click(".sheet-close");
      await p.waitForSelector('[data-testid="phrase-stage"]');
      assert.equal(await p.locator("input").count(), 0, name + ": mobile phrase mode must have 0 inputs");
      await p.click('[data-testid="mobile-mode-chip-history"]');
    } else {
      await p.keyboard.press("Alt+Digit6");
    }

    await p.waitForSelector('[data-testid="history-kb-heatmap"]');
    assert.equal(await p.locator('[data-testid^="kb-hm-key-"]').count(), 26, name + ": must render 26 keycaps");
    assert.ok(Number(await p.getAttribute('[data-testid="kb-hm-key-d"]', "data-level")) > 0, name + ": D key level > 0");
    assert.ok(Number(await p.getAttribute('[data-testid="kb-hm-key-i"]', "data-level")) > 0, name + ": I key level > 0");
    assert.ok(Number(await p.getAttribute('[data-testid="kb-hm-key-x"]', "data-level")) > 0, name + ": X key level > 0");

    // Switch to roots mode
    await p.click('[data-testid="kb-hm-mode-roots"]');
    assert.equal(await p.getAttribute('[data-testid="kb-hm-key-i"]', "data-level"), "0", name + ": I key level 0 in roots mode");
    assert.ok(Number(await p.getAttribute('[data-testid="kb-hm-key-d"]', "data-level")) > 0, name + ": D key stays > 0 in roots mode");

    // Switch to chars mode
    await p.click('[data-testid="kb-hm-mode-chars"]');
    assert.ok(Number(await p.getAttribute('[data-testid="kb-hm-key-i"]', "data-level")) > 0, name + ": I key > 0 in chars mode");
    assert.equal(await p.getAttribute('[data-testid="kb-hm-key-d"]', "data-level"), "0", name + ": D key 0 in chars mode");

    // Back to all mode, click key I -> detail panel shows 我 + star works
    await p.click('[data-testid="kb-hm-mode-all"]');
    await p.click('[data-testid="kb-hm-key-i"]');
    const detailText = await p.textContent('[data-testid="history-kb-detail"]');
    assert.match(detailText || "", /我/, name + ": detail panel for I should mention 我");
    await p.click('[data-testid="kb-hm-char-star"][data-char="我"]');
    let wbHist = await p.evaluate(() => JSON.parse(localStorage.getItem("boshiamy-wordbook-v1") || "[]"));
    assert.ok(wbHist.includes("我"), name + ": kb-hm-char-star should save 我");

    // Weak rank batch star-all adds remaining char ("國")
    await p.click('[data-testid="history-weak-star-all"]');
    wbHist = await p.evaluate(() => JSON.parse(localStorage.getItem("boshiamy-wordbook-v1") || "[]"));
    assert.ok(wbHist.includes("國"), name + ": history-weak-star-all should save 國");

    // Check horizontal overflow in history page before jumping
    const sw = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(sw <= 1, name + ": horizontal overflow in history page: " + sw);

    // Weak item lookup jumps to LookupMode
    await p.click('[data-testid="weak-item-lookup"][data-char="我"]');
    await p.waitForSelector('[data-testid="lookup-results"]');
    assert.equal(await p.inputValue('[data-testid="lookup-input"]'), "我", name + ": weak-item-lookup should open 我");

    cspViolations.push(...(await p.evaluate(() => window.__cspViolations || [])));
    await ctx.close();
  }

  // 4) Cross-diff char weak review (diff=100 default + missed char at r=1000 "揮")
  {
    const ctx = await browser.newContext({ ...ctxOpts, locale: "zh-TW", colorScheme });
    await addCspListener(ctx);
    await ctx.addInitScript(() => {
      localStorage.setItem(
        "boshiamy-practice-stats-v1",
        JSON.stringify({ ok: 10, tried: 12, streak: 0, missChars: { 揮: 1 }, missRoots: {} }),
      );
      localStorage.setItem("boshiamy-auto-next-v2", "0");
    });
    const p = await ctx.newPage();
    hook(p);
    await gotoClassic(p, mobile);

    if (mobile) {
      assert.equal(await p.locator("input").count(), 0, name + ": mobile must have 0 inputs");
      await p.click('[data-testid="mobile-weak-cta"]');
    } else {
      await p.click('[data-testid="today-review-cta"]');
    }
    await p.waitForTimeout(80);

    assert.equal(
      await p.locator('[data-testid="review-cleared-state"]').count(),
      0,
      name + ": cross-diff weak review must not prematurely show review-cleared-state",
    );

    const charGlyph = mobile
      ? (await p.locator(".mobile-q .mobile-glyph").textContent())?.trim()
      : (await p.locator(".stage-card .glyph-stage").textContent())?.trim();
    assert.equal(charGlyph, "揮", name + ": should draw r=1000 missed char 揮");

    const charCaption = mobile
      ? await p.locator(".mobile-q .mobile-caption").first().textContent()
      : await p.locator(".stage-card .stage-meta").first().textContent();
    assert.match(charCaption || "", /複習弱點（全部範圍・剩 1 字）/, name + ": char caption should show full scope");
    assert.match(charCaption || "", /教育部字頻第 1000 字/, name + ": char caption should show rank 1000");

    if (mobile) {
      await p.click(".gear-btn");
      await p.waitForSelector('[data-testid="settings-sheet"]');
      assert.equal(
        await p.locator('[data-testid="review-scope-note"]').count(),
        1,
        name + ": mobile sheet should show review scope note",
      );
      for (const dv of [100, 300, 600, 1000]) {
        assert.equal(
          await p.locator(`[data-testid="char-diff-${dv}"]`).isDisabled(),
          true,
          name + `: mobile char-diff-${dv} must be disabled during review`,
        );
      }
      assert.equal(await p.locator("input").count(), 0, name + ": mobile sheet must stay 0 inputs");
      const swSheet = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(swSheet <= 1, name + ": mobile sheet horizontal overflow: " + swSheet);
      await p.click(".sheet-close");
    } else {
      for (const dv of [100, 300, 600, 1000]) {
        const pill = p.locator(`[data-testid="char-diff-${dv}"]`);
        assert.equal(await pill.isDisabled(), true, name + `: desktop char-diff-${dv} must be disabled during review`);
        assert.match(
          (await pill.getAttribute("title")) || "",
          /複習錯字涵蓋全部 1,000 字/,
          name + `: desktop char-diff-${dv} title should explain review scope`,
        );
      }
      await p.keyboard.press("Alt+KeyT");
      await p.waitForTimeout(40);
      assert.match(
        (await p.locator('[data-testid="char-diff-100"]').getAttribute("class")) || "",
        /\bis-on\b/,
        name + ": Alt+T during review must preserve original diff=100",
      );
    }

    // Answer correctly to graduate 揮 and return to normal mode
    if (mobile) {
      for (const ch of "jnc") await p.click(`.os-key[aria-label="${ch}"]`);
      await p.getByRole("button", { name: "送出", exact: true }).tap();
    } else {
      await p.fill('input[aria-label="嘸蝦米字碼"]', "jnc");
      await p.keyboard.press("Enter");
    }
    await p.waitForSelector('[data-testid="weak-graduated-badge"]');
    if (mobile) {
      await p.getByRole("button", { name: "下一題", exact: true }).tap();
    } else {
      await p.keyboard.press("Enter");
    }
    await p.waitForSelector('[data-testid="review-cleared-state"]');
    await p.click('[data-testid="review-back-normal-btn"]');
    await p.waitForFunction(() => !document.querySelector('[data-testid="review-cleared-state"]'));

    if (mobile) {
      await p.click(".gear-btn");
      await p.waitForSelector('[data-testid="settings-sheet"]');
      assert.equal(await p.locator('[data-testid="review-scope-note"]').count(), 0, name + ": scope note should disappear");
      assert.equal(await p.locator('[data-testid="char-diff-100"]').isDisabled(), false, name + ": char-diff-100 re-enabled");
      assert.match(
        (await p.locator('[data-testid="char-diff-100"]').getAttribute("class")) || "",
        /\bis-on\b/,
        name + ": original diff=100 preserved",
      );
      assert.equal(await p.locator("input").count(), 0, name + ": mobile must stay 0 inputs");
      const swAfter = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(swAfter <= 1, name + ": mobile horizontal overflow after exit: " + swAfter);
      await p.click(".sheet-close");
    } else {
      assert.equal(await p.locator('[data-testid="char-diff-100"]').isDisabled(), false, name + ": char-diff-100 re-enabled");
      assert.match(
        (await p.locator('[data-testid="char-diff-100"]').getAttribute("class")) || "",
        /\bis-on\b/,
        name + ": original diff=100 preserved",
      );
    }

    cspViolations.push(...(await p.evaluate(() => window.__cspViolations || [])));
    await ctx.close();
  }

  // 5) Cross-tier short-code weak review (shortTier=one default + missed 2-key char "飛" r=441)
  {
    const ctx = await browser.newContext({ ...ctxOpts, locale: "zh-TW", colorScheme });
    await addCspListener(ctx);
    await ctx.addInitScript(() => {
      localStorage.setItem(
        "boshiamy-practice-stats-v1",
        JSON.stringify({ ok: 10, tried: 12, streak: 0, missChars: { 飛: 1 }, missRoots: {} }),
      );
      localStorage.setItem("boshiamy-auto-next-v2", "0");
    });
    const p = await ctx.newPage();
    hook(p);
    await gotoClassic(p, mobile);

    if (mobile) {
      await p.click('[data-testid="mobile-mode-chip-short"]');
    } else {
      await p.keyboard.press("Alt+Digit7");
    }
    await p.waitForSelector('[data-testid="short-stage"]');

    if (mobile) {
      await p.click(".gear-btn");
      await p.waitForSelector('[data-testid="settings-sheet"]');
      const revBtn = p.locator('[data-testid="settings-sheet"] button.settings-chip:has-text("複習錯字")');
      assert.equal(await revBtn.isDisabled(), false, name + ": short review button must be enabled for 2-key miss");
      await revBtn.click();
      assert.equal(
        await p.locator('[data-testid="review-scope-note"]').count(),
        1,
        name + ": mobile short sheet should show review scope note",
      );
      for (const tier of ["one", "two100", "two300", "all"]) {
        assert.equal(
          await p.locator(`[data-testid="short-tier-${tier}"]`).isDisabled(),
          true,
          name + `: mobile short-tier-${tier} must be disabled during review`,
        );
      }
      assert.equal(await p.locator("input").count(), 0, name + ": mobile short sheet must have 0 inputs");
      const swShort = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(swShort <= 1, name + ": mobile short sheet horizontal overflow: " + swShort);
      await p.click(".sheet-close");
    } else {
      const revBtn = p.locator('.sub-toolbar button.ui-pill:has-text("複習錯字")');
      assert.equal(await revBtn.isDisabled(), false, name + ": short review pill must be enabled for 2-key miss");
      await revBtn.click();
      for (const tier of ["one", "two100", "two300", "all"]) {
        const pill = p.locator(`[data-testid="short-tier-${tier}"]`);
        assert.equal(await pill.isDisabled(), true, name + `: desktop short-tier-${tier} must be disabled during review`);
        assert.match(
          (await pill.getAttribute("title")) || "",
          /複習錯字涵蓋全部簡碼/,
          name + `: desktop short-tier-${tier} title should explain review scope`,
        );
      }
      await p.keyboard.press("Alt+KeyT");
      await p.waitForTimeout(40);
      assert.match(
        (await p.locator('[data-testid="short-tier-one"]').getAttribute("class")) || "",
        /\bis-on\b/,
        name + ": Alt+T during short review must preserve original shortTier=one",
      );
    }

    assert.equal((await p.locator('[data-testid="short-glyph"]').textContent())?.trim(), "飛", name + ": should draw 飛");
    const shortCaption = mobile
      ? await p.locator(".mobile-q .mobile-caption").first().textContent()
      : await p.locator(".stage-card .stage-meta").first().textContent();
    assert.match(shortCaption || "", /複習弱點（全部簡碼・剩 1 字）/, name + ": short caption should show full short scope");
    assert.match(shortCaption || "", /教育部字頻第 441 字/, name + ": short caption should show rank 441");

    // Answer fj to graduate and return to normal short mode
    if (mobile) {
      for (const ch of "fj") await p.click(`.os-key[aria-label="${ch}"]`);
      await p.getByRole("button", { name: "送出", exact: true }).tap();
    } else {
      await p.fill('input[aria-label="嘸蝦米簡碼"]', "fj");
      await p.keyboard.press("Enter");
    }
    await p.waitForSelector('[data-testid="weak-graduated-badge"]');
    if (mobile) {
      await p.getByRole("button", { name: "下一題", exact: true }).tap();
    } else {
      await p.keyboard.press("Enter");
    }
    await p.waitForSelector('[data-testid="review-cleared-state"]');
    await p.click('[data-testid="review-back-normal-btn"]');
    await p.waitForFunction(() => !document.querySelector('[data-testid="review-cleared-state"]'));

    if (mobile) {
      await p.click(".gear-btn");
      await p.waitForSelector('[data-testid="settings-sheet"]');
      assert.equal(await p.locator('[data-testid="review-scope-note"]').count(), 0, name + ": short scope note cleared");
      assert.equal(await p.locator('[data-testid="short-tier-one"]').isDisabled(), false, name + ": short-tier-one re-enabled");
      assert.match(
        (await p.locator('[data-testid="short-tier-one"]').getAttribute("class")) || "",
        /\bis-on\b/,
        name + ": original shortTier=one preserved",
      );
      assert.equal(await p.locator("input").count(), 0, name + ": mobile must stay 0 inputs");
      await p.click(".sheet-close");
    } else {
      assert.equal(await p.locator('[data-testid="short-tier-one"]').isDisabled(), false, name + ": short-tier-one re-enabled");
      assert.match(
        (await p.locator('[data-testid="short-tier-one"]').getAttribute("class")) || "",
        /\bis-on\b/,
        name + ": original shortTier=one preserved",
      );
    }

    cspViolations.push(...(await p.evaluate(() => window.__cspViolations || [])));
    await ctx.close();
  }

  // 6) Global weak CTA auto-resets empty root sub-category back to "all"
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
    await gotoClassic(p, mobile);

    if (mobile) {
      await p.click(".gear-btn");
      await p.waitForSelector('[data-testid="settings-sheet"]');
      await p.click('[data-testid="root-cat-硬背"]');
      await p.click(".sheet-close");
      await p.click('[data-testid="mobile-weak-cta"]');
    } else {
      await p.click('[data-testid="root-cat-硬背"]');
      await p.click('[data-testid="today-review-cta"]');
    }
    await p.waitForTimeout(80);

    assert.equal(
      await p.locator('[data-testid="root-cat-empty"]').count(),
      0,
      name + ": global weak CTA must reset empty rootCat to all instead of showing root-cat-empty",
    );
    const rootGlyph = mobile
      ? (await p.locator(".mobile-q .mobile-glyph").textContent())?.trim()
      : (await p.locator(".stage-card .glyph-stage").textContent())?.trim();
    assert.equal(rootGlyph, "日", name + ": should draw weak root 日 after resetting rootCat");
    if (mobile) {
      assert.equal(await p.locator("input").count(), 0, name + ": mobile must have 0 inputs");
      const swRoot = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(swRoot <= 1, name + ": mobile horizontal overflow in root review: " + swRoot);
    }

    cspViolations.push(...(await p.evaluate(() => window.__cspViolations || [])));
    await ctx.close();
  }

  // 7) Only non-top-1000 weak chars -> route to 3D arena weak track instead of empty classic pool
  {
    const ctx = await browser.newContext({ ...ctxOpts, locale: "zh-TW", colorScheme });
    await addCspListener(ctx);
    await ctx.addInitScript(() => {
      localStorage.setItem(
        "boshiamy-practice-stats-v1",
        JSON.stringify({ ok: 3, tried: 5, streak: 0, missChars: { 尷: 2 }, missRoots: {} }),
      );
      localStorage.setItem("boshiamy-arena-track-v1", "chars");
    });
    const p = await ctx.newPage();
    hook(p);
    await gotoClassic(p, mobile);
    if (mobile) {
      await p.click('[data-testid="mobile-weak-cta"]');
    } else {
      await p.click('[data-testid="today-review-cta"]');
    }
    await p.waitForSelector('[data-testid="arena3d-root"]', { timeout: 15000 });
    const trackStored = await p.evaluate(() => localStorage.getItem("boshiamy-arena-track-v1"));
    assert.equal(trackStored, "weak", name + ": non-top-1000 weak review must switch arena track to weak");
    cspViolations.push(...(await p.evaluate(() => window.__cspViolations || [])));
    await ctx.close();
  }
}

try {
  await runScenario("desktop-light", { viewport: { width: 1280, height: 900 } }, "light");
  await runScenario("desktop-dark", { viewport: { width: 1280, height: 900 } }, "dark");
  await runScenario(
    "mobile-light",
    { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
    "light",
  );
  await runScenario(
    "mobile-dark",
    { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
    "dark",
  );
} finally {
  await browser.close();
}

assert.equal(errs.length, 0, "Runtime errors:\n" + errs.join("\n"));
assert.equal(cspViolations.length, 0, "CSP violations:\n" + JSON.stringify(cspViolations));
console.log("test-weakness-ui: ALL PASSED (desktop + mobile, light + dark)");
