// Run: node test-daily.mjs  (bundles src/dailyChallengeLogic.ts with esbuild)
import { build } from "esbuild";
import fs from "node:fs";
import assert from "node:assert/strict";

await build({
  entryPoints: ["src/dailyChallengeLogic.ts"],
  bundle: true,
  format: "esm",
  outfile: "/tmp/dailyChallengeLogic.mjs",
  logLevel: "error",
});
const D = await import("/tmp/dailyChallengeLogic.mjs");

const appSrc = fs.readFileSync("src/charData.ts", "utf8");
const charsMatch = appSrc.match(/const CHARS: CharItem\[\] = (\[[^\n]+\]);/);
assert.ok(charsMatch, "Could not locate CHARS in src/charData.ts");
const CHARS = JSON.parse(charsMatch[1]);
const TABLE = JSON.parse(fs.readFileSync("public/liu-table.json", "utf8"));

// 1) All curated BOSS_CHARS exist in liu-table.json with direct codes
for (const ch of D.BOSS_CHARS) {
  assert.ok(TABLE[ch], `Boss char ${ch} missing from liu-table.json`);
  const direct = TABLE[ch].split("|")[0].split(" ").filter(Boolean);
  assert.ok(direct.length > 0, `Boss char ${ch} has no direct code`);
}

// 2) Deterministic for same date, different for different dates
const qA1 = D.generateDailyQuestions({ date: "2026-12-22", chars: CHARS, table: TABLE });
const qA2 = D.generateDailyQuestions({ date: "2026-12-22", chars: CHARS, table: TABLE });
const qB = D.generateDailyQuestions({ date: "2026-12-23", chars: CHARS, table: TABLE });
assert.deepEqual(qA1, qA2, "same date must produce identical deck");
assert.notDeepEqual(qA1.map((q) => q.c), qB.map((q) => q.c), "different dates should produce different decks");

// 3) Exact composition: 6 common + 5 short + 3 weak + 1 boss, all unique
assert.equal(qA1.length, 15);
assert.equal(new Set(qA1.map((q) => q.c)).size, 15, "all 15 questions must be unique");
assert.equal(qA1.filter((q) => q.kind === "common").length, 6);
assert.equal(qA1.filter((q) => q.kind === "short").length, 5);
assert.equal(qA1.filter((q) => q.kind === "weak").length, 3);
assert.equal(qA1.filter((q) => q.kind === "boss").length, 1);
assert.equal(qA1[14].kind, "boss");
assert.ok(D.BOSS_CHARS.includes(qA1[14].c), "boss must come from BOSS_CHARS when table loaded");

// Fallback weak fill uses rank >= 301
for (const wq of qA1.filter((q) => q.kind === "weak")) {
  assert.ok(wq.r >= 301, `fallback weak char ${wq.c} expected r>=301, got ${wq.r}`);
}

// 4) Fallback boss when table is null
const qNoTable = D.generateDailyQuestions({ date: "2026-12-22", chars: CHARS, table: null });
assert.equal(qNoTable.length, 15);
assert.equal(qNoTable[14].kind, "boss");
assert.ok(qNoTable[14].k.length > 0);
// Shared common & short items remain identical regardless of table availability
assert.deepEqual(qNoTable.slice(0, 11).map((q) => q.c), qA1.slice(0, 11).map((q) => q.c));

// 5) Weakness prioritization does NOT shift shared common/short questions
const weakChars = { 龍: 5, 龜: 4, 鬱: 3, 貓: 2 };
const qWithWeak = D.generateDailyQuestions({
  date: "2026-12-22",
  chars: CHARS,
  table: TABLE,
  missChars: weakChars,
  wordbook: ["鸚"],
});
assert.deepEqual(qWithWeak.slice(0, 11).map((q) => q.c), qA1.slice(0, 11).map((q) => q.c));
const pickedWeak = qWithWeak.filter((q) => q.kind === "weak").map((q) => q.c);
assert.ok(pickedWeak.includes("鬱") || pickedWeak.includes("龜") || pickedWeak.includes("龍"), "expected high-weight weak chars");

// 6) Grading: strict short code vs normal/select code
const shortQ = qA1.find((q) => q.kind === "short");
assert.ok(shortQ);
const shortCode = shortQ.k.find((c) => c.length <= 2);
const fullCode = shortQ.k.find((c) => c.length >= 3);
assert.ok(shortCode, "short question must have <=2 char code");
assert.equal(D.gradeDailyAnswer(shortQ, shortCode).ok, true);
if (fullCode) {
  const fullRes = D.gradeDailyAnswer(shortQ, fullCode);
  assert.equal(fullRes.ok, false, "short question must reject full code");
  assert.equal(fullRes.shortResult?.kind, "full");
}

const commonWithSelect = CHARS.find((x) => x.a && x.a.length > 0);
const selectQ = { index: 0, kind: "common", c: commonWithSelect.c, k: commonWithSelect.k, a: commonWithSelect.a };
assert.equal(D.gradeDailyAnswer(selectQ, commonWithSelect.a[0]).ok, true);
assert.equal(D.gradeDailyAnswer(selectQ, commonWithSelect.a[0]).usedSelect, true);
assert.equal(D.gradeDailyAnswer(selectQ, "zzzzzz").ok, false);

// 7) Tile classification & share card formatting
assert.equal(D.classifyDailyTile({ correct: true, usedHint: false, ms: 3000 }), "fast");
assert.equal(D.classifyDailyTile({ correct: true, usedHint: false, ms: 3001 }), "ok");
assert.equal(D.classifyDailyTile({ correct: true, usedHint: true, ms: 800 }), "ok");
assert.equal(D.classifyDailyTile({ correct: false, usedHint: false, ms: 500 }), "miss");

const share = D.formatDailyShareText(
  {
    date: "2026-12-22",
    ok: 14,
    total: 15,
    ms: 48000,
    maxCombo: 9,
    tiles: ["fast", "fast", "ok", "fast", "fast", "fast", "ok", "fast", "fast", "miss", "fast", "fast", "ok", "fast", "ok"],
    bossOk: true,
  },
  3,
);
assert.equal(
  share,
  "🦐 蝦米日報 2026-12-22（連續 3 天）\n🟩🟩🟨🟩🟩 🟩🟨🟩🟩🟥 🟩🟩🟨🟩👑\n14/15 正確｜0:48｜最高 9 連擊",
);

const share1 = D.formatDailyShareText(
  {
    date: "2026-12-22",
    ok: 10,
    total: 15,
    ms: 125000,
    maxCombo: 4,
    tiles: Array(15).fill("miss"),
    bossOk: false,
  },
  1,
);
assert.match(share1, /^🦐 蝦米日報 2026-12-22\n🟥🟥🟥🟥🟥 🟥🟥🟥🟥🟥 🟥🟥🟥🟥🟥\n10\/15 正確｜2:05｜最高 4 連擊$/);

console.log("test-daily.mjs OK");
