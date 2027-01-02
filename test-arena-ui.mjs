// Run against vite preview on http://127.0.0.1:4180/
// Verifies Fantasy-First 3D Battle Arena (4 sculpted hero classes, varied skeleton horde,
// armed Skeleton Warlord boss, torchlit dungeon courtyard, RPG grimoire UI, mobile zero-<input>),
// Mecha skin toggle, classic round-trip disposal, and captures 8 QA screenshots.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const BASE = "http://127.0.0.1:4180/";
const SHOT_DIR = "/tmp/arena-shots";
fs.mkdirSync(SHOT_DIR, { recursive: true });
for (const f of fs.readdirSync(SHOT_DIR)) {
  if (f.endsWith(".png")) fs.rmSync(path.join(SHOT_DIR, f));
}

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

async function waitForModels(page, expectedSkin, label, expectedHeroClass) {
  await page.waitForFunction(
    ({ skin, heroClass }) => {
      const d = window.__ARENA3D_DEBUG__?.getDiagnostics();
      if (!d || d.modelsLoaded !== true || d.skin !== skin) return false;
      if (heroClass && d.heroClass !== heroClass) return false;
      return d.backend === "canvas2d" || d.triangles > 5000;
    },
    { skin: expectedSkin, heroClass: expectedHeroClass ?? null },
    { timeout: 30000 },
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
await waitForModels(p, "fantasy", "desktop-fantasy-knight", "knight");
await p.waitForTimeout(1000);
const diagKnight = await p.evaluate(() => window.__ARENA3D_DEBUG__.getDiagnostics());
console.log("desktop fantasy knight diagnostics:", JSON.stringify(diagKnight));
assert.equal(diagKnight.skin, "fantasy");
assert.equal(diagKnight.heroClass, "knight");
if (diagKnight.backend === "webgl2") {
  assert.ok(diagKnight.calls > 0 && diagKnight.calls < 200, "desktop knight draw calls out of budget: " + diagKnight.calls);
  assert.ok(diagKnight.triangles > 5000, "expected sculpted triangles > 5000, got: " + diagKnight.triangles);
}

// 0. Default Desktop Ready / Standby screen (must NOT auto-start or spoil question)
const readyDesktop = await p.evaluate(() => ({
  phase: window.__ARENA3D_DEBUG__.getState().phase,
  hearts: window.__ARENA3D_DEBUG__.getState().hearts,
  hasDock: Boolean(document.querySelector('[data-testid="arena3d-ready-dock"]')),
  hasStartBtn: Boolean(document.querySelector('[data-testid="arena3d-start-btn"]')),
  hasPrompt: Boolean(document.querySelector('[data-testid="arena3d-prompt"]')),
}));
console.log("desktop ready check:", JSON.stringify(readyDesktop));
assert.equal(readyDesktop.phase, "ready", "expected initial phase to be ready");
assert.equal(readyDesktop.hasDock, true, "expected ready dock visible");
assert.equal(readyDesktop.hasStartBtn, true, "expected start button visible");
assert.equal(readyDesktop.hasPrompt, false, "question prompt must NOT show before starting");
await p.waitForTimeout(900);
const readyAfterWait = await p.evaluate(() => ({
  phase: window.__ARENA3D_DEBUG__.getState().phase,
  hearts: window.__ARENA3D_DEBUG__.getState().hearts,
}));
assert.equal(readyAfterWait.phase, "ready", "arena must stay in ready phase without auto-starting");
assert.equal(readyAfterWait.hearts, 3, "hearts must stay full while waiting in ready phase");
// Verify class passive displayed and updates when switching classes in ready screen
const passiveKnight = await p.locator('[data-testid="arena3d-class-passive"]').textContent();
assert.match(passiveKnight ?? "", /聖光護盾/, "expected knight passive on ready card");
await p.click('[data-testid="arena3d-hero-mage"]');
await waitForModels(p, "fantasy", "desktop-ready-mage", "mage");
const passiveMage = await p.locator('[data-testid="arena3d-class-passive"]').textContent();
assert.match(passiveMage ?? "", /奧術迴響/, "expected mage passive on ready card");
await p.click('[data-testid="arena3d-hero-knight"]');
await waitForModels(p, "fantasy", "desktop-ready-knight-back", "knight");
await p.screenshot({ path: path.join(SHOT_DIR, "00-fantasy-ready.png") });

// Click Start button to begin battle
await p.click('[data-testid="arena3d-start-btn"]');
await p.waitForSelector('[data-testid="arena3d-prompt"]', { timeout: 10000 });
await p.waitForTimeout(220);
assert.equal(await p.evaluate(() => window.__ARENA3D_DEBUG__.getState().phase), "playing");

// HUD de-lag & GPU timer bar verification
const hudPerfMetrics = await p.evaluate(() => {
  const selectors = [
    ".arena3d-hud-card",
    ".arena3d-ult-card",
    ".arena3d-chip-btn",
    ".arena3d-class-pill",
    ".arena3d-mistake-pill",
    ".arena3d-history-pill",
  ];
  const blurs = {};
  for (const sel of selectors) {
    const els = [...document.querySelectorAll(sel)];
    blurs[sel] = els.map((el) => {
      const cs = getComputedStyle(el);
      return cs.backdropFilter || cs.webkitBackdropFilter || "none";
    });
  }
  const timerEl = document.querySelector(".arena3d-timer-fill");
  return {
    blurs,
    timerTransform: timerEl ? timerEl.style.transform : "",
    timerInlineWidth: timerEl ? timerEl.style.width : "",
  };
});
console.log("desktop HUD perf metrics:", JSON.stringify(hudPerfMetrics));
for (const [sel, vals] of Object.entries(hudPerfMetrics.blurs)) {
  assert.ok(vals.length > 0, `expected at least one ${sel}`);
  for (const v of vals) {
    assert.equal(v, "none", `${sel} must not use backdrop-filter over 60fps WebGL canvas, got: ${v}`);
  }
}
assert.match(hudPerfMetrics.timerTransform, /^scaleX\(/, "timer bar must animate via scaleX: " + hudPerfMetrics.timerTransform);
assert.equal(hudPerfMetrics.timerInlineWidth, "", "timer bar must not mutate inline width");

// 1. Default Desktop Fantasy Knight + varied Skeleton horde + medieval courtyard
await p.screenshot({ path: path.join(SHOT_DIR, "01-fantasy-knight.png") });
const shot1Buf = await p.locator('[data-testid="arena3d-canvas"]').screenshot();
assert.ok(shot1Buf.length > 8000, "canvas PNG unexpectedly tiny: " + shot1Buf.length);

// Answer real question via keyboard & verify kills increase
// (read question immediately before typing so screenshot capture time doesn't expire it)
await p.evaluate(() => {
  if (document.activeElement && typeof document.activeElement.blur === "function") {
    document.activeElement.blur();
  }
});
const q1 = await p.evaluate(() => window.__ARENA3D_DEBUG__.getQuestion());
assert.ok(q1 && q1.codes?.length > 0, "missing initial question");
for (const ch of q1.codes[0]) await p.keyboard.press(ch);
await p.keyboard.press("Space");
await p.waitForTimeout(220);
const stateAfter = await p.evaluate(() => window.__ARENA3D_DEBUG__.getState());
assert.ok(stateAfter.totalKills > 0, "expected kills > 0 after answering " + JSON.stringify({ prompt: q1.prompt, code: q1.codes[0], phase: stateAfter.phase, lastFeedback: stateAfter.lastFeedback }));
console.log("answered real question:", q1.prompt, q1.codes[0], "kills:", stateAfter.totalKills);

// Switch to Zen mode (護心不扣血) after real Arcade answer so SwiftShader capture latency doesn't trigger Game Over
await p.click('[data-testid="arena3d-rule-toggle"]');
await p.waitForTimeout(150);

// 21. Desktop War Record Scroll mid-battle (pauses engine/timer, 3D preserved, 3 tabs, arena filter)
const killsBeforeScroll = await p.evaluate(() => window.__ARENA3D_DEBUG__.getState().totalKills);
await p.click('[data-testid="arena3d-history-btn"]');
await p.waitForFunction(() => Boolean(document.querySelector('[data-testid="arena3d-history-dialog"]')?.open), { timeout: 5000 });
await p.waitForTimeout(150);
const timerT0 = await p.evaluate(() => document.querySelector(".arena3d-timer-fill")?.style.transform ?? "");
await p.waitForTimeout(300);
const timerT1 = await p.evaluate(() => document.querySelector(".arena3d-timer-fill")?.style.transform ?? "");
assert.equal(timerT1, timerT0, "countdown timer must freeze while War Record Scroll is open");
assert.equal(await p.evaluate(() => window.__ARENA3D_DEBUG__.getState().phase), "playing", "state.phase should stay preserved while dialog overlays");
assert.ok(await p.locator('[data-testid="arena3d-canvas"]').isVisible(), "3D canvas must stay mounted behind dialog");
assert.ok(await p.locator('[data-testid="arena3d-war-record"]').isVisible(), "war record card must be visible");
await p.click('[data-testid="arena-h-filter-arena"]');
await p.waitForTimeout(120);
await p.screenshot({ path: path.join(SHOT_DIR, "21-desktop-history-scroll.png") });
await p.click('[data-testid="arena3d-history-tab-weakness"]');
await p.waitForTimeout(100);
await p.click('[data-testid="arena3d-history-tab-sync"]');
await p.waitForTimeout(100);
await p.click('[data-testid="arena3d-history-close-btn"]');
await p.waitForFunction(() => !document.querySelector('[data-testid="arena3d-history-dialog"]')?.open, { timeout: 5000 });
await p.waitForTimeout(120);
assert.equal(await p.evaluate(() => window.__ARENA3D_DEBUG__.getState().phase), "playing", "closing War Record Scroll must resume battle");
assert.equal(await p.evaluate(() => window.__ARENA3D_DEBUG__.getState().totalKills), killsBeforeScroll, "kills must stay preserved after War Record Scroll");
// Sub-filter row visibility (roots & short only)
assert.equal(await p.locator('[data-testid="arena3d-subfilter-row"]').count(), 0, "sub-filter row must be hidden on chars track");
await p.click('[data-testid="arena3d-track-roots"]');
await p.waitForSelector('[data-testid="arena3d-root-focus-簡速"]', { timeout: 5000 });
await p.click('[data-testid="arena3d-root-focus-簡速"]');
await p.waitForTimeout(100);
await p.click('[data-testid="arena3d-root-focus-易混"]');
await p.waitForTimeout(100);
await p.click('[data-testid="arena3d-track-short"]');
await p.waitForSelector('[data-testid="arena3d-short-focus-firstLast"]', { timeout: 5000 });
await p.click('[data-testid="arena3d-short-focus-rootKnown"]');
await p.waitForTimeout(100);
await p.click('[data-testid="arena3d-short-focus-all"]');
await p.click('[data-testid="arena3d-track-chars"]');
assert.equal(await p.locator('[data-testid="arena3d-subfilter-row"]').count(), 0, "sub-filter row must hide back on chars track");
console.log("desktop War Record Scroll & sub-filters ok");

// 22. Gameplay deepening UI: 6th track Raid, 3-HP Boss Bar, Zone 1/2 ambience, Fever aura, Relic Draft key-1 claim
await p.click('[data-testid="arena3d-track-raid"]');
await p.waitForTimeout(260);
const raidQ = await p.evaluate(() => window.__ARENA3D_DEBUG__.getQuestion());
assert.equal(raidQ.track, "raid", "expected raid track question");
await p.screenshot({ path: path.join(SHOT_DIR, "22-desktop-raid.png") });

// Boss 3-HP bar & break demo (3 -> 2 -> 1)
await p.evaluate(() => {
  window.__ARENA3D_DEBUG__.forceBossUltDemo();
});
await p.waitForSelector('[data-testid="arena3d-boss-hp"]', { timeout: 5000 });
await p.waitForTimeout(380);
assert.equal(await p.locator('[data-testid="arena3d-boss-hp"]').getAttribute("aria-valuenow"), "3");
await p.evaluate(() => {
  window.__ARENA3D_DEBUG__.triggerBossHitDemo(2);
});
await p.waitForTimeout(160);
assert.equal(await p.locator('[data-testid="arena3d-boss-hp"]').getAttribute("aria-valuenow"), "2");
await p.screenshot({ path: path.join(SHOT_DIR, "23-desktop-boss-3hp.png") });

// Zone 1 (秘法星殿) + Fever Awakening + Floating Relic Draft (keyboard 1 claim)
await p.evaluate(() => {
  window.__ARENA3D_DEBUG__.setBossActive(false);
  window.__ARENA3D_DEBUG__.setZoneIndex(1);
  window.__ARENA3D_DEBUG__.setFeverActive(true);
  window.__ARENA3D_DEBUG__.triggerRelicDraftDemo();
});
await p.waitForSelector('[data-testid="arena3d-relic-draft"]', { timeout: 5000 });
await p.waitForSelector('[data-testid="arena3d-fever-pill"]', { timeout: 5000 });
await p.waitForTimeout(350);
const zone1Text = await p.locator('[data-testid="arena3d-zone-pill"]').textContent();
assert.match(zone1Text ?? "", /秘法星殿/, "expected zone 1 label 秘法星殿");
const draftBlur = await p.evaluate(() => {
  const el = document.querySelector(".arena3d-relic-draft");
  if (!el) return "missing";
  const cs = getComputedStyle(el);
  return cs.backdropFilter || cs.webkitBackdropFilter || "none";
});
assert.equal(draftBlur, "none", "relic draft bar must not use backdrop-filter over 60fps WebGL canvas");
const draftText = await p.locator('[data-testid="arena3d-relic-draft"]').textContent();
assert.match(draftText ?? "", /計時已暫停/, "relic draft should clearly indicate timer is paused");
await p.screenshot({ path: path.join(SHOT_DIR, "24-desktop-zone1-fever-relic.png") });

await p.keyboard.press("1");
await p.waitForTimeout(180);
assert.equal(await p.locator('[data-testid="arena3d-relic-draft"]').count(), 0, "pressing 1 should claim relic and dismiss draft bar");
assert.ok(await p.locator('[data-testid="arena3d-relic-belt"]').isVisible(), "claimed relic should appear in relic belt");

// Zone 2 (霜盾玄廊) ambience check & draw call budget
await p.evaluate(() => {
  window.__ARENA3D_DEBUG__.setZoneIndex(2);
});
await p.waitForTimeout(300);
const zone2Text = await p.locator('[data-testid="arena3d-zone-pill"]').textContent();
assert.match(zone2Text ?? "", /霜盾玄廊/, "expected zone 2 label 霜盾玄廊");
const zone2Diag = await p.evaluate(() => window.__ARENA3D_DEBUG__.getDiagnostics());
if (zone2Diag.backend === "webgl2") {
  assert.ok(zone2Diag.calls < 200, "desktop deepened draw calls out of budget: " + zone2Diag.calls);
}
await p.screenshot({ path: path.join(SHOT_DIR, "25-desktop-zone2-frost.png") });
await p.evaluate(() => {
  window.__ARENA3D_DEBUG__.setZoneIndex(0);
  window.__ARENA3D_DEBUG__.setFeverActive(false);
});
await p.click('[data-testid="arena3d-track-chars"]');
await p.waitForTimeout(180);
console.log("desktop deepening (raid, 3-HP boss, zones, fever, relic draft) ok, calls:", zone2Diag.calls);

// 2. Desktop Knight 2s Crit golden crescent slash + floating impact callout
await p.evaluate(() => window.__ARENA3D_DEBUG__.forceCritDemo());
await p.waitForTimeout(160);
await p.screenshot({ path: path.join(SHOT_DIR, "02-fantasy-knight-crit.png") });

// 3. Desktop Armed Skeleton Warlord Boss + Sky Holy Pillar Ultimate
await p.evaluate(() => window.__ARENA3D_DEBUG__.forceBossUltDemo());
await p.waitForTimeout(900);
await p.evaluate(() => window.__ARENA3D_DEBUG__.triggerUltimateDemo());
await p.waitForTimeout(200);
await p.screenshot({ path: path.join(SHOT_DIR, "03-fantasy-boss-ult.png") });
// Claim relic spawned by triggerUltimateDemo so combat resumes for typing tests
await p.keyboard.press("1");
await p.waitForTimeout(150);

// Clear boss before class showcase shots
await p.evaluate(() => window.__ARENA3D_DEBUG__.setBossActive(false));
await p.waitForTimeout(550);

// 4. Desktop Mage casting arcane beam + star missiles
await p.click('[data-testid="arena3d-hero-mage"]');
await waitForModels(p, "fantasy", "desktop-mage", "mage");
await p.waitForTimeout(1050);
await p.evaluate(() => window.__ARENA3D_DEBUG__.forceCritDemo());
await p.waitForTimeout(150);
await p.screenshot({ path: path.join(SHOT_DIR, "04-fantasy-mage.png") });

// 5. Desktop Barbarian mid-whirlwind 2H axe flame slash
await p.click('[data-testid="arena3d-hero-barbarian"]');
await waitForModels(p, "fantasy", "desktop-barbarian", "barbarian");
await p.waitForTimeout(1050);
await p.evaluate(() => window.__ARENA3D_DEBUG__.forceCritDemo());
await p.waitForTimeout(140);
await p.screenshot({ path: path.join(SHOT_DIR, "05-fantasy-barbarian.png") });

// 6. Desktop Hooded Rogue dual-dagger emerald slash
await p.click('[data-testid="arena3d-hero-rogue"]');
await waitForModels(p, "fantasy", "desktop-rogue", "rogue");
await p.waitForTimeout(1050);
await p.evaluate(() => window.__ARENA3D_DEBUG__.forceCritDemo());
await p.waitForTimeout(140);
await p.screenshot({ path: path.join(SHOT_DIR, "06-fantasy-rogue.png") });

// 9. Desktop Short-code track (Iaido瞬斬) real answer + VFX screenshot
await p.click('[data-testid="arena3d-hero-knight"]');
await waitForModels(p, "fantasy", "desktop-knight-iaido", "knight");
await p.click('[data-testid="arena3d-track-short"]');
await p.waitForTimeout(200);
const sq = await p.evaluate(() => window.__ARENA3D_DEBUG__.getQuestion());
assert.equal(sq.track, "short");
assert.ok(sq.shortCodes?.length > 0, "expected shortCodes on short track");
const killsBeforeShort = (await p.evaluate(() => window.__ARENA3D_DEBUG__.getState())).totalKills;
for (const ch of sq.shortCodes[0]) await p.keyboard.press(ch);
await p.keyboard.press("Space");
await p.waitForTimeout(180);
const afterShortState = await p.evaluate(() => window.__ARENA3D_DEBUG__.getState());
assert.ok(afterShortState.totalKills > killsBeforeShort, "short answer did not score kills");
assert.match(afterShortState.lastFeedback, /居合瞬斬/, "expected 居合瞬斬 feedback: " + afterShortState.lastFeedback);
console.log("short iaido answered:", sq.prompt, sq.shortCodes[0], "feedback:", afterShortState.lastFeedback);
await p.evaluate(() => window.__ARENA3D_DEBUG__.triggerSkillDemo("iaido"));
await p.waitForTimeout(140);
await p.screenshot({ path: path.join(SHOT_DIR, "09-iaido-short.png") });

// 10. Desktop Phrases track (奧義連攜) full multi-char chain + arcane finisher screenshot
await p.click('[data-testid="arena3d-track-phrases"]');
await p.waitForSelector('[data-testid="arena3d-phrase-strip"]', { timeout: 10000 });
await p.waitForTimeout(350);
const pq0 = await p.evaluate(() => window.__ARENA3D_DEBUG__.getQuestion());
assert.equal(pq0.track, "phrases");
assert.ok(pq0.phraseChars?.length >= 2, "expected multi-char phrase");
const killsBeforePhrase = (await p.evaluate(() => window.__ARENA3D_DEBUG__.getState())).totalKills;
for (let i = 0; i < pq0.phraseChars.length; i++) {
  const curQ = await p.evaluate(() => window.__ARENA3D_DEBUG__.getQuestion());
  const code = curQ.codes[0];
  for (const ch of code) await p.keyboard.press(ch);
  await p.keyboard.press("Space");
  await p.waitForTimeout(120);
}
const afterPhraseState = await p.evaluate(() => window.__ARENA3D_DEBUG__.getState());
assert.ok(afterPhraseState.totalKills >= killsBeforePhrase + 30, "phrase chain should deal large finisher kills");
assert.match(afterPhraseState.lastFeedback, /奧義/, "expected 奧義 feedback: " + afterPhraseState.lastFeedback);
console.log("phrase arcane completed:", pq0.phraseText, "feedback:", afterPhraseState.lastFeedback);
await p.evaluate(() => window.__ARENA3D_DEBUG__.triggerSkillDemo("arcane"));
await p.waitForTimeout(160);
await p.screenshot({ path: path.join(SHOT_DIR, "10-phrase-arcane.png") });

// Clear any boss spawned by short/phrase charge before measuring baseline draw calls
await p.evaluate(() => window.__ARENA3D_DEBUG__.setBossActive(false));
await p.waitForTimeout(250);

// Verify mecha skin toggle is removed and procedural BGM toggle works & persists
assert.equal(await p.locator('[data-testid="arena3d-skin-toggle"]').count(), 0, "mecha skin toggle must be removed");
const bgmBtn = p.locator('[data-testid="arena3d-bgm-toggle"]');
assert.equal(await bgmBtn.getAttribute("aria-pressed"), "false", "BGM should default to off");
await bgmBtn.click();
await p.waitForTimeout(100);
assert.equal(await bgmBtn.getAttribute("aria-pressed"), "true", "BGM should toggle on");
assert.equal(await p.evaluate(() => window.__ARENA3D_DEBUG__.getAudioState().bgmOn), true);
assert.equal(await p.evaluate(() => localStorage.getItem("boshiamy-arena-bgm-v1")), "1");
await bgmBtn.click();
await p.waitForTimeout(100);
assert.equal(await bgmBtn.getAttribute("aria-pressed"), "false", "BGM should toggle back off");
assert.equal(await p.evaluate(() => window.__ARENA3D_DEBUG__.getAudioState().bgmOn), false);
assert.equal(await p.evaluate(() => localStorage.getItem("boshiamy-arena-bgm-v1")), "0");

// Verify classic mode switch & remount disposal (pure fantasy)
await p.keyboard.press("Alt+Digit1");
await p.waitForSelector('[role=tab][aria-selected="true"]:has-text("字根")', { timeout: 10000 });
await p.waitForTimeout(250);
await p.keyboard.press("Alt+Digit0");
await p.waitForSelector('[data-testid="arena3d-canvas"]', { timeout: 15000 });
const diagRemount = await waitForModels(p, "fantasy", "desktop-remount");
console.log("after remount diagnostics:", JSON.stringify(diagRemount));
assert.ok(diagRemount.calls < 200, "remount draw calls out of budget: " + diagRemount.calls);
assert.equal(await p.evaluate(() => window.__ARENA3D_DEBUG__.getState().phase), "ready", "remount should re-enter ready standby");
await p.click('[data-testid="arena3d-start-btn"]');
await p.waitForSelector('[data-testid="arena3d-prompt"]', { timeout: 10000 });

// Verify floating impact callout renders label + value cleanly
await p.evaluate(() => window.__ARENA3D_DEBUG__.forceCritDemo());
await p.waitForSelector('[data-testid="arena3d-impact-pop"]', { timeout: 5000 });
const calloutCheck = await p.evaluate(() => ({
  label: document.querySelector('[data-testid="arena3d-impact-pop"] .arena3d-impact-label')?.textContent ?? "",
  val: document.querySelector('[data-testid="arena3d-impact-pop"] .arena3d-impact-val')?.textContent ?? "",
}));
console.log("impact callout check:", JSON.stringify(calloutCheck));
assert.ok(calloutCheck.label.length > 0 && calloutCheck.val.length > 0, "expected impact callout label + value");
await p.evaluate(() => window.__ARENA3D_DEBUG__.forceCritDemo());
await p.screenshot({ path: path.join(SHOT_DIR, "10b-impact-callout.png") });

// Verify stale mecha localStorage safely migrates to fantasy across reload
await p.evaluate(() => localStorage.setItem("boshiamy-arena-skin-v1", "mecha"));
await p.reload({ waitUntil: "networkidle" });
await p.waitForSelector('[data-testid="arena3d-canvas"]', { timeout: 25000 });
await waitForModels(p, "fantasy", "desktop-stale-skin-reload", "knight");
assert.equal(await p.locator('[data-testid="arena3d-root"]').getAttribute("data-skin"), "fantasy");
await p.click('[data-testid="arena3d-start-btn"]');
await p.waitForSelector('[data-testid="arena3d-prompt"]', { timeout: 10000 });

// 12. Desktop DDA toggle cycle (auto -> t1 -> t3 -> t5 修羅) + persistence across reload
await p.waitForSelector('[data-testid="arena3d-diff-toggle"]', { timeout: 10000 });
await p.waitForSelector('[data-testid="arena3d-dda-badge"]', { timeout: 10000 });
for (let i = 0; i < 6; i++) {
  const modeNow = await p.evaluate(() => window.__ARENA3D_DEBUG__.getState().dda.mode);
  if (modeNow === "t5") break;
  await p.click('[data-testid="arena3d-diff-toggle"]');
  await p.waitForTimeout(80);
}
await p.waitForTimeout(220);
await p.click('[data-testid="arena3d-track-chars"]');
await p.waitForTimeout(250);
const shuraCheck = await p.evaluate(() => ({
  mode: window.__ARENA3D_DEBUG__.getState().dda.mode,
  tier: window.__ARENA3D_DEBUG__.getState().dda.tier,
  timeLimitMs: window.__ARENA3D_DEBUG__.getQuestion().timeLimitMs,
  badge: document.querySelector('[data-testid="arena3d-dda-badge"]')?.textContent ?? "",
  toggle: document.querySelector('[data-testid="arena3d-diff-toggle"]')?.textContent ?? "",
  stored: localStorage.getItem("boshiamy-arena-dda-v1"),
}));
console.log("desktop shura check:", JSON.stringify(shuraCheck));
assert.equal(shuraCheck.mode, "t5", "expected locked t5 mode");
assert.equal(shuraCheck.tier, 5, "expected tier 5");
assert.equal(shuraCheck.timeLimitMs, 2800, "expected shura desktop time limit 2800ms");
assert.match(shuraCheck.badge, /修羅/);
assert.match(shuraCheck.badge, /1\.6×/);
assert.match(shuraCheck.toggle, /鎖·修羅/);
assert.ok(shuraCheck.stored && shuraCheck.stored.includes('"t5"'), "expected DDA t5 persisted in localStorage");
await p.screenshot({ path: path.join(SHOT_DIR, "12-shura-dda.png") });

// Reload page & verify localStorage persistence restores Shura t5 in ready standby phase
await p.reload({ waitUntil: "networkidle" });
await p.waitForSelector('[data-testid="arena3d-canvas"]', { timeout: 20000 });
await waitForModels(p, "fantasy", "desktop-dda-reload", "knight");
const reloadedReady = await p.evaluate(() => ({
  mode: window.__ARENA3D_DEBUG__.getState().dda.mode,
  tier: window.__ARENA3D_DEBUG__.getState().dda.tier,
  phase: window.__ARENA3D_DEBUG__.getState().phase,
}));
assert.equal(reloadedReady.mode, "t5", "expected t5 persisted after reload");
assert.equal(reloadedReady.tier, 5, "expected tier 5 persisted after reload");
assert.equal(reloadedReady.phase, "ready", "expected reload to enter ready standby phase");
await p.click('[data-testid="arena3d-start-btn"]');
await p.waitForSelector('[data-testid="arena3d-prompt"]', { timeout: 10000 });
const reloadedDda = await p.evaluate(() => ({
  mode: window.__ARENA3D_DEBUG__.getState().dda.mode,
  tier: window.__ARENA3D_DEBUG__.getState().dda.tier,
  phase: window.__ARENA3D_DEBUG__.getState().phase,
  timeLimitMs: window.__ARENA3D_DEBUG__.getQuestion().timeLimitMs,
}));
assert.equal(reloadedDda.phase, "playing");
assert.equal(reloadedDda.timeLimitMs, 2800, "expected 2800ms after reload & start");
console.log("dda persistence reload ok:", JSON.stringify(reloadedDda));
// Cycle once more back to auto
await p.click('[data-testid="arena3d-diff-toggle"]');
await p.waitForTimeout(100);
assert.equal(await p.evaluate(() => window.__ARENA3D_DEBUG__.getState().dda.mode), "auto");

// 14. Desktop Mistake Scroll (silent record on wrong & skip, native <dialog>, KeycapBreakdown, wordbook toggle)
await p.evaluate(() => localStorage.removeItem("boshiamy-arena-mistakes-v1"));
await p.click('[data-testid="arena3d-track-chars"]');
await p.waitForTimeout(150);
// Ensure zen so slow screenshot captures never trigger unexpected gameover
if ((await p.evaluate(() => window.__ARENA3D_DEBUG__.getState().ruleMode)) !== "zen") {
  await p.click('[data-testid="arena3d-rule-toggle"]');
  await p.waitForTimeout(100);
}
const wrongQ = await p.evaluate(() => {
  if (document.activeElement && typeof document.activeElement.blur === "function") {
    document.activeElement.blur();
  }
  return window.__ARENA3D_DEBUG__.getQuestion();
});
const badCode = wrongQ.codes[0] === "zz" ? "qq" : "zz";
for (const ch of badCode) {
  await p.keyboard.press(`Key${ch.toUpperCase()}`);
}
await p.keyboard.press("Space");
await p.waitForTimeout(180);
// Skip a second question (switch back to chars first or press Esc)
await p.click('[data-testid="arena3d-track-short"]');
await p.waitForTimeout(150);
await p.evaluate(() => {
  if (document.activeElement && typeof document.activeElement.blur === "function") {
    document.activeElement.blur();
  }
});
await p.keyboard.press("Escape");
await p.waitForTimeout(200);
const mistakeState = await p.evaluate(() => ({
  pillText: document.querySelector('[data-testid="arena3d-mistakes-btn"]')?.textContent ?? "",
  mistakes: window.__ARENA3D_DEBUG__.getMistakes(),
}));
console.log("desktop mistakes captured:", JSON.stringify({
  pillText: mistakeState.pillText,
  sessionLen: mistakeState.mistakes.session.length,
  recentLen: mistakeState.mistakes.recent.length,
}));
assert.ok(mistakeState.mistakes.session.length >= 2, "expected at least 2 session mistakes (wrong + skip)");
assert.match(mistakeState.pillText, /錯題\s*2/);
assert.equal(
  await p.evaluate(() => Boolean(document.querySelector('[data-testid="arena3d-mistake-dialog"]')?.open)),
  false,
  "mistake dialog must NOT interrupt battle automatically",
);

await p.click('[data-testid="arena3d-mistakes-btn"]');
await p.waitForFunction(() => Boolean(document.querySelector('[data-testid="arena3d-mistake-dialog"]')?.open), { timeout: 5000 });
await p.waitForTimeout(250);
const scrollCheck = await p.evaluate(() => {
  const dlg = document.querySelector('[data-testid="arena3d-mistake-dialog"]');
  return {
    tag: dlg?.tagName,
    open: dlg?.open,
    items: document.querySelectorAll('[data-testid="arena3d-mistake-item"]').length,
    hasKeycap: Boolean(dlg?.querySelector('[data-testid="keycap-breakdown"]')),
    hasTypedRow: Boolean(dlg?.querySelector('[data-testid="keycap-typed-row"]')),
  };
});
console.log("desktop mistake scroll check:", JSON.stringify(scrollCheck));
assert.equal(scrollCheck.tag, "DIALOG", "mistake scroll should be native <dialog>");
assert.equal(scrollCheck.open, true);
assert.ok(scrollCheck.items >= 2);
assert.equal(scrollCheck.hasKeycap, true);
assert.equal(scrollCheck.hasTypedRow, true, "wrong answer should show 你打的 vs 正解 comparison row");

// Toggle wordbook star inside scroll
const wbBtn = p.locator('[data-testid="arena3d-mistake-wb-btn"]').first();
const wbBefore = await wbBtn.getAttribute("aria-pressed");
await wbBtn.click();
await p.waitForTimeout(80);
assert.notEqual(await wbBtn.getAttribute("aria-pressed"), wbBefore, "wordbook toggle should flip aria-pressed");
await p.screenshot({ path: path.join(SHOT_DIR, "14-desktop-mistake-scroll.png") });

// 15. Desktop Revenge Drill (zero heart loss, queue rotate on miss, purify all)
await p.click('[data-testid="arena3d-revenge-start-btn"]');
await p.waitForSelector('[data-testid="arena3d-revenge-banner"]', { timeout: 5000 });
await p.waitForSelector('[data-testid="arena3d-revenge-strip"]', { timeout: 5000 });
const revStart = await p.evaluate(() => ({
  revenge: window.__ARENA3D_DEBUG__.getRevenge(),
  hearts: window.__ARENA3D_DEBUG__.getState().hearts,
  q: window.__ARENA3D_DEBUG__.getQuestion(),
}));
assert.ok(revStart.revenge && revStart.revenge.total >= 2);
// Miss once in revenge -> zero heart loss & queue rotates
const revBad = revStart.q.codes[0] === "xx" ? "vv" : "xx";
for (const ch of revBad) await p.keyboard.press(`Key${ch.toUpperCase()}`);
await p.keyboard.press("Space");
await p.waitForTimeout(180);
const revAfterMiss = await p.evaluate(() => ({
  hearts: window.__ARENA3D_DEBUG__.getState().hearts,
  revenge: window.__ARENA3D_DEBUG__.getRevenge(),
}));
assert.equal(revAfterMiss.hearts, revStart.hearts, "revenge miss must not deduct hearts");
assert.equal(revAfterMiss.revenge.cleared, 0);
await p.screenshot({ path: path.join(SHOT_DIR, "15-desktop-revenge-drill.png") });

// Clear all revenge items
for (let step = 0; step < 6; step++) {
  const curRev = await p.evaluate(() => window.__ARENA3D_DEBUG__.getRevenge());
  if (!curRev) break;
  const rq = await p.evaluate(() => window.__ARENA3D_DEBUG__.getQuestion());
  for (const ch of rq.codes[0]) await p.keyboard.press(`Key${ch.toUpperCase()}`);
  await p.keyboard.press("Space");
  await p.waitForTimeout(180);
}
assert.equal(await p.evaluate(() => window.__ARENA3D_DEBUG__.getRevenge()), null, "revenge session should finish after clearing all");
await p.click('[data-testid="arena3d-mistakes-btn"]');
await p.waitForFunction(() => Boolean(document.querySelector('[data-testid="arena3d-mistake-dialog"]')?.open), { timeout: 5000 });
const allResolved = await p.evaluate(() =>
  [...document.querySelectorAll('[data-testid="arena3d-mistake-item"]')].every(
    (el) => el.getAttribute("data-resolved") === "true",
  ),
);
assert.equal(allResolved, true, "all session mistakes should be marked resolved after revenge clear");
await p.click('[data-testid="arena3d-mistake-close-btn"]');
await p.waitForTimeout(120);

// 16. Game Over mistake preview + reload persistence in ready phase
if ((await p.evaluate(() => window.__ARENA3D_DEBUG__.getState().ruleMode)) !== "arcade") {
  await p.click('[data-testid="arena3d-rule-toggle"]');
  await p.waitForTimeout(100);
}
await p.click('[data-testid="arena3d-track-chars"]');
await p.waitForTimeout(150);
await p.evaluate(() => {
  if (document.activeElement && typeof document.activeElement.blur === "function") {
    document.activeElement.blur();
  }
});
for (let miss = 0; miss < 6; miss++) {
  const st = await p.evaluate(() => window.__ARENA3D_DEBUG__.getState());
  if (st.phase === "gameover") break;
  const gq = await p.evaluate(() => window.__ARENA3D_DEBUG__.getQuestion());
  const gBad = gq.codes[0] === "zz" ? "qq" : "zz";
  for (const ch of gBad) await p.keyboard.press(`Key${ch.toUpperCase()}`);
  await p.keyboard.press("Space");
  await p.waitForTimeout(180);
}
await p.waitForSelector('[data-testid="arena3d-gameover-overlay"]', { timeout: 5000 });
await p.waitForSelector('[data-testid="arena3d-gameover-mistakes"]', { timeout: 5000 });
await p.waitForSelector('[data-testid="arena3d-gameover-review-btn"]', { timeout: 5000 });
await p.waitForSelector('[data-testid="arena3d-gameover-revenge-btn"]', { timeout: 5000 });
const desktopGoBounds = await p.evaluate(() => {
  const ih = window.innerHeight;
  const pick = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, height: r.height };
  };
  return {
    ih,
    card: pick(".arena3d-overlay-card"),
    reviewBtn: pick('[data-testid="arena3d-gameover-review-btn"]'),
    revengeBtn: pick('[data-testid="arena3d-gameover-revenge-btn"]'),
    restartBtn: pick('[data-testid="arena3d-restart-btn"]'),
  };
});
console.log("desktop gameover bounds:", JSON.stringify(desktopGoBounds));
for (const [k, b] of Object.entries(desktopGoBounds)) {
  if (k === "ih") continue;
  assert.ok(b && b.top >= -1 && b.bottom <= desktopGoBounds.ih + 1, `desktop gameover ${k} clipped: ${JSON.stringify(b)} ih=${desktopGoBounds.ih}`);
}
await p.screenshot({ path: path.join(SHOT_DIR, "16-desktop-gameover-mistakes.png") });

// Reload -> ready phase retains recent mistakes in localStorage
await p.reload({ waitUntil: "networkidle" });
await p.waitForSelector('[data-testid="arena3d-canvas"]', { timeout: 20000 });
await waitForModels(p, "fantasy", "desktop-mistakes-reload", "knight");
assert.equal(await p.evaluate(() => window.__ARENA3D_DEBUG__.getState().phase), "ready");
await p.click('[data-testid="arena3d-mistakes-btn"]');
await p.waitForFunction(() => Boolean(document.querySelector('[data-testid="arena3d-mistake-dialog"]')?.open), { timeout: 5000 });
const reloadScroll = await p.evaluate(() => ({
  recentSelected: document.querySelector('[data-testid="arena3d-mistake-tab-recent"]')?.getAttribute("aria-selected"),
  items: document.querySelectorAll('[data-testid="arena3d-mistake-item"]').length,
}));
console.log("desktop reload mistake scroll:", JSON.stringify(reloadScroll));
assert.equal(reloadScroll.recentSelected, "true", "ready screen with no session mistakes should default to recent tab");
assert.ok(reloadScroll.items >= 1, "recent mistakes should persist across reload");
await p.click('[data-testid="arena3d-mistake-close-btn"]');
await p.waitForFunction(() => !document.querySelector('[data-testid="arena3d-mistake-dialog"]')?.open, { timeout: 5000 });

// 26. Desktop v2.0 Phrases Sub-Filters & Custom Phrase Bank Dialog
await p.click('[data-testid="arena3d-start-btn"]');
await p.waitForSelector('[data-testid="arena3d-prompt"]', { timeout: 10000 });
if ((await p.evaluate(() => window.__ARENA3D_DEBUG__.getState().ruleMode)) !== "zen") {
  await p.click('[data-testid="arena3d-rule-toggle"]');
  await p.waitForTimeout(100);
}
await p.click('[data-testid="arena3d-track-phrases"]');
await p.waitForSelector('[data-testid="arena3d-subfilter-row"]', { timeout: 5000 });
await p.click('[data-testid="arena3d-phrase-focus-weak"]');
await p.waitForTimeout(100);
await p.click('[data-testid="arena3d-custom-phrase-btn"]');
await p.waitForFunction(() => Boolean(document.querySelector('[data-testid="arena3d-custom-phrase-dialog"]')?.open), { timeout: 5000 });
const cpTag = await p.evaluate(() => document.querySelector('[data-testid="arena3d-custom-phrase-dialog"]')?.tagName);
assert.equal(cpTag, "DIALOG", "custom phrase dialog must be native <dialog>");
await p.fill('[data-testid="arena3d-custom-phrase-input"]', "跨部門, 會議紀錄\n排程表");
await p.waitForSelector('[data-testid="arena3d-custom-phrase-add"]:not([disabled])', { timeout: 10000 });
await p.click('[data-testid="arena3d-custom-phrase-add"]');
await p.waitForFunction(() => document.querySelectorAll('[data-testid="arena3d-custom-phrase-chip"]').length >= 3, { timeout: 5000 });
const cpList = await p.evaluate(() => window.__ARENA3D_DEBUG__.getCustomPhrases());
assert.ok(cpList.includes("跨部門"), "expected custom phrase 跨部門 saved, got: " + JSON.stringify(cpList));
await p.screenshot({ path: path.join(SHOT_DIR, "26-desktop-custom-phrases.png") });
await p.click('[data-testid="arena3d-custom-phrase-close"]');
await p.waitForFunction(() => !document.querySelector('[data-testid="arena3d-custom-phrase-dialog"]')?.open, { timeout: 5000 });
await p.click('[data-testid="arena3d-phrase-focus-custom"]');
await p.waitForSelector('[data-testid="arena3d-phrase-strip"]', { timeout: 5000 });
console.log("desktop custom phrases ok:", JSON.stringify(cpList));

// 27-29. Desktop 3D Visual Polish (Zone 3 Dawn weather, Boss Entrance, Chest Celebration)
await p.evaluate(() => window.__ARENA3D_DEBUG__.setZoneIndex(3));
await p.waitForTimeout(280);
const zone3Diag = await p.evaluate(() => window.__ARENA3D_DEBUG__.getDiagnostics());
assert.equal(zone3Diag.weatherZone, 3, "expected weatherZone 3 for dawn sanctuary");
if (zone3Diag.backend === "webgl2") {
  assert.ok(zone3Diag.calls < 200, "desktop zone3 draw calls out of budget: " + zone3Diag.calls);
}
await p.screenshot({ path: path.join(SHOT_DIR, "27-desktop-zone3-dawn.png") });

await p.evaluate(() => window.__ARENA3D_DEBUG__.triggerBossEntranceDemo());
await p.waitForSelector('[data-testid="arena3d-boss-entrance"]', { timeout: 5000 });
const bossEntBlur = await p.evaluate(() => {
  const el = document.querySelector('[data-testid="arena3d-boss-entrance"]');
  if (!el) return "missing";
  const cs = getComputedStyle(el);
  return cs.backdropFilter || cs.webkitBackdropFilter || "none";
});
assert.equal(bossEntBlur, "none", "boss entrance banner must not use backdrop-filter over WebGL canvas");
await p.waitForTimeout(160);
await p.screenshot({ path: path.join(SHOT_DIR, "28-desktop-boss-entrance.png") });

await p.evaluate(() => window.__ARENA3D_DEBUG__.triggerChestCelebrate());
await p.waitForTimeout(140);
const chestDiag = await p.evaluate(() => window.__ARENA3D_DEBUG__.getDiagnostics());
assert.equal(chestDiag.chestCelebrating, true, "expected chestCelebrating true right after trigger");
await p.screenshot({ path: path.join(SHOT_DIR, "29-desktop-chest-celebrate.png") });
await p.evaluate(() => {
  window.__ARENA3D_DEBUG__.setBossActive(false);
  window.__ARENA3D_DEBUG__.setZoneIndex(0);
});
console.log("desktop 3D polish (zone3 dawn, boss entrance, chest celebrate) ok, zone3 calls:", zone3Diag.calls);

// 30-31. Desktop Daily Fast-Raid (15 stages -> Boss -> Victory Card -> Share Copy)
await p.evaluate(() => window.__ARENA3D_DEBUG__.startDailyRaid());
await p.waitForSelector('[data-testid="arena3d-daily-strip"]', { timeout: 5000 });
await p.waitForTimeout(220);
await p.screenshot({ path: path.join(SHOT_DIR, "30-desktop-daily-progress.png") });
let sawDailyBoss = false;
for (let i = 0; i < 15; i++) {
  await p.evaluate(() => window.__ARENA3D_DEBUG__.completeDailyStepDemo(true, true));
  await p.waitForTimeout(45);
  if (i === 11) {
    sawDailyBoss = await p.evaluate(() => window.__ARENA3D_DEBUG__.getState().bossActive);
  }
}
assert.equal(sawDailyBoss, true, "daily fast-raid stage 13 (index 12) must activate boss");
await p.waitForSelector('[data-testid="arena3d-daily-result"]', { timeout: 5000 });
const dailyTitle = await p.locator("#arena3d-gameover-title").textContent();
assert.match(dailyTitle ?? "", /每日快刷通關 · 評價 (S\+|S|A|B|C)/, "unexpected daily victory title: " + dailyTitle);
await p.click('[data-testid="arena3d-daily-copy-btn"]');
await p.waitForFunction(
  () => (document.querySelector('.arena3d-copy-tip[role="status"]')?.textContent ?? "").trim().length > 0,
  { timeout: 5000 },
);
const dailyCopyTip = (await p.locator('.arena3d-copy-tip[role="status"]').textContent()) ?? "";
assert.ok(dailyCopyTip.trim().length > 0, "expected copy status tip feedback");
await p.screenshot({ path: path.join(SHOT_DIR, "31-desktop-daily-victory.png") });
console.log("desktop daily fast-raid ok:", dailyTitle, "copyTip:", dailyCopyTip.trim());

// 32-33. Desktop Achievements & Titles Tab + Slow-Char Diagnostics Card
await p.evaluate(() => window.__ARENA3D_DEBUG__.openHistoryScroll("badges"));
await p.waitForFunction(() => Boolean(document.querySelector('[data-testid="arena3d-history-dialog"]')?.open), { timeout: 5000 });
await p.waitForSelector('[data-testid="arena-h-rank-card"]', { timeout: 5000 });
const badgeCardCount = await p.locator('[data-testid="arena-h-badge-grid"] article').count();
assert.equal(badgeCardCount, 16, "expected 16 achievement badge cards, got: " + badgeCardCount);
await p.waitForFunction(() => window.__ARENA3D_DEBUG__.getAchievements().unlocked.length >= 1, { timeout: 5000 });
const firstEquip = p.locator('[data-testid^="arena-h-equip-"]').first();
await firstEquip.click();
await p.waitForTimeout(120);
assert.equal(await firstEquip.getAttribute("aria-pressed"), "true", "equipping badge title should flip aria-pressed to true");
await p.screenshot({ path: path.join(SHOT_DIR, "32-desktop-badges-tab.png") });

await p.click('[data-testid="arena3d-history-tab-weakness"]');
await p.waitForSelector('[data-testid="arena-h-slow-card"]', { timeout: 5000 });
await p.waitForTimeout(120);
await p.screenshot({ path: path.join(SHOT_DIR, "33-desktop-slow-card.png") });

await p.click('[data-testid="arena3d-history-close-btn"]');
await p.waitForFunction(() => !document.querySelector('[data-testid="arena3d-history-dialog"]')?.open, { timeout: 5000 });
const achAfter = await p.evaluate(() => ({
  equipped: window.__ARENA3D_DEBUG__.getAchievements().equippedTitleId,
  goBadgeVisible: Boolean(document.querySelector(".arena3d-go-title-badge")),
}));
assert.ok(achAfter.equipped, "expected equippedTitleId persisted after equipping");
assert.equal(achAfter.goBadgeVisible, true, "expected equipped title badge visible on Game Over card");
console.log("desktop badges & slow card ok:", JSON.stringify(achAfter));

const desktopCsp = await p.evaluate(() => window.__cspViolations || []);
await ctx.close();

// 7 & 8. Mobile viewport checks (390x844, touch, zero <input>, zero horizontal overflow)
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
await waitForModels(mp, "fantasy", "mobile-fantasy-knight", "knight");
await mp.waitForTimeout(900);

const mobileReadyMetrics = await mp.evaluate(() => ({
  phase: window.__ARENA3D_DEBUG__.getState().phase,
  hasDock: Boolean(document.querySelector('[data-testid="arena3d-ready-dock"]')),
  hasPrompt: Boolean(document.querySelector('[data-testid="arena3d-prompt"]')),
  hasClassInCard: Boolean(document.querySelector('.arena3d-ready-card [data-testid="arena3d-hero-knight"]')),
  hasDiffInCard: Boolean(document.querySelector('.arena3d-ready-card [data-testid="arena3d-diff-toggle"]')),
  hasRuleInCard: Boolean(document.querySelector('.arena3d-ready-card [data-testid="arena3d-rule-toggle"]')),
  hasMistakesInCard: Boolean(document.querySelector('.arena3d-ready-card [data-testid="arena3d-mistakes-btn"]')),
  hasHistoryInCard: Boolean(document.querySelector('.arena3d-ready-card [data-testid="arena3d-history-btn"]')),
  inputs: document.querySelectorAll("input, textarea").length,
  scrollW: document.documentElement.scrollWidth,
  innerW: window.innerWidth,
}));
console.log("mobile ready metrics:", JSON.stringify(mobileReadyMetrics));
assert.equal(mobileReadyMetrics.phase, "ready", "mobile should enter ready standby phase");
assert.equal(mobileReadyMetrics.hasDock, true, "mobile ready dock should be visible");
assert.equal(mobileReadyMetrics.hasPrompt, false, "mobile prompt must NOT show before starting");
assert.equal(mobileReadyMetrics.hasClassInCard, true, "mobile ready card should host hero class picker");
assert.equal(mobileReadyMetrics.hasDiffInCard, true, "mobile ready card should host diff toggle");
assert.equal(mobileReadyMetrics.hasRuleInCard, true, "mobile ready card should host rule toggle");
assert.equal(mobileReadyMetrics.hasMistakesInCard, true, "mobile ready card should host mistakes button");
assert.equal(mobileReadyMetrics.hasHistoryInCard, true, "mobile ready card should host history button");
assert.equal(mobileReadyMetrics.inputs, 0, "mobile ready arena MUST have zero <input>/<textarea>");
assert.ok(mobileReadyMetrics.scrollW <= mobileReadyMetrics.innerW + 1, "mobile ready horizontal overflow: " + JSON.stringify(mobileReadyMetrics));

// Verify mobile BGM toggle works on Ready top row
const mBgmReady = mp.locator('[data-testid="arena3d-bgm-toggle"]');
assert.equal(await mBgmReady.getAttribute("aria-pressed"), "false");
await mBgmReady.tap();
await mp.waitForTimeout(80);
assert.equal(await mBgmReady.getAttribute("aria-pressed"), "true");
await mBgmReady.tap();
await mp.waitForTimeout(80);
assert.equal(await mBgmReady.getAttribute("aria-pressed"), "false");

await mp.screenshot({ path: path.join(SHOT_DIR, "00-mobile-ready.png") });

// Tap Start button on mobile
await mp.locator('[data-testid="arena3d-start-btn"]').tap();
await mp.waitForSelector('[data-testid="arena3d-prompt"]', { timeout: 10000 });
await mp.waitForTimeout(220);
assert.equal(await mp.evaluate(() => window.__ARENA3D_DEBUG__.getState().phase), "playing");

const mobileMetrics = await mp.evaluate(() => ({
  inputs: document.querySelectorAll("input, textarea").length,
  scrollW: document.documentElement.scrollWidth,
  innerW: window.innerWidth,
  kbRows: document.querySelectorAll('[data-testid="os-kb"] .os-row').length,
  kbToggle: document.querySelectorAll('[data-testid="os-kb-toggle"]').length,
  skinToggleCount: document.querySelectorAll('[data-testid="arena3d-skin-toggle"]').length,
  floatingHeroCount: document.querySelectorAll('.arena3d-stage [data-testid="arena3d-hero-knight"]').length,
  individualFlagCount: document.querySelectorAll(".arena3d-flag").length,
  hudLeftH: Math.round(document.querySelector(".arena3d-hud-left")?.getBoundingClientRect().height ?? 0),
  hudRightH: Math.round(document.querySelector(".arena3d-hud-right")?.getBoundingClientRect().height ?? 0),
  stageH: Math.round(document.querySelector(".arena3d-stage")?.getBoundingClientRect().height ?? 0),
}));
assert.equal(mobileMetrics.inputs, 0, "mobile arena MUST have zero <input>/<textarea>");
assert.equal(mobileMetrics.kbRows, 3, "touch mobile should keep 3 keyboard rows expanded");
assert.equal(mobileMetrics.kbToggle, 0, "touch mobile should not render keyboard collapse toggle");
assert.equal(mobileMetrics.skinToggleCount, 0, "mobile must not render mecha skin toggle");
assert.equal(mobileMetrics.floatingHeroCount, 0, "mobile combat HUD must NOT float class picker over stage");
assert.equal(mobileMetrics.individualFlagCount, 0, "mobile stage should only show compact zone pill, not 4 flags");
assert.ok(mobileMetrics.hudLeftH <= 44, "mobile top-left HUD too tall: " + mobileMetrics.hudLeftH);
assert.ok(mobileMetrics.hudRightH <= 44, "mobile top-right HUD too tall: " + mobileMetrics.hudRightH);
assert.ok(mobileMetrics.stageH >= 380, "mobile stage height should be >= 380px, got " + mobileMetrics.stageH);
assert.ok(mobileMetrics.scrollW <= mobileMetrics.innerW + 1, "mobile horizontal overflow: " + JSON.stringify(mobileMetrics));
const mobileKnightDiag = await mp.evaluate(() => window.__ARENA3D_DEBUG__.getDiagnostics());
console.log("mobile knight metrics:", JSON.stringify(mobileMetrics), "diag:", JSON.stringify(mobileKnightDiag));
if (mobileKnightDiag.backend === "webgl2") {
  assert.ok(mobileKnightDiag.calls < 130, "mobile knight draw calls out of budget: " + mobileKnightDiag.calls);
}

// Ergonomic iPhone/Boshiamy keyboard geometry check (Row-3 ⌫ + centered wide Spacebar)
const kbGeo = await mp.evaluate(() => {
  const kb = document.querySelector('[data-testid="os-kb"]');
  const del = kb?.querySelector('.os-row-2 button[aria-label="刪除"]');
  const mKey = kb?.querySelector('.os-row-2 button[aria-label="m"]');
  const actions = Array.from(kb?.querySelectorAll(".os-actions .os-action") ?? []);
  const rects = actions.map((el) => el.getBoundingClientRect());
  const delRect = del?.getBoundingClientRect();
  const mRect = mKey?.getBoundingClientRect();
  return {
    hasDelInRow2: Boolean(del),
    delRightOfM: Boolean(delRect && mRect && delRect.left >= mRect.right - 1),
    delFlushWithM: Boolean(delRect && mRect && Math.abs(delRect.height - mRect.height) <= 2),
    actionCount: actions.length,
    leftW: rects[0]?.width ?? 0,
    spaceW: rects[1]?.width ?? 0,
    rightW: rects[2]?.width ?? 0,
    spaceCenterDiff: rects.length === 3 ? Math.abs((rects[1].left + rects[1].right) / 2 - (rects[0].left + rects[2].right) / 2) : 999,
  };
});
console.log("mobile kb geometry:", JSON.stringify(kbGeo));
assert.equal(kbGeo.hasDelInRow2, true, "backspace button must live in .os-row-2");
assert.equal(kbGeo.delRightOfM, true, "backspace must sit right of m");
assert.equal(kbGeo.delFlushWithM, true, "backspace height must match Row-2 letter keys");
assert.equal(kbGeo.actionCount, 3, "expected 3 actions: 提示 / 空白開火 / 跳過");
assert.ok(kbGeo.spaceW > kbGeo.leftW * 1.8 && kbGeo.spaceW > kbGeo.rightW * 1.8, "centered Spacebar must be much wider than side actions");
assert.ok(kbGeo.spaceCenterDiff <= 4, "Spacebar must be horizontally centered between 提示 and 跳過");

// Gap-snapping check: tap exact midpoint between two adjacent Row-0 keys that cannot auto-fire the current question
const mq = await mp.evaluate(() => window.__ARENA3D_DEBUG__.getQuestion());
const safePairs = [["q", "w"], ["e", "r"], ["y", "u"], ["o", "p"]];
const allValid = new Set([...(mq.codes ?? []), ...(mq.selectCodes ?? [])]);
const [gapA, gapB] = safePairs.find(([a, b]) => !allValid.has(a) && !allValid.has(b)) ?? ["q", "w"];
const gapPt = await mp.evaluate(([a, b]) => {
  const rA = document.querySelector(`[data-testid="os-kb"] button[aria-label="${a}"]`).getBoundingClientRect();
  const rB = document.querySelector(`[data-testid="os-kb"] button[aria-label="${b}"]`).getBoundingClientRect();
  return { x: (rA.right + rB.left) / 2, y: (rA.top + rA.bottom) / 2 };
}, [gapA, gapB]);
await mp.touchscreen.tap(gapPt.x, gapPt.y);
await mp.waitForTimeout(80);
const filledAfterGap = await mp.locator(".arena3d-code-slots .arena3d-keyslot.is-filled").allTextContents();
assert.equal(filledAfterGap.length, 1, "gap tap must snap to nearest key instead of dropping");
assert.ok([gapA.toUpperCase(), gapB.toUpperCase()].includes(filledAfterGap[0]), "gap tap snapped unexpected key: " + filledAfterGap[0]);
await mp.locator('[data-testid="os-kb"] button[aria-label="刪除"]').tap();
await mp.waitForTimeout(60);
assert.equal(await mp.locator(".arena3d-code-slots .arena3d-keyslot.is-filled").count(), 0, "Row-3 backspace should clear gap-snapped letter");

// Tap real letter keys on mobile OnScreenKeyboard — default-ON Smart Auto-Fire should submit WITHOUT tapping Spacebar!
for (const ch of mq.codes[0]) {
  await mp.locator(`[data-testid="os-kb"] button[aria-label="${ch}"]`).tap();
}
await mp.waitForTimeout(320);
const msAfter = await mp.evaluate(() => window.__ARENA3D_DEBUG__.getState());
assert.ok(msAfter.totalKills > 0, "mobile smart auto-fire answer did not score kill without tapping Spacebar");
console.log("mobile auto-fire answered:", mq.prompt, mq.codes[0], "kills:", msAfter.totalKills);
await mp.screenshot({ path: path.join(SHOT_DIR, "07-mobile-fantasy-knight.png") });

// Verify mobile Pause Command Menu hosts class picker, BGM, autofire, haptic, settings, mistakes & history
await mp.locator('[data-testid="arena3d-pause-btn"]').tap();
await mp.waitForSelector('[data-testid="arena3d-pause-overlay"]', { timeout: 5000 });
await mp.waitForTimeout(150);
const mAutoFire = mp.locator('[data-testid="arena3d-autofire-toggle"]');
assert.equal(await mAutoFire.getAttribute("aria-pressed"), "true", "auto-fire must default ON on touch mobile");
await mAutoFire.tap();
await mp.waitForTimeout(80);
assert.equal(await mAutoFire.getAttribute("aria-pressed"), "false");
assert.equal(await mp.evaluate(() => localStorage.getItem("boshiamy-arena-autofire-v1")), "0");
await mAutoFire.tap();
await mp.waitForTimeout(80);
assert.equal(await mAutoFire.getAttribute("aria-pressed"), "true");
assert.equal(await mp.evaluate(() => localStorage.getItem("boshiamy-arena-autofire-v1")), "1");
const mBgmPause = mp.locator('[data-testid="arena3d-bgm-toggle"]');
assert.equal(await mBgmPause.getAttribute("aria-pressed"), "false");
await mBgmPause.tap();
await mp.waitForTimeout(80);
assert.equal(await mBgmPause.getAttribute("aria-pressed"), "true");
await mBgmPause.tap();
await mp.waitForTimeout(80);
assert.equal(await mBgmPause.getAttribute("aria-pressed"), "false");
const mWeakGlow = mp.locator('[data-testid="arena3d-weakglow-toggle"]');
const wgBefore = await mWeakGlow.getAttribute("aria-pressed");
await mWeakGlow.tap();
await mp.waitForTimeout(80);
assert.notEqual(await mWeakGlow.getAttribute("aria-pressed"), wgBefore, "mobile weakglow toggle should flip aria-pressed");
await mWeakGlow.tap();
await mp.waitForTimeout(80);
assert.equal(await mWeakGlow.getAttribute("aria-pressed"), wgBefore, "mobile weakglow toggle should restore aria-pressed");
await mp.locator('[data-testid="arena3d-pause-haptic-btn"]').waitFor({ state: "visible", timeout: 5000 });
await mp.screenshot({ path: path.join(SHOT_DIR, "07b-mobile-pause-menu.png") });

// Verify mobile settings drawer haptic toggle launched from Pause menu
await mp.locator('[data-testid="arena3d-pause-overlay"] button[aria-label="開啟設定"]').tap();
const mHapticBtn = mp.locator('[data-testid="mobile-haptic-toggle"]');
await mHapticBtn.waitFor({ state: "visible", timeout: 5000 });
const hapticBefore = await mHapticBtn.getAttribute("aria-pressed");
await mHapticBtn.tap();
await mp.waitForTimeout(80);
assert.notEqual(await mHapticBtn.getAttribute("aria-pressed"), hapticBefore, "mobile haptic toggle should flip state");
await mHapticBtn.tap();
await mp.waitForTimeout(80);
assert.equal(await mHapticBtn.getAttribute("aria-pressed"), hapticBefore, "mobile haptic toggle should restore state");
await mp.locator('.sheet-close, button[aria-label="關閉設定"]').first().tap();
await mp.waitForTimeout(150);

// 8. Mobile Mage switch via Pause Command Menu (switch to zen first to keep stage uninterrupted)
await mp.locator('[data-testid="arena3d-rule-toggle"]').tap();
await mp.locator('[data-testid="arena3d-hero-mage"]').tap();
await waitForModels(mp, "fantasy", "mobile-fantasy-mage", "mage");
await mp.locator('[data-testid="arena3d-pause-overlay"] .arena3d-primary-btn').tap();
await mp.waitForTimeout(450);
const mobileMageDiag = await mp.evaluate(() => window.__ARENA3D_DEBUG__.getDiagnostics());
console.log("mobile mage diag:", JSON.stringify(mobileMageDiag));
if (mobileMageDiag.backend === "webgl2") {
  assert.ok(mobileMageDiag.calls < 130, "mobile mage draw calls out of budget: " + mobileMageDiag.calls);
}
await mp.screenshot({ path: path.join(SHOT_DIR, "08-mobile-fantasy-mage.png") });

// Mobile Spacious Timer-Paused Relic Draft verification
await mp.evaluate(() => window.__ARENA3D_DEBUG__.triggerRelicDraftDemo());
await mp.waitForSelector('[data-testid="arena3d-relic-draft"]', { timeout: 5000 });
await mp.waitForTimeout(450);
const mRelicCheck = await mp.evaluate(() => {
  const wrap = document.querySelector(".arena3d-relic-draft-wrap");
  const dlg = document.querySelector('[data-testid="arena3d-relic-draft"]');
  const opts = Array.from(document.querySelectorAll('[data-testid^="arena3d-relic-opt-"]')).map((el) => ({
    y: el.getBoundingClientRect().top,
    scrollW: el.scrollWidth,
    clientW: el.clientWidth,
  }));
  const csWrap = wrap ? getComputedStyle(wrap) : null;
  const csDlg = dlg ? getComputedStyle(dlg) : null;
  return {
    open: Boolean(dlg),
    wrapBlur: csWrap ? csWrap.backdropFilter || csWrap.webkitBackdropFilter || "none" : "missing",
    dlgBlur: csDlg ? csDlg.backdropFilter || csDlg.webkitBackdropFilter || "none" : "missing",
    timerText: document.querySelector(".arena3d-mobile-prompt .arena3d-timer-text")?.textContent ?? "",
    opts,
  };
});
console.log("mobile relic draft check:", JSON.stringify(mRelicCheck));
assert.equal(mRelicCheck.open, true, "mobile relic draft must stay open with no forced countdown");
assert.equal(mRelicCheck.wrapBlur, "none", "mobile relic draft wrap must not use backdrop-filter");
assert.equal(mRelicCheck.dlgBlur, "none", "mobile relic draft card must not use backdrop-filter");
assert.match(mRelicCheck.timerText, /選秘寶/, "mobile timer text should indicate paused relic selection");
assert.equal(mRelicCheck.opts.length, 3);
assert.ok(mRelicCheck.opts[0].y < mRelicCheck.opts[1].y && mRelicCheck.opts[1].y < mRelicCheck.opts[2].y, "mobile relic cards should stack vertically");
for (const o of mRelicCheck.opts) {
  assert.ok(o.scrollW <= o.clientW + 1, "mobile relic card overflows horizontally: " + JSON.stringify(o));
}
await mp.screenshot({ path: path.join(SHOT_DIR, "08b-mobile-relic-draft.png") });
await mp.locator('[data-testid="arena3d-relic-opt-0"]').tap();
await mp.waitForTimeout(180);
assert.equal(await mp.locator('[data-testid="arena3d-relic-draft"]').count(), 0, "tapping relic card should close chooser");
assert.ok(await mp.locator('[data-testid="arena3d-relic-belt"]').isVisible(), "claimed relic should appear in mobile bottom relic belt");

// 11. Mobile Phrases track (6-track fit + phrase strip + zero <input> + zero horizontal overflow)
await mp.locator('[data-testid="arena3d-track-phrases"]').tap();
await mp.waitForSelector('[data-testid="arena3d-phrase-strip"]', { timeout: 10000 });
await mp.waitForTimeout(400);
const mobilePhraseMetrics = await mp.evaluate(() => ({
  inputs: document.querySelectorAll("input, textarea").length,
  scrollW: document.documentElement.scrollWidth,
  innerW: window.innerWidth,
  tracks: document.querySelectorAll('[data-testid^="arena3d-track-"]').length,
}));
assert.equal(mobilePhraseMetrics.inputs, 0, "mobile phrases arena MUST have zero <input>/<textarea>");
assert.equal(mobilePhraseMetrics.tracks, 7, "expected 7 arena tracks on mobile");
assert.ok(mobilePhraseMetrics.scrollW <= mobilePhraseMetrics.innerW + 1, "mobile phrases overflow: " + JSON.stringify(mobilePhraseMetrics));
const mobilePhraseDiag = await mp.evaluate(() => window.__ARENA3D_DEBUG__.getDiagnostics());
console.log("mobile phrase metrics:", JSON.stringify(mobilePhraseMetrics), "diag:", JSON.stringify(mobilePhraseDiag));
if (mobilePhraseDiag.backend === "webgl2") {
  assert.ok(mobilePhraseDiag.calls < 130, "mobile phrase draw calls out of budget: " + mobilePhraseDiag.calls);
}
await mp.screenshot({ path: path.join(SHOT_DIR, "11-mobile-phrases.png") });

// 34. Mobile Custom Phrase Dialog (strictly zero <input>/<textarea>, preset pack add, zero overflow)
await mp.locator('[data-testid="arena3d-custom-phrase-btn"]').tap();
await mp.waitForFunction(() => Boolean(document.querySelector('[data-testid="arena3d-custom-phrase-dialog"]')?.open), { timeout: 5000 });
await mp.waitForTimeout(160);
const mCpBefore = await mp.evaluate(() => {
  const dlg = document.querySelector('[data-testid="arena3d-custom-phrase-dialog"]');
  return {
    open: Boolean(dlg?.open),
    inputs: document.querySelectorAll("input, textarea").length,
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
    dlgScrollW: dlg ? dlg.scrollWidth : 0,
    dlgClientW: dlg ? dlg.clientWidth : 0,
  };
});
assert.equal(mCpBefore.open, true);
assert.equal(mCpBefore.inputs, 0, "mobile custom phrase dialog MUST have zero <input>/<textarea>");
assert.ok(mCpBefore.scrollW <= mCpBefore.innerW + 1, "mobile custom phrase page overflow: " + JSON.stringify(mCpBefore));
assert.ok(mCpBefore.dlgScrollW <= mCpBefore.dlgClientW + 1, "mobile custom phrase dialog overflow: " + JSON.stringify(mCpBefore));
await mp.locator('[data-testid^="arena3d-preset-"]').first().tap();
await mp.waitForTimeout(140);
assert.ok(await mp.locator('[data-testid="arena3d-custom-phrase-chip"]').count() > 0, "tapping preset pack should add phrase chips");
await mp.screenshot({ path: path.join(SHOT_DIR, "34-mobile-custom-phrases.png") });
await mp.locator('[data-testid="arena3d-custom-phrase-close"]').tap();
await mp.waitForFunction(() => !document.querySelector('[data-testid="arena3d-custom-phrase-dialog"]')?.open, { timeout: 5000 });
console.log("mobile custom phrase dialog ok");

// 13. Mobile Shura DDA check (via Pause Command Menu)
await mp.locator('[data-testid="arena3d-track-chars"]').tap();
await mp.waitForTimeout(150);
await mp.locator('[data-testid="arena3d-pause-btn"]').tap();
await mp.waitForSelector('[data-testid="arena3d-pause-overlay"]', { timeout: 5000 });
for (let i = 0; i < 6; i++) {
  const modeNow = await mp.evaluate(() => window.__ARENA3D_DEBUG__.getState().dda.mode);
  if (modeNow === "t5") break;
  await mp.locator('[data-testid="arena3d-diff-toggle"]').tap();
  await mp.waitForTimeout(100);
}
await mp.locator('[data-testid="arena3d-pause-overlay"] .arena3d-primary-btn').tap();
await mp.waitForTimeout(300);
const mobileShuraMetrics = await mp.evaluate(() => ({
  mode: window.__ARENA3D_DEBUG__.getState().dda.mode,
  tier: window.__ARENA3D_DEBUG__.getState().dda.tier,
  timeLimitMs: window.__ARENA3D_DEBUG__.getQuestion().timeLimitMs,
  badge: document.querySelector('[data-testid="arena3d-dda-badge"]')?.textContent ?? "",
  inputs: document.querySelectorAll("input, textarea").length,
  scrollW: document.documentElement.scrollWidth,
  innerW: window.innerWidth,
}));
console.log("mobile shura metrics:", JSON.stringify(mobileShuraMetrics));
assert.equal(mobileShuraMetrics.mode, "t5", "mobile expected t5 mode");
assert.equal(mobileShuraMetrics.tier, 5, "mobile expected tier 5");
assert.equal(mobileShuraMetrics.inputs, 0, "mobile shura arena MUST have zero <input>/<textarea>");
assert.ok(mobileShuraMetrics.scrollW <= mobileShuraMetrics.innerW + 1, "mobile shura overflow: " + JSON.stringify(mobileShuraMetrics));
const mobileShuraDiag = await mp.evaluate(() => window.__ARENA3D_DEBUG__.getDiagnostics());
if (mobileShuraDiag.backend === "webgl2") {
  assert.ok(mobileShuraDiag.calls < 130, "mobile shura draw calls out of budget: " + mobileShuraDiag.calls);
}
await mp.screenshot({ path: path.join(SHOT_DIR, "13-mobile-shura.png") });

// 17. Mobile Mistake Scroll (via Pause menu; zero <input>, zero horizontal overflow, draw calls < 130)
if ((await mp.evaluate(() => window.__ARENA3D_DEBUG__.getState().ruleMode)) !== "zen") {
  await mp.locator('[data-testid="arena3d-pause-btn"]').tap();
  await mp.waitForSelector('[data-testid="arena3d-pause-overlay"]', { timeout: 5000 });
  await mp.locator('[data-testid="arena3d-rule-toggle"]').tap();
  await mp.locator('[data-testid="arena3d-pause-overlay"] .arena3d-primary-btn').tap();
  await mp.waitForTimeout(100);
}
const mMissQ = await mp.evaluate(() => window.__ARENA3D_DEBUG__.getQuestion());
const mBadCode = mMissQ.codes[0] === "zz" ? "qq" : "zz";
for (const ch of mBadCode) {
  await mp.locator(`[data-testid="os-kb"] button[aria-label="${ch}"]`).tap();
}
await mp.locator('[data-testid="os-kb"] .os-action.is-primary').tap();
await mp.waitForTimeout(200);
await mp.locator('[data-testid="arena3d-pause-btn"]').tap();
await mp.waitForSelector('[data-testid="arena3d-pause-overlay"]', { timeout: 5000 });
await mp.locator('[data-testid="arena3d-pause-review-btn"]').tap();
await mp.waitForFunction(() => Boolean(document.querySelector('[data-testid="arena3d-mistake-dialog"]')?.open), { timeout: 5000 });
await mp.waitForTimeout(250);
const mobileMistakeMetrics = await mp.evaluate(() => {
  const dlg = document.querySelector('[data-testid="arena3d-mistake-dialog"]');
  return {
    open: Boolean(dlg?.open),
    items: document.querySelectorAll('[data-testid="arena3d-mistake-item"]').length,
    inputs: document.querySelectorAll("input, textarea").length,
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
    dlgScrollW: dlg ? dlg.scrollWidth : 0,
    dlgClientW: dlg ? dlg.clientWidth : 0,
  };
});
console.log("mobile mistake scroll metrics:", JSON.stringify(mobileMistakeMetrics));
assert.equal(mobileMistakeMetrics.open, true);
assert.ok(mobileMistakeMetrics.items >= 1);
assert.equal(mobileMistakeMetrics.inputs, 0, "mobile mistake scroll MUST have zero <input>/<textarea>");
assert.ok(mobileMistakeMetrics.scrollW <= mobileMistakeMetrics.innerW + 1, "mobile mistake scroll page overflow: " + JSON.stringify(mobileMistakeMetrics));
assert.ok(mobileMistakeMetrics.dlgScrollW <= mobileMistakeMetrics.dlgClientW + 1, "mobile mistake dialog horizontal overflow: " + JSON.stringify(mobileMistakeMetrics));
const mobileMistakeDiag = await mp.evaluate(() => window.__ARENA3D_DEBUG__.getDiagnostics());
if (mobileMistakeDiag.backend === "webgl2") {
  assert.ok(mobileMistakeDiag.calls < 130, "mobile mistake scroll draw calls out of budget: " + mobileMistakeDiag.calls);
}
await mp.screenshot({ path: path.join(SHOT_DIR, "17-mobile-mistake-scroll.png") });
await mp.locator('[data-testid="arena3d-mistake-close-btn"]').tap();
await mp.waitForTimeout(120);

// 22. Mobile War Record Scroll (via Pause menu; zero <input>/<textarea> across all 4 tabs, zero overflow, draw calls < 130)
await mp.locator('[data-testid="arena3d-pause-history-btn"]').tap();
await mp.waitForFunction(() => Boolean(document.querySelector('[data-testid="arena3d-history-dialog"]')?.open), { timeout: 5000 });
await mp.waitForTimeout(200);
for (const tab of ["overview", "weakness", "badges", "sync"]) {
  await mp.locator(`[data-testid="arena3d-history-tab-${tab}"]`).tap();
  await mp.waitForTimeout(120);
  const mm = await mp.evaluate(() => {
    const dlg = document.querySelector('[data-testid="arena3d-history-dialog"]');
    return {
      open: Boolean(dlg?.open),
      inputs: document.querySelectorAll("input, textarea").length,
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
      dlgScrollW: dlg ? dlg.scrollWidth : 0,
      dlgClientW: dlg ? dlg.clientWidth : 0,
    };
  });
  assert.equal(mm.open, true, `mobile history scroll must stay open on ${tab}`);
  assert.equal(mm.inputs, 0, `mobile history scroll (${tab}) MUST have zero <input>/<textarea>`);
  assert.ok(mm.scrollW <= mm.innerW + 1, `mobile history scroll (${tab}) page overflow: ` + JSON.stringify(mm));
  assert.ok(mm.dlgScrollW <= mm.dlgClientW + 1, `mobile history scroll (${tab}) dialog overflow: ` + JSON.stringify(mm));
  if (tab === "badges") {
    await mp.screenshot({ path: path.join(SHOT_DIR, "35-mobile-badges.png") });
  }
}
await mp.locator('[data-testid="arena3d-history-tab-overview"]').tap();
await mp.waitForTimeout(120);
const mobileHistoryDiag = await mp.evaluate(() => window.__ARENA3D_DEBUG__.getDiagnostics());
console.log("mobile history scroll diag:", JSON.stringify(mobileHistoryDiag));
if (mobileHistoryDiag.backend === "webgl2") {
  assert.ok(mobileHistoryDiag.calls < 130, "mobile history scroll draw calls out of budget: " + mobileHistoryDiag.calls);
}
await mp.screenshot({ path: path.join(SHOT_DIR, "22-mobile-history-scroll.png") });
await mp.locator('[data-testid="arena3d-history-close-btn"]').tap();
await mp.waitForTimeout(120);

const mobileCsp = await mp.evaluate(() => window.__cspViolations || []);
await mCtx.close();

// 18. Desktop Weakness Sync: graduation feedback & Esc skip records missChars
const wCtx = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  locale: "zh-TW",
  colorScheme: "dark",
});
await wCtx.addInitScript(() => {
  window.__cspViolations = [];
  document.addEventListener("securitypolicyviolation", (e) => {
    window.__cspViolations.push({ effectiveDirective: e.effectiveDirective, blockedURI: e.blockedURI });
  });
  localStorage.setItem(
    "boshiamy-practice-stats-v1",
    JSON.stringify({ ok: 5, tried: 7, streak: 0, missChars: { 我: 1 }, missRoots: {} }),
  );
  localStorage.setItem("boshiamy-arena-track-v1", "weak");
  localStorage.setItem("boshiamy-arena-rule-v1", "zen");
});
const wp = await wCtx.newPage();
wp.on("pageerror", (e) => pageErrs.push("WEAK: " + e.message));
wp.on("console", (m) => {
  if (m.type() === "error") consoleErrs.push("WEAK: " + m.text());
});
await wp.goto(BASE, { waitUntil: "networkidle" });
await wp.waitForSelector('[data-testid="arena3d-canvas"]', { timeout: 20000 });
await waitForModels(wp, "fantasy", "desktop-weak-sync", "knight");
await wp.click('[data-testid="arena3d-start-btn"]');
await wp.waitForSelector('[data-testid="arena3d-prompt"]', { timeout: 10000 });
await wp.waitForTimeout(150);

