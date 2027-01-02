// Run: node test-sync-code.mjs  (bundles src/syncCodeLogic.ts and src/historyLogic.ts with esbuild)
import { build } from "esbuild";
import assert from "node:assert/strict";

let unhandled = null;
process.on("unhandledRejection", (err) => {
  unhandled = err;
});

await build({
  entryPoints: ["src/historyLogic.ts"],
  bundle: true,
  format: "esm",
  outfile: "/tmp/sync-historyLogic.mjs",
  logLevel: "error",
});
await build({
  entryPoints: ["src/syncCodeLogic.ts"],
  bundle: true,
  format: "esm",
  outfile: "/tmp/syncCodeLogic.mjs",
  logLevel: "error",
});

const H = await import("/tmp/sync-historyLogic.mjs");
const S = await import("/tmp/syncCodeLogic.mjs");

assert.equal(S.isSyncCodeSupported(), true, "Node 22+ should support CompressionStream/DecompressionStream");
assert.equal(S.SYNC_CODE_PREFIX, "BSM1:");
assert.equal(S.MAX_SYNC_CODE_CHARS, 512 * 1024);
assert.equal(H.DEVICE_ID_KEY, "boshiamy-device-id-v1");
assert.equal(H.MAX_SYNC_DEVICES, 16);

// 1) getOrCreateDeviceId tests
{
  const mem = {};
  const id1 = H.getOrCreateDeviceId(
    (k) => mem[k] ?? null,
    (k, v) => {
      mem[k] = v;
    },
  );
  assert.match(id1, /^dev_[a-z0-9]{8}$/);
  assert.equal(mem[H.DEVICE_ID_KEY], id1);

  // Reuses existing valid ID
  const id2 = H.getOrCreateDeviceId(
    (k) => mem[k] ?? null,
    (k, v) => {
      mem[k] = v;
    },
  );
  assert.equal(id2, id1);

  // Replaces invalid stored ID
  mem[H.DEVICE_ID_KEY] = "__proto__";
  const id3 = H.getOrCreateDeviceId(
    (k) => mem[k] ?? null,
    (k, v) => {
      mem[k] = v;
    },
  );
  assert.match(id3, /^dev_[a-z0-9]{8}$/);
  assert.notEqual(id3, "__proto__");

  // Handles private mode / throwing storage gracefully
  const id4 = H.getOrCreateDeviceId(
    () => {
      throw new Error("denied");
    },
    () => {
      throw new Error("quota");
    },
  );
  assert.match(id4, /^dev_[a-z0-9]{8}$/);
}

