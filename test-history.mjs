// Run: node test-history.mjs  (bundles src/historyLogic.ts with esbuild)
import { build } from "esbuild";
import assert from "node:assert/strict";

await build({
  entryPoints: ["src/historyLogic.ts"],
  bundle: true,
  format: "esm",
  outfile: "/tmp/historyLogic.mjs",
  logLevel: "error",
});
const H = await import("/tmp/historyLogic.mjs");

assert.equal(H.localDate(new Date(2026, 10, 19)), "2026-11-19");
assert.ok(H.isDateKey("2026-11-19"));
assert.ok(!H.isDateKey("2026-13-01"));
assert.ok(!H.isDateKey("11/19"));
assert.equal(H.addDays("2026-11-19", -1), "2026-11-18");
assert.equal(H.addDays("2026-03-01", -1), "2026-02-28");
assert.deepEqual(H.dateRange("2026-11-19", 3), ["2026-11-17", "2026-11-18", "2026-11-19"]);

let hist = H.emptyHistory();
hist = H.recordAttempt(hist, "roots", { tried: 1, ok: 1, ms: 1500 }, "2026-11-19");
hist = H.recordAttempt(hist, "roots", { tried: 1, ok: 0, ms: 2500 }, "2026-11-19");
hist = H.recordAttempt(hist, "chars", { tried: 2, ok: 2, ms: 4000 }, "2026-11-19");
hist = H.recordAttempt(hist, "article", { tried: 10, ok: 8, ms: 60000 }, "2026-11-18");
const day = hist.days["2026-11-19"];
assert.equal(day.roots.tried, 2);
assert.equal(day.roots.ok, 1);
assert.equal(day.roots.ms, 4000);
assert.equal(H.dayTotals(day, "all").tried, 4);
assert.equal(H.formatPct(day.roots), "50%");
assert.equal(H.formatSecPerItem(day.roots), "2.0 秒/題");
assert.equal(H.formatCpm(hist.days["2026-11-18"].article), "8 字/分");
assert.equal(H.formatDuration(90000), "1 分 30 秒");

const series = H.seriesFor(hist, "2026-11-19", 3, "all");
assert.equal(series.length, 3);
assert.equal(series[0].date, "2026-11-17");
assert.equal(series[0].stats.tried, 0);
assert.equal(series[1].stats.ok, 8);
assert.equal(series[2].accuracy, 3 / 4);
const totals = H.rangeTotals(hist, "2026-11-19", 7, "all");
assert.equal(totals.tried, 14);
assert.equal(totals.ok, 11);

// prune keeps the newest MAX days
let fat = H.emptyHistory();
for (let i = 0; i < H.MAX_HISTORY_DAYS + 5; i++) {
  fat = H.recordAttempt(fat, "chars", { tried: 1, ok: 1, ms: 100 }, H.addDays("2026-11-19", -i));
}
assert.equal(Object.keys(fat.days).length, H.MAX_HISTORY_DAYS);
assert.ok(fat.days["2026-11-19"]);
assert.ok(!fat.days[H.addDays("2026-11-19", -(H.MAX_HISTORY_DAYS))]);

// clip long item times
assert.equal(H.clipMs(-10), 0);
assert.equal(H.clipMs(H.MAX_ITEM_MS + 1), H.MAX_ITEM_MS);

// backup / parse / merge / replace
const statsA = { ok: 10, tried: 20, streak: 3, missChars: { 我: 2 }, missRoots: { "a:日": 1 } };
const statsB = { ok: 4, tried: 5, streak: 9, missChars: { 我: 1, 的: 2 }, missRoots: {} };
const histB = H.recordAttempt(H.emptyHistory(), "roots", { tried: 3, ok: 3, ms: 3000 }, "2026-11-19");
const backup = H.makeBackup({
  stats: statsB,
  history: histB,
  settings: { autoNext: true },
  exportedAt: "2026-11-19T00:00:00.000Z",
});
assert.equal(backup.version, 1);
const json = H.backupToJson(backup);
assert.match(json, /"version": 1/);
assert.equal(H.backupFilename("2026-11-19"), "boshiamy-backup-2026-11-19.json");

const parsed = H.parseBackup(json);
assert.equal(parsed.ok, true);
assert.equal(parsed.data.stats.ok, 4);

const cur = { stats: statsA, history: hist, settings: { autoNext: false } };
const merged = H.applyBackup(cur, parsed.data, "merge");
assert.equal(merged.stats.ok, 14);
assert.equal(merged.stats.tried, 25);
assert.equal(merged.stats.streak, 3, "merge keeps current streak");
assert.equal(merged.stats.missChars["我"], 3);
assert.equal(merged.stats.missChars["的"], 2);
assert.equal(merged.history.days["2026-11-19"].roots.tried, 5);
assert.equal(merged.settings.autoNext, false, "merge keeps current settings");

