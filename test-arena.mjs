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

const mod = await import(outFile + "?t=" + Date.now());
const {
  ARENA_SKILL_TIERS,
  ARENA_TRACKS,
  ARENA_TUNING,
  buildArenaPool,
  createArenaState,
  drawNextArenaQuestion,
  loadArenaPrefs,
  resolveArenaAnswer,
  resolveArenaSkip,
  resolveArenaTimeout,
} = mod;

// Extract real CHARS from App.tsx and load real liu-table.json
const appSrc = fs.readFileSync(path.resolve("src/App.tsx"), "utf8");
const charsMatch = appSrc.match(/const CHARS: CharItem\[\] = (\[[^\n]+\]);/);
assert.ok(charsMatch, "Could not locate CHARS in src/App.tsx");
const chars = JSON.parse(charsMatch[1]);
const liuTable = JSON.parse(fs.readFileSync(path.resolve("public/liu-table.json"), "utf8"));
const reps = { a: "人", b: "八", c: "七", d: "日", e: "一", i: "口", n: "十", x: "又" };
const roots = [
  { key: "e", glyph: "一", cat: "硬背", memo: "一橫" },
  { key: "d", glyph: "日", cat: "形", memo: "太陽" },
  { key: "x", glyph: "又", cat: "形", memo: "右手" },
];

// 1. All 5 tracks build non-empty pools (fallback phrases & full liu-table phrases)
assert.equal(ARENA_TRACKS.length, 5);
for (const track of ["roots", "chars", "short", "phrases", "weak"]) {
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
console.log("1. all 5 pools ok (fallback + liu-table phrases:", fullPhrasePool.phrases.length, ")");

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
const state = createArenaState({ skin: "mecha", track: "chars", ruleMode: "arcade" });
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

// 8. Reaching 10 ult charge spawns Boss Ultimate question
let s = createArenaState({ skin: "fantasy", track: "chars", ruleMode: "arcade" });
let spawned = false;
for (let i = 0; i < ARENA_TUNING.ULT_TARGET; i++) {
  const res = resolveArenaAnswer(s, charDraw.question, charDraw.question.codes[0], 1000);
  s = res.state;
  if (res.bossSpawned) spawned = true;
}
assert.equal(spawned, true, "boss should spawn at 10 ult charge");
assert.equal(s.bossActive, true);
assert.equal(s.ultCharge, 10);
console.log("8. boss spawn at 10 ok");

// 9. Boss Ultimate hit defeats boss, awards flag, grants 50-75 kills
const bossDraw = drawNextArenaQuestion({
  id: 99,
  data: { roots, chars, reps, track: "chars" },
  isMobile: false,
  isBossUlt: true,
  rng: () => 0.1,
});
assert.equal(bossDraw.question.isBossUlt, true);
assert.equal(bossDraw.question.timeLimitMs, ARENA_TUNING.BOSS_TIME_DESKTOP_MS);

const ultCrit = resolveArenaAnswer(s, bossDraw.question, bossDraw.question.codes[0], 1500);
assert.equal(ultCrit.ok, true);
assert.equal(ultCrit.isUlt, true);
assert.equal(ultCrit.killsGained, 75);
assert.equal(ultCrit.state.bossActive, false);
assert.equal(ultCrit.state.ultCharge, 0);
assert.equal(ultCrit.state.flags, 1);

const ultNorm = resolveArenaAnswer(s, bossDraw.question, bossDraw.question.codes[0], 4500);
assert.equal(ultNorm.killsGained, 50);
console.log("9. boss ult clear ok");

// 10. Boss Ultimate miss / timeout / skip = ZERO heart loss & keep half gauge
const missBoss = resolveArenaAnswer(s, bossDraw.question, "zzzz", 2000);
assert.equal(missBoss.state.hearts, 3);
assert.equal(missBoss.state.bossActive, false);
assert.equal(missBoss.state.ultCharge, 5);

const toBoss = resolveArenaTimeout(s, bossDraw.question);
assert.equal(toBoss.state.hearts, 3);
assert.equal(toBoss.state.ultCharge, 5);

const skipBoss = resolveArenaSkip(s, bossDraw.question);
assert.equal(skipBoss.state.hearts, 3);
assert.equal(skipBoss.state.ultCharge, 5);
console.log("10. boss zero-penalty ok");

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
assert.deepEqual(prefs, { skin: "mecha", heroClass: "mage", track: "chars", ruleMode: "zen" });

const phrasePrefs = loadArenaPrefs((k) => (k.includes("track") ? "phrases" : null));
assert.equal(phrasePrefs.track, "phrases");

const badHeroPrefs = loadArenaPrefs((k) => {
  if (k.includes("hero")) return "paladin";
  return null;
});
assert.deepEqual(badHeroPrefs, { skin: "fantasy", heroClass: "knight", track: "chars", ruleMode: "arcade" });
assert.equal(mod.FANTASY_HEROES.length, 4);
assert.equal(mod.isFantasyHeroClass("rogue"), true);
assert.equal(mod.isFantasyHeroClass("unknown"), false);
console.log("12. prefs & fantasy hero classes ok");

console.log("ARENA LOGIC ALL OK");