const wq1 = await wp.evaluate(() => window.__ARENA3D_DEBUG__.getQuestion());
assert.equal(wq1.sourceChar, "我", "weak track should draw the seeded missChar 我, got: " + JSON.stringify(wq1));
for (const ch of "ix") await wp.keyboard.press(`Key${ch.toUpperCase()}`);
await wp.keyboard.press("Space");
await wp.waitForTimeout(220);

const weakAfterGrad = await wp.evaluate(() => ({
  stats: JSON.parse(localStorage.getItem("boshiamy-practice-stats-v1") || "{}"),
  feedback: document.querySelector('[data-testid="arena3d-feedback"]')?.textContent || "",
  banner: document.querySelector('[data-testid="arena3d-banner"]')?.textContent || "",
}));
console.log("desktop weak graduation:", JSON.stringify(weakAfterGrad));
assert.equal(
  Object.prototype.hasOwnProperty.call(weakAfterGrad.stats.missChars || {}, "我"),
  false,
  "graduated weak char 我 must be removed from localStorage missChars",
);
assert.match(
  `${weakAfterGrad.feedback} ${weakAfterGrad.banner}`,
  /已移出弱點|已畢業移出/,
  "expected graduation feedback in HUD feedback or banner",
);

// Esc skip on a non-boss question must record into missChars
const wq2 = await wp.evaluate(() => window.__ARENA3D_DEBUG__.getQuestion());
assert.ok(wq2.sourceChar && !wq2.isBossUlt, "expected non-boss char question after graduating 我");
await wp.keyboard.press("Escape");
await wp.waitForTimeout(220);
const statsAfterSkip = await wp.evaluate(() =>
  JSON.parse(localStorage.getItem("boshiamy-practice-stats-v1") || "{}"),
);
console.log("desktop weak after Esc skip:", wq2.sourceChar, JSON.stringify(statsAfterSkip.missChars));
assert.ok(
  (statsAfterSkip.missChars?.[wq2.sourceChar] ?? 0) >= 1,
  `Esc skip must record ${wq2.sourceChar} in missChars`,
);

