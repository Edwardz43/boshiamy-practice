import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import esbuild from "esbuild";

const outFile = "/tmp/test-arena-bundle.mjs";
await esbuild.build({
  entryPoints: ["src/arenaLogic.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: outFile,
});

const mistakeOutFile = "/tmp/test-arena-mistakes-bundle.mjs";
await esbuild.build({
  entryPoints: ["src/arenaMistakeLogic.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: mistakeOutFile,
});

const mod = await import(outFile + "?t=" + Date.now());
const mistakeMod = await import(mistakeOutFile + "?t=" + Date.now());
const {
  ARENA_BGM_KEY,
  ARENA_DDA_TIERS,
  ARENA_SKILL_TIERS,
  ARENA_TRACKS,
  ARENA_TUNING,
  buildArenaPool,
  createArenaState,
  drawNextArenaQuestion,
  estimateInitialDdaFromHistory,
  loadArenaBgmOn,
  loadArenaDda,
  loadArenaPrefs,
  resolveArenaAnswer,
  resolveArenaSkip,
  resolveArenaTimeout,
  saveArenaBgmOn,
  saveArenaDda,
  scoreCharDifficulty,
  setArenaDiffMode,
  startArenaBattle,
} = mod;

// Extract real CHARS from App.tsx and load real liu-table.json
const appSrc = fs.readFileSync(path.resolve("src/charData.ts"), "utf8");
const rootSrc = fs.readFileSync(path.resolve("src/rootData.ts"), "utf8");
const charsMatch = appSrc.match(/const CHARS: CharItem\[\] = (\[[^\n]+\]);/);
assert.ok(charsMatch, "Could not locate CHARS in src/charData.ts");
const chars = JSON.parse(charsMatch[1]);
const liuTable = JSON.parse(fs.readFileSync(path.resolve("public/liu-table.json"), "utf8"));
const reps = { a: "人", b: "八", c: "七", d: "日", e: "一", i: "口", n: "十", x: "又" };
const roots = [
  { key: "e", glyph: "一", cat: "硬背", memo: "一橫" },
  { key: "d", glyph: "日", cat: "形", memo: "太陽" },
  { key: "x", glyph: "又", cat: "形", memo: "右手" },
];

// 1. All 7 tracks build non-empty pools (fallback phrases & full liu-table phrases)
assert.equal(ARENA_TRACKS.length, 7);
for (const track of ["roots", "chars", "short", "phrases", "weak", "raid"]) {
  const pool = buildArenaPool({
    roots,
    chars,
    reps,
    missChars: { 我: 2, 國: 1 },
    wordbook: ["電"],
    track,
  });
  assert.ok(pool.bossChars.length > 0, `bossChars empty for ${track}`);
  if (track === "roots") assert.ok(pool.roots.length > 0);
  else if (track === "phrases") assert.ok(pool.phrases.length > 20, `fallback phrases too small: ${pool.phrases.length}`);
  else assert.ok(pool.chars.length > 0, `chars empty for ${track}`);
}
const fullPhrasePool = buildArenaPool({
  roots,
  chars,
  reps,
  phraseTable: liuTable,
  track: "phrases",
});
assert.ok(fullPhrasePool.phrases.length >= 150, `full liu-table phrase pool expected >=150, got ${fullPhrasePool.phrases.length}`);
console.log("1. all 6 pools ok (fallback + liu-table phrases:", fullPhrasePool.phrases.length, ")");

// 2. Weak track prioritizes missChars + wordbook
const weakPool = buildArenaPool({
  roots,
  chars,
  reps,
  missChars: { 我: 2, __proto__: 99 },
  wordbook: ["國"],
  track: "weak",
});
assert.deepEqual(
  weakPool.chars.map((c) => c.c).sort(),
  ["國", "我"],
  "weak track should include missChars + wordbook and ignore __proto__",
);
console.log("2. weak track ok");

// 3. 2-second critical window vs normal hit (chars track -> heavy 10/24)
const state = createArenaState({ skin: "fantasy", track: "chars", ruleMode: "arcade" });
const nonShortChar = chars.find((c) => c.r <= 300 && c.k[0].length >= 3 && !c.k.some((k) => k.length <= 2));
assert.ok(nonShortChar, "expected a non-short common char");
const charDraw = drawNextArenaQuestion({
  id: 1,
  data: { roots, chars: [nonShortChar], reps, track: "chars" },
  isMobile: false,
  isBossUlt: false,
  rng: () => 0.0,
});
assert.equal(charDraw.question.baseSkillTier, "heavy");
const critRes = resolveArenaAnswer(state, charDraw.question, charDraw.question.codes[0], 1200);
assert.equal(critRes.ok, true);
assert.equal(critRes.isCrit, true);
assert.equal(critRes.skillTier, "heavy");
assert.equal(critRes.killsGained, 24);
assert.equal(critRes.state.ultCharge, 1);

const normRes = resolveArenaAnswer(state, charDraw.question, charDraw.question.codes[0], 2600);
assert.equal(normRes.ok, true);
assert.equal(normRes.isCrit, false);
assert.equal(normRes.killsGained, 10);
console.log("3. 2s crit window & heavy tier ok");

// 4. Short-code track: iaido 18/36 +2 charge, full-code fallback -> heavy 10/24 +1 charge
const shortDraw = drawNextArenaQuestion({
  id: 2,
  data: { roots, chars, reps, track: "short" },
  isMobile: false,
  isBossUlt: false,
  rng: () => 0.0, // picks first short char ("的", k: ["d", "pdna"])
});
assert.equal(shortDraw.question.isShort, true);
assert.equal(shortDraw.question.baseSkillTier, "iaido");
const sc = shortDraw.question.shortCodes[0];
const fullCode = shortDraw.question.codes.find((c) => c.length >= 3);
assert.ok(sc && fullCode, "expected both short and full code");

const shortHit = resolveArenaAnswer(state, shortDraw.question, sc, 900);
assert.equal(shortHit.usedShort, true);
assert.equal(shortHit.skillTier, "iaido");
assert.equal(shortHit.killsGained, 36);
assert.equal(shortHit.state.ultCharge, 2);

const shortSlow = resolveArenaAnswer(state, shortDraw.question, sc, 2900);
assert.equal(shortSlow.skillTier, "iaido");
assert.equal(shortSlow.killsGained, 18);

const fullHit = resolveArenaAnswer(state, shortDraw.question, fullCode, 900);
assert.equal(fullHit.ok, true);
assert.equal(fullHit.usedFullOnShort, true);
assert.equal(fullHit.skillTier, "heavy");
assert.equal(fullHit.killsGained, 24);
assert.equal(fullHit.state.ultCharge, 1);
assert.match(fullHit.state.lastFeedback, /簡碼/);
console.log("4. short-code iaido & fallback ok");

// 5. Strict power ladder: basic < heavy < purify < iaido < arcane(2) < arcane(4) < ult
const rootDraw = drawNextArenaQuestion({
  id: 10,
  data: { roots, chars, reps, track: "roots" },
  isMobile: false,
  isBossUlt: false,
  rng: () => 0.0,
});
const basicSlow = resolveArenaAnswer(state, rootDraw.question, rootDraw.question.codes[0], 3000);
const basicCrit = resolveArenaAnswer(state, rootDraw.question, rootDraw.question.codes[0], 900);
assert.equal(basicSlow.skillTier, "basic");
assert.equal(basicSlow.killsGained, 6);
assert.equal(basicCrit.killsGained, 14);

const weakTarget = chars.find((c) => c.c === nonShortChar.c);
const weakDraw = drawNextArenaQuestion({
  id: 11,
  data: { roots, chars: [weakTarget], reps, missChars: { [weakTarget.c]: 2 }, track: "weak" },
  isMobile: false,
  isBossUlt: false,
  rng: () => 0.0,
});
const purifySlow = resolveArenaAnswer(state, weakDraw.question, weakDraw.question.codes[0], 3000);
const purifyCrit = resolveArenaAnswer(state, weakDraw.question, weakDraw.question.codes[0], 900);
assert.equal(purifySlow.skillTier, "purify");
assert.equal(purifySlow.killsGained, 14);
assert.equal(purifyCrit.killsGained, 30);
assert.equal(purifySlow.state.ultCharge, 2);

assert.ok(
  ARENA_SKILL_TIERS.basic.baseKills < ARENA_SKILL_TIERS.heavy.baseKills &&
    ARENA_SKILL_TIERS.heavy.baseKills < ARENA_SKILL_TIERS.purify.baseKills &&
    ARENA_SKILL_TIERS.purify.baseKills < ARENA_SKILL_TIERS.iaido.baseKills &&
    ARENA_SKILL_TIERS.iaido.baseKills < ARENA_SKILL_TIERS.arcane.baseKills &&
    ARENA_SKILL_TIERS.arcane.baseKills < ARENA_TUNING.PHRASE_LONG_KILLS &&
    ARENA_TUNING.PHRASE_LONG_KILLS < ARENA_SKILL_TIERS.ult.baseKills,
  "base skill power ladder must be strictly ascending",
);
assert.ok(
  ARENA_SKILL_TIERS.basic.critKills < ARENA_SKILL_TIERS.heavy.critKills &&
    ARENA_SKILL_TIERS.heavy.critKills < ARENA_SKILL_TIERS.purify.critKills &&
    ARENA_SKILL_TIERS.purify.critKills < ARENA_SKILL_TIERS.iaido.critKills &&
    ARENA_SKILL_TIERS.iaido.critKills < ARENA_SKILL_TIERS.arcane.critKills &&
    ARENA_SKILL_TIERS.arcane.critKills < ARENA_TUNING.PHRASE_LONG_CRIT_KILLS &&
    ARENA_TUNING.PHRASE_LONG_CRIT_KILLS < ARENA_SKILL_TIERS.ult.critKills,
  "crit skill power ladder must be strictly ascending",
);
console.log("5. strict 6-tier power ladder ok");

// 6. Auto-iaido upgrade on chars track when short code typed; NO false upgrade on pure 1-key full code ("一")
const charDe = chars.find((c) => c.c === "的");
assert.ok(charDe, "expected 的 in CHARS");
const deDraw = drawNextArenaQuestion({
  id: 20,
  data: { roots, chars: [charDe], reps, track: "chars" },
  isMobile: false,
  isBossUlt: false,
  rng: () => 0.0,
});
assert.equal(deDraw.question.isShort, false);
assert.ok(deDraw.question.shortCodes?.includes("d"));
const autoIaido = resolveArenaAnswer(state, deDraw.question, "d", 800);
assert.equal(autoIaido.skillTier, "iaido");
assert.equal(autoIaido.attackKind, "iaido");
assert.equal(autoIaido.shortUpgraded, true);
assert.equal(autoIaido.state.ultCharge, 2);
assert.equal(autoIaido.killsGained, 36);

const charYi = chars.find((c) => c.c === "一");
assert.ok(charYi, "expected 一 in CHARS");
const yiDraw = drawNextArenaQuestion({
  id: 21,
  data: { roots, chars: [charYi], reps, track: "chars" },
  isMobile: false,
  isBossUlt: false,
  rng: () => 0.0,
});
assert.equal(yiDraw.question.shortCodes?.length ?? 0, 0, "pure 1-key full code 一 must NOT be treated as short code");
const yiHit = resolveArenaAnswer(state, yiDraw.question, "e", 800);
assert.equal(yiHit.skillTier, "heavy");
assert.equal(yiHit.shortUpgraded, false);
console.log("6. auto-iaido upgrade & non-short guard ok");

// 7. Phrases track: step-by-step charging -> final arcane finisher (2-char and 4-char) + miss resets combo
const twoCharIdx = fullPhrasePool.phrases.findIndex((p) => p.chars.length === 2);
const fourCharIdx = fullPhrasePool.phrases.findIndex((p) => p.chars.length === 4);
assert.ok(twoCharIdx >= 0 && fourCharIdx >= 0, "expected both 2-char and 4-char phrases");

let pq = drawNextArenaQuestion({
  id: 30,
  data: { roots, chars, reps, phraseTable: liuTable, track: "phrases" },
  isMobile: false,
  isBossUlt: false,
  rng: () => (fourCharIdx + 0.1) / fullPhrasePool.phrases.length,
}).question;
assert.equal(pq.phraseChars?.length, 4);
let ps = createArenaState({ track: "phrases", ruleMode: "arcade" });
for (let i = 0; i < 3; i++) {
  const stepRes = resolveArenaAnswer(ps, pq, pq.codes[0], 1000);
  assert.equal(stepRes.ok, true);
  assert.equal(stepRes.phraseCompleted, false);
  assert.equal(stepRes.attackKind, "phrase-step");
  assert.equal(stepRes.nextQuestion?.phraseIndex, i + 1);
  ps = stepRes.state;
  pq = stepRes.nextQuestion;
}
const finRes = resolveArenaAnswer(ps, pq, pq.codes[0], 1000);
assert.equal(finRes.ok, true);
assert.equal(finRes.phraseCompleted, true);
assert.equal(finRes.attackKind, "arcane");
assert.ok(finRes.killsGained >= ARENA_TUNING.PHRASE_LONG_CRIT_KILLS);
assert.equal(finRes.state.ultCharge, ARENA_TUNING.PHRASE_LONG_ULT_GAIN);
assert.match(finRes.state.lastFeedback, /絕世奧義/);

// 2-char phrase finisher
let pq2 = drawNextArenaQuestion({
  id: 31,
  data: { roots, chars, reps, phraseTable: liuTable, track: "phrases" },
  isMobile: false,
  isBossUlt: false,
  rng: () => (twoCharIdx + 0.1) / fullPhrasePool.phrases.length,
}).question;
let ps2 = createArenaState({ track: "phrases", ruleMode: "arcade" });
const s1 = resolveArenaAnswer(ps2, pq2, pq2.codes[0], 2500);
assert.equal(s1.phraseCompleted, false);
ps2 = s1.state;
pq2 = s1.nextQuestion;
const s2 = resolveArenaAnswer(ps2, pq2, pq2.codes[0], 2500);
assert.equal(s2.phraseCompleted, true);
assert.equal(s2.attackKind, "arcane");
assert.ok(s2.killsGained >= ARENA_SKILL_TIERS.arcane.baseKills);
assert.equal(s2.state.ultCharge, ARENA_SKILL_TIERS.arcane.ultGain);

// Mid-phrase miss resets combo and deducts heart in arcade
const midMiss = resolveArenaAnswer(s1.state, pq2, "zzzz", 1000);
assert.equal(midMiss.ok, false);
assert.equal(midMiss.state.combo, 0);
assert.equal(midMiss.state.hearts, 2);
console.log("7. phrase chain charge -> arcane finisher ok");

// 8. Reaching 10 ult charge spawns 3-HP Boss Battle
let s = createArenaState({ skin: "fantasy", track: "chars", ruleMode: "arcade" });
let spawned = false;
for (let i = 0; i < ARENA_TUNING.ULT_TARGET; i++) {
  const res = resolveArenaAnswer(s, charDraw.question, charDraw.question.codes[0], 1000);
  s = res.state;
  if (res.bossSpawned) spawned = true;
}
assert.equal(spawned, true, "boss should spawn at 10 ult charge");
assert.equal(s.bossActive, true);
assert.equal(s.bossHp, 3);
assert.equal(s.bossMaxHp, 3);
assert.equal(s.ultCharge, 10);
assert.equal(s.shieldCharges, 1, "knight should earn 1 shield at 8 combo");
console.log("8. boss spawn (3 HP) & knight shield ok");

// 9. 3-segment Boss break (3 -> 2 -> 1 -> 0) defeats boss, awards flag, transitions zone, emits 3 unique relics
const bossDraw = drawNextArenaQuestion({
  id: 99,
  data: { roots, chars, reps, track: "chars" },
  isMobile: false,
  isBossUlt: true,
  bossHp: s.bossHp,
  bossMaxHp: s.bossMaxHp,
  rng: () => 0.1,
});
assert.equal(bossDraw.question.isBossUlt, true);
assert.equal(bossDraw.question.bossStep, 1);
assert.equal(bossDraw.question.timeLimitMs, ARENA_TUNING.BOSS_TIME_DESKTOP_MS);

const bHit1 = resolveArenaAnswer(s, bossDraw.question, bossDraw.question.codes[0], 1500);
assert.equal(bHit1.ok, true);
assert.equal(bHit1.isUlt, false);
assert.equal(bHit1.attackKind, "boss-break");
assert.deepEqual(bHit1.bossHit, { remainingHp: 2, maxHp: 3, damage: 1 });
assert.equal(bHit1.state.bossActive, true);

const bHit2 = resolveArenaAnswer(bHit1.state, bossDraw.question, bossDraw.question.codes[0], 1500);
assert.equal(bHit2.isUlt, false);
assert.deepEqual(bHit2.bossHit, { remainingHp: 1, maxHp: 3, damage: 1 });

const ultCritPromoted = resolveArenaAnswer(bHit2.state, bossDraw.question, bossDraw.question.codes[0], 1500);
assert.equal(ultCritPromoted.ok, true);
assert.equal(ultCritPromoted.isUlt, true);
assert.ok(s.dda.tier >= 4, `expected 10 fast hits in test #8 to promote DDA tier, got ${s.dda.tier}`);
assert.equal(ultCritPromoted.state.bossActive, false);
assert.equal(ultCritPromoted.state.bossHp, 0);
assert.equal(ultCritPromoted.state.ultCharge, 0);
assert.equal(ultCritPromoted.state.flags, 1);
assert.equal(ultCritPromoted.state.zoneIndex, 1);
assert.equal(ultCritPromoted.zoneChanged?.id, "arcane");
assert.equal(ultCritPromoted.relicDraft?.length, 3);
assert.equal(new Set(ultCritPromoted.relicDraft).size, 3);

// Final hit baseline (hp=1, t2, no fever/relics/combo)
const sFin = {
  ...createArenaState({ skin: "fantasy", track: "chars", ruleMode: "arcade" }),
  bossActive: true,
  bossHp: 1,
  bossMaxHp: 3,
  ultCharge: 10,
  dda: setArenaDiffMode(s.dda, "t2"),
};
const ultCrit = resolveArenaAnswer(sFin, bossDraw.question, bossDraw.question.codes[0], 1500);
assert.equal(ultCrit.killsGained, 75);
const ultNorm = resolveArenaAnswer(sFin, bossDraw.question, bossDraw.question.codes[0], 4500);
assert.equal(ultNorm.killsGained, 50);
console.log("9. 3-HP boss break -> zone change -> relic draft ok (baseline 75/50)");

// 10. Boss miss / timeout / skip = ZERO heart loss & retain base 5 (or 7 after 1 break)
const missBoss = resolveArenaAnswer(s, bossDraw.question, "zzzz", 2000);
assert.equal(missBoss.state.hearts, 3);
assert.equal(missBoss.state.bossActive, false);
assert.equal(missBoss.state.bossHp, 0);
assert.equal(missBoss.state.ultCharge, 5);

const missBossBroken = resolveArenaAnswer(bHit1.state, bossDraw.question, "zzzz", 2000);
assert.equal(missBossBroken.state.hearts, 3);
assert.equal(missBossBroken.state.ultCharge, 7);

const toBoss = resolveArenaTimeout(s, bossDraw.question);
assert.equal(toBoss.state.hearts, 3);
assert.equal(toBoss.state.ultCharge, 5);

const skipBoss = resolveArenaSkip(s, bossDraw.question);
assert.equal(skipBoss.state.hearts, 3);
assert.equal(skipBoss.state.ultCharge, 5);
console.log("10. boss zero-penalty & break charge retention ok");

// 11. Arcade loses hearts to gameover; Zen never loses hearts
let arcade = createArenaState({ ruleMode: "arcade" });
arcade = resolveArenaAnswer(arcade, charDraw.question, "bad", 1000).state;
assert.equal(arcade.hearts, 2);
arcade = resolveArenaTimeout(arcade, charDraw.question).state;
assert.equal(arcade.hearts, 1);
arcade = resolveArenaAnswer(arcade, charDraw.question, "bad", 1000).state;
assert.equal(arcade.hearts, 0);
assert.equal(arcade.phase, "gameover");

let zen = createArenaState({ ruleMode: "zen" });
zen = resolveArenaAnswer(zen, charDraw.question, "bad", 1000).state;
zen = resolveArenaTimeout(zen, charDraw.question).state;
assert.equal(zen.hearts, 3);
assert.equal(zen.phase, "playing");
console.log("11. arcade vs zen rules ok");

// 12. Prefs sanitization & phrases persistence
const defaultState = createArenaState();
assert.equal(defaultState.skin, "fantasy");
assert.equal(defaultState.heroClass, "knight");

const prefs = loadArenaPrefs((k) => {
  if (k.includes("skin")) return "mecha";
  if (k.includes("hero")) return "mage";
  if (k.includes("track")) return "invalid";
  if (k.includes("rule")) return "zen";
  return null;
});
assert.deepEqual(prefs, {
  skin: "fantasy",
  heroClass: "mage",
  track: "chars",
  rootFocus: "all",
  shortFocus: "all",
  phraseFocus: "all",
  ruleMode: "zen",
});

assert.equal(loadArenaBgmOn(() => null), false, "BGM defaults to off");
assert.equal(loadArenaBgmOn((k) => (k === ARENA_BGM_KEY ? "1" : null)), true);
assert.equal(loadArenaBgmOn((k) => (k === ARENA_BGM_KEY ? "0" : null)), false);
{
  const store = new Map();
  saveArenaBgmOn((k, v) => store.set(k, v), true);
  assert.equal(store.get(ARENA_BGM_KEY), "1");
  assert.equal(loadArenaBgmOn((k) => store.get(k) ?? null), true);
  saveArenaBgmOn((k, v) => store.set(k, v), false);
  assert.equal(store.get(ARENA_BGM_KEY), "0");
  assert.equal(loadArenaBgmOn((k) => store.get(k) ?? null), false);
}

const phrasePrefs = loadArenaPrefs((k) => (k.includes("track") ? "phrases" : null));
assert.equal(phrasePrefs.track, "phrases");

const badHeroPrefs = loadArenaPrefs((k) => {
  if (k.includes("hero")) return "paladin";
  return null;
});
assert.deepEqual(badHeroPrefs, {
  skin: "fantasy",
  heroClass: "knight",
  track: "chars",
  rootFocus: "all",
  shortFocus: "all",
  phraseFocus: "all",
  ruleMode: "arcade",
});
assert.equal(mod.FANTASY_HEROES.length, 4);
assert.equal(mod.isFantasyHeroClass("rogue"), true);
assert.equal(mod.isFantasyHeroClass("unknown"), false);
console.log("12. prefs & fantasy hero classes ok");

// 13. scoreCharDifficulty objective ordering
const hardFourOrStrict = chars.find((c) => c.k.length === 1 && c.k[0].length === 4 && c.r > 300);
assert.ok(hardFourOrStrict, "expected a strict 4-key char");
assert.ok(
  scoreCharDifficulty(hardFourOrStrict) > scoreCharDifficulty(charDe),
  `expected ${hardFourOrStrict.c} (${scoreCharDifficulty(hardFourOrStrict)}) > 的 (${scoreCharDifficulty(charDe)})`,
);
assert.ok(scoreCharDifficulty(charDe) < 4, "short common char 的 should have low difficulty score");
console.log("13. scoreCharDifficulty ok:", hardFourOrStrict.c, scoreCharDifficulty(hardFourOrStrict), "> 的", scoreCharDifficulty(charDe));

// 14. 5-tier pools: Lv.1 r<=150, Lv.4/5 dailyAdvancedChars, ZERO BOSS_CHARS in normal waves, NO 麤/龘 in bossHardChars
const dailyOut = "/tmp/test-daily-for-arena.mjs";
await esbuild.build({
  entryPoints: ["src/dailyChallengeLogic.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: dailyOut,
});
const { BOSS_CHARS } = await import(dailyOut + "?t=" + Date.now());
const bossCharSet = new Set(BOSS_CHARS);
const topSet = new Set(chars.map((c) => c.c));

const lv1Pool = buildArenaPool({ roots, chars, reps, phraseTable: liuTable, ddaTier: 1, track: "chars" });
assert.ok(lv1Pool.chars.every((c) => c.r <= 150), "Lv.1 chars must all be r <= 150");
assert.equal(ARENA_DDA_TIERS[1].dailyAdvancedRate, 0);
assert.equal(ARENA_DDA_TIERS[1].bossHardRate, 0);

const lv5Pool = buildArenaPool({ roots, chars, reps, phraseTable: liuTable, ddaTier: 5, track: "chars" });
assert.ok(lv5Pool.dailyAdvancedChars.length >= 50, `expected >=50 dailyAdvancedChars, got ${lv5Pool.dailyAdvancedChars.length}`);
assert.ok(lv5Pool.bossHardChars.length >= 50, `expected >=50 bossHardChars, got ${lv5Pool.bossHardChars.length}`);
assert.ok(
  lv5Pool.dailyAdvancedChars.every((c) => !bossCharSet.has(c.c) && !topSet.has(c.c)),
  "dailyAdvancedChars must exclude Top-1000 and BOSS_CHARS",
);
assert.ok(
  lv5Pool.bossHardChars.every((c) => c.c !== "麤" && c.c !== "龘"),
  "bossHardChars must exclude archaic 麤 and 龘",
);
// Normal waves at tier 5 MUST never draw BOSS_CHARS (unless already in Top-1000 chars)
let dailyAdvHits = 0;
for (let i = 0; i < 120; i++) {
  const rngVal = (i * 0.137) % 1;
  const dq = drawNextArenaQuestion({
    id: 500 + i,
    data: { roots, chars, reps, phraseTable: liuTable, ddaTier: 5, track: "chars" },
    isMobile: false,
    isBossUlt: false,
    rng: () => rngVal,
  }).question;
  if (dq.isDailyAdvanced) {
    dailyAdvHits += 1;
    assert.ok(!bossCharSet.has(dq.prompt), `normal dailyAdvanced wave must never emit BOSS_CHAR: ${dq.prompt}`);
  }
  if (!topSet.has(dq.prompt)) {
    assert.ok(!bossCharSet.has(dq.prompt), `normal wave must never emit outside-Top1000 BOSS_CHAR: ${dq.prompt}`);
  }
}
assert.ok(dailyAdvHits > 0, "expected Lv.5 normal wave to blend in dailyAdvancedChars");
// Boss ultimate at Lv.5 Stage 3 draws from bossHardChars and never 麤/龘
for (let i = 0; i < 60; i++) {
  const bq = drawNextArenaQuestion({
    id: 700 + i,
    data: { roots, chars, reps, phraseTable: liuTable, ddaTier: 5, track: "chars" },
    isMobile: false,
    isBossUlt: true,
    bossHp: 1,
    bossMaxHp: 3,
    rng: () => (i * 0.016) % 1,
  }).question;
  assert.ok(bossCharSet.has(bq.prompt), `Lv.5 boss ult expected BOSS_CHAR, got ${bq.prompt}`);
  assert.ok(bq.prompt !== "麤" && bq.prompt !== "龘", "boss ult must never emit archaic 麤/龘");
}
console.log("14. 5-tier pools & boss/daily separation ok (dailyAdv:", lv5Pool.dailyAdvancedChars.length, "bossHard:", lv5Pool.bossHardChars.length, ")");

// 15. Smooth EMA tier-up, 4-fast-streak multi-tier jump, and 2-miss gentle drop + hysteresis
let autoState = createArenaState({ track: "chars", ruleMode: "arcade" });
assert.equal(autoState.dda.mode, "auto");
assert.equal(autoState.dda.tier, 2);
// 4 consecutive super-fast kills jump multi-tier (Lv.2 -> Lv.4+)
for (let i = 0; i < 4; i++) {
  const r = resolveArenaAnswer(autoState, charDraw.question, charDraw.question.codes[0], 700);
  assert.equal(r.ok, true);
  autoState = r.state;
}
assert.ok(autoState.dda.tier >= 4, `expected 4-fast-streak multi-tier jump to >=4, got ${autoState.dda.tier} (score ${autoState.dda.skillScore})`);
// Now simulate 2+ misses/slow drops -> gently decreases
const tierBeforeDrop = autoState.dda.tier;
let dropHappened = false;
for (let i = 0; i < 5; i++) {
  const sCur = { ...autoState, hearts: 3, phase: "playing" };
  const r = resolveArenaAnswer(sCur, charDraw.question, "zzzz", 4000);
  if (r.ddaChanged && r.ddaChanged.to < r.ddaChanged.from) dropHappened = true;
  autoState = { ...r.state, hearts: 3, phase: "playing" };
}
assert.equal(dropHappened, true, "expected repeated misses to gently drop DDA tier");
assert.ok(autoState.dda.tier < tierBeforeDrop, `expected tier < ${tierBeforeDrop}, got ${autoState.dda.tier}`);
console.log("15. EMA fast-streak jump & gentle drop ok (dropped to Lv." + autoState.dda.tier + ")");

// 16. Manual t5 lock: timeLimitMs === 2800, killMult === 1.6, tier stays 5 on misses
let shuraState = createArenaState({ track: "chars", ruleMode: "arcade" });
shuraState = { ...shuraState, dda: setArenaDiffMode(shuraState.dda, "t5") };
const shuraQ = drawNextArenaQuestion({
  id: 800,
  data: { roots, chars: [nonShortChar], reps, ddaTier: shuraState.dda.tier, track: "chars" },
  isMobile: false,
  isBossUlt: false,
  rng: () => 0.0,
}).question;
assert.equal(shuraQ.timeLimitMs, 2800);
const shuraCrit = resolveArenaAnswer(shuraState, shuraQ, shuraQ.codes[0], 900);
assert.equal(shuraCrit.killsGained, Math.round(24 * 1.6));
const shuraMiss = resolveArenaAnswer(
  { ...shuraState, hearts: 3 },
  shuraQ,
  "zzzz",
  2500,
);
assert.equal(shuraMiss.state.dda.tier, 5, "locked t5 must not auto-drop on miss");
assert.equal(shuraMiss.ddaChanged, undefined);
console.log("16. manual t5 lock & 1.6x multiplier ok");

// 17. slowChars tracking + persistence + prototype pollution guard + history cold-start
const slowHit = resolveArenaAnswer(state, charDraw.question, charDraw.question.codes[0], 3000);
assert.ok((slowHit.state.dda.slowChars[charDraw.question.sourceChar] ?? 0) >= 1, "slow correct answer should increment slowChars");
const fastDecay = resolveArenaAnswer(slowHit.state, charDraw.question, charDraw.question.codes[0], 900);
assert.equal(fastDecay.state.dda.slowChars[charDraw.question.sourceChar] ?? 0, 0, "fast answer should decay slowChars back to 0");

const store = new Map();
saveArenaDda((k, v) => store.set(k, v), { ...shuraState.dda, slowChars: { [charDraw.question.sourceChar]: 3 } });
const reloaded = loadArenaDda((k) => store.get(k) ?? null);
assert.equal(reloaded.mode, "t5");
assert.equal(reloaded.tier, 5);
assert.equal(reloaded.slowChars[charDraw.question.sourceChar], 3);

// Prototype-pollution safety
const polluted = loadArenaDda(() =>
  JSON.stringify({ mode: "auto", tier: 3, skillScore: 55, slowChars: { __proto__: 5, constructor: 4, 我: 2 } }),
);
assert.equal(Object.prototype.hasOwnProperty.call(polluted.slowChars, "__proto__"), false);
assert.equal(Object.prototype.hasOwnProperty.call(polluted.slowChars, "constructor"), false);
assert.equal(polluted.slowChars["我"], 2);

// Cold-start estimation from recent HistoryStore
const fastHistory = {
  version: 2,
  days: {
    "2026-12-25": {
      chars: { tried: 40, ok: 39, ms: 39 * 1050 },
    },
  },
};
const coldFast = estimateInitialDdaFromHistory(fastHistory);
assert.equal(coldFast.tier, 4, "fast accurate history should cold-start at tier 4");
const slowHistory = {
  version: 2,
  days: {
    "2026-12-25": {
      chars: { tried: 30, ok: 16, ms: 16 * 4000 },
    },
  },
};
const coldSlow = estimateInitialDdaFromHistory(slowHistory);
assert.equal(coldSlow.tier, 1, "slow/low-acc history should cold-start at tier 1");
console.log("17. slowChars, persistence, pollution guard & cold-start ok");

// 18. Ready standby phase -> startArenaBattle transition
const readyState = createArenaState({
  phase: "ready",
  skin: "fantasy",
  heroClass: "mage",
  track: "short",
  ruleMode: "arcade",
  dda: setArenaDiffMode(createArenaState().dda, "t4"),
});
assert.equal(readyState.phase, "ready");
const injuredReady = { ...readyState, hearts: 1, lastFeedback: "prev", lastVerdict: "bad" };
const started = startArenaBattle(injuredReady);
assert.equal(started.phase, "playing");
assert.equal(started.hearts, started.maxHearts);
assert.equal(started.skin, "fantasy");
assert.equal(started.heroClass, "mage");
assert.equal(started.track, "short");
assert.equal(started.ruleMode, "arcade");
assert.equal(started.dda.mode, "t4");
assert.equal(started.dda.tier, 4);
assert.equal(started.lastFeedback, "");
assert.equal(started.lastVerdict, null);
console.log("18. ready standby -> startArenaBattle ok");

// 19. Mistake review & revenge drill pure logic (arenaMistakeLogic.ts)
const {
  ARENA_MISTAKES_KEY,
  ARENA_MISTAKES_MAX,
  advanceRevengeOnCorrect,
  clearResolvedArenaMistakes,
  countUnresolvedMistakes,
  createRevengeSession,
  loadArenaMistakes,
  markArenaMistakeResolved,
  mistakeIdForQuestion,
  mistakeToRevengeQuestion,
  primaryAndAltCodeOfMistake,
  recordArenaMistake,
  removeArenaMistake,
  rotateRevengeOnMissOrSkip,
  saveArenaMistakes,
} = mistakeMod;

const sampleCharQ = {
  id: 1,
  track: "chars",
  baseSkillTier: "heavy",
  ddaTier: 3,
  prompt: "我",
  sourceChar: "我",
  codes: ["w", "qne"],
  shortCodes: ["w"],
  displayCode: "WQNE",
  isShort: false,
  hintText: "首碼 W",
  timeLimitMs: 4500,
  critWindowMs: 1800,
};
const sampleShortQ = {
  id: 2,
  track: "short",
  baseSkillTier: "iaido",
  ddaTier: 3,
  prompt: "我",
  sourceChar: "我",
  codes: ["w", "qne"],
  shortCodes: ["w"],
  displayCode: "W",
  isShort: true,
  hintText: "一碼快斬",
  timeLimitMs: 4500,
  critWindowMs: 1800,
};
const sampleRootQ = {
  id: 3,
  track: "roots",
  baseSkillTier: "basic",
  ddaTier: 2,
  prompt: "日",
  sourceRootKey: "d:日",
  codes: ["d"],
  displayCode: "D",
  isShort: false,
  hintText: "太陽",
  timeLimitMs: 5500,
  critWindowMs: 2100,
};
const samplePhraseQ = {
  id: 4,
  track: "phrases",
  baseSkillTier: "arcane",
  ddaTier: 3,
  prompt: "灣",
  sourceChar: "灣",
  phraseText: "台灣",
  codes: ["vnl"],
  selectCodes: ["vna"],
  displayCode: "VNL",
  isShort: false,
  hintText: "共 3 碼",
  timeLimitMs: 5200,
  critWindowMs: 1800,
};
const sampleBossQ = {
  id: 5,
  track: "chars",
  baseSkillTier: "ult",
  ddaTier: 4,
  prompt: "龜",
  sourceChar: "龜",
  codes: ["nkq"],
  displayCode: "NKQ",
  isShort: false,
  isBossUlt: true,
  hintText: "魔王題",
  timeLimitMs: 8500,
  critWindowMs: 1400,
};

// Distinct IDs across chars / short / roots
assert.equal(mistakeIdForQuestion(sampleCharQ), "char:我");
assert.equal(mistakeIdForQuestion(sampleShortQ), "short:我");
assert.equal(mistakeIdForQuestion(sampleRootQ), "root:d:日");
assert.notEqual(mistakeIdForQuestion(sampleCharQ), mistakeIdForQuestion(sampleShortQ));

// Record, merge, bump missCount & move to front, clear resolved on re-miss
let mList = [];
mList = recordArenaMistake(mList, sampleCharQ, { reason: "wrong", typed: "ZX!", now: 1000 });
assert.equal(mList.length, 1);
assert.equal(mList[0].missCount, 1);
assert.equal(mList[0].lastTyped, "zx");
assert.equal(mList[0].lastReason, "wrong");

mList = recordArenaMistake(mList, sampleRootQ, { reason: "timeout", now: 2000 });
assert.equal(mList[0].id, "root:d:日");
assert.equal(mList[0].lastReason, "timeout");
assert.equal(mList[0].lastTyped, undefined);

mList = markArenaMistakeResolved(mList, "char:我", 2500);
assert.equal(countUnresolvedMistakes(mList), 1);

mList = recordArenaMistake(mList, sampleCharQ, { reason: "skip", now: 3000 });
assert.equal(mList[0].id, "char:我", "re-missed item should move to front");
assert.equal(mList[0].missCount, 2);
assert.equal(mList[0].resolved, false, "re-missed resolved item must reset resolved=false");
assert.equal(mList[0].lastReason, "skip");
assert.equal(mList[0].lastTyped, undefined, "skip reason should clear lastTyped");

mList = recordArenaMistake(mList, sampleShortQ, { reason: "wrong", typed: "qne", now: 3500 });
mList = recordArenaMistake(mList, samplePhraseQ, { reason: "wrong", typed: "vnx", now: 3600 });
mList = recordArenaMistake(mList, sampleBossQ, { reason: "timeout", now: 3700 });
assert.equal(mList.length, 5);

// primaryAndAltCodeOfMistake checks
const shortEntry = mList.find((x) => x.id === "short:我");
const charEntry = mList.find((x) => x.id === "char:我");
const rootEntry = mList.find((x) => x.id === "root:d:日");
assert.deepEqual(primaryAndAltCodeOfMistake(shortEntry), {
  primary: "w",
  primaryLabel: "簡碼",
  alt: "qne",
  altLabel: "全碼",
});
const charPair = primaryAndAltCodeOfMistake(charEntry);
assert.equal(charPair.primary, "w");
assert.equal(charPair.alt, "qne");
assert.equal(primaryAndAltCodeOfMistake(rootEntry).primary, "d");
assert.equal(primaryAndAltCodeOfMistake(rootEntry).alt, undefined);

// Revenge conversion preserves context tags & skill tiers
const rqRoot = mistakeToRevengeQuestion(rootEntry, 10, reps, { ddaTier: 3, isMobile: false });
assert.equal(rqRoot.track, "roots");
assert.equal(rqRoot.baseSkillTier, "basic");
assert.equal(rqRoot.subLabel, "字根復仇");

const rqShort = mistakeToRevengeQuestion(shortEntry, 11, reps, { ddaTier: 3, isMobile: false });
assert.equal(rqShort.baseSkillTier, "iaido");
assert.equal(rqShort.isShort, true);
assert.equal(rqShort.subLabel, "簡碼復仇");

const rqPhrase = mistakeToRevengeQuestion(mList.find((x) => x.id === "char:灣"), 12, reps, { ddaTier: 3, isMobile: false });
assert.equal(rqPhrase.baseSkillTier, "purify");
assert.equal(rqPhrase.subLabel, "詞彙「台灣」復仇");

const rqBoss = mistakeToRevengeQuestion(mList.find((x) => x.id === "char:龜"), 13, reps, { ddaTier: 3, isMobile: false });
assert.equal(rqBoss.isBossUlt, false, "revenge boss question must not act as boss ult");
assert.equal(rqBoss.subLabel, "👑 魔王題復仇");

// Revenge queue: prefers unresolved, rotates on miss/skip, clears on correct
assert.equal(createRevengeSession([], "session", "playing"), null);
let rev = createRevengeSession([charEntry, rootEntry], "session", "gameover");
assert.equal(rev.total, 2);
assert.equal(rev.queue[0].id, "char:我");
rev = rotateRevengeOnMissOrSkip(rev);
assert.equal(rev.queue[0].id, "root:d:日", "rotate should move head to tail");
const step1 = advanceRevengeOnCorrect(rev);
assert.equal(step1.completed, false);
assert.equal(step1.clearedItem.id, "root:d:日");
assert.equal(rotateRevengeOnMissOrSkip(step1.next).queue[0].id, "char:我", "single-item queue stays put");
const step2 = advanceRevengeOnCorrect(step1.next);
assert.equal(step2.completed, true);
assert.equal(step2.next.cleared, 2);

// Clear resolved & remove helpers
const markedList = markArenaMistakeResolved(mList, "root:d:日", 4000);
assert.equal(clearResolvedArenaMistakes(markedList).length, mList.length - 1);
assert.equal(removeArenaMistake(mList, "char:龜").length, mList.length - 1);

// Cap at ARENA_MISTAKES_MAX (60)
let capped = [];
for (let i = 0; i < ARENA_MISTAKES_MAX + 12; i++) {
  capped = recordArenaMistake(
    capped,
    { ...sampleCharQ, id: 100 + i, prompt: `字${i}`, sourceChar: `字${i}` },
    { reason: "wrong", now: 5000 + i },
  );
}
assert.equal(capped.length, ARENA_MISTAKES_MAX);

// Persistence roundtrip + corrupt JSON + prototype-pollution & length guards
const memStore = new Map();
saveArenaMistakes((k, v) => memStore.set(k, v), mList);
const restored = loadArenaMistakes((k) => memStore.get(k) ?? null);
assert.equal(restored.length, mList.length);
assert.equal(restored[0].id, mList[0].id);
assert.deepEqual(loadArenaMistakes(() => "{broken-json"), []);
const evilPayload = JSON.stringify([
  { id: "__proto__", track: "chars", prompt: "壞", codes: ["a"], displayCode: "A" },
  { id: "constructor", track: "chars", prompt: "壞", codes: ["a"], displayCode: "A" },
  { id: "char:好", track: "chars", prompt: "好", sourceChar: "好", codes: ["vd", "123", "abcdefghi", "vd"], displayCode: "VD", lastTyped: "vX!9999999", missCount: 5 },
  { id: "bad-track", track: "invalid", prompt: "壞", codes: ["a"], displayCode: "A" },
]);
const sanitized = loadArenaMistakes((k) => (k === ARENA_MISTAKES_KEY ? evilPayload : null));
assert.equal(sanitized.length, 1);
assert.equal(sanitized[0].id, "char:好");
assert.deepEqual(sanitized[0].codes, ["vd", "abcdefgh"]);
assert.equal(sanitized[0].lastTyped, "vx");
console.log("19. arena mistake review & revenge drill logic ok");

// 20. Weakness sync & weighting: missChars > wordbook, non-top-1000 chars via phraseTable, missRoots mixing & weighting, unified root IDs
{
  const makeRng = (seedStart) => {
    let s = seedStart >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 0x100000000;
    };
  };

  // 20a. High-miss char dominates over plain wordbook-only items in weak track
  const wbChars = ["的", "一", "是", "在", "不", "了", "有", "和"];
  const rngA = makeRng(42);
  let hotHits = 0;
  for (let i = 0; i < 200; i++) {
    const draw = drawNextArenaQuestion({
      id: 2000 + i,
      data: {
        roots,
        chars,
        reps,
        missChars: { 我: 6 },
        wordbook: wbChars,
        track: "weak",
      },
      isMobile: false,
      isBossUlt: false,
      rng: rngA,
    });
    if (draw.question.sourceChar === "我") hotHits++;
  }
  assert.ok(hotHits > 80, `high-miss char should dominate weak track (got ${hotHits}/200)`);

  // 20b. Non-top-1000 char resolves via phraseTable in weak track
  const topSet = new Set(chars.map((c) => c.c));
  assert.equal(topSet.has("尷"), false, "sanity: 尷 must be outside top-1000 CHARS");
  const extraPool = buildArenaPool({
    roots,
    chars,
    reps,
    missChars: { 尷: 3 },
    phraseTable: { 尷: "ahe" },
    track: "weak",
  });
  assert.ok(extraPool.weakChars.some((c) => c.c === "尷"), "weakChars must include resolved non-top-1000 char");
  const extraDraw = drawNextArenaQuestion({
    id: 2300,
    data: {
      roots,
      chars,
      reps,
      missChars: { 尷: 3 },
      phraseTable: { 尷: "ahe" },
      track: "weak",
    },
    isMobile: false,
    isBossUlt: false,
    rng: () => 0.1,
  });
  assert.equal(extraDraw.question.sourceChar, "尷");
  assert.equal(extraDraw.question.codes[0], "ahe");

  // 20c. Weak track with only missRoots emits purify root question with unified mistake ID
  const weakRootDraw = drawNextArenaQuestion({
    id: 2400,
    data: {
      roots,
      chars,
      reps,
      missChars: {},
      missRoots: { "d:日": 4 },
      wordbook: [],
      track: "weak",
    },
    isMobile: false,
    isBossUlt: false,
    rng: () => 0.2,
  });
  assert.equal(weakRootDraw.question.track, "weak");
  assert.equal(weakRootDraw.question.baseSkillTier, "purify");
  assert.equal(weakRootDraw.question.sourceRootKey, "d:日");
  assert.equal(mistakeMod.mistakeIdForQuestion(weakRootDraw.question), "root:d:日");
  const weakRootRevenge = mistakeMod.mistakeToRevengeQuestion(
    {
      id: "root:d:日",
      track: "weak",
      prompt: "日",
      sourceRootKey: "d:日",
      codes: ["d"],
      displayCode: "D",
      hintText: "太陽",
      isShort: false,
      isBossUlt: false,
      missCount: 2,
      lastReason: "wrong",
      lastAt: 1000,
      resolved: false,
    },
    2401,
    reps,
    { ddaTier: 2, isMobile: false },
  );
  assert.equal(weakRootRevenge.track, "roots");
  assert.equal(weakRootRevenge.baseSkillTier, "basic");
  assert.equal(weakRootRevenge.sourceRootKey, "d:日");

  // 20d. Roots track weights missRoots significantly higher than unmissed roots
  const rngR = makeRng(99);
  let missRootHits = 0;
  for (let i = 0; i < 200; i++) {
    const rd = drawNextArenaQuestion({
      id: 2500 + i,
      data: {
        roots,
        chars,
        reps,
        missRoots: { "x:又": 5 },
        track: "roots",
      },
      isMobile: false,
      isBossUlt: false,
      rng: rngR,
    });
    if (rd.question.sourceRootKey === "x:又") missRootHits++;
  }
  assert.ok(missRootHits > 110, `missed root should dominate roots track (got ${missRootHits}/200)`);
}
console.log("20. arena weakness sync, out-of-top resolution & miss weighting ok");

// 21. Issue 6E: rootFocus & shortFocus sub-filters and prefs persistence
{
  const realRootsMatch = rootSrc.match(/export const ROOTS: RootItem\[\] = (\[[\s\S]*?\]);/);
  assert.ok(realRootsMatch, "Could not locate ROOTS in src/rootData.ts");
  const realRoots = new Function("return " + realRootsMatch[1])();

  const jiansuPool = buildArenaPool({ roots: realRoots, chars, reps, track: "roots", rootFocus: "簡速" });
  assert.equal(jiansuPool.roots.length, 24);
  assert.ok(jiansuPool.roots.every((r) => r.cat === "簡速"));

  const confPool = buildArenaPool({ roots: realRoots, chars, reps, track: "roots", rootFocus: "易混" });
  assert.ok(confPool.roots.length >= 20);
  const confDraw = drawNextArenaQuestion({
    id: 2600,
    data: { roots: realRoots, chars, reps, track: "roots", rootFocus: "易混" },
    isMobile: false,
    isBossUlt: false,
    rng: () => 0.1,
  });
  assert.ok(confDraw.question.sourceRootKey);

  const hardPool = buildArenaPool({ roots: realRoots, chars, reps, track: "roots", rootFocus: "硬背" });
  assert.ok(hardPool.roots.length > 0 && hardPool.roots.every((r) => r.cat === "硬背"));

  for (const sf of ["prefix", "firstLast", "memorize", "rootKnown"]) {
    const sp = buildArenaPool({ roots: realRoots, chars, reps, track: "short", shortFocus: sf, ddaTier: 3 });
    assert.ok(sp.chars.length > 0, `shortFocus ${sf} pool should be non-empty`);
    if (sf === "rootKnown") {
      assert.ok(sp.chars.every((c) => c.k.every((k) => k.length === 2)));
    }
  }
  const rkDraw = drawNextArenaQuestion({
    id: 2601,
    data: { roots: realRoots, chars, reps, track: "short", shortFocus: "rootKnown", ddaTier: 3 },
    isMobile: false,
    isBossUlt: false,
    rng: () => 0.0,
  });
  assert.equal(rkDraw.question.subLabel, "字根既會");

  const focusPrefs = loadArenaPrefs((k) => {
    if (k === mod.ARENA_ROOT_FOCUS_KEY) return "簡速";
    if (k === mod.ARENA_SHORT_FOCUS_KEY) return "firstLast";
    return null;
  });
  assert.equal(focusPrefs.rootFocus, "簡速");
  assert.equal(focusPrefs.shortFocus, "firstLast");

  const savedMap = new Map();
  mod.saveArenaPref((k, v) => savedMap.set(k, v), mod.ARENA_ROOT_FOCUS_KEY, "易混");
  mod.saveArenaPref((k, v) => savedMap.set(k, v), mod.ARENA_SHORT_FOCUS_KEY, "rootKnown");
  const reloadedFocus = loadArenaPrefs((k) => savedMap.get(k) ?? null);
  assert.equal(reloadedFocus.rootFocus, "易混");
  assert.equal(reloadedFocus.shortFocus, "rootKnown");
}
console.log("21. rootFocus & shortFocus sub-filters & prefs ok");

// 22. Gameplay deepening: raid wave cadence, 4 class passives, fever awakening, relic stacking
{
  const {
    claimArenaRelic,
    drawRelicChoices,
    getEffectiveCritWindowMs,
    ARENA_RELICS,
  } = mod;

  // 22a. Raid track wave cadence: mob (0) -> elite short (3) -> 3-step boss with phrase step 2
  const mobDraw = drawNextArenaQuestion({
    id: 3001,
    data: { roots, chars, reps, phraseTable: liuTable, track: "raid" },
    isMobile: false,
    isBossUlt: false,
    raidStep: 0,
    rng: () => 0.1,
  });
  assert.equal(mobDraw.question.track, "raid");
  assert.equal(mobDraw.question.raidRole, "mob");
  assert.equal(Boolean(mobDraw.question.isElite), false);

  const eliteDraw = drawNextArenaQuestion({
    id: 3002,
    data: { roots, chars, reps, phraseTable: liuTable, track: "raid" },
    isMobile: false,
    isBossUlt: false,
    raidStep: 3,
    rng: () => 0.1,
  });
  assert.equal(eliteDraw.question.track, "raid");
  assert.equal(eliteDraw.question.isElite, true);
  assert.equal(eliteDraw.question.raidRole, "elite");
  assert.equal(eliteDraw.question.baseSkillTier, "iaido");

  const raidBossStep2 = drawNextArenaQuestion({
    id: 3003,
    data: { roots, chars, reps, phraseTable: liuTable, track: "raid" },
    isMobile: false,
    isBossUlt: true,
    bossHp: 2,
    bossMaxHp: 3,
    rng: () => 0.1,
  });
  assert.equal(raidBossStep2.question.isBossUlt, true);
  assert.equal(raidBossStep2.question.bossStep, 2);
  assert.equal(raidBossStep2.question.raidRole, "boss-phrase");
  assert.ok((raidBossStep2.question.phraseChars?.length ?? 0) >= 2);
  const rbFirst = resolveArenaAnswer(
    { ...createArenaState({ track: "raid" }), bossActive: true, bossHp: 2, bossMaxHp: 3 },
    raidBossStep2.question,
    raidBossStep2.question.codes[0],
    1000,
  );
  assert.equal(rbFirst.phraseCompleted, false);
  assert.equal(rbFirst.state.bossHp, 2, "mid-phrase boss step should charge before breaking shield");
  const rbSecond = resolveArenaAnswer(
    rbFirst.state,
    rbFirst.nextQuestion,
    rbFirst.nextQuestion.codes[0],
    1000,
  );
  assert.equal(rbSecond.bossHit?.remainingHp, 1);

  // 22b. Knight passive: 8 combo shield blocks heart loss & preserves half combo
  let kn = createArenaState({ skin: "fantasy", heroClass: "knight", track: "chars", ruleMode: "arcade" });
  for (let i = 0; i < 8; i++) {
    kn = resolveArenaAnswer(kn, charDraw.question, charDraw.question.codes[0], 1000).state;
  }
  assert.equal(kn.shieldCharges, 1);
  const knBlocked = resolveArenaAnswer(kn, charDraw.question, "bad", 1000);
  assert.equal(knBlocked.shieldBlocked, true);
  assert.equal(knBlocked.state.hearts, 3);
  assert.equal(knBlocked.state.shieldCharges, 0);
  assert.equal(knBlocked.state.combo, 4);

  // 22c. Mage passive: every 2nd crit triggers Arcane Double Burst (+35% kills, +1 ult charge)
  let mg = createArenaState({ skin: "fantasy", heroClass: "mage", track: "chars", ruleMode: "arcade" });
  const mg1 = resolveArenaAnswer(mg, charDraw.question, charDraw.question.codes[0], 1000);
  assert.equal(mg1.extraBurst, false);
  assert.equal(mg1.state.classCounter, 1);
  const mg2 = resolveArenaAnswer(mg1.state, charDraw.question, charDraw.question.codes[0], 1000);
  assert.equal(mg2.extraBurst, true);
  assert.equal(mg2.state.classCounter, 0);
  assert.ok(mg2.killsGained > mg1.killsGained, "mage double burst should deal bonus kills");
  assert.equal(mg2.state.ultCharge, 3, "mage double burst should grant +1 extra ult charge");

  // 22d. Barbarian passive: combo ramp + low-HP enrage multiplier
  const bbLow = { ...createArenaState({ skin: "fantasy", heroClass: "barbarian", track: "chars", ruleMode: "arcade" }), hearts: 1, combo: 10 };
  const bbRes = resolveArenaAnswer(bbLow, charDraw.question, charDraw.question.codes[0], 1000);
  assert.ok(bbRes.killsGained >= 34, `expected barbarian enraged kills >=34, got ${bbRes.killsGained}`);
  assert.match(bbRes.passiveTriggered ?? "", /血怒狂擊/);

  // 22e. Rogue passive: +35% crit window and 3rd crit shadow strike
  const rogueCritWin = getEffectiveCritWindowMs(2000, 5000, { skin: "fantasy", heroClass: "rogue" });
  assert.equal(rogueCritWin, 2700);
  let rg = createArenaState({ skin: "fantasy", heroClass: "rogue", track: "chars", ruleMode: "arcade" });
  const rg1 = resolveArenaAnswer(rg, charDraw.question, charDraw.question.codes[0], 1000);
  const rg2 = resolveArenaAnswer(rg1.state, charDraw.question, charDraw.question.codes[0], 1000);
  const rg3 = resolveArenaAnswer(rg2.state, charDraw.question, charDraw.question.codes[0], 1000);
  assert.equal(rg3.extraBurst, true);
  assert.match(rg3.passiveTriggered ?? "", /影襲追擊/);

  // 22f. Fever Awakening at 15 combo (×1.35 kills) and clears on unshielded miss
  let fv = { ...createArenaState({ skin: "fantasy", track: "chars", ruleMode: "arcade" }), combo: 14 };
  const fvRes = resolveArenaAnswer(fv, charDraw.question, charDraw.question.codes[0], 1000);
  assert.equal(fvRes.feverTriggered, true);
  assert.equal(fvRes.state.feverActive, true);
  assert.equal(fvRes.killsGained, Math.round(24 * ARENA_TUNING.FEVER_KILL_MULT));
  const fvMiss = resolveArenaAnswer(fvRes.state, charDraw.question, "bad", 1000);
  assert.equal(fvMiss.state.feverActive, false);

  // 22g. Relics: draw 3 unique, claim boss_breaker (crit deals 2 boss dmg), aegis_shield, life_chalice, crit_window
  assert.equal(ARENA_RELICS.length, 8);
  const draft = drawRelicChoices({}, () => 0.2);
  assert.equal(draft.length, 3);
  assert.equal(new Set(draft).size, 3);
  let relState = { ...createArenaState({ skin: "fantasy", track: "chars" }), bossActive: true, bossHp: 3, bossMaxHp: 3, ultCharge: 10 };
  relState = claimArenaRelic(relState, "boss_breaker").state;
  const hammerHit = resolveArenaAnswer(relState, bossDraw.question, bossDraw.question.codes[0], 1000);
  assert.deepEqual(hammerHit.bossHit, { remainingHp: 1, maxHp: 3, damage: 2 });

  relState = claimArenaRelic(relState, "aegis_shield").state;
  assert.equal(relState.shieldCharges, 1);
  relState = claimArenaRelic(relState, "life_chalice").state;
  assert.equal(relState.maxHearts, 4);
  assert.equal(relState.hearts, 4);
  relState = claimArenaRelic(relState, "crit_window").state;
  assert.equal(
    getEffectiveCritWindowMs(2000, 5500, { skin: "fantasy", heroClass: "knight", relics: relState.relics }),
    2400,
  );
}
console.log("22. raid waves, 4 class passives, fever awakening & relic stacking ok");

// 23. 3-stage categorized boss pools, canonical key dedup & cross-boss anti-repeat
{
  const {
    ARENA_BOSS_RECENT_KEY,
    ARENA_BOSS_RECENT_LIMIT,
    loadArenaBossRecent,
    pushArenaBossRecent,
    saveArenaBossRecent,
  } = mod;

  // 23a. chars track: Stage 1 (weak/common) -> Stage 2 (advanced) -> Stage 3 (hard BOSS_CHAR without 麤/龘)
  const weakData = {
    roots,
    chars,
    reps,
    phraseTable: liuTable,
    missChars: { 我: 3 },
    wordbook: ["國"],
    ddaTier: 2,
    track: "chars",
  };
  const c1Weak = drawNextArenaQuestion({ id: 4001, data: weakData, isMobile: false, isBossUlt: true, bossHp: 3, bossMaxHp: 3, rng: () => 0.1 });
  assert.equal(c1Weak.question.bossStep, 1);
  assert.equal(c1Weak.question.bossCategory, "weak");
  const c2 = drawNextArenaQuestion({ id: 4002, data: weakData, isMobile: false, isBossUlt: true, bossHp: 2, bossMaxHp: 3, rng: () => 0.2 });
  assert.equal(c2.question.bossStep, 2);
  assert.equal(c2.question.bossCategory, "advanced");
  assert.ok(!["我", "國"].includes(c2.question.prompt), "Stage 2 must not be hijacked by small weakChars");
  const c3 = drawNextArenaQuestion({ id: 4003, data: weakData, isMobile: false, isBossUlt: true, bossHp: 1, bossMaxHp: 3, rng: () => 0.3 });
  assert.equal(c3.question.bossStep, 3);
  assert.equal(c3.question.bossCategory, "hard");
  assert.ok(bossCharSet.has(c3.question.prompt), `Stage 3 expected BOSS_CHAR, got ${c3.question.prompt}`);
  assert.ok(c3.question.prompt !== "麤" && c3.question.prompt !== "龘");
  assert.ok(!["我", "國"].includes(c3.question.prompt), "Stage 3 must not be hijacked by small weakChars");

  // Once both weak chars are in recentBossKeys, Stage 1 falls back to common dramatic pool instead of repeating
  const c1Fallback = drawNextArenaQuestion({
    id: 4004,
    data: weakData,
    isMobile: false,
    isBossUlt: true,
    bossHp: 3,
    bossMaxHp: 3,
    recentBossKeys: ["boss:我", "boss:國"],
    rng: () => 0.1,
  });
  assert.equal(c1Fallback.question.bossCategory, "common");
  assert.ok(!["我", "國"].includes(c1Fallback.question.prompt));

  // 23b. raid track: Stage 1 (weak/common) -> Stage 2 (2-char phrase) -> Stage 3 (hard)
  const raidData = { ...weakData, track: "raid" };
  const r1 = drawNextArenaQuestion({ id: 4011, data: raidData, isMobile: false, isBossUlt: true, bossHp: 3, bossMaxHp: 3, rng: () => 0.8 });
  assert.equal(r1.question.bossCategory, "common");
  const r2 = drawNextArenaQuestion({ id: 4012, data: raidData, isMobile: false, isBossUlt: true, bossHp: 2, bossMaxHp: 3, rng: () => 0.2 });
  assert.equal(r2.question.bossCategory, "phrase");
  assert.equal(r2.question.phraseChars?.length, 2);
  const r3 = drawNextArenaQuestion({ id: 4013, data: raidData, isMobile: false, isBossUlt: true, bossHp: 1, bossMaxHp: 3, rng: () => 0.4 });
  assert.equal(r3.question.bossCategory, "hard");
  assert.ok(bossCharSet.has(r3.question.prompt));

  // 23c. short track: Stage 1 (short) -> Stage 2 (short) -> Stage 3 (hard)
  const shortData = { ...weakData, track: "short" };
  const s1b = drawNextArenaQuestion({ id: 4021, data: shortData, isMobile: false, isBossUlt: true, bossHp: 3, bossMaxHp: 3, rng: () => 0.2 });
  assert.equal(s1b.question.bossCategory, "short");
  assert.equal(s1b.question.isShort, true);
  const s2b = drawNextArenaQuestion({ id: 4022, data: shortData, isMobile: false, isBossUlt: true, bossHp: 2, bossMaxHp: 3, rng: () => 0.3 });
  assert.equal(s2b.question.bossCategory, "short");
  assert.equal(s2b.question.isShort, true);
  const s3b = drawNextArenaQuestion({ id: 4023, data: shortData, isMobile: false, isBossUlt: true, bossHp: 1, bossMaxHp: 3, rng: () => 0.5 });
  assert.equal(s3b.question.bossCategory, "hard");
  assert.ok(bossCharSet.has(s3b.question.prompt));

  // 23d. phrases track: Stage 1 (2-char phrase) -> Stage 2 (2-char phrase) -> Stage 3 (3-4 char idiom finisher)
  const phraseData = { ...weakData, track: "phrases" };
  const p1 = drawNextArenaQuestion({ id: 4031, data: phraseData, isMobile: false, isBossUlt: true, bossHp: 3, bossMaxHp: 3, rng: () => 0.1 });
  assert.equal(p1.question.bossCategory, "phrase");
  assert.equal(p1.question.phraseChars?.length, 2);
  const p2 = drawNextArenaQuestion({ id: 4032, data: phraseData, isMobile: false, isBossUlt: true, bossHp: 2, bossMaxHp: 3, rng: () => 0.2 });
  assert.equal(p2.question.bossCategory, "phrase");
  assert.equal(p2.question.phraseChars?.length, 2);
  const p3 = drawNextArenaQuestion({ id: 4033, data: phraseData, isMobile: false, isBossUlt: true, bossHp: 1, bossMaxHp: 3, rng: () => 0.2 });
  assert.equal(p3.question.bossCategory, "idiom");
  assert.ok((p3.question.phraseChars?.length ?? 0) >= 3, "Stage 3 phrases boss should be 3-4 char idiom/phrase");

  let pFinState = { ...createArenaState({ track: "phrases", ruleMode: "arcade" }), bossActive: true, bossHp: 1, bossMaxHp: 3, ultCharge: 10 };
  let pCur = p3.question;
  let lastRes = null;
  for (let i = 0; i < p3.question.phraseChars.length; i++) {
    lastRes = resolveArenaAnswer(pFinState, pCur, pCur.codes[0], 1000);
    pFinState = lastRes.state;
    if (i < p3.question.phraseChars.length - 1) {
      assert.equal(lastRes.phraseCompleted, false);
      assert.match(lastRes.nextQuestion?.subLabel ?? "", /成語蓄力/);
      pCur = lastRes.nextQuestion;
    }
  }
  assert.equal(lastRes.isUlt, true);
  assert.equal(lastRes.state.flags, 1);
  assert.equal(lastRes.relicDraft?.length, 3);

  // 23e. Canonical recent-key prefix deduplication
  const twoChars = chars.filter((c) => c.c === "我" || c.c === "國");
  assert.equal(twoChars.length, 2);
  for (const blocked of ["boss:我", "raid:我", "elite:我", "weak:我"]) {
    const picked = drawNextArenaQuestion({
      id: 4040,
      data: { roots, chars: twoChars, reps, track: "chars" },
      isMobile: false,
      isBossUlt: false,
      recentKeys: [blocked],
      rng: () => 0.0,
    }).question;
    assert.equal(picked.prompt, "國", `canonical dedup should exclude 我 when recentKeys has ${blocked}`);
  }
  const twoPhrases = buildArenaPool({ roots, chars, reps, phraseTable: liuTable, track: "phrases" }).bossTwoCharPhrases.slice(0, 2);
  assert.equal(twoPhrases.length, 2);
  const fullPoolPhrases = buildArenaPool({ roots, chars, reps, phraseTable: liuTable, track: "phrases" }).bossTwoCharPhrases;
  const blockedPhrase = fullPoolPhrases[0].text;
  const pickedPhrase = drawNextArenaQuestion({
    id: 4041,
    data: { roots, chars, reps, phraseTable: liuTable, track: "phrases" },
    isMobile: false,
    isBossUlt: true,
    bossHp: 2,
    bossMaxHp: 3,
    recentKeys: [`boss-phrase:${blockedPhrase}`],
    rng: () => 0.0,
  }).question;
  assert.notEqual(pickedPhrase.phraseText, blockedPhrase, "canonical dedup should exclude boss-phrase:<text>");

  // 23f. 10 consecutive 3-HP bosses interleaved with 10 mobs each -> 30 unique boss prompts (0 repeats!)
  let seed = 1337;
  const nextRng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  let simRecent = [];
  let simBossRecent = [];
  const seenBossPrompts = new Set();
  for (let b = 0; b < 10; b++) {
    for (let m = 0; m < 10; m++) {
      const md = drawNextArenaQuestion({
        id: 5000 + b * 20 + m,
        data: weakData,
        isMobile: false,
        isBossUlt: false,
        recentKeys: simRecent,
        rng: nextRng,
      });
      simRecent = [md.key, ...simRecent.filter((k) => k !== md.key)].slice(0, 16);
    }
    for (const hp of [3, 2, 1]) {
      const bd = drawNextArenaQuestion({
        id: 6000 + b * 10 + (3 - hp),
        data: weakData,
        isMobile: false,
        isBossUlt: true,
        bossHp: hp,
        bossMaxHp: 3,
        recentKeys: simRecent,
        recentBossKeys: simBossRecent,
        rng: nextRng,
      });
      assert.equal(seenBossPrompts.has(bd.question.prompt), false, `duplicate boss prompt across 10 bosses: ${bd.question.prompt}`);
      seenBossPrompts.add(bd.question.prompt);
      simRecent = [bd.key, ...simRecent.filter((k) => k !== bd.key)].slice(0, 16);
      simBossRecent = pushArenaBossRecent(simBossRecent, bd.key);
    }
  }
  assert.equal(seenBossPrompts.size, 30);

  // 23g. Persistence safety (dedup, 30-item cap, corrupt JSON)
  const store = new Map();
  let list = [];
  for (let i = 0; i < 40; i++) list = pushArenaBossRecent(list, `boss:字${i}`);
  list = pushArenaBossRecent(list, "boss:字39");
  assert.equal(list.length, ARENA_BOSS_RECENT_LIMIT);
  assert.equal(list[0], "boss:字39");
  assert.equal(new Set(list).size, ARENA_BOSS_RECENT_LIMIT);
  saveArenaBossRecent((k, v) => store.set(k, v), list);
  const loaded = loadArenaBossRecent((k) => store.get(k) ?? null);
  assert.deepEqual(loaded, list);
  assert.deepEqual(loadArenaBossRecent(() => "{not-json"), []);
  assert.deepEqual(loadArenaBossRecent(() => JSON.stringify(["ok", "", 123, "x".repeat(40), "ok"])), ["ok"]);
  assert.ok(store.has(ARENA_BOSS_RECENT_KEY));
}
console.log("23. 3-stage categorized boss pools, canonical dedup & cross-boss anti-repeat ok");

// 24. Smart auto-fire verdict & persistence
{
  const {
    ARENA_AUTOFIRE_KEY,
    ARENA_AUTOFIRE_DELAY_MS,
    evaluateArenaAutoFire,
    loadArenaAutoFire,
    saveArenaAutoFire,
  } = mod;
  assert.equal(ARENA_AUTOFIRE_DELAY_MS, 240);
  // Exact non-prefix code fires immediately
  assert.equal(evaluateArenaAutoFire({ codes: ["ix"], isShort: false }, "i"), "none");
  assert.equal(evaluateArenaAutoFire({ codes: ["ix"], isShort: false }, "ix"), "immediate");
  assert.equal(evaluateArenaAutoFire({ codes: ["ix"], isShort: false }, "IX "), "immediate");
  // Self-prefix overlap (e.g., 好: gz / gzj) delays on shorter code and fires immediately on full code
  assert.equal(evaluateArenaAutoFire({ codes: ["gz", "gzj"], isShort: false }, "gz"), "delayed");
  assert.equal(evaluateArenaAutoFire({ codes: ["gz", "gzj"], isShort: false }, "gzj"), "immediate");
  // Short-code track fires immediately even if a longer full code exists
  assert.equal(evaluateArenaAutoFire({ codes: ["d", "pdna"], isShort: true }, "d"), "immediate");
  // Select codes also match (non-prefix fires immediately; prefix overlap waits 240ms)
  assert.equal(evaluateArenaAutoFire({ codes: ["cd"], selectCodes: ["ab"], isShort: false }, "ab"), "immediate");
  assert.equal(evaluateArenaAutoFire({ codes: ["abx"], selectCodes: ["ab"], isShort: false }, "ab"), "delayed");
  // Persistence defaults & toggle round-trip
  const store = new Map();
  assert.equal(loadArenaAutoFire(() => null, true), true);
  assert.equal(loadArenaAutoFire(() => null, false), false);
  saveArenaAutoFire((k, v) => store.set(k, v), false);
  assert.equal(store.get(ARENA_AUTOFIRE_KEY), "0");
  assert.equal(loadArenaAutoFire((k) => store.get(k) ?? null, true), false);
  saveArenaAutoFire((k, v) => store.set(k, v), true);
  assert.equal(store.get(ARENA_AUTOFIRE_KEY), "1");
  assert.equal(loadArenaAutoFire((k) => store.get(k) ?? null, false), true);
}
console.log("24. smart auto-fire verdict & persistence ok");

console.log("ARENA LOGIC ALL OK");
