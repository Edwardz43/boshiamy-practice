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
  ARENA_TUNING,
  buildArenaPool,
  createArenaState,
  drawNextArenaQuestion,
  loadArenaPrefs,
  resolveArenaAnswer,
  resolveArenaSkip,
  resolveArenaTimeout,
} = mod;

// Extract a sample of real CHARS/ROOTS from App.tsx
const appSrc = fs.readFileSync(path.resolve("src/App.tsx"), "utf8");
const charsMatch = appSrc.match(/const CHARS: CharItem\[\] = (\[[^\n]+\]);/);
assert.ok(charsMatch, "Could not locate CHARS in src/App.tsx");
const chars = JSON.parse(charsMatch[1]);
const reps = { a: "人", b: "八", c: "七", d: "日", e: "一", i: "口", n: "十", x: "又" };
const roots = [
  { key: "e", glyph: "一", cat: "硬背", memo: "一橫" },
  { key: "d", glyph: "日", cat: "形", memo: "太陽" },
  { key: "x", glyph: "又", cat: "形", memo: "右手" },
];

// 1. All 4 tracks build non-empty pools
for (const track of ["roots", "chars", "short", "weak"]) {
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
  else assert.ok(pool.chars.length > 0, `chars empty for ${track}`);
}
console.log("1. pools ok");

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

// 3. 2-second critical window vs normal hit
let state = createArenaState({ skin: "mecha", track: "chars", ruleMode: "arcade" });
const charDraw = drawNextArenaQuestion({
  id: 1,
  data: { roots, chars, reps, track: "chars" },
  isMobile: false,
  isBossUlt: false,
  rng: () => 0.05,
});
const critRes = resolveArenaAnswer(state, charDraw.question, charDraw.question.codes[0], 1200);
assert.equal(critRes.ok, true);
assert.equal(critRes.isCrit, true);
assert.equal(critRes.killsGained, 24);
assert.equal(critRes.state.ultCharge, 1);

const normRes = resolveArenaAnswer(state, charDraw.question, charDraw.question.codes[0], 2600);
assert.equal(normRes.ok, true);
assert.equal(normRes.isCrit, false);
assert.equal(normRes.killsGained, 8);
console.log("3. 2s crit window ok");

// 4. Short-code double charge & kill bonus + gentle tip on full code
const shortDraw = drawNextArenaQuestion({
  id: 2,
  data: { roots, chars, reps, track: "short" },
  isMobile: false,
  isBossUlt: false,
  rng: () => 0.0, // picks first short char ("的", k: ["d", "pdna"])
});
assert.equal(shortDraw.question.isShort, true);
const sc = shortDraw.question.shortCodes[0];
const fullCode = shortDraw.question.codes.find((c) => c.length >= 3);
assert.ok(sc && fullCode, "expected both short and full code");

const shortHit = resolveArenaAnswer(state, shortDraw.question, sc, 900);
assert.equal(shortHit.usedShort, true);
assert.equal(shortHit.killsGained, 30);
assert.equal(shortHit.state.ultCharge, 2);

const fullHit = resolveArenaAnswer(state, shortDraw.question, fullCode, 900);
assert.equal(fullHit.ok, true);
assert.equal(fullHit.usedFullOnShort, true);
assert.equal(fullHit.killsGained, 24);
assert.equal(fullHit.state.ultCharge, 1);
assert.match(fullHit.state.lastFeedback, /簡碼/);
console.log("4. short-code bonus ok");

// 5. Reaching 10 ult charge spawns Boss Ultimate question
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
console.log("5. boss spawn at 10 ok");

// 6. Boss Ultimate hit defeats boss, awards flag, grants 45-60 kills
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
assert.equal(ultCrit.killsGained, 60);
assert.equal(ultCrit.state.bossActive, false);
assert.equal(ultCrit.state.ultCharge, 0);
assert.equal(ultCrit.state.flags, 1);

const ultNorm = resolveArenaAnswer(s, bossDraw.question, bossDraw.question.codes[0], 4500);
assert.equal(ultNorm.killsGained, 45);
console.log("6. boss ult clear ok");

// 7. Boss Ultimate miss / timeout / skip = ZERO heart loss & keep half gauge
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
console.log("7. boss zero-penalty ok");

// 8. Arcade loses hearts to gameover; Zen never loses hearts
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
console.log("8. arcade vs zen rules ok");

// 9. Prefs sanitization & Fantasy hero class defaults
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

const badHeroPrefs = loadArenaPrefs((k) => {
  if (k.includes("hero")) return "paladin";
  return null;
});
assert.deepEqual(badHeroPrefs, { skin: "fantasy", heroClass: "knight", track: "chars", ruleMode: "arcade" });
assert.equal(mod.FANTASY_HEROES.length, 4);
assert.equal(mod.isFantasyHeroClass("rogue"), true);
assert.equal(mod.isFantasyHeroClass("unknown"), false);
console.log("9. prefs & fantasy hero classes ok");

console.log("ARENA LOGIC ALL OK");
