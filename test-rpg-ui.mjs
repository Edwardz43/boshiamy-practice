// Run against vite preview on http://127.0.0.1:4180/
import { chromium } from "playwright-core";
import fs from "node:fs";
import assert from "node:assert/strict";

const BASE = "http://127.0.0.1:4180/";
const appSrc = fs.readFileSync("src/charData.ts", "utf8");
const charsMatch = appSrc.match(/const CHARS: CharItem\[\] = (\[[^\n]+\]);/);
assert.ok(charsMatch, "Could not locate CHARS in src/charData.ts");
const CHARS = JSON.parse(charsMatch[1]);
const charCodeMap = new Map(CHARS.map((c) => [c.c, c.k[0]]));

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

try {
  // 1) Desktop flow (1280x900 light)
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "zh-TW", colorScheme: "light" });
    await addCspListener(ctx);
    const p = await ctx.newPage();
    hook(p);
    await p.goto(BASE, { waitUntil: "networkidle" });
    await checkNoOverflow(p, "desktop initial");

    // Capsule visible in topbar with Lv.1
    const cap = p.getByTestId("rpg-capsule");
    await cap.waitFor({ state: "visible" });
    assert.match(await cap.innerText(), /Lv\.1/);

    // Switch to 常用字 and answer one char correctly -> RPG hit advances XP/hits without resetting question
    await p.keyboard.press("Alt+Digit2");
    await p.waitForSelector(".glyph-stage");
    const ch = (await p.locator(".glyph-stage").innerText()).trim();
    const code = charCodeMap.get(ch);
    assert.ok(code, `Missing code for char ${ch}`);
    await p.keyboard.type(code);
    await p.keyboard.press("Enter");
    await p.waitForTimeout(150);

    // Zen mode hides capsule (inside topbar)
    await p.keyboard.press("Alt+KeyZ");
    await p.waitForSelector('.app-page[data-zen="true"]');
    assert.equal(await cap.isVisible(), false, "capsule must be hidden in zen mode");
    await p.keyboard.press("Alt+KeyZ");
    await p.waitForFunction(() => !document.querySelector('.app-page[data-zen="true"]'));
    assert.equal(await cap.isVisible(), true);

    // Open modal with Alt+A, verify session report banner, HD-2D diorama & pixelated sprites loaded, keep question intact on close
    await p.keyboard.press("Alt+KeyA");
    await p.waitForSelector('[data-testid="rpg-modal"]');
    await p.waitForSelector('[data-testid="rpg-diorama"]');
    await p.waitForSelector('[data-testid="rpg-session-banner"]');
    assert.match(await p.getByTestId("rpg-session-banner").innerText(), /揮劍 1 次/);
    await p.waitForFunction(() => {
      const bg = document.querySelector(".rpg-diorama-bg");
      if (!bg || !bg.complete || bg.naturalWidth <= 0) return false;
      const imgs = Array.from(document.querySelectorAll(".rpg-px-actor .rpg-sprite-img"));
      return imgs.length >= 2 && imgs.every((img) => {
        const ir = getComputedStyle(img).imageRendering;
        return img.complete && img.naturalWidth > 0 && (ir === "pixelated" || ir === "crisp-edges");
      });
    });
    assert.match(await p.getByTestId("rpg-hero-name").innerText(), /見習冒險者 Lv\.1/);
    const rpgSoundDesk = p.getByTestId("rpg-sound-toggle");
    await rpgSoundDesk.waitFor({ state: "visible" });
    const deskPrev = await rpgSoundDesk.getAttribute("aria-pressed");
    await rpgSoundDesk.click();
    assert.notEqual(await rpgSoundDesk.getAttribute("aria-pressed"), deskPrev, "desktop rpg-sound-toggle must flip aria-pressed");
    await rpgSoundDesk.click();
    assert.equal(await rpgSoundDesk.getAttribute("aria-pressed"), deskPrev, "desktop rpg-sound-toggle must restore aria-pressed");
    await checkNoOverflow(p, "desktop rpg battle");

    // Gear tab: verify HD-2D pixel chest images loaded, open starter wood chest, equip revealed item
    await p.getByTestId("rpg-tab-gear").click();
    await p.waitForSelector('[data-testid="rpg-panel-gear"]');
    await p.waitForFunction(() => {
      const imgs = Array.from(document.querySelectorAll(".rpg-chest-img"));
      return imgs.length === 3 && imgs.every((img) => {
        const ir = getComputedStyle(img).imageRendering;
        return img.complete && img.naturalWidth > 0 && (ir === "pixelated" || ir === "crisp-edges");
      });
    });
    await p.getByTestId("rpg-open-wood").click();
    await p.waitForSelector('[data-testid="rpg-loot-reveal"]');
    const equipBtn = p.getByTestId("rpg-equip-revealed");
    if (await equipBtn.count()) await equipBtn.click();
    await checkNoOverflow(p, "desktop rpg gear");

    // Skills tab visible
    await p.getByTestId("rpg-tab-skills").click();
    await p.waitForSelector('[data-testid="rpg-panel-skills"]');
    await checkNoOverflow(p, "desktop rpg skills");

    // Esc closes modal and keeps behind char unchanged
    await p.keyboard.press("Escape");
    await p.waitForFunction(() => !document.querySelector('[data-testid="rpg-modal"]'));
    assert.equal((await p.locator(".glyph-stage").innerText()).trim(), ch, "question must stay intact after closing RPG modal");

    // Seed boss-ready Lv.10 state and verify hero evolves to tier 3 (聖光勇者 + hero_t3.png), v2 Forge/Reforge/Training & boss battle playback
    await p.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem("boshiamy-rpg-v1"));
      saved.level = 10;
      saved.stage = 5;
      saved.bossReady = true;
      saved.heroHp = 9999;
      saved.gold = 1200;
      saved.dust = 300;
      saved.equipped.weapon = { id: "eq_test_w", slot: "weapon", name: "精鍛長劍", rarity: "rare", level: 10, basePower: 45, enhanceLv: 5, affixes: [{ type: "lifesteal", value: 6 }] };
      saved.equipped.armor = { id: "eq_test_a", slot: "armor", name: "秘銀胸甲", rarity: "rare", level: 10, basePower: 220, enhanceLv: 3, affixes: [] };
      saved.skillLevels.double_strike = 1;
      saved.skillLevels.holy_heal = 1;
      saved.equippedSkills = ["flame_slash", "holy_heal"];
      localStorage.setItem("boshiamy-rpg-v1", JSON.stringify(saved));
    });
    await p.reload({ waitUntil: "networkidle" });
    await p.getByTestId("rpg-capsule-boss").waitFor({ state: "visible" });
    await p.getByTestId("rpg-capsule").click();
    await p.waitForSelector('[data-testid="rpg-boss-btn"]');
    assert.match(await p.getByTestId("rpg-hero-name").innerText(), /聖光勇者 Lv\.10/);
    const heroSrc = await p.locator('.rpg-px-actor.is-hero img.rpg-sprite-img').getAttribute("src");
    assert.ok(heroSrc && heroSrc.includes("hero_t3.png"), `expected Lv.10 hero_t3.png, got ${heroSrc}`);

    // v2 Gear tab: Forge upgrade & Blacksmith Reforge
    await p.getByTestId("rpg-tab-gear").click();
    await p.getByTestId("rpg-forge-card").waitFor({ state: "visible" });
    await p.getByTestId("rpg-forge-up").click();
    assert.match(await p.getByTestId("rpg-forge-card").innerText(), /Lv\.2 \/ 10/);
    const reforgeBtn = p.getByTestId("rpg-reforge-weapon");
    await reforgeBtn.waitFor({ state: "visible" });
    assert.equal(await reforgeBtn.isEnabled(), true, "weapon reforge button should be enabled");
    await reforgeBtn.click();
    assert.match(await p.getByTestId("rpg-toast").innerText(), /重鑄/);
    await checkNoOverflow(p, "desktop rpg v2 gear");

    // v2 Skills & Training tab: Adventurer Training Hall
    await p.getByTestId("rpg-tab-skills").click();
    await p.getByTestId("rpg-training-grid").waitFor({ state: "visible" });
    await p.getByTestId("rpg-train-hp").click();
    const hpTrainCard = p.getByTestId("rpg-train-hp").locator("..");
    assert.match(await hpTrainCard.innerText(), /Lv\.1/);
    await checkNoOverflow(p, "desktop rpg v2 skills");

    // Back to Battle tab and fight Ch.1 Boss
    await p.getByTestId("rpg-tab-battle").click();
    await p.getByTestId("rpg-boss-btn").click();
    const skipBtn = p.locator('button:has-text("略過動畫")');
    if (await skipBtn.isVisible().catch(() => false)) await skipBtn.click();
    await p.waitForSelector('[data-testid="rpg-boss-result"]', { timeout: 5000 });
    assert.match(await p.getByTestId("rpg-boss-result").innerText(), /討伐成功/);

    // Desktop theme popover capsule toggle persists
    await p.getByTestId("rpg-close").click();
    await p.getByTestId("theme-picker-btn").click();
    await p.getByTestId("desktop-rpg-capsule-toggle").click();
    assert.equal(await p.getByTestId("rpg-capsule").count(), 0);
    await p.reload({ waitUntil: "networkidle" });
    assert.equal(await p.getByTestId("rpg-capsule").count(), 0, "capsule hidden state should persist");

    cspViolations.push(...(await p.evaluate(() => window.__cspViolations || [])));
    await ctx.close();
  }

  // 2) Mobile touch flow (390x844 dark) — strict zero <input> & zero horizontal overflow
  {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
      locale: "zh-TW",
      colorScheme: "dark",
    });
    await addCspListener(ctx);
    const p = await ctx.newPage();
    hook(p);
    await p.goto(BASE, { waitUntil: "networkidle" });
    await checkNoOverflow(p, "mobile initial");
    assert.equal(await p.locator("input").count(), 0, "mobile initial zero input");

    // Capsule height <= 36px across modes
    for (const m of ["roots", "chars", "fun", "history", "article"]) {
      if (m !== "roots") await p.getByTestId(`mobile-mode-chip-${m}`).click();
      await p.getByTestId("rpg-capsule").waitFor({ state: "visible" });
      const box = await p.getByTestId("rpg-capsule").boundingBox();
      assert.ok(box && box.height <= 36, `mobile ${m} capsule height too tall: ${box?.height}`);
      await checkNoOverflow(p, `mobile mode ${m}`);
    }

    // 1-tap sound button on mobile header toggles aria-pressed and persists across reload
    const mSoundBtn = p.getByTestId("mobile-header-sound-toggle");
    await mSoundBtn.waitFor({ state: "visible" });
    assert.equal(await mSoundBtn.getAttribute("aria-pressed"), "false", "sound starts off");
    await mSoundBtn.click();
    assert.equal(await mSoundBtn.getAttribute("aria-pressed"), "true", "mobile header sound toggle turns sound on");
    await p.reload({ waitUntil: "networkidle" });
    assert.equal(await p.getByTestId("mobile-header-sound-toggle").getAttribute("aria-pressed"), "true", "mobile sound state persists across reload");

    // Open modal & check all 3 tabs strictly keep 0 <input>
    await p.getByTestId("mobile-mode-chip-roots").click();
    await p.getByTestId("rpg-capsule").click();
    await p.waitForSelector('[data-testid="rpg-modal"]');
    assert.equal(await p.locator("input, textarea").count(), 0, "mobile RPG battle must have 0 inputs");
    const rpgSoundMob = p.getByTestId("rpg-sound-toggle");
    await rpgSoundMob.waitFor({ state: "visible" });
    assert.equal(await rpgSoundMob.getAttribute("aria-pressed"), "true");
    await rpgSoundMob.click();
    assert.equal(await rpgSoundMob.getAttribute("aria-pressed"), "false", "mobile rpg-sound-toggle turns sound off");
    await checkNoOverflow(p, "mobile rpg battle");

    await p.getByTestId("rpg-tab-gear").click();
    await p.waitForSelector('[data-testid="rpg-panel-gear"]');
    assert.equal(await p.locator("input, textarea").count(), 0, "mobile RPG gear must have 0 inputs");
    await checkNoOverflow(p, "mobile rpg gear");

    await p.getByTestId("rpg-tab-skills").click();
    await p.waitForSelector('[data-testid="rpg-panel-skills"]');
    assert.equal(await p.locator("input, textarea").count(), 0, "mobile RPG skills must have 0 inputs");
    await checkNoOverflow(p, "mobile rpg skills");

    await p.getByTestId("rpg-close").click();
    // Toggle capsule off in mobile settings sheet
    await p.click(".gear-btn");
    await p.getByTestId("mobile-rpg-capsule-toggle").click();
    await p.click(".sheet-close");
    assert.equal(await p.getByTestId("rpg-capsule").count(), 0, "mobile capsule hidden after toggle");

    cspViolations.push(...(await p.evaluate(() => window.__cspViolations || [])));
    await ctx.close();
  }

  assert.equal(cspViolations.length, 0, "CSP violations: " + JSON.stringify(cspViolations));
  assert.equal(errs.length, 0, "Runtime errors:\n" + errs.join("\n"));
  console.log("RPG UI TESTS PASSED");
} finally {
  await browser.close();
}