const weakCsp = await wp.evaluate(() => window.__cspViolations || []);
await wCtx.close();

// 19. Corner Desktop PWA Window (615x593, fine pointer, non-touch)
const cCtx = await browser.newContext({
  viewport: { width: 615, height: 593 },
  locale: "zh-TW",
  colorScheme: "dark",
});
await cCtx.addInitScript(() => {
  window.__cspViolations = [];
  document.addEventListener("securitypolicyviolation", (e) => {
    window.__cspViolations.push({ effectiveDirective: e.effectiveDirective, blockedURI: e.blockedURI });
  });
});
const cp = await cCtx.newPage();
cp.on("pageerror", (e) => pageErrs.push("CORNER: " + e.message));
cp.on("console", (m) => {
  if (m.type() === "error") consoleErrs.push("CORNER: " + m.text());
});
await cp.goto(BASE, { waitUntil: "networkidle" });
await cp.waitForSelector('[data-testid="arena3d-canvas"]', { timeout: 20000 });
await cp.waitForSelector('[data-testid="os-kb"]', { timeout: 10000 });
await waitForModels(cp, "fantasy", "corner-desktop-fantasy", "knight");
await cp.waitForTimeout(450);

const cornerReady = await cp.evaluate(() => ({
  phase: window.__ARENA3D_DEBUG__.getState().phase,
  kbRows: document.querySelectorAll('[data-testid="os-kb"] .os-row').length,
  kbToggle: document.querySelectorAll('[data-testid="os-kb-toggle"]').length,
  canvasH: document.querySelector('[data-testid="arena3d-canvas"]')?.getBoundingClientRect().height ?? 0,
  scrollW: document.documentElement.scrollWidth,
  innerW: window.innerWidth,
}));
console.log("corner desktop ready:", JSON.stringify(cornerReady));
assert.equal(cornerReady.phase, "ready", "corner desktop should enter ready phase");
assert.equal(cornerReady.kbRows, 0, "corner fine-pointer desktop should collapse letter rows by default");
assert.equal(cornerReady.kbToggle, 1, "corner fine-pointer desktop should show keyboard toggle");
assert.ok(cornerReady.canvasH >= 260, "corner desktop 3D canvas height too small: " + cornerReady.canvasH);
assert.ok(cornerReady.scrollW <= cornerReady.innerW + 1, "corner desktop overflow: " + JSON.stringify(cornerReady));

