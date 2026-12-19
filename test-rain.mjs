// Run: node test-rain.mjs
import { build } from "esbuild";
import assert from "node:assert/strict";

await Promise.all([
  build({
    entryPoints: ["src/rainLogic.ts"],
    bundle: true,
    format: "esm",
    outfile: "/tmp/rainLogic.mjs",
    logLevel: "error",
  }),
  build({
    entryPoints: ["src/historyLogic.ts"],
    bundle: true,
    format: "esm",
    outfile: "/tmp/historyLogicRain.mjs",
    logLevel: "error",
  }),
]);

const R = await import("/tmp/rainLogic.mjs");
const H = await import("/tmp/historyLogicRain.mjs");

// 1. Wave, speed, spawn interval, and combo scoring
assert.equal(R.getWaveForHits(0), 1);
assert.equal(R.getWaveForHits(9), 1);
assert.equal(R.getWaveForHits(10), 2);
assert.equal(R.getWaveForHits(25), 3);

assert.ok(R.getWaveSpeedMult(5) > R.getWaveSpeedMult(1));
assert.equal(R.getWaveSpeedMult(50), 2.15, "wave speed multiplier capped at 2.15");

const deskInt1 = R.getSpawnIntervalMs("normal", 1, false);
const deskInt5 = R.getSpawnIntervalMs("normal", 5, false);
const mobInt1 = R.getSpawnIntervalMs("normal", 1, true);
assert.ok(deskInt5 < deskInt1, "higher waves spawn faster");
assert.ok(mobInt1 > deskInt1, "mobile spawns slower");

const normSpd = R.getDropSpeed("normal", 1, "normal", false);
const shortSpd = R.getDropSpeed("normal", 1, "short", false);
const mobSpd = R.getDropSpeed("normal", 1, "normal", true);
assert.ok(shortSpd > normSpd, "short-code meteors drop faster");
assert.ok(mobSpd < normSpd, "mobile drops slower");

assert.equal(R.calculateHitPoints("normal", 1), 10);
assert.equal(R.calculateHitPoints("normal", 5), 15);
assert.equal(R.calculateHitPoints("short", 15), 50);
assert.equal(R.calculateHitPoints("weak", 30), 50);

// 2. Lane picking avoids lastLane and top-occupied lanes
const sampleDrops = [
  { id: 1, ch: "一", codes: ["e"], altCodes: [], displayCode: "e", kind: "normal", lane: 0, y: 10, speed: 9, spawnedAt: 0 },
  { id: 2, ch: "二", codes: ["ee"], altCodes: [], displayCode: "ee", kind: "normal", lane: 2, y: 5, speed: 9, spawnedAt: 0 },
];
for (let i = 0; i < 20; i++) {
  const lane = R.pickLane(sampleDrops, 1, () => (i % 10) / 10);
  assert.ok(lane === 3 || lane === 4, `expected open lane 3 or 4, got ${lane}`);
}

// 3. Pools & non-duplicate spawn (normal, short, weak)
const chars = [
  { c: "的", r: 1, k: ["d", "dv"], a: ["dvv"] },
  { c: "是", r: 2, k: ["j", "jve"] },
  { c: "我", r: 3, k: ["qm", "qmo"] },
  { c: "國", r: 10, k: ["wgm"] },
  { c: "學", r: 20, k: ["ekc"] },
];
const pools = R.buildRainPools(chars, "normal", { 學: 2 }, ["國"]);
assert.equal(pools.normalPool.length, 5);
assert.equal(pools.shortPool.length, 3);
assert.equal(pools.weakPool.length, 2);

const weakDrop = R.spawnRainDrop({
  id: 10,
  pools,
  drops: [],
  diff: "normal",
  wave: 1,
  lives: 2, // hurt -> weakChance 0.28
  isMobile: false,
  lastLane: null,
  now: 1000,
  rand: () => 0.1,
});
assert.ok(weakDrop);
assert.equal(weakDrop.kind, "weak");
assert.ok(weakDrop.ch === "國" || weakDrop.ch === "學");

const shortDrop = R.spawnRainDrop({
  id: 11,
  pools,
  drops: [weakDrop],
  diff: "normal",
  wave: 1,
  lives: 3, // full -> weakChance 0.15
  isMobile: false,
  lastLane: weakDrop.lane,
  now: 1000,
  rand: () => 0.2,
});
assert.ok(shortDrop);
assert.equal(shortDrop.kind, "short");
assert.notEqual(shortDrop.ch, weakDrop.ch);
assert.notEqual(shortDrop.lane, weakDrop.lane);
assert.ok(shortDrop.displayCode.length <= 2);

// 4. advanceRainDrops clamps dtMs <= 100 and splits landed drops
const fallDrops = [
  { id: 1, ch: "甲", codes: ["ab"], altCodes: [], displayCode: "ab", kind: "normal", lane: 0, y: 50, speed: 10, spawnedAt: 0 },
  { id: 2, ch: "乙", codes: ["ab"], altCodes: [], displayCode: "ab", kind: "normal", lane: 1, y: 99.5, speed: 10, spawnedAt: 0 },
];
const adv = R.advanceRainDrops(fallDrops, 5000); // clamped to 100ms -> +1.0%
assert.equal(adv.remaining.length, 1);
assert.equal(adv.remaining[0].ch, "甲");
assert.equal(adv.remaining[0].y, 51);
assert.equal(adv.landed.length, 1);
assert.equal(adv.landed[0].ch, "乙");

