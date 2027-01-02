// Run: node test-puzzle.mjs
import { build } from "esbuild";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

await Promise.all([
  build({
    entryPoints: ["src/puzzleLogic.ts"],
    bundle: true,
    format: "esm",
    outfile: "/tmp/puzzleLogic.mjs",
    logLevel: "error",
  }),
  build({
    entryPoints: ["src/historyLogic.ts"],
    bundle: true,
    format: "esm",
    outfile: "/tmp/historyLogicPuzzle.mjs",
    logLevel: "error",
  }),
  build({
    entryPoints: ["src/articleText.ts"],
    bundle: true,
    format: "esm",
    outfile: "/tmp/articleTextPuzzle.mjs",
    logLevel: "error",
  }),
]);

const PZ = await import("/tmp/puzzleLogic.mjs");
const H = await import("/tmp/historyLogicPuzzle.mjs");
const A = await import("/tmp/articleTextPuzzle.mjs");

const appSrc = readFileSync("src/charData.ts", "utf8");
const m = appSrc.match(/const CHARS: CharItem\[\] = (\[.*?\]);/);
assert.ok(m, "CHARS array not found in src/charData.ts");
const CHARS = JSON.parse(m[1]);
const byChar = new Map(CHARS.map((x) => [x.c, x]));
const table = JSON.parse(readFileSync("public/liu-table.json", "utf8"));