// Helper to compress arbitrary raw string into BSM1: code
async function compressRawText(text) {
  const input = new TextEncoder().encode(text);
  const cs = new CompressionStream("deflate-raw");
  const writer = cs.writable.getWriter();
  const reader = cs.readable.getReader();
  const wp = (async () => {
    await writer.write(input);
    await writer.close();
  })();
  const chunks = [];
  let total = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (value && value.byteLength > 0) {
      chunks.push(value);
      total += value.byteLength;
    }
  }
  await wp;
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.byteLength;
  }
  let bin = "";
  for (let i = 0; i < out.length; i += 0x4000) {
    bin += String.fromCharCode(...out.subarray(i, i + 0x4000));
  }
  return "BSM1:" + btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// 2) Encode/decode round-trip & compression gain
{
  let hist = H.emptyHistory();
  for (let i = 0; i < 30; i++) {
    const dt = H.addDays("2026-11-30", -i);
    hist = H.recordAttempt(hist, "chars", { tried: 25, ok: 22, ms: 31000 }, dt, "dev_aaaa1111");
    hist = H.recordAttempt(hist, "roots", { tried: 15, ok: 14, ms: 18000 }, dt, "dev_aaaa1111");
  }
  const bests = H.recordArticleRun(
    H.recordTimedRun(H.emptyBests(), { score: 24, tried: 26, diff: 300, date: "2026-11-30" }).bests,
    { cpm: 68, accuracy: 97, date: "2026-11-30" },
  ).bests;
  const backup = H.makeBackup({
    stats: { ok: 1080, tried: 1200, streak: 7, missChars: { 我: 3, 難: 5 }, missRoots: { "a:日": 2 } },
    history: hist,
    settings: { autoNext: true, theme: "studio", colorMode: "dark", dailyGoal: 100, sound: true, drawOrder: "weighted", comboFx: true },
    bests,
    wordbook: ["龍", "龜", "體"],
    bestCombo: 45,
    exportedAt: "2026-11-30T12:00:00.000Z",
  });

  const code = await S.encodeSyncCode(backup);
  assert.ok(code.startsWith("BSM1:"), "sync code starts with BSM1:");
  const rawJson = JSON.stringify(backup);
  assert.ok(code.length < rawJson.length * 0.6, `expected compressed code (${code.length}) << json (${rawJson.length})`);

  const decoded = await S.decodeSyncCode(code);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.data.stats.ok, 1080);
  assert.equal(decoded.data.stats.tried, 1200);
  assert.equal(decoded.data.history.days["2026-11-30"].chars.tried, 25);
  assert.equal(decoded.data.history.byDevice["dev_aaaa1111"]["2026-11-30"].chars.tried, 25);
  assert.deepEqual(decoded.data.wordbook, ["龍", "龜", "體"]);
  assert.equal(decoded.data.bestCombo, 45);
  assert.equal(decoded.data.bests?.articleBestCpm?.cpm, 68);
  assert.equal(decoded.data.bests?.timedBestByDiff["300"]?.score, 24);
  assert.deepEqual(decoded.data.settings, backup.settings);

  // 3) Whitespace / CRLF & prefix case-insensitivity tolerance
  const noisy = "  " + code.slice(0, 12) + "\r\n  " + code.slice(12, 40) + "\n\t " + code.slice(40) + " \r\n";
  const decodedNoisy = await S.decodeSyncCode(noisy);
  assert.equal(decodedNoisy.ok, true);
  assert.equal(decodedNoisy.data.bestCombo, 45);
  assert.equal(decodedNoisy.data.history.days["2026-11-30"].roots.ok, 14);

  const lowerPrefixCode = "bsm1:" + code.slice(S.SYNC_CODE_PREFIX.length);
  const decodedLowerPrefix = await S.decodeSyncCode(lowerPrefixCode);
  assert.equal(decodedLowerPrefix.ok, true, "lowercase bsm1: prefix should decode");
  assert.equal(decodedLowerPrefix.data.stats.ok, 1080);
  assert.equal(decodedLowerPrefix.data.bestCombo, 45);
  assert.equal(decodedLowerPrefix.data.history.days["2026-11-30"].roots.ok, 14);

  const mixedPrefix1 = "  Bsm1:" + code.slice(S.SYNC_CODE_PREFIX.length);
  const decodedMixed1 = await S.decodeSyncCode(mixedPrefix1);
  assert.equal(decodedMixed1.ok, true, "mixed-case Bsm1: prefix should decode");
  assert.equal(decodedMixed1.data.bestCombo, 45);

  const mixedPrefix2 = "\n  bSm1:" + code.slice(S.SYNC_CODE_PREFIX.length, 30) + "\n" + code.slice(30) + "  ";
  const decodedMixed2 = await S.decodeSyncCode(mixedPrefix2);
  assert.equal(decodedMixed2.ok, true, "mixed-case bSm1: prefix with whitespace should decode");
  assert.equal(decodedMixed2.data.stats.tried, 1200);

  // Base64url payload must remain strictly case-sensitive
  assert.notEqual(code.slice(S.SYNC_CODE_PREFIX.length), code.slice(S.SYNC_CODE_PREFIX.length).toLowerCase());
  const fullLowered = await S.decodeSyncCode(code.toLowerCase());
  assert.equal(fullLowered.ok, false, "lowercased Base64url payload must fail cleanly");

  const emptyAfterLowerPrefix = await S.decodeSyncCode("bsm1:");
  assert.equal(emptyAfterLowerPrefix.ok, false, "prefix-only bsm1: must fail cleanly");
}