// Toggle virtual keyboard expand and collapse back
await cp.click('[data-testid="os-kb-toggle"]');
assert.equal(await cp.locator('[data-testid="os-kb"] .os-row').count(), 3, "toggle should expand 3 letter rows");
await cp.click('[data-testid="os-kb-toggle"]');
assert.equal(await cp.locator('[data-testid="os-kb"] .os-row').count(), 0, "toggle should collapse letter rows back to 0");

// Start battle and capture playing screenshot
await cp.click('[data-testid="arena3d-start-btn"]');
await cp.waitForSelector('[data-testid="arena3d-prompt"]', { timeout: 10000 });
await cp.waitForTimeout(260);
const cornerPlaying = await cp.evaluate(() => ({
  canvasH: document.querySelector('[data-testid="arena3d-canvas"]')?.getBoundingClientRect().height ?? 0,
  scrollW: document.documentElement.scrollWidth,
  innerW: window.innerWidth,
}));
assert.ok(cornerPlaying.canvasH >= 260, "corner playing canvas height too small: " + cornerPlaying.canvasH);
assert.ok(cornerPlaying.scrollW <= cornerPlaying.innerW + 1, "corner playing overflow: " + JSON.stringify(cornerPlaying));
await cp.screenshot({ path: path.join(SHOT_DIR, "18-corner-desktop-playing.png") });