// Deterministic PRNG (Mulberry32)
function makeRand(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 1. pickClueCode prefers 3-4 letter full codes and returns shortest distinct altCode
assert.deepEqual(PZ.pickClueCode(["d", "pdna"]), { shownCode: "pdna", altCode: "d" });
assert.deepEqual(PZ.pickClueCode(["ba"]), { shownCode: "ba" });
assert.deepEqual(PZ.pickClueCode(["e"]), { shownCode: "e" });
assert.deepEqual(PZ.pickClueCode(["ad", "aqd", "bta"]), { shownCode: "aqd", altCode: "ad" });
assert.deepEqual(PZ.pickClueCode([]), { shownCode: "" });

// 2. Single-char puzzle pools & zero-ambiguity invariant across tiers 300/600/1000
const rand = makeRand(20261219);
for (const tier of PZ.PUZZLE_TIERS) {
  const pool = PZ.buildCharPuzzlePool(CHARS, tier);
  assert.ok(pool.length >= 250, `tier ${tier} pool should be substantial, got ${pool.length}`);
  assert.ok(
    pool.every((item) => item.r <= tier && item.k.some((code) => code.length >= 2)),
    `tier ${tier} pool should only include <= ${tier} and >=2-key codes`,
  );

  for (let i = 0; i < 120; i++) {
    const target = pool[Math.floor(rand() * pool.length)];
    const q = PZ.createCharPuzzleQuestion(target, CHARS, rand, table);
    assert.equal(q.options.length, 4, "must have 4 options");
    const uniqueChars = new Set(q.options.map((o) => o.c));
    assert.equal(uniqueChars.size, 4, "all 4 options must be distinct");
    assert.equal(q.options.filter((o) => o.c === q.answer).length, 1, "exactly 1 option is the answer");
    assert.ok(q.shownCode.length >= 2, `shownCode should be >=2 keys for ${q.answer}`);

    for (const opt of q.options) {
      if (opt.c === q.answer) continue;
      const src = byChar.get(opt.c);
      assert.ok(src, `distractor ${opt.c} must exist in CHARS`);
      assert.equal(
        PZ.charAcceptsCode(src, q.shownCode),
        false,
        `distractor ${opt.c} must NOT accept shownCode ${q.shownCode} (answer ${q.answer})`,
      );
      const tEntry = A.lookup(table, opt.c);
      if (tEntry) {
        assert.equal(
          PZ.charAcceptsCode(tEntry, q.shownCode),
          false,
          `distractor ${opt.c} in liu-table must NOT accept ${q.shownCode} (answer ${q.answer})`,
        );
      }
    }

    assert.deepEqual(PZ.gradePuzzleChoice(q, q.answer), { ok: true, answer: q.answer });
    const wrong = q.options.find((o) => o.c !== q.answer);
    assert.deepEqual(PZ.gradePuzzleChoice(q, wrong.c), { ok: false, answer: q.answer });
  }
}

// 3. Idiom puzzle pool & question invariants against real public/liu-table.json
const idiomPool = PZ.buildIdiomPuzzlePool(table);
assert.ok(idiomPool.length >= 50, `expected >= 50 idioms, got ${idiomPool.length}`);
for (const phrase of idiomPool) {
  const q = PZ.createIdiomPuzzleQuestion(phrase, CHARS, table, new Set(["一"]), rand);
  assert.ok(q, `idiom ${phrase.text} should produce a puzzle question`);
  assert.equal(q.kind, "idiom");
  assert.equal(Array.from(q.idiom.text).length, phrase.chars.length);
  assert.equal(Array.from(q.idiom.text)[q.idiom.blankIndex], q.answer);
  assert.equal(q.options.length, 4);
  const idiomCharSet = new Set(Array.from(q.idiom.text));
  for (const opt of q.options) {
    if (opt.c === q.answer) continue;
    assert.equal(idiomCharSet.has(opt.c), false, `distractor ${opt.c} must not repeat idiom ${q.idiom.text}`);
    const tEntry = A.lookup(table, opt.c);
    if (tEntry) {
      assert.equal(
        PZ.charAcceptsCode(tEntry, q.shownCode),
        false,
        `idiom distractor ${opt.c} must NOT accept ${q.shownCode} for ${q.answer}`,
      );
    }
  }
}

// Test preferChars picks a preferred eligible character when present
const sampleIdiom = idiomPool.find((p) => p.text === "循序漸進");
assert.ok(sampleIdiom);
const prefQ = PZ.createIdiomPuzzleQuestion(sampleIdiom, CHARS, table, new Set(["漸"]), rand);
assert.equal(prefQ.answer, "漸", "should prefer char in preferChars when eligible");

// 4. formatCodeClues
const clues = PZ.formatCodeClues("pdna", { p: "亻/片", d: "日", n: "巾", a: "人" });
assert.equal(clues.length, 4);
assert.deepEqual(clues[0], { step: 1, key: "p", letter: "P", roots: "亻/片" });
assert.deepEqual(clues[3], { step: 4, key: "a", letter: "A", roots: "人" });

// 5. History, backup & smart-sync integration for "puzzle" mode
assert.ok(H.DRILL_MODES.includes("puzzle"), "puzzle must be in DRILL_MODES");
assert.equal(H.MODE_LABEL.puzzle, "猜字");

let hist = H.emptyHistory();
hist = H.recordAttempt(hist, "puzzle", { tried: 5, ok: 4, ms: 12000 }, "2026-12-19", "dev_aaa111");
assert.deepEqual(hist.days["2026-12-19"].puzzle, { tried: 5, ok: 4, ms: 12000 });
assert.equal(H.sanitizeHistory(hist).days["2026-12-19"].puzzle.ok, 4);

const bk = H.makeBackup({
  stats: { ok: 4, tried: 5, streak: 2, missChars: { 漸: 1 }, missRoots: {} },
  history: hist,
  settings: { autoNext: false, theme: "ink", colorMode: "light", dailyGoal: 50, sound: true },
  now: new Date("2026-12-19T10:00:00+08:00"),
});
const parsed = H.parseBackup(H.backupToJson(bk));
assert.ok(parsed.ok, "backup round-trip should succeed");
assert.deepEqual(parsed.data.history.days["2026-12-19"].puzzle, { tried: 5, ok: 4, ms: 12000 });

let remoteHist = H.emptyHistory();
remoteHist = H.recordAttempt(remoteHist, "puzzle", { tried: 3, ok: 3, ms: 5000 }, "2026-12-19", "dev_bbb222");
const synced1 = H.syncHistory(hist, remoteHist);
assert.deepEqual(synced1.days["2026-12-19"].puzzle, { tried: 8, ok: 7, ms: 17000 });
// Repeating smart sync must be idempotent
const synced2 = H.syncHistory(synced1, remoteHist);
assert.deepEqual(synced2.days["2026-12-19"].puzzle, { tried: 8, ok: 7, ms: 17000 });

console.log("test-puzzle.mjs OK");