// 4) Error & security protections (empty, bad prefix, bad base64, corrupted deflate, >512KB, Zip-bomb, prototype pollution)
{
  const e1 = await S.decodeSyncCode("");
  assert.equal(e1.ok, false);

  const e2 = await S.decodeSyncCode("   \r\n\t ");
  assert.equal(e2.ok, false);

  const e3 = await S.decodeSyncCode("HELLO:abc");
  assert.equal(e3.ok, false);
  assert.match(e3.error, /BSM1:/);

  const e4 = await S.decodeSyncCode("BSM1:not!valid*base64");
  assert.equal(e4.ok, false);

  const e5 = await S.decodeSyncCode("BSM1:AAAA"); // invalid deflate stream bytes
  assert.equal(e5.ok, false);

  const e6 = await S.decodeSyncCode("BSM1:" + "A".repeat(S.MAX_SYNC_CODE_CHARS));
  assert.equal(e6.ok, false);
  assert.match(e6.error, /512 KB/);

  // Zip-bomb test: 2.5 MB of 'A' compresses to a tiny deflate stream (< 10 KB)
  const bombCode = await compressRawText("A".repeat(H.MAX_BACKUP_BYTES + 500_000));
  assert.ok(bombCode.length < S.MAX_SYNC_CODE_CHARS, "zip-bomb payload itself fits under 512 KB");
  const eBomb = await S.decodeSyncCode(bombCode);
  assert.equal(eBomb.ok, false);
  assert.match(eBomb.error, /2 MB/);

  // Prototype pollution inside compressed JSON
  const protoJson = JSON.stringify({
    version: 1,
    exportedAt: "2026-11-30T00:00:00.000Z",
    stats: {
      ok: 1,
      tried: 1,
      streak: 1,
      missChars: JSON.parse('{"我":2,"__proto__":9,"constructor":8}'),
      missRoots: {},
    },
    history: {
      days: {},
      byDevice: JSON.parse('{"__proto__":{"2026-11-30":{"date":"2026-11-30","chars":{"tried":9,"ok":9,"ms":9}}},"dev_good1234":{"2026-11-30":{"date":"2026-11-30","chars":{"tried":1,"ok":1,"ms":1000}}}}'),
    },
    settings: { autoNext: false },
  });
  const protoCode = await compressRawText(protoJson);
  const protoRes = await S.decodeSyncCode(protoCode);
  assert.equal(protoRes.ok, true);
  assert.equal(Object.prototype.hasOwnProperty.call(protoRes.data.stats.missChars, "__proto__"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(protoRes.data.history.byDevice, "__proto__"), false);
  assert.equal(protoRes.data.history.byDevice["dev_good1234"]["2026-11-30"].chars.tried, 1);
  assert.equal(({}).polluted, undefined);
}

// 5) Idempotent smart sync tests
{
  const devA = "dev_aaaa1111";
  const devB = "dev_bbbb2222";
  const date = "2026-11-30";

  let histA = H.emptyHistory();
  histA = H.recordAttempt(histA, "chars", { tried: 10, ok: 8, ms: 12000 }, date, devA);
  let stateA = {
    stats: { ok: 8, tried: 10, streak: 3, missChars: { 難: 2, 我: 1 }, missRoots: { "a:日": 3 } },
    history: histA,
    settings: { autoNext: false, theme: "ink", colorMode: "light" },
    bests: H.recordTimedRun(H.emptyBests(), { score: 20, tried: 22, diff: 100, date }).bests,
    wordbook: ["龍", "龜"],
    bestCombo: 25,
  };

  let histB = H.emptyHistory();
  histB = H.recordAttempt(histB, "chars", { tried: 6, ok: 5, ms: 9000 }, date, devB);
  let stateB = {
    stats: { ok: 5, tried: 6, streak: 1, missChars: { 難: 1, 學: 4 }, missRoots: { "a:日": 5, "b:月": 1 } },
    history: histB,
    settings: { autoNext: true, theme: "studio", colorMode: "dark" },
    bests: H.recordTimedRun(H.emptyBests(), { score: 15, tried: 20, diff: 100, date }).bests,
    wordbook: ["學", "龍"],
    bestCombo: 18,
  };

  // A -> B
  const codeA1 = await S.encodeSyncCode(H.makeBackup(stateA));
  const decA1 = await S.decodeSyncCode(codeA1);
  assert.equal(decA1.ok, true);
  stateB = H.applyBackup(stateB, decA1.data, "sync");

  assert.equal(stateB.history.days[date].chars.tried, 16);
  assert.equal(stateB.history.days[date].chars.ok, 13);
  assert.equal(stateB.history.days[date].chars.ms, 21000);
  assert.equal(stateB.stats.tried, 16);
  assert.equal(stateB.stats.ok, 13);
  assert.equal(stateB.stats.streak, 1, "sync preserves local streak");
  assert.equal(stateB.settings.autoNext, true, "sync preserves local settings");
  assert.equal(stateB.settings.theme, "studio", "sync preserves local theme");
  assert.equal(stateB.stats.missChars["難"], 2);
  assert.equal(stateB.stats.missChars["學"], 4);
  assert.equal(stateB.stats.missChars["我"], 1);
  assert.equal(stateB.stats.missRoots["a:日"], 5);
  assert.deepEqual(new Set(stateB.wordbook), new Set(["龍", "龜", "學"]));
  assert.equal(stateB.bestCombo, 25);

  // B -> A
  const codeB1 = await S.encodeSyncCode(H.makeBackup(stateB));
  const decB1 = await S.decodeSyncCode(codeB1);
  assert.equal(decB1.ok, true);
  stateA = H.applyBackup(stateA, decB1.data, "sync");

  assert.equal(stateA.history.days[date].chars.tried, 16);
  assert.equal(stateA.history.days[date].chars.ok, 13);
  assert.equal(stateA.stats.tried, 16);
  assert.equal(stateA.stats.ok, 13);
  assert.equal(stateA.stats.streak, 3, "sync preserves A streak");
  assert.equal(stateA.settings.autoNext, false, "sync preserves A settings");

  // Repeat A -> B -> A -> B several times: zero inflation!
  for (let i = 0; i < 4; i++) {
    const cA = await S.encodeSyncCode(H.makeBackup(stateA));
    const dA = await S.decodeSyncCode(cA);
    assert.equal(dA.ok, true);
    stateB = H.applyBackup(stateB, dA.data, "sync");

    const cB = await S.encodeSyncCode(H.makeBackup(stateB));
    const dB = await S.decodeSyncCode(cB);
    assert.equal(dB.ok, true);
    stateA = H.applyBackup(stateA, dB.data, "sync");
  }

  assert.equal(stateA.history.days[date].chars.tried, 16);
  assert.equal(stateB.history.days[date].chars.tried, 16);
  assert.equal(stateA.stats.tried, 16);
  assert.equal(stateB.stats.tried, 16);
  assert.equal(stateA.stats.ok, 13);
  assert.equal(stateB.stats.ok, 13);
  assert.equal(stateA.stats.missChars["難"], 2);
  assert.equal(stateB.stats.missChars["難"], 2);
  assert.deepEqual(new Set(stateA.wordbook), new Set(["龍", "龜", "學"]));
  assert.deepEqual(new Set(stateB.wordbook), new Set(["龍", "龜", "學"]));
  assert.equal(stateA.bestCombo, 25);
  assert.equal(stateB.bestCombo, 25);

  // Additional practice on B after sync, then B -> A and A -> B
  stateB.history = H.recordAttempt(stateB.history, "chars", { tried: 4, ok: 4, ms: 4000 }, date, devB);
  stateB.stats = { ...stateB.stats, tried: stateB.stats.tried + 4, ok: stateB.stats.ok + 4 };
  const dBNew = await S.decodeSyncCode(await S.encodeSyncCode(H.makeBackup(stateB)));
  assert.equal(dBNew.ok, true);
  stateA = H.applyBackup(stateA, dBNew.data, "sync");
  assert.equal(stateA.history.days[date].chars.tried, 20);
  assert.equal(stateA.history.days[date].chars.ok, 17);
  assert.equal(stateA.stats.tried, 20);
  assert.equal(stateA.stats.ok, 17);

  // Sync back A -> B stays 20 / 17
  const dABack = await S.decodeSyncCode(await S.encodeSyncCode(H.makeBackup(stateA)));
  assert.equal(dABack.ok, true);
  stateB = H.applyBackup(stateB, dABack.data, "sync");
  assert.equal(stateB.history.days[date].chars.tried, 20);
  assert.equal(stateB.stats.tried, 20);
}

// 6) Legacy backup (no byDevice) sync & idempotency
{
  const d1 = "2026-11-28";
  const d2 = "2026-11-29";
  let legacyHist = H.emptyHistory();
  legacyHist = H.recordAttempt(legacyHist, "roots", { tried: 12, ok: 10, ms: 15000 }, d1);
  assert.equal(Object.prototype.hasOwnProperty.call(legacyHist, "byDevice"), false);

  let legacyState = {
    stats: { ok: 10, tried: 12, streak: 2, missChars: {}, missRoots: { "a:日": 2 } },
    history: legacyHist,
    settings: { autoNext: false },
    wordbook: ["一"],
    bestCombo: 10,
  };

  let newDevHist = H.emptyHistory();
  newDevHist = H.recordAttempt(newDevHist, "roots", { tried: 8, ok: 7, ms: 8000 }, d1, "dev_cccc3333");
  newDevHist = H.recordAttempt(newDevHist, "chars", { tried: 5, ok: 5, ms: 5000 }, d2, "dev_cccc3333");
  let newState = {
    stats: { ok: 12, tried: 13, streak: 1, missChars: { 難: 1 }, missRoots: { "a:日": 1 } },
    history: newDevHist,
    settings: { autoNext: true },
    wordbook: ["二"],
    bestCombo: 12,
  };

  // Legacy -> New
  newState = H.applyBackup(newState, H.makeBackup(legacyState), "sync");
  assert.equal(newState.history.days[d1].roots.tried, 20);
  assert.equal(newState.history.days[d1].roots.ok, 17);
  assert.equal(newState.history.days[d2].chars.tried, 5);
  assert.equal(newState.stats.tried, 25);
  assert.equal(newState.stats.ok, 22);

  // New -> Legacy, then repeat Legacy -> New -> Legacy
  for (let i = 0; i < 3; i++) {
    legacyState = H.applyBackup(legacyState, H.makeBackup(newState), "sync");
    newState = H.applyBackup(newState, H.makeBackup(legacyState), "sync");
  }
  assert.equal(legacyState.history.days[d1].roots.tried, 20);
  assert.equal(newState.history.days[d1].roots.tried, 20);
  assert.equal(legacyState.history.days[d2].chars.tried, 5);
  assert.equal(newState.history.days[d2].chars.tried, 5);
  assert.equal(legacyState.stats.tried, 25);
  assert.equal(newState.stats.tried, 25);
  assert.equal(legacyState.stats.ok, 22);
  assert.equal(newState.stats.ok, 22);
}

// 7) Device cap (MAX_SYNC_DEVICES = 16) pruning check
{
  let h = H.emptyHistory();
  for (let i = 1; i <= 20; i++) {
    const id = "dev_test" + String(i).padStart(4, "0");
    const dt = H.addDays("2026-11-01", i);
    h = H.recordAttempt(h, "chars", { tried: 1, ok: 1, ms: 1000 }, dt, id);
  }
  assert.equal(Object.keys(h.byDevice).length, H.MAX_SYNC_DEVICES);
  assert.ok(!h.byDevice["dev_test0001"]);
  assert.ok(h.byDevice["dev_test0020"]);
}

// 8) BSM1 sync round-trip & idempotency with arena history and bests.arena
{
  const d = "2026-12-29";
  let hA = H.recordAttempt(H.emptyHistory(), "arena", { tried: 12, ok: 10, ms: 20000 }, d, "dev_aaaa1111");
  let bA = H.recordArenaProgress(H.emptyBests(), {
    sessionStart: true,
    killsDelta: 150,
    runKills: 88,
    combo: 12,
    bossDelta: 1,
    flags: 1,
    ddaTier: 4,
    date: d,
  });
  const srcBackup = H.makeBackup({
    stats: { ok: 10, tried: 12, streak: 3, missChars: {}, missRoots: {} },
    history: hA,
    settings: { autoNext: false },
    bests: bA,
    exportedAt: "2026-12-29T00:00:00.000Z",
  });
  const code = await S.encodeSyncCode(srcBackup);
  const decoded = await S.decodeSyncCode(code);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.data.history.days[d].arena.tried, 12);
  assert.equal(decoded.data.bests.arena.totalKills, 150);

  let dst = {
    stats: { ok: 5, tried: 6, streak: 1, missChars: {}, missRoots: {} },
    history: H.recordAttempt(H.emptyHistory(), "arena", { tried: 6, ok: 5, ms: 9000 }, d, "dev_bbbb2222"),
    settings: { autoNext: false },
    bests: H.recordArenaProgress(H.emptyBests(), {
      sessionStart: true,
      killsDelta: 60,
      runKills: 60,
      combo: 20,
      bossDelta: 1,
      flags: 2,
      ddaTier: 5,
      date: d,
    }),
  };
  dst = H.applyBackup(dst, decoded.data, "sync");
  assert.equal(dst.history.days[d].arena.tried, 18);
  assert.equal(dst.bests.arena.totalKills, 150);
  assert.equal(dst.bests.arena.bestKills, 88);
  assert.equal(dst.bests.arena.bestCombo, 20);
  assert.equal(dst.bests.arena.bestFlags, 2);
  assert.equal(dst.bests.arena.bestDdaTier, 5);
  // Repeating sync must not double-count
  const dst2 = H.applyBackup(dst, decoded.data, "sync");
  assert.equal(dst2.history.days[d].arena.tried, 18);
  assert.deepEqual(dst2.bests.arena, dst.bests.arena);
}