const replaced = H.applyBackup(cur, parsed.data, "replace");
assert.equal(replaced.stats.ok, 4);
assert.equal(replaced.stats.streak, 9);
assert.equal(replaced.stats.missChars["的"], 2);
assert.ok(!replaced.stats.missChars["我"] || replaced.stats.missChars["我"] === 1);
assert.equal(replaced.history.days["2026-11-19"].roots.tried, 3);
assert.ok(!replaced.history.days["2026-11-18"]);
assert.equal(replaced.settings.autoNext, true);

// invalid backups
assert.equal(H.parseBackup("not-json").ok, false);
assert.equal(H.parseBackup("{}").ok, false);
assert.equal(H.parseBackup(JSON.stringify({ version: 99, stats: statsA })).ok, false);
assert.equal(H.parseBackup(JSON.stringify({ version: 1 })).ok, false);

// sanitizes bad numbers and unknown modes
const dirty = H.parseBackup(
  JSON.stringify({
    version: 1,
    stats: { ok: -3, tried: 2.9, streak: "x", missChars: { 好: 2, bad: -1, empty: 0 } },
    history: {
      days: {
        "2026-11-19": { roots: { tried: 5, ok: 9, ms: -10 }, nope: { tried: 1 } },
        "not-a-date": { roots: { tried: 1, ok: 1, ms: 1 } },
      },
    },
    settings: { autoNext: 1 },
  }),
);
assert.equal(dirty.ok, true);
assert.equal(dirty.data.stats.ok, 0);
assert.equal(dirty.data.stats.tried, 2);
assert.equal(dirty.data.stats.missChars["好"], 2);
assert.ok(!dirty.data.stats.missChars.bad);
assert.equal(dirty.data.history.days["2026-11-19"].roots.ok, 5, "ok clamped to tried");
assert.equal(dirty.data.history.days["2026-11-19"].roots.ms, 0);
assert.ok(!dirty.data.history.days["not-a-date"]);
assert.equal(dirty.data.settings.autoNext, true);

// load / save via fake storage
const store = {};
H.saveHistoryToStorage((k, v) => {
  store[k] = v;
}, hist);
const loaded = H.loadHistoryFromStorage((k) => store[k] ?? null);
assert.equal(loaded.days["2026-11-19"].chars.tried, 2);
assert.deepEqual(H.loadHistoryFromStorage(() => "{not json"), H.emptyHistory());
assert.deepEqual(H.loadHistoryFromStorage(() => null), H.emptyHistory());


// oversize rejection (file size helper + parseBackup string length)
assert.equal(H.oversizedBackupMessage(H.MAX_BACKUP_BYTES), null);
assert.equal(H.oversizedBackupMessage(100), null);
assert.equal(H.oversizedBackupMessage(H.MAX_BACKUP_BYTES + 1) != null, true);
assert.match(H.oversizedBackupMessage(H.MAX_BACKUP_BYTES + 1), /2 MB/);
const huge = H.parseBackup("x".repeat(H.MAX_BACKUP_BYTES + 1));
assert.equal(huge.ok, false);
assert.match(huge.error, /2 MB/);

// __proto__ / constructor / prototype keys ignored; no prototype pollution
const protoRaw = `{
  "version": 1,
  "stats": {
    "ok": 1,
    "tried": 1,
    "streak": 0,
    "missChars": { "我": 2, "__proto__": 9, "constructor": 8, "prototype": 7 },
    "missRoots": { "a:日": 1, "__proto__": { "polluted": 1 } }
  },
  "history": { "days": {} },
  "settings": { "autoNext": false }
}`;
const protoParsed = H.parseBackup(protoRaw);
assert.equal(protoParsed.ok, true);
assert.equal(protoParsed.data.stats.missChars["我"], 2);
assert.equal(protoParsed.data.stats.missRoots["a:日"], 1);
assert.equal(Object.prototype.hasOwnProperty.call(protoParsed.data.stats.missChars, "__proto__"), false);
assert.equal(Object.prototype.hasOwnProperty.call(protoParsed.data.stats.missChars, "constructor"), false);
assert.equal(Object.prototype.hasOwnProperty.call(protoParsed.data.stats.missChars, "prototype"), false);
assert.equal(Object.prototype.hasOwnProperty.call(protoParsed.data.stats.missRoots, "__proto__"), false);
assert.equal(Object.getPrototypeOf(protoParsed.data.stats.missChars), null);
assert.equal(({}).polluted, undefined);
assert.equal(Object.prototype.polluted, undefined);

// huge key counts capped
const many = {};
for (let i = 0; i < 6000; i++) many["k" + String(i).padStart(4, "0")] = 1;
const capped = H.countMap(many);
assert.equal(Object.keys(capped).length, H.MAX_MAP_KEYS);
assert.equal(capped["k0000"], 1);
assert.ok(!capped["k5999"]);
const manyBackup = H.parseBackup(JSON.stringify({
  version: 1,
  stats: { ok: 1, tried: 1, streak: 0, missChars: many, missRoots: {} },
  history: { days: {} },
  settings: { autoNext: false },
}));
assert.equal(manyBackup.ok, true);
assert.equal(Object.keys(manyBackup.data.stats.missChars).length, H.MAX_MAP_KEYS);