// 5. findMatchingDrops prefix lock & resolveRainShot hits lowest match
const dupDrops = [
  { id: 1, ch: "高", codes: ["ab", "abc"], altCodes: [], displayCode: "ab", kind: "normal", lane: 0, y: 20, speed: 10, spawnedAt: 0 },
  { id: 2, ch: "低", codes: ["ab", "abd"], altCodes: [], displayCode: "ab", kind: "normal", lane: 1, y: 75, speed: 10, spawnedAt: 0 },
  { id: 3, ch: "別", codes: ["xy"], altCodes: [], displayCode: "xy", kind: "normal", lane: 2, y: 80, speed: 10, spawnedAt: 0 },
];
const mPrefix = R.findMatchingDrops(dupDrops, "a");
assert.equal(mPrefix.prefixIds.size, 2);
assert.equal(mPrefix.exactIds.size, 0);
assert.equal(mPrefix.lockedId, 2);

const mExact = R.findMatchingDrops(dupDrops, "AB");
assert.equal(mExact.exactIds.size, 2);
assert.equal(mExact.lockedId, 2);

const missShot = R.resolveRainShot(dupDrops, "zz");
assert.equal(missShot.hit, null);
assert.equal(missShot.remaining.length, 3);

const hitShot = R.resolveRainShot(dupDrops, "ab");
assert.ok(hitShot.hit);
assert.equal(hitShot.hit.id, 2, "must hit lowest matching drop");
assert.equal(hitShot.remaining.length, 2);

assert.equal(R.pickPriorityHintDrop(dupDrops, 1)?.id, 1);
assert.equal(R.pickPriorityHintDrop(dupDrops, null)?.id, 3);

// 6. recordRainMiss deduplicates and increments count
let misses = R.recordRainMiss([], dupDrops[0]);
misses = R.recordRainMiss(misses, dupDrops[0]);
assert.equal(misses.length, 1);
assert.equal(misses[0].count, 2);
assert.deepEqual(misses[0].allCodes, ["ab", "abc"]);

// 7. History, PersonalBests (rainBest), backup & smart-sync integration
assert.ok(H.DRILL_MODES.includes("rain"), "rain must be in DRILL_MODES");
assert.equal(H.MODE_LABEL.rain, "落字雨");

let hist = H.emptyHistory();
hist = H.recordAttempt(hist, "rain", { tried: 12, ok: 10, ms: 24000 }, "2026-12-19", "dev_aaa111");
assert.deepEqual(hist.days["2026-12-19"].rain, { tried: 12, ok: 10, ms: 24000 });
assert.equal(H.sanitizeHistory(hist).days["2026-12-19"].rain.ok, 10);

let bests = H.emptyBests();
const r1 = H.recordRainRun(bests, { score: 120, wave: 2, hits: 10, date: "2026-12-19" });
assert.equal(r1.isNewBest, true);
bests = r1.bests;
assert.deepEqual(bests.rainBest, { score: 120, wave: 2, hits: 10, date: "2026-12-19" });

// Lower score should not replace
const rLow = H.recordRainRun(bests, { score: 80, wave: 1, hits: 8, date: "2026-12-19" });
assert.equal(rLow.isNewBest, false);
assert.equal(rLow.bests.rainBest.score, 120);

// Same score higher wave replaces
const rTie = H.recordRainRun(bests, { score: 120, wave: 3, hits: 11, date: "2026-12-19" });
assert.equal(rTie.isNewBest, true);
bests = rTie.bests;
assert.equal(bests.rainBest.wave, 3);

// Recording timed & article runs MUST preserve rainBest
bests = H.recordTimedRun(bests, { score: 30, tried: 35, diff: 300, date: "2026-12-19" }).bests;
assert.deepEqual(bests.rainBest, { score: 120, wave: 3, hits: 11, date: "2026-12-19" });
bests = H.recordArticleRun(bests, { cpm: 65, accuracy: 96, date: "2026-12-19" }).bests;
assert.deepEqual(bests.rainBest, { score: 120, wave: 3, hits: 11, date: "2026-12-19" });

// Backup & mergeBests keep best rainBest
const bk = H.makeBackup({
  stats: H.emptyStats(),
  history: hist,
  settings: { autoNext: true },
  bests,
  exportedAt: "2026-12-19T12:00:00.000Z",
});
const parsed = H.parseBackup(H.backupToJson(bk));
assert.equal(parsed.ok, true);
assert.deepEqual(parsed.data.bests.rainBest, { score: 120, wave: 3, hits: 11, date: "2026-12-19" });

const higherBests = H.recordRainRun(H.emptyBests(), { score: 250, wave: 4, hits: 20, date: "2026-12-19" }).bests;
const mergedBests = H.mergeBests(bests, higherBests);
assert.equal(mergedBests.rainBest.score, 250);
assert.equal(mergedBests.articleBestCpm.cpm, 65);

let remoteHist = H.emptyHistory();
remoteHist = H.recordAttempt(remoteHist, "rain", { tried: 5, ok: 5, ms: 8000 }, "2026-12-19", "dev_bbb222");
const synced1 = H.syncHistory(hist, remoteHist);
assert.deepEqual(synced1.days["2026-12-19"].rain, { tried: 17, ok: 15, ms: 32000 });
const synced2 = H.syncHistory(synced1, remoteHist);
assert.deepEqual(synced2.days["2026-12-19"].rain, { tried: 17, ok: 15, ms: 32000 });

console.log("test-rain.mjs OK");