// 9) BSM1 round-trip with slowStats, customPhrases, arenaDaily & badges
{
  const d = "2027-01-02";
  const b = H.recordArenaDailyProgress(
    H.recordArenaProgress(H.emptyBests(), {
      sessionStart: true,
      killsDelta: 50,
      runKills: 50,
      combo: 15,
      iaidoKillsDelta: 4,
      dailyClearDelta: 1,
      dailyGrade: "S+",
      unlockedBadges: { first_blood: d, combo_15: d, daily_s_plus: d },
      equippedTitleId: "daily_s_plus",
      date: d,
    }),
    {
      date: d,
      grade: "S+",
      ok: 15,
      total: 15,
      critCount: 12,
      maxCombo: 15,
      kills: 240,
      ms: 22000,
      bossCleared: true,
      heroClass: "rogue",
      tiles: Array.from({ length: 15 }, () => "crit"),
    },
  ).bests;
  const fullBackup = H.makeBackup({
    stats: { ok: 15, tried: 15, streak: 15, missChars: {}, missRoots: {} },
    history: H.recordAttempt(H.emptyHistory(), "arena", { tried: 15, ok: 15, ms: 22000 }, d, "dev_cccc3333"),
    settings: { autoNext: false },
    bests: b,
    slowStats: { chars: { 體: { emaMs: 2900, slowCount: 1, fastStreak: 0, samples: 1 } }, roots: {} },
    customPhrases: ["跨部門", "建築師"],
    exportedAt: "2027-01-02T00:00:00.000Z",
  });
  const encoded = await S.encodeSyncCode(fullBackup);
  const dec = await S.decodeSyncCode(encoded);
  assert.equal(dec.ok, true);
  assert.equal(dec.data.bests.arena.equippedTitleId, "daily_s_plus");
  assert.equal(dec.data.bests.arenaDaily.runs[d].grade, "S+");
  assert.deepEqual(dec.data.customPhrases, ["跨部門", "建築師"]);
  assert.equal(dec.data.slowStats.chars["體"].emaMs, 2900);
}

await new Promise((r) => setTimeout(r, 20));
assert.equal(unhandled, null, "no unhandled rejections during stream/zip-bomb tests");
console.log("ALL OK");