// oversized ints clamped
const big = H.sanitizeStats({ ok: 1e15, tried: 1e15, streak: Infinity, missChars: { 我: 9e12 } });
assert.equal(big.ok, H.MAX_INT);
assert.equal(big.tried, H.MAX_INT);
assert.equal(big.streak, 0);
assert.equal(big.missChars["我"], H.MAX_INT);

// a normal backup round-trips unchanged
const json1 = H.backupToJson(backup);
const parsed1 = H.parseBackup(json1);
assert.equal(parsed1.ok, true);
assert.deepEqual(JSON.parse(H.backupToJson(parsed1.data)), JSON.parse(json1));
assert.equal(parsed1.data.stats.ok, backup.stats.ok);
assert.deepEqual(JSON.parse(JSON.stringify(parsed1.data.stats)), JSON.parse(JSON.stringify(backup.stats)));
assert.deepEqual(JSON.parse(JSON.stringify(parsed1.data.history)), JSON.parse(JSON.stringify(backup.history)));
assert.deepEqual(parsed1.data.settings, backup.settings);
assert.equal(parsed1.data.version, backup.version);
assert.equal(parsed1.data.exportedAt, backup.exportedAt);

// short-code mode recording + legacy backup compatibility
{
  let sh = H.emptyHistory();
  sh = H.recordAttempt(sh, "short", { tried: 3, ok: 2, ms: 4500 }, "2026-11-21");
  const d = sh.days["2026-11-21"];
  assert.equal(d.short.tried, 3);
  assert.equal(d.short.ok, 2);
  assert.equal(d.short.ms, 4500);
  assert.equal(H.dayTotals(d, "all").tried, 3);
  assert.equal(H.dayTotals(d, "short").ok, 2);

  const b = H.makeBackup({ stats: statsA, history: sh, settings: { autoNext: false }, exportedAt: "2026-11-21T00:00:00.000Z" });
  const rt = H.parseBackup(H.backupToJson(b));
  assert.equal(rt.ok, true);
  assert.equal(rt.data.history.days["2026-11-21"].short.tried, 3);

  // legacy backup without short mode still imports & merges cleanly
  const legacy = H.parseBackup(JSON.stringify({
    version: 1,
    exportedAt: "2026-11-19T00:00:00.000Z",
    stats: statsB,
    history: { days: { "2026-11-21": { date: "2026-11-21", chars: { tried: 2, ok: 1, ms: 2000 } } } },
    settings: { autoNext: true },
  }));
  assert.equal(legacy.ok, true);
  const mergedShort = H.applyBackup({ stats: statsA, history: sh, settings: { autoNext: false } }, legacy.data, "merge");
  assert.equal(mergedShort.history.days["2026-11-21"].short.tried, 3);
  assert.equal(mergedShort.history.days["2026-11-21"].chars.tried, 2);
}

