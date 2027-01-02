// Run: node test-arena-daily.mjs (bundles src/arenaDailyLogic.ts with esbuild)
import assert from "node:assert/strict";
import fs from "node:fs";
import { build } from "esbuild";

const res = await build({
  entryPoints: ["src/arenaDailyLogic.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const code = res.outputFiles[0].text;
const mod = await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));

const {
  ARENA_DAILY_TOTAL,
  buildArenaDailyDeck,
  createArenaDailySession,
  advanceArenaDailySession,
  gradeArenaDaily,
  finalizeArenaDailyRun,
  formatArenaDailyShareCard,
  mergeArenaDailyStores,
  recordArenaDailyRun,
  sanitizeArenaDailyStore,
} = mod;

const charSrc = fs.readFileSync("src/charData.ts", "utf8");
const m = charSrc.match(/export const CHARS: CharItem\[\] = (\[.*\]);/);
assert.ok(m, "CHARS missing");
const CHARS = JSON.parse(m[1]);
const table = JSON.parse(fs.readFileSync("public/liu-table.json", "utf8"));
const reps = { a: "亼金", b: "八", c: "七", d: "日", e: "一" };

const poolData = {
  roots: [{ key: "a", glyph: "金", cat: "形", memo: "A" }],
  chars: CHARS,
  reps,
  missChars: { 學: 3, 國: 2 },
  wordbook: ["體"],
  phraseTable: table,
};

// 1. Deterministic 15-stage deck structure
const deckA = buildArenaDailyDeck("2027-01-02", poolData, false);
const deckB = buildArenaDailyDeck("2027-01-02", poolData, false);
const deckNext = buildArenaDailyDeck("2027-01-03", poolData, false);
assert.equal(deckA.length, ARENA_DAILY_TOTAL);
assert.deepEqual(deckA.map((d) => d.question.prompt), deckB.map((d) => d.question.prompt), "same date must produce identical deck");
assert.notDeepEqual(deckA.slice(0, 4).map((d) => d.question.prompt), deckNext.slice(0, 4).map((d) => d.question.prompt), "different date should vary deck");
assert.equal(deckA[0].stageKind, "warmup");
assert.equal(deckA[4].stageKind, "iaido");
assert.equal(deckA[8].stageKind, "weak");
assert.equal(deckA[11].stageKind, "phrase");
assert.equal(deckA[12].stageKind, "boss1");
assert.equal(deckA[13].stageKind, "boss2");
assert.equal(deckA[14].stageKind, "boss3");
assert.ok(deckA[12].question.isBossUlt && deckA[13].question.isBossUlt && deckA[14].question.isBossUlt);

// 2. Full run simulation -> S+ grade & Emoji share card
let sess = createArenaDailySession("2027-01-02", deckA);
for (let i = 0; i < ARENA_DAILY_TOTAL; i++) {
  sess = advanceArenaDailySession(sess, { ok: true, isCrit: true, ms: 900, killsAdded: 25 });
}
assert.equal(sess.finished, true);
assert.equal(sess.bossCleared, true);
const run = finalizeArenaDailyRun(sess, "rogue");
assert.equal(run.grade, "S+");
const card = formatArenaDailyShareCard(run, { titleBadge: "⚡ 連斬宗師", streak: 3 });
assert.match(card, /2027-01-02/);
assert.match(card, /評級：S\+/);
assert.match(card, /⚡⚡⚡⚡⚡/);
assert.match(card, /連刷 3 天/);
assert.match(card, /魔王已討伐/);
assert.match(card, /擊破/);

// 3. Grading tiers S/A/B/C
assert.equal(gradeArenaDaily({ ok: 14, total: 15, critCount: 3, ms: 50000, bossCleared: true }), "S");
assert.equal(gradeArenaDaily({ ok: 12, total: 15, critCount: 3, ms: 50000, bossCleared: false }), "A");
assert.equal(gradeArenaDaily({ ok: 9, total: 15, critCount: 0, ms: 50000, bossCleared: false }), "B");
assert.equal(gradeArenaDaily({ ok: 5, total: 15, critCount: 0, ms: 50000, bossCleared: false }), "C");

// 4. Store record, streak, sanitize, merge
const rec1 = recordArenaDailyRun(undefined, { ...run, date: "2027-01-01", grade: "A", ok: 12, critCount: 4 });
const rec2 = recordArenaDailyRun(rec1.store, run);
assert.equal(rec2.streak, 2);
assert.equal(rec2.store.bestStreak, 2);

const bad = sanitizeArenaDailyStore(JSON.parse('{"runs":{"__proto__":{"date":"2027-01-02","tiles":["ok"]},"2027-01-02":{"date":"2027-01-02","tiles":["crit","ok"],"ok":2,"critCount":1,"maxCombo":2,"kills":40,"ms":5000,"bossCleared":false,"grade":"C","heroClass":"knight"}},"bestStreak":1}'));
assert.equal(Object.prototype.hasOwnProperty.call(bad.runs, "__proto__"), false);
const merged = mergeArenaDailyStores(rec2.store, bad);
assert.equal(merged.runs["2027-01-02"].grade, "S+", "merge must keep better grade");

console.log("ARENA DAILY LOGIC ALL OK");
