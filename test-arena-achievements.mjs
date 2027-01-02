// Run: node test-arena-achievements.mjs (bundles src/arenaAchievementLogic.ts with esbuild)
import assert from "node:assert/strict";
import { build } from "esbuild";

const res = await build({
  entryPoints: ["src/arenaAchievementLogic.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const code = res.outputFiles[0].text;
const mod = await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));

const {
  ARENA_BADGES,
  evaluateArenaBadges,
  computeMartialRank,
  getEquippedTitleSpec,
  isValidArenaBadgeId,
} = mod;

assert.equal(ARENA_BADGES.length, 16, "expected 16 achievement badges");
assert.equal(isValidArenaBadgeId("first_blood"), true);
assert.equal(isValidArenaBadgeId("__proto__"), false);

// 1. Fresh player unlocks nothing yet
const emptyEval = evaluateArenaBadges({ arena: undefined, streakDays: 0, today: "2027-01-02" });
assert.equal(emptyEval.newlyUnlocked.length, 0);
assert.equal(computeMartialRank(undefined).tier, 1);

// 2. Unlock multiple badges across combat, skill, streak, daily
const richArena = {
  bestKills: 180,
  totalKills: 1050,
  bestCombo: 32,
  bossKills: 10,
  bestFlags: 3,
  bestDdaTier: 5,
  bestLevel: 8,
  sessions: 5,
  iaidoKills: 25,
  noHitFlags: 2,
  weakGraduated: 6,
  heroWins: { knight: 1, mage: 1, barbarian: 1, rogue: 1 },
  dailyClears: 3,
  dailyBestGrade: "S+",
};
const ev = evaluateArenaBadges({ arena: richArena, streakDays: 7, today: "2027-01-02" });
assert.equal(ev.newlyUnlocked.length, 16, "all 16 badges should unlock when every condition is met");
assert.equal(ev.nextUnlockedMap["daily_s_plus"], "2027-01-02");

// 3. Re-evaluating keeps existing dates & reports 0 newlyUnlocked
const ev2 = evaluateArenaBadges({
  arena: { ...richArena, unlockedBadges: ev.nextUnlockedMap, equippedTitleId: "daily_s_plus" },
  streakDays: 7,
  today: "2027-01-03",
});
assert.equal(ev2.newlyUnlocked.length, 0);
assert.equal(ev2.nextUnlockedMap["daily_s_plus"], "2027-01-02", "must preserve earliest unlock date");
assert.equal(getEquippedTitleSpec({ ...richArena, unlockedBadges: ev.nextUnlockedMap, equippedTitleId: "daily_s_plus" })?.title, "極速傳說");
assert.equal(getEquippedTitleSpec({ ...richArena, unlockedBadges: {}, equippedTitleId: "daily_s_plus" }), null, "locked title cannot be equipped");

const rank = computeMartialRank({ ...richArena, unlockedBadges: ev.nextUnlockedMap });
assert.equal(rank.tier, 6);
assert.equal(rank.title, "蝦米無雙宗師");

console.log("ARENA ACHIEVEMENTS LOGIC ALL OK");