// Answer wrong until gameover -> verify entire overlay card & buttons fit without clipping
await cp.evaluate(() => {
  if (document.activeElement && typeof document.activeElement.blur === "function") {
    document.activeElement.blur();
  }
});
for (let miss = 0; miss < 6; miss++) {
  const st = await cp.evaluate(() => window.__ARENA3D_DEBUG__.getState());
  if (st.phase === "gameover") break;
  const gq = await cp.evaluate(() => window.__ARENA3D_DEBUG__.getQuestion());
  const gBad = gq.codes[0] === "zz" ? "qq" : "zz";
  for (const ch of gBad) await cp.keyboard.press(`Key${ch.toUpperCase()}`);
  await cp.keyboard.press("Space");
  await cp.waitForTimeout(180);
}
await cp.waitForSelector('[data-testid="arena3d-gameover-overlay"]', { timeout: 5000 });
await cp.waitForSelector('[data-testid="arena3d-gameover-mistakes"]', { timeout: 5000 });
await cp.waitForSelector('[data-testid="arena3d-gameover-review-btn"]', { timeout: 5000 });
await cp.waitForSelector('[data-testid="arena3d-gameover-revenge-btn"]', { timeout: 5000 });
await cp.waitForSelector('[data-testid="arena3d-restart-btn"]', { timeout: 5000 });
await cp.waitForTimeout(150);
const cornerGoBounds = await cp.evaluate(() => {
  const ih = window.innerHeight;
  const iw = window.innerWidth;
  const pick = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height };
  };
  return {
    ih,
    iw,
    scrollW: document.documentElement.scrollWidth,
    overlay: pick('[data-testid="arena3d-gameover-overlay"]'),
    card: pick(".arena3d-overlay-card"),
    mistakes: pick('[data-testid="arena3d-gameover-mistakes"]'),
    reviewBtn: pick('[data-testid="arena3d-gameover-review-btn"]'),
    revengeBtn: pick('[data-testid="arena3d-gameover-revenge-btn"]'),
    restartBtn: pick('[data-testid="arena3d-restart-btn"]'),
    historyBtn: pick('[data-testid="arena3d-gameover-history-btn"]'),
  };
});
console.log("corner desktop gameover bounds:", JSON.stringify(cornerGoBounds));
assert.ok(cornerGoBounds.scrollW <= cornerGoBounds.iw + 1, "corner gameover horizontal overflow");
for (const key of ["overlay", "card", "mistakes", "reviewBtn", "revengeBtn", "restartBtn", "historyBtn"]) {
  const b = cornerGoBounds[key];
  assert.ok(b && b.top >= -1 && b.bottom <= cornerGoBounds.ih + 1, `corner gameover ${key} clipped: ${JSON.stringify(b)} ih=${cornerGoBounds.ih}`);
}
await cp.screenshot({ path: path.join(SHOT_DIR, "19-corner-desktop-gameover.png") });
const cornerCsp = await cp.evaluate(() => window.__cspViolations || []);
await cCtx.close();

