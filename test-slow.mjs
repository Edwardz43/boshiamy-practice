// Run: node test-slow.mjs (bundles src/slowLogic.ts with esbuild)
import assert from "node:assert/strict";
import { build } from "esbuild";

const res = await build({
  entryPoints: ["src/slowLogic.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const code = res.outputFiles[0].text;
const mod = await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));

const {
  emptySlowStats,
  sanitizeSlowStats,
  mergeSlowStats,
  recordSlowSample,
  topSlowChars,
  computeSlowKeyLevels,
  SLOW_THRESHOLD_MS,
} = mod;

// 1. Slow EMA & threshold recording
let stats = emptySlowStats();
stats = recordSlowSample(stats, { kind: "char", key: "國", ms: 3400, ok: true, primaryCode: "ohe" });
assert.ok(stats.chars["國"]);
assert.equal(stats.chars["國"].slowCount, 1);
assert.equal(stats.chars["國"].emaMs, 3400);
assert.ok(stats.roots["key:o"] && stats.roots["key:h"] && stats.roots["key:e"], "should attribute keys");

// 2. Graduation on fast streak (< 1800ms twice + samples >= 3)
stats = recordSlowSample(stats, { kind: "char", key: "國", ms: 1200, ok: true, primaryCode: "ohe" });
assert.equal(stats.chars["國"].slowCount, 1, "first fast hit keeps slowCount");
stats = recordSlowSample(stats, { kind: "char", key: "國", ms: 900, ok: true, primaryCode: "ohe" });
assert.equal(stats.chars["國"], undefined, "2 fast hits drop slowCount to 0 & graduate once ema < 2000 & samples >= 3");

// 3. Ranking Top 10 & key glow levels
stats = recordSlowSample(stats, { kind: "char", key: "龍", ms: 4200, ok: true, primaryCode: "akp" });
stats = recordSlowSample(stats, { kind: "char", key: "龍", ms: 3900, ok: true, primaryCode: "akp" });
stats = recordSlowSample(stats, { kind: "char", key: "龍", ms: 3600, ok: true, primaryCode: "akp" });
stats = recordSlowSample(stats, { kind: "char", key: "風", ms: SLOW_THRESHOLD_MS + 100, ok: true, primaryCode: "rca" });
const ranked = topSlowChars(stats, 10);
assert.equal(ranked[0].char, "龍");
assert.equal(ranked[1].char, "風");

const keyLevels = computeSlowKeyLevels(stats, { "z:乙": 5, "q:田": 2 });
assert.equal(keyLevels["a"], 2, "key a should be level 2 from 3 slow hits");
assert.equal(keyLevels["z"], 2, "key z should be level 2 from missRoots >= 4");
assert.equal(keyLevels["q"], 1, "key q should be level 1 from missRoots >= 2");

// 4. Prototype pollution guard
const dirty = JSON.parse('{"chars":{"__proto__":{"emaMs":5000,"slowCount":9,"samples":9},"constructor":{"emaMs":5000,"slowCount":9,"samples":9},"體":{"emaMs":3100,"slowCount":2,"samples":2}},"roots":{"prototype":{"emaMs":4000,"slowCount":3,"samples":3}}}');
const clean = sanitizeSlowStats(dirty);
assert.equal(Object.prototype.hasOwnProperty.call(clean.chars, "__proto__"), false);
assert.equal(Object.prototype.hasOwnProperty.call(clean.chars, "constructor"), false);
assert.equal(Object.prototype.hasOwnProperty.call(clean.roots, "prototype"), false);
assert.equal(clean.chars["體"].slowCount, 2);

// 5. Idempotent merge
const mergedOnce = mergeSlowStats(stats, clean);
const mergedTwice = mergeSlowStats(mergedOnce, clean);
assert.deepEqual(mergedTwice, mergedOnce, "mergeSlowStats must be idempotent");
assert.ok(mergedOnce.chars["龍"] && mergedOnce.chars["體"]);

console.log("SLOW LOGIC ALL OK");