// theme & colorMode settings round-trip, whitelist validation, and legacy compatibility
{
  const themedBackup = H.makeBackup({
    stats: statsA,
    history: hist,
    settings: { autoNext: true, theme: "studio", colorMode: "dark" },
    exportedAt: "2026-11-21T00:00:00.000Z",
  });
  assert.deepEqual(themedBackup.settings, { autoNext: true, theme: "studio", colorMode: "dark" });
  const parsedThemed = H.parseBackup(H.backupToJson(themedBackup));
  assert.equal(parsedThemed.ok, true);
  assert.deepEqual(parsedThemed.data.settings, { autoNext: true, theme: "studio", colorMode: "dark" });

  const replacedThemed = H.applyBackup(
    { stats: statsA, history: hist, settings: { autoNext: false, theme: "ink", colorMode: "light" } },
    parsedThemed.data,
    "replace",
  );
  assert.deepEqual(replacedThemed.settings, { autoNext: true, theme: "studio", colorMode: "dark" });

  const invalidThemeParsed = H.parseBackup(JSON.stringify({
    version: 1,
    exportedAt: "2026-11-21T00:00:00.000Z",
    stats: statsA,
    history: { days: {} },
    settings: { autoNext: false, theme: "hacker-neon", colorMode: "midnight", __proto__: { polluted: 1 } },
  }));
  assert.equal(invalidThemeParsed.ok, true);
  assert.deepEqual(invalidThemeParsed.data.settings, { autoNext: false });
  assert.equal(Object.prototype.hasOwnProperty.call(invalidThemeParsed.data.settings, "theme"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(invalidThemeParsed.data.settings, "colorMode"), false);
}

// practiceStreakDays, todaySummary, and dailyGoal settings sanitization
{
  let h3 = H.emptyHistory();
  h3 = H.recordAttempt(h3, "roots", { tried: 10, ok: 9, ms: 10000 }, "2026-11-21");
  h3 = H.recordAttempt(h3, "chars", { tried: 15, ok: 12, ms: 15000 }, "2026-11-22");
  // Today (2026-11-23) not practiced yet -> keeps yesterday's 2-day streak
  assert.equal(H.practiceStreakDays(h3, "2026-11-23"), 2);
  const s0 = H.todaySummary(h3, "2026-11-23", 50);
  assert.deepEqual(s0, { tried: 0, ok: 0, ms: 0, goal: 50, pct: 0, done: false });

  // After practicing today -> 3-day streak
  h3 = H.recordAttempt(h3, "short", { tried: 25, ok: 20, ms: 20000 }, "2026-11-23");
  assert.equal(H.practiceStreakDays(h3, "2026-11-23"), 3);
  const s1 = H.todaySummary(h3, "2026-11-23", 50);
  assert.deepEqual(s1, { tried: 25, ok: 20, ms: 20000, goal: 50, pct: 50, done: false });

  // Reaching & exceeding goal caps pct at 100 and sets done=true
  h3 = H.recordAttempt(h3, "article", { tried: 40, ok: 38, ms: 40000 }, "2026-11-23");
  const s2 = H.todaySummary(h3, "2026-11-23", 50);
  assert.deepEqual(s2, { tried: 65, ok: 58, ms: 60000, goal: 50, pct: 100, done: true });

  // Gap breaks streak
  assert.equal(H.practiceStreakDays(h3, "2026-11-25"), 0);

  // sanitizeSettings accepts valid dailyGoal and rejects out-of-range
  assert.deepEqual(H.sanitizeSettings({ autoNext: false, dailyGoal: 100 }), { autoNext: false, dailyGoal: 100 });
  assert.deepEqual(H.sanitizeSettings({ autoNext: false, dailyGoal: 3 }), { autoNext: false });
  assert.deepEqual(H.sanitizeSettings({ autoNext: false, dailyGoal: 9999 }), { autoNext: false });
  assert.deepEqual(H.sanitizeSettings({ autoNext: false, sound: true }), { autoNext: false, sound: true });
  assert.deepEqual(H.sanitizeSettings({ autoNext: false, drawOrder: "random" }), { autoNext: false, drawOrder: "random" });
  assert.deepEqual(H.sanitizeSettings({ autoNext: false, drawOrder: "weighted" }), { autoNext: false, drawOrder: "weighted" });
  assert.deepEqual(H.sanitizeSettings({ autoNext: false, drawOrder: "invalid" }), { autoNext: false });
}

// P3: heatmapWeeks, topWeakItems, periodDelta, personal bests & backup round-trip
{
  let h4 = H.emptyHistory();
  h4 = H.recordAttempt(h4, "chars", { tried: 120, ok: 108, ms: 60000 }, "2026-11-19");
  h4 = H.recordAttempt(h4, "roots", { tried: 25, ok: 20, ms: 25000 }, "2026-11-18");
  h4 = H.recordAttempt(h4, "chars", { tried: 10, ok: 5, ms: 10000 }, "2026-11-12");

  const cols = H.heatmapWeeks(h4, "2026-11-19", 12);
  assert.equal(cols.length, 12);
  for (const c of cols) assert.equal(c.length, 7);
  const flat = cols.flat();
  const c19 = flat.find((x) => x.date === "2026-11-19");
  const c18 = flat.find((x) => x.date === "2026-11-18");
  const c20 = flat.find((x) => x.date === "2026-11-20");
  assert.equal(c19?.level, 4);
  assert.equal(c19?.future, false);
  assert.equal(c18?.level, 2);
  assert.equal(c20?.future, true);

  const delta = H.periodDelta(h4, "2026-11-19", 7, "all");
  assert.equal(delta.triedDiff, 145 - 10);
  assert.equal(delta.accDiffPct, Math.round((128 / 145) * 100) - 50);
  const noPrev = H.periodDelta(h4, "2026-11-12", 7, "all");
  assert.deepEqual(noPrev, { triedDiff: null, accDiffPct: null });

  const weak = H.topWeakItems({ 我: 5, 的: 2 }, { "a:日": 7, "b:月": 1 }, 3);
  assert.deepEqual(
    weak.map((x) => [x.kind, x.glyph, x.sub ?? null, x.count]),
    [
      ["root", "日", "A", 7],
      ["char", "我", null, 5],
      ["char", "的", null, 2],
    ],
  );

  // Personal bests
  let b0 = H.emptyBests();
  const r1 = H.recordTimedRun(b0, { score: 18, tried: 20, diff: 100, date: "2026-11-18" });
  assert.equal(r1.isNewBest, true);
  assert.equal(r1.bests.timedBestByDiff["100"].score, 18);
  const r2 = H.recordTimedRun(r1.bests, { score: 15, tried: 20, diff: 100, date: "2026-11-19" });
  assert.equal(r2.isNewBest, false);
  assert.equal(r2.bests.timedBestByDiff["100"].score, 18);
  assert.equal(r2.bests.timedRecent.length, 2);

  const a1 = H.recordArticleRun(r2.bests, { cpm: 42, accuracy: 96, date: "2026-11-19" });
  assert.equal(a1.isNewBest, true);
  assert.equal(a1.bests.articleBestCpm?.cpm, 42);

  // Backup round-trip with bests + sound + prototype pollution guard
  const bk = H.makeBackup({
    stats: statsA,
    history: h4,
    settings: { autoNext: false, sound: true },
    bests: a1.bests,
    exportedAt: "2026-11-19T00:00:00.000Z",
  });
  const parsedBk = H.parseBackup(H.backupToJson(bk));
  assert.equal(parsedBk.ok, true);
  assert.equal(parsedBk.data.settings.sound, true);
  assert.equal(parsedBk.data.bests?.timedBestByDiff["100"]?.score, 18);
  assert.equal(parsedBk.data.bests?.articleBestCpm?.cpm, 42);

  const dirtyBests = H.sanitizeBests({
    timedBestByDiff: {
      __proto__: { score: 99, tried: 99, diff: 100, date: "2026-11-19" },
      "999": { score: 10, tried: 10, diff: 999, date: "2026-11-19" },
      "300": { score: 25, tried: 20, diff: 300, date: "2026-11-19" },
    },
    timedRecent: [{ score: 5, tried: 5, diff: 100, date: "bad-date" }],
  });
  assert.equal(Object.getPrototypeOf(dirtyBests.timedBestByDiff), null);
  assert.equal(dirtyBests.timedBestByDiff["999"], undefined);
  assert.equal(dirtyBests.timedBestByDiff["300"].score, 20);
  assert.equal(dirtyBests.timedRecent.length, 0);
}

// comboFx setting & bestCombo backup round-trip, clamping, merge/replace, and legacy compatibility
{
  assert.deepEqual(H.sanitizeSettings({ autoNext: false, comboFx: true }), { autoNext: false, comboFx: true });
  assert.deepEqual(H.sanitizeSettings({ autoNext: false, comboFx: false }), { autoNext: false, comboFx: false });
  assert.deepEqual(H.sanitizeSettings({ autoNext: false, comboFx: "yes" }), { autoNext: false });

  assert.equal(H.sanitizeBestCombo(42), 42);
  assert.equal(H.sanitizeBestCombo(42.9), 42);
  assert.equal(H.sanitizeBestCombo(0), 0);
  assert.equal(H.sanitizeBestCombo(-5), undefined);
  assert.equal(H.sanitizeBestCombo("42"), undefined);
  assert.equal(H.sanitizeBestCombo(Infinity), undefined);
  assert.equal(H.sanitizeBestCombo(9_999_999), H.MAX_BEST_COMBO);

  const bkCombo = H.makeBackup({
    stats: statsA,
    history: hist,
    settings: { autoNext: true, comboFx: false },
    bestCombo: 58,
    exportedAt: "2026-11-22T00:00:00.000Z",
  });
  const parsedCombo = H.parseBackup(H.backupToJson(bkCombo));
  assert.equal(parsedCombo.ok, true);
  assert.equal(parsedCombo.data.settings.comboFx, false);
  assert.equal(parsedCombo.data.bestCombo, 58);

  const mergedCombo = H.applyBackup(
    { stats: statsA, history: hist, settings: { autoNext: false, comboFx: true }, bestCombo: 30 },
    parsedCombo.data,
    "merge",
  );
  assert.equal(mergedCombo.bestCombo, 58);
  assert.equal(mergedCombo.settings.comboFx, true);

  const mergedHigher = H.applyBackup(
    { stats: statsA, history: hist, settings: { autoNext: false }, bestCombo: 99 },
    parsedCombo.data,
    "merge",
  );
  assert.equal(mergedHigher.bestCombo, 99);

  const replacedCombo = H.applyBackup(
    { stats: statsA, history: hist, settings: { autoNext: false, comboFx: true }, bestCombo: 99 },
    parsedCombo.data,
    "replace",
  );
  assert.equal(replacedCombo.bestCombo, 58);
  assert.equal(replacedCombo.settings.comboFx, false);

  // Legacy backup without bestCombo / comboFx
  const legacyParsed = H.parseBackup(
    JSON.stringify({
      version: 1,
      exportedAt: "2026-11-19T00:00:00.000Z",
      stats: statsB,
      history: { days: {} },
      settings: { autoNext: true },
    }),
  );
  assert.equal(legacyParsed.ok, true);
  assert.equal(legacyParsed.data.bestCombo, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(legacyParsed.data, "bestCombo"), false);
  const mergedLegacy = H.applyBackup(
    { stats: statsA, history: hist, settings: { autoNext: false }, bestCombo: 45 },
    legacyParsed.data,
    "merge",
  );
  assert.equal(mergedLegacy.bestCombo, 45);
}

// F4: glyphFont / glyphSize allowlist & backup round-trip
{
  assert.equal(H.sanitizeSettings({ autoNext: false, glyphFont: "sans", glyphSize: "md" }).glyphFont, "sans");
  assert.equal(H.sanitizeSettings({ autoNext: false, glyphFont: "kai", glyphSize: "lg" }).glyphFont, "kai");
  assert.equal(H.sanitizeSettings({ autoNext: false, glyphFont: "kai", glyphSize: "lg" }).glyphSize, "lg");
  assert.equal(H.sanitizeSettings({ autoNext: false, glyphSize: "md" }).glyphSize, "md");

  const badGlyph = H.sanitizeSettings(
    JSON.parse('{"autoNext":true,"glyphFont":"comic-sans","glyphSize":"xxl","__proto__":{"polluted":true}}'),
  );
  assert.equal(badGlyph.glyphFont, undefined);
  assert.equal(badGlyph.glyphSize, undefined);
  assert.equal(({}).polluted, undefined);
  assert.equal(H.sanitizeSettings({ autoNext: false, glyphFont: 123, glyphSize: ["lg"] }).glyphFont, undefined);
  assert.equal(H.sanitizeSettings({ autoNext: false, glyphFont: 123, glyphSize: ["lg"] }).glyphSize, undefined);

  const glyphBackup = H.makeBackup({
    stats: statsB,
    history: histB,
    settings: { autoNext: true, glyphFont: "kai", glyphSize: "lg" },
    exportedAt: "2026-12-22T00:00:00.000Z",
  });
  const parsedGlyph = H.parseBackup(H.backupToJson(glyphBackup));
  assert.equal(parsedGlyph.ok, true);
  assert.equal(parsedGlyph.data.settings.glyphFont, "kai");
  assert.equal(parsedGlyph.data.settings.glyphSize, "lg");

  const curGlyph = { stats: statsA, history: hist, settings: { autoNext: false, glyphFont: "sans", glyphSize: "md" } };
  const mergedGlyph = H.applyBackup(curGlyph, parsedGlyph.data, "merge");
  assert.equal(mergedGlyph.settings.glyphFont, "sans");
  assert.equal(mergedGlyph.settings.glyphSize, "md");

  const replacedGlyph = H.applyBackup(curGlyph, parsedGlyph.data, "replace");
  assert.equal(replacedGlyph.settings.glyphFont, "kai");
  assert.equal(replacedGlyph.settings.glyphSize, "lg");

  const legacyGlyph = H.parseBackup(
    JSON.stringify({
      version: 1,
      exportedAt: "2026-11-19T00:00:00.000Z",
      stats: statsB,
      history: { days: {} },
      settings: { autoNext: false },
    }),
  );
  assert.equal(legacyGlyph.ok, true);
  assert.equal(legacyGlyph.data.settings.glyphFont, undefined);
  assert.equal(legacyGlyph.data.settings.glyphSize, undefined);
  const replacedLegacy = H.applyBackup(curGlyph, legacyGlyph.data, "replace");
  assert.equal(replacedLegacy.settings.glyphFont, undefined);
  assert.equal(replacedLegacy.settings.glyphSize, undefined);
}

// F7: daily mode & dailyChallenge streaks / backup / sanitize
{
  const histDaily = H.recordAttempt(H.emptyHistory(), "daily", { tried: 15, ok: 14, ms: 48000 }, "2026-12-22");
  assert.equal(histDaily.days["2026-12-22"].daily.tried, 15);
  assert.equal(histDaily.days["2026-12-22"].daily.ok, 14);
  assert.equal(H.MODE_LABEL.daily, "日報");

  const mkRun = (date, ok, ms = 45000) => ({
    date,
    ok,
    total: 15,
    ms,
    maxCombo: Math.min(ok, 8),
    tiles: Array.from({ length: 15 }, (_, i) => (i < ok ? (i % 2 === 0 ? "fast" : "ok") : "miss")),
    bossOk: ok === 15,
  });

  let b = H.emptyBests();
  const r1 = H.recordDailyRun(b, mkRun("2026-12-20", 12));
  assert.equal(r1.recorded, true);
  assert.equal(r1.streak, 1);
  assert.equal(r1.bestStreak, 1);
  assert.equal(r1.isNewBestStreak, true);
  b = r1.bests;

  // Same-day replay must NOT overwrite official run
  const rReplay = H.recordDailyRun(b, mkRun("2026-12-20", 15, 20000));
  assert.equal(rReplay.recorded, false);
  assert.equal(rReplay.alreadyDone, true);
  assert.equal(rReplay.bests.dailyChallenge.runs["2026-12-20"].ok, 12);

  // Consecutive day increments streak
  const r2 = H.recordDailyRun(b, mkRun("2026-12-21", 14));
  assert.equal(r2.recorded, true);
  assert.equal(r2.streak, 2);
  assert.equal(r2.bestStreak, 2);
  b = r2.bests;

  // Gap resets current streak while preserving bestStreak
  const r3 = H.recordDailyRun(b, mkRun("2026-12-23", 15));
  assert.equal(r3.streak, 1);
  assert.equal(r3.bestStreak, 2);
  assert.equal(r3.isNewBestStreak, false);
  b = r3.bests;

  assert.equal(H.calcActiveDailyStreak(b.dailyChallenge.runs, "2026-12-23"), 1);
  assert.equal(H.calcActiveDailyStreak(b.dailyChallenge.runs, "2026-12-24"), 1);
  assert.equal(H.calcActiveDailyStreak(b.dailyChallenge.runs, "2026-12-25"), 0);

  // Recording timed/rain/article preserves dailyChallenge
  const afterRain = H.recordRainRun(b, { score: 120, wave: 3, hits: 10, date: "2026-12-23" });
  assert.ok(afterRain.bests.dailyChallenge?.runs["2026-12-23"]);
  const afterArt = H.recordArticleRun(afterRain.bests, { cpm: 50, accuracy: 96, date: "2026-12-23" });
  assert.ok(afterArt.bests.dailyChallenge?.runs["2026-12-23"]);
  const afterTimed = H.recordTimedRun(afterArt.bests, { score: 10, tried: 12, diff: 100, date: "2026-12-23" });
  assert.ok(afterTimed.bests.dailyChallenge?.runs["2026-12-23"]);

  // sanitizeBests filters invalid tiles, bad dates, and __proto__
  const dirtyBests = H.sanitizeBests(
    JSON.parse('{"timedBestByDiff":{},"timedRecent":[],"dailyChallenge":{"bestStreak":1,"runs":{"bad":{"date":"bad","tiles":["fast"]},"__proto__":{"polluted":true},"2026-12-22":{"date":"2026-12-22","ok":99,"ms":1234,"maxCombo":99,"tiles":["fast","ok","invalid"],"bossOk":true},"2026-12-21":{"date":"2026-12-21","ok":99,"ms":1234,"maxCombo":99,"tiles":["fast","miss"],"bossOk":false}}}}'),
  );
  assert.equal(({}).polluted, undefined);
  assert.equal(Object.keys(dirtyBests.dailyChallenge.runs).length, 1);
  assert.equal(dirtyBests.dailyChallenge.runs["2026-12-21"].ok, 2);
  assert.equal(dirtyBests.dailyChallenge.runs["2026-12-21"].total, 2);

  // mergeBests keeps better run for same date & merges distinct dates
  const otherBests = {
    timedBestByDiff: {},
    timedRecent: [],
    dailyChallenge: {
      bestStreak: 1,
      runs: {
        "2026-12-21": mkRun("2026-12-21", 15, 30000),
        "2026-12-22": mkRun("2026-12-22", 13, 40000),
      },
    },
  };
  const mergedB = H.mergeBests(b, otherBests);
  assert.equal(mergedB.dailyChallenge.runs["2026-12-21"].ok, 15);
  assert.equal(mergedB.dailyChallenge.runs["2026-12-22"].ok, 13);
  assert.equal(mergedB.dailyChallenge.bestStreak, 4); // 20,21,22,23

  // Backup round-trip includes dailyChallenge
  const dailyBackup = H.makeBackup({
    stats: statsB,
    history: histDaily,
    settings: { autoNext: false },
    bests: mergedB,
    exportedAt: "2026-12-22T00:00:00.000Z",
  });
  assert.ok(dailyBackup.bests?.dailyChallenge);
  const parsedDaily = H.parseBackup(H.backupToJson(dailyBackup));
  assert.equal(parsedDaily.ok, true);
  assert.equal(parsedDaily.data.bests.dailyChallenge.bestStreak, 4);
}

// Arena DrillMode & ArenaBestStats (Issue 2)
{
  assert.ok(H.DRILL_MODES.includes("arena"));
  assert.equal(H.MODE_LABEL.arena, "無雙");

  let hArena = H.emptyHistory();
  hArena = H.recordAttempt(hArena, "arena", { tried: 10, ok: 8, ms: 18000 }, "2026-12-29", "dev_aaaa1111");
  assert.equal(hArena.days["2026-12-29"].arena.tried, 10);
  assert.equal(hArena.days["2026-12-29"].arena.ok, 8);
  assert.equal(H.dayTotals(hArena.days["2026-12-29"], "all").tried, 10);
  assert.equal(H.dayTotals(hArena.days["2026-12-29"], "arena").ok, 8);
  assert.equal(H.seriesFor(hArena, "2026-12-29", 7, "arena")[6].stats.tried, 10);

  let ab = H.emptyBests();
  ab = H.recordArenaProgress(ab, { sessionStart: true, ddaTier: 2, date: "2026-12-29" });
  ab = H.recordArenaProgress(ab, { killsDelta: 24, runKills: 24, combo: 5, ddaTier: 3, date: "2026-12-29" });
  ab = H.recordArenaProgress(ab, { killsDelta: 75, runKills: 99, combo: 10, bossDelta: 1, flags: 1, ddaTier: 4, date: "2026-12-29" });
  assert.equal(ab.arena.sessions, 1);
  assert.equal(ab.arena.totalKills, 99);
  assert.equal(ab.arena.bestKills, 99);
  assert.equal(ab.arena.bestCombo, 10);
  assert.equal(ab.arena.bossKills, 1);
  assert.equal(ab.arena.bestFlags, 1);
  assert.equal(ab.arena.bestDdaTier, 4);
  assert.equal(ab.arena.lastPlayedDate, "2026-12-29");

  // Preserved across timed/article/rain/daily recorders
  const tRes = H.recordTimedRun(ab, { score: 20, tried: 22, diff: 100, date: "2026-12-29" }).bests;
  const aRes = H.recordArticleRun(tRes, { cpm: 60, accuracy: 95, date: "2026-12-29" }).bests;
  const rRes = H.recordRainRun(aRes, { score: 150, wave: 4, hits: 12, date: "2026-12-29" }).bests;
  const dRes = H.recordDailyRun(rRes, {
    date: "2026-12-29",
    ok: 10,
    total: 10,
    ms: 15000,
    maxCombo: 10,
    tiles: ["fast"],
    bossOk: true,
  }).bests;
  assert.deepEqual(dRes.arena, ab.arena);

  // sanitizeArenaBests clamps invalid values
  const san = H.sanitizeArenaBests({
    sessions: -5,
    totalKills: 9e15,
    bestKills: 50,
    bestCombo: 12,
    bossKills: 2,
    bestFlags: 3,
    bestDdaTier: 99,
    lastPlayedDate: "bad-date",
  });
  assert.equal(san.sessions, 0);
  assert.equal(san.totalKills, H.MAX_INT);
  assert.equal(san.bestDdaTier, 5);
  assert.equal(san.lastPlayedDate, undefined);

  // mergeArenaBests is strictly idempotent (Math.max)
  const other = H.recordArenaProgress(H.emptyBests(), {
    sessionStart: true,
    killsDelta: 120,
    runKills: 60,
    combo: 15,
    bossDelta: 1,
    flags: 2,
    ddaTier: 5,
    date: "2026-12-28",
  });
  const m1 = H.mergeBests(ab, other);
  assert.equal(m1.arena.totalKills, 120);
  assert.equal(m1.arena.bestKills, 99);
  assert.equal(m1.arena.bestCombo, 15);
  assert.equal(m1.arena.bestFlags, 2);
  assert.equal(m1.arena.bestDdaTier, 5);
  assert.equal(m1.arena.lastPlayedDate, "2026-12-29");
  const m2 = H.mergeBests(m1, other);
  assert.deepEqual(m2.arena, m1.arena);

  // Backup round-trip
  const backupA = H.makeBackup({
    stats: statsA,
    history: hArena,
    settings: { autoNext: false },
    bests: m1,
    exportedAt: "2026-12-29T00:00:00.000Z",
  });
  const parsedA = H.parseBackup(H.backupToJson(backupA));
  assert.equal(parsedA.ok, true);
  assert.equal(parsedA.data.history.days["2026-12-29"].arena.tried, 10);
  assert.deepEqual(parsedA.data.bests.arena, m1.arena);
  // v2.0 fields: slowStats, customPhrases, arenaDaily, expanded ArenaBestStats
  const v2Bests = H.recordArenaDailyProgress(
    H.recordArenaProgress(H.emptyBests(), {
      sessionStart: true,
      killsDelta: 120,
      runKills: 60,
      combo: 18,
      bossDelta: 2,
      flags: 2,
      ddaTier: 4,
      iaidoKillsDelta: 5,
      noHitFlagDelta: 1,
      weakGraduatedDelta: 2,
      heroWinClass: "mage",
      dailyClearDelta: 1,
      dailyGrade: "S",
      unlockedBadges: { first_blood: "2027-01-01", boss_slayer: "2027-01-02" },
      equippedTitleId: "boss_slayer",
      date: "2027-01-02",
    }),
    {
      date: "2027-01-02",
      grade: "S",
      ok: 14,
      total: 15,
      critCount: 9,
      maxCombo: 14,
      kills: 210,
      ms: 28000,
      bossCleared: true,
      heroClass: "mage",
      tiles: Array.from({ length: 15 }, (_, i) => (i === 14 ? "ok" : "crit")),
    },
  ).bests;
  const v2Backup = H.makeBackup({
    stats: statsA,
    history: hArena,
    settings: { autoNext: false },
    bests: v2Bests,
    slowStats: { chars: { 龍: { emaMs: 3200, slowCount: 2, fastStreak: 0, samples: 2 } }, roots: {} },
    customPhrases: ["跨部門", "時程表"],
    exportedAt: "2027-01-02T00:00:00.000Z",
  });
  const parsedV2 = H.parseBackup(H.backupToJson(v2Backup));
  assert.equal(parsedV2.ok, true);
  assert.equal(parsedV2.data.bests.arena.iaidoKills, 5);
  assert.equal(parsedV2.data.bests.arena.equippedTitleId, "boss_slayer");
  assert.equal(parsedV2.data.bests.arenaDaily.runs["2027-01-02"].grade, "S");
  assert.equal(parsedV2.data.slowStats.chars["龍"].slowCount, 2);
  assert.deepEqual(parsedV2.data.customPhrases, ["跨部門", "時程表"]);

  // Legacy v1 backup without v2.0 fields parses cleanly
  const legacyParsed = H.parseBackup(JSON.stringify({
    version: 1,
    exportedAt: "2026-12-01T00:00:00.000Z",
    stats: { ok: 3, tried: 5, streak: 1, missChars: {}, missRoots: {} },
    history: { days: {} },
    settings: { autoNext: false },
  }));
  assert.equal(legacyParsed.ok, true);
  assert.equal(legacyParsed.data.slowStats, undefined);
  assert.equal(legacyParsed.data.customPhrases, undefined);
}

console.log("ALL OK");