// 20. Medium Desktop Window (800x640, fine pointer) -> compact 2-column grid without deck scroll
const medCtx = await browser.newContext({
  viewport: { width: 800, height: 640 },
  locale: "zh-TW",
  colorScheme: "dark",
});
await medCtx.addInitScript(() => {
  window.__cspViolations = [];
  document.addEventListener("securitypolicyviolation", (e) => {
    window.__cspViolations.push({ effectiveDirective: e.effectiveDirective, blockedURI: e.blockedURI });
  });
});
const medp = await medCtx.newPage();
medp.on("pageerror", (e) => pageErrs.push("MED: " + e.message));
medp.on("console", (m) => {
  if (m.type() === "error") consoleErrs.push("MED: " + m.text());
});
await medp.goto(BASE, { waitUntil: "networkidle" });
await medp.waitForSelector('[data-testid="arena3d-canvas"]', { timeout: 20000 });
await waitForModels(medp, "fantasy", "medium-desktop-fantasy", "knight");
await medp.waitForTimeout(550);
await medp.click('[data-testid="arena3d-start-btn"]');
await medp.waitForSelector('[data-testid="arena3d-prompt"]', { timeout: 10000 });
await medp.waitForTimeout(650);
const medMetrics = await medp.evaluate(() => {
  const promptPanel = document.querySelector(".arena3d-prompt-panel")?.getBoundingClientRect();
  const ctrlPanel = document.querySelector(".arena3d-control-panel")?.getBoundingClientRect();
  const deck = document.querySelector(".arena3d-deck");
  return {
    promptLeft: promptPanel?.left ?? 0,
    ctrlLeft: ctrlPanel?.left ?? 0,
    deckScrollH: deck?.scrollHeight ?? 0,
    deckClientH: deck?.clientHeight ?? 0,
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
    canvasH: document.querySelector('[data-testid="arena3d-canvas"]')?.getBoundingClientRect().height ?? 0,
  };
});
console.log("medium desktop 800x640 metrics:", JSON.stringify(medMetrics));
assert.ok(medMetrics.ctrlLeft > medMetrics.promptLeft + 100, "800x640 should keep side-by-side 2-column grid: " + JSON.stringify(medMetrics));
assert.ok(medMetrics.deckScrollH <= medMetrics.deckClientH + 2, "800x640 deck should not vertically overflow: " + JSON.stringify(medMetrics));
assert.ok(medMetrics.scrollW <= medMetrics.innerW + 1, "800x640 horizontal overflow: " + JSON.stringify(medMetrics));
await medp.screenshot({ path: path.join(SHOT_DIR, "20-medium-desktop-800x640.png") });
const medCanvasBuf = await medp.locator('[data-testid="arena3d-canvas"]').screenshot();
assert.ok(medCanvasBuf.length > 8000, "medium desktop canvas PNG unexpectedly tiny: " + medCanvasBuf.length);
const medCsp = await medp.evaluate(() => window.__cspViolations || []);
await medCtx.close();

const allCsp = [...desktopCsp, ...mobileCsp, ...weakCsp, ...cornerCsp, ...medCsp];

await browser.close();

if (allCsp.length || consoleErrs.length || pageErrs.length) {
  console.error("CSP violations:", JSON.stringify(allCsp, null, 2));
  console.error("console errors:", consoleErrs);
  console.error("page errors:", pageErrs);
}
assert.equal(allCsp.length, 0, "CSP violations detected");
assert.equal(pageErrs.length, 0, "page errors detected: " + pageErrs.join(" | "));
assert.equal(consoleErrs.length, 0, "console errors detected: " + consoleErrs.join(" | "));
console.log("FANTASY ARENA 3D UI ALL OK");
